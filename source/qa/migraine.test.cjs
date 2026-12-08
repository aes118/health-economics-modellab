'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
require('../src/engine.js');
require('../src/templates.js');
const E = global.ModelEngine, T = global.ModelTemplates;
const reference = JSON.parse(execFileSync(process.env.PYTHON || 'python3', [path.join(__dirname, 'migraine_reference.py')], {encoding:'utf8'}));
let passed = 0;
const same = (actual, expected, tolerance=1e-11) => assert.ok(Math.abs(actual-Number(expected)) <= tolerance, `${actual} != ${expected}`);
const valid = result => {assert.equal(result.valid, true, result.errors?.join('; ')); return result;};
const invalid = (result, pattern) => {assert.equal(result.valid,false);assert.match(result.errors.join(' '),pattern);};
function test(name,fn){fn();passed++;console.log('PASS '+name);}

test('all twelve independent templates validate',()=>{
  const first=T.all(),second=T.all();assert.equal(first.length,12);
  first.forEach(p=>valid(E.run(p)));first[1].settings.wtp=999;assert.equal(second[1].settings.wtp,0);
});

test('migraine path probabilities and weighted costs/utilities match independent Decimal arithmetic',()=>{
  const p=T.get('migraine_tree'),r=valid(E.run(p));
  for(const strategy of r.results){
    const expected=reference[strategy.id];same(strategy.cost,expected.cost);same(strategy.effect,expected.effect);
    assert.equal(strategy.paths.length,5);same(strategy.paths.reduce((sum,x)=>sum+x.probability,0),1);
    strategy.paths.forEach((row,i)=>{
      assert.equal(row.pathway,expected.paths[i].pathway);assert.equal(typeof row.nodeId,'string');
      for(const field of ['probability','cost','effect','expectedCost','expectedEffect'])same(row[field],expected.paths[i][field]);
    });
    same(strategy.paths.reduce((sum,x)=>sum+x.expectedCost,0),strategy.cost);
    same(strategy.paths.reduce((sum,x)=>sum+x.expectedEffect,0),strategy.effect);
  }
});

test('migraine preserves the nested recurrence/emergency/hospital topology and complete terminal costs',()=>{
  const p=T.get('migraine_tree');
  for(const s of p.strategies){
    assert.equal(s.initialCost,'0');assert.equal(s.tree.type,'chance');assert.equal(s.tree.children.length,2);
    const [relief,noRelief]=s.tree.children;assert.equal(relief.children.length,2);assert.equal(noRelief.children.length,2);
    assert.equal(noRelief.children[1].type,'chance');assert.equal(noRelief.children[1].children.length,2);
    const inspect=n=>{if(n.type!=='terminal'){assert.equal(n.cost,'0');assert.equal(n.effect,'0');n.children.forEach(inspect);}else assert.equal(n.payoffMode,'direct');};
    inspect(s.tree);
  }
});

test('custom utility scores are labelled explicitly and not inferred as QALYs or life-years',()=>{
  const p=T.get('migraine_tree'),r=valid(E.run(p));
  assert.equal(E.outcomeLabel(p),'Expected utility');assert.equal(E.outcomeUnit(p),'utility unit');
  assert.equal(p.settings.currency,'Cost units');assert.equal(p.settings.wtp,0);
  r.results.forEach(s=>{assert.equal(s.qalys,null);assert.equal(s.lifeYears,null);assert.ok(s.paths.some(x=>x.effect<0));});
  assert.ok(r.warnings.some(x=>x.includes('not interpreted as QALYs')));
  assert.ok(r.warnings.some(x=>x.includes('cost alone')));
  assert.equal(E.outcomeLabel(T.get('hiv_markov')),'Life-years');
  assert.equal(E.outcomeUnit(T.get('treatment_tree')),'QALY');
});

test('custom Markov rewards and utility-duration custom payoffs fail clearly',()=>{
  let p=T.get('blank_markov');p.settings.outcome='custom';invalid(E.run(p),/decision trees/);
  p=T.get('migraine_tree');p.strategies[0].tree.children[0].children[0].payoffMode='utility';
  invalid(E.run(p),/custom outcomes need a direct payoff/);
  p=T.get('migraine_tree');p.settings.outcomeLabel={bad:true};invalid(E.run(p),/label must be text/);
});

test('path expectation fields include initial and ancestor rewards exactly once',()=>{
  const p=T.get('blank_tree');p.parameters=[];p.settings.outcome='custom';p.settings.outcomeLabel='Score';
  p.settings.outcomeUnit='score point';p.settings.discountCost=.1;p.settings.discountEffect=.05;
  p.strategies=[{id:'one',name:'One',initialCost:'5',tree:{id:'root',type:'chance',name:'Root',prob:'1',cost:'20',effect:'.1',time:'0',children:[
    {id:'a',pathway:'A',type:'terminal',name:'A',prob:'.25',cost:'110',effect:'1.05',time:'1',payoffMode:'direct',children:[]},
    {id:'b',pathway:'B',type:'terminal',name:'B',prob:'auto',cost:'0',effect:'-.2',time:'0',payoffMode:'direct',children:[]}
  ]}}];
  const r=valid(E.run(p)).results[0];same(r.cost,50);same(r.effect,.2);
  same(r.paths[0].cost,125);same(r.paths[0].effect,1.1);same(r.paths[0].expectedCost,31.25);
  same(r.paths[1].cost,25);same(r.paths[1].expectedEffect,-.075);
  same(r.paths.reduce((sum,x)=>sum+x.expectedCost,0),r.cost);
});

test('migraine comparison uses unrounded differences and reports ICER in the custom outcome units',()=>{
  const p=T.get('migraine_tree'),r=valid(E.run(p,{comparatorId:'caffeine_ergotamine',wtp:100}));
  const row=r.cea.find(x=>x.id==='sumatriptan');
  same(row.deltaCost,reference.incremental.cost);same(row.deltaEffect,reference.incremental.effect);same(row.icer,reference.incremental.icer);
  assert.deepEqual(r.preferred,['sumatriptan']);
});

test('no unprovided uncertainty is invented, and explicit one-way inputs work',()=>{
  const p=T.get('migraine_tree');assert.ok(p.parameters.every(x=>x.distribution==='fixed'&&x.low===''&&x.high===''));
  const q=p.parameters.find(x=>x.name==='p_relief_sumatriptan');q.low=.5;q.high=.6;
  const r=valid(E.oneway(p,{comparatorId:'caffeine_ergotamine',targetId:'sumatriptan',parameterNames:[q.name],points:5,wtp:100}));
  assert.equal(r.curves.length,5);assert.ok(r.curves.every(x=>Number.isFinite(x.inmb)));
});

(async()=>{
  let p=T.get('migraine_tree');invalid(await E.psa(p,{iterations:10}),/at least one parameter/);
  const q=p.parameters.find(x=>x.name==='p_relief_sumatriptan');q.distribution='beta';q.sd=.03;
  const r=valid(await E.psa(p,{iterations:30,seed:99,comparatorId:'caffeine_ergotamine',targetId:'sumatriptan',wtpMax:200}));
  assert.equal(r.draws.length,30);r.ceac.forEach(x=>same(Object.values(x.probabilities).reduce((a,b)=>a+b,0),1));
  passed++;console.log('PASS custom outcome PSA requires explicit uncertainty and preserves paired calculations');
  console.log(`\n${passed} migraine/custom-outcome test groups passed.`);
})().catch(e=>{console.error(e);process.exitCode=1;});
