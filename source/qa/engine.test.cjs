'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
require('../src/engine.js');
require('../src/templates.js');
const E = global.ModelEngine;
let passed = 0;
function equal(actual, expected, tolerance=1e-9) { assert.ok(Math.abs(actual-expected) <= tolerance, `${actual} != ${expected} (tolerance ${tolerance})`); }
function valid(result) { assert.equal(result.valid,true,result.errors?.join('; ')); return result; }
function invalid(result, pattern) { assert.equal(result.valid,false); if(pattern) assert.match(result.errors.join(' '),pattern); }
function template(id) { return E.templates().find(p=>p.id===id); }
function test(name,fn) { fn(); passed++; console.log('PASS '+name); }
async function asyncTest(name,fn) { await fn(); passed++; console.log('PASS '+name); }
function terminal(id,cost=0,effect=0,prob='1') { return {id,name:id,type:'terminal',cost:String(cost),effect:String(effect),prob,time:'0',payoffMode:'direct',children:[]}; }
function tree(strategies) { const p=template('blank_tree'); p.parameters=[]; p.strategies=strategies; return p; }
function strategy(id,root,initialCost='0') { return {id,name:id,initialCost,tree:root}; }
function simpleMarkov() { return {schemaVersion:1,name:'Hand calculation',type:'markov',parameters:[],settings:{cycles:1,cycleLength:1,cohort:1000,currency:'GBP',discountCost:0,discountEffect:0,timing:'end',outcome:'qalys',wtp:20000},states:[{id:'alive',name:'Alive',initial:'1',cost:'100',utility:'.8',death:false},{id:'dead',name:'Dead',initial:'0',cost:'0',utility:'0',death:true}],strategies:[{id:'base',name:'Base',initialCost:'10',cycleCost:'20',transitions:{alive:{alive:'auto',dead:'.2'},dead:{alive:'0',dead:'1'}},transitionCosts:{alive:{dead:'500'}},stateCosts:{},stateUtilities:{}}]}; }

