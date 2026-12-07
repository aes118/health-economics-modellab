const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const {TextEncoder,TextDecoder} = require('node:util');
const {JSDOM, VirtualConsole} = require('jsdom');
const appFile = path.join(__dirname, '../deliverables/Health_Economics_ModelLab.html');
const html = fs.readFileSync(appFile, 'utf8');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('PASS ' + name); }

async function boot(url = 'https://modellab.test/') {
  const errors = [], downloads = [], networkAttempts = [], blobs = new Map();
  let n = 0;
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(e.message));
  vc.on('error', e => errors.push(String(e)));
  const dom = new JSDOM(html, {url, runScripts:'dangerously', pretendToBeVisual:true, virtualConsole:vc,
    beforeParse(w) {
      w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
      w.scrollTo = () => {};
      w.confirm = () => true;
      w.print = () => { w.__printed = true; };
      w.fetch = (...args) => {networkAttempts.push(String(args[0]));return w.Promise.reject(new Error('Network access disabled in the offline verification.'));};
      w.XMLHttpRequest.prototype.send = function () {networkAttempts.push('XMLHttpRequest');throw new Error('Network access disabled in the offline verification.');};
      w.WebSocket = function (url) {networkAttempts.push(String(url));throw new Error('Network access disabled in the offline verification.');};
      w.URL.createObjectURL = blob => { const id='blob:qa-'+(++n); blobs.set(id,blob); return id; };
      w.URL.revokeObjectURL = () => {};
      w.HTMLAnchorElement.prototype.click = function () { downloads.push({name:this.download, href:this.href, blob:blobs.get(this.href)}); };
    }
  });
  if (dom.window.document.readyState !== 'complete') await new Promise(r => dom.window.addEventListener('load', r, {once:true}));
  await wait(10);
  return {dom, w:dom.window, d:dom.window.document, errors, downloads, networkAttempts};
}
async function main() {
  const {dom,w,d,errors,downloads,networkAttempts} = await boot();
  const $ = q => { const e=d.querySelector(q); assert.ok(e,'Missing control '+q); return e; };
  const click = q => $(q).click();
  const change = (q,value) => {const e=$(q);if(e.type==='checkbox')e.checked=value;else e.value=String(value);e.dispatchEvent(new w.Event('change',{bubbles:true}));};
  const p = () => w.ModelLab.getProject();
  const state = () => w.ModelLab.getState();
  const reset = id => w.ModelLab.setProject(w.ModelTemplates.get(id));
  const textBlob = blob => new Promise((resolve,reject)=>{const r=new w.FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsText(blob);});

  check('single-file offline bundle has no external assets',()=>{
    assert.equal(d.querySelectorAll('script[src],link[rel="stylesheet"],iframe,img[src^="http"]').length,0);
    assert.ok(d.querySelector('meta[http-equiv="Content-Security-Policy"]').content.includes("connect-src 'none'"));
  });
  check('app starts with an unrun two-strategy student model',()=>{
    assert.equal(p().strategies.length,2);assert.deepEqual(Array.from(p().parameters),[]);
    assert.ok(d.querySelector('#student-editor'));assert.equal(w.ModelLab.getResult(),null);
  });
  click('[data-action="switch-editor"]');
  reset('hiv_markov');
  check('opening the HIV example loads its validated results in the full editor',()=>{
    assert.equal(p().id,'hiv_markov');assert.equal(w.ModelLab.getResult().valid,true);
    assert.ok(Math.abs(w.ModelLab.getResult().results[0].cost-44613.850822135435)<1e-7);
    assert.equal(d.querySelectorAll('#model-diagram svg').length,3);
    assert.match(d.querySelector('#model-diagram').textContent,/Initial decision/);
    for(const strategy of p().strategies)assert(d.querySelector('#model-diagram').textContent.includes(strategy.name));
    assert.equal(typeof w.ModelExports.parametersWorkbook,'function');assert.equal(typeof w.ExcelJS.Workbook,'function');assert.equal(typeof (w.pptxgen||w.PptxGenJS),'function');
  });
  click('[data-tab="results"]');
  check('base-case tables and labelled SVG charts render',()=>{
    assert.ok(d.querySelectorAll('#results-charts svg').length>=10);
    assert.match(d.querySelector('#results-charts').textContent,/44,613\.85/);
    const ids=[...d.querySelectorAll('svg[id]')].map(e=>e.id);assert.equal(new Set(ids).size,ids.length);
    for(const svg of d.querySelectorAll('#results-charts svg')){
      assert.ok(svg.querySelector('title'));assert.ok(svg.querySelector('desc'));
      assert.ok(!/(?:NaN|Infinity)/.test(svg.outerHTML));
      const parsed=new w.DOMParser().parseFromString(new w.XMLSerializer().serializeToString(svg),'image/svg+xml');
      assert.equal(parsed.querySelectorAll('parsererror').length,0);
    }
  });
  click('[data-download-svg]');
  check('SVG download produces an image payload',()=>assert.ok(downloads.at(-1).name.endsWith('.svg')&&downloads.at(-1).blob));
  click('[data-action="export"]');click('#download-csv');
  const csv=await textBlob(downloads.at(-1).blob);
  check('CEA CSV exports actual values and headings',()=>{assert.match(csv,/Strategy|name/);assert.match(csv,/44613\.850822/);});
  click('[data-tab="build"]');click('[data-build-tab="states"]');
  click('[data-action="add-state"]');
  check('arbitrary new state adds complete rows and columns for every strategy',()=>{
    const x=p();assert.equal(x.states.length,5);const id=x.states[4].id;
    for(const s of x.strategies){assert.equal(Object.keys(s.transitions[id]).length,5);for(const row of Object.values(s.transitions))assert.ok(Object.hasOwn(row,id));}
    assert.equal(w.ModelLab.evaluate().valid,true);
  });
  click('[data-action="undo"]');
  check('undo restores state structure',()=>assert.equal(p().states.length,4));
  click('[data-action="redo"]');
  check('redo restores complete state structure',()=>{assert.equal(p().states.length,5);assert.equal(w.ModelLab.evaluate().valid,true);});
  click('[data-action="delete-state"][data-i="4"]');
  check('delete state removes matrix entries cleanly',()=>{assert.equal(p().states.length,4);assert.equal(w.ModelLab.evaluate().valid,true);});
  click('[data-action="clone-strategy"]');
  check('duplicate strategy is independently editable',()=>{assert.equal(p().strategies.length,3);assert.notEqual(p().strategies[0].id,p().strategies[2].id);});
  click('[data-action="delete-strategy"]');
  check('delete strategy restores original comparison',()=>assert.equal(p().strategies.length,2));
  click('[data-build-tab="transitions"]');
  change('[data-scope="transition"][data-from="A"][data-to="B"]','1.1');
  click('[data-action="run"]');
  check('invalid probability stops analysis with an actionable error',()=>{assert.equal(state().result.valid,false);assert.match(d.querySelector('#app').textContent,/outside 0–1|probabilit/);assert.equal(d.querySelectorAll('#results-charts svg').length,0);});
  click('[data-action="undo"]');click('[data-action="run"]');
  check('corrected inputs return to valid outputs',()=>assert.equal(state().result.valid,true));

  reset('hiv_markov');
  change('[data-scope="project"][data-field="name"]','Clinic <img src=x onerror=alert(1)> & project');
  check('user names remain text rather than injected HTML',()=>{assert.equal(d.querySelectorAll('img').length,0);assert.match(p().name,/<img/);});
  click('[data-action="save"]');
  const modelText=await textBlob(downloads.at(-1).blob);
  check('JSON download preserves model structure and edits',()=>assert.equal(JSON.parse(modelText).name,p().name));
  const file=new w.File([modelText],'roundtrip.json',{type:'application/json'});
  Object.defineProperty($('#import-file'),'files',{configurable:true,value:[file]});
  $('#import-file').dispatchEvent(new w.Event('change',{bubbles:true}));await wait(30);
  check('JSON file round-trip reopens saved model',()=>{assert.equal(p().name,JSON.parse(modelText).name);assert.equal(state().result.valid,true);});
  check('unsafe imported object fields are rejected',()=>assert.throws(()=>w.ModelLab.setProject(JSON.parse('{"type":"tree","schemaVersion":1,"strategies":[{}],"__proto__":{}}')),/reserved/));

  const importedLabels=w.ModelTemplates.get('hiv_markov');
  importedLabels.settings.currency='<img src=x onerror="alert(1)">';
  importedLabels.notes='<svg onload="alert(1)">A literal model note</svg>';
  w.ModelLab.setProject(importedLabels);click('[data-action="run"]');
  check('imported currency and report text remain escaped',()=>{
    assert.equal(d.querySelectorAll('#app img,#app svg[onload]').length,0);
    assert.ok(d.querySelector('#app').textContent.includes(importedLabels.settings.currency));
    assert.ok(d.querySelector('#app').textContent.includes(importedLabels.notes));
  });

  reset('blank_markov');
  change('[data-scope="settings"][data-field="cycleLength"]','0.5');
  change('[data-scope="settings"][data-field="cycles"]','8');
  click('[data-action="run"]');
  check('cycle settings reach calculations and results',()=>{assert.equal(state().result.results[0].trace.at(-1).time,4);assert.ok(state().result.warnings.some(x=>x.includes('not automatically converted')));});

  click('[data-action="new"]');click('[data-new-type="tree"]');
  check('new-model chooser creates an editable, unrun tree',()=>{assert.equal(p().type,'tree');assert.equal(state().result,null);assert.ok(d.querySelector('#node-picker'));});
  for(const strategy of p().strategies){
    click('[data-strategy="'+strategy.id+'"]');
    change('#node-picker',strategy.tree.children[0].id);
    change('[data-scope="node"][data-field="prob"]','0.5');
  }
  click('[data-strategy="'+p().strategies[0].id+'"]');
  change('#node-picker',p().strategies[0].tree.id);
  const n0=p().strategies[0].tree.children.length;
  click('[data-action="add-node"][data-type="chance"]');
  check('tree can add nested chance nodes and leaves',()=>{assert.equal(p().strategies[0].tree.children.length,n0+1);assert.equal(state().nodeId,p().strategies[0].tree.children.at(-1).id);assert.equal(w.ModelLab.evaluate().valid,true);});
  click('[data-action="clone-node"]');
  check('tree branch duplication assigns distinct node identifiers',()=>{
    const ids=[];function visit(n){ids.push(n.id);n.children.forEach(visit);}visit(p().strategies[0].tree);assert.equal(new Set(ids).size,ids.length);
  });
  click('[data-action="delete-node"]');
  check('tree branch removal is reversible',()=>{assert.equal(p().strategies[0].tree.children.length,n0+1);});
  click('[data-action="undo"]');
  check('tree undo restores branch',()=>assert.equal(p().strategies[0].tree.children.length,n0+2));

  for(const id of ['treatment_tree','diagnostic_tree','vaccine_tree']){
    reset(id);click('[data-action="run"]');
    check(id+' calculates and renders results',()=>{assert.equal(state().result.valid,true);assert.ok(d.querySelectorAll('#results-charts svg').length>=4);assert.ok(!d.querySelector('#app').textContent.includes('Could not draw'));});
  }
  reset('hiv_markov');click('[data-tab="sensitivity"]');click('[data-action="owsa"]');
  check('one-way analysis exposes tornado, curves and numeric outputs',()=>{assert.equal(state().owsa.valid,true);assert.ok(state().owsa.rows.length>5);assert.ok(d.querySelectorAll('#sensitivity-charts svg').length>=2);});
  change('#psa-iterations','100');click('[data-action="psa"]');
  const start=Date.now();while(state().busy&&Date.now()-start<30000)await wait(20);
  check('seeded PSA completes with paired strategies and CEAC',()=>{
    assert.equal(state().busy,false);assert.equal(state().psa.valid,true);assert.equal(state().psa.draws.length,100);
    assert.equal(state().psa.ceac.length,51);for(const r of state().psa.ceac)assert.ok(Math.abs(Object.values(r.probabilities).reduce((a,b)=>a+b,0)-1)<1e-9);
    assert.ok(d.querySelectorAll('#sensitivity-charts svg').length>=4);
  });
  click('[data-tab="guide"]');
  check('guide explains model semantics and MVP limitations',()=>{assert.match(d.querySelector('#app').textContent,/half|Half/);assert.match(d.querySelector('#app').textContent,/herd/);assert.match(d.querySelector('#app').textContent,/JSON/);});
  check('assembled full-editor input tables preserve formulas and evaluate shared edits without replacing Run',()=>{
    assert.equal(w.ModelLabLegal.version,JSON.parse(fs.readFileSync(path.join(__dirname,'../deliverables/build_manifest.json'),'utf8')).version);
    assert.equal(typeof w.ModelInputs.render,'function');
    reset('migraine_tree');w.ModelLab.showInputTables();
    const index=p().parameters.findIndex(q=>q.name==='cost_sumatriptan');
    const valueInput=[...d.querySelectorAll('#model-input-tables [data-mi-path]')].find(el=>el.dataset.miPath===JSON.stringify(['parameters',index,'value']));
    assert.ok(valueInput);const runButton=$('[data-action="run"]');
    valueInput.value='20';valueInput.dispatchEvent(new w.Event('change',{bubbles:true}));
    assert.equal($('[data-action="run"]'),runButton);
    assert.equal(p().parameters[index].value,20);
    assert.equal(p().strategies[0].tree.children[0].children[0].cost,'cost_sumatriptan');
    runButton.click();assert.equal(state().result.valid,true);
    assert.ok(Math.abs(state().result.results[0].cost-24.9365977728)<1e-9);
    assert.ok(Math.abs(state().result.results[1].cost-4.713437328)<1e-9);
    assert.ok(Math.abs(state().result.results[0].effect-.416860912)<1e-12);
  });
  check('no application runtime errors or network requests during UI flows',()=>{assert.deepEqual(errors,[]);assert.deepEqual(networkAttempts,[]);});
  dom.window.close();

  const local=await boot('file:///offline/Health_Economics_ModelLab.html');
  check('local file boot succeeds without localStorage or network access',()=>{assert.equal(local.w.ModelLab.getResult(),null);assert.ok(local.d.querySelector('#student-editor'));assert.deepEqual(local.errors,[]);assert.deepEqual(local.networkAttempts,[]);});
  local.w.ModelLab.setProject(local.w.ModelTemplates.get('hiv_markov'));
  const inputWorkbook=await local.w.ModelExports.parametersWorkbook(local.w.ModelLab.getProject());
  check('single HTML creates an Excel input workbook with network access disabled',()=>{assert.ok(inputWorkbook.byteLength>1000);assert.deepEqual([...inputWorkbook.slice(0,2)],[80,75]);assert.deepEqual(local.networkAttempts,[]);assert.deepEqual(local.errors,[]);});
  local.dom.window.close();
  fs.writeFileSync(path.join(__dirname,'ui_test_results.json'),JSON.stringify({passed,environment:'jsdom 22.1.0; DOM/event tests, not a rendered browser',time:new Date().toISOString()},null,2));
  console.log('\n'+passed+' DOM and integration checks passed.');
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
