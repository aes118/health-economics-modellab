'use strict';
// Run against the assembled HTML, with CHROME_PATH set to Chromium if needed.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined});
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'modellab-delete-'));
  try {
    const page = await browser.newPage({offline: true, acceptDownloads: true});
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const confirmations = [];
    let accept = true;
    page.on('dialog', async dialog => {
      confirmations.push(dialog.message());
      if (accept) await dialog.accept();
      else await dialog.dismiss();
    });
    const html = process.argv[2] || path.join(__dirname, '../../Health_Economics_ModelLab.html');
    await page.goto(pathToFileURL(path.resolve(html)).href);
    const get = () => page.evaluate(() => ModelLab.getProject());
    const install = p => page.evaluate(model => ModelLab.setProject(model), p);
    const template = name => page.evaluate(key => ModelTemplates.get(key), name);
    const box = (arm, node) => page.locator('[data-pw-arm="' + arm + '"][data-pw-node="' + node + '"]');
    const remove = page.locator('[data-pw-action="delete-branch"]');
    const merge = page.locator('[data-pw-action="merge-outcome"]');
    const action = name => page.locator('[data-action="' + name + '"]').first();
    const engine = () => page.evaluate(() => ModelEngine.run(ModelLab.getProject()));
    function leaf(id, prob, cost = '0', effect = '0') {
      return {id, name:id, type:'terminal', children:[], prob, cost, effect, time:'0', payoffMode:'direct'};
    }

    // Two arms deliberately reuse node IDs to detect edits applied to the wrong strategy.
    const model = await template('blank_tree');
    const [first, second] = model.strategies;
    const root = {...leaf('entry', '1'), type:'chance', children:[
      {...leaf('follow-up', '0.25', '40', '0.2'), type:'chance', time:'1', payoffMode:'utility',
        utility:'0.9', years:'3', children:[leaf('final', '1', '90', '0.6')]},
      leaf('routine', '0.25'), leaf('alternative', '0.5')
    ]};
    first.tree = structuredClone(root);
    second.tree = structuredClone(root);
    await install(model);
    const baseline = await get();
    await box(second.id, 'final').press('Enter');
    assert.equal(await page.getByLabel('Strategy', {exact:true}).inputValue(), second.id);
    assert.equal(await remove.isVisible(), true);
    assert.equal(await merge.isVisible(), false);
    accept = false;
    await remove.click();
    assert.deepEqual((await get()).strategies, baseline.strategies);
    assert.equal(confirmations.length, 1);
    accept = true;
    await box(second.id, 'final').press('Delete');
    assert.equal(confirmations.length, 2);
    const revised = await get();
    const parent = revised.strategies[1].tree.children[0];
    assert.deepEqual(revised.strategies[0], baseline.strategies[0]);
    assert.deepEqual(revised.strategies[1].tree.children.slice(1), baseline.strategies[1].tree.children.slice(1));
    assert.equal(parent.id, 'follow-up');
    assert.equal(parent.type, 'terminal');
    assert.equal(parent.name, 'follow-up');
    assert.equal(parent.prob, '0.25');
    assert.equal(parent.cost, '40');
    assert.equal(parent.effect, '0.2');
    assert.equal(parent.time, '1');
    assert.deepEqual(parent.children, []);
    assert.equal(await box(second.id, 'follow-up').getAttribute('aria-pressed'), 'true');
    assert.equal(await box(second.id, 'final').count(), 0);
    const result = await engine();
    assert.equal(result.valid, true, JSON.stringify(result.errors));
    assert.equal(result.results[1].cost, 10);
    assert.equal(result.results[1].effect, 0.05);
    await action('undo').click();
    assert.deepEqual((await get()).strategies, baseline.strategies);
    await action('redo').click();
    assert.deepEqual((await get()).strategies, revised.strategies);

    // Save and reopen using the same file controls as students.
    const pending = page.waitForEvent('download');
    await action('save').click();
    const file = path.join(folder, 'edited.json');
    await (await pending).saveAs(file);
    assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).strategies, revised.strategies);
    await install(await template('blank_hybrid'));
    const picker = page.waitForEvent('filechooser');
    await action('import').click();
    await (await picker).setFiles(file);
    await page.waitForFunction(() => ModelLab.getProject().strategies[0].tree.id === 'entry' && !ModelLab.getState().ioBusy);
    assert.deepEqual((await get()).strategies, revised.strategies);

    // Deleting a nonterminal removes its descendants. Surviving explicit inputs need review.
    await box(first.id, 'follow-up').click();
    await remove.click();
    const pruned = await get();
    assert.deepEqual(pruned.strategies[0].tree.children, baseline.strategies[0].tree.children.slice(1));
    assert.deepEqual(pruned.strategies[1], revised.strategies[1]);
    assert.equal((await engine()).valid, false);
    assert.match(await page.locator('[data-pw-total]').innerText(), /75%/);
    const popupCount = confirmations.length;
    await box(first.id, 'entry').press('Delete');
    assert.equal(await remove.isVisible(), false);
    assert.equal(confirmations.length, popupCount);
    assert.deepEqual((await get()).strategies, pruned.strategies);
    console.log('PASS selected-box deletion, cancellation, last-child payoffs, Undo/Redo, save/reopen, strategy isolation and remaining probabilities');

    const hybrid = await template('blank_hybrid');
    const [arm] = hybrid.strategies;
    const cohort = arm.tree;
    arm.tree = {...leaf('upstream', '1', '27', '0.4'), type:'decision', children:[cohort]};
    await install(hybrid);
    const baselineHybrid = await get();
    await box(arm.id, cohort.id).click();
    await remove.click();
    const editedHybrid = await get();
    assert.equal(editedHybrid.strategies[0].tree.type, 'terminal');
    assert.deepEqual(editedHybrid.strategies[0].tree.children, []);
    assert.equal(editedHybrid.strategies[0].tree.cost, '27');
    assert.deepEqual(editedHybrid.strategies[1], baselineHybrid.strategies[1]);
    assert.equal((await engine()).valid, true);
    await action('undo').click();
    assert.deepEqual((await get()).strategies, baselineHybrid.strategies);
    console.log('PASS nested Markov box, final decision option and undamaged comparator cohort');

    // A sole outcome can also be merged into a zero-payoff parent without losing its rewards.
    const collapsible = structuredClone(baseline);
    const event = collapsible.strategies[0].tree.children[0];
    Object.assign(event, {cost:'0', effect:'0', time:'0', payoffMode:'direct'});
    Object.assign(event.children[0], {payoffMode:'utility', utility:'0.7', years:'2', time:'2', pathway:'Resolved'});
    await install(collapsible);
    const economicTotals = async () => (await engine()).results.map(r => [r.cost, r.effect]);
    const beforeMerge = await economicTotals();
    await box(first.id, 'final').click();
    await merge.click();
    const mergedNode = (await get()).strategies[0].tree.children[0];
    assert.equal(mergedNode.type, 'terminal');
    assert.equal(mergedNode.id, event.id);
    assert.equal(mergedNode.name, event.name);
    assert.equal(mergedNode.prob, event.prob);
    for (const key of ['cost','effect','payoffMode','utility','years','time','pathway']) {
      assert.equal(mergedNode[key], event.children[0][key], key);
    }
    assert.deepEqual(await economicTotals(), beforeMerge);
    await action('undo').click();
    assert.deepEqual((await get()).strategies, collapsible.strategies);

    await page.locator('#simple-settings summary').click();
    await action('switch-editor').click();
    await page.locator('#node-picker').selectOption('final');
    await action('merge-outcome').click();
    assert.deepEqual((await get()).strategies[0].tree.children[0], mergedNode);
    await action('undo').click();
    await page.locator('#node-picker').selectOption('final');
    await action('delete-node').click();
    const deletedParent = (await get()).strategies[0].tree.children[0];
    assert.equal(deletedParent.type, 'terminal');
    assert.equal(deletedParent.cost, '0');
    assert.equal(deletedParent.effect, '0');
    await page.locator('#node-picker').selectOption('entry');
    assert.equal(await action('delete-node').isDisabled(), true);
    assert.equal(await action('merge-outcome').isVisible(), false);
    await action('switch-editor').click();
    console.log('PASS lossless payoff/label merge and full-editor consistency');

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await fs.rm(folder, {recursive:true, force:true});
  }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
