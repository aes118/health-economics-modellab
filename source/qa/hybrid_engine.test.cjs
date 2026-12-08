'use strict';
const assert = require('node:assert/strict');
require('../src/engine.js');
require('../src/templates.js');
const E = global.ModelEngine, T = global.ModelTemplates;
let passed = 0;
const clone = value => JSON.parse(JSON.stringify(value));
const equal = (a,b,tol=1e-10) => assert(Math.abs(a-b)<=tol,`${a} != ${b}`);
const valid = result => { assert.equal(result.valid,true,result.errors?.join('; ')); return result; };
const invalid = (project,pattern) => {const r=E.run(project);assert.equal(r.valid,false);assert.match(r.errors.join(' '),pattern);};
function test(name,fn){fn();passed++;console.log('PASS '+name);}
async function asyncTest(name,fn){await fn();passed++;console.log('PASS '+name);}
function simpleMarkov(){return {
  schemaVersion:1,id:'hand',name:'Hand-calculated cohort',type:'markov',parameters:[],
  settings:{cycles:2,cycleLength:1,cohort:1000,currency:'GBP',discountCost:.1,discountEffect:.05,timing:'end',outcome:'qalys',wtp:1000},
  states:[{id:'A',name:'Alive',initial:'1',cost:'100',utility:'.8',death:false},{id:'D',name:'Death',initial:'0',cost:'0',utility:'0',death:true}],
  strategies:[{id:'cohort',name:'Cohort',initialCost:'10',cycleCost:'20',transitions:{A:{A:'auto',D:'.2'},D:{A:'0',D:'1'}},transitionCosts:{A:{D:'500'}},stateCosts:{},stateUtilities:{}}]
};}
function terminal(id,prob='1',cost='0',effect='0'){return {id,name:id,type:'terminal',prob,cost,effect,time:'0',payoffMode:'direct',children:[]};}
function markovNode(id,model){return Object.assign(terminal(id),{type:'markov',markovModel:clone(model)});}
function handTree(){
  const p=T.asDecisionMarkov(simpleMarkov());p.settings.cycles=1;
  const m=p.strategies[0].tree;m.prob='.3';m.cost='11';m.effect='.1';m.time='2';
  p.strategies[0].initialCost='13';
  p.strategies[0].tree=Object.assign(terminal('initial'),{type:'chance',cost:'7',effect:'.05',children:[m,terminal('no_cohort','auto','30','.3')]});
  return p;
}

test('all twelve templates validate, including standalone and hybrid starters',()=>{
  assert.equal(T.all().length,12);
  T.all().forEach(p=>valid(E.run(p)));
  const single=T.get('blank_markov_single');assert.equal(single.type,'markov');assert.equal(single.strategies.length,1);
  assert(!E.run(single).warnings.some(s=>/Only one strategy/.test(s)));
  assert.equal(T.get('blank_hybrid').strategies.length,2);
});

test('HIV decision branches reproduce every standalone outcome, trace and reward',()=>{
  const source=T.get('hiv_markov'),snapshot=JSON.stringify(source),converted=T.asDecisionMarkov(source);
  assert.equal(JSON.stringify(source),snapshot);
  const a=valid(E.run(source)),b=valid(E.run(converted));
  b.results.forEach((s,i)=>{
    equal(s.cost,a.results[i].cost,0);equal(s.effect,a.results[i].effect,0);
    assert.equal(s.embeddedMarkov.length,1);const entry=s.embeddedMarkov[0];
    assert.equal(entry.probability,1);assert.equal(entry.startTime,0);
    assert.deepEqual(entry.result.trace,a.results[i].trace);
    assert.deepEqual(entry.result.rewards,a.results[i].rewards);
    assert.deepEqual(entry.result.stateDetails,a.results[i].stateDetails);
    assert.equal(entry.weightedCost,a.results[i].cost);assert.equal(entry.weightedEffect,a.results[i].effect);
    assert.deepEqual(converted.strategies[i].tree.markovModel.parameters,[]);
  });
  equal(b.cea[1].icer,a.cea[1].icer,0);
  equal(valid(E.run(T.get('hiv_decision_markov'))).cea[1].icer,6276.818521424711,1e-7);
});

