'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {createHash} = require('node:crypto');
const {chromium} = require('playwright');
const html = path.resolve(process.argv[2]);
const mode = process.argv[3];
const sha256 = 'eb2cdfcefbd1cbd773916584adf5492141b21e6200f36c3b3cd1abc9708d1388';

async function walk(browser, kind, folder) {
  let ctx, p;
  const issues = [], requests = [];
  async function open() {
    ctx=await browser.newContext({offline:true,acceptDownloads:true,viewport:{width:1366,height:768}});
    p=await ctx.newPage();p.setDefaultTimeout(5500);p.setDefaultNavigationTimeout(30000);
    p.on('pageerror',e=>issues.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
    p.on('dialog',d=>d.accept());
    await p.goto(pathToFileURL(html).href);
  }
  const btn=name=>p.getByRole('button',{name,exact:true});
  const label=name=>p.getByLabel(name,{exact:true});
  const text=()=>p.locator('body').innerText();
  const field=async (name,value)=>{const f=label(name);await f.fill(String(value));await f.press('Tab');};
  const summary=async name=>{const s=p.locator('summary').filter({hasText:name}).first();if(!await s.evaluate(x=>x.parentElement.open))await s.click();};
  const results=()=>p.locator('.main-nav').getByRole('button',{name:'Results',exact:true}).click();
  const build=()=>btn('Build model').click();
  const strategy=()=>label('Strategy');
  async function settings(name,cost) {
    await summary('Strategy settings');await field('Strategy name',name);await field('Initial strategy cost',cost);
  }
  async function start() {
    await btn('Start a model').click();
    const names={tree:/Decision treeFollow|Decision tree\s+Follow/,markov:/Markov model/,hybrid:/Decision tree \+ Markov/};
    await p.getByRole('dialog').getByRole('button',{name:names[kind]}).click();
    await field('Model name','Student exercise '+kind);
    if(kind!=='hybrid'){
      await results();console.log(kind,'Early validation:',(await text()).split('Please check these model inputs')[1]?.split('Resolve the input')[0].trim());
      await btn('Review model inputs').click();console.log(kind,'After Review model inputs focus:',await p.evaluate(()=>document.activeElement.getAttribute('aria-label')||document.activeElement.tagName));
    }
  }
  async function matrix(recover,years) {
    await field('State 1 state name','Recovering');await field('State 2 state name','Recovered');
    await field('Recovering cost per cycle (USD)',100);await field('Recovered cost per cycle (USD)',20);
    await field('Recovering utility',0.5);await field('Recovered utility',1);
    await field('Recovering to Recovered (%)',recover);await field('Recovering to Death (%)',0);
    await field('Recovered to Recovering (%)',0);await field('Recovered to Death (%)',0);await field('Number of cycles',years);
  }
  async function general() {
    await summary('Model settings');
    for(const n of ['Cohort size','Annual cost discount (%)','Annual outcome discount (%)']){
      const el=label(n);console.log(kind,n,'starter value',await el.inputValue());
      await field(n,n==='Cohort size'?1000:0);
    }
  }
  async function tree() {
    await settings('Usual care',0);await field('Probability (%) for Favourable outcome',50);
    await field('Cost for Favourable outcome',100);await field('QALYs for Favourable outcome',1);
    await btn('Add chance event').nth(1).click();
    await field('Chance event name','Rescue care');await field('Probability (%) for Outcome 1',25);await field('Cost for Outcome 1',400);await field('Branch name for Outcome 1','Hospital care');
    console.log('After rename, stale cost labels:',await label('Cost for Outcome 1').count(), 'updated:',await label('Cost for Hospital care').count());
    await strategy().selectOption({index:1});await settings('New care',30);
    await field('Probability (%) for Favourable outcome',80);await field('Cost for Favourable outcome',100);
    await field('QALYs for Favourable outcome',1);await field('Cost for Unfavourable outcome',100);
  }
  async function markov() {
    await settings('Usual care',0);await matrix(25,2);await results();
    console.log('One-strategy results:',(await text()).split('Model results').pop().slice(0,750));
    await build();await btn('Add strategy').click();await settings('New care',0);
    await field('Recovering to Recovered (%)',50);await field('Treatment cost per cycle while alive',30);
  }
  async function hybrid() {
    await settings('Usual care',50);await summary('Model settings');await btn('Full editor').click();
    await p.locator('select[data-scope="node"][data-field="type"]').selectOption('chance');
    await btn('Simple editor').click();await field('Chance event name','Eligible for follow-up?');
    await btn('Add branch').click();await btn('Add branch').click();
    await field('Probability (%) for Outcome 1',80);await field('Probability (%) for Outcome 2',20);
    await field('Branch name for Outcome 1','Enter follow-up');await field('Branch name for Outcome 2','Exit');
    await p.getByRole('button',{name:/^Enter follow-up.*Outcome/}).click();await btn('Add Markov cohort').click();await matrix(25,1);
    await strategy().selectOption({index:1});await summary('Strategy settings');await btn('Remove strategy').click();
    await btn('Add strategy').click();await settings('New care',70);
    await p.getByRole('button',{name:/^Eligible for follow-up.*Chance event/}).click();
    await field('Probability (%) for Enter follow-up',90);await field('Probability (%) for Exit',10);
  }
  async function check(extra) {
    await results();
    const ui=await text();
    if(!await p.getByRole('tab',{name:'Economic comparison'}).count())throw Error('Missing comparison: '+ui.slice(0,2400));
    if(!extra)console.log(kind,'economic',ui.split('Model results').pop().slice(0,2700));
    const expected={tree:[100,.5,130,.8,100],markov:[145,1.34375,160,1.625,53.333333333],hybrid:[114,.5,142,.5625,448]}[kind];
    async function exportCSV(table) {
      await btn('CSV tables').click();const dialog=p.getByRole('dialog');const tables=dialog.getByRole('combobox');
      if(table)await tables.selectOption({label:table});const download=p.waitForEvent('download');await btn('Download CSV').click();
      return (await fs.readFile(await(await download).path(),'utf8')).replace(/^\uFEFF/,'');
    }
    const csv=await exportCSV('CEA');
    if(!extra)console.log(kind,'CSV sample',csv.slice(0,950));
    function cells(line){return (line.match(/(?:^|,)(?:"(?:[^"]|"")*"|[^,]*)/g)||[]).map(x=>x.replace(/^,/,'').replace(/^"(.*)"$/,'$1').replace(/""/g,'"'));}
    const lines=csv.split(/\r?\n/);const idx=lines.findIndex(x=>cells(x).includes('incrementalNMB')&&cells(x).includes('cost'));assert.ok(idx>=0,'No economic CSV header');
    const cols=cells(lines[idx]);const rows=lines.slice(idx+1,idx+3).map(l=>Object.fromEntries(cells(l).map((v,i)=>[cols[i],v])));
    const near=(a,b)=>assert.ok(Math.abs(Number(a)-b)<1e-6,a+' versus '+b);
    [0,1].forEach(i=>{near(rows[i].cost,expected[i*2]);near(rows[i].effect,expected[i*2+1]);});
    near((Number(rows[1].cost)-Number(rows[0].cost))/(Number(rows[1].effect)-Number(rows[0].effect)),expected[4]);
    const icers=['$100.00 per additional QALY','$53.33 per additional QALY','$448.00 per additional QALY'];assert.ok(ui.includes(icers[['tree','markov','hybrid'].indexOf(kind)]),'Missing displayed ICER');
    if(extra)return;
    console.log(kind,'Result tabs:',await p.getByRole('tab').allTextContents());
    if(kind==='tree'){
      await p.getByRole('tab',{name:/Pathway/}).click();const s=await text();
      console.log(kind,'paths',s.split('Pathway accounting').pop().slice(0,1500));assert.match(s,/12\.5%|0\.125/);
    } else {
      await p.getByRole('tab',{name:'Patient counts'}).click();
      const panel=p.locator('.result-view:visible');console.log(kind,'patient charts', (await panel.innerText()).slice(0,1700));
      const down=panel.getByRole('button',{name:/SVG/});const alt=panel.locator('a[download$=".svg"]');
      const svgs=await down.count()||await alt.count();console.log(kind,'SVG buttons',svgs);
      assert.equal(svgs,2);const buttons=await down.count()?down:alt;
      for(const [i,arm] of ['Usual care','New care'].entries()){const ds=p.waitForEvent('download');await buttons.nth(i).click();const svg=await fs.readFile(await(await ds).path(),'utf8');assert.match(svg,/<svg/);assert.ok(svg.includes(arm));}
      const dz=p.waitForEvent('download');await panel.getByRole('button',{name:/Download both charts/}).click();const zip=await fs.readFile(await(await dz).path());
      let offset=zip.readUInt32LE(zip.lastIndexOf(Buffer.from([80,75,5,6]))+16);const chartNames=[];
      while(zip.readUInt32LE(offset)===0x02014b50){const length=zip.readUInt16LE(offset+28);chartNames.push(zip.toString('utf8',offset+46,offset+46+length));offset+=46+length+zip.readUInt16LE(offset+30)+zip.readUInt16LE(offset+32);}
      assert.equal(new Set(chartNames.filter(n=>/\.svg$/i.test(n))).size,2);console.log('Downloaded both SVGs and ZIP:',chartNames);
      await btn('CSV tables').click();const dlg=p.getByRole('dialog');const csvNames=await dlg.locator('option').allTextContents();await btn('Cancel').click();
      const trace=csvNames.filter(n=>/Cohort -|Cohort trace|Cohort membership|branch cohort/i.test(n));console.log('Available CSVs:',csvNames);
      assert.equal(trace.length,2);
      for(const [i,name] of trace.entries()){
        const traces=await exportCSV(name); const lines=traces.trim().split(/\r?\n/);
        const header=cells(lines[0]);const last=cells(lines.at(-1)); const value=key=>last[header.indexOf(key)];
        near(value('expectedCount.state2'),(kind==='hybrid'?[200,225]:[437.5,750])[i]);
        if(kind==='hybrid')near(value('expectedEntrants'),[800,900][i]);
        console.log(name,traces.slice(0,1600));
      }
    
    }
    console.log('PASS',kind,'hand check',expected);
  }
  try{
    await open();await start();await general();await ({tree,markov,hybrid}[kind])();await check(false);
    const saved=p.waitForEvent('download');await btn('Save model JSON').click();
    const file=path.join(folder,kind+'.json');await(await saved).saveAs(file);await ctx.close();
    await open();const picker=p.waitForEvent('filechooser');await btn('Open model').click();await(await picker).setFiles(file);
    await label('Model name').waitFor();await p.waitForFunction(k=>document.querySelector('[aria-label="Model name"]').value==='Student exercise '+k,kind);await check(true);
    assert.deepEqual(issues,[]);assert.deepEqual(requests,[]);console.log('PASS',kind,'clean-profile JSON reopen, offline');
  }catch(e){if(p)console.error('Current screen', (await text()).slice(0,3600));throw e;}
  finally{if(ctx)await ctx.close();}
}
(async()=>{assert.equal(createHash('sha256').update(await fs.readFile(html)).digest('hex'),sha256);
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'modellab-student-'));const b=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 try{console.log('Platform',os.platform(),os.arch(),'Chrome',b.version(),'App',sha256);for(const k of mode?[mode]:['tree','markov','hybrid'])await walk(b,k,folder);}
 finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