test('all twelve templates validate and each call returns independent objects',()=>{
  const a=E.templates(),b=E.templates(); assert.equal(a.length,12); for(const p of a) valid(E.run(p));
  a[0].settings.cycles=1; assert.equal(b[0].settings.cycles,20);
});
test('HIV outcomes and full trace agree with independent Python implementation',()=>{
  const reference=JSON.parse(execFileSync(process.env.PYTHON || 'python3',[path.join(__dirname,'hiv_reference.py')],{encoding:'utf8'}));
  const r=valid(E.run(template('hiv_markov')));
  for(const s of r.results){equal(s.cost,reference[s.id].cost,1e-7); equal(s.lifeYears,reference[s.id].lifeYears,1e-12);
    for(let c=0;c<=20;c++) ['A','B','C','D'].forEach((id,i)=>equal(s.trace[c].states[id],reference[s.id].trace[c][i],1e-13));
    equal(s.trace[0].states.A,1);equal(s.trace[0].states.D,0);
    s.trace.forEach((t,i)=>{equal(Object.values(t.states).reduce((x,y)=>x+y,0),1,1e-12);if(i)assert.ok(t.states.D>=s.trace[i-1].states.D);});
  }
  equal(r.cea[1].icer,6276.818521424711,1e-7);
});
test('treatment, diagnostic and static vaccine templates match hand calculations',()=>{
  const expected={treatment_tree:[[2100,.74],[2300,.82]],diagnostic_tree:[[1000,.9],[510,.961]],vaccine_tree:[[100,.98],[84.8,.991184]]};
  for(const [id,pairs] of Object.entries(expected)){const r=valid(E.run(template(id)));r.results.forEach((s,i)=>{equal(s.cost,pairs[i][0]);equal(s.effect,pairs[i][1]);});}
  const diagnostic=E.run(template('diagnostic_tree'));assert.equal(diagnostic.cea[1].status,'Dominates comparator');assert.equal(diagnostic.cea[1].icer,null);
});
test('Markov end/start/half rewards, one-off initial and event costs, annual rate units',()=>{
  const p=simpleMarkov();
  let s=valid(E.run(p)).results[0];equal(s.cost,10+.8*120+.2*500);equal(s.effect,.8*.8);equal(s.lifeYears,.8);
  p.settings.timing='start';s=valid(E.run(p)).results[0];equal(s.cost,10+120+100);equal(s.effect,.8);
  p.settings.timing='half';s=valid(E.run(p)).results[0];equal(s.cost,10+.9*120+100);equal(s.effect,.9*.8);
  p.settings.cycleLength=.5;p.settings.discountCost=.1;p.settings.discountEffect=.03;
  const r=valid(E.run(p));s=r.results[0];equal(s.cost,10+(54+100)/Math.sqrt(1.1));equal(s.effect,.36/Math.sqrt(1.03));
  equal(s.trace[1].states.alive,.8);assert.ok(r.warnings.some(x=>x.includes('per chosen cycle')));
});
test('state costs and utilities can vary by strategy; cohort only scales reporting',()=>{
  const p=simpleMarkov();p.strategies[0].stateCosts.alive='200';p.strategies[0].stateUtilities.alive='-.1';
  const a=valid(E.run(p)).results[0];equal(a.cost,10+.8*220+100);equal(a.effect,-.08);
  p.settings.cohort=99999;const b=valid(E.run(p)).results[0];equal(a.cost,b.cost);equal(a.effect,b.effect);
});
test('cycle and elapsed-time expressions are evaluated and validated every cycle',()=>{
  const p=simpleMarkov();p.settings.cycles=3;p.strategies[0].transitions.alive.dead='if(cycle <= 2, .1, .2)';
  let r=valid(E.run(p));equal(r.results[0].trace[3].states.alive,.9*.9*.8);
  p.strategies[0].transitions.alive.dead='if(t < 2, .1, 1.1)';invalid(E.run(p),/cycle 3/);
});
test('tree ancestors are paid once on each path and rollback equals path expectation',()=>{
  const root={id:'r',name:'Root',type:'chance',prob:'1',cost:'100',effect:'.1',time:'0',children:[terminal('a',1000,.5,'.25'),terminal('b',200,.3,'auto')]};
  const r=valid(E.run(tree([strategy('one',root,'50')]))).results[0];
  equal(r.cost,100+50+.25*1000+.75*200);equal(r.effect,.1+.25*.5+.75*.3);
  equal(r.paths.reduce((x,y)=>x+y.probability,0),1);equal(r.paths.reduce((x,y)=>x+y.probability*y.cost,0),r.cost);equal(r.paths.reduce((x,y)=>x+y.probability*y.effect,0),r.effect);
});
test('tree node payoffs discount at their own years; terminal utility mode',()=>{
  const root=terminal('leaf',110,0);root.time='1';root.payoffMode='utility';root.utility='.75';root.years='2';
  const p=tree([strategy('one',root,'50')]);p.settings.discountCost=.1;p.settings.discountEffect=.05;
  let r=valid(E.run(p)).results[0];equal(r.cost,150);equal(r.effect,1.5/1.05);assert.equal(r.lifeYears,null);
  p.settings.outcome='lifeYears';r=valid(E.run(p)).results[0];equal(r.effect,2/1.05);assert.equal(r.qalys,null);
});
test('safe expression grammar, precedence, lazy branches and mathematical functions',()=>{
  const ev=E.evaluateExpression;equal(ev('-2^2'),-4);equal(ev('2^-2'),.25);equal(ev('2^3^2'),512);
  equal(ev('if(cycle <= 2, rr, 1)',{cycle:2,rr:.509}),.509);equal(ev('if(1,2,1/0)'),2);equal(ev('0 ? 1/0 : 3'),3);
  equal(ev('0 && 1/0'),0);equal(ev('1 || 1/0'),1);equal(ev('max(2,3)+min(4,5)+sqrt(9)+abs(-2)+pow(2,3)'),20);
  for(const text of ['window.alert(1)','new Function(1)','constructor(1)','__proto__(1)','x=1','unknown','1/0','sqrt(-1)','2;3','Math.max(1,2)']) assert.throws(()=>ev(text,{}),text);
  assert.throws(()=>ev('secret',Object.create({secret:42})),/Unknown parameter/);
});
test('invalid model probabilities, death rewards, unknown parameters and IDs fail clearly',()=>{
  let p=simpleMarkov();p.strategies[0].transitions.alive.alive='.9';invalid(E.run(p),/sum/);
  p=simpleMarkov();p.strategies[0].transitions.alive.dead='auto';invalid(E.run(p),/only one/);
  p=simpleMarkov();p.states[0].initial='.8';invalid(E.run(p),/sum to 1/);
  p=simpleMarkov();p.states[1].utility='.5';invalid(E.run(p),/death state/);
  p=simpleMarkov();p.strategies[0].transitions.dead={alive:'.1',dead:'.9'};invalid(E.run(p),/absorbing/);
  p=simpleMarkov();p.states[0].cost='missing_cost';invalid(E.run(p),/Unknown parameter/);
  p=simpleMarkov();p.parameters=[{name:'__proto__',value:1}];invalid(E.run(p),/reserved/);
  p=simpleMarkov();p.states[1].id='alive';invalid(E.run(p),/unique/);
  p=simpleMarkov();p.schemaVersion=99;invalid(E.run(p),/version/);
  p=simpleMarkov();p.strategies[0].transitions.alive.misspelled='.1';invalid(E.run(p),/unknown destination/);
  p=simpleMarkov();p.strategies[0].stateCosts.misspelled='100';invalid(E.run(p),/unknown state/);
  p=simpleMarkov();p.states[1].death='false';invalid(E.run(p),/true or false/);
  invalid(E.run(null),/object/);
});
test('invalid trees, repeated nodes and cycles fail clearly',()=>{
  let root={id:'r',type:'chance',prob:'1',children:[terminal('a',0,0,'.2'),terminal('b',0,0,'.2')]};
  invalid(E.run(tree([strategy('x',root)])),/sum/);
  root.children[1].prob='auto';root.prob='.5';invalid(E.run(tree([strategy('x',root)])),/root/);
  root.prob='1';root.children[1].id='a';invalid(E.run(tree([strategy('x',root)])),/unique/);
  root={id:'r',type:'chance',prob:'1',children:[]};root.children.push(root);invalid(E.run(tree([strategy('x',root)])),/cycles|shared/);
});
test('decision rollback and NMB curves re-optimize at each willingness to pay',()=>{
  const root={id:'choose',name:'Choose treatment',type:'decision',prob:'1',cost:'20',children:[terminal('cheap',0,.5),terminal('effective',100,1)]};
  const p=tree([strategy('adaptive',root),strategy('fixed',terminal('fixedleaf',50,.6))]);
  let r=valid(E.run(p,{wtp:0}));equal(r.results[0].cost,20);equal(r.results[0].effect,.5);assert.equal(r.results[0].policy[0].selectedChildId,'cheap');
  r=valid(E.run(p,{wtp:1000}));equal(r.results[0].cost,120);equal(r.results[0].effect,1);assert.equal(r.results[0].policy[0].selectedChildId,'effective');
  const curve=valid(E.nmbCurve(p,{wtpMax:1000,points:3}));equal(curve.rows[0].values.adaptive,-20);equal(curve.rows[2].values.adaptive,880);
});
test('CEA comparator dominance, extended dominance and efficient frontier',()=>{
  const p=tree([strategy('a',terminal('ta',0,0)),strategy('b',terminal('tb',150,1)),strategy('c',terminal('tc',200,2)),strategy('d',terminal('td',250,1.5))]);
  const r=valid(E.run(p,{comparatorId:'a',wtp:100}));assert.equal(r.cea[0].deltaCost,null);equal(r.cea[1].icer,150);
  assert.deepEqual(r.frontier.extendedDominated,['b']);assert.deepEqual(r.frontier.points.map(x=>x.id),['a','c']);equal(r.frontier.points[1].incrementalICER,100);
  assert.ok(r.cea[3].dominatedBy.includes('c'));assert.deepEqual(r.preferred,['a','c']);
});
test('one-way endpoints match independent run and base INMB',()=>{
  const p=template('hiv_markov'),r=valid(E.oneway(p,{parameterNames:['rr'],points:5,targetId:'combo',comparatorId:'mono'}));
  assert.equal(r.curves.length,5);equal(r.baseINMB,12986.6912674342,1e-7);
  for(const point of r.curves){const x=valid(E.run(p,{parameters:{rr:point.value}}));equal(point.cost,x.cea[1].deltaCost);equal(point.effect,x.cea[1].deltaEffect);}
});

