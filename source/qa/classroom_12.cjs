// Run against the single HTML, optionally with CHROME_PATH pointing to Chromium.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function main() {
  const root = path.resolve(__dirname, '../..');
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  try {
    const page = await browser.newPage({offline:true,acceptDownloads:true});
    page.setDefaultTimeout(9000);
    page.setDefaultNavigationTimeout(30000);
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('dialog',dialog=>dialog.accept());
    await page.goto(pathToFileURL(path.resolve(process.argv[2] || path.join(root,'Health_Economics_ModelLab.html'))).href);
    const click = selector => page.locator(selector).first().click();
    const action = name => click('[data-action="'+name+'"]');
    const nav = name => click('.main-nav [data-tab="'+name+'"]');
    const project = () => page.evaluate(()=>ModelLab.getProject());
    const result = () => page.evaluate(()=>ModelLab.getResult());
    async function openExample(id) {
      await action('examples');
      await click('[data-template="'+id+'"]');
    }
    async function edit(control,value) {
      await control.fill(value);
      await control.press('Tab');
    }
    const workspace=page.locator('.simple-workspace');
    const notes=workspace.locator('details.notice');
    async function checkNotes() {
      const expected=(await result()).warnings;
      assert.ok(expected.length>0);
      assert.equal(await notes.count(),1);
      assert.equal(await notes.evaluate(el=>el.previousElementSibling?.id),'simple-settings');
      assert.deepEqual(await notes.locator('li').allTextContents(),expected);
      assert.equal(await notes.locator('li').first().isVisible(),false);
      const summary=notes.locator('summary');
      await summary.focus();await summary.press('Enter');
      assert.equal(await notes.locator('li').first().isVisible(),true);
      await summary.press('Enter');
      assert.equal(await notes.locator('li').first().isVisible(),false);
    }

    await openExample('hiv_monotherapy');
    assert.equal(await notes.count(),0);
    await edit(page.getByLabel('Cycle length (years)',{exact:true}),'0.5');
    await nav('results');await nav('build');await checkNotes();

    await openExample('migraine_tree');await checkNotes();
    await openExample('hiv_decision_markov');await checkNotes();
    await edit(page.getByLabel('Number of cycles',{exact:true}),'3');
    assert.equal(await notes.count(),0);
    let model=await project();
    assert.deepEqual(model.strategies.map(s=>s.tree.markovModel.settings.cycles),[3,3]);
    assert.equal(model.settings.cycles,3);
    await nav('results');
    assert.deepEqual((await result()).followUp.map(b=>b.end),[3,3]);
    const unequal=await page.evaluate(()=>{
      const m=ModelLab.getProject();m.strategies[0].tree.markovModel.settings.cycles=2;
      return ModelEngine.run(m);
    });
    assert.equal(unequal.valid,false);
    assert.match(unequal.errors.join(' '),/unequal follow-up.*year 2.*year 3/);
    const workbook=await page.evaluate(async()=>{
      const m=ModelLab.getProject(), file=await ModelExports.parametersWorkbook(m);
      const w=new ExcelJS.Workbook();await w.xlsx.load(file);
      const rows=w.getWorksheet('Settings').getRows(5,w.getWorksheet('Settings').rowCount-4);
      const cycles=rows.filter(row=>row.getCell(4).value==='Number of cycles');
      if(cycles.length!==1)throw Error('Expected a single shared cycle field');
      cycles[0].getCell(5).value=5;
      const imported=await ModelExports.importParametersWorkbook(await w.xlsx.writeBuffer());
      return ModelEngine.run(imported.project).followUp.map(b=>b.end);
    });
    assert.deepEqual(workbook,[5,5]);
    console.log('PASS shared clock, unequal-horizon guard and editable Excel duration');

    await openExample('hiv_decision_markov');
    const selector=page.locator('#simple-strategy');
    await selector.selectOption({index:1});
    async function schedule() {
      return page.evaluate(()=>{
        const m=ModelLab.getProject(), raw=m.strategies[1].tree.markovModel.strategies[0].cycleCost;
        const env=Object.fromEntries(m.parameters.map(p=>[p.name,p.value]));
        return [1,2,3,20].map(cycle=>ModelEngine.evaluateExpression(raw,{...env,cycle,t:cycle-1,dt:1}));
      });
    }
    const openSchedule=()=>page.getByRole('button',{name:'View schedule for Treatment cost per cycle while alive'}).click();
    assert.equal(await page.locator('[data-sm-field="cycleCost"]').getAttribute('readonly'),'');
    await openSchedule();
    const dialog=page.getByRole('dialog',{name:'Edit cycle schedule'});
    const values=dialog.locator('[data-value]');
    assert.match(await dialog.locator('option').first().innerText(),/1–2/);
    await values.fill('4365');await dialog.getByRole('button',{name:'Apply value'}).click();
    assert.deepEqual(await schedule(),[4365,4365,2278,2278]);
    await openSchedule();await dialog.locator('select').selectOption('all');await values.fill('100');
    await dialog.getByRole('button',{name:'Apply value'}).click();assert.deepEqual(await schedule(),[100,100,100,100]);
    await click('#simple-settings > summary');
    const discount=page.locator('[data-scope="settings"][data-field="discountCost"]').first();
    await edit(discount,'');await nav('results');assert.equal((await result()).valid,false);
    await nav('build');if(!(await discount.isVisible()))await click('#simple-settings > summary');
    assert.equal(await discount.inputValue(),'');await edit(discount,'0');await nav('results');assert.equal((await result()).valid,true);
    console.log('PASS explicit schedule edits and blank versus zero discount');

    await openExample('migraine_tree');
    const probability=page.locator('input[data-pw-field="prob"]').first();
    const retained=await probability.inputValue();await probability.fill('125');await nav('results');
    assert.match(await page.locator('#edit-feedback').innerText(),/125.*rejected/);
    assert.ok((await page.locator('#edit-feedback').innerText()).includes(retained));
    const dl=page.waitForEvent('download');await action('save');await dl;
    assert.match(await page.locator('#edit-feedback').innerText(),/125/);
    await action('dismiss-edit');assert.equal(await page.locator('#edit-feedback').innerText(),'');
    model=await project();
    delete model.strategies[0].tree.children[0].prob;
    const pending=page.waitForEvent('filechooser');await action('import');await(await pending).setFiles({name:'incomplete.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(model))});
    await page.getByRole('dialog',{name:'Open an unfinished model?'}).waitFor();
    await click('#open-json-draft');assert.equal((await project()).strategies[0].tree.children[0].prob,'');
    await nav('results');assert.equal((await result()).valid,false);
    await nav('build');
    const alert=workspace.getByRole('alert').filter({hasText:'Please check these model inputs'});
    assert.equal(await alert.isVisible(),true);
    assert.ok(await alert.evaluate(el=>Boolean(el.compareDocumentPosition(document.getElementById('student-pathways')) & Node.DOCUMENT_POSITION_FOLLOWING)));
    await checkNotes();
    await edit(page.locator('input[data-pw-field="prob"]').first(),retained);
    assert.equal(await alert.count(),0);assert.equal(await notes.count(),0);
    console.log('PASS notes follow settings and toggle in all three modes, while errors appear above the editor and stale notices clear on edit');
    console.log('PASS rejected edits survive navigation and save, incomplete JSON opens for repair');

    await openExample('procedure_follow_up');await nav('results');
    await page.getByRole('tab',{name:'Economic comparison',exact:true}).click();
    const labels=await page.locator('.chart-card').filter({has:page.getByRole('heading',{name:'Cost-effectiveness comparison',exact:true})}).locator('svg text').evaluateAll(els=>els.filter(e=>e.getAttribute('text-anchor')==='middle'&&e.getAttribute('fill')==='#597080').map(e=>e.textContent));
    assert.ok(labels.length>=3);assert.equal(new Set(labels).size,labels.length);
    await page.getByRole('tab',{name:'Patient counts',exact:true}).click();
    const card=page.locator('.patient-chart-grid .chart-card').first(), caption=await card.locator('.chart-note').innerText();
    const svg=page.waitForEvent('download');await card.locator('[data-download-svg]').click();
    assert.ok((await fs.readFile(await(await svg).path(),'utf8')).includes(caption));
    await action('export-menu');const xlsx=page.waitForEvent('download');await action('export-file-results');await(await xlsx).path();
    assert.equal(await page.locator('[role="tab"][aria-selected="true"]').innerText(),'Patient counts');
    assert.deepEqual(errors,[]);
    console.log('PASS distinct chart ticks, SVG branch caption and result tab retention after Excel export');
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
