/* Usage: node qa/exports_07.cjs [built-HTML] [samples-directory] [independently-edited-inputs.xlsx]
 * Omitting the HTML path uses source and the same bundled vendor files as the app.
 * Optional samples are written outside the source tree.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {TextEncoder, TextDecoder} = require('node:util');

function runtime(htmlFile) {
  const modules = ['exceljs.min.js','pptxgen.bundle.js','engine.js','templates.js','legal.js','exports.js'];
  const scope = {console, TextEncoder, TextDecoder, setTimeout, clearTimeout, setImmediate, clearImmediate, Blob, atob, btoa};
  scope.window = scope.self = scope.globalThis = scope;
  const context = vm.createContext(scope, {codeGeneration:{strings:false,wasm:false}});
  const source = path.join(__dirname,'..');
  const html = htmlFile ? fs.readFileSync(htmlFile,'utf8') : '';
  for (const name of modules) {
    let code;
    if (html) {
      const marker = '<!-- '+name+' -->';
      const start = html.indexOf(marker);
      assert(start >= 0, 'Assembly missing '+name);
      const tag = html.indexOf('<script>', start) + '<script>'.length;
      code = html.slice(tag, html.indexOf('</script>', tag));
    } else code = fs.readFileSync(path.join(source,name.includes('.min.')||name.includes('.bundle.')?'vendor':'src',name),'utf8');
    vm.runInContext(code,context,{filename:name});
  }
  return scope;
}

async function run() {
  const [htmlArg,outDir,editedFile] = process.argv.slice(2);
  const scope = runtime(htmlArg && htmlArg !== '-' ? htmlArg : undefined);
  const {ModelExports:ex,ModelEngine:engine,ModelTemplates:templates,ExcelJS} = scope;
  const workbook = async bytes => { const w = new ExcelJS.Workbook(); await w.xlsx.load(bytes); return w; };
  const bytes = async w => w.xlsx.writeBuffer();
  const save = (name,data) => { if (outDir) {fs.mkdirSync(outDir,{recursive:true}); fs.writeFileSync(path.join(outDir,name),data);} };
  const assertNear = (a,b) => assert(Math.abs(a-b)<1e-8, a+' differs from '+b);

  for (const model of templates.all()) {
    const file = await ex.parametersWorkbook(model);
    const restored = await ex.importParametersWorkbook(file);
    assert.equal(JSON.stringify(restored.project),JSON.stringify(model));
    assert.equal(restored.changes.length,0);
  }
  console.log('PASS All example and starter input workbook round trips using the offline bundles');

  const model = templates.get('hiv_decision_markov');
  // A shared input with more precision than desktop Excel stores.
  model.parameters.find(p=>p.name==='rr').value = .5090000000000001;
  model.notes += '\nTest: São Tomé – 20 cycles.';
  model.extraTeachingField = {origin:'preserve after spreadsheet edit'};
  const input = await ex.parametersWorkbook(model);
  save('hybrid_inputs.xlsx', input);
  const edit = await workbook(input);
  const params = edit.getWorksheet('Parameters');
  const paramIndex = model.parameters.findIndex(p=>p.name==='rr');
  const rrRow = params.getRows(5,params.rowCount-4).find(row=>row.getCell(1).value==='/parameters/'+paramIndex+'/value');
  const rr = rrRow.getCell(5);
  rr.value = .509;
  const precision = await ex.importParametersWorkbook(await bytes(edit));
  assert.equal(precision.changes.length,0);
  assert.equal(precision.project.parameters[paramIndex].value,model.parameters[paramIndex].value);
  rr.value = .55;
  const changed = await ex.importParametersWorkbook(await bytes(edit));
  assert.equal(changed.changes.length,1);
  assert.equal(changed.project.parameters[paramIndex].value,.55);
  assert.equal(changed.project.extraTeachingField.origin,model.extraTeachingField.origin);
  rr.value = {formula:'0.55',result:.55};
  await assert.rejects(ex.importParametersWorkbook(await bytes(edit)),/Excel formulas/);
  assert.equal(model.parameters[paramIndex].value,.5090000000000001);
  console.log('PASS Excel save precision, deliberate change, read-only source model and formula rejection');

  const r = engine.run(model);
  const owsa = engine.oneway(model,{points:3});
  const psa = await engine.psa(model,{iterations:25,seed:441});
  assert(r.valid && owsa.valid && psa.valid);
  const context = {owsa,psa};
  const output = await ex.resultsWorkbook(model,r,context);
  const w = await workbook(output);
  const sheetRows = name => {
    const ws = w.getWorksheet(name);
    assert(ws, 'Missing sheet '+name);
    const columns = ws.getRow(4).values;
    return ws.getRows(5,ws.rowCount-4).map(row=>Object.fromEntries(columns.slice(1).map((c,i)=>[c,row.getCell(i+1).value])));
  };
  assert.equal(w.worksheets[0].name,'Summary');
  const front = sheetRows('Frontier');
  assert.equal(front[1]['Previous efficient strategy'],'Monotherapy');
  assertNear(front[1]['Sequential ICER (GBP/life-year)'],6276.818521424711);
  assert.equal(sheetRows('Cohort by cycle').length,2*21*4);
  assert.equal(sheetRows('Cycle rewards').length,2*21);
  assert.equal(sheetRows('State rewards').length,2*20*4);
  const recon=sheetRows('Branch reconciliation');
  assertNear(recon[0]['Weighted Markov cost (GBP)'],44613.850822135435);
  assertNear(recon[0]['Tree rewards (GBP)'],0);
  assert(sheetRows('Sensitivity settings').some(row=>row.Topic==='PSA comparison'));
  await assert.rejects(ex.importParametersWorkbook(output),/editable-input workbook/);
  save('hybrid_results.xlsx',output);
  save('hybrid_results.pptx',await ex.presentation(model,r,context));
  console.log('PASS typed frontier ICER, 168 boundary rows, 42 cycles/initial rows, 160 state rewards, branch reconciliation and snapshot rejection');

  const hybrid = templates.get('hiv_decision_markov');
  const strategy = hybrid.strategies[0], branch = strategy.tree;
  strategy.initialCost = '5';
  branch.prob = '0.25'; branch.time = '2'; branch.cost = '12'; branch.markovModel.strategies[0].initialCost = '100';
  strategy.tree = {id:'gate', name:'Eligible?',type:'chance',cost:'8',effect:'0',time:'0', children:[
    branch,{id:'else',name:'Other pathway',type:'terminal',prob:'auto',cost:'0',effect:'0',time:'0',children:[]}]};
  const hybridResult = engine.run(hybrid);
  assert(hybridResult.valid,hybridResult.errors);
  const hw = await workbook(await ex.resultsWorkbook(hybrid,hybridResult));
  const lines = hw.getWorksheet('Branch reconciliation');
  assertNear(lines.getCell('B5').value,13+3/1.06**2);
  assertNear(lines.getCell('C5').value,.25*(44613.850822135435+100)/1.06**2);
  const cycle = hw.getWorksheet('Cycle rewards'), cycleHeaders=cycle.getRow(4).values;
  assertNear(cycle.getRow(5).getCell(cycleHeaders.indexOf('Weighted cycle cost (GBP, time-0 PV)')).value,.25*100/1.06**2);
  console.log('PASS weighted delayed entry and cycle-zero costs reconcile to independent formulas');

  const single=templates.get('blank_markov_single');
  const one=await workbook(await ex.resultsWorkbook(single,engine.run(single)));
  assert(one.getWorksheet('Cohort totals') && !one.getWorksheet('CEA') && !one.getWorksheet('Frontier'));
  const migraine=templates.get('migraine_tree'), mr=engine.run(migraine);
  save('migraine_results.xlsx',await ex.resultsWorkbook(migraine,mr));
  save('migraine_results.pptx',await ex.presentation(migraine,mr));
  if (editedFile) {
    const external = await ex.importParametersWorkbook(fs.readFileSync(editedFile));
    assert.equal(external.changes.length,1);
    assert.equal(external.project.parameters[paramIndex].value,.55);
    assert(engine.run(external.project).valid);
    console.log('PASS independent spreadsheet edit, one proposed change and valid rerun');
  }
  console.log('PASS standalone cohort omits incremental comparisons; presentation and workbook generation succeeded');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