(async()=>{
  await asyncTest('PSA seeded paired draws are reproducible and CEAC probabilities sum to one',async()=>{
    const p=template('hiv_markov');const a=valid(await E.psa(p,{iterations:60,seed:100})),b=valid(await E.psa(p,{iterations:60,seed:100}));
    assert.deepEqual(a.draws,b.draws);assert.deepEqual(a.ceac,b.ceac);assert.equal(a.draws.length,60);
    for(const row of a.ceac)equal(Object.values(row.probabilities).reduce((x,y)=>x+y,0),1,1e-12);
    const c=valid(await E.psa(p,{iterations:60,seed:101}));assert.notDeepEqual(a.draws,c.draws);
  });
  await asyncTest('PSA common parameter draws preserve identical strategy outcomes and split ties',async()=>{
    const p=tree([strategy('a',terminal('ta','x','x')),strategy('b',terminal('tb','x','x'))]);p.parameters=[{name:'x',value:1,distribution:'uniform',low:.5,high:1.5}];
    const r=valid(await E.psa(p,{iterations:50,seed:42}));for(const d of r.draws){equal(d.cost,0);equal(d.effect,0);equal(d.byStrategy.a.cost,d.byStrategy.b.cost);}for(const row of r.ceac){equal(row.probabilities.a,.5);equal(row.probabilities.b,.5);}
  });
  await asyncTest('beta, gamma and lognormal use supported mean/SD inputs',async()=>{
    for(const [distribution,value,sd] of [['beta',.5,.1],['gamma',10,2],['lognormal',10,2]]){
      const p=tree([strategy('a',terminal('ta',0,0)),strategy('b',terminal('tb','x',1))]);p.parameters=[{name:'x',value,sd,distribution}];
      const r=valid(await E.psa(p,{iterations:50,seed:11}));assert.ok(r.draws.every(d=>d.byStrategy.b.cost>0));if(distribution==='beta')assert.ok(r.draws.every(d=>d.byStrategy.b.cost<1));
    }
  });
  await asyncTest('PSA invalid probability draws fail without silent rejection or partial output',async()=>{
    const p=template('blank_tree');p.parameters[0].distribution='uniform';p.parameters[0].low=1.1;p.parameters[0].high=1.2;
    const r=await E.psa(p,{iterations:10});invalid(r,/draw 1.*outside 0–1/);assert.equal(r.draws.length,0);
    p.parameters[0].distribution='beta';p.parameters[0].sd=1;invalid(await E.psa(p,{iterations:10}),/beta requires/);
    p.parameters.forEach(x=>x.distribution='fixed');invalid(await E.psa(p,{iterations:10}),/at least one/);
  });
  await asyncTest('PSA decision policies re-optimize along CEAC and cancellation is explicit',async()=>{
    const root={id:'choose',type:'decision',prob:'1',children:[terminal('cheap',0,0),terminal('effective',100,1)]};
    const p=tree([strategy('adaptive',root),strategy('fixed',terminal('fixedleaf',25,.5))]);p.parameters=[{name:'dummy',value:1,low:.9,high:1.1,distribution:'uniform'}];
    const r=valid(await E.psa(p,{iterations:10,wtpMax:1000}));equal(r.ceac[0].probabilities.adaptive,1);equal(r.ceac[50].probabilities.adaptive,1);
    const c=await E.psa(p,{iterations:10,shouldCancel:()=>true});invalid(c,/cancelled/);assert.equal(c.cancelled,true);
  });
  console.log(`\n${passed} engine tests passed.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
