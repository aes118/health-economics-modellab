'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

function close(actual, expected) {
  assert.ok(typeof actual === 'number' && Math.abs(actual - expected) < 1e-8,
    'Expected ' + expected + ', got ' + actual);
}
const inputs = p => [p.parameters, p.states, p.strategies, p.settings];

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'model-sensitivity-'));
  try {
    const page = await browser.newPage({offline:true, acceptDownloads:true});
    page.setDefaultTimeout(8000);
    page.on('dialog', d => d.accept());
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const html = process.argv[2] || path.join(__dirname, '../../Health_Economics_ModelLab.html');
    await page.goto(pathToFileURL(path.resolve(html)).href);
    const get = () => page.evaluate(() => ModelLab.getProject());
    const install = model => page.evaluate(p => ModelLab.setProject(p), model);
    const template = name => page.evaluate(s => ModelTemplates.get(s), name);
    const nav = () => page.locator('.main-nav [data-tab="sensitivity"]').click();
    const ui = page.locator('[data-student-sensitivity]');
    const field = k => ui.locator('[data-ss-field="' + k + '"]');
    const click = k => ui.locator('[data-ss-action="' + k + '"]').first().click();
    const globalAction = k => page.locator('[data-action="' + k + '"]').first().click();
    async function enter(el, value) {
      await el.fill(String(value));
      await el.press('Tab');
    }
    async function add(key) {
      await field('add-input').selectOption(key);
      await click('add-input');
    }
    function leaf(id, name, prob, cost, effect) {
      return {id, name, prob, cost, effect, type:'terminal', time:'0', payoffMode:'direct', children:[]};
    }

    const tree = await template('blank_tree');
    Object.assign(tree.settings, {outcome:'custom', outcomeLabel:'Recovery score', outcomeUnit:'score point', wtp:0});
    tree.parameters = [{name:'visit_fee', value:40, low:25, high:60, distribution:'fixed'}];
    const [standard, enhanced] = tree.strategies;
    standard.name = 'Standard follow-up';
    enhanced.name = 'Enhanced follow-up';
    standard.tree = {...leaf('referral', 'Initial referral', '1', '0', '0'), type:'chance', children:[
      leaf('visit', 'Referred to clinic', '0.25', 'visit_fee + 100', '0.9'),
      leaf('home', 'Routine care', 'auto', 'visit_fee', '0.5')
    ]};
    enhanced.tree = leaf('enhanced', 'Follow-up complete', '1', '2 * visit_fee', '0.7');
    enhanced.initialCost = standard.initialCost = '0';
    await install(tree);
    const base = await get();
    const catalog = await page.evaluate(() => ModelSensitivityInputs.catalog(ModelLab.getProject()));
    const probability = catalog.find(f => f.base === 25 && (f.group + f.label).includes('Referred to clinic')).key;
    const fee = catalog.find(f => f.base === 40 && (f.group + f.label).includes('visit_fee')).key;
    await nav();
    await add(probability);
    await enter(field('low'), 15);
    await enter(field('high'), 45);
    await click('run');
    assert.match(await ui.locator('[data-ss-oneway-results]').innerText(), /Referred to clinic/);
    assert.deepEqual(inputs(await get()), inputs(base));

    // Standard cost is fee + 100p; enhanced cost is twice the fee.
    const checks = await page.evaluate(({probability, fee}) => {
      const p = ModelLab.getProject();
      const one = ModelSensitivityAnalysis.oneWay(p, [{key:probability, low:15, high:45}, {key:fee, low:25, high:60}]);
      const multi = ModelSensitivityAnalysis.compareScenarios(p, [
        {id:'both', name:'Joint change', overrides:[{key:fee, value:60}, {key:probability, value:45}]},
        {id:'invalid', name:'Invalid probability', overrides:[{key:probability, value:110}]},
        {id:'stale', name:'Removed input', overrides:[{key:'missing', label:'Former cost', value:10}]}
      ]);
      const explicit = structuredClone(p);
      explicit.strategies[0].tree.children[1].prob = '0.75';
      const changed = ModelSensitivityInputs.apply(explicit, [{key:probability, value:45}]);
      const complement = ModelEngine.run(changed).results[0].paths.find(row => row.nodeId === 'home').probability;
      return {one, multi, complement};
    }, {probability, fee});
    const out = checks.one;
    assert.equal(out.valid, true, JSON.stringify(out.errors));
    close(out.base.deltaCost, 15);
    close(out.base.deltaEffect, 0.10);
    assert.equal(out.base.inmb, null);
    const varied = out.rows.find(r => r.key === probability);
    close(varied.lowResult.deltaCost, 25);
    close(varied.highResult.deltaCost, -5);
    close(varied.lowResult.deltaEffect, 0.14);
    close(varied.highResult.deltaEffect, 0.02);
    close(checks.complement, 0.55);
    const named = out.rows.find(r => r.key === fee);
    close(named.lowResult.deltaCost, 0);
    close(named.highResult.deltaCost, 35);
    assert.equal(out.rows[0].key, fee);
    const [joint, invalid, stale] = checks.multi.rows;
    assert.equal(joint.valid, true);
    close(joint.result.deltaCost, 15);
    close(joint.result.deltaEffect, 0.02);
    assert.ok(!invalid.valid && invalid.errors.length);
    assert.ok(!stale.valid && stale.errors.length);
    console.log('PASS direct percentages, linked remainders, shared fees, custom outcome and invalid scenarios');

    await click('scenarios');
    async function saveScenario(name, key, value) {
      await click('new-scenario');
      await enter(field('name'), name);
      await add(key);
      await enter(field('value'), value);
      await click('save-scenario');
    }
    await saveScenario('Lower fee', fee, 25);
    await saveScenario('More referrals', probability, 45);
    const summary = ui.locator('[data-ss-scenario-results]');
    assert.match(await summary.innerText(), /Lower fee/);
    assert.match(await summary.innerText(), /More referrals/);
    assert.deepEqual(inputs(await get()), inputs(base));
    const location = path.join(directory, 'student-model.json');
    const pending = page.waitForEvent('download');
    await globalAction('save');
    await (await pending).saveAs(location);
    assert.deepEqual(inputs(JSON.parse(await fs.readFile(location, 'utf8'))), inputs(base));
    const cohort = await template('recovery_markov');
    await install(cohort);
    const picker = page.waitForEvent('filechooser');
    await globalAction('import');
    await (await picker).setFiles(location);
    await page.waitForFunction(() => ModelLab.getProject().strategies[0].name === 'Standard follow-up' && !ModelLab.getState().ioBusy);
    await nav();
    await click('scenarios');
    assert.match(await summary.innerText(), /Lower fee/);
    assert.match(await summary.innerText(), /More referrals/);
    await click('edit-scenario');
    await enter(field('name'), 'Fee update');
    await click('save-scenario');
    assert.match(await summary.innerText(), /Fee update/);
    await click('delete-scenario');
    assert.equal(await ui.locator('[data-ss-action="edit-scenario"]').count(), 1);
    assert.deepEqual(inputs(await get()), inputs(base));
    console.log('PASS two named scenarios, edit/delete and saved-model round trip with intact base model');

    cohort.settings.cycles = 2;
    cohort.settings.cycleLength = 0.5;
    cohort.strategies[0].initialCost = '10';
    cohort.states = [{id:'stable', name:'Stable', initial:'1', cost:'1000', utility:'0.8', death:false}];
    cohort.strategies[0].transitions = {stable:{stable:'1'}};
    await install(cohort);
    const scan = await page.evaluate(() => {
      const p = ModelLab.getProject();
      const chosen = ModelSensitivityInputs.catalog(p).find(f => f.base === 500 && /cost/i.test(f.label));
      return {key:chosen.key, result:ModelSensitivityAnalysis.oneWay(p, [{key:chosen.key, low:250, high:750}])};
    });
    assert.equal(scan.result.valid, true, JSON.stringify(scan.result.errors));
    assert.equal(scan.result.metric, 'cost');
    close(scan.result.base.cost, 1010);
    close(scan.result.rows[0].lowResult.cost, 510);
    close(scan.result.rows[0].highResult.cost, 1510);
    close(scan.result.rows[0].highResult.effect, 0.8);
    assert.equal(scan.result.base.deltaCost, null);
    await nav();
    await click('oneway');
    await add(scan.key);
    await enter(field('low'), 250);
    await enter(field('high'), 750);
    await click('run');
    assert.match(await ui.locator('[data-ss-oneway-results]').innerText(), /1,?510/);
    assert.deepEqual(errors, []);
    console.log('PASS single cohort, absolute costs and QALYs, half-year cycles');
  } finally {
    await browser.close();
    await fs.rm(directory, {recursive:true, force:true});
  }
}
main().catch(error => {console.error(error); process.exitCode = 1;});
