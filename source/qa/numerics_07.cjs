'use strict';
const assert = require('node:assert/strict');
require('../src/engine.js');
const E = global.ModelEngine;

function leaf(id, cost, effect) {
  return {id, name: id, type: 'terminal', cost, effect, children: []};
}
function strategy(id, tree) {
  return {id, name: id, tree};
}
function model(strategies) {
  return {type: 'tree', schemaVersion: 1, parameters: [], settings: {wtp: 10}, strategies};
}
function valid(result) {
  assert.equal(result.valid, true, result.errors.join(' '));
  return result;
}
function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} differs from ${expected}`);
}
function choices(first, second) {
  return {id: 'choice', type: 'decision', children: [first, second]};
}
function policyExample() {
  const project = model([
    strategy('a', choices(leaf('one', 3, 0.6), leaf('two', 'x', 1))),
    strategy('b', choices(leaf('one', 0, 0), leaf('two', 4, 1)))
  ]);
  project.parameters = [{name: 'x', value: 8, distribution: 'uniform', low: 1, high: 11}];
  return project;
}
function group(title, test) {
  return Promise.resolve().then(test).then(() => console.log('PASS ' + title));
}

async function main() {
  await group('Equal sequential slopes retain all efficient alternatives', () => {
    const project = model(['a','b','c'].map((id, i) => strategy(id, leaf(id, 10*i, i))));
    const result = valid(E.run(project));
    assert.deepEqual(result.frontier.points.map(point => point.incrementalICER), [null,10,10]);
    assert.deepEqual(result.frontier.extendedDominated, []);
    assert.deepEqual(result.preferred, ['a','b','c']);
  });
  await group('Duplicated positions share extended-dominance and equivalence classifications', () => {
    const project = model([
      strategy('a', leaf('r', 0, 0)), strategy('b', leaf('r', 15, 1)),
      strategy('c', leaf('r', 20, 2)), strategy('b2', leaf('r', 15, 1)), strategy('a2', leaf('r', 0, 0))
    ]);
    const result = valid(E.run(project));
    assert.deepEqual(result.frontier.extendedDominated, ['b','b2']);
    assert.deepEqual(result.frontier.points[0].equivalentIds, ['a2']);
    assert.deepEqual(result.cea.find(row => row.id === 'b2').equivalentTo, ['b']);
  });
  const options = {iterations:40, seed:431, wtpMax:20};
  await group('Fixed-base choices have strategy-specific IDs and stay fixed across all draws and thresholds', async () => {
    const project = policyExample(), before = JSON.stringify(project);
    const result = valid(await E.psa(project, {...options, policyMode:'fixed-base'}));
    const replay = valid(await E.psa(project, {...options, policyMode:'fixed-base'}));
    assert.deepEqual(result.draws, replay.draws);
    assert.deepEqual(result.ceac, replay.ceac);
    assert.deepEqual(result.fixedPolicy.map(p=>[p.strategyId,p.nodeId,p.selectedChildId]), [['a','choice','one'],['b','choice','two']]);
    assert.equal(result.policyWtp,10);
    assert.ok(result.draws.some(d=>d.parameters.x<7));
    assert.ok(result.draws.some(d=>d.parameters.x>7));
    for (const draw of result.draws) { close(draw.cost,1); close(draw.effect,0.4); close(draw.inmb,3); }
    for (const point of result.ceac) {
      const advantage = 0.4 * point.wtp - 1;
      close(point.probabilities.b, advantage>0 ? 1 : advantage<0 ? 0 : 0.5);
    }
    assert.equal(JSON.stringify(project),before);
  });
  await group('Legacy optimisation retains threshold-specific choices; seeded samples match fixed mode', async () => {
    const project = policyExample();
    const legacy = valid(await E.psa(project, options));
    const explicit = valid(await E.psa(project,{...options,policyMode:'reoptimize'}));
    const fixed = valid(await E.psa(project,{...options,policyMode:'fixed-base'}));
    assert.equal(legacy.policyMode,'reoptimize');
    assert.deepEqual(legacy.draws,explicit.draws);
    assert.deepEqual(legacy.ceac,explicit.ceac);
    assert.deepEqual(legacy.draws.map(d=>d.parameters), fixed.draws.map(d=>d.parameters));
    for (const draw of legacy.draws) {
      const x = draw.parameters.x, picksGamble = x<7;
      close(draw.cost,4-(picksGamble ? x : 3));
      close(draw.effect,1-(picksGamble ? 1 : 0.6));
    }
    close(legacy.ceac[0].probabilities.b,1);
    close(fixed.ceac[0].probabilities.b,0);
    for (const point of legacy.ceac) {
      const b = Math.max(0, point.wtp - 4);
      let wins = 0;
      for (const draw of legacy.draws) {
        const a = Math.max(0.6*point.wtp-3, point.wtp-draw.parameters.x);
        wins += Math.abs(a-b)<1e-8 ? 0.5 : Number(b>a);
      }
      close(point.probabilities.b,wins/options.iterations);
    }
  });
  await group('Input defects stop analysis with reproducible draw diagnostics or named incomplete ranges', async () => {
    const project = policyExample();
    project.strategies[0].tree = {id:'r', type:'chance', children:[
      {...leaf('yes',0,1),prob:'x'},{...leaf('no',0,0),prob:'auto'}
    ]};
    Object.assign(project.parameters[0],{value:0.8,low:0.8,high:1.1});
    const result = await E.psa(project,options);
    assert.equal(result.valid,false);
    assert.equal(result.seed,options.seed);
    assert.equal(result.invalidDraw.number,result.completedDraws+1);
    assert.ok(result.invalidDraw.parameters.x>1);
    assert.deepEqual(result.draws,[]);
    assert.deepEqual(result.ceac,[]);
    const replay = await E.psa(project,options);
    assert.deepEqual(result.invalidDraw,replay.invalidDraw);
    delete project.parameters[0].high;
    assert.match(E.oneway(project).errors.join(' '),/x.*both lower and upper/);
    project.parameters[0].value=[];
    assert.match(E.run(project).errors.join(' '),/Parameter x must be a number/);
  });
  await group('Cancellation discards incomplete estimates and reports the completed draw count', async () => {
    let stop = false;
    const result = await E.psa(policyExample(),{...options,policyMode:'fixed-base',onProgress:()=>{stop=true;},shouldCancel:()=>stop});
    assert.equal(result.cancelled,true);
    assert.ok(result.completedDraws>0 && result.completedDraws<options.iterations);
    assert.deepEqual(result.draws,[]);
    assert.deepEqual(result.ceac,[]);
  });
  console.log('\n6 release 0.7 numerical test groups passed.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