test('chance weighting, delayed entry and initial/ancestor rewards match hand arithmetic',()=>{
  const p=handTree(),s=valid(E.run(p)).results[0],entry=s.embeddedMarkov[0];
  const conditionalCost=10+196/1.1+156.8/(1.1**2);
  const conditionalEffect=.64/1.05+.512/(1.05**2);
  equal(entry.result.cost,conditionalCost);equal(entry.result.effect,conditionalEffect);
  equal(s.cost,13+7+.3*(11+conditionalCost)/(1.1**2)+.7*30);
  equal(s.effect,.05+.3*(.1+conditionalEffect)/(1.05**2)+.7*.3);
  equal(entry.weightedCost,.3*conditionalCost/(1.1**2));
  equal(entry.weightedEffect,.3*conditionalEffect/(1.05**2));
  equal(entry.probability,.3);equal(entry.startTime,2);
  equal(s.paths.reduce((n,x)=>n+x.expectedCost,0),s.cost);
  equal(s.paths.reduce((n,x)=>n+x.expectedEffect,0),s.effect);
  equal(s.paths.reduce((n,x)=>n+x.probability,0),1);
  assert.match(entry.path,/initial/);
});

test('multiple Markov leaves retain independent traces and conditional entry probabilities',()=>{
  const p=handTree(),root=p.strategies[0].tree;
  const second=markovNode('another_cohort',simpleMarkov());second.prob='auto';second.markovModel.settings.cycles=1;
  root.children[1]=second;
  const s=valid(E.run(p)).results[0];assert.equal(s.embeddedMarkov.length,2);
  assert.equal(s.embeddedMarkov[0].result.trace.length,3);assert.equal(s.embeddedMarkov[1].result.trace.length,2);
  equal(s.embeddedMarkov[1].probability,.7);
  equal(s.paths.reduce((n,x)=>n+x.expectedCost,0),s.cost);
  equal(s.paths.reduce((n,x)=>n+x.expectedEffect,0),s.effect);
});

test('containing outcome, currency, discount and WTP govern branch; local duration remains',()=>{
  const p=handTree(),n=p.strategies[0].tree.children[0];
  n.markovModel.settings.discountCost=.99;n.markovModel.settings.discountEffect=.88;
  n.markovModel.settings.currency='XXX';n.markovModel.settings.cohort=5;n.markovModel.settings.outcome='lifeYears';n.markovModel.settings.wtp=5;
  const source=JSON.stringify(p),model=E.effectiveMarkovProject(p,n);
  for(const k of ['discountCost','discountEffect','currency','cohort','outcome','wtp'])assert.equal(model.settings[k],p.settings[k]);
  assert.equal(model.settings.cycles,2);assert.equal(p.settings.cycles,1);
  model.states[0].cost='999';assert.equal(JSON.stringify(p),source);
  const entry=valid(E.run(p,{wtp:4321})).results[0].embeddedMarkov[0];assert.equal(entry.model.settings.wtp,4321);
  equal(entry.result.cost,10+196/1.1+156.8/(1.1**2));
});

test('time-dependent Markov formulas restart at branch entry',()=>{
  const p=T.asDecisionMarkov(simpleMarkov()),n=p.strategies[0].tree;
  n.time='6';n.markovModel.settings.cycles=3;n.markovModel.settings.cycleLength=.5;
  n.markovModel.strategies[0].transitions.A.D='if(t < .5, .1, .2)';
  const entry=valid(E.run(p)).results[0].embeddedMarkov[0];
  equal(entry.result.trace[1].states.A,.9);equal(entry.result.trace[3].states.A,.9*.8*.8);
  equal(entry.result.trace[3].time,1.5);equal(entry.startTime,6);
  equal(entry.discountedCost,entry.result.cost/(1.1**6));
});

test('decision rollback leaves unchosen embedded processes at zero reach probability',()=>{
  const p=T.asDecisionMarkov(simpleMarkov()),n=p.strategies[0].tree;
  p.strategies[0].tree=Object.assign(terminal('decision'),{type:'decision',children:[n,terminal('alternative','1','-100','10')]});
  const s=valid(E.run(p)).results[0];equal(s.cost,-100);equal(s.effect,10);
  assert.equal(s.embeddedMarkov[0].probability,0);assert.equal(s.embeddedMarkov[0].weightedCost,0);
  assert.equal(s.paths.length,1);assert.equal(s.paths[0].nodeId,'alternative');
  p.strategies[0].tree.children[0].markovModel.strategies[0].transitions.A.D='1.2';invalid(p,/outside/);
});

