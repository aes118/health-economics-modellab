/* Run: node source/qa/branch_capacity_browser.cjs [assembled HTML]
   Set CHROME_PATH to use an installed Chromium. Otherwise use Playwright's Chromium. */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const teachingExample = require('../../examples/symptom_follow_up_tree.json');

const html = path.resolve(process.argv[2] || path.join(__dirname, '../../Health_Economics_ModelLab.html'));
const width = 8192;
const finalId = 'outcome-' + width;
const projectName = 'Large teaching tree';

function makeProject() {
  const project = structuredClone(teachingExample);
  project.name = projectName;
  const root = project.strategies[0].tree;
  const exampleOutcome = root.children[0];
  root.children = Array.from({length:width}, (_, index) => ({
    ...exampleOutcome,
    id:'outcome-' + (index + 1),
    name:'Outcome ' + (index + 1),
    prob:1 / width,
    cost:index === width - 1 ? width : 0
  }));
  return project;
}

async function freshWorkspace(browser, errors) {
  const context = await browser.newContext({offline:true, acceptDownloads:true, viewport:{width:1360, height:850}});
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  page.on('dialog', dialog => dialog.accept());
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(pathToFileURL(html).href);
  await page.waitForFunction(() => !!window.ModelLab);
  assert.notEqual(await page.evaluate(() => ModelLab.getProject().name), projectName);
  return {context, page};
}

async function importFile(page, bytes, name) {
  const chooser = page.waitForEvent('filechooser');
  await page.locator('[data-action="import"]').first().click();
  await (await chooser).setFiles({name, mimeType:'application/json', buffer:bytes});
  await page.waitForFunction(expected => !ModelLab.getState().ioBusy &&
    ModelLab.getState().project.name === expected, projectName);
}

async function assertResults(page) {
  await page.locator('[data-action="run"]').first().click();
  await page.getByRole('tab',{name:'Pathways',exact:true}).click();
  await page.locator('[data-pathway-results]').waitFor();
  const result = await page.evaluate(() => {
    const run = ModelLab.getResult();
    const treatment = run.results[0];
    return {valid:run.valid, paths:treatment.paths.length, cost:treatment.cost, last:treatment.paths.at(-1).nodeId};
  });
  assert.deepEqual(result, {valid:true, paths:width, cost:2, last:finalId});
}

async function main() {
  const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_PATH || undefined});
  const errors = [];
  try {
    const first = await freshWorkspace(browser, errors);
    await importFile(first.page, Buffer.from(JSON.stringify(makeProject())), 'large-tree.json');
    await first.page.locator('[data-pw-node="' + finalId + '"]').click();
    assert.match(await first.page.locator('[data-pw-path]').innerText(), /Outcome 8192/);
    const costField = first.page.locator('[data-pw-owner="' + finalId + '"][data-pw-field="cost"]');
    await costField.fill(String(2 * width));
    await costField.press('Tab');
    await assertResults(first.page);
    console.log('PASS the final one of 8,192 outcome nodes can be selected, edited and included in the expected cost');

    const downloading = first.page.waitForEvent('download');
    await first.page.locator('[data-action="save"]').first().click();
    const download = await downloading;
    assert.equal(await download.failure(), null);
    const bytes = await fs.readFile(await download.path());
    await first.context.close();

    const reopened = await freshWorkspace(browser, errors);
    await importFile(reopened.page, bytes, 'reopened-tree.json');
    const saved = await reopened.page.evaluate(() => {
      const outcomes = ModelLab.getProject().strategies[0].tree.children;
      return {count:outcomes.length, last:outcomes.at(-1).id, cost:outcomes.at(-1).cost};
    });
    assert.deepEqual(saved, {count:width, last:finalId, cost:String(2 * width)});
    await assertResults(reopened.page);
    assert.deepEqual(errors, []);
    console.log('PASS a fresh browser context reopens the downloaded JSON with all outcomes and reproduces the edited result');
  } finally {
    await browser.close();
  }
}

main().catch(error => {console.error(error); process.exitCode = 1;});
