const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert/strict');
const {JSDOM} = require('jsdom');
const sharp = require('sharp');
const root = path.resolve(__dirname, '..');
const dom = new JSDOM('<!doctype html><body><div id="results"></div><div id="model"></div></body>', {runScripts:'outside-only'});
const ctx = dom.getInternalVMContext(), w=dom.window;
for(const name of ['engine.js','templates.js','charts.js'])vm.runInContext(fs.readFileSync(path.join(root,'src',name),'utf8'),ctx,{filename:name});
const E=w.ModelEngine,T=w.ModelTemplates,C=w.ModelCharts;
let checks=0;
function check(name,fn){fn();checks++;console.log('PASS '+name);}
(async()=>{
  const p=T.get('migraine_tree'),before=JSON.stringify(p),r=E.run(p),model=w.document.querySelector('#model'),results=w.document.querySelector('#results');
  assert.equal(r.valid,true);
  C.renderModelDiagram(p,model);
  check('full comparison includes both strategies and all ten terminal pathways',()=>{
    assert.equal(model.querySelectorAll('[data-node-id]').length,19);
    assert.ok(model.textContent.includes('Sumatriptan'));
    assert.ok(model.textContent.includes('Caffeine/ergotamine'));
    for(const letter of 'ABCDEFGHIJ')assert.ok([...model.querySelectorAll('svg text')].some(el=>el.textContent.startsWith(letter+' · ')),letter);
  });
  check('diagram resolves conditional probabilities and residuals',()=>{
    const labels=[...model.querySelectorAll('svg text')].map(el=>el.textContent);
    for(const value of ['0.558','0.442','0.594','0.406','0.379','0.621','0.703','0.297','0.92','0.08','0.998','0.002'])assert.ok(labels.includes(value),value);
  });
  check('whole comparison is read-only and does not mutate the model',()=>{
    assert.equal(model.querySelectorAll('[role="button"]').length,0);
    assert.equal(JSON.stringify(p),before);
  });
  check('node types use distinct colored shapes with an exportable text legend',()=>{
    const expected={decision:['rect','#2563EB'],chance:['circle','#B45309'],terminal:['path','#15803D']};
    for(const [type,[tag,color]] of Object.entries(expected)){
      const symbols=[...model.querySelectorAll('[data-node-type="'+type+'"] [data-node-symbol="'+type+'"]')];
      assert.ok(symbols.length,type);for(const s of symbols){assert.equal(s.tagName.toLowerCase(),tag);assert.equal(s.getAttribute('fill'),color);}
    }
    const key=model.querySelector('svg [data-node-legend]');assert.ok(key);
    for(const label of ['Decision','Chance event','Terminal outcome'])assert.ok(key.textContent.includes(label));
    assert.equal(key.querySelectorAll('[data-node-symbol="markov"]').length,0);
    const lum=hex=>{const c=hex.replace('#','').match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2];};
    for(const [,color] of Object.values(expected))for(const background of ['#FFFFFF','#DEF2F5']){
      const a=lum(color),b=lum(background);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=3,color+' against '+background);
    }
  });
  C.renderResults(p,r,results);
  check('custom outcome is accurately labelled in tables and charts',()=>{
    const headings=[...results.querySelectorAll('th,svg text')].map(e=>e.textContent).join('\n');
    assert.ok(headings.includes('Expected utility'));
    assert.ok(headings.includes('utility unit'));
    assert.ok(!/\bQALYs?\b|\bLife-years\b|\/LY\b/.test(headings));
  });
  check('pathway contribution tables are open and reconcile to strategy totals',()=>{
    const tables=[...results.querySelectorAll('details')].filter(e=>e.querySelector('summary')?.textContent.includes('pathway contributions'));
    assert.equal(tables.length,2);
    tables.forEach((table,i)=>{
      assert.equal(table.open,true);assert.equal(table.querySelectorAll('tbody tr').length,6);
      const total=[...table.querySelectorAll('tbody tr')].at(-1).children;
      assert.equal(total[0].textContent,'TOTAL');
      assert.ok(Math.abs(Number(total[3].textContent.replaceAll(',',''))-r.results[i].cost)<1e-6);
      assert.ok(Math.abs(Number(total[5].textContent.replaceAll(',',''))-r.results[i].effect)<1e-6);
    });
  });
  check('CSV pathway data preserves tiny probabilities and negative utility contributions',()=>{
    const tables=C.tableRows(p,r),paths=tables['Pathway contributions - Sumatriptan'];
    assert.equal(paths.length,6);assert.equal(paths[0].pathway,'A');
    assert.ok(Math.abs(paths[4].probability-0.00007072)<1e-12);
    assert.ok(paths[4].expectedOutcome<0);
    assert.equal(paths[5].expectedCost,r.results[0].cost);
  });
  const svg=model.querySelector('svg'),source=new w.XMLSerializer().serializeToString(svg);
  check('comparison SVG is valid finite XML with accessible description',()=>{
    assert.equal(new w.DOMParser().parseFromString(source,'image/svg+xml').querySelectorAll('parsererror').length,0);
    assert.ok(svg.querySelector('desc').textContent.includes('conditional'));
    assert.ok(!/\b(NaN|Infinity)\b/.test(source));
  });
  fs.writeFileSync(path.join(__dirname,'migraine_comparison.svg'),source);
  await sharp(Buffer.from(source)).resize({width:1600}).png().toFile(path.join(__dirname,'migraine_comparison.png'));
  const unsafe=T.get('migraine_tree');unsafe.name='<img src=x onerror=alert(1)>';unsafe.settings.outcomeLabel='<b>Utility</b>';unsafe.settings.outcomeUnit='<svg onload=alert(1)>';unsafe.strategies[0].tree.children[0].children[0].pathway='<script>alert(1)</script>';
  C.renderModelDiagram(unsafe,model);C.renderResults(unsafe,E.run(unsafe),results);
  check('custom outcome labels and pathway identifiers remain escaped',()=>{
    assert.equal(w.document.querySelectorAll('img,script,b,svg[onload]').length,0);
    assert.ok(results.textContent.includes('<b>Utility</b>'));
  });
  console.log(JSON.stringify({checks,output:path.join(__dirname,'migraine_comparison.png')}));
  w.close();
})().catch(e=>{console.error(e.stack);w.close();process.exitCode=1;});
