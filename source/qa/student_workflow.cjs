/* Offline Chromium acceptance test. Usage:
   node qa/student_workflow.cjs assembled.html [output-directory]
   Set CHROME_PATH for another installed Chromium browser. Requires Playwright. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {inflateRawSync} = require('node:zlib');
const {chromium} = require('playwright');

const html = path.resolve(process.argv[2] || path.join(__dirname, '../../Health_Economics_ModelLab.html'));
const out = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), 'modellab-student-')));
fs.mkdirSync(out, {recursive:true});

// Inspect the files inside the actual browser download, independently of the app's writer.
function zipFiles(buffer) {
  const end = buffer.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));
  assert.ok(end >= 0, 'Missing ZIP directory');
  const files = new Map();
  let cursor = buffer.readUInt32LE(end+16);
  for (let i=0; i<buffer.readUInt16LE(end+10); i++) {
    assert.equal(buffer.readUInt32LE(cursor), 0x02014b50);
    const method = buffer.readUInt16LE(cursor+10);
    const nameLen = buffer.readUInt16LE(cursor+28);
    const name = buffer.toString('utf8',cursor+46,cursor+46+nameLen);
    const local = buffer.readUInt32LE(cursor+42);
    assert.equal(buffer.readUInt32LE(local), 0x04034b50);
    const start = local+30+buffer.readUInt16LE(local+26)+buffer.readUInt16LE(local+28);
    const bytes = buffer.subarray(start,start+buffer.readUInt32LE(cursor+20));
    assert.ok([0,8].includes(method));
    const unpacked = method===8 ? inflateRawSync(bytes) : bytes;
    assert.equal(unpacked.length,buffer.readUInt32LE(cursor+24));
    assert.ok(!files.has(name), 'Duplicate ZIP member '+name);
    files.set(name,unpacked);
    cursor += 46+nameLen+buffer.readUInt16LE(cursor+30)+buffer.readUInt16LE(cursor+32);
  }
  return files;
}

async function main() {
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH || undefined,
    channel:process.env.CHROME_PATH ? undefined : 'chrome'});
  try {
    const context = await browser.newContext({acceptDownloads:true, offline:true, viewport:{width:1280,height:800}});
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const runtimeErrors=[], external=[];
    page.on('pageerror',err=>runtimeErrors.push(err.message));
    page.on('request',req=>{if(/^https?:/.test(req.url())) external.push(req.url());});
    page.on('dialog',dlg=>dlg.accept());
    const action = name => page.locator('[data-action="'+name+'"]').first();
    const field = name => page.getByLabel(name,{exact:true});
    const project = () => page.evaluate(()=>ModelLab.getProject());
    const run = async () => {
      await action('run').click();
      const r=await page.evaluate(()=>ModelLab.getResult());
      assert.equal(r.valid,true,r.errors?.join(' '));
      return r;
    };
    async function enter(label,value) {
      const el=field(label);
      await el.fill(String(value)); await el.press('Tab');
    }
    async function download(button,filename) {
      const pending=page.waitForEvent('download');
      await button.click();
      const d=await pending;
      assert.equal(await d.failure(),null);
      const file=path.join(out,filename || d.suggestedFilename());
      await d.saveAs(file);
      return file;
    }
    async function openFile(file) {
      const chooser=page.waitForEvent('filechooser');
      await action('import').click();
      await (await chooser).setFiles(file);
      await page.waitForFunction(()=>!ModelLab.getState().ioBusy);
    }
    async function office(kind,filename) {
      await action('export-menu').click();
      return download(action('export-file-'+kind),filename);
    }

    await page.goto(pathToFileURL(html).href);
    await page.locator('#student-editor').waitFor();
    await action('new').click();
    for(const kind of ['tree','markov','hybrid']) assert.ok(await page.locator('[data-new-type="'+kind+'"]').isVisible());
    await action('new-comparison').click();
    const fresh=await project();
    assert.equal(fresh.settings.currency,'USD'); assert.deepEqual(fresh.parameters,[]);
    assert.equal(fresh.strategies.length,2);
    assert.equal(await page.getByRole('button',{name:'Parameters',exact:true}).count(),0);
    assert.equal(await page.getByText('Show formulas and details',{exact:true}).count(),0);
    await action('student-guide').click();
    assert.ok(await field('Strategy 1 name').isVisible());
    await action('next-student-step').click();
    assert.ok(await field('Starting cohort size').isVisible());
    await action('student-guide').click();
    await page.getByRole('button',{name:'Add state',exact:true}).click();
    assert.equal((await project()).states.length,fresh.states.length+1);
    await action('undo').click();
    assert.deepEqual((await project()).states,fresh.states);
    await action('run').click();
    assert.equal(await page.evaluate(()=>ModelLab.getResult().valid),false);
    assert.equal(await page.locator('[data-download-patient-charts]').count(),0);
    await page.getByRole('button',{name:'Build model',exact:true}).click();
    const strategies=['Usual care','Active treatment'];
    for(let i=0;i<2;i++) await enter('Strategy '+(i+1)+' name',strategies[i]);
    await enter('Number of cycles',1);
    await field('Cycle unit').selectOption('weeks');
    await enter('Cycle length',68);
    const names=fresh.states.map(s=>s.name), ids=fresh.states.map(s=>s.id);
    for(let i=0;i<2;i++) {
      const transition=(from,to)=>strategies[i]+': '+names[from]+' to '+names[to];
      await enter(transition(0,1),i===0?'0.10':'0.10 * 0.8');
      await enter(transition(0,2),'0.01');
      await enter(transition(1,0),'0');
      await enter(transition(1,2),'0.02');
    }
    const entered=await project();
    assert.equal(entered.settings.cycleLength,68/52);
    assert.equal(entered.strategies[1].transitions[ids[0]][ids[1]],'0.10 * 0.8');
    const expected=[[890,100,10],[910,80,10]];
    const result=await run();
    result.results.forEach((s,i)=>ids.forEach((id,j)=>assert.ok(Math.abs(s.trace[1].states[id]*1000-expected[i][j])<1e-9)));
    const panels=page.locator('.patient-counts');
    assert.equal(await panels.locator('.patient-count-table').count(),2);
    await page.setViewportSize({width:390,height:844});
    const viewport=await page.evaluate(()=>[document.documentElement.clientWidth,document.documentElement.scrollWidth]);
    assert.ok(viewport[1]<=viewport[0]+1,'Page overflows mobile viewport: '+viewport);
    await page.setViewportSize({width:1280,height:800});
    const groupFile=await download(page.locator('[data-download-patient-charts]'));
    const files=zipFiles(fs.readFileSync(groupFile));
    assert.equal(files.size,2);
    const svgButtons=panels.locator('[data-download-svg]');
    assert.equal(await svgButtons.count(),2);
    for(let i=0;i<2;i++) {
      const file=await download(svgButtons.nth(i),'single-'+i+'.svg');
      const svg=fs.readFileSync(file);
      assert.ok(svg.toString().includes(strategies[i]));
      assert.ok([...files.values()].some(bytes=>bytes.equals(svg)),'Bundled chart differs from its individual SVG');
    }
    console.log('PASS two independent transition tables, inline arithmetic, 68 weeks and both original SVG charts');

    const worksheet=await office('results','student-results.xlsx');
    const records=await page.evaluate(async base64=>{
      const book=new ExcelJS.Workbook();
      await book.xlsx.load(Uint8Array.from(atob(base64),s=>s.charCodeAt(0)));
      const rows=book.getWorksheet('Cohort by cycle').getSheetValues().filter(Boolean);
      const h=rows.findIndex(row=>row.includes('State count in original cohort'));
      if(h<0) throw Error('Missing cohort worksheet labels');
      return rows.slice(h+1).map(row=>Object.fromEntries(rows[h].slice(1).map((key,j)=>[key,row[j+1]])));
    },fs.readFileSync(worksheet,'base64'));
    for(let i=0;i<2;i++) for(let j=0;j<ids.length;j++) {
      const record=records.find(r=>r.Strategy===strategies[i] && r.Cycle===1 && r['State ID']===ids[j]);
      assert.ok(record); assert.ok(Math.abs(record['State count in original cohort']-expected[i][j])<1e-9);
    }
    const ppt=zipFiles(fs.readFileSync(await office('slides','student-results.pptx')));
    assert.ok(ppt.has('ppt/presentation.xml'));
    const slides=[...ppt].filter(([name])=>/^ppt\/slides\/slide\d+\.xml$/.test(name)).map(([,b])=>b.toString());
    assert.ok(slides.length>2);
    for(const s of strategies) assert.ok(slides.some(slide=>slide.includes(s)));
    const save=await download(action('save'),'student-project.json');
    await openFile(save); await page.locator('#student-editor').waitFor();
    assert.deepEqual((await project()).strategies,entered.strategies);
    assert.deepEqual((await run()).results,result.results);
    console.log('PASS exported workbook counts, readable PowerPoint package, JSON reimport and identical rerun');

    const legacy=path.resolve(__dirname,'../../examples/blank_hybrid.json');
    const original=JSON.parse(fs.readFileSync(legacy,'utf8'));
    const reference=await page.evaluate(p=>ModelEngine.run(p).results,original);
    await openFile(legacy); await page.locator('#student-pathways').waitFor();
    assert.deepEqual((await run()).results,reference);
    await page.getByRole('button',{name:'Build model',exact:true}).click();
    await page.locator('[data-build-tab="cohorts"]').click();
    const branch=original.strategies[0], states=branch.tree.markovModel.states;
    await enter(branch.name+': '+states[0].name+' to '+states[1].name,'0.16');
    const changed=await project();
    assert.deepEqual(changed.parameters,original.parameters);
    const row=changed.strategies[0].tree.markovModel.strategies[0].transitions[states[0].id];
    assert.equal(Number(row[states[1].id]),0.16);
    assert.deepEqual(changed.strategies[1].tree.markovModel.strategies[0].transitions,original.strategies[1].tree.markovModel.strategies[0].transitions);
    assert.ok((await run()).valid);
    console.log('PASS imported hybrid initially reproduces all results and editing detaches just one local value');
    assert.deepEqual(external,[]); assert.deepEqual(runtimeErrors,[]);
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
