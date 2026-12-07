/* Focused Office export tests. Run with: node model_lab/qa/export_roundtrip.cjs */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {TextEncoder, TextDecoder} = require('node:util');
const ExcelJS = require('exceljs');
global.ExcelJS = ExcelJS;
global.pptxgen = require('pptxgenjs');
require('../src/engine.js');
require('../src/templates.js');
require('../src/legal.js');
require('../src/exports.js');
const clone = x => JSON.parse(JSON.stringify(x));
const log = [];
const pass = x => { log.push(x); console.log('PASS', x); };
async function load(bytes) { const w = new ExcelJS.Workbook(); await w.xlsx.load(bytes); return w; }
async function changed(bytes, edit) { const w = await load(bytes); edit(w); return new Uint8Array(await w.xlsx.writeBuffer()); }
function rowByKey(w, key) { for (const s of w.worksheets) for (let i=5;i<=s.rowCount;i++) if (s.getCell(i,1).value===key) return s.getRow(i); throw new Error('Input not found: '+key); }
async function rejects(bytes, edit, pattern) { const altered = await changed(bytes, edit); await assert.rejects(ModelExports.importParametersWorkbook(altered), pattern); }
async function browserBundleCheck() {
  // VM has no CommonJS module system; these are the same browser bundles in the HTML.
  // Disallow dynamic string code to match CSP script-src without unsafe-eval.
  const sandbox = {console, TextEncoder, TextDecoder, setTimeout, clearTimeout, setImmediate, clearImmediate, Promise, Blob, atob, btoa};
  sandbox.window=sandbox; sandbox.self=sandbox; sandbox.globalThis=sandbox;
  const context = vm.createContext(sandbox,{codeGeneration:{strings:false,wasm:false}});
  for (const f of ['vendor/exceljs.min.js','vendor/pptxgen.bundle.js','src/engine.js','src/templates.js','src/legal.js','src/exports.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f),'utf8'),context,{filename:f});
  assert.equal(typeof sandbox.ExcelJS.Workbook,'function'); assert.equal(typeof (sandbox.pptxgen||sandbox.PptxGenJS),'function');
  assert.throws(()=>vm.runInContext('Function("return 1")()',context),/Code generation/);
  const results = await vm.runInContext(`(async()=>{
    const p=ModelTemplates.get('hiv_decision_markov'),r=ModelEngine.run(p);
    const inputs=await ModelExports.parametersWorkbook(p);
    const restored=await ModelExports.importParametersWorkbook(inputs);
    const xlsx=await ModelExports.resultsWorkbook(p,r);
    const pptx=await ModelExports.presentation(p,r);
    return {same:JSON.stringify(p)===JSON.stringify(restored.project),inputSize:inputs.length,resultSize:xlsx.length,pptSize:pptx.length};
  })()`,context);
  assert(results.same); assert(results.pptSize>100000); assert(results.inputSize>20000); assert(results.resultSize>20000);
  pass('Browser vendor bundles: input round-trip, results XLSX and PPTX with string code generation blocked');
}
async function main() {
  for (const p of ModelTemplates.all()) {
    const bytes=await ModelExports.parametersWorkbook(p), r=await ModelExports.importParametersWorkbook(bytes);
    assert.deepEqual(r.project,p); assert.equal(r.changes.length,0);
  }
  pass('All 10 bundled templates round-trip with exact IDs, expressions, settings and nested models');
  const p=ModelTemplates.get('hiv_decision_markov');
  p.extraTeachingMetadata={comment:'preserved unknown fields',arbitraryArray:[1,'=NOT_AN_EXCEL_FORMULA',false]};
  p.notes+='\nUnicode preserved: Māori, α, β, £.';
  const inputs=await ModelExports.parametersWorkbook(p), original=clone(p);
  assert.deepEqual((await ModelExports.importParametersWorkbook(inputs)).project,p);
  const first=await load(inputs), specs=ModelExports._inputSpecs(p), parameterIndex=p.parameters.findIndex(x=>x.name==='rr');
  const editKey='/parameters/'+parameterIndex+'/value';
  const edited=await changed(inputs,w=>{rowByKey(w,editKey).getCell(5).value=.55;});
  const changedModel=await ModelExports.importParametersWorkbook(edited);
  assert.equal(changedModel.project.parameters[parameterIndex].value,.55);
  assert.equal(changedModel.changes.length,1);
  assert.deepEqual(changedModel.project.extraTeachingMetadata,p.extraTeachingMetadata);
  assert.deepEqual(p,original);
  assert(ModelEngine.run(changedModel.project).valid);
  pass('Edited shared parameter changes model; unknown fields/Unicode preserved and original remains unchanged');
  const allCells=first.worksheets.flatMap(s=>s._rows.filter(Boolean).flatMap(r=>r._cells.filter(Boolean)));
  assert(!allCells.some(c=>c.type===ExcelJS.ValueType.Formula));
  pass('Export uses typed values and no executable Excel formulas');
  await rejects(inputs,w=>{rowByKey(w,editKey).getCell(5).value={formula:'1/2',result:.5};},/Excel formulas/);
  await rejects(inputs,w=>{rowByKey(w,editKey).getCell(1).value='/settings/wtp';},/input key|duplicate/);
  await rejects(inputs,w=>{const s=w.getWorksheet('Parameters');s.addRow(s.getRow(5).values);},/duplicate/);
  await rejects(inputs,w=>{w.getWorksheet('Parameters').spliceRows(5,1);},/missing/);
  await rejects(inputs,w=>{w.getWorksheet('_ModelLab').getCell('B2').value='tampered';},/metadata was edited/);
  await rejects(inputs,w=>{rowByKey(w,editKey).getCell(5).value=10;},/invalid/);
  await rejects(inputs,w=>{rowByKey(w,editKey).getCell(3).value='Changed label';},/read-only label/);
  pass('Formula cells, changed keys, duplicate/missing rows, metadata tampering, invalid probabilities and edited labels rejected');
  const r=ModelEngine.run(p), owsa=ModelEngine.oneway(p,{points:3}), psa=await ModelEngine.psa(p,{iterations:25,seed:441});
  assert(owsa.valid); assert(psa.valid);
  const owsaOnly=await load(await ModelExports.resultsWorkbook(p,r,{owsa}));
  assert(owsaOnly.getWorksheet('Sensitivity settings'));
  pass('One-way settings are exported without requiring PSA');
  for (const id of ['hiv_markov','migraine_tree','hiv_decision_markov','blank_markov_single']) {
    const project=ModelTemplates.get(id),result=ModelEngine.run(project),options=id==='hiv_decision_markov'?{owsa,psa}:{};
    fs.writeFileSync(path.join(__dirname,id+'_inputs.xlsx'),await ModelExports.parametersWorkbook(project));
    fs.writeFileSync(path.join(__dirname,id+'_results.xlsx'),await ModelExports.resultsWorkbook(project,result,options));
    fs.writeFileSync(path.join(__dirname,id+'_export.pptx'),await ModelExports.presentation(project,result,options));
  }
  pass('Actual HIV, migraine, hybrid sensitivity and single-cohort PPTX/XLSX samples generated');
  await browserBundleCheck();
  fs.writeFileSync(path.join(__dirname,'export_test_results.json'),JSON.stringify({passed:log,timestamp:new Date().toISOString()},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
