/* Run against an assembled HTML. Optional dev dependency: playwright.
   node qa/browser_07.cjs [HTML] [output-directory] [journey-or-all]
   CHROME_PATH selects an installed Chromium browser. Student use needs none of these tools. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {pathToFileURL} = require('node:url');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {chromium} = require('playwright');

const html = path.resolve(process.argv[2] || path.join(__dirname, '../deliverables/Health_Economics_ModelLab.html'));
const out = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), 'modellab-browser-')));
const selected = process.argv[4] || 'all';
fs.mkdirSync(out, {recursive:true});
const executablePath = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome',
  '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(candidate => fs.existsSync(candidate));
const close = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} differs from ${expected}`);
let browser, context, page;
const runtimeErrors = [], networkRequests = [], checks = [];
const control = selector => page.locator(selector).first();
const click = selector => control(selector).click();
const model = () => page.evaluate(() => ModelLab.getProject());
const results = () => page.evaluate(() => ModelLab.getResult());
const active = condition => selected === 'all' || selected === condition;
function passed(message) { checks.push(message); console.log('PASS', message); }
const cssAttr = value => JSON.stringify(value);
const scope = (part, key) => `[data-scope="${part}"][data-field="${key}"]`;
const tableCell = key => `#model-input-tables [data-mi-path=${cssAttr(JSON.stringify(key))}]`;
async function edit(selector, value) {
  const input = control(selector);
  if (await input.evaluate(el => el.tagName === 'SELECT')) await input.selectOption(String(value));
  else { await input.fill(String(value)); await input.press('Tab'); }
}
async function chooseNew(type) {
  await click('[data-action="new"]');
  for (const kind of ['tree','markov','hybrid']) assert(await control(`[data-guided-type="${kind}"]`).isVisible());
  const details = control('.direct-choice');
  if (await details.count() && !await details.evaluate(el => el.open)) await details.locator('summary').click();
  await click(`[data-new-type="${type}"]`);
}
async function example(id) {
  await click('[data-action="examples"]');
  await click(`[data-template="${id}"]`);
}
async function download(selector, basename) {
  const promise = page.waitForEvent('download');
  await click(selector);
  const dl = await promise;
  assert.equal(await dl.failure(), null);
  const file = path.join(out, basename || dl.suggestedFilename());
  await dl.saveAs(file);
  assert.ok(fs.statSync(file).size > 20, 'Empty download ' + file);
  return file;
}
async function office(kind, name) {
  await click('[data-action="export-menu"]');
  return download(`[data-action="export-file-${kind}"]`, name);
}
async function openFile(file) {
  const pending = page.waitForEvent('filechooser');
  await click('[data-action="import"]');
  await (await pending).setFiles(file);
  await page.waitForFunction(() => !ModelLab.getState().ioBusy);
}
async function dismiss() {
  const closeButton = control('#modal-root [data-close-modal]');
  if (await closeButton.isVisible()) await closeButton.click();
}
async function screenCheck(name, width, height) {
  await page.setViewportSize({width,height});
  await page.screenshot({path:path.join(out, name+'.png')});
  const overflow = await page.evaluate(() => ({width:document.documentElement.clientWidth, content:document.documentElement.scrollWidth}));
  assert.ok(overflow.content <= overflow.width+1, name + ' page overflow '+JSON.stringify(overflow));
}
async function migraine() {
  await chooseNew('tree');
  assert.equal((await model()).settings.currency,'USD');
  assert.equal(await page.locator('[data-action="add-node"][data-type="markov"],[data-action="enable-hybrid"],[data-action="convert-hybrid"]').count(),0);
  await edit(scope('project','name'),'Migraine rebuilt in browser');
  await edit(scope('settings','outcome'),'custom');
  await edit(scope('settings','currency'),'Cost units');
  await edit(scope('settings','wtp'),0);
  const outcomes = ['No recurrence','Recurrence','Endures attack','Relief after ER','Hospitalisation'];
  const branches = [[0,0],[0,1],[1,0],[1,1,0],[1,1,1]];
  const allCosts = [[16.10,32.20,16.10,79.26,1172],[1.32,2.64,1.32,64.45,1157]];
  const allProbs = [[.558,.594,.92,.998],[.379,.703,.92,.998]];
  const effects = [1,.9,-.3,.1,-.3];
  for (let i=0;i<2;i++) {
    const strategy=(await model()).strategies[i];
    const lookup = async idx => {
      const entry = (await model()).strategies[i].tree;
      return idx.reduce((node,k)=>node.children[k],entry);
    };
    const selectNode = async idx => control('#node-picker').selectOption((await lookup(idx)).id);
    const addTwo = async (idx,name) => {
      await selectNode(idx);
      await edit(scope('node','name'),name);
      await edit(scope('node','effect'),'0');
      await click('[data-action="add-node"][data-type="terminal"]');
      await selectNode(idx);
      await click('[data-action="add-node"][data-type="terminal"]');
    };
    await click(`.side-panel [data-strategy="${strategy.id}"]`);
    await click('[data-build-tab="tree"]');
    await edit(scope('strategy','name'),['Sumatriptan','Caffeine/ergotamine'][i]);
    await addTwo([0],'Relief'); await addTwo([1],'No relief'); await addTwo([1,1],'ER');
    for(let j=0;j<branches.length;j++) {
      await selectNode(branches[j]);
      await edit(scope('node','name'),outcomes[j]);
      await edit(scope('node','pathway'),String.fromCharCode(65+i*5+j));
    }
    await click('[data-build-tab="inputs"]');
    const key=(branch,field)=> ['strategies',i,'tree',...branch.flatMap(n=>['children',n]),field];
    const setValue = async (branch,field,value) => {
      const m=await model();
      const literal=(await lookup(branch))[field];
      const pi=m.parameters.findIndex(p=>p.name===literal);
      const inputKey=pi<0?key(branch,field):['parameters',pi,'value'];
      await edit(tableCell(inputKey),value);
    };
    for (const [k,parent] of [[],[0],[1],[1,1]].entries()) {
      await setValue([...parent,0],'prob',allProbs[i][k]);
      await setValue([...parent,1],'prob','auto');
    }
    for(let j=0;j<branches.length;j++) {
      await setValue(branches[j],'cost',allCosts[i][j]);
      await setValue(branches[j],'effect',effects[j]);
    }
  }
  await click('[data-action="run"]');
  const result=await results();
  assert.equal(result.valid,true,JSON.stringify(result.errors));
  for(let i=0;i<2;i++){
    assert.equal(result.results[i].paths.length,5);
    close(result.results[i].cost,[22.0580389728,4.713437328][i]);
    close(result.results[i].effect,[.416860912,.201275956][i]);
    close(result.results[i].paths.reduce((a,p)=>a+p.probability,0),1);
  }
  close((result.results[0].cost-result.results[1].cost)/(result.results[0].effect-result.results[1].effect),80.45367342237);
  const saved=await download('[data-action="save"]','migraine.json');
  const before=await model();
  await example('treatment_tree');
  await openFile(saved);
  assert.deepEqual(await model(),before);
  passed('Built both migraine arms from a blank tree, entered all ten rewards and branch probabilities in tables, reconciled costs, effects and ICER, saved and reopened JSON with storage denied');
}
async function cohort() {
  await chooseNew('markov');
  assert.equal((await model()).strategies.length,1);
  // Use the historical known-answer cohort for the numeric check after exercising New.
  await openFile(path.resolve(__dirname,'../../examples/blank_markov_single.json'));
  await edit(scope('settings','cycles'),3);
  await edit(scope('settings','discountCost'),0);
  await edit(scope('settings','discountEffect'),0);
  await click('[data-build-tab="inputs"]');
  await edit(tableCell(['states',0,'cost']),200);
  await edit(tableCell(['states',1,'utility']),.5);
  // A terminal switch should commit the active numeric cell before running.
  await control(tableCell(['states',0,'initial'])).fill('.7');
  await click('[data-action="run"]');
  assert.equal((await results()).valid,false);
  await click('[data-action="undo"]');
  await click('[data-action="run"]');
  const result=await results();
  assert.equal(result.valid,true);
  const arm=result.results[0];assert.equal(arm.trace.length,4);assert.equal(arm.rewards.length,3);
  close(arm.trace[3].states.well,.729);
  const cohortTab=page.getByRole('tab',{name:'Cohort and cycles'});
  if(await cohortTab.count()){
    const comparison=page.getByRole('tabpanel').filter({visible:true});
    assert.doesNotMatch(await comparison.innerText(),/ICER|Comparator:|Highest NMB/);
    await page.getByRole('tab',{name:'Expected outcomes'}).focus();await page.keyboard.press('ArrowRight');
    assert.equal(await cohortTab.getAttribute('aria-selected'),'true');
    assert.match(await control('[data-cycle-readout]').innerText(),/initial distribution/i);
    await click('[data-cycle-step="1"]');assert.match(await control('[data-cycle-readout]').innerText(),/end of cycle 1/i);
    await edit('[data-cycle-index]',3);
    assert.match(await control('[data-cycle-readout]').innerText(),/729/);
    assert(await control('[data-cycle-step="1"]').isDisabled());
    passed('Keyboard changed results view; inspected initial and final state counts and per-cycle rewards, including 729 people still well at boundary 3');
  }else assert.doesNotMatch(await control('.kpi-grid').textContent(),/ICER|Comparator|Highest NMB/);
  await screenCheck('cohort-laptop',1280,800);await screenCheck('cohort-narrow',768,900);
  await page.setViewportSize({width:1280,height:800});
  passed('Created a standalone cohort, edited shared state inputs and the horizon, rejected an invalid distribution, undid it and checked three cycles, four boundaries and a one-cohort summary');
}
async function hybrid() {
  await chooseNew('hybrid');
  assert.equal((await model()).strategies.length,2);
  const before=await model();
  await click('[data-action="wizard"]');
  await click('[data-wizard-action="next"]');
  await click('[data-wizard-action="edit-markov"]');
  await edit('[data-wizard-kind="project"][data-wizard-field="name"]','Cancelled inner draft');
  await click('[data-wizard-action="cancel"]');
  assert.equal(await page.evaluate(()=>ModelWizard.getDraft().type),'tree');
  await click('[data-wizard-action="cancel"]');
  assert.deepEqual(await model(),before);
  await example('hiv_decision_markov');
  await click('[data-action="edit-markov"]');
  await edit(scope('settings','cycles'),8);
  await click('[data-action="apply-branch"]');
  assert.equal((await model()).strategies[0].tree.markovModel.settings.cycles,8);
  await click('[data-action="undo"]');
  await click('[data-action="run"]');
  const combined=await results();assert.equal(combined.valid,true);
  await example('hiv_markov');
  await click('[data-action="run"]');
  const standalone=await results();
  for(let i=0;i<2;i++){
    close(combined.results[i].cost,standalone.results[i].cost);
    close(combined.results[i].effect,standalone.results[i].effect);
  }
  close(standalone.results[0].cost,44613.850822135435);
  close(standalone.results[1].effect,8.925505082046602);
  passed('Created a two-arm hybrid, cancelled a nested wizard edit, applied and undid an HIV branch edit and reproduced standalone HIV results');
}
async function reports() {
  await example('hiv_markov');
  await click('[data-tab="sensitivity"]');
  await click('[data-action="owsa"]');
  assert.equal(await page.evaluate(()=>ModelLab.getState().owsa?.valid),true);
  await edit('#psa-iterations',40);await edit('#psa-seed',914);
  async function runPsa(){
    await click('[data-action="psa"]');
    await page.waitForFunction(()=>!ModelLab.getState().busy);
    const draws=await page.evaluate(()=>ModelLab.getState().psa?.draws);
    assert.equal(draws.length,40);return draws;
  }
  const draws=await runPsa();assert.deepEqual(await runPsa(),draws);
  await edit('#psa-iterations',5000);
  await click('[data-action="psa"]');
  await click('[data-action="cancel-psa"]');
  await page.waitForFunction(()=>!ModelLab.getState().busy);
  await edit('#psa-iterations',40);await runPsa();
  await screenCheck('sensitivity-laptop',1280,800);
  await click('[data-tab="results"]');
  await office('results','browser-results.xlsx');
  await office('slides','browser-results.pptx');
  const workbook=await office('inputs','browser-inputs.xlsx');
  await click('[data-tab="results"]');
  await download('[data-download-svg]','browser-chart.svg');
  await click('[data-action="export"]');
  await download('#download-csv','browser-table.csv');
  await dismiss();
  const original=await model();
  await openFile(workbook);assert.match(await control('#modal-root').textContent(),/0 editable input|no changes|unchanged/i);
  await click('#confirm-workbook-import');assert.deepEqual(await model(),original);
  if(process.env.MODELLAB_PYTHON){
    const message=execFileSync(process.env.MODELLAB_PYTHON,[path.join(__dirname,'browser_07_office.py'),out],{encoding:'utf8'});
    console.log(message.trim());
    const changed=path.join(out,'one-cell-edit.xlsx');
    await openFile(changed);
    assert.match(await control('#modal-root').textContent(),/1 editable input|1 change/i);
    await dismiss();assert.deepEqual(await model(),original);
    await openFile(changed);await click('#confirm-workbook-import');await click('[data-action="run"]');
    const modified=await model();
    assert.equal(Number(modified.settings.cycles),15);
    assert.equal((await results()).results[0].trace.length,16);
    modified.settings.cycles=original.settings.cycles;assert.deepEqual(modified,original);
    await openFile(workbook);await click('#confirm-workbook-import');
    passed('Independent spreadsheet and slide readers opened actual downloads; cycle-level costs summed to each CEA total; one-cell workbook edit reviewed, cancelled, then accepted and rerun for 15 cycles');
  }
  await openFile({name:'broken.json',mimeType:'application/json',buffer:Buffer.from('{')});
  assert.deepEqual(await model(),original);
  await dismiss();
  await openFile(path.join(out,'browser-results.xlsx'));
  assert.deepEqual(await model(),original);await dismiss();
  await click('[data-build-tab="inputs"]');
  const stateCost=control(tableCell(['parameters', (await model()).parameters.findIndex(p=>p.name==='cost_A'),'value']));
  const editable=await stateCost.count()?stateCost:control('#model-input-tables input[data-mi-path]:visible:not([disabled]):not([readonly])');
  // Change a real editable input before testing stale export controls.
  const text=await editable.inputValue();
  await editable.fill(isNaN(Number(text))?text+' revised':String(Number(text)+.001));await editable.press('Tab');
  await click('[data-action="export-menu"]');
  assert(await control('[data-action="export-file-results"]').isDisabled());assert(await control('[data-action="export-file-slides"]').isDisabled());
  await dismiss();await click('[data-action="undo"]');
  passed('Ran and reproduced 40 paired PSA draws and one-way analysis, cancelled a 5,000-draw run, downloaded Excel, slides, SVG and CSV, reimported unchanged Excel and rejected malformed JSON/results workbook without replacing the model; stale snapshot exports disabled');
}
async function navigation(){
  await click('[data-action="new"]');
  await page.waitForFunction(()=>Boolean(document.activeElement?.closest('#modal-root')));
  // Tab and Shift+Tab stay inside the visible dialog, including collapsed details.
  for(const key of ['Tab','Shift+Tab']){
    for(let i=0;i<12;i++){
      await page.keyboard.press(key);
      assert(await page.evaluate(()=>!!document.activeElement.closest('[role="dialog"]')),'Dialog lost focus on '+key);
    }
  }
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'new');
  await example('hiv_markov');
  await page.setViewportSize({width:390,height:844});
  for(const tab of ['build','results','sensitivity','guide']){
    await click(`[data-tab="${tab}"]`);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),tab+' overflowed the mobile viewport');
  }
  await page.setViewportSize({width:1280,height:800});
  await click('[data-tab="build"]');await click('[data-build-tab="inputs"]');
  const original=await model();
  const index=original.parameters.findIndex(p=>p.name==='cost_A');
  const cell=control(tableCell(['parameters',index,'value']));
  await cell.fill('3100');
  const filter=control('select[data-mi-strategy]');
  await filter.click();
  await filter.press('Escape');
  await filter.selectOption(original.strategies[1].id);
  // Real pointer blur when selecting a dropdown must commit once.
  if(Number((await model()).parameters[index].value)!==3100){
    throw new Error('Switching strategies lost the focused cost_A edit');
  }
  const history=await page.evaluate(()=>ModelLab.getState().history.length);
  await filter.selectOption('all');await filter.selectOption(original.strategies[1].id);
  assert.equal(await page.evaluate(()=>ModelLab.getState().history.length),history);
  await click('[data-action="undo"]');assert.equal((await model()).parameters[index].value,original.parameters[index].value);
  await click('[data-action="redo"]');assert.equal((await model()).parameters[index].value,3100);
  await click('[data-action="undo"]');await click('[data-action="run"]');
  await page.emulateMedia({media:'print'});
  assert(!await control('.app-header').isVisible());
  const pdf=await page.pdf({path:path.join(out,'print-preview.pdf'),preferCSSPageSize:true,printBackground:true});
  assert(pdf.length>1000);
  await page.emulateMedia({media:'screen'});
  passed('Verified dialog keyboard loop and Escape focus return, 390 px page reflow, focused shared parameter edits on strategy change, filter-only history, undo/redo and Chromium print-to-PDF');
}
async function releaseFeatures(){
  await chooseNew('tree');
  await openFile(path.resolve(__dirname,'../../examples/blank_tree.json'));
  await click('[data-build-tab="inputs"]');
  const original=await model();
  const start=control(tableCell(['strategies',0,'tree','children',0,'cost']));
  async function paste(text){
    await start.focus();
    await start.evaluate((el,data)=>{
      const clipboardData=new DataTransfer();clipboardData.setData('text/plain',data);
      el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}));
    },text);
  }
  const history=await page.evaluate(()=>ModelLab.getState().history.length);
  await paste('225\t0.9\n750\t0.4');
  let edited=await model();
  assert.deepEqual(edited.strategies[0].tree.children.map(n=>[Number(n.cost),Number(n.effect)]),[[225,.9],[750,.4]]);
  assert.equal(await page.evaluate(()=>ModelLab.getState().history.length),history+1);
  await paste('401\t0.95\n803\tx');
  assert.deepEqual(await model(),edited);
  await click('[data-action="undo"]');assert.deepEqual(await model(),original);
  const linked=control(tableCell(['parameters',0,'value'])).locator('xpath=ancestor::*[contains(@class,"mi-expression")][1]');
  await linked.locator('[data-mi-link]').click();
  await linked.locator('[data-mi-detach]').click();
  let tree=await model();
  assert.equal(Number(tree.strategies[0].tree.children[0].prob),Number(tree.parameters[0].value));
  assert.equal(tree.parameters[0].name,'p_success');
  await click('[data-action="undo"]');
  assert.equal((await model()).strategies[0].tree.children[0].prob,'p_success');
  await edit(scope('project','name'),'Unexported workspace');
  tree=await model();
  await example('hiv_markov');await click('[data-action="new"]');await click('[data-action="restore-workspace"]');
  assert.deepEqual(await model(),tree);
  await click('[data-build-tab="tree"]');
  await click('[data-action="copy-tree"]');
  await dismiss();assert.deepEqual(await model(),tree);
  await click('[data-action="copy-tree"]');await click('#apply-tree-copy');
  let copied=await model();
  assert.notEqual(copied.strategies[0].tree.id,copied.strategies[1].tree.id);
  assert.equal(copied.strategies[1].name,tree.strategies[1].name);
  assert.equal(copied.strategies[1].initialCost,tree.strategies[1].initialCost);
  assert.equal(copied.strategies[1].tree.children[0].prob,'p_success');
  await click('[data-action="undo"]');assert.deepEqual(await model(),tree);
  await click(`.side-panel [data-strategy="${tree.strategies[0].id}"]`);
  await click('[data-build-tab="tree"]');
  await edit(scope('node','type'),'decision');
  await control('#node-picker').selectOption(tree.strategies[0].tree.children[0].id);
  await edit(scope('node','effect'),'p_success');
  await click('[data-build-tab="parameters"]');
  await edit('[data-scope="parameter"][data-field="distribution"][data-i="0"]','uniform');
  await click('[data-tab="sensitivity"]');
  await edit('#psa-iterations',40);
  async function policy(mode){
    await edit('#psa-policy',mode);await click('[data-action="psa"]');
    await page.waitForFunction(()=>!ModelLab.getState().busy);
    const output=await page.evaluate(()=>ModelLab.getState().psa);
    assert.equal(output.valid,true,JSON.stringify(output.errors));assert.equal(output.policyMode,mode);
    return output;
  }
  const optimized=await policy('reoptimize');
  const fixed=await policy('fixed-base');
  assert.equal(fixed.fixedPolicy.length,1);
  assert.deepEqual(fixed.draws.map(d=>d.parameters),optimized.draws.map(d=>d.parameters));
  assert.notDeepEqual(fixed.draws.map(d=>d.effect),optimized.draws.map(d=>d.effect));
  const json=await download('[data-action="save"]','policy.json');
  assert.equal(JSON.parse(fs.readFileSync(json)).analysis.policyMode,'fixed-base');
  await example('hiv_markov');await openFile(json);
  await click('[data-tab="sensitivity"]');assert.equal(await control('#psa-policy').inputValue(),'fixed-base');
  passed('Rectangular paste applied four literal values as one undo; rejected a bad block, detached a parameter and undid it, recovered a replaced model, copied a tree to the other strategy and undid it, and compared fixed versus optimised internal decisions under identical draws; policy survived JSON reimport');
}
async function persistentRecovery(){
  const priorPage=page;
  const normal=await browser.newContext({offline:true,viewport:{width:1280,height:800},acceptDownloads:true});
  try{
    page=await normal.newPage();page.setDefaultTimeout(4500);
    page.on('pageerror',e=>runtimeErrors.push(e.message));
    page.on('request',req=>{if(/^https?:/.test(req.url()))networkRequests.push(req.url());});
    page.on('dialog',d=>d.accept());
    await page.goto(pathToFileURL(html).href);
    await click('[data-action="switch-editor"]');
    await chooseNew('tree');
    await edit(scope('project','name'),'Recover after reload');
    const current=await model();
    await page.reload();
    assert.deepEqual(await model(),current);
    await example('hiv_markov');
    await page.reload();assert.equal((await model()).id,'hiv_markov');
    await click('[data-action="new"]');await click('[data-action="restore-workspace"]');
    assert.deepEqual(await model(),current);
    passed('With browser storage available, an edited model and the previous-workspace recovery point both survived a file-page reload');
  }finally{await normal.close();page=priorPage;}
}
async function conditionalBranch(){
  // Import a legacy hybrid without modelKind. Check published per-entrant and
  // per-original-person results against a hand calculation independent of the UI.
  await example('hiv_decision_markov');
  const project=await model();delete project.modelKind;
  const s=project.strategies[0], branch=s.tree;
  const annual=1.06;
  branch.time='2';branch.cost='11';branch.prob='.3';
  branch.markovModel.strategies[0].initialCost='10';
  s.initialCost='13';
  s.tree={id:'event',name:'Eligibility',type:'chance',cost:'7',children:[branch,
    {id:'skip',name:'No cohort entry',type:'terminal',cost:'30',effect:'0',prob:'auto',children:[]}]};
  async function importAndRun(){
    await openFile({name:'legacy-weighted.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
    await click('[data-action="run"]');
    const base=await results();assert.equal(base.valid,true,JSON.stringify(base.errors));return base.results[0];
  }
  const expected=44613.850822135435+10;
  let arm=await importAndRun();
  close(arm.cost,13+7+.3*(11+expected)/annual**2+.7*30);
  close(arm.embeddedMarkov[0].result.cost,expected);
  close(arm.embeddedMarkov[0].weightedCost,.3*expected/annual**2);
  const tab=page.getByRole('tab',{name:'Markov branches'});
  await tab.click();
  assert.match(await page.getByRole('tabpanel').filter({visible:true}).innerText(),/Expected entrants: 300/);
  branch.prob='0';arm=await importAndRun();
  close(arm.cost,50);close(arm.embeddedMarkov[0].weightedCost,0);
  await tab.click();
  const printed=await page.getByRole('tabpanel').filter({visible:true}).innerText();
  assert.match(printed,/Expected entrants: 0/);assert.match(printed,/conditional outcomes/i);
  passed('Imported an unflagged legacy hybrid with 30% reach, a two-year entry delay and separate strategy, ancestor, node and cohort entry costs; independently reconciled conditional/weighted totals and visibly confirmed zero entrants at zero reach');
}
async function main() {
  browser=await chromium.launch({headless:true,executablePath});
  try {
    context=await browser.newContext({viewport:{width:1280,height:800},offline:true,acceptDownloads:true});
    // Real file boot with the browser offline and storage getters unavailable.
    await context.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Disabled for this test','SecurityError');}}));
    page=await context.newPage();page.setDefaultTimeout(4500);
    page.on('pageerror',e=>runtimeErrors.push(e.message));
    page.on('request',req=>{if(/^https?:/.test(req.url()))networkRequests.push(req.url());});
    page.on('dialog',d=>d.accept());
    await page.goto(pathToFileURL(html).href);
    await click('[data-action="switch-editor"]');
    await example('hiv_markov');
    assert(await page.evaluate(()=>ModelLab.getResult().valid));
    assert.equal(await page.locator('script[src],link[rel="stylesheet"],iframe').count(),0);
    const sha=createHash('sha256').update(fs.readFileSync(html)).digest('hex');
    console.log('Chrome',browser.version(),'HTML SHA-256',sha);
    if(active('migraine'))await migraine();
    if(active('cohort'))await cohort();
    if(active('hybrid'))await hybrid();
    if(active('reports'))await reports();
    if(active('navigation'))await navigation();
    if(active('features'))await releaseFeatures();
    if(active('storage'))await persistentRecovery();
    if(active('weighted'))await conditionalBranch();
    assert.deepEqual(runtimeErrors,[]);assert.deepEqual(networkRequests,[]);
    passed('Offline file completed with zero HTTP requests or uncaught page errors');
    fs.writeFileSync(path.join(out,'browser-qa.json'),JSON.stringify({sha256:sha,browser:browser.version(),checks},null,2));
  } catch(err) {
    if(page) {
      console.error('Visible feedback:',(await page.locator('#modal-root,#toast-root,.notice.error').allTextContents()).join(' ').slice(-500));
      await page.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});
    }
    throw err;
  } finally { if(browser)await browser.close(); }
}
main().catch(err=>{console.error(err);process.exitCode=1;});
