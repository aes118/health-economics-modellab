/* Student uncertainty workspace. All calculations use the current model as the base case. */
(function studentSensitivity(global) {
  'use strict';
  const esc = value => global.SimpleFields.esc(value);
  const num = value => typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString(undefined, {maximumSignificantDigits:7}) : '—';
  const measure = (value, unit) => num(value) + (unit ? (unit==='%'?'':' ') + unit : '');
  const title = item => [item.group,item.label].filter(Boolean).join(' › ');
  const button = (action,label,style='',attrs='') => '<button type="button" class="btn '+style+'" data-ss-action="'+
    action+'" '+attrs+'>'+esc(label)+'</button>';
  const select = (key,label,choices) => '<label><span>'+esc(label)+'</span><select data-ss-field="'+key+'">'+choices+'</select></label>';
  const option = (value,label,current) => '<option value="'+esc(value)+'"'+(value===current?' selected':'')+'>'+esc(label)+'</option>';
  const table = (caption,headers,body) => '<div class="table-scroll"><table class="data-table ss-table"><caption>'+esc(caption)+
    '</caption><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
  const errorsBox = messages => messages?.length ? '<div class="notice error ss-errors" role="alert" data-ss-error>'+
    messages.map(m=>'<p>'+esc(m)+'</p>').join('')+'</div>' : '';
  const warningNotes = messages => messages?.length ? '<details class="ss-notes"><summary>Model notes ('+messages.length+
    ')</summary><ul>'+messages.map(m=>'<li>'+esc(m)+'</li>').join('')+'</ul></details>' : '';

  function mount(host,project,options={}) {
    const session=options.session || {};
    const catalog=global.ModelSensitivityInputs.catalog(project);
    const byKey=new Map(catalog.map(item=>[item.key,item]));
    const analysis=global.ModelSensitivityAnalysis;
    const arms=project.strategies, pair=arms.length>=2;
    const currency=project.settings.currency;
    const cost=currency?'Cost ('+currency+')':'Cost';
    const outcome=global.ModelEngine.outcomeLabel(project);
    const canValue=pair && Number(project.settings.wtp)>0;
    let saved=Array.isArray(project.analysis?.studentScenarios)?project.analysis.studentScenarios:[];
    let oneWay=null, comparison=null, errors=[], notice='';
    session.mode ||= 'oneway';
    session.ranges ||= [];
    if (session.draft?.id && !session.draft.isNew && !saved.some(s=>s.id===session.draft.id)) session.draft=null;
    if (!arms.some(a=>a.id===session.comparatorId)) session.comparatorId=arms.find(a=>a.id===options.comparatorId)?.id || arms[0]?.id;
    if (!arms.some(a=>a.id===session.targetId) || (pair && session.targetId===session.comparatorId)) {
      session.targetId=arms.find(a=>a.id===options.targetId && a.id!==session.comparatorId)?.id ||
        arms.find(a=>a.id!==session.comparatorId)?.id || arms[0]?.id;
    }
    const metrics=pair?[['deltaCost','Difference in cost'],['deltaEffect','Difference in '+outcome],
      ['cost','Selected strategy · '+cost],['effect','Selected strategy · '+outcome],
      ...(canValue?[['inmb','Incremental net monetary benefit']]:[])]:[['cost',cost],['effect',outcome]];
    if (!metrics.some(([key])=>key===session.metric)) session.metric=metrics[0][0];
    const analysisOptions=()=>({targetId:session.targetId,comparatorId:pair?session.comparatorId:undefined,metric:session.metric});
    const name=id=>arms.find(a=>a.id===id)?.name || '';
    const scenarioMode=()=>session.mode==='scenarios';
    const activeRows=()=>scenarioMode() ? session.draft?.overrides || [] : session.ranges;
    const inputLabel=ref=>byKey.has(ref.key)?title(byKey.get(ref.key)):ref.label || 'Removed input';
    function armControls() {
      if (!pair) return '<p class="ss-context">'+esc(name(session.targetId))+' · Expected results per person entering the cohort</p>';
      const selector=(key,label,current)=>select(key,label,arms.map(a=>option(a.id,a.name,current)).join(''));
      return '<div class="ss-context ss-choices">'+selector('comparator','Comparator',session.comparatorId)+
        selector('target','Strategy to compare',session.targetId)+
        '<p>Differences are the chosen strategy minus its comparator, per person entering the model.</p></div>';
    }
    function inputPicker(rows) {
      const used=new Set(rows.map(row=>row.key)), groups=new Map();
      for(const item of catalog) {
        if(used.has(item.key)) continue;
        if(!groups.has(item.group)) groups.set(item.group,[]);
        groups.get(item.group).push(item);
      }
      const choices=Array.from(groups,([group,items])=>'<optgroup label="'+esc(group)+'">'+items.map(i=>
        option(i.key,i.label+(i.unit?' ('+i.unit+')':''),null)).join('')+'</optgroup>').join('');
      return '<div class="ss-picker">'+select('add-input','Model input','<option value="">Choose an input…</option>'+choices)+
        button('add-input','Add input','','disabled')+'</div>';
    }
    function numberInput(key,row,item) {
      const label=(key==='low'?'Low':key==='high'?'High':'Scenario value')+(item.unit?' ('+item.unit+')':'')+' for '+title(item);
      const bounds=['min','max'].filter(s=>Number.isFinite(item[s])).map(s=>' '+s+'="'+esc(item[s])+'"').join('');
      return '<input type="number" step="'+(item.integer?'1':'any')+'"'+bounds+' data-ss-field="'+key+'" aria-label="'+esc(label)+
        '" value="'+esc(row[key]??'')+'">';
    }
    function selectedInputs(rows,scenario) {
      if(!rows.length) return '';
      const body=rows.map(row=>{
        const item=byKey.get(row.key);
        const staleUnit=item && row.unit!=null && row.unit!==item.unit;
        const label=item?'<b>'+esc(item.label)+'</b><small>'+esc(item.group)+'</small>':esc(inputLabel(row));
        const note=!item?'This input is no longer available. Remove or replace it.':staleUnit?'The units have changed. Remove and re-add this input.':item.note;
        const cells=(scenario?['value']:['low','high']).map(k=>'<td>'+(!item || staleUnit?esc(row[k]??'—'):numberInput(k,row,item))+'</td>').join('');
        return '<tr data-ss-key="'+esc(row.key)+'"><th scope="row">'+label+(note?'<small>'+esc(note)+'</small>':'')+
          '</th><td>'+(item?esc(measure(item.base,item.unit)):'—')+'</td>'+cells+'<td>'+
          button('remove-input','Remove','small','aria-label="Remove '+esc(inputLabel(row))+'"')+'</td></tr>';
      }).join('');
      return table(scenario?'Scenario inputs':'One-way ranges',['Input','Base value',...(scenario?['Scenario value']:['Low','High']),''],body);
    }
    function headers() {
      return pair?[name(session.comparatorId)+' · '+cost,name(session.comparatorId)+' · '+outcome,
        name(session.targetId)+' · '+cost,name(session.targetId)+' · '+outcome,'Difference in cost','Difference in '+outcome,
        ...(canValue?['Incremental net monetary benefit']:[])]:[cost,outcome];
    }
    function cells(result) {
      const comparator=result.strategies.find(a=>a.id===session.comparatorId);
      const values=pair?[comparator?.cost,comparator?.effect,result.cost,result.effect,result.deltaCost,result.deltaEffect,
        ...(canValue?[result.inmb]:[])]:[result.cost,result.effect];
      return values.map(v=>'<td>'+esc(num(v))+'</td>').join('');
    }
    function ranking(result) {
      if(result.rows.length<2) return '';
      const base=result.base[result.metric], label=metrics.find(([key])=>key===result.metric)?.[1] || session.metric;
      const low=Math.min(base,...result.rows.map(r=>r.min)),high=Math.max(base,...result.rows.map(r=>r.max));
      const position=v=>high>low?Math.min(100,Math.max(0,(v-low)/(high-low)*100)):50;
      return '<h4>Which input has the largest effect?</h4><p class="help">Bars span the lowest to highest '+esc(label.toLowerCase())+
        ' across tested values. The vertical mark is the base case.</p><ol class="ss-ranking">'+result.rows.map(r=>'<li><div><b>'+
        esc(byKey.get(r.key)?.label||r.label)+'</b><small>'+esc(byKey.get(r.key)?.group||'')+
        '</small></div><div class="ss-scale" aria-hidden="true"><i style="left:'+position(r.min)+'%;width:'+
        (position(r.max)-position(r.min))+'%"></i><b style="left:'+position(base)+'%"></b></div><span>'+esc(num(r.min))+' to '+
        esc(num(r.max))+'</span></li>').join('')+'</ol>';
    }
    function oneWayResults() {
      if(!oneWay?.valid) return '';
      const body=['<tr><th scope="row">Base case</th><td>—</td>'+cells(oneWay.base)+'</tr>'];
      for(const r of oneWay.rows) {
        const input=byKey.get(r.key);
        for(const key of ['low','high']) body.push('<tr><th scope="row">'+esc(input?.label||r.label)+'<small>'+
          esc(input?.group||'')+'</small></th><td>'+(key==='low'?'Low':'High')+' · '+esc(measure(r[key],r.unit))+
          '</td>'+cells(r[key+'Result'])+'</tr>');
      }
      return '<section class="card ss-results" data-ss-oneway-results><h3>One-way results</h3>'+ranking(oneWay)+
        table('Expected results per person',['Input','Tested value',...headers()],body.join(''))+warningNotes(oneWay.warnings)+'</section>';
    }
    function rangeEditor() {
      const metric=session.ranges.length>1?select('metric','Rank inputs by',metrics.map(([k,l])=>option(k,l,session.metric)).join('')):'';
      return '<section class="card"><h3>One-way sensitivity analysis</h3><p>Enter a plausible range for each input. Each run varies one input and keeps the others at their base values.</p>'+
        inputPicker(session.ranges)+selectedInputs(session.ranges,false)+'<div class="ss-actions">'+metric+
        button('run','Run one-way analysis','primary',session.ranges.length?'':'disabled')+'</div>'+errorsBox(errors)+'</section>'+oneWayResults();
    }
    function scenarioEditor() {
      const draft=session.draft;
      if(!draft) return '';
      return '<section class="card" data-ss-draft><h3>'+(draft.isNew?'New scenario':'Edit scenario')+
        '</h3><label class="ss-name"><span>Scenario name</span><input type="text" data-ss-field="name" value="'+esc(draft.name)+
        '"></label>'+inputPicker(draft.overrides)+selectedInputs(draft.overrides,true)+'<div class="ss-actions">'+
        button('save-scenario','Save scenario','primary')+button('cancel-scenario','Cancel')+'</div>'+errorsBox(errors)+'</section>';
    }
    function scenarioResults() {
      if(!comparison) comparison=analysis.compareScenarios(project,saved,analysisOptions());
      const columns=headers(), calculated=new Map((comparison.rows||[]).map(r=>[r.id,r]));
      const body=comparison.valid?['<tr><th scope="row">Base case</th><td>Current model inputs</td>'+cells(comparison.base)+'<td></td></tr>']:[];
      for(const s of saved) {
        const r=calculated.get(s.id), changes=Array.isArray(s.overrides)?s.overrides:[];
        const assumptions=changes.map(ref=>{
          const input=byKey.get(ref.key);
          return '<li>'+esc(inputLabel(ref))+' · '+esc((input?num(input.base)+' → ':'')+measure(Number(ref.value),ref.unit))+'</li>';
        }).join('');
        const lock=session.draft?' disabled':'';
        const actions=button('edit-scenario','Edit','small','data-ss-id="'+esc(s.id)+'" aria-label="Edit '+esc(s.name)+'"'+lock)+
          button('delete-scenario','Delete','small','data-ss-id="'+esc(s.id)+'" aria-label="Delete '+esc(s.name)+'"'+lock);
        body.push('<tr data-ss-id="'+esc(s.id)+'"><th scope="row">'+esc(s.name)+'</th><td><ul>'+assumptions+'</ul></td>'+
          (r?.valid?cells(r.result):'<td colspan="'+columns.length+'">'+errorsBox(r?.errors?.length?r.errors:['Results unavailable for the current base model.'])+'</td>')+
          '<td><div class="ss-row-actions">'+actions+'</div></td></tr>');
      }
      return '<section class="card ss-results" data-ss-scenario-results><div class="ss-heading"><h3>Saved scenarios</h3>'+
        (session.draft?'':button('new-scenario','New scenario','primary'))+
        '</div><p>Compare several assumptions together. Saved scenarios run against the current base case and travel with your model JSON.</p>'+
        errorsBox(comparison.errors)+table('Scenario comparison per person',['Scenario','Changed assumptions',...columns,''],body.join(''))+
        (!session.draft?errorsBox(errors):'')+'</section>';
    }
    function render(focus) {
      const tab=(key,label)=>button(key,label,session.mode===key?'active':'','aria-pressed="'+(session.mode===key)+'"');
      host.innerHTML='<div class="simple-workspace ss-workspace" data-student-sensitivity><h2>Sensitivity</h2>'+armControls()+
        '<div class="ss-tabs" role="group" aria-label="Sensitivity method">'+tab('oneway','One-way analysis')+tab('scenarios','Saved scenarios')+
        '</div>'+(scenarioMode()?scenarioEditor()+scenarioResults():rangeEditor())+'<p class="pw-feedback" role="status">'+esc(notice)+'</p></div>';
      if(focus) host.querySelector(focus)?.focus({preventScroll:true});
    }
    function clearOutput() {
      errors=[]; notice='';
      host.querySelectorAll('.ss-errors').forEach(el=>{if(!el.closest('[data-ss-scenario-results]')) el.remove();});
      host.querySelector('[role="status"]')?.replaceChildren();
      if(!scenarioMode()) {oneWay=null; host.querySelector('[data-ss-oneway-results]')?.remove();}
    }
    function run() {
      oneWay=analysis.oneWay(project,session.ranges,analysisOptions());
      errors=oneWay.errors || []; notice=oneWay.valid?'One-way analysis complete.':'';
    }
    function save(next,message) {
      if(typeof options.onSave!=='function'){errors=['Saving is unavailable.'];return;}
      const previous=session.draft;
      session.draft=null;
      if(options.onSave(next)===false){errors=['The scenario could not be saved.'];session.draft=previous;return;}
      saved=next; comparison=null; notice=message;
    }
    function saveDraft() {
      const draft=session.draft;
      if(!draft) return;
      const name=draft.name.trim();
      if(!name){errors=['Enter a scenario name.'];return;}
      if(saved.some(s=>s.id!==draft.id && String(s.name).trim().toLowerCase()===name.toLowerCase())){errors=['Choose a different name so the scenarios can be distinguished.'];return;}
      if(!draft.overrides.length){errors=['Add at least one changed input.'];return;}
      const scenario={id:draft.id,name,overrides:draft.overrides.map(ref=>({...ref,value:String(ref.value??'').trim()===''?'':Number(ref.value)}))};
      const test=analysis.compareScenarios(project,[scenario],analysisOptions());
      if(!test.valid || !test.rows[0]?.valid){errors=test.valid?test.rows[0].errors:test.errors;return;}
      save(draft.isNew?[...saved,scenario]:saved.map(s=>s.id===draft.id?scenario:s),'Saved '+name+'.');
    }
    host.oninput=event=>{
      const el=event.target,key=el.dataset.ssField;
      if(!['name','low','high','value'].includes(key))return;
      if(key==='name')session.draft.name=el.value;
      else {const row=activeRows().find(r=>r.key===el.closest('[data-ss-key]')?.dataset.ssKey);if(row)row[key]=el.value;}
      clearOutput();
    };
    host.onchange=event=>{
      const el=event.target,key=el.dataset.ssField;
      if(key==='add-input'){el.closest('.ss-picker').querySelector('button').disabled=!el.value;return;}
      if(!['metric','target','comparator'].includes(key))return;
      errors=[];notice='';
      if(key==='metric')session.metric=el.value;
      else {
        const changed=key==='target'?'targetId':'comparatorId',other=key==='target'?'comparatorId':'targetId';
        if(el.value===session[other]) session[other]=session[changed];
        session[changed]=el.value;comparison=null;
      }
      if(oneWay)run();
      render('[data-ss-field="'+key+'"]');
    };
    host.onclick=event=>{
      const el=event.target.closest('button[data-ss-action]');
      if(!el || el.disabled)return;
      const action=el.dataset.ssAction;
      errors=[];notice='';let focus='';
      if(action==='oneway' || action==='scenarios'){session.mode=action;focus='[data-ss-action="'+action+'"]';}
      else if(action==='add-input'){
        const input=byKey.get(host.querySelector('[data-ss-field="add-input"]')?.value);
        if(!input || activeRows().some(r=>r.key===input.key))return;
        const ref={key:input.key,unit:input.unit,label:title(input)};
        if(scenarioMode())session.draft.overrides.push({...ref,value:input.base});
        else{session.ranges.push({...ref,low:input.low??'',high:input.high??''});oneWay=null;}
      }else if(action==='remove-input'){
        const key=el.closest('[data-ss-key]').dataset.ssKey;
        if(scenarioMode())session.draft.overrides=session.draft.overrides.filter(r=>r.key!==key);
        else{session.ranges=session.ranges.filter(r=>r.key!==key);oneWay=null;}
        focus='[data-ss-field="add-input"]';
      }else if(action==='run')run();
      else if(action==='new-scenario'){
        const id=global.crypto?.randomUUID?.() || 'scenario-'+Date.now()+'-'+Math.random().toString(36).slice(2);
        session.draft={id,isNew:true,name:'',overrides:[]};focus='[data-ss-field="name"]';
      }else if(action==='edit-scenario'){
        const existing=saved.find(s=>s.id===el.dataset.ssId);if(!existing)return;
        session.draft=JSON.parse(JSON.stringify(existing));focus='[data-ss-field="name"]';
      }else if(action==='cancel-scenario'){session.draft=null;focus='[data-ss-action="new-scenario"]';}
      else if(action==='save-scenario')saveDraft();
      else if(action==='delete-scenario'){
        const existing=saved.find(s=>s.id===el.dataset.ssId);
        if(!existing || !global.confirm('Delete saved scenario “'+existing.name+'”?'))return;
        save(saved.filter(s=>s.id!==existing.id),'Deleted '+existing.name+'.');
      }
      if(host.isConnected)render(focus);
    };
    render();
  }
  global.StudentSensitivity={mount};
})(typeof window === 'undefined' ? globalThis : window);
