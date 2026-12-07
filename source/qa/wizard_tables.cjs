/* Wizard integration with the real structure-generated input tables. */
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const errors=[],vc=new VirtualConsole();
vc.on('jsdomError',e=>errors.push(e.message));vc.on('error',e=>errors.push(String(e)));
const dom=new JSDOM('<!doctype html><body><button id="origin">Open</button></body>',{url:'https://wizard-tables.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
const w=dom.window,d=w.document,ctx=dom.getInternalVMContext();
w.confirm=()=>true;w.scrollTo=()=>{};
for(const file of ['engine.js','templates.js','charts.js','inputs.js','wizard.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',file),'utf8'),ctx,{filename:file});
const css=d.createElement('style');css.textContent=fs.readFileSync(path.join(__dirname,'../src/wizard.css'),'utf8');d.head.appendChild(css);
const E=w.ModelEngine,W=w.ModelWizard,T=w.ModelTemplates;
let checks=0;
const check=(name,fn)=>{fn();checks++;console.log('PASS '+name);};
const draft=()=>W.getDraft();
const click=(action,extra='')=>{const el=d.querySelector('[data-wizard-action="'+action+'"]'+extra);assert(el,'Missing '+action+extra);el.click();};
const control=(kind,id,field)=>{const el=[...d.querySelectorAll('[data-wizard-kind]')].find(e=>e.dataset.wizardKind===kind&&e.dataset.wizardId===(id||'')&&e.dataset.wizardField===field);assert(el,'Missing '+kind+'/'+id+'/'+field);return el;};
const edit=(el,value)=>{if(el.type==='checkbox')el.checked=!!value;else el.value=String(value);el.dispatchEvent(new w.Event('change',{bubbles:true}));};
const change=(kind,id,field,value)=>edit(control(kind,id,field),value);
const step=i=>click('step','[data-wizard-step="'+i+'"]');
const mode=value=>click('input-mode','[data-wizard-mode="'+value+'"]');
const visibleText=()=>d.querySelector('.wz-content').textContent;
const tableStrategy=()=>{const el=d.querySelector('select[data-mi-strategy]');assert(el,'Missing table strategy filter');return el;};
const chooseStrategy=id=>edit(tableStrategy(),id);
const shownStrategyIndexes=()=>[...new Set([...d.querySelectorAll('[data-mi-path]')].map(el=>JSON.parse(el.getAttribute('data-mi-path'))).filter(p=>p[0]==='strategies').map(p=>p[1]))].sort();


const source=T.get('blank_tree'),before=JSON.stringify(source);
let completed=null;
W.open({project:source,onComplete:(p,options)=>{completed={p,options};}});
click('next');
check('ordinary decision-tree structure has only its three explained symbols',()=>{
  assert.equal(d.querySelectorAll('.wz-symbol-legend li').length,3);
  for(const name of ['Square · Decision','Circle · Chance event','Triangle · Terminal outcome'])assert(visibleText().includes(name));
  assert.equal(d.querySelector('option[value="markov"]'),null);
  assert(!/Markov/i.test(visibleText()));
});
check('wizard node symbols use the same colors and shapes as the model diagrams',()=>{
  const expected={decision:'rgb(37, 99, 235)',chance:'rgb(180, 83, 9)',terminal:'rgb(21, 128, 61)'};
  for(const [kind,color] of Object.entries(expected)){
    const symbol=d.querySelector('.wz-symbol-legend .wz-node-'+kind);assert(symbol);
    assert.equal(w.getComputedStyle(symbol).color,color);assert(symbol.querySelector('svg'));
  }
  assert(d.querySelector('.wz-symbol-legend .wz-node-decision rect'));
  assert(d.querySelector('.wz-symbol-legend .wz-node-chance circle'));
  assert(d.querySelector('.wz-symbol-legend .wz-node-terminal path').getAttribute('d').includes('L21 12'));
});
check('first event is distinct from Relief and No relief outcomes',()=>{
  assert(visibleText().includes('First branching event'));
  assert(visibleText().includes('Response to treatment. Add its possible outcomes below, such as Relief and No relief.'));
  const select=control('node',draft().strategies[0].tree.id,'type');
  assert.equal(select.querySelector('option[value="chance"]').textContent,'A chance event');
  const child=control('node',draft().strategies[0].tree.children[0].id,'type');
  assert.equal(child.querySelector('option[value="chance"]').textContent,'Another chance event follows');
});
click('next');
check('probability stage defaults to compact tables for the selected strategy',()=>{
  assert.equal(d.querySelector('[data-wizard-input-section]').dataset.wizardInputSection,'probabilities');
  assert(d.querySelector('[data-wizard-input-section] table'));
  assert.equal(d.querySelector('[data-wizard-select="event"]'),null);
  assert.equal(d.querySelector('[data-wizard-select="strategy"]'),null);
  assert.equal(tableStrategy().value,source.strategies[0].id);
  assert.deepEqual(shownStrategyIndexes(),[0]);
  assert.equal(d.querySelectorAll('.wz-input-toolbar').length,1);
  assert.equal(d.querySelector('.wz-content>.wz-lead'),null);
  assert(!/Markov/i.test(visibleText()));
});
const untouchedDraft=JSON.stringify(draft());
chooseStrategy(source.strategies[1].id);
check('switching the table strategy is a view change without model edits',()=>{
  assert.deepEqual(shownStrategyIndexes(),[1]);
  assert.equal(JSON.stringify(draft()),untouchedDraft);
  assert.equal(JSON.stringify(source),before);
});
click('back');
check('the table selection follows the user back to Structure',()=>{
  assert.equal(d.querySelector('[data-wizard-select="strategy"]').value,source.strategies[1].id);
  assert(control('node',source.strategies[1].tree.id,'name'));
});
click('next');click('next');
check('probability and reward stages retain the same strategy filter',()=>{
  assert.equal(W.getStep(),3);assert.equal(tableStrategy().value,source.strategies[1].id);
  assert.deepEqual(shownStrategyIndexes(),[1]);
});
mode('all');
check('the all-inputs view retains the selected strategy',()=>{
  assert.equal(tableStrategy().value,source.strategies[1].id);
  assert.deepEqual(shownStrategyIndexes(),[1]);
});
step(1);edit(d.querySelector('[data-wizard-select="strategy"]'),source.strategies[0].id);click('next');
mode('tables');
check('a Structure strategy change is reflected in the next table view',()=>{
  assert.equal(tableStrategy().value,source.strategies[0].id);
  assert.deepEqual(shownStrategyIndexes(),[0]);
  assert.equal(JSON.stringify(draft()),untouchedDraft);
});
chooseStrategy('all');
check('All strategies is available without changing any strategy data',()=>{
  assert.deepEqual(shownStrategyIndexes(),[0,1]);
  assert.equal(JSON.stringify(draft()),untouchedDraft);
});
mode('guided');mode('tables');
check('optional guided fields preserve the all-strategies table preference',()=>{
  assert.equal(tableStrategy().value,'all');
  assert.equal(JSON.stringify(draft()),untouchedDraft);
});
chooseStrategy(source.strategies[0].id);
const tableControl=(path)=>{const serialized=JSON.stringify(path);const el=[...d.querySelectorAll('[data-mi-path]')].find(e=>e.getAttribute('data-mi-path')===serialized);assert(el,'Missing table field '+serialized);return el;};
const tableEdit=(path,value)=>edit(tableControl(path),value);
const probabilityPath=['strategies',0,'tree','children',0,'prob'];
const costPath=['strategies',0,'tree','children',0,'cost'];
const initialRoot=draft().strategies[0].tree;
tableEdit(['parameters',0,'value'],0.61);
check('shared-parameter table edit changes the draft while preserving its formula',()=>{
  assert.equal(draft().parameters[0].value,0.61);
  assert.equal(draft().strategies[0].tree.children[0].prob,'p_success');
  assert(E.run(draft()).valid);
  assert.equal(JSON.stringify(source),before);
});
mode('guided');
change('node',initialRoot.children[0].id,'prob','.72');
mode('tables');
check('guided fields and tables edit the same isolated draft',()=>{
  assert.equal(tableControl(probabilityPath).value,'.72');
  assert.equal(draft().strategies[0].tree.children[0].prob,'.72');
  assert.equal(JSON.stringify(source),before);
});
const pendingProbability=tableControl(probabilityPath);
pendingProbability.focus();pendingProbability.value='.74';pendingProbability.dispatchEvent(new w.Event('input',{bubbles:true}));
chooseStrategy(source.strategies[1].id);
check('a pending cell edit is committed before its strategy is hidden',()=>{
  assert.equal(draft().strategies[0].tree.children[0].prob,'.74');
  assert.equal(draft().strategies[1].tree.children[0].prob,source.strategies[1].tree.children[0].prob);
  assert.equal(JSON.stringify(source),before);
});
chooseStrategy(source.strategies[0].id);
assert.equal(tableControl(probabilityPath).value,'.74');
tableEdit(probabilityPath,'.72');
click('next');
tableEdit(costPath,'14.2');
check('cost stage defaults to rewards tables and preserves earlier probability edits',()=>{
  assert.equal(d.querySelector('[data-wizard-input-section]').dataset.wizardInputSection,'rewards');
  assert.equal(draft().strategies[0].tree.children[0].cost,'14.2');
  assert.equal(draft().strategies[0].tree.children[0].prob,'.72');
  assert(!/Markov/i.test(visibleText()));
});
step(1);click('all-inputs');
check('structure shortcut gives probabilities, rewards and settings with a direct Review action',()=>{
  assert.equal(W.getStep(),2);
  assert.equal(d.querySelector('[data-wizard-input-section]').dataset.wizardInputSection,'all');
  assert(tableControl(probabilityPath));assert(tableControl(costPath));assert(tableControl(['settings','discountCost']));
  assert(d.querySelector('[data-wizard-action="review-inputs"]'));
  assert.equal(d.querySelector('[data-wizard-action="next"]'),null);
  assert(d.querySelector('[data-wizard-step="2"]').textContent.includes('All model inputs'));
});
tableEdit(['settings','currency'],'EUR');
check('currency edits immediately update table headings and threshold units without converting values',()=>{
  assert(visibleText().includes('EUR'));
  const thresholdRow=tableControl(['settings','wtp']).closest('tr');
  assert((thresholdRow.textContent+' '+thresholdRow.querySelector('th').title).includes('EUR'));
  assert((thresholdRow.textContent+' '+thresholdRow.querySelector('th').title).includes('QALY'));
  assert.equal(draft().strategies[0].tree.children[0].cost,'14.2');
});
tableEdit(['settings','outcome'],'custom');
tableEdit(['settings','outcomeLabel'],'Attacks avoided');
tableEdit(['settings','outcomeUnit'],'attack avoided');
check('changing outcome units redraws reward headings and willingness-to-pay guidance',()=>{
  assert(visibleText().includes('Attacks avoided'));
  const thresholdRow=tableControl(['settings','wtp']).closest('tr');
  assert((thresholdRow.textContent+' '+thresholdRow.querySelector('th').title).includes('attack avoided'));
  assert(tableControl(['strategies',0,'tree','children',0,'effect']).getAttribute('aria-label').includes('Attacks avoided'));
  assert.equal(draft().settings.outcome,'custom');
  assert.equal(draft().strategies[0].tree.children[0].cost,'14.2');
});
step(1);click('add-node','[data-wizard-id="'+initialRoot.id+'"]');
click('all-inputs');
check('tables regenerate when a new outcome is added to the structure',()=>{
  assert.equal(draft().strategies[0].tree.children.length,3);
  assert(tableControl(['strategies',0,'tree','children',2,'prob']));
  assert(tableControl(['strategies',0,'tree','children',2,'cost']));
});
tableEdit(probabilityPath,'1.2');click('review-inputs');
check('full validation stops an invalid table draft before review or commit',()=>{
  assert.equal(W.getStep(),2);assert.equal(completed,null);
  assert(d.querySelector('#wizard-errors').textContent.length>20);
  assert.equal(tableControl(probabilityPath).getAttribute('aria-invalid'),'true');
  assert.equal(JSON.stringify(source),before);
});
tableEdit(probabilityPath,'.72');click('review-inputs');
check('a valid all-inputs draft jumps to full review with optional stages still accessible',()=>{
  assert.equal(W.getStep(),5);
  assert.equal(d.querySelector('[data-wizard-step="4"]').disabled,false);
  assert(E.run(draft()).valid);
});
click('finish-run');
check('completion applies the current table draft only after review',()=>{
  assert(!W.isOpen());assert(completed.options.run);
  assert.equal(completed.p.settings.outcomeLabel,'Attacks avoided');
  assert.equal(completed.p.strategies[0].tree.children[0].cost,'14.2');
  assert.equal(completed.p.strategies[0].tree.children.length,3);
  assert.equal(JSON.stringify(source),before);
});

// Cancellation must preserve the original including advanced, unexposed fields.
const advanced=T.get('migraine_tree');
advanced.preservedMetadata={context:'Course case',nested:{values:[1,2,3]}};
advanced.strategies[0].tree.evidence={source:'Class materials'};
const savedAdvanced=JSON.stringify(advanced);
W.open({project:advanced});click('next');click('all-inputs');
tableEdit(['strategies',0,'initialCost'],'25');
w.confirm=()=>false;click('cancel');
check('declining cancellation keeps the complete table draft',()=>{
  assert(W.isOpen());assert.equal(draft().strategies[0].initialCost,'25');
  assert.equal(JSON.stringify(draft().preservedMetadata),JSON.stringify(advanced.preservedMetadata));
});
w.confirm=()=>true;click('cancel');
check('cancelling a table draft leaves all source fields unchanged',()=>{
  assert(!W.isOpen());assert.equal(JSON.stringify(advanced),savedAdvanced);
});

// Markov users can correct initial occupancy in the all-inputs route itself.
const markov=T.get('blank_markov');markov.states[0].initial='.8';
const savedMarkov=JSON.stringify(markov);
W.open({project:markov});click('next');click('all-inputs');
check('Markov structure shortcut permits incomplete numerical inputs to be repaired in tables',()=>{
  assert.equal(W.getStep(),2);
  assert.equal(tableControl(['states',0,'initial']).value,'.8');
  assert(tableControl(['strategies',0,'transitions','well','ill']));
  chooseStrategy('all');
  assert(tableControl(['strategies',1,'transitions','well','ill']));
});
tableEdit(['states',1,'initial'],'.2');
tableEdit(['settings','cycles'],8);
click('review-inputs');
check('Markov table edits validate the complete cohort before review',()=>{
  assert.equal(W.getStep(),5);assert(E.run(draft()).valid);
  assert.equal(draft().settings.cycles,8);
  assert.equal(JSON.stringify(markov),savedMarkov);
});
click('cancel');

// Imported hybrid projects remain supported even before a modelKind marker existed.
const legacyHybrid=T.get('hiv_decision_markov');delete legacyHybrid.modelKind;
const savedHybrid=JSON.stringify(legacyHybrid);
W.open({project:legacyHybrid});click('next');
check('existing embedded cohorts infer hybrid mode without migrating the saved model',()=>{
  assert.equal(d.querySelectorAll('.wz-symbol-legend li').length,4);
  const symbol=d.querySelector('.wz-symbol-legend .wz-node-markov');
  assert.equal(w.getComputedStyle(symbol).color,'rgb(124, 58, 237)');
  assert.equal(symbol.querySelectorAll('circle').length,2);assert.equal(symbol.querySelector('text').textContent,'M');
  assert(d.querySelector('option[value="markov"]'));
  assert(!Object.hasOwn(draft(),'modelKind'));
});
click('all-inputs');
const secondStrategy=draft().strategies[1];
chooseStrategy(secondStrategy.id);
click('edit-markov','[data-wizard-strategy="'+secondStrategy.id+'"]');
click('next');click('all-inputs');
check('embedded table setup keeps inherited settings locked and local duration editable',()=>{
  assert.equal(draft().type,'markov');
  for(const key of ['currency','outcome','discountCost','discountEffect','wtp','cohort'])assert(tableControl(['settings',key]).disabled,key+' must be inherited');
  assert.equal(tableControl(['settings','cycles']).disabled,false);
});
const revisedParameterValue=Number(draft().parameters[0].value)*.9;
check('embedded wizard retains deliberate edits to shared parameter definitions',()=>{
  assert.equal(tableControl(['parameters',0,'value']).disabled,false);
});
tableEdit(['parameters',0,'value'],revisedParameterValue);
tableEdit(['settings','cycles'],8);
click('review-inputs');click('finish-run');
check('editing a cohort from all-strategy tables returns to the correct parent branch draft',()=>{
  assert.equal(draft().type,'tree');assert.equal(W.getStep(),2);
  assert.equal(draft().parameters[0].value,revisedParameterValue);
  assert.equal(draft().strategies[1].tree.markovModel.settings.cycles,8);
  assert.equal(draft().strategies[0].tree.markovModel.settings.cycles,legacyHybrid.strategies[0].tree.markovModel.settings.cycles);
  assert.equal(JSON.stringify(legacyHybrid),savedHybrid);
});
click('cancel');

let cancellationPrompts=0;
w.confirm=()=>{cancellationPrompts++;return true;};
W.open({project:source});click('next');click('next');
chooseStrategy(source.strategies[1].id);chooseStrategy('all');chooseStrategy(source.strategies[0].id);
click('cancel');
check('strategy filtering alone never marks the wizard draft as modified',()=>{
  assert(!W.isOpen());assert.equal(cancellationPrompts,0);
  assert.equal(JSON.stringify(source),before);
});
w.confirm=()=>true;

check('actual table and wizard flows run without JavaScript errors',()=>assert.deepEqual(errors,[]));
console.log(JSON.stringify({checks,notes:'Real input-table/wizard DOM events, numerical validation and draft integrity; no rendered browser'},null,2));
