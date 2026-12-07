// Optional development dependency: jsdom. Usage: node import-check.cjs <HTML path>
const {JSDOM}=require('jsdom'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {TextEncoder,TextDecoder}=require('node:util');
const page=new JSDOM(fs.readFileSync(process.argv[2],'utf8'),{runScripts:'dangerously',pretendToBeVisual:true,url:'https://offline.test/',beforeParse(w){Object.assign(w,{TextEncoder,TextDecoder,confirm:()=>true,scrollTo:()=>{}});}});
const w=page.window,d=w.document;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function open(data){
 const input=d.getElementById('import-file');
 Object.defineProperty(input,'files',{configurable:true,value:[new w.File([data],'test.json',{type:'application/json'})]});
 input.dispatchEvent(new w.Event('change',{bubbles:true}));
 await wait(100);
}
(async()=>{
 await wait(50);
 const p=w.ModelTemplates.get('blank_markov_single');
 const from=p.states.find(state=>!state.death),dead=p.states.find(state=>state.death);
 p.settings.cycles=120;
 p.strategies[0].transitions[from.id]=Object.fromEntries(p.states.map(state=>[state.id,0]));
 p.strategies[0].transitions[from.id][from.id]='auto';
 p.strategies[0].transitions[from.id][dead.id]=0.02;
 await open(JSON.stringify(p));
 const get=()=>w.ModelLab.getResult().results[0].trace.at(-1).states[from.id];
 const base=get();assert(Math.abs(base-.98**120)<1e-10);
 await open('{bad');assert.equal(get(),base);assert(d.querySelector('[role="dialog"]').textContent.includes('Could not open model'));
 d.querySelector('[data-close-modal]').click();
 const bad=structuredClone(p);bad.strategies[0].transitions[from.id]={[from.id]:.9,[dead.id]:.8};
 await open(JSON.stringify(bad));assert(d.querySelector('#open-json-draft'));d.querySelector('[role="dialog"] [data-close-modal]').click();assert.equal(get(),base);
 delete p.strategies[0].transitions[from.id];
 await open(JSON.stringify(p));assert(d.querySelector('#open-json-draft'));assert.equal(get(),base);
 assert.match(d.querySelector('[role="dialog"]').textContent,/missing transition row for/);
 d.querySelector('#open-json-draft').click();assert.equal(w.ModelLab.getResult()?.valid??false,false);
 const nonlinear=w.ModelTemplates.get('blank_tree');
 nonlinear.parameters=[{name:'p',value:0,low:0,high:1}];
 nonlinear.strategies.forEach((s,i)=>{s.initialCost=i?'400*p*(1-p)':0;s.tree={id:'t',name:'End',type:'terminal',cost:0,effect:0,children:[]};});
 const ow=w.ModelEngine.oneway(nonlinear);assert(ow.valid);
 const panel=d.createElement('div');w.ModelCharts.renderSensitivity(nonlinear,ow,null,panel);
 assert.match(panel.textContent,/largest sampled INMB range/);
 const svg=panel.querySelector('svg');assert.match(svg.textContent,/Sampled INMB range/);assert([...svg.querySelectorAll('rect')].some(el=>el.getAttribute('height')==='14' && Number(el.getAttribute('width'))>100));
 console.log('PASS nonlinear tornado displays a nonzero bar.');
 console.log('PASS file control preserves current model and opens incomplete matrix only as a draft.');

})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>page.window.close());
