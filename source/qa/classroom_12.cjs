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
    const cycleTab=page.getByRole('tab',{name:'Patients, costs and utilities',exact:true});
    await cycleTab.click();
    const card=page.locator('.patient-chart-grid .chart-card').first(), caption=await card.locator('.chart-note').innerText();
    const svg=page.waitForEvent('download');await card.locator('[data-download-svg]').click();
    assert.ok((await fs.readFile(await(await svg).path(),'utf8')).includes(caption));
    await action('export-menu');const xlsx=page.waitForEvent('download');await action('export-file-results');await(await xlsx).path();
    assert.equal(await cycleTab.getAttribute('aria-selected'),'true');
    console.log('PASS distinct chart ticks, SVG branch caption and result tab retention after Excel export');

    await openExample('recovery_markov');
    const entry=page.getByLabel(/One-off entry cost per patient/);
    await edit(entry,'50');await nav('results');await cycleTab.click();
    const table=page.locator('.patient-count-table').first();
    const cells=async index=>(await table.locator('tbody tr').nth(index).locator('th,td').allTextContents())
      .map(value=>value.trim().replace(/,/g,''));
    const zero=await cells(0);
    assert.deepEqual(zero.slice(2,5).map(Number),[1000,0,0]);
    assert.match(zero[5],/^[—–-]$/);
    assert.deepEqual(zero.slice(6).map(Number),[50,0,50000,0]);
    assert.deepEqual((await cells(1)).slice(2).map(Number),[700,250,50,.68,750,.68,750000,680]);
    assert.deepEqual((await cells(2)).slice(2).map(Number),[490,420,90,.6965,574,.6965,574000,696.5]);
    const totals=(await result()).results[0];
    assert.equal(totals.cost,50+750+574);
    assert.ok(Math.abs(totals.qalys-(.68+.6965))<1e-10);
    await action('export');
    await page.locator('#export-table').selectOption({label:'Cohort - Follow-up care'});
    const download=page.waitForEvent('download');await click('#download-csv');
    const csv=(await fs.readFile(await(await download).path(),'utf8')).trim().split(/\r?\n/).map(row=>row.split(','));
    const metrics=['meanUtility','discountedCostPerEntrant','discountedQalysPerEntrant','discountedCohortCost','discountedCohortQalys'];
    const near=(actual,expected,tolerance=1e-7)=>assert.ok(Math.abs(actual-expected)<=tolerance,actual+' differs from '+expected);
    const data=metrics.map(key=>{const i=csv[0].indexOf(key);assert.ok(i>=0,key);return csv[2][i];});
    [.68,750,.68,750000,680].forEach((value,i)=>near(Number(data[i]),value));
    assert.equal(csv[1][csv[0].indexOf('meanUtility')],'');

    await page.evaluate(()=>{
      const m=ModelTemplates.get('procedure_follow_up');
      Object.assign(m.settings,{cycleLength:.5,discountCost:.21,discountEffect:.44,outcome:'lifeYears',timing:'half'});
      for(const s of m.strategies){
        const n=s.tree.children.find(child=>child.type==='markov');
        n.time='1';n.markovModel.strategies[0].initialCost='50';
        Object.assign(n.markovModel.settings,m.settings);
      }
      ModelLab.setProject(m);
    });
    await nav('results');await cycleTab.click();
    const branchZero=await cells(0),branchCycle=await cells(1);
    assert.deepEqual(branchZero.slice(6).map(Number),[50,0,47500,0]);
    assert.deepEqual(branchCycle.slice(2,5).map(Number),[665,237.5,47.5]);
    const cost=437.5/1.1, qaly=.665*.5/1.2;
    const expected=[.665,cost,qaly,950*cost,950*qaly];
    branchCycle.slice(5).forEach((value,i)=>near(Number(value),expected[i],.005));
    const exported=await page.evaluate(async()=>{
      const model=ModelLab.getProject(), result=ModelLab.getResult(), tables=ModelCharts.tableRows(model,result);
      const trace=Object.entries(tables).find(([name])=>name.startsWith('Markov cohort -'))[1];
      const book=new ExcelJS.Workbook();await book.xlsx.load(await ModelExports.resultsWorkbook(model,result,{}));
      const sheet=book.getWorksheet('Cycle rewards'), headers=sheet.getRow(4).values;
      const cell=key=>sheet.getRow(6).getCell(headers.indexOf(key)).value;
      return {csv:trace[1],excel:['Mean utility per entrant','Cost per entrant (USD, entry PV)','QALYs per entrant (entry PV)','Cohort cost (USD, entry PV)','Cohort QALYs (entry PV)'].map(cell)};
    });
    expected.forEach((value,i)=>{near(exported.excel[i],value);near(exported.csv[metrics[i]],value);});
    assert.deepEqual(errors,[]);
    console.log('PASS entry costs, patient counts, cycle costs, utility and QALYs in the user interface, CSV and Excel, including a delayed branch with half-year cycles and distinct discount rates');
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
