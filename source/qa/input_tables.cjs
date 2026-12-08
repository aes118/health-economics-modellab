/* Focused input-table QA: real DOM events, source preservation and numerical consequences. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const errors = [], vc = new VirtualConsole();
vc.on('jsdomError', (error) => errors.push(error.message));
const dom = new JSDOM('<!doctype html><html><body><div id="inputs"></div></body></html>', {url:'https://inputs.test/', runScripts:'outside-only', pretendToBeVisual:true, virtualConsole:vc});
const w = dom.window, d = w.document, host = d.querySelector('#inputs');
for (const file of ['engine.js','templates.js','inputs.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), dom.getInternalVMContext(), {filename:file});
const T = w.ModelTemplates, E = w.ModelEngine, I = w.ModelInputs;
let checks = 0, current, changes, controller;
const eq = (a,b,tolerance=1e-9) => assert.ok(Math.abs(a-b) < tolerance, `${a} != ${b}`);
const check = (name, action) => { action(); checks++; console.log('PASS ' + name); };
function mount(p, options = {}) {
  current = p; changes = [];
  controller = I.render(p, host, Object.assign({selectedStrategyId:'all',showDetails:true,onChange:(next, change) => { current = next; changes.push(change); }}, options));
  return controller;
}
function fields(p) { return [...host.querySelectorAll('[data-mi-path]')].filter((input) => input.getAttribute('data-mi-path') === JSON.stringify(p)); }
function input(p, i = 0) { const result = fields(p)[i]; assert(result, 'Missing input ' + JSON.stringify(p)); return result; }
function change(p, value, i = 0) { const el = input(p, i); el.value = String(value); el.dispatchEvent(new w.Event('change', {bubbles:true})); return el; }
function terminalPaths(p) {
  const out = [];
  function visit(n, at) { if (n.type === 'terminal') out.push(at); (n.children || []).forEach((child, i) => visit(child, at.concat('children', i))); }
  p.strategies.forEach((s, si) => visit(s.tree, ['strategies',si,'tree'])); return out;
}
function flatten(p) { const out=[]; function visit(n){out.push(n);(n.children||[]).forEach(visit);} p.strategies.forEach(s=>visit(s.tree)); return out; }
function paramIndex(p, name) { const index = p.parameters.findIndex((parameter) => parameter.name === name); assert(index >= 0, name); return index; }
function compact(p, options = {}) {
  if(controller)controller.destroy();
  return mount(p,Object.assign({selectedStrategyId:undefined,showDetails:undefined},options));
}
function chooseStrategy(id) { const select=host.querySelector('[data-mi-strategy]');assert(select);select.value=id;select.dispatchEvent(new w.Event('change',{bubbles:true})); }
function details(value) { const checkbox=host.querySelector('[data-mi-show-details]');assert(checkbox);checkbox.checked=value;checkbox.dispatchEvent(new w.Event('change',{bubbles:true})); }

check('all twelve templates generate complete, initially valid tables without changing their models', () => {
  for (const p of T.all()) {
    const original = JSON.stringify(p); mount(p);
    assert(controller.validate().valid, p.id + ': ' + controller.validate().errors.join('; '));
    assert.equal(JSON.stringify(p), original);
    assert(host.querySelectorAll('table').length > 0);
    for (const field of host.querySelectorAll('input,select')) assert(field.getAttribute('aria-label'), 'Input needs an accessible name');
    for (const header of host.querySelectorAll('thead th')) assert.equal(header.getAttribute('scope'), 'col');
  }
});

const migraine = T.get('migraine_tree'), originalMigraine = JSON.stringify(migraine);
mount(migraine);
check('migraine tables contain all conditional branches and ten final pathways across both strategies', () => {
  const groups = flatten(migraine).filter(n=>n.type==='chance');
  assert.equal(groups.length, 8);
  assert.equal(host.querySelectorAll('[data-mi-group]').length, 8);
  assert.equal([...host.querySelectorAll('[data-mi-path]')].filter(el=>JSON.parse(el.dataset.miPath).at(-1)==='prob').length, 16);
  assert.equal(terminalPaths(migraine).length, 10);
  for(const at of terminalPaths(migraine)) assert(input(at.concat('cost')));
  assert.match(host.textContent,/Caffeine\/ergotamine/);
  assert.equal(/Markov/.test(host.textContent),false);
});
check('decision alternatives have no probability fields', () => {
  const p=T.get('blank_tree');p.strategies[0].tree.type='decision';mount(p,{section:'probabilities'});
  assert.equal(fields(['strategies',0,'tree','children',0,'prob']).length,0);
  assert.equal(fields(['strategies',0,'tree','prob']).length,0);
  assert.equal(fields(['strategies',1,'tree','children',0,'prob']).length,1);
});

mount(migraine);
const terminal = terminalPaths(migraine)[0], costRef = input(terminal.concat('cost')).value, ci = paramIndex(migraine,costRef);
check('shared numeric cost edits retain formulas, update every use, preserve bounds and retain focus', () => {
  const before = JSON.parse(JSON.stringify(migraine.parameters[ci]));
  const sourceField=input(['parameters',ci,'value']);sourceField.focus();
  sourceField.value='20';sourceField.dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.equal(d.activeElement,sourceField);
  assert.equal(current.parameters[ci].value,20);
  assert.equal(current.parameters[ci].low,before.low);
  assert.equal(current.parameters[ci].high,before.high);
  assert.equal(input(terminal.concat('cost')).value,costRef);
  assert.equal(current.strategies[0].tree.children[0].children[0].cost,costRef);
  fields(['parameters',ci,'value']).forEach(field=>assert.equal(field.value,'20'));
  const beforeResult=E.run(migraine),afterResult=E.run(current);assert(afterResult.valid,afterResult.errors.join(' '));
  assert(afterResult.results[0].cost>beforeResult.results[0].cost);
  eq(afterResult.results[1].cost,beforeResult.results[1].cost);
  assert.equal(JSON.stringify(migraine),originalMigraine);
  assert.deepEqual(Array.from(changes.at(-1).path),['parameters',ci,'value']);
});
check('conditional probability previews and group errors update after shared parameter changes', () => {
  const ref=current.strategies[0].tree.children[0].prob,pi=paramIndex(current,ref);
  change(['parameters',pi,'value'],1.2);
  assert(!controller.validate().valid);
  assert.match(host.querySelector('[data-mi-group]').textContent,/between 0 and 1/);
  assert.equal(input(['strategies',0,'tree','children',0,'prob']).getAttribute('aria-invalid'),'true');
  change(['parameters',pi,'value'],.558);
  assert(controller.validate().valid,controller.validate().errors.join(' '));
});
check('editing one branch expression replaces only that reference and preserves every other use', () => {
  const p=T.get('blank_tree');mount(p,{section:'probabilities'});
  const reference=current.strategies[0].tree.children[0].prob,index=paramIndex(current,reference),oldParam=current.parameters[index].value;
  change(['strategies',0,'tree','children',0,'prob'],'.8');
  assert.equal(current.strategies[0].tree.children[0].prob,'.8');
  assert.equal(current.parameters[index].value,oldParam);
  assert(controller.validate().valid);
  assert.match(host.querySelector('[data-mi-group]').textContent,/Σ 1/);
  change(['strategies',0,'tree','children',0,'prob'],'auto');
  assert(!controller.validate().valid);assert.match(host.textContent,/Only one/);
});
check('negative utility scores and zero values survive commits and calculations', () => {
  mount(migraine,{section:'rewards'});
  const path=terminalPaths(migraine)[0];change(path.concat('effect'),'-.45');change(path.concat('cost'),'0');
  assert.equal(current.strategies[0].tree.children[0].children[0].effect,'-.45');
  assert.equal(current.strategies[0].tree.children[0].children[0].cost,'0');
  assert(controller.validate().valid);const result=E.run(current);assert(result.valid,result.errors.join(' '));
  assert(result.results[0].effect<E.run(migraine).results[0].effect);
});
check('earlier costs remain visible and terminal rows identify complete versus additional costs immediately', () => {
  const p=T.get('blank_tree');p.strategies.forEach(s=>{s.initialCost='0';s.tree.cost='0';});mount(p,{section:'rewards'});
  assert.match(host.querySelector('[data-mi-prior-cost]').textContent,/Complete/);
  change(['strategies',0,'tree','cost'],'12');
  assert.match(host.querySelector('[data-mi-prior-cost]').textContent,/Additional/);
  assert.match(host.querySelector('[data-mi-prior-cost]').textContent,/12/);
  change(['strategies',0,'initialCost'],'-12');
  assert.match(host.querySelector('[data-mi-prior-cost]').textContent,/earlier 0/);
  assert.match(host.querySelector('[data-mi-prior-cost]').textContent,/Additional/,'Offsetting nonzero costs must not be described as absent');
  assert(input(['strategies',0,'tree','effect']));assert(input(['strategies',0,'tree','time']));
});
check('utility-times-years modes are preserved and life-year help matches the engine', () => {
  const p=T.get('treatment_tree');p.settings.outcome='lifeYears';const initial=JSON.stringify(p);mount(p,{section:'rewards'});
  assert.match(host.textContent,/Life-years use years only/);
  assert.equal(input(['strategies',0,'tree','children',0,'payoffMode']).value,'utility');
  assert.equal(JSON.stringify(p),initial);
  const expected=E.run(p).results[0].effect;
  change(['strategies',0,'tree','children',0,'utility'],'-.5');
  eq(E.run(current).results[0].effect,expected);
  change(['strategies',0,'tree','children',0,'payoffMode'],'direct');
  assert.equal(current.strategies[0].tree.children[0].utility,'-.5');
  assert.equal(input(['strategies',0,'tree','children',0,'effect']).value,'0');
});
check('custom outcomes keep legacy utility fields visible until an explicit mode choice', () => {
  const p=T.get('treatment_tree');p.settings.outcome='custom';p.settings.outcomeLabel='Cases prevented';mount(p,{section:'rewards'});
  assert.equal(input(['strategies',0,'tree','children',0,'payoffMode']).value,'utility');
  assert(!controller.validate().valid);
  assert.match(host.textContent,/choose direct entry/);
});
check('currency and outcome label edits refresh column labels and leave values untouched', () => {
  mount(migraine);change(['settings','currency'],'USD');
  assert.match(host.textContent,/Terminal pathways — costs in USD/);
  assert.equal(input(terminal.concat('cost')).value,costRef);
  change(['settings','outcomeLabel'],'Benefit score');
  assert.match(host.textContent,/Benefit score/);
});

check('Markov tables show every transition matrix and cycle-one formulas at base values', () => {
  const p=T.get('hiv_markov'),snapshot=JSON.stringify(p);mount(p);
  assert.equal(host.querySelectorAll('.mi-matrix').length,2);
  assert.equal(host.querySelectorAll('[data-mi-group]').length,9);
  const expression=input(['strategies',1,'transitions','A','B']);
  assert.match(expression.value,/cycle <= treatment_cycles/);
  eq(Number(expression.closest('.mi-expression').querySelector('output').textContent),.202*.509);
  assert.equal(JSON.stringify(p),snapshot);
  assert(input(['states',0,'initial']));assert(input(['states',0,'cost']));assert(input(['states',0,'utility']));
});
check('Markov initial distributions and transitions show inline out-of-range and total errors', () => {
  const p=T.get('blank_markov');mount(p,{section:'probabilities'});
  change(['states',0,'initial'],'.9');assert(!controller.validate().valid);assert.match(host.querySelector('[data-mi-group]').textContent,/total 0.9/);
  change(['states',0,'initial'],'1');assert(controller.validate().valid);
  change(['strategies',0,'transitions','well','ill'],'1.1');assert(!controller.validate().valid);
  assert.equal(input(['strategies',0,'transitions','well','ill']).getAttribute('aria-invalid'),'true');
  assert(input(['strategies',0,'transitions','dead','dead']).disabled);
});
check('optional Markov overrides preserve zero and delete only the cleared override', () => {
  const p=T.get('blank_markov');p.extraEvidence={source:'Keep me'};p.strategies[0].stateCosts={ill:'1250',well:'80'};p.strategies[0].stateUtilities={ill:'-.2'};p.strategies[0].transitionCosts={ill:{dead:'500'}};mount(p,{section:'rewards'});
  change(['strategies',0,'stateCosts','ill'],'0');assert.equal(current.strategies[0].stateCosts.ill,'0');
  change(['strategies',0,'stateCosts','ill'],'');assert(!Object.hasOwn(current.strategies[0].stateCosts,'ill'));assert.equal(current.strategies[0].stateCosts.well,'80');
  change(['strategies',0,'transitionCosts','ill','dead'],'750');
  assert.equal(current.strategies[0].transitionCosts.ill.dead,'750');assert.equal(current.strategies[0].stateUtilities.ill,'-.2');
  assert.equal(current.extraEvidence.source,'Keep me');assert.equal(p.strategies[0].stateCosts.ill,'1250');
  assert(E.run(current).valid);
});
check('nonzero death-state rewards in an imported model are reported inline', () => {
  const p=T.get('blank_markov');p.states[2].cost='3';mount(p,{section:'rewards'});
  assert(!controller.validate().valid);
  assert.equal(input(['states',2,'cost']).getAttribute('aria-invalid'),'true');
});
check('existing transition event costs remain visible even on absorbing-state self-transitions', () => {
  const p=T.get('blank_markov');p.strategies[0].transitionCosts={dead:{dead:'8'}};mount(p,{section:'rewards'});
  assert.equal(input(['strategies',0,'transitionCosts','dead','dead']).value,'8');
  change(['strategies',0,'transitionCosts','dead','dead'],'0');assert.equal(current.strategies[0].transitionCosts.dead.dead,'0');
});
check('hybrid tables edit the selected nested cohort without rewriting inherited values', () => {
  const p=T.get('hiv_decision_markov'),before=JSON.stringify(p);mount(p);
  const at=['strategies',1,'tree','markovModel'];
  assert(input(at.concat('strategies',0,'cycleCost')));
  change(at.concat('strategies',0,'cycleCost'),'1234');
  assert.equal(current.strategies[1].tree.markovModel.strategies[0].cycleCost,'1234');
  assert.equal(current.strategies[0].tree.markovModel.strategies[0].cycleCost,p.strategies[0].tree.markovModel.strategies[0].cycleCost);
  assert.equal(current.strategies[1].tree.markovModel.parameters.length,0);
  assert.equal(JSON.stringify(p),before);assert(E.run(current).valid);
  change(at.concat('settings','cycles'),'7');assert.equal(current.strategies[1].tree.markovModel.settings.cycles,7);
  assert.equal(current.settings.cycles,p.settings.cycles);
});
check('embedded settings lock inherited globals, with explicit shared-parameter editing support', () => {
  const p=T.get('hiv_decision_markov'),branch=E.effectiveMarkovProject(p,p.strategies[0].tree);mount(branch,{embedded:true});
  ['currency','outcome','discountCost','discountEffect','wtp','cohort'].forEach(key=>assert(input(['settings',key]).disabled,key));
  assert(!input(['settings','cycles']).disabled);assert(!input(['settings','cycleLength']).disabled);assert(input(['parameters',0,'value']).disabled);
  mount(branch,{embedded:true,allowEmbeddedParameters:true});assert(!input(['parameters',0,'value']).disabled);assert(input(['settings','currency']).disabled);
  change(['parameters',0,'value'],'2200');assert.equal(current.parameters[0].value,2200);assert.match(host.textContent,/changes apply across all its branches/);
});
check('failed or declined callbacks restore the prior model and prevent duplicate outer events', () => {
  const p=T.get('blank_tree');let bubbled=0;const listener=()=>bubbled++;d.addEventListener('change',listener);
  mount(p,{section:'rewards',onChange:()=>false});change(['strategies',0,'initialCost'],'25');assert.equal(input(['strategies',0,'initialCost']).value,p.strategies[0].initialCost);
  mount(p,{section:'rewards',onChange:()=>{throw new Error('Rejected for test');}});change(['strategies',0,'initialCost'],'25');assert.equal(input(['strategies',0,'initialCost']).value,p.strategies[0].initialCost);
  assert.match(host.querySelector('[data-mi-summary]').textContent,/could not be applied/);assert.equal(bubbled,0);d.removeEventListener('change',listener);
});
check('imported labels and IDs are escaped without losing field addressing', () => {
  const p=T.get('blank_tree');p.strategies[0].tree.children[0].id='odd"id]';p.strategies[0].tree.children[0].name='<img src=x onerror="window.bad=true">';mount(p);
  assert.equal(host.querySelectorAll('img,script').length,0);assert.match(host.textContent,/<img src=x/);
  change(['strategies',0,'tree','children',0,'cost'],'11');assert.equal(current.strategies[0].tree.children[0].cost,'11');assert.equal(w.bad,undefined);
});
check('compact view defaults to one strategy with event, branch and probability columns', () => {
  const p=T.get('migraine_tree'),before=JSON.stringify(p);compact(p,{section:'probabilities'});
  assert.equal(host.querySelector('[data-mi-strategy]').value,p.strategies[0].id);
  assert.equal(host.querySelectorAll('[data-mi-group]').length,4);
  assert.equal(host.querySelector('.mi-probabilities tbody').rows.length,8);
  assert.deepEqual([...host.querySelectorAll('.mi-probabilities thead th')].map(el=>el.textContent),['Event','Branch','Probability']);
  assert.equal(host.querySelectorAll('.mi-probabilities .mi-strategy-row').length,0);
  assert.equal(host.querySelectorAll('.mi-event-cell[rowspan="2"]').length,4);
  assert.equal(host.querySelectorAll('.mi-intro,.mi-context').length,0);
  assert.equal(JSON.stringify(p),before);assert.equal(changes.length,0);
});
check('strategy and All filters change only the view and preserve original path indices', () => {
  const p=T.get('migraine_tree'),before=JSON.stringify(p),selected=[];compact(p,{section:'probabilities',onStrategyChange:id=>selected.push(id)});
  chooseStrategy(p.strategies[1].id);
  assert.equal(fields(['strategies',0,'tree','children',0,'prob']).length,0);
  assert.equal(fields(['strategies',1,'tree','children',0,'prob']).length,1);
  chooseStrategy('all');assert.equal(host.querySelectorAll('[data-mi-group]').length,8);
  assert.equal(host.querySelectorAll('.mi-probabilities .mi-strategy-row').length,2);
  assert.deepEqual(selected,[p.strategies[1].id,'all']);assert.equal(changes.length,0);assert.equal(JSON.stringify(current),before);
});
check('switching strategy commits a pending literal edit before rebuilding the table', () => {
  const p=T.get('blank_tree');p.strategies[0].tree.children[0].prob='.5';const before=JSON.stringify(p);
  compact(p,{section:'probabilities'});
  const control=input(['strategies',0,'tree','children',0,'prob']);control.focus();control.value='.7';control.dispatchEvent(new w.Event('input',{bubbles:true}));
  chooseStrategy(p.strategies[1].id);
  assert.equal(current.strategies[0].tree.children[0].prob,'.7');assert.equal(changes.length,1);assert.equal(JSON.stringify(p),before);
  chooseStrategy(p.strategies[0].id);assert.equal(input(['strategies',0,'tree','children',0,'prob']).value,'.7');assert(controller.validate().valid);
});
check('formulas and details are a display choice that preserves the selected strategy and model', () => {
  const p=T.get('migraine_tree'),before=JSON.stringify(p);compact(p,{section:'rewards'});
  const leaf=terminalPaths(p)[0];
  assert.deepEqual([...host.querySelectorAll('.mi-payoff-table thead th')].map(el=>el.textContent),['Pathway','Cost (Cost units)','Expected utility']);
  assert.equal(fields(leaf.concat('time')).length,0);assert.equal(fields(leaf.concat('payoffMode')).length,0);
  assert(!host.classList.contains('mi-show-details'));
  details(true);assert(host.classList.contains('mi-show-details'));assert(input(leaf.concat('time')));assert(input(leaf.concat('payoffMode')));
  chooseStrategy(p.strategies[1].id);assert(host.querySelector('[data-mi-show-details]').checked);
  details(false);assert.equal(fields(['strategies',1,'tree','children',0,'children',0,'payoffMode']).length,0);
  assert.equal(JSON.stringify(current),before);assert.equal(changes.length,0);
});
check('compact rewards expose existing earlier amounts and nonzero payoff times automatically', () => {
  const p=T.get('treatment_tree');p.strategies[0].tree.cost='12';p.strategies[0].tree.effect='.1';p.strategies[0].tree.children[0].time='2';
  compact(p,{section:'rewards'});
  assert(host.querySelector('[data-mi-earlier-events]').open);
  assert.match(host.querySelector('[data-mi-earlier-summary]').textContent,/nonzero/);
  assert(!host.querySelector('[data-mi-prior-cost]').hidden);assert.match(host.querySelector('[data-mi-prior-cost]').textContent,/12/);
  assert(!host.querySelector('[data-mi-prior-effect]').hidden);
  assert.equal(input(['strategies',0,'tree','children',0,'time']).value,'2');
  assert(input(['strategies',0,'tree','children',0,'utility']));assert(input(['strategies',0,'tree','children',0,'years']));
});
check('shared parameter edits reveal newly nonzero earlier rewards without resetting focus', () => {
  const p=T.get('blank_tree');p.parameters.push({name:'earlier_cost',value:0,distribution:'fixed'});p.strategies[0].tree.cost='earlier_cost';
  compact(p,{section:'rewards'});const pi=paramIndex(p,'earlier_cost');assert(!host.querySelector('[data-mi-earlier-events]').open);
  const control=input(['parameters',pi,'value']);control.focus();change(['parameters',pi,'value'],'8');
  assert.equal(d.activeElement,control);assert(host.querySelector('[data-mi-earlier-events]').open);
  assert(!host.querySelector('[data-mi-prior-cost]').hidden);assert.match(host.querySelector('[data-mi-prior-cost]').textContent,/8/);
  assert.equal(current.strategies[0].tree.cost,'earlier_cost');
});
check('filtered Markov matrices retain global state inputs and synchronize after switching strategies', () => {
  const p=T.get('blank_markov');compact(p,{section:'all'});assert.equal(host.querySelectorAll('.mi-matrix').length,1);
  change(['states',1,'cost'],'1500');chooseStrategy(p.strategies[1].id);
  assert.equal(host.querySelectorAll('.mi-matrix').length,1);assert.equal(input(['states',1,'cost']).value,'1500');
  assert.equal(fields(['strategies',0,'transitions','well','ill']).length,0);assert(input(['strategies',1,'transitions','well','ill']));
  assert.match(host.textContent,/shared across strategies/);
  chooseStrategy('all');assert.equal(host.querySelectorAll('.mi-matrix').length,2);assert.equal(changes.length,1);
});
check('compound formulas show readonly calculated values and update without replacing expressions', () => {
  const p=T.get('hiv_markov');compact(p,{section:'probabilities',selectedStrategyId:p.strategies[1].id});
  const at=['strategies',1,'transitions','A','B'],formula=input(at),cell=formula.closest('.mi-expression');
  assert(cell.querySelector('.mi-derived[aria-readonly="true"]'));assert(cell.querySelector('.mi-calc-marker'));
  assert(formula.closest('.mi-formula-detail'));assert(!host.classList.contains('mi-show-details'));
  assert.match(host.querySelector('.mi-key').textContent,/calculated \(read only\)/);
  eq(Number(cell.querySelector('output').textContent),.202*.509);
  const ri=paramIndex(p,'rr');change(['parameters',ri,'value'],.5);
  assert.equal(input(at).value,p.strategies[1].transitions.A.B);eq(Number(cell.querySelector('output').textContent),.202*.5);
  details(true);assert(host.classList.contains('mi-show-details'));assert(input(at));
  change(at,'p_ab * .25');assert.equal(current.strategies[1].transitions.A.B,'p_ab * .25');
  eq(Number(input(at).closest('.mi-expression').querySelector('output').textContent),.202*.25);
});
check('refresh and section rerenders retain the filter; a single cohort hides the unnecessary selector', () => {
  const p=T.get('migraine_tree');compact(p,{section:'probabilities'});chooseStrategy(p.strategies[1].id);
  controller.refresh(current);assert.equal(host.querySelector('[data-mi-strategy]').value,p.strategies[1].id);
  controller=I.render(current,host,{section:'rewards'});assert.equal(host.querySelector('[data-mi-strategy]').value,p.strategies[1].id);
  controller.refresh(current,{selectedStrategyId:'all'});assert.equal(host.querySelector('[data-mi-strategy]').value,'all');
  compact(T.get('blank_markov_single'));assert.equal(host.querySelector('[data-mi-strategy]'),null);
});
check('essential units and discount conventions remain visible in compact settings', () => {
  const p=T.get('blank_markov');compact(p,{section:'settings'});
  assert.match(input(['settings','wtp']).closest('tr').textContent,/USD\/QALY/);
  assert.match(input(['settings','discountCost']).closest('tr').textContent,/0.03 = 3%/);
  assert.match(input(['settings','discountEffect']).closest('tr').textContent,/0.03 = 3%/);
});
check('full validation and all DOM interactions finish without JavaScript errors', () => {
  assert(I.validate(T.get('migraine_tree')).valid);assert.deepEqual(errors,[]);
});
console.log(JSON.stringify({checks,notes:'DOM/event, model preservation and numerical verification; rendered app QA is separate.'},null,2));
dom.window.close();
