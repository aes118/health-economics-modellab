'use strict';
// Runs against the portable student HTML. Set CHROME_PATH to a Chromium executable if needed.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  try {
    const page = await browser.newPage({offline:true,viewport:{width:1280,height:850},locale:'en-US'});
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>d.accept());
    await page.goto(pathToFileURL(path.resolve(process.argv[2] || 'Health_Economics_ModelLab.html')).href);
    const button = name => page.getByRole('button',{name,exact:true});
    const arm = page.getByLabel('Strategy',{exact:true});
    const rb = page.locator('[data-tree-rollback]');
    const node = (id,i=0) => rb.locator('[data-roll-node="'+id+'"]').nth(i);
    async function load(wtp) {
      await page.evaluate(w=>{
        const model=ModelTemplates.get('blank_tree');
        Object.assign(model.settings,{wtp:w,discountCost:0,discountEffect:0});
        function end(id,name,prob,cost,effect){return {id,name,prob,cost,effect,time:0,type:'terminal',children:[]};}
        model.strategies[0].name='Usual care';model.strategies[0].initialCost=10;
        model.strategies[0].tree={...end('root','Response',1,5,0),type:'chance',children:[
          end('success','Success',0.5,100,1),end('failure','Failure','auto',0,0)]};
        model.strategies[1].name='New care';model.strategies[1].initialCost=10;
        model.strategies[1].tree={...end('root','Response',1,5,0),type:'chance',children:[
          end('success','Success',0.8,100,1),end('failure','Failure','auto',0,0)]};
        ModelLab.setProject(model);
      },wtp);
    }
    async function rollback(){
      assert.equal(await button('Roll back tree').count(),0);
      await button('Results').click();
      assert.equal(await page.getByRole('tab',{name:'Pathways'}).getAttribute('aria-selected'),'true');
      assert.equal(await rb.isVisible(),true);
    }
    await load(200);
    assert.equal(await page.locator('.roll-root').count(),1);
    assert.deepEqual(await page.locator('.roll-card[data-pw-node] .roll-arm').allTextContents(),['Usual care','New care']);
    const second=page.locator('[data-pw-node="success"]').nth(1);
    await second.focus();await second.press('Enter');
    assert.equal(await arm.locator('option:checked').textContent(),'New care');
    assert.match(await page.locator('[data-pw-path]').textContent(),/New care.*Success/);
    assert.equal(await page.getByLabel('Cost for Success').inputValue(),'100');
    await rollback();
    assert.match(await node('root',0).textContent(),/USD 65 · 0.5 QALYs/);
    assert.match(await node('root',1).textContent(),/USD 95 · 0.8 QALYs.*Preferred/);
    assert.match(await node('success').textContent(),/50%.*USD 115 · 1 QALY/);
    assert.match(await node('failure').textContent(),/50%.*USD 15 · 0 QALYs/);
    assert.equal(await rb.locator('[data-choice]').count(),1);
    await page.getByRole('tab',{name:'Economic comparison'}).click();
    assert.equal(await rb.isVisible(),false);
    await button('Build model').click();await rollback();
    if(process.env.MODELLAB_TREE_PROOF)await rb.screenshot({path:process.env.MODELLAB_TREE_PROOF});
    await button('Build model').click();
    await page.locator('[data-pw-node="success"]').nth(1).click();
    await page.getByLabel('Cost for Success').fill('110');
    await rollback();
    assert.match(await node('root',1).textContent(),/USD 103 .* 0.8 QALYs/);
    assert.match(await node('success',1).textContent(),/USD 125 .* 1 QALY/);
    for(const [threshold,winners] of [[0,['Usual care']],[100,['Usual care','New care']]]){
      await button('Build model').click();await load(threshold);await rollback();
      const seen=await rb.locator('.roll-highlight > .roll-card .roll-arm').allTextContents();
      assert.deepEqual(seen,winners);
    }
    console.log('PASS one tree, cross-strategy keyboard edits, full-path payoffs, expected costs, threshold reversal and ties');

    await button('Build model').click();
    await page.evaluate(()=>{
      const p=ModelLab.getProject(),r=p.strategies[0].tree;
      r.type='decision';p.settings.wtp=100;
      r.children[0].cost=100;r.children[0].effect=1;
      r.children[1].cost=0;r.children[1].effect=0;
      ModelLab.setProject(p);
    });
    await rollback();
    assert.match(await node('success').textContent(),/Tied.*used/);
    assert.match(await node('failure').textContent(),/Tied/);
    await button('Build model').click();
    await page.evaluate(()=>{const p=ModelLab.getProject();p.strategies[1].tree.children[0].prob='';ModelLab.setProject(p);});
    await button('Results').click();
    assert.equal(await rb.count(),0);assert.match(await page.locator('main').innerText(),/enter the probability/i);
    console.log('PASS nested decision ties, incomplete input and absence of stale rollback');

    await page.evaluate(()=>ModelLab.setProject(ModelTemplates.get('hiv_decision_markov')));
    await button('Build model').click();await rollback();
    const hybrid=await page.evaluate(()=>ModelLab.getResult().results.map(r=>[r.cost,r.effect]));
    assert.equal(await rb.locator('[data-roll-node]').count(),2);
    await page.evaluate(()=>ModelLab.setProject(ModelTemplates.get('hiv_monotherapy')));
    await page.locator('.main-nav [data-tab="results"]').click();
    assert.equal(await page.getByRole('tab',{name:'Expected outcomes'}).getAttribute('aria-selected'),'true');
    const standalone=await page.evaluate(()=>ModelLab.getResult().results.map(r=>[r.cost,r.effect]));
    assert.equal(standalone.length,1);assert.deepEqual(hybrid[0],standalone[0]);
    assert.ok(Math.abs(hybrid[1][0]-50553.807559)<0.00001);
    assert.ok(Math.abs(hybrid[1][1]-8.925505082)<0.000001);assert.equal(await rb.count(),0);
    await button('Build model').click();
    assert.equal(await button('Add strategy').count(),0);assert.equal(await arm.count(),0);
    await page.locator('#simple-settings summary').click();await button('Full editor').click();
    assert.equal(await page.locator('[data-action="add-strategy"],[data-action="clone-strategy"]').count(),0);
    await button('Guided setup').click();
    assert.equal(await page.locator('[data-wizard-action="add-strategy"]').count(),0);
    await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
    assert.deepEqual(errors,[]);
    console.log('PASS explicit HIV decision with two Markov cohorts matches the single-cohort monotherapy result and the combination benchmark');
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
