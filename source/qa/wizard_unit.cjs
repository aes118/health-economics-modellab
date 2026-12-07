const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));vc.on('error',e=>errors.push(String(e)));
const dom=new JSDOM('<!doctype html><body><button id="origin">Open</button></body>',{url:'https://wizard.test/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
const w=dom.window,d=w.document,ctx=dom.getInternalVMContext();w.confirm=()=>true;w.scrollTo=()=>{};
for(const file of ['engine.js','templates.js','charts.js','wizard.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',file),'utf8'),ctx,{filename:file});
const E=w.ModelEngine,W=w.ModelWizard,T=w.ModelTemplates;
let checks=0;
const check=(name,fn)=>{fn();checks++;console.log('PASS '+name);};
const draft=()=>W.getDraft();
const control=(kind,id,field)=>{const el=[...d.querySelectorAll('[data-wizard-kind]')].find(e=>e.dataset.wizardKind===kind&&e.dataset.wizardId===(id||'')&&e.dataset.wizardField===field);assert(el,'Missing '+kind+'/'+id+'/'+field);return el;};
const change=(kind,id,field,value)=>{const el=control(kind,id,field);if(el.type==='checkbox')el.checked=!!value;else el.value=String(value);el.dispatchEvent(new w.Event('change',{bubbles:true}));};
const select=(key,value)=>{const el=d.querySelector('[data-wizard-select="'+key+'"]');assert(el,'Missing selector '+key);el.value=value;el.dispatchEvent(new w.Event('change',{bubbles:true}));};
const click=(action,id)=>{const el=[...d.querySelectorAll('[data-wizard-action="'+action+'"]')].find(x=>id===undefined||x.dataset.wizardId===id);assert(el,'Missing action '+action+'/'+id);el.click();};
const step=(i)=>{const el=d.querySelector('[data-wizard-action="step"][data-wizard-step="'+i+'"]');assert(el);el.click();};
const equal=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
function leaves(node,out=[]){if(node.type==='terminal')out.push(node);else node.children.forEach(n=>leaves(n,out));return out;}

// Build a nested migraine topology through the generic controls, not the example.
const blank=T.get('blank_tree');blank.parameters=[];blank.settings.outcome='custom';blank.settings.outcomeLabel='Expected utility';blank.settings.outcomeUnit='utility unit';blank.settings.currency='Cost units';blank.settings.wtp=0;
blank.strategies.forEach(s=>{s.initialCost='0';s.tree.cost='0';s.tree.effect='0';s.tree.children.forEach((n,i)=>{n.prob=i?'auto':'.5';n.cost='0';n.effect='0';n.payoffMode='direct';});});
const before=JSON.stringify(blank);let completed=null,accept=false,cancelled=0;
d.querySelector('#origin').focus();W.open({project:blank,isNew:true,onComplete:(p,options)=>{if(!accept)return false;completed={p,options};return true;},onCancel:()=>cancelled++});
check('draft opens at first of six labelled stages',()=>{assert.equal(W.getStep(),0);assert.equal(d.querySelectorAll('.wz-steps button').length,6);assert.equal(d.querySelector('[role="dialog"]').getAttribute('aria-modal'),'true');});
change('project','','name','Migraine built through the wizard');
let p=draft();change('strategy-name',p.strategies[0].id,'name','Sumatriptan');change('strategy-name',p.strategies[1].id,'name','Caffeine/ergotamine');
click('next');assert.equal(W.getStep(),1);
let root=draft().strategies[0].tree;
change('node',root.id,'name','Initial response');change('node',root.children[0].id,'name','Relief');change('node',root.children[1].id,'name','No relief');
click('select-node',root.children[0].id);change('node',root.children[0].id,'type','chance');
let relief=draft().strategies[0].tree.children[0];change('node',relief.children[0].id,'name','No recurrence');change('node',relief.children[1].id,'name','Recurrence');
root=draft().strategies[0].tree;click('select-node',root.children[1].id);change('node',root.children[1].id,'type','chance');
let noRelief=draft().strategies[0].tree.children[1];change('node',noRelief.children[0].id,'name','Endures attack');change('node',noRelief.children[1].id,'name','Emergency care');
click('select-node',noRelief.children[1].id);change('node',noRelief.children[1].id,'type','chance');
let er=draft().strategies[0].tree.children[1].children[1];change('node',er.children[0].id,'name','Relief after ER');change('node',er.children[1].id,'name','Hospitalisation');
click('copy-tree');
check('generic builder creates and copies three levels with five terminal paths',()=>{const q=draft();assert.equal(leaves(q.strategies[0].tree).length,5);assert.equal(leaves(q.strategies[1].tree).length,5);const a=leaves(q.strategies[0].tree).map(n=>n.id),b=leaves(q.strategies[1].tree).map(n=>n.id);assert.equal(a.some(id=>b.includes(id)),false);assert.equal(JSON.stringify(blank),before);});
click('next');assert.equal(W.getStep(),2);
function setProbabilities(strategyId,reliefProbability,noRecurrence){select('strategy',strategyId);const r=draft().strategies.find(s=>s.id===strategyId).tree;const groups=[[r,reliefProbability],[r.children[0],noRecurrence],[r.children[1],.92],[r.children[1].children[1],.998]];for(const [node,prob]of groups){select('event',node.id);change('node',node.children[0].id,'prob',prob);change('node',node.children[1].id,'prob','auto');}}
p=draft();setProbabilities(p.strategies[0].id,.558,.594);setProbabilities(p.strategies[1].id,.379,.703);
check('all chance groups show conditional probabilities that total one',()=>{assert.deepEqual(Array.from(W.validateStep(2)),[]);assert.match(d.querySelector('[data-wizard-feedback="probabilities"]').textContent,/total 1/);});
click('next');assert.equal(W.getStep(),3);
const costs=[[16.10,32.20,16.10,79.26,1172],[1.32,2.64,1.32,64.45,1157]],utilities=[1,.9,-.3,.1,-.3];
for(let i=0;i<2;i++){const s=draft().strategies[i];select('strategy',s.id);leaves(s.tree).forEach((leaf,j)=>{change('node',leaf.id,'cost',costs[i][j]);change('node',leaf.id,'effect',utilities[j]);change('node',leaf.id,'pathway',String.fromCharCode(65+i*5+j));});}
check('negative scores and complete-path cost previews are supported',()=>{assert.deepEqual(Array.from(W.validateStep(3)),[]);assert.match(d.querySelector('.wz-payoff-preview').textContent,/Expected cost/);assert.ok([...d.querySelectorAll('.wz-field>span')].some(e=>e.textContent==='Complete pathway cost'));});
const second=draft().strategies[1];change('strategy',second.id,'initialCost','5');
check('initial-cost changes immediately relabel terminal costs as additional',()=>{assert.ok([...d.querySelectorAll('.wz-field>span')].some(e=>e.textContent==='Additional terminal cost'));assert.match(d.querySelector('[data-wizard-prior]').textContent,/5 Cost units/);});
change('strategy',second.id,'initialCost','0');
click('next');assert.equal(W.getStep(),4);change('settings','','discountCost',0);change('settings','','discountEffect',0);change('settings','','wtp',0);click('next');assert.equal(W.getStep(),5);
check('wizard-built migraine matches independent path arithmetic',()=>{const r=E.run(draft());assert(r.valid,r.errors.join(' '));equal(r.results[0].cost,22.0580389728);equal(r.results[0].effect,.416860912);equal(r.results[1].cost,4.713437328);equal(r.results[1].effect,.201275956);assert.equal(r.results[0].paths.length,5);assert.equal(r.results[1].paths.length,5);assert.match(d.querySelector('#wizard-root').textContent,/Joint probability/);});
click('finish-run');
check('declined replacement preserves final-step draft',()=>{assert(W.isOpen());assert.equal(W.getStep(),5);assert.equal(completed,null);});
accept=true;click('finish-run');
check('successful completion supplies valid draft and returns focus',()=>{assert(!W.isOpen());assert(completed.options.run);assert.equal(completed.p.name,'Migraine built through the wizard');assert.equal(d.activeElement.id,'origin');assert.equal(JSON.stringify(blank),before);});

// Build a custom Markov state and verify validation gates.
const markov=T.get('blank_markov'),original=JSON.stringify(markov);completed=null;
W.open({project:markov,isNew:true,onComplete:(p,options)=>{completed={p,options};}});click('next');click('add-state');p=draft();const recovery=p.states.at(-1);
change('state',recovery.id,'name','Recovery');change('state',recovery.id,'initial','.2');click('next');
check('Markov wizard blocks incorrect initial distributions',()=>{assert.equal(W.getStep(),1);assert.match(d.querySelector('#wizard-errors').textContent,/total 1/);});
change('state',recovery.id,'initial','0');click('next');assert.equal(W.getStep(),2);
p=draft();const strategyA=p.strategies[0].id,well=p.states[0].id,ill=p.states[1].id,death=p.states[2].id;
change('transition',well,ill,'1.2');click('next');
check('Markov row validation stops out-of-range probabilities',()=>{assert.equal(W.getStep(),2);assert.match(d.querySelector('#wizard-errors').textContent,/between 0 and 1/);});
change('transition',well,ill,'p_progress');
for(const s of draft().strategies){select('strategy',s.id);select('from-state',ill);change('transition',ill,recovery.id,'.2');select('from-state',recovery.id);change('transition',recovery.id,death,'.01');}
click('next');assert.equal(W.getStep(),3);change('state',recovery.id,'cost','50');change('state',recovery.id,'utility','.9');click('next');assert.equal(W.getStep(),4);
change('settings','','cycles','5');change('settings','','cycleLength','.5');change('settings','','timing','half');change('settings','','discountCost','3');change('settings','','discountEffect','3');
click('back');
check('Back preserves Markov draft edits and formulas',()=>{assert.equal(W.getStep(),3);assert.equal(control('state',recovery.id,'cost').value,'50');assert.equal(draft().strategies[0].transitions[well][ill],'p_progress');assert.equal(draft().parameters[0].name,markov.parameters[0].name);});
click('next');click('next');assert.equal(W.getStep(),5);click('finish-edit');
check('Markov wizard commits new state, transitions and evaluation settings',()=>{assert(completed);assert.equal(completed.options.run,false);assert.equal(completed.p.states.length,4);assert.equal(completed.p.settings.cycles,5);assert.equal(completed.p.settings.cycleLength,.5);assert.equal(completed.p.settings.discountCost,.03);const r=E.run(completed.p);assert(r.valid,r.errors.join(' '));assert.equal(r.results[0].trace.at(-1).time,2.5);assert.equal(JSON.stringify(markov),original);});

// Preserve advanced data and require explicit outcome conversion.
const treatment=T.get('treatment_tree');W.open({project:treatment});change('settings','','outcome','custom');click('next');click('next');click('next');
const leaf=draft().strategies[0].tree.children[0];const legacy=control('node',leaf.id,'payoffMode');
check('custom outcome conversion does not hide legacy utility mode',()=>{assert.equal(legacy.value,'utility');assert(legacy.selectedOptions[0].disabled);assert([...legacy.options].some(o=>o.value==='direct'&&!o.disabled));assert.match(legacy.closest('label').textContent,/no conversion is assumed/);});
change('node',leaf.id,'payoffMode','direct');change('node',leaf.id,'effect','.7');
check('explicit custom payoff conversion is editable and preserves old utility fields',()=>{const n=draft().strategies[0].tree.children[0];assert.equal(n.payoffMode,'direct');assert.equal(n.effect,'.7');assert.equal(n.utility,'u_success');});
const event=new w.KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true});d.querySelector('.wz-content').dispatchEvent(event);
check('Ctrl+S does not save the wrong committed model or browser page',()=>assert(event.defaultPrevented));
w.confirm=()=>false;click('cancel');
check('cancelling a dirty draft can be declined',()=>assert(W.isOpen()));w.confirm=()=>true;click('cancel');
check('cancel never mutates source model',()=>{assert(!W.isOpen());assert.equal(treatment.settings.outcome,'qalys');assert.equal(treatment.strategies[0].tree.children[0].payoffMode,'utility');});

