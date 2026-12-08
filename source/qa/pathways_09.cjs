/* Offline student workflows. Run: node source/qa/pathways_09.cjs [HTML] [output directory]
 * Requires Playwright and an installed Chromium browser (set CHROME_PATH if necessary).
 * Model construction and edits use the rendered interface; the API is used for readback.
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const file = path.resolve(process.argv[2] || path.join(__dirname, '../../Health_Economics_ModelLab.html'));
const output = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), 'modellab-pathways-')));
fs.mkdirSync(output, { recursive: true });

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-8, 'Expected ' + expected + ', got ' + actual);
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROME_PATH || undefined,
  });
  try {
    const context = await browser.newContext({ offline: true, acceptDownloads: true, viewport: { width: 1280, height: 850 } });
    const page = await context.newPage();
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => { if (/^https?:/.test(req.url())) requests.push(req.url()); });
    page.on('dialog', dialog => dialog.accept());
    page.setDefaultTimeout(7000);
    await page.goto(pathToFileURL(file).href);
    const project = () => page.evaluate(() => ModelLab.getProject());
    const strategy = async index => (await project()).strategies[index];
    const action = name => page.locator('[data-action="' + name + '"]').first();
    const pathAction = name => page.locator('[data-pw-action="' + name + '"]').first();
    const build = () => page.locator('.main-nav [data-tab="build"]').click();
    const branchView = () => page.locator('#student-pathways');
    const selectNode = id => branchView().locator('[data-pw-node="' + id + '"]').first().click();
    const selectArm = id => branchView().locator('[data-pw-strategy="' + id + '"]').first().click();
    async function enter(el, value) {
      await el.fill(String(value));
      await el.press('Tab');
    }
    async function editNode(id, values) {
      await selectNode(id);
      for (const [key,value] of Object.entries(values)) {
        const field = page.locator('[data-pw-inspector] [data-pw-field="' + key + '"][data-pw-owner="' + id + '"]').first();
        if (!await field.isVisible()) {
          const details = field.locator('xpath=ancestor::details[not(@open)][1]/summary');
          if (await details.count()) await details.click();
        }
        await enter(field, value);
      }
    }
    async function newModel(type) {
      await action('new').click();
      for (const id of ['tree','markov','hybrid']) assert.ok(await page.locator('[data-new-type="'+id+'"]').isVisible());
      await page.locator('[data-new-type="'+type+'"]').click();
    }
    async function run() {
      await action('run').click();
      const result = await page.evaluate(() => ModelLab.getResult());
      assert.equal(result.valid,true,result.errors.join(' '));
      return result.results;
    }
    async function roundTrip(name) {
      const before = await project();
      const download = page.waitForEvent('download');
      await action('save').click();
      const d = await download;
      assert.equal(await d.failure(),null);
      const filename=path.join(output,name+'.json');
      await d.saveAs(filename);
      const json = JSON.parse(fs.readFileSync(filename,'utf8'));
      assert.deepEqual(json.strategies,before.strategies);
      const picker = page.waitForEvent('filechooser');
      await action('import').click();
      await (await picker).setFiles(filename);
      await page.waitForFunction(()=>!ModelLab.getState().ioBusy);
      assert.deepEqual((await project()).strategies,before.strategies);
    }
    async function enterMatrices() {
      const p = await project();
      for (let i=0;i<p.strategies.length;i++) {
        const arm=p.strategies[i], states=p.type==='markov'?p.states:arm.tree.markovModel.states;
        for (const [from,to,value] of [[0,1,i===0?'0.10':'0.10 * 0.8'],[0,2,'0.01'],[1,0,'0'],[1,2,'0.02']]) {
          await enter(page.getByLabel(arm.name+': '+states[from].name+' to '+states[to].name,{exact:true}),value);
        }
      }
    }

    // Create two competing treatments. In treatment 1, the first uncertain event
    // leads to a decision, whose selected option then has its own uncertain outcome.
    await newModel('tree');
    await branchView().waitFor();
    const [arm,other]=(await project()).strategies;
    await selectArm(other.id);
    await editNode(other.tree.children[0].id,{prob:0.4});
    const untouched=await strategy(1);
    await selectArm(arm.id);
    assert.equal(await pathAction('attach-cohort').count(),0);
    const root=arm.tree.id, [initialGood,initialPoor]=arm.tree.children;
    await editNode(root,{name:'First assessment'});
    await editNode(initialGood.id,{prob:0.6});
    await editNode(initialPoor.id,{name:'Observation',cost:12,effect:0.5});
    await selectNode(initialGood.id);
    await pathAction('split-decision').click();
    const decision=(await strategy(0)).tree.children[0];
    assert.equal(decision.type,'decision');
    await editNode(decision.id,{name:'Choose the next treatment'});
    await editNode(decision.children[1].id,{name:'Observation',cost:5,effect:0.25});
    await selectNode(decision.children[0].id);
    await pathAction('split-chance').click();
    const chance=(await strategy(0)).tree.children[0].children[0];
    assert.equal(chance.type,'chance');
    await editNode(chance.id,{name:'Recovery'});
    await editNode(chance.children[0].id,{name:'Intensive follow-up',prob:0.25,cost:100,effect:1});
    await editNode(chance.children[1].id,{name:'Home follow-up',prob:'auto',cost:20,effect:1});
    assert.match(await page.locator('[data-pw-path]').innerText(),/First assessment.*Choose the next treatment.*Recovery.*Home follow-up/s);
    assert.equal(await pathAction('attach-cohort').count(),0);
    const beforeFolding=await strategy(0);
    await page.locator('[data-pw-fold="'+chance.id+'"]').click();
    assert.equal(await branchView().locator('[data-pw-node="'+chance.children[1].id+'"]').isVisible(),false);
    await page.locator('[data-pw-fold="'+chance.id+'"]').click();
    assert.ok(await branchView().locator('[data-pw-node="'+chance.children[1].id+'"]').isVisible());
    assert.deepEqual(await strategy(0),beforeFolding);

    // Twelve siblings prove the last branch can be named, edited and included in totals.
    for (let i=0; i<10; i++) {
      await selectNode(root);
      await pathAction('add-branch').click();
      const children=(await strategy(0)).tree.children;
      assert.equal(children.length,3+i);
      await editNode(children.at(-1).id,{name:'Referral '+(i+1),prob:i===9?0.1:0});
    }
    const last=(await strategy(0)).tree.children.at(-1);
    await editNode(last.id,{cost:50,effect:0.2});
    await editNode(last.id,{name:'Temporary label'});
    await action('undo').click();
    assert.equal((await strategy(0)).tree.children.at(-1).name,'Referral 10');
    assert.deepEqual(await strategy(1),untouched);
    assert.equal(await pathAction('attach-cohort').count(),0);
    await page.setViewportSize({width:390,height:844});
    await selectNode(chance.children[0].id);
    assert.ok(await page.locator('[data-pw-path]').isVisible());
    const dimensions=await page.evaluate(()=>[document.documentElement.clientWidth,document.documentElement.scrollWidth]);
    assert.ok(dimensions[1]<=dimensions[0]+1,'Decision tree causes horizontal page overflow: '+dimensions);
    await page.setViewportSize({width:1280,height:850});
    const result=(await run())[0];
    near(result.cost,32.6);
    near(result.effect,0.77);
    near(result.paths.find(p=>p.nodeId===last.id).probability,0.1);
    near(result.paths.find(p=>p.nodeId===chance.children[0].id).probability,0.15);
    assert.ok(result.policy.some(p=>p.nodeId===decision.id && p.selectedChildId===chance.id));
    const reported=page.locator('[data-strategy-paths="'+arm.id+'"]');
    assert.ok(await reported.isVisible());
    assert.match(await reported.innerText(),/Referral 10/);
    const intensive=reported.locator('[data-path-node="'+chance.children[0].id+'"]');
    assert.match(await intensive.innerText(),/0\.6\s*×\s*0\.25/);
    assert.match(await intensive.innerText(),/15%/);
    await roundTrip('nested-tree');
    const reopened=(await run())[0];
    near(reopened.cost,32.6);
    near(reopened.effect,0.77);
    console.log('PASS ordinary tree: 12 sibling branches, nested chance/decision, rollback, conditional path probabilities, untouched comparator, Undo and JSON save/open');

    // One decision, two independent three-state transition matrices.
    await newModel('markov');
    await page.locator('#student-editor').waitFor();
    await page.locator('[data-st-add-arm]').click();
    await enterMatrices();
    const [a,b]=(await project()).strategies;
    const states=(await project()).states;
    const flows=page.locator('details[data-st-flow]');
    assert.equal(await flows.count(),2);
    await flows.first().locator('summary').click();
    await flows.first().locator('[data-st-flow-from]').selectOption(states[0].id);
    assert.match(await flows.first().locator('[data-st-flow-result]').innerText(),/10\s?%/);
    assert.equal(await page.locator('[data-pw-action="attach-cohort"]').count(),0);
    const markov=await run();
    near(markov[0].trace[1].states[states[1].id]*1000,100);
    near(markov[1].trace[1].states[states[1].id]*1000,80);
    assert.equal(markov[0].id,a.id);assert.equal(markov[1].id,b.id);
    assert.equal(await page.locator('.patient-count-table').count(),2);
    console.log('PASS Markov model: state flow and independent transition matrices reproduce 100 vs 80 patients');

    // The same state movement after a chance branch is conditional on reaching it.
    await newModel('hybrid');
    await branchView().waitFor();
    const hybrid=await project();
    await page.locator('[data-build-tab="cohorts"]').click();
    await enterMatrices();
    await page.locator('[data-build-tab="tree"]').click();
    await selectArm(hybrid.strategies[0].id);
    await selectNode(hybrid.strategies[0].tree.id);
    await pathAction('split-chance').click();
    const mixed=(await strategy(0)).tree;
    const embedded=mixed.children.find(c=>c.type==='markov');
    const end=mixed.children.find(c=>c.type==='terminal');
    assert.ok(embedded&&end);
    await editNode(mixed.id,{name:'Eligibility'});
    await editNode(embedded.id,{prob:0.25});
    await editNode(end.id,{name:'No follow-up',prob:'auto'});
    // Attach a second cohort, then Undo. Applying it must change only this child.
    const firstModel=JSON.stringify(embedded.markovModel);
    await pathAction('attach-cohort').click();
    assert.equal((await strategy(0)).tree.children.find(c=>c.id===end.id).type,'markov');
    await action('undo').click();
    assert.equal((await strategy(0)).tree.children.find(c=>c.id===end.id).type,'terminal');
    assert.equal(JSON.stringify((await strategy(0)).tree.children.find(c=>c.id===embedded.id).markovModel),firstModel);
    // Of the remaining 75%, a further 20% enter a different cohort.
    await selectNode(end.id);
    await pathAction('split-chance').click();
    const secondEvent=(await strategy(0)).tree.children.find(c=>c.id===end.id);
    await editNode(end.id,{name:'Delayed assessment'});
    const secondCohort=secondEvent.children[0];
    await editNode(secondCohort.id,{name:'Second programme',prob:0.2});
    await pathAction('attach-cohort').click();
    await pathAction('edit-cohort').click();
    await page.locator('#student-editor').waitFor();
    await enterMatrices();
    await action('apply-branch').click();
    await branchView().waitFor();
    const hybridResults=await run();
    const [branch,secondary]=hybridResults[0].embeddedMarkov;
    near(branch.probability,0.25);
    near(branch.probability*1000*branch.result.trace[1].states[states[1].id],25);
    near(secondary.probability,0.15);
    near(secondary.probability*1000*secondary.result.trace[1].states[states[1].id],15);
    near(hybridResults[1].embeddedMarkov[0].probability,1);
    const counts=page.getByRole('tab',{name:'Patients, costs and utilities',exact:true});
    await counts.click();
    assert.equal(await page.locator('.patient-count-table').count(),3);
    assert.match(await page.locator('.patient-counts').innerText(),/250/);
    await roundTrip('mixed-hybrid');
    const restoredBranches=(await run())[0].embeddedMarkov;
    near(restoredBranches[0].probability,0.25);
    near(restoredBranches[1].probability,0.15);
    console.log('PASS hybrid: chance before existing cohort, add/undo, new nested cohort edit/apply, 250 and 150 entrants, three patient count charts, and saved results');
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    console.log('PASS no external requests or uncaught browser errors');
  } finally { await browser.close(); }
}
main().catch(err=>{console.error(err);process.exitCode=1;});
