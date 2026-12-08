/* Run with Playwright and a local Chrome installation. Pass the assembled HTML. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function main() {
  const filename=path.resolve(process.argv[2] || path.join(__dirname,'../deliverables/Health_Economics_ModelLab.html'));
  const chrome=process.env.CHROME_PATH || (process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined);
  const browser=await chromium.launch({headless:true,executablePath:chrome});
  try {
    const context=await browser.newContext({offline:true,acceptDownloads:true});
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>d.accept());
    await page.goto(pathToFileURL(filename).href);
    await page.waitForSelector('.project-title');
    await page.locator('#simple-settings > summary').click();
    await page.locator('[data-action="switch-editor"]').click();
    const project=()=>page.evaluate(()=>ModelLab.getProject());
    const act=name=>page.locator('[data-action="'+name+'"]').first();
    const tab=name=>page.locator('.main-nav [data-tab="'+name+'"]');
    const load=async id=>page.evaluate(id=>ModelLab.setProject(ModelTemplates.get(id)),id);
    const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' differs from '+b);

    await page.locator('.project-title').fill('Keyboard save – trial α');
    const downloaded=page.waitForEvent('download');
    await page.keyboard.press('Control+s');
    const file=await downloaded;
    assert.equal(JSON.parse(fs.readFileSync(await file.path(),'utf8')).name,'Keyboard save – trial α');
    console.log('PASS keyboard JSON save captures the focused editor');

    await load('migraine_tree');
    await page.locator('[data-build-tab="parameters"]').click();
    const first=page.locator('[data-scope="parameter"][data-field="value"]').first();
    await first.fill('0.6');
    await act('run').click();
    assert.equal(await tab('results').getAttribute('aria-current'),'page');
    const ev=await page.evaluate(()=>ModelLab.getResult());
    assert(ev.valid);
    near(ev.results[0].effect,0.6*(0.594+0.406*0.9)+0.4*(-0.3*0.92+0.08*(0.998*0.1-0.002*0.3)));
    await tab('build').click();
    await first.fill('0.59');await first.press('Tab');
    await page.waitForFunction(()=>document.activeElement?.dataset.field==='low');
    await page.keyboard.type('0.3');await page.keyboard.press('Tab');
    await page.waitForFunction(()=>ModelLab.getProject().parameters[0].low===0.3);
    console.log('PASS direct grid commits before Run and keeps keyboard entry on the next field');

    await page.evaluate(()=>{
      const p=ModelTemplates.get('blank_tree');
      const first=p.strategies[0].tree.children[0];
      Object.assign(first,{cost:'50',effect:'0',payoffMode:'utility',utility:'0.7',years:'2',time:'1'});
      p.strategies[1].initialCost='32';p.analysis={customField:{source:'future-compatible'}};
      ModelLab.setProject(p);
    });
    const old=await project();
    const before=await page.evaluate(()=>ModelLab.getResult().results[0]);
    await page.locator('#node-picker').selectOption(old.strategies[0].tree.children[0].id);
    await act('split-terminal').click();
    const split=await project();
    const event=split.strategies[0].tree.children[0];
    assert.equal(event.cost,'0');assert.equal(event.effect,'0');
    assert.deepEqual(event.children.map(x=>[x.cost,x.utility,x.years,x.time]),[['50','0.7','2','1'],['50','0.7','2','1']]);
    await act('run').click();
    const after=await page.evaluate(()=>ModelLab.getResult().results[0]);
    near(before.cost,after.cost);near(before.effect,after.effect);
    await tab('build').click();
    await act('copy-tree').click();await page.locator('#apply-tree-copy').click();
    const cp=await project();
    assert.equal(cp.strategies[1].initialCost,'32');
    assert.equal(cp.strategies[1].name,old.strategies[1].name);
    assert.notEqual(cp.strategies[1].tree.id,cp.strategies[0].tree.id);
    assert.deepEqual(cp.analysis.customField,{source:'future-compatible'});
    assert.equal(cp.strategies[1].tree.children[0].children.length,2);
    await act('undo').click();assert.deepEqual((await project()).strategies[1].tree,old.strategies[1].tree);
    await act('redo').click();assert.deepEqual((await project()).strategies[1].tree,cp.strategies[1].tree);
    console.log('PASS splitting a utility-based terminal and copying a comparison arm preserve intended costs, timing, IDs and Undo/Redo');

    const invalid=structuredClone(cp);invalid.name='Unfinished probability row';invalid.strategies[0].tree.children[0].prob='1.4';
    const importJSON=async obj=>page.locator('#import-file').setInputFiles({name:'draft.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(obj))});
    await importJSON(invalid);await page.waitForSelector('#open-json-draft');
    assert.equal((await project()).name,cp.name);
    await page.locator('[role="dialog"] [data-close-modal]').last().click();
    assert.equal((await project()).name,cp.name);
    await importJSON(invalid);await page.locator('#open-json-draft').click();
    assert.equal((await project()).name,invalid.name);
    assert.equal(await page.evaluate(()=>ModelLab.getResult().valid),false);
    await act('new').click();await act('restore-workspace').click();
    assert.equal((await project()).name,cp.name);
    console.log('PASS invalid JSON draft review, cancellation, explicit repair mode and restoration');

    await load('hiv_decision_markov');await tab('sensitivity').click();
    const iterations=page.locator('#psa-iterations');
    await iterations.fill('12');await iterations.press('Tab');
    await act('psa').click();await page.waitForFunction(()=>ModelLab.getState().psa?.valid===true);
    await page.locator('#psa-seed').fill('540');await page.locator('#psa-seed').press('Tab');
    assert.equal(await page.evaluate(()=>ModelLab.getState().psa),null);
    assert.equal((await project()).analysis.seed,540);
    await act('owsa').click();assert.equal(await page.evaluate(()=>ModelLab.getState().owsa.valid),true);
    await page.locator('[data-sensitive-param]').first().uncheck();
    assert.equal(await page.evaluate(()=>ModelLab.getState().owsa),null);
    assert.deepEqual(errors,[]);
    console.log('PASS changed PSA settings and one-way selections remove obsolete analysis snapshots');
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
