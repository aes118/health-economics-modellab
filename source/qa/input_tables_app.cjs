/* Integration checks for the structure-first v0.6 workspace. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const src=path.resolve(__dirname,'../src'),errors=[],passed=[];
const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));vc.on('error',e=>errors.push(String(e)));
const dom=new JSDOM('<!doctype html><body>'+fs.readFileSync(src+'/shell.html','utf8')+'</body>',{url:'https://modellab.test/',runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc});
const w=dom.window,d=w.document;w.scrollTo=()=>{};w.confirm=()=>true;w.print=()=>{};w.URL.createObjectURL=()=> 'blob:test';w.URL.revokeObjectURL=()=>{};
for(const name of ['engine','templates','charts','inputs','wizard','app'])w.eval(fs.readFileSync(src+'/'+name+'.js','utf8'));
d.dispatchEvent(new w.Event('DOMContentLoaded'));
w.document.querySelector('[data-action="switch-editor"]').click();
const $=q=>{const el=d.querySelector(q);assert(el,'Missing '+q);return el;};
const click=q=>$(q).click();
const change=(el,value)=>{if(typeof el==='string')el=$(el);el.value=String(value);el.dispatchEvent(new w.Event('change',{bubbles:true}));};
const at=p=>{const el=[...d.querySelectorAll('#model-input-tables [data-mi-path]')].find(x=>x.dataset.miPath===JSON.stringify(p));assert(el,'Missing input '+JSON.stringify(p));return el;};
const project=()=>w.ModelLab.getProject(),snapshot=()=>JSON.stringify(project()),stored=()=>w.localStorage.getItem('health-economics-modellab-v1');
const nodes=(n,out=[])=>{out.push(n);for(const c of n.children||[])nodes(c,out);return out;};
function test(name,fn){fn();passed.push(name);}

test('USD is the default for new and currency-missing models; explicit source currencies stay intact',()=>{
  click('[data-action="new"]');click('[data-new-type="tree"]');assert.equal(project().settings.currency,'USD');
  let p=w.ModelTemplates.get('blank_tree');delete p.settings.currency;w.ModelLab.setProject(p);assert.equal(project().settings.currency,'USD');
  p=w.ModelTemplates.get('blank_tree');p.settings.currency='';w.ModelLab.setProject(p);assert.equal(project().settings.currency,'USD');
  for(const [id,currency] of [['hiv_markov','GBP'],['migraine_tree','Cost units']]){const before=w.ModelTemplates.get(id);w.ModelLab.setProject(before);assert.equal(project().settings.currency,currency);assert.equal(project().strategies[0].tree?.cost,before.strategies[0].tree?.cost);}
});

test('Three equal primary model choices include the combined model and all three direct editors',()=>{
  click('[data-action="new"]');assert.equal(d.querySelectorAll('.three-choices [data-guided-type]').length,3);
  for(const type of ['tree','markov','hybrid']){assert.equal($('[data-guided-type="'+type+'"]').closest('details'),null);assert($('[data-new-type="'+type+'"]'));}
  assert.equal($('[data-guided-type="hybrid"] strong').textContent,'Decision tree + Markov');assert.equal($('[data-new-type="hybrid"]').textContent,'Decision tree + Markov');
  assert.equal($('[data-new-type="hybrid"]').parentElement,$('[data-new-type="tree"]').parentElement);
  click('[data-close-modal]');
});

test('Ordinary trees expose decision, chance and terminal symbols and no Markov insertions',()=>{
  w.ModelLab.setProject(w.ModelTemplates.get('blank_tree'));
  assert.equal(d.querySelectorAll('[data-scope="node"][data-field="type"] option').length,3);
  assert.equal(d.querySelector('[data-action="add-node"][data-type="markov"]'),null);assert.equal(d.querySelector('[data-action="enable-hybrid"],[data-action="convert-hybrid"]'),null);
  const legend=$('.tree-symbol-legend').textContent;for(const word of ['Square','Decision','Circle','Chance','Triangle','Terminal'])assert(legend.includes(word));
  assert(!legend.includes('Markov'));assert.equal(d.querySelectorAll('.tree-symbol-legend .symbol-legend-items>div').length,3);
  const before=snapshot();w.ModelLab.showTab('guide');w.ModelLab.showTab('build');w.ModelLab.render();assert.equal(snapshot(),before);
});

test('Imported combined models infer the advanced mode without changing their stored structure',()=>{
  const p=w.ModelTemplates.get('hiv_decision_markov');delete p.modelKind;w.ModelLab.setProject(p);const before=snapshot();
  assert($('.project-subline').textContent.includes('Decision tree + Markov'));
  assert($('[data-scope="node"][data-field="type"] option[value="markov"]'));
  assert.equal(d.querySelectorAll('.tree-symbol-legend .symbol-legend-items>div').length,4);
  w.ModelLab.render();assert.equal(snapshot(),before);assert.equal(project().modelKind,undefined);assert(w.ModelLab.evaluate().valid);
});

test('Node legends keep semantic shapes and labels alongside the shared four-colour palette',()=>{
  const expected={decision:'#2563EB',chance:'#B45309',terminal:'#15803D',markov:'#7C3AED'},css=fs.readFileSync(src+'/styles.css','utf8');
  for(const [type,colour] of Object.entries(expected)){const icon=$('.tree-symbol-legend svg.node-type-'+type);assert(icon.closest('.node-legend-item').textContent.trim());assert(css.includes('--node-'+type+':'+colour));assert(css.includes('.node-type-'+type+'{--node-color:var(--node-'+type+')'));}
  assert($('.tree-symbol-legend .node-type-decision rect'));assert($('.tree-symbol-legend .node-type-chance circle'));assert($('.tree-symbol-legend .node-type-terminal path'));
  assert.equal(d.querySelectorAll('.tree-symbol-legend svg.node-type-markov circle').length,2);assert.equal($('.tree-symbol-legend svg.node-type-markov text').textContent,'M');
  assert($('.node-kind-badge .app-node-symbol'));assert.match($('#node-picker').options[0].textContent,/□|○|△|M/);
});

test('Input tables derive from the actual tree and navigation alone does not mutate or save inputs',()=>{
  w.ModelLab.setProject(w.ModelTemplates.get('blank_tree'));const before=snapshot(),save=stored();click('[data-build-tab="inputs"]');
  assert($('#model-input-tables table'));at(['strategies',0,'tree','children',0,'prob']);assert.equal([...d.querySelectorAll('#model-input-tables [data-mi-path]')].some(x=>x.dataset.miPath===JSON.stringify(['strategies',1,'tree','children',1,'cost'])),false);
  at(['settings','currency']);assert.equal(snapshot(),before);assert.equal(stored(),save);assert.equal(w.ModelLab.getState().history.length,0);
  assert.equal(d.querySelector('[data-build-tab="inputs"].active').getAttribute('aria-current'),'page');
});

test('Strategy dropdown and sidebar stay synchronized without changing data, history, autosave or result freshness',()=>{
  const before=snapshot(),save=stored(),initialStale=w.ModelLab.getState().stale,ids=project().strategies.map(s=>s.id),history=w.ModelLab.getState().history.length;
  assert.equal($('select[data-mi-strategy]').value,ids[0]);change('select[data-mi-strategy]',ids[1]);
  assert.equal(w.ModelLab.getState().strategyId,ids[1]);assert.equal($('.strategy-button.active').dataset.strategy,ids[1]);assert.equal($('.strategy-button.active').getAttribute('aria-current'),'true');
  at(['strategies',1,'tree','children',0,'prob']);assert.equal([...d.querySelectorAll('#model-input-tables [data-mi-path]')].some(x=>x.dataset.miPath===JSON.stringify(['strategies',0,'tree','children',0,'prob'])),false);
  change('select[data-mi-strategy]','all');assert.equal(d.querySelectorAll('.strategy-button.active').length,0);at(['strategies',0,'tree','children',0,'prob']);at(['strategies',1,'tree','children',0,'prob']);
  w.ModelLab.render();assert.equal($('select[data-mi-strategy]').value,'all');
  click('.side-panel [data-strategy="'+ids[0]+'"]');assert.equal($('select[data-mi-strategy]').value,ids[0]);assert.equal($('.strategy-button.active').dataset.strategy,ids[0]);
  assert.equal(snapshot(),before);assert.equal(stored(),save);assert.equal(w.ModelLab.getState().history.length,history);assert.equal(w.ModelLab.getState().stale,initialStale);
});

test('Table costs and probabilities flow through history, autosave, stale results and hand-calculated outcomes without replacing the input DOM',()=>{
  const before=snapshot(),costPath=['strategies',0,'tree','children',0,'cost'],probPath=['strategies',0,'tree','children',0,'prob'];
  const cost=at(costPath),runButton=$('.project-actions [data-action="run"]'),undoButton=$('.project-actions [data-action="undo"]'),strategyButton=$('.side-panel [data-strategy]');cost.focus();change(cost,20);assert.equal(at(costPath),cost);assert.equal(d.activeElement,cost);assert.equal($('.project-actions [data-action="run"]'),runButton);assert.equal($('.project-actions [data-action="undo"]'),undoButton);assert.equal($('.side-panel [data-strategy]'),strategyButton);
  assert.equal(project().strategies[0].tree.children[0].cost,'20');assert(w.ModelLab.getState().stale);assert.equal(w.ModelLab.getState().history.length,1);
  assert.equal(JSON.parse(stored()).strategies[0].tree.children[0].cost,'20');assert.match($('.project-subline').textContent,/Inputs changed/);assert(!$('[data-action="undo"]').disabled);
  change(at(probPath),.6);assert.equal(w.ModelLab.getState().history.length,2);
  change(at(['strategies',0,'tree','children',1,'prob']),'auto');
  assert.equal(w.ModelLab.evaluate().valid,true);assert(Math.abs(w.ModelLab.evaluate().results[0].cost-12)<1e-10);
  const after=snapshot();click('[data-action="undo"]');click('[data-action="undo"]');assert.equal(project().strategies[0].tree.children[0].prob,JSON.parse(before).strategies[0].tree.children[0].prob);
  click('[data-action="undo"]');assert.equal(snapshot(),before);click('[data-action="redo"]');click('[data-action="redo"]');click('[data-action="redo"]');assert.equal(snapshot(),after);
  w.ModelLab.run();assert(w.ModelLab.getResult().valid);assert.equal(w.ModelLab.getState().stale,false);assert(Math.abs(w.ModelLab.getResult().results[0].cost-12)<1e-10);
});

test('Invalid table probabilities remain visible and stop analysis without silent normalization',()=>{
  w.ModelLab.showInputTables();change(at(['strategies',0,'tree','children',0,'prob']),1.2);
  assert.equal(project().strategies[0].tree.children[0].prob,'1.2');assert.equal(w.ModelLab.evaluate().valid,false);
  assert($('#model-input-tables').textContent.match(/invalid|outside|between|sum|probabilit/i));click('[data-action="undo"]');assert(w.ModelLab.evaluate().valid);
});

test('Adding structure regenerates only the rows belonging to the revised model',()=>{
  w.ModelLab.setProject(w.ModelTemplates.get('blank_tree'));w.ModelLab.showInputTables();const count=d.querySelectorAll('#model-input-tables [data-mi-path]').length;
  click('[data-build-tab="tree"]');const leaf=project().strategies[0].tree.children[0];change('#node-picker',leaf.id);click('[data-action="add-node"][data-type="chance"]');
  click('[data-build-tab="inputs"]');assert(d.querySelectorAll('#model-input-tables [data-mi-path]').length>count);
  at(['strategies',0,'tree','children',0,'children',0,'children',1,'prob']);
});

test('Markov tables edit per-cycle inputs and settings, preserve absorbing death, and refresh sidebar settings',()=>{
  w.ModelLab.setProject(w.ModelTemplates.get('hiv_markov'));w.ModelLab.showInputTables();const p=project(),from=p.states.find(s=>!s.death),death=p.states.find(s=>s.death);
  at(['strategies',0,'transitions',from.id,from.id]);assert(at(['strategies',0,'transitions',death.id,death.id]).disabled);
  change(at(['settings','cycles']),4);assert.equal(project().settings.cycles,4);assert.equal($('[data-scope="settings"][data-field="cycles"]').value,'4');
  change(at(['settings','currency']),'USD');assert.equal(project().settings.currency,'USD');assert.equal($('[data-scope="settings"][data-field="currency"]').value,'USD');
  assert.equal(JSON.stringify(project().parameters),JSON.stringify(p.parameters));assert(w.ModelLab.evaluate().valid);
});

test('Editing a branch in tables respects inherited settings and cancellation leaves the outer model and autosave intact',()=>{
  w.ModelLab.setProject(w.ModelTemplates.get('hiv_decision_markov'));const outer=snapshot(),save=stored(),id=nodes(project().strategies[0].tree).find(n=>n.type==='markov').id;
  assert(w.ModelLab.openMarkovBranch(id));w.ModelLab.showInputTables();assert(at(['settings','currency']).disabled);assert(at(['settings','discountCost']).disabled);assert(!at(['settings','cycles']).disabled);
  change(at(['settings','cycles']),7);const rr=project().parameters.findIndex(q=>q.name==='rr');assert(rr>=0);assert(!at(['parameters',rr,'value']).disabled);change(at(['parameters',rr,'value']),.6);assert.equal(project().settings.cycles,7);assert.equal(stored(),save);assert($('[data-scope="settings"][data-field="currency"]').disabled);
  w.ModelLab.cancelBranch();assert.equal(snapshot(),outer);assert.equal(stored(),save);
});

test('Table edits in a branch apply to that branch and preserve the shared model settings',()=>{
  const outer=project(),id=nodes(outer.strategies[0].tree).find(n=>n.type==='markov').id;
  w.ModelLab.openMarkovBranch(id);w.ModelLab.showInputTables();change(at(['settings','cycles']),7);const rr=project().parameters.findIndex(q=>q.name==='rr');change(at(['parameters',rr,'value']),.6);assert(w.ModelLab.applyBranch());assert.equal(project().parameters.find(q=>q.name==='rr').value,.6);
  assert.equal(nodes(project().strategies[0].tree).find(n=>n.id===id).markovModel.settings.cycles,7);assert.equal(project().settings.currency,outer.settings.currency);assert(w.ModelLab.getResult().valid);
  click('[data-action="undo"]');assert.equal(nodes(project().strategies[0].tree).find(n=>n.id===id).markovModel.settings.cycles,nodes(outer.strategies[0].tree).find(n=>n.id===id).markovModel.settings.cycles);assert.equal(project().parameters.find(q=>q.name==='rr').value,outer.parameters.find(q=>q.name==='rr').value);
});

test('Busy analysis disables the tables and rejects synthetic changes',()=>{
  w.ModelLab.setProject(w.ModelTemplates.get('blank_tree'));w.ModelLab.getState().busy=true;w.ModelLab.showInputTables();const before=snapshot(),cost=at(['strategies',0,'tree','children',0,'cost']);assert(cost.disabled);
  const selected=w.ModelLab.getState().strategyId;assert($('select[data-mi-strategy]').disabled);change('select[data-mi-strategy]',project().strategies[1].id);assert.equal(w.ModelLab.getState().strategyId,selected);
  change(at(['strategies',0,'tree','children',0,'cost']),999);assert.equal(snapshot(),before);w.ModelLab.getState().busy=false;w.ModelLab.render();
});

test('Guide documents the new workflow and no JavaScript errors occur',()=>{
  w.ModelLab.showTab('guide');const text=$('.main-panel').textContent;assert.match(text,/Structure → Input tables → Run/);assert.match(text,/relabelling a currency does not convert/);assert.match(text,/Relief and No relief/);assert.deepEqual(errors,[]);
});

console.log(JSON.stringify({groups:passed.length,passed,errors},null,2));dom.window.close();
