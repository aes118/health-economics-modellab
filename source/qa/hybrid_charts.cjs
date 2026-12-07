'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
const sharp=require('sharp');
const root=path.resolve(__dirname,'..');
const dom=new JSDOM('<!doctype html><body><div id="model"></div><div id="results"></div></body>',{runScripts:'outside-only'}),w=dom.window;
for(const name of ['engine.js','templates.js','charts.js'])vm.runInContext(fs.readFileSync(path.join(root,'src',name),'utf8'),dom.getInternalVMContext(),{filename:name});
const E=w.ModelEngine,T=w.ModelTemplates,C=w.ModelCharts,D=w.document.querySelector('#model'),R=w.document.querySelector('#results');
let checks=0;
function test(name,fn){fn();checks++;console.log('PASS '+name);}
function close(a,b){assert.ok(Math.abs(a-b)<1e-8,`${a} differs from ${b}`);}
(async()=>{
  const p=T.get('hiv_decision_markov'),before=JSON.stringify(p),r=E.run(p);assert.equal(r.valid,true);
  let selected;
  C.renderModelDiagram(p,D,{onSelectNode:(nodeId,strategyId)=>selected={nodeId,strategyId}});
  test('hybrid overview displays the initial choice and two Markov processes',()=>{
    assert.ok(D.textContent.includes('Initial decision'));assert.ok(D.textContent.includes('2 alternatives'));
    assert.equal(D.querySelectorAll('[data-node-id]').length,3);
    assert.equal(D.querySelectorAll('[role="button"]').length,2);
    for(const s of p.strategies)assert.ok(D.textContent.includes(s.name));
    assert.ok(D.textContent.includes('20 cycles'));
  });
  test('Markov processes use purple double circles with white M and labelled export legend',()=>{
    const symbols=[...D.querySelectorAll('[data-node-type="markov"] [data-node-symbol="markov"]')];
    assert.equal(symbols.length,2);
    for(const symbol of symbols){assert.equal(symbol.querySelectorAll('circle').length,2);assert.equal(symbol.querySelector('circle').getAttribute('fill'),'#7C3AED');assert.equal(symbol.querySelector('text').textContent,'M');assert.equal(symbol.querySelector('text').getAttribute('fill'),'#fff');}
    assert.ok(D.querySelector('svg [data-node-legend]').textContent.includes('Markov cohort'));
  });
  test('overview click and keyboard select the actual branch in its strategy',()=>{
    const nodes=[...D.querySelectorAll('[role="button"]')];
    nodes[0].dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
    assert.equal(selected.nodeId,p.strategies[0].tree.id);assert.equal(selected.strategyId,p.strategies[0].id);
    nodes[1].dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    assert.equal(selected.nodeId,p.strategies[1].tree.id);assert.equal(selected.strategyId,p.strategies[1].id);
    assert.equal(JSON.stringify(p),before);
  });
  const svg=D.querySelector('svg'),source=new w.XMLSerializer().serializeToString(svg);
  fs.writeFileSync(path.join(__dirname,'hybrid_comparison.svg'),source);
  await sharp(Buffer.from(source)).resize({width:1500}).png().toFile(path.join(__dirname,'hybrid_comparison.png'));
  C.renderResults(p,r,R);
  test('branch results explicitly separate weighted totals and conditional cycles',()=>{
    const panels=R.querySelectorAll('.embedded-markov-results');assert.equal(panels.length,2);
    assert.ok(R.textContent.includes('per person entering this process'));
    assert.ok(R.textContent.includes('Cost contribution per initial person'));
    assert.ok(R.textContent.includes('Costs and effectiveness'));
    assert.ok([...R.querySelectorAll('svg')].every(s=>!/\b(?:NaN|Infinity)\b/.test(s.outerHTML)));
  });
  test('hybrid cycle exports reproduce HIV totals without double counting initial costs',()=>{
    const tables=C.tableRows(p,r);
    for(const s of r.results){
      const entry=s.embeddedMarkov[0],tag=s.name+' / '+entry.nodeName+' ['+entry.nodeId+']';
      const trace=tables['Markov cohort - '+tag],rewards=tables['Markov rewards - '+tag],summary=tables['Markov summary - '+tag][0];
      assert.equal(trace.length,21);assert.equal(rewards.length,20);
      for(const row of trace){close(Object.entries(row).filter(([k])=>k.startsWith('expectedCount.')).reduce((v,[,n])=>v+n,0),p.settings.cohort);}
      close(rewards.at(-1).expectedCumulativeMarkovCost,s.cost);close(rewards.at(-1).expectedCumulativeMarkovEffect,s.effect);
      close(summary.expectedCostPerInitialPerson,s.cost);
    }
    assert.ok(Object.values(tables).every(rows=>rows.every(row=>Object.values(row).every(v=>v===null||typeof v!=='object'))));
  });
  const weighted=T.get('hiv_decision_markov'),m=weighted.strategies[0].tree;
  m.prob='.3';m.time='2';m.cost='11';
  weighted.strategies[0].tree={id:'root',name:'Eligibility',type:'chance',prob:'1',cost:'7',effect:'0',time:'0',children:[m,{id:'skip',name:'No entry',type:'terminal',prob:'auto',cost:'30',effect:'0',time:'0',children:[]}]};
  const wr=E.run(weighted);assert.equal(wr.valid,true);
  test('delayed chance-branch exports weight counts and discount to analysis start',()=>{
    const s=wr.results[0],entry=s.embeddedMarkov[0],tables=C.tableRows(weighted,wr),tag=s.name+' / '+entry.nodeName+' ['+entry.nodeId+']';
    const trace=tables['Markov cohort - '+tag],rewards=tables['Markov rewards - '+tag];
    assert.equal(trace[0].analysisYear,2);close(trace[0]['expectedCount.A'],weighted.settings.cohort*.3);
    close(rewards.at(-1).expectedCumulativeMarkovCost,entry.weightedCost);
    close(rewards[0].expectedCostPerInitialPerson,entry.result.rewards[0].cost*.3/(1.06**2));
    close(s.paths.reduce((v,x)=>v+x.expectedCost,0),s.cost);
  });
  const zero=T.get('blank_hybrid'),z=zero.strategies[0].tree;
  zero.strategies[0].tree={id:'choose',name:'Later choice',type:'decision',prob:'1',cost:'0',effect:'0',time:'0',children:[z,{id:'better',name:'Preferred',type:'terminal',prob:'1',cost:'0',effect:'1000000',time:'0',children:[]}]};
  const zr=E.run(zero);assert.equal(zr.valid,true);assert.equal(zr.results[0].embeddedMarkov[0].probability,0);
  C.renderResults(zero,zr,R);
  test('unreached branches show zero people without invalid geometry',()=>{
    const panel=R.querySelector('.embedded-markov-results');
    assert.ok(panel.textContent.includes('Expected entrants: 0'));
    assert.ok(panel.textContent.includes('starting cohort of 0'));
    assert.ok(!/\b(?:NaN|Infinity)\b/.test(panel.innerHTML));
    const tables=C.tableRows(zero,zr),entries=Object.entries(tables).filter(([key])=>key.startsWith('Markov cohort - '+zr.results[0].name));
    assert.equal(entries.length,1);
    for(const row of entries[0][1])for(const [key,value]of Object.entries(row))if(key.startsWith('expectedCount.'))assert.equal(value,0);
  });
  const single=T.get('blank_markov_single');C.renderModelDiagram(single,D);C.renderResults(single,E.run(single),R);
  test('standalone cohort has state diagrams and cycle outputs without an artificial comparison',()=>{
    assert.ok(!D.textContent.includes('Initial decision'));
    assert.ok(R.textContent.includes('Expected outcomes'));
    assert.ok(!R.textContent.includes('Efficient frontier'));
    assert.ok(!R.textContent.includes('Cost-effectiveness comparison'));
    assert.ok(R.textContent.includes('cohort trace'));
    const tables=C.tableRows(single,E.run(single));
    assert.ok(tables['Expected outcomes']);assert.equal(tables.CEA,undefined);assert.equal(tables['Efficient frontier'],undefined);
  });
  C.renderModelDiagram(T.get('hiv_markov'),D);
  test('existing multi-strategy Markov models also show their initial comparison',()=>{
    assert.ok(D.textContent.includes('Initial decision'));assert.equal(D.querySelectorAll('svg').length,3);
  });
  console.log(JSON.stringify({checks,output:path.join(__dirname,'hybrid_comparison.png')}));w.close();
})().catch(e=>{console.error(e);w.close();process.exitCode=1});
