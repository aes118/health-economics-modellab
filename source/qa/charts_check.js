const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const {JSDOM} = require('./node_modules/jsdom');
const sharp = require('sharp');
const root = path.resolve(__dirname, '..');
const dom = new JSDOM('<!doctype html><body><div id="diagram"></div><div id="results"></div><div id="sens"></div></body>', {runScripts:'outside-only'});
const ctx=dom.getInternalVMContext(),w=dom.window;
for(const name of ['engine.js','templates.js','charts.js'])vm.runInContext(fs.readFileSync(path.join(root,'src',name),'utf8'),ctx,{filename:name});
const {ModelEngine:E,ModelTemplates:T,ModelCharts:C}=w;
const R=w.document.querySelector('#results'),D=w.document.querySelector('#diagram'),S=w.document.querySelector('#sens');
let checks=0;
function check(condition,message){assert(condition,message);checks++;}
async function saveSVG(svg,name){
  const source=new w.XMLSerializer().serializeToString(svg);
  check(!/\b(?:NaN|Infinity)\b/.test(source),name+' contains no invalid coordinates');
  fs.writeFileSync(path.join(__dirname,name+'.svg'),source);
  await sharp(Buffer.from(source)).resize({width:800}).png().toFile(path.join(__dirname,name+'.png'));
}
async function main(){
  for(const project of T.all()){
    const r=E.run(project);check(r.valid,project.id+' engine valid');
    C.renderResults(project,r,R);
    check(R.querySelectorAll('svg').length>=4,project.id+' result charts');
    check(R.textContent.includes(project.strategies.length>1?'Efficient frontier':'Expected outcomes'),project.id+' appropriate result table');
    check(!R.querySelector('script'),project.id+' no injected scripts');
    for(const svg of R.querySelectorAll('svg')){
      check(svg.querySelector('title')&&svg.querySelector('desc'),project.id+' accessible SVG');
      check(!/\b(?:NaN|Infinity)\b/.test(svg.outerHTML),project.id+' finite geometry');
    }
    const tables=C.tableRows(project,r);
    check(tables[project.strategies.length>1?'CEA':'Expected outcomes'].length===project.strategies.length,'total outcomes export every strategy');
    check(Object.values(tables).every(rows=>rows.every(row=>Object.values(row).every(v=>v===null||typeof v!=='object'))),'exports have scalar values');
    C.renderDiagram(project,project.strategies[0],D,{onSelectNode:id=>w.lastSelected=id});
    check(D.querySelector('svg'),'diagram exists');
    if(project.type==='tree'){
      const node=D.querySelector('[data-node-id]');node.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
      check(w.lastSelected===node.dataset.nodeId,'diagram click id');
      node.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
      check(w.lastSelected===node.dataset.nodeId,'diagram keyboard id');
    }
    if(project.id==='hiv_markov'){
      await saveSVG(D.querySelector('svg'),'markov_diagram');
      for(const [index,name] of [[0,'cea_plot'],[1,'nmb_plot'],[2,'survival_plot'],[8,'state_plot'],[9,'cohort_plot']])await saveSVG(R.querySelectorAll('svg')[index],name);
      const ow=E.oneway(project,{targetId:project.strategies[1].id,comparatorId:project.strategies[0].id,parameterNames:['rr','lam_cost'],points:7});
      const psa=await E.psa(project,{targetId:project.strategies[1].id,comparatorId:project.strategies[0].id,iterations:60,seed:9});
      check(ow.valid&&psa.valid,'sensitivity calculations valid');
      C.renderSensitivity(project,ow,psa,S);
      check(S.querySelectorAll('svg').length===4,'all sensitivity charts');
      for(const [index,name] of [[0,'tornado_plot'],[1,'parameter_plot'],[2,'psa_plot'],[3,'ceac_plot']])await saveSVG(S.querySelectorAll('svg')[index],name);
      const selector=S.querySelector('[data-sensitivity-curve]');selector.value='lam_cost';selector.dispatchEvent(new w.Event('change'));
      check(S.querySelector('[data-curve-output]').textContent.includes('lam_cost'),'parameter switch updates chart');
      check(!S.querySelector('[data-curve-output]').innerHTML.includes('NaN'),'curve finite after switch');
    }
    if(project.id==='diagnostic_tree'){
      C.renderDiagram(project,project.strategies[1],D,{selectedNodeId:project.strategies[1].tree.id});
      await saveSVG(D.querySelector('svg'),'tree_diagram');
    }
  }
  const unsafe=T.all()[0];unsafe.strategies[0].name='<img src=x onerror=alert(1)>';unsafe.states[0].name='A & B <state>';
  C.renderResults(unsafe,E.run(unsafe),R);C.renderDiagram(unsafe,unsafe.strategies[0],D);
  check(!R.querySelector('img')&&!D.querySelector('state'),'model labels are escaped');
  check(R.textContent.includes('<img src=x onerror=alert(1)>'),'unsafe string remains literal');
  const duplicated=T.all()[0];duplicated.strategies[1].name=duplicated.strategies[0].name;
  const duplicateTables=C.tableRows(duplicated,E.run(duplicated));
  check(Object.keys(duplicateTables).filter(key=>key.startsWith('Cohort - ')).length===2,'duplicate strategy names retain both cohort exports');
  check(Object.keys(duplicateTables).filter(key=>key.startsWith('Cycle rewards - ')).length===2,'duplicate strategy names retain both reward exports');
  let downloads=0,downloadSource='';
  w.Blob=class {constructor(parts){downloadSource=parts.join('');}};
  w.URL.createObjectURL=()=>{downloads++;return 'blob:test'};w.URL.revokeObjectURL=()=>{};
  w.HTMLAnchorElement.prototype.click=function(){};
  S.querySelector('[data-curve-output] [data-download-svg]').click();
  check(downloads===1,'download listener fires exactly once');
  check(downloadSource.includes('translate(0 42)')&&downloadSource.includes('font-size="16"'),'export includes visible heading');
  const exported=new w.DOMParser().parseFromString(downloadSource,'image/svg+xml');
  check(!exported.querySelector('parsererror'),'export is standalone valid SVG XML');
  C.renderResults(unsafe,{valid:false,errors:['<b>invalid</b>'],warnings:[]},R);
  check(R.querySelector('[role=alert]')&&!R.querySelector('b'),'errors safe and visible');
  const files=['cea_plot','nmb_plot','survival_plot','cohort_plot','tornado_plot','psa_plot','ceac_plot','markov_diagram'];
  const panels=await Promise.all(files.map(async(name,i)=>({input:await sharp(path.join(__dirname,name+'.png')).resize({width:800,height:510,fit:'contain',background:'#ffffff'}).toBuffer(),left:(i%2)*800,top:Math.floor(i/2)*510})));
  await sharp({create:{width:1600,height:2040,channels:3,background:'#dbe6ea'}}).composite(panels).png().toFile(path.join(__dirname,'charts_collage.png'));
  console.log(JSON.stringify({checks,templates:T.all().length,output:path.join(__dirname,'charts_collage.png')}));
}
main().catch(error=>{console.error(error);process.exitCode=1});
