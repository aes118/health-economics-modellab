/* Run using Node.js. Check that tree width does not truncate expected values or paths. */
'use strict';
const assert = require('node:assert/strict');
require('../src/engine.js');
const example = require('../../examples/blank_tree.json');
const width = 8192;
function leaf(id, probability, cost = 0, effect = 0) {
  return {id, name:id, type:'terminal', prob:probability, cost, effect, children:[]};
}
function projectWith(root) {
  return {...example, strategies:[{...example.strategies[0], tree:root}]};
}
function run(root) {
  const result = global.ModelEngine.run(projectWith(root));
  assert.equal(result.valid, true, result.errors.join('\n'));
  return result.results[0];
}
const chance = {...leaf('Every outcome',1), type:'chance', children:Array.from({length:width}, (_,i) =>
  leaf('Outcome '+(i+1),1/width, i===width-1 ? width : 0, i===width-1 ? 2*width : 0))};
const result = run(chance);
assert.equal(result.paths.length,width);
assert.equal(result.nodeDetails.length,width+1);
assert.equal(result.cost,1);
assert.equal(result.effect,2);
assert.equal(result.paths.at(-1).probability,1/width);
assert.equal(run(JSON.parse(JSON.stringify(chance))).paths.at(-1).nodeId,'Outcome '+width);
console.log('PASS 8,192 sibling outcomes, including the final outcome in all totals and JSON round trip');

const decision = {...chance, type:'decision'};
const chosen = run(decision);
assert.equal(chosen.policy[0].selectedChildId,'Outcome '+width);
assert.equal(chosen.paths.length,1);
assert.equal(chosen.cost,width);
console.log('PASS a decision with 8,192 options can select its final option');

let deep = leaf('Last outcome',1,17);
for (let i=0;i<100;i++) deep={...leaf('Event '+i,1),type:'chance',children:[deep,leaf('Exit '+i,'auto')]};
assert.equal(run(deep).cost,17);
assert.equal(run(deep).paths[0].nodeId,'Last outcome');
console.log('PASS 100 nested events reach the expected outcome');

const incomplete = {...leaf('Recovery',1),type:'chance',children:[leaf('Recovered',''),leaf('Other','auto')]};
assert.match(global.ModelEngine.run(projectWith(incomplete)).errors.join(' '), /Recovery.*enter the probability for Recovered/);
console.log('PASS an unfinished chance branch cannot silently become a zero probability');
