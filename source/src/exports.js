/* Offline Office exports. Vendor licences are retained in vendor/THIRD-PARTY-LICENCES.txt. */
(function (global) {
  'use strict';
  const FORMAT='MODELLAB_INPUT_WORKBOOK', FORMAT_VERSION=2;
  const C={ink:'19364A',teal:'147D8D',blue:'1763A6',muted:'647B89',line:'D9E5EC',pale:'EDF6F8',edit:'EAF3FC',white:'FFFFFF'};
  const PALETTE=['147D8D','D78A3A','6378BA','7C9963','A26891','4F9DA6','B05A55','83754A'];
  const BAD=new Set(['__proto__','prototype','constructor']);
  const clone=x=>JSON.parse(JSON.stringify(x));
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
  const version=()=>global.ModelLabLegal?.version||'0.4';
  const creator=()=>global.ModelLabLegal?.creator||'Anderson E. Stanciole';
  const engine=()=>{if(!global.ModelEngine)throw new Error('Model engine is unavailable. Open the complete ModelLab HTML.');return global.ModelEngine;};
  const excel=()=>{if(!global.ExcelJS)throw new Error('Excel export library is unavailable. Open the complete ModelLab HTML.');return global.ExcelJS;};
  const unit=p=>engine().outcomeLabel(p), oneUnit=p=>engine().outcomeUnit(p);
  const finite=x=>typeof x==='number'&&Number.isFinite(x);
  const printable=x=>x==null?'':typeof x==='object'?JSON.stringify(x):String(x);
  const fmt=(x,n=3)=>finite(x)?x.toLocaleString('en-GB',{maximumFractionDigits:n}):'—';
  const pointer=parts=>'/'+parts.map(x=>String(x).replace(/~/g,'~0').replace(/\//g,'~1')).join('/');
  function parsePointer(value){return value.slice(1).split('/').map(x=>x.replace(/~1/g,'/').replace(/~0/g,'~'));}
  function readPointer(obj,path){return parsePointer(path).reduce((o,k)=>o==null?undefined:o[k],obj);}
  function setPointer(obj,path,value,remove=false){const keys=parsePointer(path);let p=obj;for(let i=0;i<keys.length-1;i++){const k=keys[i];if(BAD.has(k))throw new Error('Unsupported workbook input key.');if(!own(p,k))p[k]={};p=p[k];}const last=keys.at(-1);if(BAD.has(last))throw new Error('Unsupported workbook input key.');if(remove)delete p[last];else p[last]=value;}
  function inspectObject(obj){let count=0;function walk(x,depth){if(depth>340||++count>200000)throw new Error('The workbook model is too large or deeply nested.');if(x&&typeof x==='object')for(const k of Object.keys(x)){if(BAD.has(k))throw new Error('The workbook contains a reserved object field.');walk(x[k],depth+1);}}walk(obj,0);}
  function checked(project){inspectObject(project);const r=engine().run(project);if(!r.valid)throw new Error('Correct the model before exporting: '+r.errors.slice(0,5).join(' '));return r;}
  function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(16).padStart(8,'0');}
  function base64Encode(s){if(typeof global.btoa==='function'){const bytes=new TextEncoder().encode(s);let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));return global.btoa(str);}if(typeof Buffer!=='undefined')return Buffer.from(s,'utf8').toString('base64');throw new Error('This browser cannot encode model metadata.');}
  function base64Decode(s){if(typeof global.atob==='function'){const text=global.atob(s),bytes=new Uint8Array(text.length);for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}if(typeof Buffer!=='undefined')return Buffer.from(s,'base64').toString('utf8');throw new Error('This browser cannot decode model metadata.');}
  function workbook(title){const w=new (excel().Workbook)();w.creator=creator();w.lastModifiedBy=creator();w.title=title;w.subject='Health Economics ModelLab '+version();w.description='Offline export from ModelLab. See Read me for units and use.';w.created=new Date();w.modified=new Date();return w;}
  function configure(ws,widths){ws.properties.defaultRowHeight=20;ws.views=[{state:'frozen',ySplit:4}];ws.columns=widths.map(width=>({width}));ws.pageSetup={paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:4',margins:{left:.25,right:.25,top:.4,bottom:.4,header:.15,footer:.15}};ws.headerFooter.oddFooter='&LModelLab '+version()+'&R&P / &N';}
  function titleRows(ws,title,note,headers){const width=headers.length;ws.mergeCells(1,1,1,width);ws.getCell(1,1).value=title;ws.getRow(1).height=31;ws.getCell(1,1).font={name:'Aptos',size:16,bold:true,color:{argb:C.ink}};ws.mergeCells(2,1,2,width);ws.getCell(2,1).value=note;ws.getRow(2).height=44;ws.getCell(2,1).font={name:'Aptos',size:10,color:{argb:C.muted}};ws.getCell(2,1).alignment={wrapText:true,vertical:'middle'};headers.forEach((h,i)=>{const c=ws.getCell(4,i+1);c.value=h;c.font={name:'Aptos',size:10,bold:true,color:{argb:C.white}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:C.ink}};c.alignment={wrapText:true,vertical:'middle'};});ws.getRow(4).height=31;}
  function bodyRow(row,index){row.eachCell({includeEmpty:true},cell=>{cell.font={name:'Aptos',size:10,color:{argb:C.ink}};cell.alignment={vertical:'top',wrapText:true};cell.border={bottom:{style:'hair',color:{argb:C.line}}};if(index%2===0)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'F4F8FA'}};if(typeof cell.value==='number')cell.numFmt='#,##0.000000';});row.height=31;}
  function textSheet(w,name,title,lines){const ws=w.addWorksheet(name);configure(ws,[28,110]);titleRows(ws,title,'ModelLab '+version()+' · '+new Date().toISOString().slice(0,10),['Topic','Information']);lines.forEach(([a,b],i)=>{const r=ws.addRow([a,b]);bodyRow(r,i);r.height=Math.max(30,Math.min(125,Math.ceil(String(b).length/110)*16+10));});return ws;}
  function modelContexts(project){const list=[];function model(p,parts,label,nested){list.push({project:p,parts,label,nested});function node(n,path,sname){if(n.type==='markov'&&n.markovModel)model(n.markovModel,path.concat('markovModel'),sname+' / '+(n.name||n.id),true);(n.children||[]).forEach((c,i)=>node(c,path.concat('children',i),sname));}(p.strategies||[]).forEach((s,i)=>{if(s.tree)node(s.tree,parts.concat('strategies',i,'tree'),label+' / '+s.name);});}model(project,[],'Whole model',false);return list;}
  function inputSpecs(project,version=FORMAT_VERSION){
    const shared=engine().sharedCohortClock(project);
    const clock=shared && project.strategies[0].tree.markovModel.settings;
    const out=[];function add(sheet,parts,context,item,label,value,kind='expression',units='',note='',options){if(typeof value==='string'&&value.length>30000)return;out.push({key:pointer(parts),sheet,context,item,label,value,kind,units,note:String(note||'').slice(0,5000),options});}
    for(const ctx of modelContexts(project)){const p=ctx.project,b=ctx.parts,l=ctx.label;
      for(const k of ['name','description','notes','provenance'])if(own(p,k))add('Model notes',b.concat(k),l,'Model',k[0].toUpperCase()+k.slice(1),p[k],'text','','Long source descriptions are retained in the saved model.');
      const settingLabels={cycles:'Number of cycles',cycleLength:'Years per cycle',cohort:'Starting cohort',discountCost:'Annual cost discount',discountEffect:'Annual outcome discount',wtp:'Willingness to pay',currency:'Currency / cost unit',outcome:'Outcome measure',outcomeLabel:'Custom outcome label',outcomeUnit:'Custom outcome unit',timing:'State reward timing'};
      for(const [k,stored] of Object.entries(p.settings||{})){
        const duration=k==='cycles'||k==='cycleLength';
        if(version>=2 && duration && (shared && ctx.nested || !ctx.nested && p.type==='tree' && !shared && k==='cycles'))continue;
        if(version>=2 && !ctx.nested && p.type==='tree' && k==='timing')continue;
        const v=version>=2 && shared && !ctx.nested && duration ? clock[k] : stored;
        if(ctx.nested&&!['cycles','cycleLength','timing'].includes(k))continue;if(!own(settingLabels,k))continue;const kind=typeof v==='number'?'number':'text';const options=k==='timing'?['start','end','half']:k==='outcome'?['qalys','lifeYears',...(p.type==='tree'?['custom']:[])]:undefined;add('Settings',b.concat('settings',k),l,'Evaluation',version>=2 && !ctx.nested && !shared && p.type==='tree' && k==='cycleLength' ? 'Time unit for tree expressions (dt)' : settingLabels[k],v,kind,k.startsWith('discount')?'Decimal rate (0.03 = 3%)':k==='cycleLength'?'Years':k==='wtp'?(p.settings.currency||project.settings.currency)+' per '+oneUnit(project):'',ctx.nested?'Branch cycle settings; other evaluation settings are inherited from the outer tree.':version>=2 && shared && duration?'Shared by all strategy-root cohorts.':version>=2 && p.type==='tree' && k==='cycleLength'?'Tree expression interval only. Change cohort follow-up in the branch rows.':'',options);}
      (p.parameters||[]).forEach((q,i)=>{for(const [k,label] of [['value','Base value'],['low','One-way / uniform lower bound'],['high','One-way / uniform upper bound'],['distribution','PSA distribution'],['sd','PSA standard deviation'],['notes','Source / assumption']])if(own(q,k))add('Parameters',b.concat('parameters',i,k),l,q.name,label,q[k],k==='value'?'number':['low','high','sd'].includes(k)?'optionalNumber':'text','',q.notes,k==='distribution'?['fixed','uniform','beta','gamma','lognormal']:undefined);});
      (p.states||[]).forEach((s,i)=>{for(const [k,label] of [['name','State name'],['initial','Initial proportion'],['cost','Annual state cost'],['utility','State utility'],['death','Absorbing death state']])if(own(s,k))add('States',b.concat('states',i,k),l,s.name||s.id,label,s[k],k==='name'?'text':k==='death'?'boolean':'expression',k==='cost'?(project.settings.currency||'Cost units')+' per year':k==='initial'?'Proportion':'');});
      (p.strategies||[]).forEach((s,i)=>{const sp=b.concat('strategies',i);for(const [k,label] of [['name','Strategy name'],['initialCost','One-off initial cost'],['cycleCost','Annual technology cost']])if(own(s,k))add('Strategies',sp.concat(k),l,s.name,label,s[k],k==='name'?'text':'expression',k==='initialCost'?project.settings.currency:k==='cycleCost'?project.settings.currency+' per year':'');
        if(p.type==='markov')for(const from of p.states||[]){for(const to of p.states||[]){if(own(s.transitions?.[from.id],to.id))add('Transitions',sp.concat('transitions',from.id,to.id),l,s.name,from.name+' → '+to.name,s.transitions[from.id][to.id],'expression','Probability per cycle','Use at most one auto in each origin-state row.');add('Event costs',sp.concat('transitionCosts',from.id,to.id),l,s.name,from.name+' → '+to.name,s.transitionCosts?.[from.id]?.[to.id],'optionalExpression',project.settings.currency+' per event','Blank means no one-off cost.');}add('Overrides',sp.concat('stateCosts',from.id),l,s.name,from.name+' — annual cost override',s.stateCosts?.[from.id],'optionalExpression',project.settings.currency+' per year','Blank uses the shared state cost.');add('Overrides',sp.concat('stateUtilities',from.id),l,s.name,from.name+' — utility override',s.stateUtilities?.[from.id],'optionalExpression','Utility','Blank uses the shared state utility.');}
        function node(n,path,ancestors){const loc=ancestors.concat(n.name||n.id).join(' → ');for(const [k,label] of [['name','Node name'],['prob','Conditional branch probability'],['cost','Additional node cost'],['effect','Direct outcome'],['time',n.type==='markov'?'Markov entry year':'Payoff year'],['payoffMode','Outcome entry mode'],['utility','Utility weight'],['years','Duration of terminal payoff'],['pathway','Pathway label']])if(own(n,k)&&!(n.type==='markov'&&['utility','years','payoffMode'].includes(k)))add('Tree inputs',path.concat(k),l,s.name+' / '+loc,label,n[k],['name','payoffMode','pathway'].includes(k)?'text':'expression',k==='cost'?project.settings.currency:k==='time'||k==='years'?'Years':k==='effect'?unit(project):'',n.type==='markov'?'The Markov submodel is preserved; use its Settings/States/Transitions rows to edit it.':'',k==='payoffMode'?['direct','utility']:undefined);(n.children||[]).forEach((c,j)=>node(c,path.concat('children',j),ancestors.concat(n.name||n.id)));}if(s.tree)node(s.tree,sp.concat('tree'),[]);
      });
    }if(out.length>100000)throw new Error('This model has too many editable Excel inputs. Use JSON for a full model transfer.');return out;
  }
  function displayInput(spec){const v=spec.value;if(v==null||v==='')return '';if((spec.kind==='expression'||spec.kind==='optionalExpression')&&typeof v==='string'&&/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim())&&Number.isFinite(Number(v)))return Number(v);return v;}
  function sameWorksheetValue(actual, original) {
    if (actual === original) return true;
    // Excel can rewrite numeric cells to 15 significant digits on save.
    // Retain the original model value, including a numeric expression's text, in that case.
    return finite(actual) && finite(original) && actual === Number(original.toPrecision(15));
  }
  function specSignature(specs){return hash(JSON.stringify(specs.map(s=>[s.key,s.sheet,s.kind,s.options||[]])));}
  async function parametersWorkbook(project){checked(project);const p=clone(project),specs=inputSpecs(p),w=workbook(p.name+' — editable model inputs');
    textSheet(w,'Read me',p.name+' — editable model inputs',[
      ['Purpose','Edit the blue Value cells, save this .xlsx file, then choose Open model in ModelLab. The full model structure and formulas are retained in the hidden _ModelLab sheet.'],
      ['What to edit','Each row identifies a model/branch, item and input. Edit only the Value column. Use the app to add/remove states, strategies and tree nodes, then export a fresh workbook. Do not rename sheets or edit hidden keys.'],
      ['Numbers and expressions','Numbers remain numbers. ModelLab expressions such as p_ab * rr and auto are text. Excel formulas are not supported on import: paste their calculated values before importing.'],
      ['Shared parameters','Change the Base value on the Parameters sheet to update every use of a named parameter. Replacing its name in a transition or payoff cell with a number changes only that input and breaks the link.'],
      ['Discounts and probabilities','Enter decimal rates: 0.03 means 3%. Transition probabilities apply to the selected cycle length; changing cycle length does not convert them.'],
      ['Markov branches','Strategy-root cohorts entering together use the whole-model duration. Other cohort durations appear under the branch name. Shared outcome, discounting, cost units, cohort size and global parameters are controlled by the outer decision tree.'],
      ['Validation','Import checks all model inputs before any current project is replaced. A missing or duplicated input row, changed read-only label, invalid probability, or formula cell stops import with a specific message.'],
      ['Results','This is an input exchange workbook. It does not calculate ModelLab results within Excel. Import it into ModelLab and run the model; use Export → Results & cycle tables for all cycle tables.'],
      ['Preserved content','Unexposed advanced settings and notes longer than 30,000 characters remain in the internal model and are preserved unchanged. Original model IDs stay stable.'],
      ['Source / provenance',p.provenance||'User-defined model; source justification is required.'],['Model notes',p.notes||''],['Creator',creator()],['Version',version()]
    ]);
    const groups=new Map();for(const s of specs){if(!groups.has(s.sheet))groups.set(s.sheet,[]);groups.get(s.sheet).push(s);}
    for(const [name,rows] of groups){const ws=w.addWorksheet(name);configure(ws,[14,35,44,32,27,31,62]);titleRows(ws,name+' — '+p.name,'Edit blue cells in Value only. Formulas for ModelLab are plain text. Hidden keys keep edits attached to the correct model input.',['Input key','Model / branch','Item','Input','Value — edit','Units / convention','Source / note']);ws.getColumn(1).hidden=true;
      rows.forEach((s,i)=>{const r=ws.addRow([s.key,s.context,s.item,s.label,displayInput(s),s.units,s.note]);bodyRow(r,i);r.height=43;const c=r.getCell(5);c.font={name:'Aptos',size:11,color:{argb:C.blue}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:C.edit}};c.protection={locked:false};if(typeof c.value==='number')c.numFmt=s.units.startsWith('Decimal')?'0.00%':'0.##########';else c.numFmt='@';if(s.options)c.dataValidation={type:'list',allowBlank:false,formulae:['"'+s.options.join(',')+'"'],showErrorMessage:true,errorTitle:'Choose a listed value',error:'Use one of the listed ModelLab options.'};else if(s.kind==='boolean')c.dataValidation={type:'list',allowBlank:false,formulae:['"TRUE,FALSE"']};});ws.autoFilter={from:{row:4,column:2},to:{row:4,column:7}};
    }
    const payload=JSON.stringify(p);if(payload.length>8000000)throw new Error('Model metadata exceeds the 8 MB Excel exchange limit. Use JSON instead.');const encoded=base64Encode(payload),meta=w.addWorksheet('_ModelLab',{state:'veryHidden'});meta.addRows([[FORMAT,FORMAT_VERSION],['Model checksum',hash(payload)],['Input signature',specSignature(specs)],['Encoded length',encoded.length],['Input count',specs.length],['Do not edit: model structure and import metadata'],['Chunk','Base64 model JSON']]);for(let i=0;i<encoded.length;i+=28000)meta.addRow([i/28000+1,encoded.slice(i,i+28000)]);
    return new Uint8Array(await w.xlsx.writeBuffer());
  }
  function preflightZip(data){const a=data instanceof Uint8Array?data:new Uint8Array(data);if(a.length>30*1024*1024)throw new Error('Excel imports are limited to 30 MB. Use a ModelLab input workbook.');const dv=new DataView(a.buffer,a.byteOffset,a.byteLength);let end=-1;for(let i=a.length-22;i>=Math.max(0,a.length-65557);i--)if(dv.getUint32(i,true)===0x06054b50){end=i;break;}if(end<0)throw new Error('Choose an .xlsx workbook, not a CSV, old .xls, or renamed file.');if(dv.getUint16(end+4,true)||dv.getUint16(end+6,true))throw new Error('Split ZIP workbooks are not supported.');const count=dv.getUint16(end+10,true),size=dv.getUint32(end+12,true),start=dv.getUint32(end+16,true);if(count>2500||count===65535||start+size>end)throw new Error('This workbook is too complex for ModelLab import.');let pos=start,total=0;for(let i=0;i<count;i++){if(pos+46>a.length||dv.getUint32(pos,true)!==0x02014b50)throw new Error('The workbook ZIP directory is invalid.');const flags=dv.getUint16(pos+8,true),uncompressed=dv.getUint32(pos+24,true),n=dv.getUint16(pos+28,true),e=dv.getUint16(pos+30,true),c=dv.getUint16(pos+32,true);if(flags&1)throw new Error('Password-protected workbooks are not supported.');total+=uncompressed;if(total>100*1024*1024)throw new Error('Expanded workbook size exceeds the 100 MB import limit.');const name=String.fromCharCode(...a.subarray(pos+46,pos+46+n));if(/vbaProject\.bin/i.test(name))throw new Error('Macro-enabled workbooks are not supported. Save a plain .xlsx input workbook.');pos+=46+n+e+c;}return a;}
  function scalar(cell,where){const v=cell?.value;if(v==null)return '';if(typeof v==='string'||typeof v==='boolean'||finite(v))return v;if(v&&typeof v==='object'&&(own(v,'formula')||own(v,'sharedFormula')))throw new Error(where+': Excel formulas are not imported. Paste the calculated value, or enter a ModelLab expression as plain text.');throw new Error(where+': use a plain number, text, or TRUE/FALSE value.');}
  function convertInput(value,s,where){if(s.kind==='optionalNumber'&&(value===''||value==null))return '';if(s.kind==='optionalExpression'&&(value===''||value==null))return undefined;if(s.kind==='number'||s.kind==='optionalNumber'){const n=typeof value==='number'?value:typeof value==='string'&&value.trim()!==''?Number(value):NaN;if(!Number.isFinite(n))throw new Error(where+': enter a finite numeric value.');return n;}if(s.kind==='boolean'){if(typeof value==='boolean')return value;if(String(value).toLowerCase()==='true')return true;if(String(value).toLowerCase()==='false')return false;throw new Error(where+': enter TRUE or FALSE.');}if(s.options&&!s.options.includes(String(value)))throw new Error(where+': choose '+s.options.join(', ')+'.');if(s.kind==='expression'||s.kind==='optionalExpression'){if(value==='')throw new Error(where+': enter a value or a ModelLab expression.');if(typeof value==='boolean')throw new Error(where+': enter a number or expression, not TRUE/FALSE.');return typeof s.value==='number'?value:String(value);}return String(value);}
  async function importParametersWorkbook(data){const bytes=preflightZip(data),w=workbook('Import');try{await w.xlsx.load(bytes);}catch(e){throw new Error('The Excel workbook could not be read: '+e.message);}const meta=w.getWorksheet('_ModelLab');if(!meta||scalar(meta.getCell('A1'),'Metadata')!==FORMAT||![1,FORMAT_VERSION].includes(scalar(meta.getCell('B1'),'Metadata')))throw new Error('This is not a ModelLab editable-input workbook. Export model inputs from ModelLab first.');if(meta.rowCount>500)throw new Error('Workbook metadata exceeds the supported size.');let encoded='';for(let row=8;row<=meta.rowCount;row++){if(scalar(meta.getCell(row,1),'Metadata')!==row-7)throw new Error('Model metadata chunks are missing or reordered.');encoded+=String(scalar(meta.getCell(row,2),'Metadata'));}if(encoded.length!==scalar(meta.getCell('B4'),'Metadata'))throw new Error('The internal model metadata was changed or truncated.');let payload,p;try{payload=base64Decode(encoded);if(payload.length>8000000)throw new Error('too large');p=JSON.parse(payload);}catch(_){throw new Error('The internal model metadata is not readable. Export a fresh workbook.');}if(hash(payload)!==scalar(meta.getCell('B2'),'Metadata'))throw new Error('The internal model metadata was edited. Export a fresh workbook.');inspectObject(p);const version=scalar(meta.getCell('B1'),'Metadata'), specs=inputSpecs(p,version);if(specSignature(specs)!==scalar(meta.getCell('B3'),'Metadata')||specs.length!==scalar(meta.getCell('B5'),'Metadata'))throw new Error('The workbook input schema does not match its saved model.');const expected=new Map(specs.map(s=>[s.key,s])),seen=new Set(),changes=[],durationEdits=[];const required=new Set(specs.map(s=>s.sheet));
    for(const name of required){const ws=w.getWorksheet(name);if(!ws)throw new Error('Required input sheet is missing: '+name+'.');if(ws.rowCount>100010)throw new Error(name+' contains too many rows.');if(scalar(ws.getCell('E4'),name+' header')!=='Value — edit')throw new Error(name+': keep the original columns and edit only Value cells.');for(let row=5;row<=ws.rowCount;row++){const key=scalar(ws.getCell(row,1),name+' row '+row);if(key===''&&[2,3,4,5,6,7].every(col=>ws.getCell(row,col).value==null))continue;const s=expected.get(key),where=name+' row '+row;if(!s||s.sheet!==name)throw new Error(where+': the input key was changed or this row is not part of the original model.');if(seen.has(key))throw new Error(where+': duplicate input row. Keep each input once.');seen.add(key);for(const [col,v] of [[2,s.context],[3,s.item],[4,s.label],[6,s.units],[7,s.note]])if(String(scalar(ws.getCell(row,col),where))!==String(v||''))throw new Error(where+': a read-only label was edited. Change only the blue Value cell.');const v=scalar(ws.getCell(row,5),where+' '+s.label),initial=displayInput(s);if(sameWorksheetValue(v,initial))continue;const value=convertInput(v,s,where+' '+s.label);if(JSON.stringify(value)===JSON.stringify(s.value))continue;setPointer(p,key,value,value===undefined);
        if(s.sheet==='Settings' && /\/settings\/(cycles|cycleLength)$/.test(key))durationEdits.push({key,value});
        changes.push({sheet:name,label:s.context+' / '+s.item+' / '+s.label,oldValue:s.value??'',newValue:value??''});}}
    if(seen.size!==expected.size){const missing=specs.find(s=>!seen.has(s.key));throw new Error('An input row is missing: '+missing.sheet+' — '+missing.item+' / '+missing.label+'.');}
    if(p.type==='tree'){
      for(const {key,value} of durationEdits.filter(x=>/^\/settings\//.test(x.key))){
        const setting=key.split('/').at(-1);
        if(engine().sharedCohortClock(p)){
          if(durationEdits.some(x=>x.key!==key && x.key.endsWith(key) && x.value!==value))
            throw new Error('Conflicting whole-model and branch durations. Use the same follow-up for strategy-root cohorts.');
          engine().setCohortClock(p,{[setting]:value});
        }else if(version===1 && modelContexts(p).some(c=>c.nested)){
          throw new Error('Change cohort duration in the individual branch Settings rows. The whole-model duration does not control these nested cohorts.');
        }
      }
    }
    const r=engine().run(p);if(!r.valid)throw new Error('Imported inputs are invalid; the current model has not changed. '+r.errors.slice(0,8).join(' '));return {project:p,changes,warnings:r.warnings||[]};
  }
  function branchTitle(context){
    if(!context.nodeId || context.directRoot)return context.strategyName;
    return context.strategyName+' / '+context.nodeName;
  }
  function contexts(project,result){const list=[];for(const r of result.results||[]){if(r.trace?.length)list.push({strategyId:r.id,strategyName:r.name,nodeId:'',nodeName:'',probability:1,startTime:0,model:project,result:r});for(const e of r.embeddedMarkov||[])list.push({strategyId:r.id,strategyName:r.name,nodeId:e.nodeId,nodeName:e.nodeName,directRoot:project.strategies.find(s=>s.id===r.id)?.tree?.id===e.nodeId,probability:e.probability,startTime:e.startTime||0,model:e.model,result:e.result,path:e.path});}return list;}
  function rowsTable(w, name, title, rows, note, formats = {}) {
    if (!rows.length) return;
    const keys = [...new Set(rows.flatMap(Object.keys))];
    if (rows.length > 1048500 || keys.length > 16000) throw new Error('These results exceed the Excel sheet limits.');
    const widths = keys.map(key => {
      if (key.endsWith(' ID')) return 17;
      if (/path|name|note|source|strategy|comparison|frontier/i.test(key)) return 30;
      return Math.min(32, Math.max(16, Math.ceil(key.length / 2) + 4));
    });
    const ws = w.addWorksheet(name.slice(0, 31));
    configure(ws, widths);
    titleRows(ws, title, note, keys);
    ws.getRow(4).height = 44;
    rows.forEach((record, index) => {
      const row = ws.addRow(keys.map(key => record[key] == null ? '' :
        typeof record[key] === 'object' ? JSON.stringify(record[key]) : record[key]));
      bodyRow(row, index);
      let lines = 1;
      keys.forEach((key, j) => {
        const cell = row.getCell(j + 1);
        if (typeof cell.value === 'number') {
          const whole = /^(cycle|cycles|draw|rank)$/i.test(key);
          cell.numFmt = formats[key] || (whole ? '#,##0' : '#,##0.00####');
        } else if (cell.value) {
          const wrappedLines = String(cell.value).split('\n').reduce((count, line) =>
            count + Math.max(1, Math.ceil(line.length / (widths[j] * .88))), 0);
          lines = Math.max(lines, wrappedLines);
        }
      });
      row.height = Math.min(400, Math.max(22, 14 * lines + 7));
    });
    ws.autoFilter = {from:{row:4,column:1}, to:{row:4,column:keys.length}};
    return ws;
  }
  function frontierRows(result) {
    const rows = result.cea || [];
    const names = new Map(rows.map(row => [row.id, row.name]));
    const points = result.frontier?.points || [];
    const efficient = points.map((point, i) => ({
      strategy:point.name, status:'On frontier', previous:i ? points[i-1].name : '',
      cost:point.cost, effect:point.effect, deltaCost:i ? point.cost-points[i-1].cost : null,
      deltaEffect:i ? point.effect-points[i-1].effect : null, icer:point.incrementalICER
    }));
    const represented = new Set(points.map(point => point.id));
    for (const row of rows.filter(row => !represented.has(row.id))) {
      let status = 'Equivalent point';
      if (row.dominatedBy?.length) status = 'Dominated by ' + row.dominatedBy.map(id => names.get(id)).join(', ');
      else if (row.extendedDominated) status = 'Extended dominance';
      efficient.push({strategy:row.name, status, previous:'', cost:row.cost, effect:row.effect,
        deltaCost:null, deltaEffect:null, icer:null});
    }
    return efficient;
  }
  function policyDescription(psa, currency, unit) {
    if (!psa?.policyMode) return '';
    if (psa.policyMode === 'fixed-base') return 'Hold base-case internal choices fixed across draws and thresholds (base WTP ' +
      fmt(psa.policyWtp ?? psa.wtp) + ' ' + currency + ' per ' + unit + ').';
    return 'Select internal choices again at each sampled parameter set and willingness-to-pay threshold.';
  }

  function flatten(x,prefix='',out={}){for(const [k,v] of Object.entries(x||{})){const key=prefix?prefix+' / '+k:k;if(v&&typeof v==='object'&&!Array.isArray(v))flatten(v,key,out);else out[key]=v;}return out;}
  async function resultsWorkbook(project,result,options={}){if(!result?.valid)throw new Error('Run a valid current model before exporting results.');const w=workbook(project.name+' — results'),currency=project.settings.currency||'Cost units',label=unit(project),cs=contexts(project,result);
    const strategyName = id => result.results.find(r => r.id === id)?.name || id;
    const compare = [
      ['Model', project.name],
      ['Model structure',project.type === 'markov' ? 'Cohort Markov' : cs.length ? 'Decision tree + Markov' : 'Decision tree'],
      ['Reported unit','Per original person. Costs in ' + currency + ', outcomes in ' + label + '.'],
      ['Annual discount rates',fmt(result.settings.discountCost*100)+'% costs, '+fmt(result.settings.discountEffect*100)+'% outcomes']
    ];
    if (result.results.length > 1) {
      const threshold = result.settings.wtp;
      compare.push(['Comparator', strategyName(result.comparatorId)],
        ['Threshold',fmt(threshold)+' '+currency+' per '+oneUnit(project)],
        ['Highest net monetary benefit',(result.preferred || []).map(strategyName).join(' / ')],
        ['Compare strategies','CEA gives increments against the comparator. Frontier compares neighbouring efficient strategies.']);
      if (threshold === 0) compare.push(['Zero threshold','At zero willingness to pay, cost alone determines the NMB ranking.']);
    }
    if (result.unequalFollowUp) compare.push(['Review follow-up','Cohort branches end at different times. See the entry and end years on the Branches sheet.']);
    if (cs.length) compare.push(['Follow a cohort','Cohort by cycle gives patient counts by state. Cycle rewards gives costs, mean utility and QALYs for each interval, with the one-off entry cost in cycle 0.']);
    if (project.type === 'tree') compare.push(['Check a strategy total','Within each strategy, sum the weighted contributions in Pathway contributions. The joint probabilities of its evaluated paths sum to one.']);
    if (cs.some(c=>c.nodeId)) compare.push(['Reconcile the combined model','Branch reconciliation separates weighted Markov contributions from tree rewards and shows their total.']);
    if (options.owsa?.valid || options.psa?.valid) compare.push(['Inspect uncertainty','Sensitivity settings gives the comparison, threshold and run settings for the completed analyses.']);
    textSheet(w,'Summary',project.name+' — result summary',compare);
    textSheet(w,'Read me',project.name+' — results snapshot',[
      ['Purpose','Complete numerical tables from the current ModelLab run. These are saved results, not a spreadsheet calculation engine. Re-run in ModelLab after changing inputs.'],['Units','Costs are '+currency+'; outcomes are '+label+'. Strategy totals are per original person. State proportions and conditional branch results identify their denominators explicitly.'],['Comparator',result.results.length>1?((result.results||[]).find(r=>r.id===result.comparatorId)?.name||result.results[0]?.name||''):'Not applicable — standalone cohort'],['Markov branch accounting','Per-entrant values are conditional on reaching that Markov node and discounted to its entry time. Weighted values multiply reach probability and the additional discount factor from entry to overall time zero. Counts use the outer starting cohort multiplied by reach probability.'],['Time','Calendar year = Markov entry year + years since entry. Cycle zero includes Markov initial costs. Earlier tree rewards remain in the overall CEA/pathway tables, not in Markov-only cycle totals.'],['Source / provenance',project.provenance||''],['Model notes',project.notes||''],['Creator',creator()],['Version',version()]
    ]);
    const settings=Object.entries(result.settings||project.settings).map(([k,v])=>({Setting:k,Value:typeof v==='object'?JSON.stringify(v):v}));settings.push({Setting:'Model type',Value:project.type},{Setting:'Run comparator ID',Value:result.comparatorId||''});rowsTable(w,'Run settings','Evaluation settings',settings,'Rates are decimal values. Cycle settings for embedded models are listed in Branches.');
    if(result.results.length>1){
    rowsTable(w,'CEA','Cost-effectiveness results',(result.cea||[]).map(r=>({'Strategy ID':r.id,Strategy:r.name,['Cost ('+currency+')']:r.cost,[label]:r.effect,['Incremental cost ('+currency+')']:r.deltaCost,['Incremental '+label]:r.deltaEffect,['ICER ('+currency+'/'+oneUnit(project)+')']:r.icer,['NMB ('+currency+')']:r.nmb,Status:r.status})),'Per original person; increments are relative to the selected comparator.');
    rowsTable(w,'Frontier','Sequential comparison on the efficient frontier',frontierRows(result).map(r=>({
      Strategy:r.strategy, 'Frontier status':r.status, 'Previous efficient strategy':r.previous,
      ['Cost ('+currency+')']:r.cost, [label]:r.effect, ['Sequential cost change ('+currency+')']:r.deltaCost,
      ['Sequential change in '+label]:r.deltaEffect, ['Sequential ICER ('+currency+'/'+oneUnit(project)+')']:r.icer
    })),'Start with the least effective efficient strategy. Each subsequent ICER uses the previous efficient strategy. Excluded and equivalent points are listed below the frontier.');
    }else rowsTable(w,'Cohort totals','Standalone cohort totals',result.results.map(r=>({'Cohort ID':r.id,Cohort:r.name,['Cost ('+currency+')']:r.cost,[label]:r.effect})),'Expected discounted totals per starting person. A second strategy is required for incremental cost-effectiveness.');
    const branches=[],cohort=[],rewards=[],details=[];let rows=0;for(const c of cs){const m=c.model,r=c.result,p=Number(c.probability),start=Number(c.startTime),dc=Math.pow(1+Number(project.settings.discountCost),-start),de=Math.pow(1+Number(project.settings.discountEffect),-start),cohortSize=Number(project.settings.cohort)*p,base={'Strategy ID':c.strategyId,Strategy:c.strategyName,'Markov node ID':c.nodeId,'Markov node':c.nodeName||'Standalone cohort','Reach probability':p,'Entry year':start};branches.push({...base,'End year':start+m.settings.cycles*m.settings.cycleLength,Cycles:m.settings.cycles,'Years per cycle':m.settings.cycleLength,'Reward timing':m.settings.timing,'Entrants from original cohort':cohortSize,['Conditional cost ('+currency+', entry PV)']:r.cost,['Conditional '+label+' (entry PV)']:r.effect,['Weighted Markov cost ('+currency+', time-0 PV)']:p*r.cost*dc,['Weighted Markov '+label+' (time-0 PV)']:p*r.effect*de});
      for(const t of r.trace||[]){for(const s of m.states||[]){cohort.push({...base,Cycle:t.cycle,'Years since entry':t.time,'Calendar year':start+t.time,'State ID':s.id,State:s.name,'State proportion among entrants':t.states[s.id],'State proportion of original cohort':p*t.states[s.id],'State count in original cohort':cohortSize*t.states[s.id],'Alive proportion among entrants':t.alive});if(++rows>500000)throw new Error('The detailed results exceed 500,000 Excel rows. Export a smaller model or horizon.');}}
      const initial = {cycle:0, time:0, cost:r.initialCost || 0, effect:0, cumulativeCost:r.initialCost || 0,
        cumulativeEffect:0, lifeYears:0, qalys:0, careCost:0, strategyCost:0, transitionCost:0,
        undiscountedCost:r.initialCost || 0, undiscountedLifeYears:0, undiscountedQalys:0};
      for (const t of [initial, ...(r.rewards || [])]) {
        rewards.push({...base, Cycle:t.cycle, 'Years since entry':t.time, 'Calendar year':start+t.time,
          ['Cost per entrant ('+currency+', entry PV)']:t.cost, [label+' per entrant (entry PV)']:t.effect,
          ['Cumulative cost per entrant ('+currency+', entry PV)']:t.cumulativeCost,
          ['Cumulative '+label+' per entrant (entry PV)']:t.cumulativeEffect,
          ['Weighted cycle cost ('+currency+', time-0 PV)']:p*t.cost*dc,
          ['Weighted cycle '+label+' (time-0 PV)']:p*t.effect*de,
          ['Weighted cumulative cost ('+currency+', time-0 PV)']:p*t.cumulativeCost*dc,
          ['Weighted cumulative '+label+' (time-0 PV)']:p*t.cumulativeEffect*de,
          'Care cost per entrant (entry PV)':t.careCost, 'Technology cost per entrant (entry PV)':t.strategyCost,
          'Event cost per entrant (entry PV)':t.transitionCost, 'Undiscounted cost per entrant':t.undiscountedCost,
          'Undiscounted life-years per entrant':t.undiscountedLifeYears, 'Undiscounted QALYs per entrant':t.undiscountedQalys,
          'Patients alive at cycle boundary':cohortSize*r.trace[t.cycle].alive,
          'Mean utility per entrant':t.cycle === 0 ? null : t.undiscountedQalys/m.settings.cycleLength,
          'QALYs per entrant (entry PV)':t.qalys,
          ['Cohort cost ('+currency+', entry PV)']:cohortSize*t.cost,
          'Cohort QALYs (entry PV)':cohortSize*t.qalys});
      }
      for (const t of r.stateDetails || []) details.push({...base, Cycle:t.cycle, 'State ID':t.state, State:t.name,
        'Start proportion':t.start, 'End proportion':t.end, 'Reward occupancy proportion':t.occupancy,
        ['Discounted care cost ('+currency+')']:t.careCost, ['Discounted technology cost ('+currency+')']:t.strategyCost,
        'Discounted life-years':t.lifeYears,'Discounted QALYs':t.qalys});
    }
    rowsTable(w,'Branches','Markov cohort contexts',branches,'Each row is a standalone cohort or an embedded Markov node. Weighted totals include only the Markov contribution.');
    rowsTable(w,'Cohort by cycle','Cohort state probabilities and counts',cohort,'Includes cycle zero and all cycle boundaries. Conditional state proportions sum to 1 within each branch; weighted proportions sum to its reach probability.');
    rowsTable(w,'Cycle rewards','Costs and outcomes in every cycle',rewards,
      'Cycle 0 records the one-off cost per entrant. Mean utility includes all entrants, with zero utility after death. Cohort costs and QALYs use the expected number entering the branch. Entry PV discounts to cohort entry. Weighted values are per original person at model start.');
    rowsTable(w,'State rewards','State occupancy and rewards',details,'start/end/occupancy are conditional proportions among entrants. Reward fields are conditional per entrant, discounted to Markov entry.');
    if (cs.some(c => c.nodeId)) {
      const rows = result.results.map(r => {
        const branches = r.embeddedMarkov || [];
        const markovCost = branches.reduce((sum,b)=>sum+b.weightedCost,0);
        const markovEffect = branches.reduce((sum,b)=>sum+b.weightedEffect,0);
        return {Strategy:r.name, ['Tree rewards ('+currency+')']:r.cost-markovCost,
          ['Weighted Markov cost ('+currency+')']:markovCost, ['Strategy cost ('+currency+')']:r.cost,
          ['Tree rewards ('+label+')']:r.effect-markovEffect, ['Weighted Markov '+label]:markovEffect,
          ['Strategy '+label]:r.effect};
      });
      rowsTable(w,'Branch reconciliation','Tree rewards + weighted Markov contributions',rows,
        'Discounted to model start, per original person. Tree rewards are the strategy total less the weighted Markov processes. They include strategy, ancestor and node-entry payoffs.');
    }
    const paths=[],nodes=[],policies=[];for(const r of result.results||[]){for(const p of r.paths||[])paths.push({Strategy:r.name,Pathway:p.pathway||'',Route:p.path,
      'Joint probability':p.probability,['Complete path cost ('+currency+')']:p.cost,
      ['Weighted cost contribution ('+currency+')']:p.expectedCost,['Complete path '+label]:p.effect,
      ['Weighted '+label+' contribution']:p.expectedEffect,'Node ID':p.nodeId,'Strategy ID':r.id});for(const n of r.nodeDetails||[])nodes.push({'Strategy ID':r.id,Strategy:r.name,...flatten(n)});for(const p of r.policy||[])policies.push({'Strategy ID':r.id,Strategy:r.name,...flatten(p)});}rowsTable(w,'Pathway contributions','Decision-tree pathway contributions',paths,'Joint probabilities multiply conditional branches. Costs/outcomes include earlier tree rewards and complete Markov outcomes, where present.');rowsTable(w,'Tree calculations','Decision-tree node calculations',nodes,'Subtree values overlap and must not be added together. Sum the weighted cost and outcome contributions in Pathway contributions to reconcile a strategy total.');rowsTable(w,'Decision policy','Selected internal decisions',policies,'Internal decisions maximize NMB at the current WTP.');
    if(options.owsa?.valid){rowsTable(w,'One-way','One-way sensitivity',options.owsa.rows.map(r=>flatten(r)),'One-way changes relative to the recorded comparator and target.');rowsTable(w,'One-way curves','One-way parameter curves',(options.owsa.curves||[]).map(r=>flatten(r)),'Endpoint and intermediate results; parameter ranges are user assumptions.');}
    if(options.psa?.valid){rowsTable(w,'PSA draws','Probabilistic sensitivity draws',options.psa.draws.map((r,i)=>({Draw:i+1,...flatten(r)})),'Paired parameter draws; result values are those from the completed PSA.');rowsTable(w,'CEAC','Cost-effectiveness acceptability curve',options.psa.ceac.map(r=>flatten(r)),'Probabilities of highest NMB across all strategies.');}if(options.owsa?.valid||options.psa?.valid){const lines=[];if(options.owsa?.valid)lines.push(['One-way comparator ID',options.owsa.comparatorId],['One-way target ID',options.owsa.targetId],['One-way WTP',options.owsa.wtp],['One-way base incremental NMB',options.owsa.baseINMB]);if(options.psa?.valid)lines.push(['PSA comparator ID',options.psa.comparatorId],['PSA target ID',options.psa.targetId],['PSA WTP',options.psa.wtp],['PSA iterations',options.psa.iterations],['PSA seed',options.psa.seed],['PSA sampled parameters',(options.psa.uncertainParameters||[]).join(', ')],['CEAC maximum WTP',Math.max(...options.psa.ceac.map(r=>r.wtp))]);if (options.owsa?.valid) lines.unshift(['One-way comparison',strategyName(options.owsa.targetId)+' versus '+strategyName(options.owsa.comparatorId)]);
      if (options.psa?.valid) {
        lines.push(['PSA comparison',strategyName(options.psa.targetId)+' versus '+strategyName(options.psa.comparatorId)]);
        const description = policyDescription(options.psa,currency,oneUnit(project));
        if (description) lines.push(['Internal decision policy',description]);
        if (options.psa.fixedPolicy?.length) rowsTable(w,'PSA policy','Fixed base-case internal choices',options.psa.fixedPolicy.map(p=>({
          Strategy:strategyName(p.strategyId), 'Decision':p.nodeName, 'Fixed choice':p.selectedChildName, 'Node ID':p.nodeId,'Branch ID':p.selectedChildId})),
          'These base-case actions are held fixed during probabilistic analysis.');
      }
      textSheet(w,'Sensitivity settings','Completed sensitivity settings',lines);}
    return new Uint8Array(await w.xlsx.writeBuffer());
  }
  function slideBase(ppt,title,subtitle=''){const s=ppt.addSlide();s.background={color:C.white};s.addShape(ppt.ShapeType.rect,{x:0,y:0,w:13.333,h:.12,fill:{color:C.teal},line:{color:C.teal}});s.addText(title,{x:.52,y:.34,w:12.25,h:.55,fit:'shrink',fontFace:'Aptos Display',fontSize:25,bold:true,color:C.ink,margin:0,breakLine:false});if(subtitle)s.addText(subtitle,{x:.54,y:.99,w:12.1,h:.48,fit:'shrink',fontFace:'Aptos',fontSize:12,color:C.muted,margin:0});s.addText('ModelLab '+version()+' · '+creator(),{x:.55,y:7.12,w:11.6,h:.18,fontSize:8.5,color:C.muted,margin:0});s.addText(String(ppt._slides.length),{x:12.2,y:7.12,w:.5,h:.18,fontSize:8.5,color:C.muted,align:'right',margin:0});return s;}
  function tableSlide(ppt,title,headers,rows,widths,note=''){const chunks=[];let current=[],height=.46;for(const row of rows){const rowHeight=Math.max(.46,...row.map((value,i)=>Math.ceil(printable(value).length/Math.max(10,(widths[i]-.2)*12))*.19+.18));if(current.length&&(current.length>=9||height+rowHeight>4.9)){chunks.push(current);current=[];height=.46;}current.push(row);height+=rowHeight;}if(current.length)chunks.push(current);if(!chunks.length)chunks.push([]);chunks.forEach((chunk,idx)=>{const s=slideBase(ppt,title+(chunks.length>1?' ('+(idx+1)+'/'+chunks.length+')':''),note);const body=[headers.map(t=>({text:t,options:{bold:true,color:C.white,fill:C.ink}})),...chunk.map((r,i)=>r.map(t=>({text:printable(t),options:{fill:i%2?C.white:'F0F6F8'}})))];s.addTable(body,{x:.55,y:1.65,w:12.2,h:4.9,colW:widths,fontFace:'Aptos',fontSize:12,border:{type:'solid',pt:.5,color:C.line},color:C.ink,margin:.10,rowH:.46,autoPage:false,verbose:false,paraSpaceAfter:0,breakLine:false});});}
  function chartOpts(x,y,w,h,xLabel,yLabel,extra={}){return Object.assign({x,y,w,h,showLegend:true,legendPos:'b',legendFontFace:'Aptos',legendFontSize:10,showTitle:false,showCatName:false,showValue:false,showCatAxisTitle:!!xLabel,showValAxisTitle:!!yLabel,catAxisTitle:xLabel,valAxisTitle:yLabel,catAxisTitleFontSize:10,valAxisTitleFontSize:10,catAxisLabelFontSize:9,valAxisLabelFontSize:9,catAxisLabelColor:C.muted,valAxisLabelColor:C.muted,catAxisLineColor:C.line,valAxisLineColor:C.line,chartColors:PALETTE,showMarker:false,lineSize:2,showBorder:false,showCatName:false,catAxisLabelFrequency:'1',valGridLine:{color:'E6EDF2',width:1},catGridLine:{style:'none'},showSerName:false,showLeaderLines:false},extra);}
  function series(name,rows,key){return {name,labels:rows.map(r=>String(r.time)),values:rows.map(r=>Number(r[key]||0))};}
  function miniTitle(s,text,x,y,w){s.addText(text,{x,y,w,h:.3,fontSize:15,bold:true,color:C.ink,margin:0});}
  async function svgPng(svg){if(!global.document||!global.Image)return null;return new Promise(resolve=>{let done=false;const finish=value=>{if(done)return;done=true;resolve(value);};const image=new global.Image(),match=String(svg).match(/viewBox=["']\s*([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)["']/i),ratio=match?Number(match[3])/Number(match[4]):1.6;image.onload=()=>{try{const canvas=global.document.createElement('canvas');canvas.width=Math.min(2400,Math.round(1700*Math.min(1,ratio)));canvas.height=Math.round(canvas.width/ratio);const ctx=canvas.getContext('2d');if(!ctx)return finish(null);ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);finish({data:canvas.toDataURL('image/png'),ratio});}catch(_){finish(null);}};image.onerror=()=>finish(null);image.src='data:image/svg+xml;base64,'+base64Encode(svg);setTimeout(()=>finish(null),4000);});}
  function collectDiagrams(project,result,options={}){
    const diagrams=(options.charts||[]).filter(c=>/structure|diagram|decision tree/i.test(c.title||''));
    if(!global.document||!global.ModelCharts)return diagrams;
    function append(render,title){try{const div=global.document.createElement('div');render(div);for(const [i,svg] of Array.from(div.querySelectorAll('svg')).entries()){const label=title||svg.querySelector('title')?.textContent||'Model diagram '+(i+1);diagrams.push({title:label,svg:svg.outerHTML});}}catch(_){}}
    if(!diagrams.length&&global.ModelCharts.renderModelDiagram)append(div=>global.ModelCharts.renderModelDiagram(project,div));
    if(project.type==='tree'&&global.ModelCharts.renderDiagram){
      let count=0;function countNode(n){if(!n||count>12)return;count++;(n.children||[]).forEach(countNode);}(project.strategies||[]).forEach(s=>countNode(s.tree));
      if(project.strategies.length>1&&count>12)for(const strategy of project.strategies)append(div=>global.ModelCharts.renderDiagram(project,strategy,div),strategy.name+' — strategy diagram');
      for(const c of contexts(project,result).filter(c=>c.nodeId)){const strategy=c.model.strategies?.[0];if(!strategy)continue;const name=branchTitle(c);append(div=>global.ModelCharts.renderDiagram(c.model,strategy,div),name+' — state diagram');}
    }
    return diagrams;
  }
  function nativeStructure(ppt,project){const strategies=project.strategies||[],chunks=[];for(let i=0;i<strategies.length;i+=6)chunks.push(strategies.slice(i,i+6));for(const group of chunks){const s=slideBase(ppt,project.strategies.length>1?'Initial decision and model branches':'Markov cohort structure',project.strategies.length>1?(project.type==='markov'?'Each strategy follows its cohort through the modelled states.':'Each strategy leads to its own modelled outcomes.'):'This standalone model evaluates one cohort over repeated cycles.');const cy=3.5;s.addShape(ppt.ShapeType.rect,{x:.75,y:cy-.15,w:.3,h:.3,fill:{color:'D6E9FA'},line:{color:'1763A6'}});s.addText(project.strategies.length>1?'Choose strategy':'Cohort',{x:.55,y:cy+.3,w:1.3,h:.5,fontSize:13,bold:true,color:C.ink,margin:0,align:'center'});group.forEach((st,i)=>{const yy=1.65+i*.77;s.addShape(ppt.ShapeType.line,{x:1.08,y:Math.min(cy,yy+.23),w:1.18,h:Math.abs(yy+.23-cy),flipV:yy+.23<cy,line:{color:'94ADBB',width:1.2}});s.addShape(ppt.ShapeType.roundRect,{x:2.25,y:yy,w:4.25,h:.58,rectRadius:.05,fill:{color:C.pale},line:{color:C.line}});s.addText(st.name,{x:2.45,y:yy+.12,w:3.85,h:.32,fontSize:14,bold:true,color:C.ink,margin:0});let states=project.states?.length||0,nodes=0,markovs=0;function walk(n){if(!n)return;nodes++;if(n.type==='markov'){markovs++;states+=n.markovModel?.states?.length||0;}(n.children||[]).forEach(walk);}walk(st.tree);const description=project.type==='markov'?states+' health states · '+project.settings.cycles+' cycles':markovs?markovs+' Markov process'+(markovs===1?'':'es')+' · '+states+' state definitions':nodes+' pathway nodes';s.addText(description,{x:6.8,y:yy+.12,w:5.8,h:.34,fontSize:13,color:C.muted,margin:0});});s.addText('Overview. The editable model and Excel input workbook preserve the complete structure.',{x:.55,y:6.58,w:12,h:.3,fontSize:10.5,color:C.muted,margin:0});}}
  async function presentation(project,result,options={}){if(!result?.valid)throw new Error('Run the current model before exporting PowerPoint.');const Pptx=global.pptxgen||global.PptxGenJS;if(!Pptx)throw new Error('PowerPoint export library is unavailable. Open the complete ModelLab HTML.');const ppt=new Pptx();ppt.layout='LAYOUT_WIDE';ppt.author=creator();ppt.subject='Health-economic model results';ppt.title=project.name;ppt.company='ModelLab';ppt.lang='en-GB';ppt.theme={headFontFace:'Aptos Display',bodyFontFace:'Aptos',lang:'en-GB'};
    const currency=project.settings.currency||'Cost units',effect=unit(project),results=result.results||[],cs=contexts(project,result),runWtp=result.settings?.wtp??project.settings.wtp,comparator=results.find(r=>r.id===result.comparatorId)||results[0];
    const cover=slideBase(ppt,project.name,'Health-economic model results');cover.addText(project.description||'Decision analysis with transparent assumptions and reproducible model inputs.',{x:.65,y:1.7,w:11.6,h:1.05,fontSize:22,color:C.ink,margin:0});cover.addText(project.type==='tree'?'Decision tree'+(cs.length?' with Markov branches':''):'Markov cohort model',{x:.65,y:3.23,w:11.6,h:.46,fontSize:19,bold:true,color:C.teal,margin:0});cover.addText(results.length+' strateg'+(results.length===1?'y':'ies')+' · '+effect+' · '+currency+(results.length>1?'\nComparator: '+(comparator?.name||'—')+'\nWillingness to pay: '+fmt(runWtp,2)+' '+currency+' per '+oneUnit(project):'\nStandalone cohort analysis'),{x:.65,y:3.95,w:11.6,h:1.28,fontSize:16,color:C.muted,margin:0,breakLine:false});cover.addText('Exported '+new Date().toISOString().slice(0,10)+' · Results are a snapshot of this model run.',{x:.65,y:6.25,w:11.6,h:.35,fontSize:11,color:C.muted,margin:0});
    nativeStructure(ppt,project);
    const diagrams=collectDiagrams(project,result,options);
    for(const diagram of diagrams){const image=diagram.png?{data:diagram.png,ratio:diagram.ratio||1.6}:diagram.svg?await svgPng(diagram.svg):null;if(image){const s=slideBase(ppt,diagram.title||'Complete model diagram','Diagram exported from the current model.');let width=12.1,height=5.35;if(width/height>image.ratio)width=height*image.ratio;else height=width/image.ratio;s.addImage({data:image.data,x:(13.333-width)/2,y:1.5+(5.35-height)/2,w:width,h:height});}}
    const settingRows=[['Outcome',effect],['Cost unit',currency],['Cost discount',fmt(project.settings.discountCost*100,2)+'% per year'],['Outcome discount',fmt(project.settings.discountEffect*100,2)+'% per year'],['Starting cohort',fmt(project.settings.cohort,0)],['Willingness to pay',fmt(runWtp,2)+' '+currency+' / '+oneUnit(project)],['Reward timing',project.type==='markov'?project.settings.timing:(cs.length?'Tree payoffs at node times. Each Markov branch has its own reward timing.':'Tree payoffs at node times.')],['Comparator',comparator?.name||'']];if(results.length===1){settingRows.splice(settingRows.findIndex(r=>r[0]==='Comparator'),1);settingRows.splice(settingRows.findIndex(r=>r[0]==='Willingness to pay'),1);}if(result.followUp?.length)settingRows.push(['Cohort follow-up',result.followUp.map(b=>b.strategy+' / '+b.path+': years '+fmt(b.entry,4)+' to '+fmt(b.end,4)).join(' · ')]);
    if(project.type==='markov')settingRows.splice(2,0,['Horizon',project.settings.cycles+' cycles × '+project.settings.cycleLength+' years']);tableSlide(ppt,'Evaluation assumptions',['Setting','Value'],settingRows,[4.1,8.1],'Costs and outcomes are reported per original person.');
    if(results.length>1){tableSlide(ppt,'Cost-effectiveness results',['Strategy','Cost ('+currency+')',effect,'Δ cost','Δ '+effect,'ICER','Status'],(result.cea||[]).map(r=>[r.name,fmt(r.cost,2),fmt(r.effect,5),fmt(r.deltaCost,2),fmt(r.deltaEffect,5),fmt(r.icer,2),r.status]),[2.7,1.6,1.35,1.45,1.35,1.4,2.35],'Increments versus '+(comparator?.name||'comparator')+'; ICER units: '+currency+' per '+oneUnit(project)+'.');}else tableSlide(ppt,'Standalone cohort totals',['Cohort','Cost ('+currency+')',effect],results.map(r=>[r.name,fmt(r.cost,2),fmt(r.effect,5)]),[5.2,3.5,3.5],'Expected discounted totals per starting person. A second strategy is needed for an incremental comparison.');
    if(results.length>1){
      const front=frontierRows(result);
      tableSlide(ppt,'Sequential cost-effectiveness frontier',
        ['Strategy','Frontier status','Previous efficient strategy','Incremental cost','Incremental outcome','Sequential ICER'],
        front.map(r=>[r.strategy,r.status,r.previous||'—',fmt(r.deltaCost,2),fmt(r.deltaEffect,5),fmt(r.icer,2)]),
        [2.35,2.35,2.25,1.65,1.65,1.95],
        'Read down the efficient strategies in increasing order of effect. Sequential ICER in '+currency+' per '+oneUnit(project)+'.');
    }
    if(results.length>1){const s=slideBase(ppt,'Cost and health outcomes','Each point is an alternative strategy; use the CEA table to assess dominance and incremental results.');s.addChart(ppt.ChartType.scatter,[{name:effect,values:results.map(r=>r.effect)},{name:'Expected cost',labels:results.map(r=>r.name),values:results.map(r=>r.cost)}],chartOpts(.65,1.65,7.4,4.9,effect,'Cost ('+currency+')',{showLegend:false,showMarker:true,lineSize:0,markerSize:7,showLine:false}));const plotted=results.slice(0,5);
      s.addText(plotted.map(r=>r.name+'\n'+fmt(r.effect,4)+' '+effect+' · '+fmt(r.cost,2)+' '+currency).join('\n\n')+
        (results.length>plotted.length?'\n\nAll '+results.length+' strategies are in the comparison table.':''),
        {x:8.55,y:1.7,w:4.1,h:5.0,fontSize:13,fit:'shrink',color:C.ink,margin:0});}
    if(results.length>1){const nmb=slideBase(ppt,'Net monetary benefit','At WTP '+fmt(runWtp,2)+' '+currency+' per '+oneUnit(project)+'. Highest NMB is preferred at this threshold.'+(runWtp===0?' At zero WTP, the ranking follows cost alone.':''));nmb.addChart(ppt.ChartType.bar,[{name:'NMB',labels:(result.cea||[]).map(r=>r.name),values:(result.cea||[]).map(r=>r.nmb)}],chartOpts(.7,1.65,11.9,4.95,'Strategy','NMB ('+currency+')',{showLegend:false,barDir:'col',valAxisLabelFormatCode:'#,##0.00',valAxisMinVal:Math.min(0,...(result.cea||[]).map(r=>r.nmb)),valAxisMaxVal:Math.max(0,...(result.cea||[]).map(r=>r.nmb))*1.1||1,showValue:true,dataLabelPosition:'outEnd',dataLabelFormatCode:'#,##0.00'}));}
    for(const c of cs){const m=c.model,r=c.result,cycleRows=[{time:0,cost:r.initialCost||0,effect:0,cumulativeCost:r.initialCost||0,cumulativeEffect:0},...(r.rewards||[])],description=branchTitle(c),conditional=c.nodeId?'Conditional on Markov entry (reach '+fmt(c.probability*100,3)+'%, entry year '+fmt(c.startTime,3)+'). ':'',freq=String(Math.max(1,Math.ceil((r.trace?.length||1)/9)));
      const survival=slideBase(ppt,description+' — cohort over time',conditional+'State probabilities are among entrants.');miniTitle(survival,'Survival',.65,1.55,5.9);survival.addChart(ppt.ChartType.line,[series('Alive',r.trace,'alive')],chartOpts(.55,1.95,6.0,4.5,'Years since Markov entry','Proportion alive',{showLegend:false,valAxisMinVal:0,valAxisMaxVal:1,valAxisLabelFormatCode:'0%',catAxisLabelFrequency:freq}));miniTitle(survival,'State membership',6.85,1.55,5.9);const states=m.states||[];survival.addChart(ppt.ChartType.line,states.slice(0,8).map(st=>({name:st.name,labels:r.trace.map(t=>String(t.time)),values:r.trace.map(t=>t.states[st.id])})),chartOpts(6.65,1.95,6.05,4.5,'Years since Markov entry','State proportion',{valAxisMinVal:0,valAxisMaxVal:1,valAxisLabelFormatCode:'0%',catAxisLabelFrequency:freq}));if(states.length>8)survival.addText('First 8 states shown; all states and cycles are in the Excel results.',{x:6.85,y:6.58,w:5.6,h:.26,fontSize:9.5,color:C.muted,margin:0});
      const cycle=slideBase(ppt,description+' — costs and outcomes',conditional+'Values are per entrant, discounted to Markov entry; cycle 0 includes initial cost.');miniTitle(cycle,'Cost per cycle',.65,1.55,5.9);cycle.addChart(ppt.ChartType.line,[series('Cost',cycleRows,'cost')],chartOpts(.55,1.95,6.05,4.5,'Years since entry',currency+' per entrant',{showLegend:false,catAxisLabelFrequency:freq}));miniTitle(cycle,effect+' per cycle',6.85,1.55,5.9);cycle.addChart(ppt.ChartType.line,[series(effect,cycleRows,'effect')],chartOpts(6.65,1.95,6.05,4.5,'Years since entry',effect+' per entrant',{showLegend:false,catAxisLabelFrequency:freq}));
      const cum=slideBase(ppt,description+' — cumulative results',conditional+'Totals include the Markov initial cost.'+(c.nodeId?' Earlier tree rewards are in the overall CEA table.':''));miniTitle(cum,'Cumulative cost',.65,1.55,5.9);cum.addChart(ppt.ChartType.line,[series('Cost',cycleRows,'cumulativeCost')],chartOpts(.55,1.95,6.05,4.5,'Years since entry',currency+' per entrant',{showLegend:false,catAxisLabelFrequency:freq}));miniTitle(cum,'Cumulative '+effect,6.85,1.55,5.9);cum.addChart(ppt.ChartType.line,[series(effect,cycleRows,'cumulativeEffect')],chartOpts(6.65,1.95,6.05,4.5,'Years since entry',effect+' per entrant',{showLegend:false,catAxisLabelFrequency:freq}));
    }
    if(project.type==='tree')for(const r of results){if(r.paths?.length)tableSlide(ppt,r.name+' — pathway contributions',['Pathway','Joint probability','Path cost','Expected cost','Path outcome','Expected outcome'],r.paths.map(p=>[p.pathway||p.label||p.path,fmt(p.probability,8),fmt(p.cost,3),fmt(p.expectedCost??p.probability*p.cost,5),fmt(p.effect,5),fmt(p.expectedEffect??p.probability*p.effect,7)]),[3.2,1.6,1.7,1.8,1.8,2.1],'Costs in '+currency+'; outcome in '+effect+'. Complete path payoffs include earlier rewards.');}
    if(options.owsa?.valid&&options.owsa.rows?.length){const s=slideBase(ppt,'One-way sensitivity analysis','Target '+(results.find(r=>r.id===options.owsa.targetId)?.name||options.owsa.targetId)+' versus '+(results.find(r=>r.id===options.owsa.comparatorId)?.name||options.owsa.comparatorId)+'. WTP '+fmt(options.owsa.wtp,2)+' '+currency+' / '+oneUnit(project)+'.');const rows=options.owsa.rows.slice(0,16);s.addChart(ppt.ChartType.bar,[{name:'Lowest sampled INMB',labels:rows.map(r=>r.parameter),values:rows.map(r=>r.minINMB)},{name:'Highest sampled INMB',labels:rows.map(r=>r.parameter),values:rows.map(r=>r.maxINMB)}],chartOpts(.6,1.65,12.0,4.95,'Parameter','Incremental NMB ('+currency+')',{barDir:'bar',showValue:false}));if(options.owsa.rows.length>16)s.addText('First 16 parameters shown; full one-way results are in Excel.',{x:.65,y:6.7,w:12,h:.22,fontSize:9,color:C.muted,margin:0});}
    if(options.psa?.valid&&options.psa.draws?.length){const all=options.psa.draws,step=Math.max(1,Math.ceil(all.length/5000)),draws=all.filter((_,i)=>i%step===0),s=slideBase(ppt,'Probabilistic cost-effectiveness plane','Target '+(results.find(r=>r.id===options.psa.targetId)?.name||options.psa.targetId)+' versus '+(results.find(r=>r.id===options.psa.comparatorId)?.name||options.psa.comparatorId)+'; '+all.length+' draws, seed '+options.psa.seed+'.');s.addChart(ppt.ChartType.scatter,[{name:'Incremental '+effect,values:draws.map(r=>r.effect)},{name:'PSA draws',values:draws.map(r=>r.cost)}],chartOpts(.7,1.65,11.9,4.95,'Incremental '+effect,'Incremental cost ('+currency+')',{showLegend:false,showMarker:true,lineSize:0,markerSize:3,showLine:false}));s.addText((step>1?'Every '+step+'th draw shown; all draws are in Excel. ':'')+'Costs and outcomes are paired within each sampled parameter set.',{x:.7,y:6.68,w:11.9,h:.25,fontSize:9.5,color:C.muted,margin:0});}
    if(options.psa?.valid&&options.psa.ceac?.length){const s=slideBase(ppt,'Cost-effectiveness acceptability','Completed PSA: '+options.psa.iterations+' draws; seed '+options.psa.seed+'. Each draw compares all strategies at each threshold. '+policyDescription(options.psa,currency,oneUnit(project)));const rows=options.psa.ceac;s.addChart(ppt.ChartType.line,results.map(r=>({name:r.name,labels:rows.map(x=>String(x.wtp)),values:rows.map(x=>x.probabilities[r.id]||0)})),chartOpts(.6,1.65,12.0,4.95,'WTP ('+currency+' / '+oneUnit(project)+')','Probability of highest NMB',{valAxisMinVal:0,valAxisMaxVal:1,valAxisLabelFormatCode:'0%',catAxisLabelFrequency:String(Math.max(1,Math.ceil(rows.length/8)))}));}
    const notes=[['Interpretation','Results depend on the model structure, sources, horizon and assumptions. Validate them before informing real-world decisions.'],['Uncertainty',options.psa?.valid?'PSA included: '+options.psa.iterations+' draws; seed '+options.psa.seed+'.':'No completed PSA is included in this export.'],['Source / provenance',project.provenance||'User-supplied model inputs.'],['Model notes',project.notes||'No additional notes supplied.'],['Acknowledgement',global.ModelLabLegal?.acknowledgement||'Developed using ModelLab, created by '+creator()+'.']];tableSlide(ppt,'Sources and interpretation',['Topic','Note'],notes.map(([a,b])=>[a,String(b).length>1200?String(b).slice(0,1190)+'…':b]),[2.7,9.5],'Full input provenance and notes are preserved in the model and input workbook.');
    if(ppt._slides.length>150)throw new Error('This model would create more than 150 slides. Use Excel results for the complete detailed output.');
    return new Uint8Array(await ppt.write({outputType:'uint8array',compression:true}));
  }
  global.ModelExports={parametersWorkbook,importParametersWorkbook,resultsWorkbook,presentation,mime:{xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'},_inputSpecs:inputSpecs,_contexts:contexts,_collectDiagrams:collectDiagrams};
})(typeof window!=='undefined'?window:globalThis);
