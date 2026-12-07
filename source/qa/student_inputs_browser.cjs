/* Optional browser QA. Run after build.py with Playwright and Chromium available.
   node qa/student_inputs_browser.cjs [path-to-delivered-HTML] */
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const file = path.resolve(process.argv[2] || path.join(__dirname,'../deliverables/Health_Economics_ModelLab.html'));

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE_PATH,headless:true});
  try {
    const context = await browser.newContext({viewport:{width:1280,height:800},offline:true});
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror',err => errors.push(err.message));
    page.on('dialog',dialog => dialog.accept());
    await page.goto(pathToFileURL(file).href);
    await page.locator('[data-action="switch-editor"]').click();
    const wizard = page.locator('#wizard-root');
    const action = (name) => wizard.locator('[data-wizard-action="'+name+'"]').first();
    const control = (kind,field,id) => wizard.locator('[data-wizard-kind="'+kind+'"][data-wizard-field="'+field+'"]'+(id?'[data-wizard-id="'+id+'"]':''));
    async function enter(input,value) { await input.fill(String(value)); await input.press('Tab'); }
    const draft = () => page.evaluate(() => ModelWizard.getDraft());
    async function newGuided(type) {
      // These legacy fixtures contain the shared parameter and nonzero values under test.
      const fixture={tree:'blank_tree',markov:'blank_markov_single',hybrid:'blank_hybrid'}[type];
      const chooser=page.waitForEvent('filechooser');
      await page.locator('[data-action="import"]').first().click();
      await (await chooser).setFiles(path.resolve(__dirname,'../../examples/'+fixture+'.json'));
      await page.waitForFunction(()=>!ModelLab.getState().ioBusy);
      await page.locator('[data-action="wizard"]').first().click();
    }
    async function paste(input,value) {
      await input.focus();
      await input.evaluate((el,raw) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData('text/plain',raw);
        el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}));
      },value);
    }

    // Use the untouched starter and the standard UI, including its linked inputs.
    await newGuided('tree');
    await enter(control('project','name'),'Migraine browser exercise');
    await enter(control('settings','currency'),'Cost units');
    await control('settings','outcome').selectOption('custom');
    await enter(control('strategy-name','name','comparator'),'Sumatriptan');
    await enter(control('strategy-name','name','intervention'),'Caffeine/ergotamine');
    await action('next').click();
    assert.equal(await wizard.locator('option[value=markov]').count(),0);
    const tree = (await draft()).strategies[0].tree;
    async function split(id,name,first,second) {
      await enter(control('node','name',id),name);
      await control('node','type',id).selectOption('chance');
      await wizard.locator('.wz-path-button[data-wizard-id="'+id+'"]').click();
      const model = await draft();
      function find(n) { if (n.id === id) return n; return n.children.map(find).find(Boolean); }
      const node = find(model.strategies[0].tree);
      await enter(control('node','name',node.children[0].id),first);
      await enter(control('node','name',node.children[1].id),second);
      assert((await wizard.locator('.wz-path-navigation').innerText()).includes(second));
      return node.children[1].id;
    }
    await split(tree.children[0].id,'Relief','No recurrence','Recurrence');
    await wizard.locator('.wz-path-button[data-wizard-id="'+tree.id+'"]').click();
    const er = await split(tree.children[1].id,'No relief','Endures attack','ER');
    await split(er,'ER','Relief after ER','Hospitalisation');
    await wizard.getByText('Reuse this pathway for another strategy').click();
    await action('copy-tree').click();
    await action('all-inputs').click();
    const inputs = wizard.locator('.model-inputs');
    for (const [strategy,probs,payoffs] of [
      ['comparator','.558\nauto\n.594\nauto\n.92\nauto\n.998\nauto','16.1\t1\n32.2\t.9\n16.1\t-.3\n79.26\t.1\n1172\t-.3'],
      ['intervention','.379\nauto\n.703\nauto\n.92\nauto\n.998\nauto','1.32\t1\n2.64\t.9\n1.32\t-.3\n64.45\t.1\n1157\t-.3']
    ]) {
      await inputs.locator('[data-mi-strategy]').selectOption(strategy);
      const first = inputs.locator('.mi-probabilities input').first();
      const before = JSON.stringify(await draft());
      await paste(first,probs);
      assert.equal(JSON.stringify(await draft()),before);
      assert.match(await inputs.locator('.mi-entry-message').first().innerText(),/shared parameter/);
      await inputs.locator('.mi-probabilities [data-mi-link]').first().click();
      await inputs.getByRole('button',{name:'Use a separate value here'}).first().click();
      await paste(first,probs);
      const rewards = inputs.locator('.mi-payoff-table input').first();
      await paste(rewards,payoffs);
      const after = JSON.stringify(await draft());
      await paste(rewards,'100\t1\n200\tinvalid');
      assert.equal(JSON.stringify(await draft()),after,'Invalid cell must roll back whole block');
      assert.match(await inputs.locator('.mi-entry-message').last().innerText(),/Paste cancelled/);
      await rewards.focus();
      await rewards.press('Enter');
      assert((await page.locator(':focus').getAttribute('aria-label')).includes('Recurrence'));
      await page.locator(':focus').press('Shift+Enter');
      assert((await page.locator(':focus').getAttribute('aria-label')).includes('No recurrence'));
    }
    await enter(inputs.locator('[data-mi-path]').filter({}).and(inputs.getByRole('textbox',{name:/Willingness to pay/})),0);
    await action('review-inputs').click();
    assert.equal(await page.evaluate(() => ModelWizard.getStep()),5);
    await action('back').click();
    assert.equal(await page.evaluate(() => ModelWizard.getStep()),2);
    await action('review-inputs').click();
    await action('finish-run').click();
    const results = await page.evaluate(() => ModelLab.getResult().results);
    for (const [i,[cost,effect]] of [[22.0580389728,.416860912],[4.713437328,.201275956]].entries()) {
      assert.equal(results[i].paths.length,5);
      assert(Math.abs(results[i].paths.reduce((sum,p) => sum+p.probability,0)-1)<1e-10);
      assert(Math.abs(results[i].cost-cost)<1e-8);
      assert(Math.abs(results[i].effect-effect)<1e-8);
    }
    console.log('PASS complete blank migraine workflow, separate linked values, protected and atomic paste, keyboard entry and 10 path totals');

    await page.locator('[data-tab="build"]').first().click();
    await page.locator('[data-build-tab="inputs"]').first().click();
    const original = await page.evaluate(() => JSON.stringify(ModelLab.getProject()));
    await paste(page.locator('#model-input-tables .mi-payoff-table input').first(),'101\t.8\n102\t.7');
    const pasted = await page.evaluate(() => JSON.stringify(ModelLab.getProject()));
    assert.notEqual(pasted,original);
    await page.locator('[data-action="undo"]').first().click();
    assert.equal(await page.evaluate(() => JSON.stringify(ModelLab.getProject())),original);
    await page.locator('[data-action="redo"]').first().click();
    assert.equal(await page.evaluate(() => JSON.stringify(ModelLab.getProject())),pasted);
    console.log('PASS direct editor treats a multi-row, multi-column paste as one Undo/Redo');

    await newGuided('markov');
    await action('next').click();
    await action('all-inputs').click();
    const years = wizard.getByRole('textbox',{name:/Years per cycle/});
    await enter(years,.25);
    const markov = await draft(), duration = markov.settings.cycles*.25;
    assert((await wizard.locator('.mi-time-note').textContent()).includes(duration+' years'));
    const transition = wizard.locator('.mi-matrix tr').nth(1).locator('input').first();
    await enter(transition,'1.1');
    await wizard.getByRole('button',{name:'Go to first issue'}).click();
    assert(await page.locator(':focus').evaluate(el=>!!el.closest('.mi-matrix')));
    await action('review-inputs').click();
    assert.equal(await page.evaluate(() => ModelWizard.getStep()),2);
    await enter(transition,'auto');
    await action('review-inputs').click();
    await action('finish-run').click();
    assert.equal(await page.evaluate(() => ModelLab.getResult().results.length),1);
    console.log('PASS standalone Markov interval, error navigation, invalid row recovery, one cohort');

    await newGuided('hybrid');
    assert.equal(await control('settings','outcome').locator('option[value=custom]').count(),0);
    await action('next').click();
    const parent = await draft();
    await action('edit-markov').click();
    await action('next').click();
    const firstState = (await draft()).states[0].id;
    await enter(control('state','name',firstState),'New temporary name');
    await action('cancel').click();
    assert.deepEqual(await draft(),parent);
    await action('edit-markov').click();
    await action('next').click();
    await enter(control('state','name',firstState),'Persistent state name');
    await action('all-inputs').click();
    await action('review-inputs').click();
    await action('finish-run').click();
    assert.equal((await draft()).strategies[0].tree.markovModel.states[0].name,'Persistent state name');
    await action('all-inputs').click();
    await action('review-inputs').click();
    await action('finish-run').click();
    assert.equal(await page.evaluate(() => ModelLab.getResult().results.length),2);
    console.log('PASS new combined workflow, nested Cancel/Apply, both strategies retained');
    assert.deepEqual(errors,[]);
    await context.close();
  } finally { await browser.close(); }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
