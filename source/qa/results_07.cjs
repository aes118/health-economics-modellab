'use strict';
// npm install playwright for this optional rendered-browser check, or supply NODE_PATH.
// node qa/results_07.cjs [path/to/rebuilt.html]
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function main() {
  const browser = await chromium.launch({headless:true,
    executablePath:process.env.CHROME_PATH || undefined,
    channel:process.env.CHROME_PATH ? undefined : process.env.MODELLAB_BROWSER_CHANNEL || 'chrome'});
  try {
    const page=await browser.newPage({viewport:{width:1280,height:800},offline:true,locale:'en-US'});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    if(process.argv[2]) {
      await page.goto(pathToFileURL(path.resolve(process.argv[2])).href);
    } else {
      for(const file of ['engine.js','templates.js','charts.js']) await page.addScriptTag({path:path.resolve(__dirname,'../src',file)});
      for(const file of ['styles.css','results.css']) await page.addStyleTag({path:path.resolve(__dirname,'../src',file)});
    }
    await page.evaluate(()=>{
      document.body.innerHTML='<main class="main-panel wide"><div id="results"></div><div id="diagram"></div><div id="sensitivity"></div></main>';
      window.fixture=(id,change)=>{
        const p=ModelTemplates.get(id);
        if(change)change(p);
        const r=ModelEngine.run(p);
        if(!r.valid)throw Error(r.errors.join(' '));
        ModelCharts.renderResults(p,r,document.querySelector('#results'));
        return {p,r};
      };
    });
    const templates=await page.evaluate(()=>{
      const all=ModelTemplates.all();
      for(const p of all){
        const r=ModelEngine.run(p);
        if(!r.valid)throw Error(p.name+': '+r.errors.join(' '));
        const output=document.querySelector('#results');
        ModelCharts.renderResults(p,r,output);
        if(!output.querySelector('[role=tabpanel]')||/\b(?:NaN|Infinity)\b/.test(output.innerHTML))throw Error(p.name+': invalid result rendering');
        if(Object.values(ModelCharts.tableRows(p,r)).some(rows=>rows.some(row=>Object.values(row).some(v=>v!==null&&typeof v==='object'))))throw Error(p.name+': non-scalar CSV cell');
      }
      return all.length;
    });
    assert.equal(templates,12);
    console.log('PASS all twelve templates render finite charts and scalar CSV records');
    await page.evaluate(()=>fixture('migraine_tree'));
    assert.match(await page.locator('.cea-reading').innerText(),/threshold of zero/);
    assert.match(await page.locator('.pair-reading').innerText(),/fewer utility unit/);
    assert.match(await page.locator('.pair-reading').innerText(),/80.45 cost units saved per utility unit forgone/);
    const first=page.getByRole('tab',{name:'Economic comparison'});
    await first.focus();await page.keyboard.press('ArrowRight');
    const pathTab=page.getByRole('tab',{name:'Pathway accounting'});
    assert.equal(await pathTab.getAttribute('aria-selected'),'true');
    assert.equal(await page.locator('.result-view:visible table').first().locator('tbody tr').count(),6);
    await page.keyboard.press('Home');assert.equal(await first.getAttribute('aria-selected'),'true');
    console.log('PASS migraine WTP interpretation, keyboard result tabs and five paths per arm');

    await page.evaluate(()=>fixture('blank_markov_single',p=>{
      p.settings.cycles=2;p.settings.cohort=20;p.strategies[0].initialCost=17;
    }));
    assert.doesNotMatch(await page.locator('#results').innerText(),/Comparator|ICER/);
    await page.getByRole('tab',{name:'Cohort and cycles'}).click();
    const cycle=page.locator('[data-cycle-index]');
    const readout=page.locator('[data-cycle-readout]');
    assert.match(await readout.innerText(),/initial distribution/);
    assert.match(await readout.innerText(),/17\s+17/);
    await page.getByRole('button',{name:'Next cycle'}).click();
    assert.match(await readout.innerText(),/end of cycle 1/);
    await cycle.fill('2');
    assert.equal(await page.getByRole('button',{name:'Next cycle'}).isDisabled(),true);
    const last=await page.evaluate(()=>{
      const {p,r}=fixture('blank_markov_single',p=>{p.settings.cycles=2;p.strategies[0].initialCost=17;});
      const rows=ModelCharts.tableRows(p,r)['Cost and outcome ledger - '+r.results[0].name];
      return [rows.length,rows[0].costPerPerson,rows.at(-1).cumulativeCostPerPerson,r.results[0].cost];
    });
    assert.deepEqual(last.slice(0,2),[3,17]);assert.equal(last[2],last[3]);
    console.log('PASS standalone cohort, cycle navigation, initial charge and ledger reconciliation');

    await page.evaluate(()=>fixture('hiv_markov'));
    await page.getByRole('tab',{name:'Cohort and cycles'}).click();
    await page.locator('[data-cycle-strategy]').selectOption('1');await cycle.fill('20');
    assert.match(await readout.innerText(),/50,553\.8076/);assert.match(await readout.innerText(),/8\.925505/);
    await page.setViewportSize({width:720,height:780});
    assert.equal(await readout.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await cycle.fill('25');assert.match(await readout.innerText(),/Enter a whole cycle from 0 to 20/);
    console.log('PASS second HIV strategy at horizon, invalid boundary and narrow-width inspector');

    await page.evaluate(()=>fixture('blank_hybrid',p=>{
      const m=p.strategies[0].tree;m.prob=0;m.time=2;
      p.strategies[0].tree={id:'test_gate',type:'chance',name:'Eligible?',time:0,cost:0,effect:0,children:[m,{id:'other',type:'terminal',name:'Other',prob:1,time:0,cost:0,effect:0,children:[]}]};
    }));
    await page.getByRole('tab',{name:'Markov branches'}).click();
    const branch=page.locator('.embedded-markov-results').first();
    assert.match(await branch.innerText(),/Expected entrants: 0/);
    const states=await branch.locator('.cycle-readout-grid table').first().locator('tbody tr td:last-child').allTextContents();
    assert.ok(states.length>0&&states.every(v=>v==='0'));
    assert.match(await branch.locator('[data-cycle-readout]').innerText(),/Year 2 of the analysis/);
    console.log('PASS zero reach, conditional membership and delayed branch entry');

    await page.evaluate(async()=>{
      const {p}=fixture('hiv_markov');
      const opts={comparatorId:p.strategies[0].id,targetId:p.strategies[1].id};
      const ow=ModelEngine.oneway(p,{...opts,parameterNames:['rr','lam_cost']});
      const psa=await ModelEngine.psa(p,{...opts,iterations:20,seed:728});
      ModelCharts.renderSensitivity(p,ow,psa,document.getElementById('sensitivity'));
      const mean=psa.draws.reduce((s,r)=>s+r.inmb/20,0);
      window.expectedMean=new Intl.NumberFormat('en-US',{style:'currency',currency:'GBP'}).format(mean);
    });
    const sensitivity=await page.locator('#sensitivity').innerText();
    assert.ok(sensitivity.includes(await page.evaluate(()=>expectedMean)));
    assert.match(sensitivity,/20 paired draws · seed 728/);
    assert.match(sensitivity,/largest sampled INMB range/);
    console.log('PASS seeded PSA reading agrees with draw-level incremental NMB and reports seed');

    await page.evaluate(()=>ModelCharts.renderModelDiagram(ModelTemplates.get('migraine_tree'),document.querySelector('#diagram')));
    const diagram=page.locator('#diagram');assert.equal(await diagram.locator('[data-node-id]').count(),19);
    assert.match(await diagram.innerText(),/Initial response/i);
    await diagram.locator('[data-diagram-scale]').selectOption('fit');
    const fit=await diagram.locator('.diagram-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1);
    assert.equal(fit,true);
    await diagram.locator('[data-diagram-scale]').selectOption('1.5');
    assert.equal(await diagram.locator('.diagram-scroll').evaluate(el=>el.scrollWidth>el.clientWidth),true);
    console.log('PASS diagram fit, zoom, complete structure and first-event labels');
    await page.evaluate(()=>ModelCharts.renderModelDiagram(ModelTemplates.get('hiv_markov'),document.querySelector('#diagram')));
    assert.equal(await diagram.locator('svg').count(),3);
    assert.equal(await diagram.locator('[data-node-symbol="markov"]').count(),0);
    await page.evaluate(()=>ModelCharts.renderModelDiagram(ModelTemplates.get('hiv_decision_markov'),document.querySelector('#diagram')));
    assert.equal(await diagram.locator('[data-node-type="markov"]').count(),2);
    console.log('PASS standalone state diagrams and combined-model Markov symbols');
    assert.deepEqual(errors,[]);
  } finally {
    await browser.close();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