function unchangedRoundTrip(project){let saved=null;const before=JSON.stringify(project),base=E.run(project);assert(base.valid,base.errors.join(' '));W.open({project,onComplete:p=>{saved=p;}});for(let i=0;i<5;i++){click('next');assert.equal(W.getStep(),i+1,d.querySelector('#wizard-errors')?.textContent);}click('finish-edit');assert(saved);assert.equal(JSON.stringify(saved),before);const after=E.run(saved);assert(after.valid,after.errors.join(' '));base.results.forEach((s,i)=>{equal(after.results[i].cost,s.cost);equal(after.results[i].effect,s.effect);});return saved;}
check('untouched HIV wizard round-trip preserves every formula and input',()=>{const hiv=T.get('hiv_markov');const saved=unchangedRoundTrip(hiv);assert.equal(saved.strategies[1].transitions.A.B,'p_ab * if(cycle <= treatment_cycles, rr, 1)');});
check('tree round-trip preserves nonzero ancestor rewards and distinct payoff times',()=>{const advanced=T.get('treatment_tree');advanced.settings.discountCost=.03;advanced.settings.discountEffect=.02;advanced.strategies.forEach(s=>{s.initialCost='25';s.tree.time='1';s.tree.effect='.1';s.tree.children.forEach(n=>n.time='3');});const saved=unchangedRoundTrip(advanced);assert.equal(saved.strategies[0].tree.cost,'cost_standard');assert.equal(saved.strategies[0].tree.children[0].time,'3');});
check('Markov round-trip preserves event costs, reward overrides and time formulas',()=>{const advanced=T.get('blank_markov');advanced.strategies.forEach(s=>{s.initialCost='50';s.cycleCost='if(t < 3, 100, 50)';s.transitionCosts={ill:{dead:'500 + cycle * 10'}};s.stateCosts={ill:'1200'};s.stateUtilities={ill:'.45'};});const saved=unchangedRoundTrip(advanced);assert.equal(saved.strategies[0].transitionCosts.ill.dead,'500 + cycle * 10');assert.equal(saved.strategies[0].stateUtilities.ill,'.45');});

// User-controlled strings are always data, including node identifiers.
const hostile=T.get('blank_tree');hostile.name='<img src=x onerror="alert(1)">';hostile.strategies[0].tree.children[0].id='odd"id]';hostile.strategies[0].tree.children[0].name='<script>alert(1)</script>';
W.open({project:hostile});click('next');click('next');click('next');
check('wizard escapes labels and handles punctuation in imported node IDs',()=>{assert.equal(d.querySelectorAll('#wizard-root img,#wizard-root script').length,0);assert.match(d.querySelector('#wizard-root').textContent,/<script>alert/);});W.close();
check('all wizard workflows complete without JavaScript errors',()=>assert.deepEqual(errors,[]));
console.log(JSON.stringify({checks,notes:'Pure DOM/event and numerical checks; no rendered browser'},null,2));
dom.window.close();
