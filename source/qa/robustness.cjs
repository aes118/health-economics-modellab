/* Run: node check.cjs path/to/Health_Economics_ModelLab_v0_7.html
   Works offline, using Node's built-in modules only. */
'use strict';
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm'), assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2],'utf8');
const ctx={setTimeout,clearTimeout,TextEncoder,TextDecoder,setImmediate,clearImmediate,Blob,atob,btoa,console};
ctx.window=ctx.self=ctx.globalThis=ctx;
vm.createContext(ctx,{codeGeneration:{strings:false,wasm:false}});
for(const name of ['exceljs.min.js','pptxgen.bundle.js','engine.js','templates.js','exports.js']){
 const marker='<!-- '+name+' -->';assert(html.includes(marker),name);
 const start=html.indexOf('<script>',html.indexOf(marker))+8;const body=html.slice(start,html.indexOf('</script>',start));vm.runInContext(body,ctx,{filename:name});
}
const E=ctx.ModelEngine,T=ctx.ModelTemplates,X=ctx.ModelExports;
const clone=x=>JSON.parse(JSON.stringify(x));
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-8*Math.max(1,Math.abs(b)),a+' vs '+b);
const run=p=>{const r=E.run(p);assert(r.valid,r.errors.join('; '));return r;};
const models=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'modellab-scenarios-'));
function save(name,p){p.name=name;fs.writeFileSync(path.join(models,name+'.json'),JSON.stringify(p,null,2));return p;}
const leaf=(id,prob,cost,effect)=>({id,name:id,type:'terminal',prob,cost,effect,time:0,payoffMode:'direct',children:[]});
const chance=(id,prob,children)=>({id,name:id,type:'chance',prob,cost:0,effect:0,time:0,payoffMode:'direct',children});
function tree(){const p=clone(T.get('blank_tree'));p.parameters=[];p.notes='Synthetic test values for software validation.';p.provenance='Independent validation exercise.';return p;}
async function main(){
 // Expected treatment A: 20+.4*100=60; B: 60+.1*100=70.
 const tx=tree();Object.assign(tx.settings,{outcome:'custom',outcomeLabel:'Treatment response',outcomeUnit:'additional responder'});
 tx.strategies.forEach((s,i)=>{s.initialCost=i?60:20;s.tree=chance('respond',1,[leaf('success',i?.9:.6,0,1),leaf('failure','auto',100,0)]);});
 tx.settings.wtp=40;save('01-treatment',tx);
 let r=run(tx);close(r.results[0].cost,60);close(r.results[1].cost,70);close(r.cea[1].icer,100/3);close(r.cea[1].nmb-r.cea[0].nmb,2);
 assert.equal(r.preferred[0],tx.strategies[1].id);
 tx.settings.wtp=30;assert.equal(run(tx).preferred[0],tx.strategies[0].id);tx.settings.wtp=40;
 console.log('PASS treatment: costs 60 and 70; responder equivalents 0.60 and 0.90; ICER 33.3333; preference reverses at WTP 30 vs 40');
 const d=tree();Object.assign(d.settings,{outcome:'custom',outcomeLabel:'Correctly classified',outcomeUnit:'correct classification',wtp:100});
 Object.assign(d.strategies[0],{name:'Classify all as negative',tree:chance('condition',1,[leaf('miss',.2,0,0),leaf('true-negative','auto',0,1)])});
 Object.assign(d.strategies[1],{name:'Test everyone',initialCost:12,tree:chance('condition',1,[chance('present',.2,[leaf('TP',.9,0,1),leaf('FN','auto',0,0)]),chance('absent','auto',[leaf('FP',.05,0,0),leaf('TN','auto',0,1)])])});save('02-diagnostic',d);
 r=run(d);close(r.results[0].effect,.8);close(r.results[1].effect,.94);close(r.cea[1].icer,12/.14);
 r.results[1].paths.forEach((p,i)=>close(p.probability,[.18,.02,.04,.76][i]));console.log('PASS diagnostic: 940 vs 800 correct per 1000, 85.7143 USD per extra correct classification');
 const m=clone(T.get('blank_markov_single'));m.parameters=[];m.states=m.states.filter(s=>s.id!=='ill');
 Object.assign(m.settings,{cycles:120,cycleLength:1/12,discountCost:.05,discountEffect:.03,timing:'half'});
 Object.assign(m.states[0],{cost:1200,utility:.8});Object.assign(m.strategies[0],{initialCost:75,cycleCost:120,transitions:{well:{well:'auto',dead:.02},dead:{well:0,dead:1}},transitionCosts:{well:{dead:50}}});
 save('03-monthly-cohort',m);
 function checkCohort(p,death,n,timing){
   const ans=run(p).results[0];let cost=75,effect=0;const dt=p.settings.cycleLength;
   for(let k=1;k<=n;k++){const begin=(1-death)**(k-1),end=(1-death)**k,weight=timing==='start'?begin:timing==='end'?end:(begin+end)/2;
    cost+=(1320*weight*dt+50*begin*death)/(1.05**(k*dt));effect+=.8*weight*dt/(1.03**(k*dt));close(ans.trace[k].states.well,end);close(ans.trace[k].states.dead,1-end);
   }close(ans.cost,cost);close(ans.effect,effect);return [cost,effect,ans.trace.at(-1).states.well];
 }
 console.log('PASS monthly cohort (cost, QALY, 10-year survival):',checkCohort(m,.02,120,'half'));
 let count=0;for(const death of [0,.0001,.02,.5,1])for(const timing of ['start','end','half'])for(const n of [1,12,120,2000]){
  const p=clone(m);p.settings.cycles=n;p.settings.timing=timing;p.strategies[0].transitions.well.dead=death;checkCohort(p,death,n,timing);count++;
 }console.log('PASS '+count+' cohort combinations; each boundary compared to geometric survival');
 const h=clone(T.get('blank_hybrid'));h.parameters=[];Object.assign(h.settings,{discountCost:.05,discountEffect:.03});
 h.strategies.forEach((s,i)=>{s.initialCost=10;const b=s.tree;b.markovModel=clone(m);Object.assign(b,{prob:i?0:.25,cost:40,effect:0,time:2});s.tree=chance('entry',1,[b,leaf('no-entry','auto',4,0)]);});save('04-delayed-entry',h);
 const [c,q]=checkCohort(m,.02,120,'half');r=run(h);close(r.results[0].cost,10+3+.25*(40+c)/1.05**2);close(r.results[0].effect,.25*q/1.03**2);close(r.results[1].cost,14);close(r.results[1].effect,0);console.log('PASS hybrid: 25% enter after two years vs zero entrants:',r.results.map(x=>[x.cost,x.effect]));
 const frontier=tree();const arms=[['A',0,0],['B',90,1],['C',100,2],['D',110,1],['E',100,2]];
 frontier.strategies=arms.map(([id,c,e])=>({...clone(frontier.strategies[0]),name:id,id,tree:leaf('end',1,c,e)}));frontier.settings.wtp=50;save('05-frontier',frontier);r=run(frontier);
 assert.deepEqual(Array.from(r.frontier.extendedDominated),['B']);assert(r.cea.find(s=>s.id==='D').dominatedBy.includes('C'));assert.deepEqual(Array.from(r.preferred).sort(),['A','C','E']);close(r.frontier.points.at(-1).incrementalICER,50);console.log('PASS frontier: strict and extended dominance, duplicate options and 3-way tie at WTP 50');
 const sensitivity=tree();sensitivity.parameters=[{name:'p',value:0,low:0,high:1,distribution:'uniform',sd:0}];sensitivity.strategies[0].tree=leaf('current',1,0,0);sensitivity.strategies[1].tree=leaf('alternative',1,'400*p*(1-p)',0);save('06-nonlinear-sensitivity',sensitivity);
 const ow=E.oneway(sensitivity,{points:21});assert(ow.valid);close(ow.baseINMB,0);close(ow.rows[0].span,100);close(ow.rows[0].lowINMB,0);close(ow.rows[0].highINMB,0);close(Math.min(...ow.curves.map(x=>x.inmb)),-100);console.log('PASS nonlinear tornado captures midpoint loss of 100 with identical endpoints');
 const broken=clone(m);broken.strategies[0].transitions.well={well:.8,dead:.4};assert(!E.run(broken).valid);broken.strategies[0].transitions.well={well:'auto',dead:'if(cycle==7,1.1,0.02)'};let errors=E.run(broken);assert(!errors.valid);assert.match(errors.errors.join(' '),/cycle 7/);
 const missing=clone(m);delete missing.strategies[0].transitions.well;assert.match(E.run(missing).errors.join(' '),/missing transition row for Well/);
 const badHybrid=clone(h);delete badHybrid.strategies[0].tree.children[0].markovModel.strategies[0].transitions.well;assert(!E.run(badHybrid).valid);
 const sparse=clone(m);delete sparse.strategies[0].transitions.well.well;const compatible=run(sparse);close(compatible.results[0].trace.at(-1).states.well,.98**120);assert(compatible.warnings.some(w=>w.includes('omitted cells')));
 console.log('PASS missing living rows rejected in standalone and hybrid cohorts; legacy sparse row uses complement and warns.');
 console.log('PASS explicit invalid row rejected, delayed invalid row identified at cycle 7');
 const opts={seed:711,iterations:100,wtpMax:100};const a=await E.psa(sensitivity,opts),b=await E.psa(sensitivity,opts);assert(a.valid&&b.valid);assert.equal(JSON.stringify(a.draws),JSON.stringify(b.draws));console.log('PASS seeded PSA repeatability: 100 identical draws');
 for(const name of fs.readdirSync(models)){const p=JSON.parse(fs.readFileSync(path.join(models,name)));const original=run(p);const parsed=await X.importParametersWorkbook(await X.parametersWorkbook(p));assert.equal(parsed.changes.length,0);assert.equal(JSON.stringify(parsed.project),JSON.stringify(p));assert.equal(JSON.stringify(run(parsed.project).cea),JSON.stringify(original.cea));}
 console.log('PASS all six custom JSON fixtures and exact Excel input round trips, including economics on rerun');
}
main().finally(()=>fs.rmSync(models,{recursive:true,force:true})).catch(e=>{console.error(e);process.exitCode=1;});
