const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const src=path.resolve(__dirname,'../src');
const errors=[],passed=[];
const vc=new VirtualConsole();
vc.on('jsdomError',e=>errors.push(e.message));vc.on('error',e=>errors.push(String(e)));
const dom=new JSDOM('<!doctype html><body>'+fs.readFileSync(path.join(src,'shell.html'),'utf8')+'</body>',{url:'https://modellab.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc});
const w=dom.window,d=w.document;
w.scrollTo=()=>{};w.confirm=()=>true;w.print=()=>{};
w.URL.createObjectURL=()=> 'blob:qa';w.URL.revokeObjectURL=()=>{};
for(const file of ['engine','templates','charts'])w.eval(fs.readFileSync(path.join(src,file+'.js'),'utf8'));
let active=false,options;
w.ModelWizard={
  open:o=>{options=o;active=true;},isOpen:()=>active,close:()=>{active=false;},
  cancel:()=>{active=false;options.onCancel();},
  finish:(project,opts)=>{const ok=options.onComplete(project,opts);if(ok!==false)active=false;return ok;}
};
w.eval(fs.readFileSync(path.join(src,'app.js'),'utf8'));
d.dispatchEvent(new w.Event('DOMContentLoaded'));
w.document.querySelector('[data-action="switch-editor"]').click();
w.ModelLab.setProject(w.ModelTemplates.get('hiv_markov'));
const $=s=>{const e=d.querySelector(s);assert(e,'Missing '+s);return e;};
const click=s=>$(s).click();
const change=(s,value)=>{const e=$(s);e.value=String(value);e.dispatchEvent(new w.Event('change',{bubbles:true}));};
const project=()=>w.ModelLab.getProject();
const json=()=>JSON.stringify(project());
function economicOutcomeHeader() {
  const economic=[...d.querySelectorAll('#results-charts details.results-table')]
    .find(table=>table.querySelector('summary').textContent.startsWith('Cost-effectiveness results'));
  assert(economic,'Missing cost-effectiveness results table');
  return economic.querySelectorAll('th')[2].textContent;
}
function test(name,fn){fn();passed.push(name);}

test('New model chooser exposes recommended guided options and direct editors',()=>{
  click('[data-action="new"]');
  for(const type of ['tree','markov','hybrid']){assert($('[data-guided-type="'+type+'"]'));assert($('[data-new-type="'+type+'"]'));}
  assert($('[data-guided-template="migraine_tree"]'));assert($('[data-guided-template="hiv_markov"]'));
  assert.match($('#modal-root').textContent,/Recommended/);
});
test('New guided tree starts an isolated draft and cancellation preserves current model',()=>{
  const before=json();click('[data-guided-type="tree"]');
  assert(active);assert(options.isNew);assert.equal(options.project.type,'tree');
  assert.equal(json(),before);options.project.name='Uncommitted draft';assert.equal(json(),before);
  w.ModelWizard.cancel();assert.equal(json(),before);assert.equal(active,false);
});
test('New guided Markov model commits only when finished and can open direct editor',()=>{
  click('[data-action="new"]');click('[data-guided-type="markov"]');
  const draft=JSON.parse(JSON.stringify(options.project));draft.name='Guided cohort example';draft.settings.cycles=12;
  assert.equal(w.ModelWizard.finish(draft,{run:false}),true);
  assert.equal(project().name,'Guided cohort example');assert.equal(project().settings.cycles,12);
  assert.equal(w.ModelLab.getState().tab,'build');assert.equal(w.ModelLab.getResult().valid,true);
});
test('Declining replacement retains wizard draft and existing project',()=>{
  click('[data-action="new"]');click('[data-guided-type="tree"]');const before=json();
  w.confirm=()=>false;assert.equal(w.ModelWizard.finish(options.project,{run:true}),false);
  assert(active);assert.equal(json(),before);w.confirm=()=>true;w.ModelWizard.cancel();
});
test('Invalid wizard completion is rejected without mutating committed model',()=>{
  w.ModelLab.openWizard();const before=json(),bad=JSON.parse(JSON.stringify(options.project));
  bad.states[0].initial='0.3';assert.equal(w.ModelWizard.finish(bad,{run:true}),false);
  assert(active);assert.equal(json(),before);w.ModelWizard.cancel();
});
test('Current project guided edit preserves advanced formulas and supports one-step undo',()=>{
  w.ModelLab.setProject(w.ModelTemplates.get('hiv_markov'));const before=json();
  click('[data-action="wizard"]');assert(active);assert.equal(options.isNew,false);
  assert.equal(JSON.stringify(options.project.strategies[1].transitions),JSON.stringify(project().strategies[1].transitions));
  assert.equal(JSON.stringify(options.project.parameters),JSON.stringify(project().parameters));
  options.project.name='HIV guided revision';assert.equal(w.ModelWizard.finish(options.project,{run:true}),true);
  assert.equal(project().name,'HIV guided revision');assert.equal(w.ModelLab.getState().tab,'results');
  click('[data-action="undo"]');assert.equal(json(),before);
});
test('Background app edits and shortcut handling do not interfere with wizard',()=>{
  w.ModelLab.showTab('build');w.ModelLab.openWizard();const before=json();
  change('[data-scope="project"][data-field="name"]','Background edit');assert.equal(json(),before);
  click('[data-action="new"]');assert.equal($('#modal-root').children.length,0);assert(active);
  const escape=new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});d.dispatchEvent(escape);assert(active);
  const save=new w.KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true});d.dispatchEvent(save);assert(save.defaultPrevented);
  w.ModelWizard.cancel();
});
test('Migraine guided shortcut uses supplied custom outcome without QALY conversion',()=>{
  click('[data-action="new"]');click('[data-guided-template="migraine_tree"]');
  assert.equal(options.project.id,'migraine_tree');assert.equal(options.project.settings.outcome,'custom');
  assert.equal(w.ModelWizard.finish(options.project,{run:false}),true);
  assert.equal(project().settings.outcomeLabel,'Expected utility');
  assert.equal($('[data-scope="settings"][data-field="outcome"]').value,'custom');
  assert.equal($('[data-scope="settings"][data-field="outcomeLabel"]').value,'Expected utility');
  const terminal=project().strategies[0].tree.children[0].children[0];change('#node-picker',terminal.id);
  assert.equal($('[data-scope="node"][data-field="payoffMode"]').options.length,1);
  assert.equal($('[data-scope="node"][data-field="payoffMode"]').value,'direct');
  assert.equal($('[data-scope="node"][data-field="pathway"]').value,'A');
  w.ModelLab.run();assert.equal(economicOutcomeHeader(),'Expected utility');
});
test('Full model diagram selector invokes complete comparison and selected view remains editable',()=>{
  w.ModelLab.showTab('build');let calls=0;const original=w.ModelCharts.renderModelDiagram;
  w.ModelCharts.renderModelDiagram=(p,container)=>{calls++;container.innerHTML='<svg><title>All strategies preview</title></svg>';assert.equal(p.strategies.length,2);};
  change('#tree-diagram-view','all');assert.equal(calls,1);assert.match($('#model-diagram').textContent,/All strategies preview/);
  change('#tree-diagram-view','selected');assert.equal(calls,1);assert($('#model-diagram [data-node-id]'));
  w.ModelCharts.renderModelDiagram=original;
});
test('Custom outcome labels are escaped in editors and reports',()=>{
  const p=project();p.settings.outcomeLabel='<img src=x onerror="alert(1)">';p.settings.outcomeUnit='<svg onload="alert(1)">';
  w.ModelLab.setProject(p);w.ModelLab.run();assert.equal(d.querySelectorAll('#app img,#app svg[onload]').length,0);
  assert.equal(economicOutcomeHeader(),p.settings.outcomeLabel);
});
test('Switching to custom leaves duration-based terminal rewards explicit and invalid until reviewed',()=>{
  w.ModelLab.setProject(w.ModelTemplates.get('treatment_tree'));change('[data-scope="settings"][data-field="outcome"]','custom');
  const terminal=project().strategies[0].tree.children[0];change('#node-picker',terminal.id);
  assert.match($('.tree-inspector').textContent,/Custom outcomes require direct payoffs/);
  assert.equal(project().strategies[0].tree.children[0].payoffMode,'utility');
  assert.equal(w.ModelLab.evaluate().valid,false);
  change('[data-scope="node"][data-field="payoffMode"]','direct');assert.equal(project().strategies[0].tree.children[0].payoffMode,'direct');
});
test('Markov settings retain QALY/LY options and direct editor remains available',()=>{
  click('[data-action="new"]');click('[data-new-type="markov"]');
  assert.equal(project().type,'markov');assert.equal($('[data-scope="settings"][data-field="outcome"]').options.length,2);
  assert.equal(w.ModelLab.getState().tab,'build');assert.equal(w.ModelLab.getResult(),null);
});
test('Guide explains nested migraine pathway and structure-table-analysis workflow',()=>{
  w.ModelLab.showTab('guide');assert.equal(d.querySelectorAll('.guided-stages li').length,3);
  assert.match($('.main-panel').textContent,/migraine|Migraine/);assert.match($('.guided-guide').textContent,/Cancel keeps the committed model unchanged/);assert.match($('.guided-guide').textContent,/Input tables/);
});
w.eval(fs.readFileSync(path.join(src,'wizard.js'),'utf8'));
test('Actual Markov wizard integrates with app and returns edited model to direct editor',()=>{
  w.ModelLab.showTab('build');
  const before=json();click('[data-action="wizard"]');assert(w.ModelWizard.isOpen());
  change('[data-wizard-kind="project"][data-wizard-field="name"]','Actual guided Markov model');
  assert.equal(json(),before);
  for(let i=0;i<5;i++){assert.equal(w.ModelWizard.getStep(),i);click('[data-wizard-action="next"]');}
  assert.equal(w.ModelWizard.getStep(),5);assert($('#wizard-review-diagram svg'));
  click('[data-wizard-action="finish-edit"]');assert.equal(w.ModelWizard.isOpen(),false);
  assert.equal(project().name,'Actual guided Markov model');assert.equal(w.ModelLab.getState().tab,'build');
  assert.equal(w.ModelLab.getResult().valid,true);assert.equal(d.body.style.overflow,'');
  click('[data-action="undo"]');assert.equal(json(),before);
});
test('Actual wizard cancellation preserves model while its key handlers isolate background editor',()=>{
  const before=json();click('[data-action="wizard"]');
  const input='[data-wizard-kind="project"][data-wizard-field="name"]';
  change(input,'Uncommitted actual draft');assert.equal(json(),before);
  $(input).dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  assert.equal(w.ModelWizard.isOpen(),false);assert.equal(json(),before);assert.equal(d.body.style.overflow,'');
});
test('Actual new migraine wizard retains its complete review when replacement is declined then applies',()=>{
  click('[data-action="new"]');click('[data-guided-template="migraine_tree"]');const before=json();
  for(let i=0;i<5;i++)click('[data-wizard-action="next"]');
  assert.equal(w.ModelWizard.getStep(),5);assert($('#wizard-review-diagram svg'));
  assert.match($('#wizard-root').textContent,/Expected utility/);
  w.confirm=()=>false;click('[data-wizard-action="finish-run"]');
  assert(w.ModelWizard.isOpen());assert.equal(w.ModelWizard.getStep(),5);assert.equal(json(),before);
  w.confirm=()=>true;click('[data-wizard-action="finish-run"]');
  assert.equal(w.ModelWizard.isOpen(),false);assert.equal(project().id,'migraine_tree');
  assert.equal(w.ModelLab.getState().tab,'results');assert.equal(w.ModelLab.getResult().valid,true);
  assert.equal(w.ModelLab.getResult().results[0].paths.length,5);assert.equal(w.ModelLab.getResult().results[1].paths.length,5);
});
test('No application errors during wizard integration tests',()=>assert.deepEqual(errors,[]));
console.log(JSON.stringify({passed,groups:passed.length,errors},null,2));
w.close();