test('shared parameter overrides propagate into Markov calculations and effective model',()=>{
  const p=T.get('hiv_decision_markov'),reference=T.get('hiv_markov');
  const a=valid(E.run(reference,{parameters:{rr:.6}})),b=valid(E.run(p,{parameters:{rr:.6}}));
  b.results.forEach((s,i)=>{equal(s.cost,a.results[i].cost);equal(s.effect,a.results[i].effect);
    const entry=s.embeddedMarkov[0];assert.equal(entry.model.parameters.find(x=>x.name==='rr').value,.6);
    const again=valid(E.run(entry.model)).results[0];equal(again.cost,entry.result.cost);equal(again.effect,entry.result.effect);
  });
});

test('shared one-way sensitivity has identical endpoints and curves to standalone HIV',()=>{
  const a=valid(E.oneway(T.get('hiv_markov'),{parameterNames:['rr'],points:5}));
  const b=valid(E.oneway(T.get('hiv_decision_markov'),{parameterNames:['rr'],points:5}));
  assert.deepEqual(a.rows,b.rows);assert.deepEqual(a.curves,b.curves);
});

test('unknown or conflicting branch parameters fail instead of disappearing from PSA',()=>{
  const p=T.get('hiv_decision_markov'),n=p.strategies[0].tree;
  n.markovModel.parameters=[clone(p.parameters[0])];valid(E.run(p));
  n.markovModel.parameters[0].value=.3;invalid(p,/conflicts with its shared definition/);
  n.markovModel.parameters=[{name:'hidden_input',value:4,distribution:'gamma',sd:1}];invalid(p,/containing decision tree/);
  n.markovModel.parameters=[clone(p.parameters[0]),clone(p.parameters[0])];invalid(p,/duplicate branch parameter/);
});

test('invalid embedded structures and custom-outcome mixtures fail clearly',()=>{
  let p=T.get('blank_hybrid');delete p.strategies[0].tree.markovModel;invalid(p,/add a Markov submodel/);
  p=T.get('blank_hybrid');p.strategies[0].tree.markovModel.type='tree';invalid(p,/must be a Markov model/);
  p=T.get('blank_hybrid');p.strategies[0].tree.markovModel.strategies=[];invalid(p,/exactly one strategy/);
  p=T.get('blank_hybrid');p.strategies[0].tree.markovModel.strategies.push(clone(p.strategies[0].tree.markovModel.strategies[0]));invalid(p,/exactly one strategy/);
  p=T.get('blank_hybrid');p.strategies[0].tree.children=[terminal('unexpected')];invalid(p,/cannot have tree children/);
  p=T.get('blank_hybrid');p.settings.outcome='custom';invalid(p,/QALYs or life-years/);
  p=T.get('blank_hybrid');p.strategies[0].tree.payoffMode='utility';invalid(p,/direct additional entry rewards/);
  p=T.get('blank_hybrid');p.strategies[0].tree.time='-1';invalid(p,/cannot be negative/);
  p=T.get('blank_hybrid');p.strategies[0].tree.markovModel.states[0].initial='.5';invalid(p,/sum to 1/);
});

test('conversion keeps initial costs, overrides, event costs and JSON round-trip intact',()=>{
  const p=simpleMarkov();p.strategies[0].stateCosts.A='123';p.strategies[0].stateUtilities.A='.7';
  p.settings.timing='half';p.settings.cycleLength=.25;p.settings.cycles=8;
  const tree=T.asDecisionMarkov(p),roundtrip=JSON.parse(JSON.stringify(tree));
  const a=valid(E.run(p)).results[0],b=valid(E.run(roundtrip)).results[0];
  equal(a.cost,b.cost,0);equal(a.effect,b.effect,0);assert.deepEqual(a.rewards,b.embeddedMarkov[0].result.rewards);
  assert.deepEqual(a.stateDetails,b.embeddedMarkov[0].result.stateDetails);
  assert.throws(()=>T.asDecisionMarkov(T.get('blank_tree')),/Choose a Markov/);
});

(async()=>{
  await asyncTest('paired seeded PSA matches standalone HIV draw-for-draw and CEAC',async()=>{
    const options={iterations:25,seed:501,wtpMax:20000};
    const a=valid(await E.psa(T.get('hiv_markov'),options));
    const b=valid(await E.psa(T.get('hiv_decision_markov'),options));
    assert.deepEqual(a.draws,b.draws);assert.deepEqual(a.ceac,b.ceac);
  });
  console.log(`\n${passed} hybrid engine test groups passed.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
