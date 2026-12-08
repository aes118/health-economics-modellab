// Exercise the common student workflow on the distributed HTML in offline Chromium.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '../..');
const html = path.resolve(process.argv[2] || path.join(root, 'Health_Economics_ModelLab.html'));
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' differs from '+b);

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  try {
    const context = await browser.newContext({offline:true,acceptDownloads:true,viewport:{width:1280,height:850}});
    const errors = [], requests = [];
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/^https?:/.test(r.url())) requests.push(r.url());});
    page.on('dialog',dialog=>dialog.accept());
    const action = name => page.locator('[data-action="'+name+'"]').first();
    const nav = name => page.locator('.main-nav [data-tab="'+name+'"]');
    const model = () => page.evaluate(()=>ModelLab.getProject());
    const bar = page.getByRole('region',{name:'Strategy controls'});
    const selector = bar.getByLabel('Strategy',{exact:true});
    const loadExample = async id => {
      await action('examples').click();
      const tile = page.locator('[data-template="'+id+'"]');
      if (!(await tile.isVisible())) await page.getByText(/More decision tree examples/).click();
      await tile.click();
      await page.waitForFunction(id=>ModelLab.getProject().id===id,id);
    };
    async function checkStrategyBarLayout() {
      const add = bar.getByRole('button',{name:'Add strategy',exact:true});
      const settings = bar.locator('summary');
      for (const width of [1280, 768, 600, 390, 320]) {
        await page.setViewportSize({width,height:850});
        const [selectBox,buttonBox,settingsBox] = await Promise.all(
          [selector,add,settings].map(control=>control.boundingBox())
        );
        assert.ok(Math.abs(selectBox.y-buttonBox.y)<=1,'Control tops at '+width);
        assert.ok(Math.abs(selectBox.height-buttonBox.height)<=1,'Control heights at '+width);
        assert.ok(selectBox.x+selectBox.width<=buttonBox.x,'Control overlap at '+width);
        assert.ok(buttonBox.x+buttonBox.width<=width,'Button outside viewport at '+width);
        if(width>600) {
          assert.ok(Math.abs(settingsBox.y+settingsBox.height/2-buttonBox.y-buttonBox.height/2)<=1,'Settings alignment at '+width);
        } else {
          assert.ok(settingsBox.y>=buttonBox.y+buttonBox.height,'Settings should wrap at '+width);
          assert.ok(Math.abs(settingsBox.x-selectBox.x)<=1,'Settings left edge at '+width);
        }
      }
      await page.setViewportSize({width:1280,height:850});
    }
    async function run() {
      await nav('results').click();
      const r=await page.evaluate(()=>ModelLab.getResult());
      assert.equal(r.valid,true,JSON.stringify(r.errors));
      return r.results;
    }
    await page.goto(pathToFileURL(html).href);
    await action('examples').click();
    const bands=page.locator('.example-band');
    assert.deepEqual(await bands.locator('h3').allTextContents(),['Decision tree','Markov model','Decision tree + Markov']);
    for(let i=0;i<3;i++)assert.equal(await bands.nth(i).locator('[data-template]:visible').count(),2);
    const ids=await page.locator('[data-template]').evaluateAll(nodes=>nodes.map(el=>el.dataset.template));
    assert.equal(ids.length,8);
    assert.equal(new Set(ids).size,8);
    if(process.env.MODELLAB_GALLERY_PNG)await page.getByRole('dialog').screenshot({path:process.env.MODELLAB_GALLERY_PNG});
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.getByRole('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:1280,height:850});
    for(const id of ids) {
      await loadExample(id);
      const results=await run();
      if(id==='recovery_markov'){
        const r=results[0];
        near(r.trace[1].states.recovered*1000,250);near(r.trace[2].states.recovered*1000,420);
        near(r.cost,1324);near(r.effect,1.3765);
      }
      if(id==='procedure_follow_up'){
        for(const [i,count] of [950,980].entries()){
          near(results[i].embeddedMarkov[0].probability*1000,count);
          near(results[i].cost,[500,750][i]+count/1000*1324);
          near(results[i].effect,count/1000*1.3765);
        }
      }
    }
    console.log('PASS grouped gallery on desktop and narrow screens, all eight examples, and hand-checked cohort and hybrid results');

    await loadExample('hiv_monotherapy');
    assert.equal(await bar.count(),0);
    assert.equal(await page.getByRole('button',{name:'Add strategy',exact:true}).count(),0);
    const single=await run();assert.equal(single.length,1);near(Math.round(single[0].cost*100)/100,44613.85);
    console.log('PASS standalone monotherapy opens directly on one cohort and matches its cost benchmark');

    for (const id of ['migraine_tree','hiv_decision_markov']) {
      await loadExample(id);
      const p=await model();
      assert.equal(await bar.count(),1);
      await checkStrategyBarLayout();
      assert.equal(await page.locator('[data-pw-strategy]').count(),0);
      assert.deepEqual(await nav('build').innerText(),'Build model');
      assert.deepEqual(await page.locator('.main-nav [data-tab]').allTextContents(),['Build model','Results','Sensitivity']);
      assert.ok(await bar.evaluate(el=>el.parentElement.querySelector('h2').nextElementSibling===el));
      const second=p.strategies[1];
      await selector.focus();await selector.press('End');
      assert.equal(await selector.inputValue(),second.id);
      assert.equal(await selector.evaluate(el=>el===document.activeElement),true);
      assert.deepEqual(await model(),p);
      const baseline=await run();await nav('build').click();
      await selector.selectOption(second.id);
      await bar.getByRole('button',{name:'Add strategy'}).click();
      const copy=(await model()).strategies.at(-1);
      assert.equal(await selector.inputValue(),copy.id);
      const withCopy=await run();
      near(withCopy.at(-1).cost,baseline[1].cost);near(withCopy.at(-1).effect,baseline[1].effect);
      await nav('build').click();
      await bar.locator('summary').click();
      const name=bar.getByLabel('Strategy name');
      await name.fill('Class exercise');await name.press('Tab');
      const cost=bar.getByLabel('Initial strategy cost',{exact:true});
      await cost.fill(String(Number(copy.initialCost)+100));await cost.press('Tab');
      const changed=await run();
      near(changed.at(-1).cost,baseline[1].cost+100);
      assert.deepEqual((await model()).strategies.slice(0,2),p.strategies);
      await nav('build').click();
      const beforeSave=await model();
      const download=page.waitForEvent('download');await action('save').click();
      const file=await (await download).path();
      const saved=JSON.parse(await fs.readFile(file,'utf8'));
      assert.equal(saved.strategies.at(-1).name,'Class exercise');
      assert.deepEqual(saved.strategies,beforeSave.strategies);
      await selector.selectOption(copy.id);
      if(!await bar.locator('details').evaluate(el=>el.open))await bar.locator('summary').click();
      await bar.getByRole('button',{name:'Remove strategy'}).click();
      assert.equal((await model()).strategies.length,2);
      await action('undo').click();assert.deepEqual((await model()).strategies,beforeSave.strategies);
      // Prove that the reopened file, rather than the current workspace, supplies the values.
      await loadExample('recovery_markov');
      const picker=page.waitForEvent('filechooser');await action('import').click();
      await (await picker).setFiles({name:'class-exercise.json',mimeType:'application/json',buffer:await fs.readFile(file)});
      await page.waitForFunction(id=>ModelLab.getProject().id===id&&!ModelLab.getState().ioBusy,id);
      assert.deepEqual((await model()).strategies,beforeSave.strategies);
      const reopened=await run();near(reopened.at(-1).cost,changed.at(-1).cost);
      console.log('PASS '+id+' shared strategy controls, independent edits, undo, results and JSON save/reopen');
    }
    // A saved mixed pathway must still work when the cohort inspector omits structural commands.
    await loadExample('procedure_follow_up');
    const download=page.waitForEvent('download');await action('save').click();
    const savedFile=await (await download).path();
    await loadExample('recovery_markov');
    const picker=page.waitForEvent('filechooser');await action('import').click();
    await (await picker).setFiles({name:'follow-up.json',mimeType:'application/json',buffer:await fs.readFile(savedFile)});
    await page.waitForFunction(()=>ModelLab.getProject().id==='procedure_follow_up'&&!ModelLab.getState().ioBusy);
    await page.locator('[data-pw-node="standard_follow_up"]').click();
    const inspector=page.locator('[data-pw-inspector]');
    assert.equal(await inspector.locator('[data-pw-action], [data-pw-details="more"], .simple-actions').count(),0);
    const matrix=inspector.locator('[data-sm-field="transition"][data-from="recovering"][data-to="recovered"]');
    await matrix.fill('30');await matrix.press('Tab');
    const followup=await run();
    near(followup[0].embeddedMarkov[0].probability,0.95);
    near(followup[0].embeddedMarkov[0].result.trace[1].states.recovered,0.30);
    near(followup[1].embeddedMarkov[0].result.trace[1].states.recovered,0.25);
    console.log('PASS saved mixed pathway opens, nested cohort has only cohort controls, edits and recalculates independently');
    assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
