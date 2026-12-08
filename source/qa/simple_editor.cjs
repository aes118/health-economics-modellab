// Offline browser regression. Run: node source/qa/simple_editor.cjs [HTML] [diabetes-model.json]
// Playwright and Chromium are development tools. Set CHROME_PATH for a system Chromium.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../..');
const html = path.resolve(process.argv[2] || path.join(root, 'Health_Economics_ModelLab.html'));
const diabetes = process.argv[3] && path.resolve(process.argv[3]);

function close(actual, expected) {
  assert.ok(Math.abs(Number(actual) - Number(expected)) < 1e-8, `Expected ${expected}, got ${actual}`);
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  const output = await fs.mkdtemp(path.join(os.tmpdir(), 'modellab-simple-'));
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true, viewport: { width: 1280, height: 850 } });
    const page = await context.newPage();
    const errors = [];
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', dialog => dialog.accept());
    await page.goto(pathToFileURL(html).href);

    const project = () => page.evaluate(() => ModelLab.getProject());
    const action = name => page.locator(`[data-action="${name}"]`).first();
    const nav = tab => page.locator(`.main-nav [data-tab="${tab}"]`);
    const branchField = (id, key) => page.locator(`[data-pw-owner="${id}"][data-pw-field="${key}"]`).first();
    const stateField = (id, key) => page.locator(`[data-state="${id}"][data-sm-field="${key}"]`);
    const transition = (from, to) => page.locator(`[data-sm-field="transition"][data-from="${from}"][data-to="${to}"]`);
    async function enter(field, value) {
      await field.fill(String(value));
      await field.press('Tab');
    }
    async function newModel(kind) {
      await action('new').click();
      await page.locator(`[data-new-type="${kind}"]`).click();
    }
    async function open(file) {
      const picker = page.waitForEvent('filechooser');
      await action('import').click();
      await (await picker).setFiles(file);
      const pending = JSON.parse(await fs.readFile(file, 'utf8'));
      await page.waitForFunction(name => ModelLab.getProject().name === name && !ModelLab.getState().ioBusy, pending.name);
    }
    async function results() {
      await nav('results').click();
      const result = await page.evaluate(() => ModelLab.getResult());
      assert.ok(result?.valid, JSON.stringify(result?.errors));
      return result.results.map(({id, cost, effect}) => ({id, cost, effect}));
    }
    async function narrowScreen() {
      await page.setViewportSize({width:390, height:844});
      const [width, content] = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
      assert.ok(content <= width + 1, `Page overflows its ${width}px viewport to ${content}px`);
      await page.setViewportSize({width:1280, height:850});
    }
    async function roundTrip() {
      const before = await project();
      const pending = page.waitForEvent('download');
      await action('save').click();
      const download = await pending;
      assert.equal(await download.failure(), null);
      const file = path.join(output, 'saved.json');
      await download.saveAs(file);
      const written = JSON.parse(await fs.readFile(file, 'utf8'));
      assert.deepEqual(written.strategies, before.strategies);
      await newModel(before.type === 'markov' ? 'tree' : 'markov');
      await open(file);
      assert.deepEqual((await project()).strategies, before.strategies);
      assert.deepEqual((await project()).parameters, before.parameters);
    }

    await newModel('tree');
    const tree = await project();
    await narrowScreen();
    assert.deepEqual(await page.locator('.main-nav [data-tab]').allTextContents(), ['Build model', 'Results']);
    const [arm, other] = tree.strategies;
    await page.locator(`[data-pw-strategy="${other.id}"]`).first().click();
    await enter(branchField(other.tree.children[0].id, 'prob'), 50);
    const comparator = (await project()).strategies[1];
    await page.locator(`[data-pw-strategy="${arm.id}"]`).first().click();
    const [good, poor] = arm.tree.children;
    await enter(branchField(good.id, 'prob'), 70);
    await enter(branchField(good.id, 'cost'), 100);
    await enter(branchField(good.id, 'effect'), 1);
    await enter(branchField(poor.id, 'cost'), 20);
    await enter(branchField(poor.id, 'effect'), 0.5);
    close((await project()).strategies[0].tree.children[0].prob, 0.7);
    assert.deepEqual((await project()).strategies[1], comparator);
    const treeResult = await results();
    close(treeResult[0].cost, 76);
    close(treeResult[0].effect, 0.85);
    await nav('build').click();
    await page.locator(`[data-pw-node="${poor.id}"]`).first().click();
    await page.locator('[data-pw-action="split-chance"]').first().click();
    const split = (await project()).strategies[0].tree.children[1];
    assert.equal(split.type, 'chance');
    assert.equal(split.children.length, 2);
    await page.locator(`[data-pw-node="${poor.id}"]`).first().click();
    await page.locator('[data-pw-action="add-branch"]').first().click();
    assert.equal((await project()).strategies[0].tree.children[1].children.length, 3);
    assert.deepEqual((await project()).strategies[1], comparator);
    console.log('PASS one-page tree editing, rollback, nested branch and selection isolation');

    // Independent analytic result: one half-year at 80 per cycle and utility 0.8.
    const markov = JSON.parse(await fs.readFile(path.join(root, 'examples/blank_markov.json'), 'utf8'));
    markov.name = 'Half-year cost and utility';
    Object.assign(markov.settings, { cycles: 1, cycleLength: 0.5, discountCost: 0, discountEffect: 0, timing: 'start' });
    const tempMarkov = path.join(output, 'half-year.json');
    await fs.writeFile(tempMarkov, JSON.stringify(markov));
    await open(tempMarkov);
    const baseMarkov = await project();
    await narrowScreen();
    const startingConditions = await results();
    await nav('build').click();
    const selected = baseMarkov.strategies[1];
    await page.locator('#simple-strategy').selectOption(selected.id);
    const stateId = baseMarkov.states[0].id;
    await page.locator(`[data-diagram-state="${stateId}"]`).press('Enter');
    assert.equal(await stateField(stateId, 'cost').evaluate(el => el === document.activeElement), true);
    close(await stateField(stateId, 'cost').inputValue(), Number(selected.stateCosts[stateId] ?? baseMarkov.states[0].cost) * 0.5);
    await enter(stateField(stateId, 'cost'), 80);
    await enter(stateField(stateId, 'utility'), 0.8);
    const editedMarkov = await project();
    assert.deepEqual(editedMarkov.strategies[0], baseMarkov.strategies[0]);
    assert.deepEqual(editedMarkov.strategies[1].transitions, selected.transitions);
    const updatedConditions = await results();
    assert.deepEqual(updatedConditions[0], startingConditions[0]);
    close(updatedConditions[1].effect, 0.4);
    close(updatedConditions[1].cost-startingConditions[1].cost, 80 - Number(selected.stateCosts[stateId] ?? baseMarkov.states[0].cost)*0.5);
    await roundTrip();
    assert.deepEqual(await results(), updatedConditions);
    console.log('PASS standalone Markov state costs per half-year, utilities, strategy isolation, legacy formulas and JSON round trip');

    async function hybrid(file, recoveryPercent) {
      await open(file);
      const base = await project();
      const [first, second] = base.strategies;
      const initial = await results();
      await nav('build').click();
      await page.locator(`[data-pw-strategy="${second.id}"]`).first().click();
      await page.locator(`[data-pw-node="${second.tree.id}"]`).first().click();
      await narrowScreen();
      const inner = second.tree.markovModel;
      const [well, ill] = inner.states;
      const priorTransitions = inner.strategies[0].transitions;
      const recovery = transition(ill.id, well.id);
      if (Number(priorTransitions[ill.id][well.id]) > 0) {
        await page.locator(`[data-diagram-from="${ill.id}"][data-diagram-to="${well.id}"]`).press('Enter');
        assert.equal(await recovery.evaluate(el => el === document.activeElement), true);
      }
      close(await recovery.inputValue(), Number(priorTransitions[ill.id][well.id])*100);
      await enter(recovery, recoveryPercent);
      assert.match(await page.locator(`[data-sm-total="${ill.id}"]`).innerText(), /100\s*%/);
      const adjusted = await project();
      const adjustedTransitions = adjusted.strategies[1].tree.markovModel.strategies[0].transitions;
      close(adjustedTransitions[ill.id][well.id], recoveryPercent/100);
      assert.equal(adjustedTransitions[ill.id][ill.id], 'auto');
      assert.deepEqual(adjustedTransitions[well.id], priorTransitions[well.id]);
      assert.deepEqual(adjusted.strategies[0], first);
      assert.deepEqual(adjusted.parameters, base.parameters);
      const revised = await results();
      assert.deepEqual(revised[0], initial[0]);
      assert.notDeepEqual(revised[1], initial[1]);
      await roundTrip();
      assert.deepEqual(await results(), revised);
      await nav('build').click();
    }

    await hybrid(path.join(root, 'examples/blank_hybrid.json'), 36);
    console.log('PASS two embedded cohorts, independent transition edit, remainder, unchanged linked formula, recalculation, save and reopen');
    if (diabetes) {
      await hybrid(diabetes, 80);
      console.log('PASS supplied diabetes model opens, edits, recalculates, saves and reopens');
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await fs.rm(output, { recursive: true, force: true });
  }
}

main().catch(e => { console.error(e); process.exitCode = 1; });
