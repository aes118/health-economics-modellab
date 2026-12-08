(function () {
  'use strict';
  const STORE = 'health-economics-modellab-v1';
  const $ = (s, root = document) => root.querySelector(s);
  const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const copy = x => JSON.parse(JSON.stringify(x));
  const uid = prefix => prefix + '_' + Math.random().toString(36).slice(2, 10);
  const finite = x => typeof x === 'number' && Number.isFinite(x);
  const fmt = (x, digits = 3) => finite(x) ? x.toLocaleString(undefined, {maximumFractionDigits: digits}) : '—';
  const state = {project:null, strategyId:null, nodeId:null, tab:'build', buildTab:'diagram', result:null,
    owsa:null, psa:null, stale:false, errors:[], warnings:[], history:[], future:[], autosave:'',
    busy:false, cancelPSA:false, progress:0, comparatorId:null, targetId:null, iterations:1000,
    seed:12345, policyMode:'reoptimize', wtpMax:50000, sensitivityParams:null, showTransitionCosts:false, treeDiagramMode:'all', inputStrategyId:null, branchContext:null, ioBusy:false, ioMessage:''};
  let toastTimer, modalPreviousFocus, inputsController;
  let fullEditor = false;
  let rejectedEdit = '', rejectedField = '';
  function editKey(control){
    const d=control.dataset;
    return JSON.stringify([state.strategyId,state.nodeId,control.id,d.pwOwner,d.pwField,d.smField,d.state,d.from,d.to]);
  }
  document.addEventListener('change',event=>{
    if(rejectedEdit && editKey(event.target)===rejectedField){rejectedEdit='';displayRejectedEdit();}
  },true);
  function displayRejectedEdit() {
    const host = document.getElementById('edit-feedback');
    if (host) host.innerHTML = rejectedEdit ? '<div class="notice error" role="alert">'+esc(rejectedEdit)+
      ' <button type="button" class="btn small" data-action="dismiss-edit">Dismiss</button></div>' : '';
  }
  document.addEventListener('model-edit-rejected',event=>{
    rejectedField = editKey(event.target);
    rejectedEdit = strategy().name+' — '+event.detail;
    displayRejectedEdit();
  });
  let pristineStarter = false;
  let settingsOpen = false;
  let studentSensitivitySession = {};

  function simpleView() {
    return !fullEditor && !state.branchContext;
  }

  function editorSwitch() {
    if (state.branchContext) return '';
    return '<button class="btn small" data-action="switch-editor">'+
      (fullEditor ? 'Simple editor' : 'Full editor')+'</button>';
  }

  function simpleSettings() {
    const p=state.project, settings=p.settings;
    const outcomes=[['qalys','QALYs'],['lifeYears','Life-years']];
    if (p.type==='tree' && !isHybrid()) outcomes.push(['custom','Custom outcome']);
    return '<details class="simple-settings card" id="simple-settings" '+(settingsOpen?'open':'')+'><summary>Model settings</summary>'+
      '<div class="field-grid">'+
      field('Currency',settings.currency,'data-scope="settings" data-field="currency" maxlength="12"')+
      select('Health outcome',settings.outcome,outcomes,'data-scope="settings" data-field="outcome"')+
      (settings.outcome==='custom' ? field('Outcome label',settings.outcomeLabel,'data-scope="settings" data-field="outcomeLabel"')+
        field('Outcome unit',settings.outcomeUnit,'data-scope="settings" data-field="outcomeUnit"') : '')+
      field('Cohort size',settings.cohort,'type="number" step="any" min="1" data-scope="settings" data-field="cohort"')+
      field('Annual cost discount (%)',settings.discountCost==null||settings.discountCost===''?'':Number(settings.discountCost)*100,'type="number" step="any" min="0" data-percent="true" data-scope="settings" data-field="discountCost"')+
      field('Annual outcome discount (%)',settings.discountEffect==null||settings.discountEffect===''?'':Number(settings.discountEffect)*100,'type="number" step="any" min="0" data-percent="true" data-scope="settings" data-field="discountEffect"')+
      (p.type==='tree'?field('Willingness to pay per '+outcomeUnit(),settings.wtp,'type="number" step="any" min="0" data-scope="settings" data-field="wtp"'):'')+
      '</div>'+editorSwitch()+'</details>';
  }

  function strategyBar() {
    const p=state.project, arm=strategy();
    const name=field('Strategy name',arm.name,'id="simple-arm-name"');
    const initial='<label><span>Initial strategy cost ('+esc(p.settings.currency)+')</span>'+
      window.SimpleFields.input(arm.initialCost ?? 0, {label:'Initial strategy cost', env:window.SimpleFields.env(p),
        attrs:'id="simple-arm-cost"'})+'</label>';
    return '<section class="simple-strategies card" aria-label="Strategy controls">'+
      select('Strategy',arm.id,p.strategies.map(s=>[s.id,s.name]),'id="simple-strategy" aria-label="Strategy"')+
      '<button class="btn small" data-action="add-strategy" title="Start with a copy of the selected strategy">Add strategy</button>'+
      '<details class="simple-arm-settings" data-arm="'+esc(arm.id)+'" '+
        ($('.simple-arm-settings')?.open && $('.simple-arm-settings').dataset.arm===arm.id?'open':'')+'><summary>Strategy settings</summary><div class="field-grid">'+name+initial+'</div>'+
      (p.strategies.length>1?'<button class="btn small" data-action="delete-strategy">Remove strategy</button>':'')+
      '</details></section>';
  }

  function simpleBuild() {
    const markov=state.project.type==='markov';
    return '<div class="simple-workspace"><h2>'+(markov?'Markov model':isHybrid()?'Decision tree + Markov':'Decision tree')+
      '</h2>'+(markov?'':strategyBar())+inputErrors()+(markov?'<div id="simple-markov"></div>':'<div id="student-pathways"></div>')+
      simpleSettings()+modellingNotes()+'</div>';
  }

  function commitStudentProject(next, selection={}) {
    return commit(() => {
      state.project=next;
      state.strategyId=selection.strategyId || state.strategyId;
      if (!next.strategies.some(s=>s.id===state.strategyId)) state.strategyId=next.strategies[0].id;
      if (selection.nodeId) state.nodeId=selection.nodeId;
      if (!next.strategies.some(s=>s.id===state.comparatorId)) state.comparatorId=next.strategies[0].id;
      if (!next.strategies.some(s=>s.id===state.targetId) || state.targetId===state.comparatorId)
        state.targetId=(next.strategies.find(s=>s.id!==state.comparatorId)||next.strategies[0]).id;
    }, {render:false});
  }
  function mountSimpleEditor() {
    const host=$('#student-pathways') || $('#simple-markov');
    if (!host) return;
    const onChange=(next,selection) => host.isConnected && !state.busy && !state.ioBusy && commitStudentProject(next,selection);
    if (state.project.type==='tree') {
      window.Pathways.mount(host,state.project,{
        simple:true, strategyId:state.strategyId, nodeId:state.nodeId, createCohort:blankBranch,
        onSelect(strategyId,nodeId) {
          const changed=state.strategyId!==strategyId;
          state.strategyId=strategyId; state.nodeId=nodeId; state.inputStrategyId=null;
          if (changed) $('.simple-strategies').outerHTML=strategyBar();
        },
        onChange,
        mountCohort(container,project,options) {
          return window.ModelSimpleMarkov.mount(container,{project,...options});
        }
      });
    } else {
      window.ModelSimpleMarkov.mount(host,{project:state.project,strategyId:state.strategyId,label:strategy().name,onChange});
    }
    const settings=$('#simple-settings');
    settings.ontoggle=()=>{ if(settings.isConnected)settingsOpen=settings.open; };
  }
  function placeEconomicControl() {
    if (fullEditor) return;
    const panel = $('#results-charts [data-economic-panel]');
    const controls = $('.comparison-strip');
    if (panel && controls) panel.prepend(controls);
  }
  let previousWorkspace = null;
  let pendingEditorRender=false;
  let pointerEditing=false;
  let editorTimer;
  document.addEventListener('pointerdown',()=>{pointerEditing=true;},true);
  document.addEventListener('pointerup',()=>{
    pointerEditing=false;
    if(pendingEditorRender)queueEditorRender(120);
  },true);
  document.addEventListener('pointercancel',()=>{
    pointerEditing=false;
    if(pendingEditorRender)queueEditorRender();
  },true);
  document.addEventListener('click',()=>{if(pendingEditorRender)queueEditorRender();},true);
  // A change on blur occurs before the next click or keyboard focus transfer.
  // Keep that target attached until the browser completes the interaction.
  function queueEditorRender(delay=0) {
    pendingEditorRender=true;
    clearTimeout(editorTimer);
    if(pointerEditing)return;
    editorTimer=setTimeout(()=>{
      if(!pendingEditorRender || wizardOpen() || $('#modal-root').firstElementChild)return;
      const active=document.activeElement;
      const selector=active?.matches('input,textarea,select,button')?active.tagName:null;
      const identity=selector?JSON.stringify({...active.dataset}):null;
      const cursor=active?.matches('input[type=text],input:not([type]),textarea')?[active.selectionStart,active.selectionEnd]:null;
      const value=active?.matches('input:not([type=checkbox]),textarea')?active.value:null;
      render();
      const replacement=selector && (active.id?document.getElementById(active.id):
        [...document.querySelectorAll(selector)].find(el=>identity!=='{}' && JSON.stringify({...el.dataset})===identity));
      if(replacement) {
        if(value!==null && !replacement.readOnly && !replacement.disabled)replacement.value=value;
        replacement.focus({preventScroll:true});
        if(cursor && cursor[0]!==null)replacement.setSelectionRange(...cursor);
      }
    },delay);
  }
  const recoveryKey = STORE + '-previous';

  function defaults(type) {
    const ids = ['A','D'];
    const base = {schemaVersion:1,name:'Untitled model',description:'',type,
      settings:{cycles:20,cycleLength:1,cohort:1000,currency:'USD',discountCost:.035,discountEffect:.035,timing:'half',outcome:'qalys',wtp:20000},
      parameters:[],states:[{id:'A',name:'Well',initial:'1',cost:'0',utility:'1',death:false},{id:'D',name:'Death',initial:'0',cost:'0',utility:'0',death:true}],
      strategies:[],notes:'',provenance:'Student-created model. All inputs require justification.'};
    for (let i=0;i<2;i++) base.strategies.push({id:uid('strategy'),name:i?'New technology':'Current practice',initialCost:'0',cycleCost:'0',
      transitions:{A:{A:'auto',D:'0.05'},D:{A:'0',D:'1'}},transitionCosts:{},stateCosts:{},stateUtilities:{},
      tree:{id:uid('node'),type:'chance',name:'Response to treatment',prob:'1',cost:'0',effect:'0',time:'0',payoffMode:'direct',utility:'1',years:'1',children:[
        {id:uid('node'),type:'terminal',name:'Success',prob:'0.5',cost:'0',effect:'1',time:'0',payoffMode:'direct',utility:'1',years:'1',children:[]},
        {id:uid('node'),type:'terminal',name:'Failure',prob:'auto',cost:'0',effect:'0',time:'0',payoffMode:'direct',utility:'0',years:'1',children:[]}]}});
    return base;
  }
  function normalize(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p) || !['markov','tree'].includes(p.type)) throw new Error('Choose a valid ModelLab model with type "markov" or "tree".');
    if (p.schemaVersion != null && p.schemaVersion !== 1) throw new Error('This app supports model file schema version 1.');
    if (p.type==='markov' && p.strategies?.length>1) throw new Error('Markov model follows one cohort. For a treatment comparison, choose Decision tree + Markov.');
    if (!Array.isArray(p.strategies) || !p.strategies.length) throw new Error('A model must contain at least one strategy.');
    let objectCount=0;
    // A tree level includes both a node and its children array in JSON.
    function inspect(o,depth=0) { if(depth>340)throw new Error('The model file is too deeply nested to open.');if(o&&typeof o==='object'){if(++objectCount>100000)throw new Error('This model exceeds the file reader’s object limit.');for(const k of Object.keys(o)){if(['__proto__','prototype','constructor'].includes(k))throw new Error('The file contains an unsupported reserved field.');inspect(o[k],depth+1);}} }
    inspect(p);
    p=copy(p);const base=defaults(p.type);
    p.schemaVersion=1;p.name=String(p.name||'Untitled model');p.description=String(p.description||'');p.notes=String(p.notes||'');p.provenance=String(p.provenance||'');
    p.settings=Object.assign({},base.settings,p.settings||{});if(p.settings.currency==null||String(p.settings.currency).trim()==='')p.settings.currency='USD';if(p.settings.outcome==='custom'){p.settings.outcomeLabel=String(p.settings.outcomeLabel||'Outcome');p.settings.outcomeUnit=String(p.settings.outcomeUnit||'outcome unit');}p.parameters=Array.isArray(p.parameters)?p.parameters:[];
    p.parameters.forEach(q=>{q.name=String(q.name||'parameter');q.distribution=q.distribution||'fixed';q.notes=String(q.notes||'');if(q.sd==null)q.sd=0;});
    p.states=Array.isArray(p.states)?p.states:base.states;
    p.states.forEach(s=>{s.id=String(s.id||uid('state'));s.name=String(s.name||s.id);if(s.initial==null)s.initial='0';if(s.cost==null)s.cost='0';if(s.utility==null)s.utility=s.death?'0':'1';s.death=!!s.death;});
    function nodeDefaults(n,parentType){n.id=String(n.id||uid('node'));n.name=String(n.name||'Node');n.type=n.type||'terminal';n.children=Array.isArray(n.children)?n.children:[];for(const k of ['prob','cost','effect','time','utility','years'])if(n[k]==null)n[k]=k==='prob' && parentType==='chance' ? '' : (k==='prob'||k==='utility'||k==='years')?'1':'0';n.payoffMode=n.payoffMode||'direct';n.children.forEach(child=>nodeDefaults(child,n.type));}
    p.strategies.forEach(s=>{s.id=String(s.id||uid('strategy'));s.name=String(s.name||'Strategy');s.initialCost=s.initialCost==null?'0':s.initialCost;s.cycleCost=s.cycleCost==null?'0':s.cycleCost;
      for(const k of ['transitions','transitionCosts','stateCosts','stateUtilities'])s[k]=s[k]&&typeof s[k]==='object'?s[k]:{};
      if(p.type==='tree'){s.tree=s.tree||copy(base.strategies[0].tree);nodeDefaults(s.tree);}
      for(const from of p.states){
        const row=s.transitions[from.id];
        if(row==null || (typeof row==='object' && !Array.isArray(row) && !Object.keys(row).length)){
          s.transitions[from.id]=Object.fromEntries(p.states.map(to=>[to.id,from.death?(to.id===from.id?'1':'0'):'']));
        }
      }
    });p.analysis={...p.analysis,...analysisSettings(p,p.analysis)};return p;
  }
  function analysisSettings(project, metadata = {}) {
    const a = metadata && typeof metadata === 'object' ? metadata : {};
    const ids = project.strategies.map(s => s.id);
    const names = new Set(project.parameters.map(p => p.name));
    const comparatorId = ids.includes(a.comparatorId) ? a.comparatorId : ids[0];
    const targetId = ids.includes(a.targetId) && a.targetId !== comparatorId
      ? a.targetId : ids.find(id => id !== comparatorId) || comparatorId;
    const wtp = Math.max(0, Number(project.settings.wtp) || 0);
    return {
      comparatorId, targetId,
      iterations: Number.isInteger(a.iterations) && a.iterations >= 10 && a.iterations <= 5000 ? a.iterations : 1000,
      seed: Number.isInteger(a.seed) && a.seed >= 0 && a.seed <= 4294967295 ? a.seed : 12345,
      wtpMax: finite(a.wtpMax) && a.wtpMax > 0 && a.wtpMax >= wtp ? a.wtpMax : Math.max(50000, wtp),
      policyMode: a.policyMode === 'fixed-base' ? 'fixed-base' : 'reoptimize',
      sensitivityParams: Array.isArray(a.sensitivityParams)
        ? [...new Set(a.sensitivityParams.filter(name => names.has(name)))] : null
    };
  }
  function captureAnalysis() {
    if (!state.project) return;
    const settings = analysisSettings(state.project, state);
    state.project.analysis = {...state.project.analysis, ...copy(settings)};
    Object.assign(state, settings);
  }
  function rememberWorkspace() {
    if (!state.project || state.branchContext || pristineStarter) return;
    captureAnalysis();
    previousWorkspace = {project:copy(state.project), time:new Date().toISOString()};
    try { localStorage.setItem(recoveryKey, JSON.stringify(previousWorkspace)); }
    catch (_) {
      // Keep the in-session copy even when persistent storage is unavailable.
      try { localStorage.removeItem(recoveryKey); } catch (_) {}
    }
  }
  function recoveryControl() {
    if (!previousWorkspace || state.branchContext) return '';
    return '<div class="recover-row"><span>Previous workspace <strong>' +
      esc(previousWorkspace.project.name) + '</strong></span>' +
      '<button class="btn small" data-action="restore-workspace">Restore previous workspace</button></div>';
  }
  function installReplacement(project, options) {
    const candidate = normalize(project);
    rememberWorkspace();
    closeModal();
    settingsOpen = false;
    return installProject(candidate, options);
  }
  function templates(){return window.ModelTemplates.list();}
  function strategy(){return state.project.strategies.find(s=>s.id===state.strategyId)||state.project.strategies[0];}
  function allNodes(root, depth=0, parent=null, list=[]){if(!root)return list;list.push({node:root,parent,depth});for(const n of root.children||[])allNodes(n,depth+1,root,list);return list;}
  function isHybrid(p=state.project){return p?.type==='tree'&&(p.modelKind==='hybrid'||p.strategies.some(s=>allNodes(s.tree).some(e=>e.node.type==='markov')));}
  function nodeTypeLabel(type){return ({decision:'Decision',chance:'Chance event',terminal:'Terminal outcome',markov:'Markov cohort'})[type]||'Node';}
  function nodeGlyph(type){return ({decision:'□',chance:'○',terminal:'△',markov:'M'})[type]||'○';}
  function nodeSymbol(type){const shape=({decision:'<rect x="4" y="4" width="16" height="16"/>',chance:'<circle cx="12" cy="12" r="8"/>',terminal:'<path d="M5 3L21 12L5 21Z"/>',markov:'<circle cx="12" cy="12" r="10" class="node-markov-outer"/><circle cx="12" cy="12" r="8" class="node-markov-inner"/><text x="12" y="15.6" text-anchor="middle" class="node-symbol-letter">M</text>'})[type]||'';return '<svg class="app-node-symbol node-type-'+esc(type)+'" viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+shape+'</svg>';}
  function selectedInputStrategy(){return state.inputStrategyId==='all'?'all':state.strategyId;}
  function strategySidebarNote(){return state.branchContext?'This cohort belongs to one tree branch. Shared evaluation settings come from the decision tree.':state.buildTab==='inputs'&&state.inputStrategyId==='all'?'Showing inputs for all strategies. Select a strategy to focus its tables.':state.project.type==='markov'&&state.project.strategies.length===1?'A standalone cohort reports outcomes over time. Use Decision tree + Markov to compare treatments.':'Select a strategy to edit it. The initial decision compares these alternatives.';}
  function syncStrategySelection(){const all=state.buildTab==='inputs'&&state.inputStrategyId==='all';for(const button of document.querySelectorAll('.side-panel [data-strategy]')){const active=!all&&button.dataset.strategy===state.strategyId;button.classList.toggle('active',active);button.setAttribute('aria-current',active?'true':'false');}const note=$('.side-panel .side-section:first-child .sidebar-note');if(note)note.textContent=strategySidebarNote();}
  function selectedNode(){const list=allNodes(strategy().tree);return list.find(x=>x.node.id===state.nodeId)||list[0];}
  function outcome(){return window.ModelEngine.outcomeLabel?window.ModelEngine.outcomeLabel(state.project):(state.project.settings.outcome==='custom'?state.project.settings.outcomeLabel||'Outcome':state.project.settings.outcome==='qalys'?'QALYs':'Life-years');}
  function outcomeUnit(){return window.ModelEngine.outcomeUnit?window.ModelEngine.outcomeUnit(state.project):(state.project.settings.outcome==='custom'?state.project.settings.outcomeUnit||'outcome unit':state.project.settings.outcome==='qalys'?'QALY':'life-year');}
  function wizardOpen(){return !!window.ModelWizard?.isOpen();}
  function money(x){const c=state.project.settings.currency||'USD';return finite(x)?esc(c)+' '+fmt(x,2):'—';}
  function notify(message){clearTimeout(toastTimer);$('#toast-root').innerHTML='<div class="toast">'+esc(message)+'</div>';toastTimer=setTimeout(()=>{$('#toast-root').innerHTML='';},3600);}
  function autosave(){captureAnalysis();if(state.branchContext){state.autosave='Branch draft · apply to save in the tree';return;}try{localStorage.setItem(STORE,JSON.stringify(state.project));state.autosave='Saved in this browser';}catch(_){state.autosave='Browser save unavailable · download your model';}}
  function commit(fn,options={}){if(state.busy||state.ioBusy)return false;pristineStarter=false;state.history.push(JSON.stringify(state.project));if(state.history.length>50)state.history.shift();state.future=[];fn();if(!options.analysisOnly){studentSensitivitySession={};state.stale=true;state.owsa=null;state.psa=null;state.errors=[];state.warnings=[];}autosave();if(options.render===false)refreshEditorChrome();else render();return true;}
  function installProject(p, options={}){if(state.busy||state.ioBusy){notify('Wait for the current operation to finish before changing models.');return false;}state.project=normalize(p);studentSensitivitySession={};rejectedEdit='';pristineStarter=options.analyze===false;settingsOpen=false;state.strategyId=state.project.strategies[0].id;state.nodeId=state.project.strategies[0].tree?.id||null;state.tab='build';state.buildTab=state.project.type==='markov'?'diagram':'tree';state.treeDiagramMode='all';state.inputStrategyId=null;state.result=null;state.owsa=null;state.psa=null;state.history=[];state.future=[];state.errors=[];state.warnings=[];state.stale=false;Object.assign(state,analysisSettings(state.project,state.project.analysis));if(options.save!==false)autosave();if(options.analyze!==false&&window.ModelEngine)run(false);else render();}
  function run(goToResults=true){if(state.busy||state.ioBusy)return null;try{state.result=window.ModelEngine.run(state.project,{comparatorId:state.comparatorId});state.errors=state.result.errors||[];state.warnings=state.result.warnings||[];state.stale=!state.result.valid;if(goToResults)state.tab='results';render();if(goToResults)focusPage();return state.result;}catch(e){state.errors=[e.message||String(e)];state.result=null;if(goToResults)state.tab='results';render();return null;}}
  function field(label,value,attrs='',help=''){return '<label><span>'+esc(label)+'</span><input value="'+esc(value)+'" '+attrs+'>'+ (help?'<div class="help">'+help+'</div>':'')+'</label>';}
  function select(label,value,options,attrs=''){return '<label><span>'+esc(label)+'</span><select '+attrs+'>'+options.map(o=>'<option value="'+esc(o[0])+'" '+(String(value)===String(o[0])?'selected':'')+' '+(o[2]?'disabled':'')+'>'+esc(o[1])+'</option>').join('')+'</select></label>';}
  function noticeItems(messages) {
    return messages.map(message => '<li>'+esc(typeof message==='string' ? message : message.message || JSON.stringify(message))+'</li>').join('');
  }
  function inputErrors() {
    if (!state.errors.length) return '';
    return '<div class="notice error" role="alert"><strong>Please check these model inputs</strong><ul>'+noticeItems(state.errors)+'</ul></div>';
  }
  function modellingNotes() {
    const count=state.warnings.length;
    if (!count) return '';
    return '<details class="notice"><summary>'+count+' modelling note'+(count===1?'':'s')+'</summary><ul>'+noticeItems(state.warnings)+'</ul></details>';
  }
  function notice() {
    return inputErrors()+modellingNotes();
  }
  function header(){const p=state.project;return '<a class="skip-workspace" href="#workspace-main">Skip to workspace</a><header class="app-header"><div class="brand"><div class="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M7 8h7m4 0h7M7 24h7m4 0h7M16 10v12" stroke="#88d3db" stroke-width="2"/><circle cx="6" cy="8" r="3" fill="#fff"/><circle cx="26" cy="8" r="3" fill="#fff"/><circle cx="6" cy="24" r="3" fill="#fff"/><circle cx="26" cy="24" r="3" fill="#fff"/><rect x="12" y="4" width="8" height="8" rx="2" fill="#88d3db"/><rect x="12" y="20" width="8" height="8" rx="2" fill="#88d3db"/></svg></div><div><strong>ModelLab</strong><small>Health economics</small></div></div><div class="header-tools"><button class="btn" data-action="new">Start a model</button><button class="btn" data-action="examples">Examples</button><button class="btn" data-action="import">Open model</button><button class="btn" data-action="save">Save model JSON</button><button class="btn" data-action="export-menu">Export</button></div></header>'+
    '<section class="project-bar"><div class="project-meta"><input class="project-title" aria-label="Model name" data-scope="project" data-field="name" value="'+esc(p.name)+'"><div class="project-subline"><span class="pill teal">'+(p.type==='markov'?'Markov model':isHybrid(p)?'Decision tree + Markov':'Decision tree')+'</span><span>'+(p.type==='markov'?'1 cohort':p.strategies.length+(p.strategies.length===1?' strategy':' strategies'))+'</span><span>'+esc(state.autosave)+'</span><span class="pill '+(state.stale?'amber':'')+'">'+(state.errors.length&&!state.result?.valid?'Check inputs':state.stale?(simpleView()?'Inputs changed':'Inputs changed · rerun'):state.result?.valid?'Results current':'Ready to build')+'</span></div></div><div class="project-actions"><button class="btn icon" data-action="undo" title="Undo" aria-label="Undo" '+(!state.history.length||state.busy?'disabled':'')+'>↶</button><button class="btn icon" data-action="redo" title="Redo" aria-label="Redo" '+(!state.future.length||state.busy?'disabled':'')+'>↷</button>'+(simpleView()?'':'<button class="btn primary" data-action="run" '+(state.busy?'disabled':'')+'>▶ Run analysis</button>')+'</div></section>'+
    branchBanner()+'<nav class="main-nav" aria-label="Main navigation">'+[['build','Build model'],['results','Results'],['sensitivity','Sensitivity'],['guide','Guide'],['about','About &amp; licence']].filter(t=>simpleView()?['build','results','sensitivity'].includes(t[0]):t[0]!=='sensitivity'||(fullEditor && state.project.type==='tree')).map(t=>'<button data-tab="'+t[0]+'" '+(simpleView() && t[0]==='results'?'data-action="run"':'')+' class="'+(state.tab===t[0]?'active':'')+'" aria-current="'+(state.tab===t[0]?'page':'false')+'">'+t[1]+'</button>').join('')+'</nav>';}
  function sidebar(){const p=state.project,s=p.settings;return '<aside class="side-panel"><section class="side-section"><div class="section-eyebrow">'+(p.type==='markov'&&p.strategies.length===1?'Cohort':'Strategies to compare')+'</div><div class="strategy-list">'+p.strategies.map((x,i)=>'<button class="strategy-button '+(x.id===state.strategyId&&!(state.buildTab==='inputs'&&state.inputStrategyId==='all')?'active':'')+'" aria-current="'+(x.id===state.strategyId&&!(state.buildTab==='inputs'&&state.inputStrategyId==='all')?'true':'false')+'" data-strategy="'+esc(x.id)+'"><span class="strategy-number">'+(i+1)+'</span><span class="strategy-name">'+esc(x.name)+'</span></button>').join('')+'</div>'+(p.type==='tree'?'<div class="sidebar-actions"><button class="btn small" data-action="add-strategy">+ Add</button><button class="btn small" data-action="clone-strategy">Duplicate</button><button class="btn small quiet" data-action="delete-strategy" '+(p.strategies.length<2?'disabled':'')+' title="Remove selected strategy">Remove</button></div>':'')+'<p class="sidebar-note">'+strategySidebarNote()+'</p></section><section class="side-section"><details class="settings-card" '+(window.innerWidth>450?'open':'')+'><summary>Evaluation settings</summary>'+select('Outcome',s.outcome,p.type==='tree'&&!isHybrid(p)?[['qalys','QALYs'],['lifeYears','Life-years'],['custom','Custom outcome / expected utility']]:[['qalys','QALYs'],['lifeYears','Life-years']],'data-scope="settings" data-field="outcome"')+
    (p.type==='tree'&&s.outcome==='custom'?field('Outcome label',s.outcomeLabel||'Outcome','maxlength="60" data-scope="settings" data-field="outcomeLabel"')+field('One outcome unit',s.outcomeUnit||'outcome unit','maxlength="40" data-scope="settings" data-field="outcomeUnit"')+'<p class="help custom-outcome-help">Enter direct payoffs in these units. A per-attack utility score is not a QALY without a duration.</p>':'')+
    (p.type==='markov'?'<div class="settings-grid">'+field('Cycles',s.cycles,'type="number" min="1" step="1" data-scope="settings" data-field="cycles"')+field('Years per cycle',s.cycleLength,'type="number" min="0.001" step="any" data-scope="settings" data-field="cycleLength"')+'</div><p class="help horizon-help">Horizon: '+fmt(Number(s.cycles)*Number(s.cycleLength))+' years. Changing cycle length keeps the same transition values. Review every row for the new interval.</p>'+select('State reward timing',s.timing,[['end','End of cycle'],['half','Half-cycle average'],['start','Start of cycle']],'data-scope="settings" data-field="timing"'):'<p class="help">Tree durations and payoff years are specified at individual nodes.</p>')+
    '<div class="settings-grid">'+field('Cost discount (%)',Number(s.discountCost)*100,'type="number" min="0" step="any" data-scope="settings" data-field="discountCost" data-percent="true"')+field('Effect discount (%)',Number(s.discountEffect)*100,'type="number" min="0" step="any" data-scope="settings" data-field="discountEffect" data-percent="true"')+'</div>'+(p.type==='tree'?field('WTP per '+outcomeUnit(),s.wtp,'type="number" min="0" step="any" data-scope="settings" data-field="wtp"'):'')+'<div class="settings-grid">'+field('Cohort size',s.cohort,'type="number" min="1" step="any" data-scope="settings" data-field="cohort"')+field('Currency label',s.currency,'maxlength="12" data-scope="settings" data-field="currency"')+'</div><p class="sidebar-note">Annual discount rates. Costs and effects are reported per initial person; counts use cohort size.</p></details></section></aside>';}
  function buildContent(){
    if(simpleView()) return simpleBuild();
    const p=state.project,tabs=p.type==='markov'?[['diagram','Structure'],['inputs','Input tables'],['states','States'],['transitions','Transitions'],['rewards','Treatment costs'],['parameters','Parameters']]:[['tree','Structure'],['inputs','Input tables'],['parameters','Parameters']];
    if(!fullEditor)tabs.splice(tabs.findIndex(x=>x[0]==='parameters'),1);
    if(!tabs.some(x=>x[0]===state.buildTab))state.buildTab=tabs[0][0];
    const intro=p.type==='markov'?'Define the health states, then enter transition probabilities, costs and utilities for this cohort.':isHybrid()?'The initial decision compares strategies with finite pathways and Markov cohorts. Select a strategy to edit its structure and inputs.':'Start with a decision between two or more strategies. Add uncertain events and final outcomes, then enter the numbers in Input tables.';
    return '<div class="content-header"><div><h2>'+esc(state.buildTab==='inputs'?'Model input tables':strategy().name)+'</h2><p>'+intro+'</p></div><div class="content-tools">'+(state.buildTab!=='inputs'?'<button class="btn small primary" data-build-tab="inputs">Edit inputs in tables</button>':'')+'<button class="btn small" data-action="wizard">Guided setup</button>'+editorSwitch()+'</div></div>'+notice()+'<div class="subnav" aria-label="Model builder sections">'+tabs.map(x=>'<button data-build-tab="'+x[0]+'" class="'+(state.buildTab===x[0]?'active':'')+'" aria-current="'+(state.buildTab===x[0]?'page':'false')+'">'+x[1]+'</button>').join('')+'</div>'+({diagram:overview,inputs:inputTablesContent,states:stateEditor,transitions:transitionEditor,rewards:rewardEditor,parameters:parameterEditor,tree:treeEditor}[state.buildTab])();
  }
  function inputTablesContent(){return '<div id="model-input-tables" aria-label="Model input tables">'+(!window.ModelInputs?'<div class="notice error">The input tables could not be loaded. Open the complete HTML file.</div>':'')+'</div>';}
  function symbolLegend(hybrid=isHybrid()){const items=[['decision','Square · Decision','Choose between strategies or alternatives.'],['chance','Circle · Chance','Uncertain event, such as relief or no relief.'],['terminal','Triangle · Terminal outcome','The pathway ends; record its final payoff.'],...(hybrid?[['markov','M · Markov cohort','Continue this branch through repeated cycles.']]:[])];return '<section class="tree-symbol-legend" aria-label="Decision-tree symbols"><h4>What the symbols mean</h4><div class="symbol-legend-items">'+items.map(([type,label,meaning])=>'<div class="node-legend-item node-type-'+type+'">'+nodeSymbol(type)+'<p><strong>'+label+'</strong><span>'+meaning+'</span></p></div>').join('')+'</div></section>';}

  function overview(){const p=state.project,s=strategy();return '<div class="badge-line"><span class="pill">'+p.states.length+' states</span><span class="pill">'+esc(p.settings.cycles)+' cycles × '+esc(p.settings.cycleLength)+' years</span><span class="pill">'+esc(outcome())+'</span></div><div class="card"><div class="card-title"><h3>Model structure</h3><button class="btn small" data-build-tab="transitions">Edit transitions</button></div><div id="model-diagram" class="diagram-scroll"></div><p class="help">'+(p.strategies.length>1?'The initial decision compares the strategies, followed by their state-transition diagrams. ':'This standalone cohort starts in the proportions entered under States. ')+'Arrows show possible transitions; formulas may change probabilities between cycles.</p>'+(!state.branchContext?'<details class="combined-mode-details"><summary>Advanced: combine with a decision tree</summary><p class="help">Place this cohort after a decision or chance event in a combined model. Each embedded branch contains one cohort.</p><button class="btn small" data-action="convert-hybrid">Place in a decision tree</button></details>':'')+'</div><div class="card"><div class="field-grid">'+field('Cohort name',s.name,'data-scope="strategy" data-field="name"')+'<label><span>Model description</span><textarea data-scope="project" data-field="description">'+esc(p.description)+'</textarea></label><label class="full"><span>Assumptions and sources</span><textarea data-scope="project" data-field="notes" placeholder="Document population, perspective, evidence sources and limitations.">'+esc(p.notes)+'</textarea></label></div>'+(p.provenance?'<p class="help">'+esc(p.provenance)+'</p>':'')+'</div>';}
  function stateEditor(){const p=state.project;return '<div class="help-box"><strong>States are shared across strategies.</strong> Initial proportions must sum to 1. State costs are annual recurring costs, and utilities are quality weights. A death state has zero recurring cost and utility, and remains absorbing.</div><div class="card"><div class="card-title"><h3>Disease states</h3><button class="btn small" data-action="add-state">+ Add state</button></div><div class="table-scroll"><table class="data-table editor-table"><thead><tr><th>State name</th><th>Initial proportion</th><th>Annual care cost</th><th>Utility</th><th>Death</th><th></th></tr></thead><tbody>'+p.states.map((s,i)=>'<tr><td><input class="name-input" aria-label="State '+esc(s.id)+' name" data-scope="state" data-i="'+i+'" data-field="name" value="'+esc(s.name)+'"><small>'+esc(s.id)+'</small></td><td><input class="short-input mono" aria-label="Initial proportion '+esc(s.name)+'" data-scope="state" data-i="'+i+'" data-field="initial" value="'+esc(s.initial)+'"></td><td><input class="mono" aria-label="Annual care cost '+esc(s.name)+'" data-scope="state" data-i="'+i+'" data-field="cost" value="'+esc(s.cost)+'" '+(s.death?'disabled':'')+'></td><td><input class="short-input mono" aria-label="Utility '+esc(s.name)+'" data-scope="state" data-i="'+i+'" data-field="utility" value="'+esc(s.utility)+'" '+(s.death?'disabled':'')+'></td><td class="checkbox-cell"><input type="checkbox" aria-label="Death state '+esc(s.name)+'" data-scope="state" data-i="'+i+'" data-field="death" '+(s.death?'checked':'')+'></td><td><button class="btn small quiet row-delete" data-action="delete-state" data-i="'+i+'" aria-label="Remove '+esc(s.name)+'" '+(p.states.length<2?'disabled':'')+'>×</button></td></tr>').join('')+'</tbody></table></div><p class="help">Expressions can reference named parameters. State IDs remain stable when names change. Use Treatment costs for strategy-specific cost or utility overrides.</p></div>';}
  function transitionEditor(){const p=state.project,s=strategy(),isCost=state.showTransitionCosts;return '<div class="help-box"><strong>'+(isCost?'Transition costs are one-off event costs.':'Each row is a probability distribution for one cycle.')+'</strong> '+(isCost?'They are weighted by the people making that transition, discounted at cycle end, and are not multiplied by cycle length.':'Use <code>auto</code> in one cell per row to calculate 1 minus the other probabilities. A typical time-dependent expression is <code>if(cycle &lt;= treatment_cycles, p_ab * rr, p_ab)</code>.')+'</div><div class="card"><div class="card-title"><h3>'+ (isCost?'Transition event costs':'Transition probabilities')+'</h3><button class="btn small" data-action="toggle-transition-costs">'+(isCost?'Show probabilities':'Optional event costs')+'</button></div><p class="matrix-caption">Rows = state at start of cycle. Columns = state at end of cycle. '+esc(s.name)+'.</p><div class="table-scroll"><table class="matrix-table"><thead><tr><th>From ↓ / To →</th>'+p.states.map(t=>'<th title="'+esc(t.name)+'">'+esc(t.name)+'</th>').join('')+'</tr></thead><tbody>'+p.states.map(f=>'<tr><td>'+esc(f.name)+'</td>'+p.states.map(t=>{const value=isCost?(s.transitionCosts[f.id]?.[t.id]??'0'):(s.transitions[f.id]?.[t.id]??'0');return '<td><input aria-label="'+esc((isCost?'Cost ':'Probability ')+f.name+' to '+t.name)+'" class="'+(String(value).trim()==='auto'?'auto-cell':'')+'" data-scope="'+(isCost?'transitionCost':'transition')+'" data-from="'+esc(f.id)+'" data-to="'+esc(t.id)+'" value="'+esc(value)+'" '+(!isCost&&f.death?'disabled':'')+'></td>';}).join('')+'</tr>').join('')+'</tbody></table></div><p class="help">Changing cycle length does not automatically convert probabilities. Check probability units against the model’s years per cycle.</p></div>';}
  function rewardEditor(){const p=state.project,s=strategy();return '<div class="card"><div class="card-title"><h3>Strategy rewards</h3></div><div class="field-grid">'+field('Strategy name',s.name,'data-scope="strategy" data-field="name"')+field('One-off initial cost per person',s.initialCost,'class="mono" data-scope="strategy" data-field="initialCost"','Charged once at time zero.')+field('Annual treatment cost while alive',s.cycleCost,'class="mono" data-scope="strategy" data-field="cycleCost"','Added to state care costs. Example: <code>azt + if(cycle &lt;= treatment_cycles, lam, 0)</code>.')+'</div></div><div class="card"><div class="card-title"><h3>Optional state overrides for this strategy</h3></div><p class="help">Leave blank to use the shared state value. These replace the shared value; they are not added to it.</p><div class="table-scroll"><table class="data-table editor-table"><thead><tr><th>State</th><th>Annual care cost override</th><th>Utility override</th></tr></thead><tbody>'+p.states.map(s0=>'<tr><td>'+esc(s0.name)+'</td><td><input class="mono" placeholder="Use '+esc(s0.cost)+'" aria-label="Cost override '+esc(s0.name)+'" data-scope="stateOverrideCost" data-state="'+esc(s0.id)+'" value="'+esc(s.stateCosts[s0.id]??'')+'" '+(s0.death?'disabled':'')+'></td><td><input class="mono" placeholder="Use '+esc(s0.utility)+'" aria-label="Utility override '+esc(s0.name)+'" data-scope="stateOverrideUtility" data-state="'+esc(s0.id)+'" value="'+esc(s.stateUtilities[s0.id]??'')+'" '+(s0.death?'disabled':'')+'></td></tr>').join('')+'</tbody></table></div></div>';}
  function parameterEditor(){const p=state.project;return '<div class="help-box"><strong>Define evidence inputs once, then reference their names.</strong> Use names such as <code>prevalence</code>, <code>sensitivity</code>, <code>rr</code> or <code>test_cost</code>. Low/high values support one-way sensitivity analysis. A distribution and SD are optional inputs for PSA.</div><div class="card"><div class="card-title"><h3>Parameters</h3><button class="btn small" data-action="add-parameter">+ Add parameter</button></div><div class="table-scroll"><table class="data-table editor-table"><thead><tr><th>Name</th><th>Base value</th><th>Low</th><th>High</th><th>PSA distribution</th><th>SD</th><th>Source / notes</th><th></th></tr></thead><tbody>'+p.parameters.map((q,i)=>'<tr>'+['name','value','low','high'].map(k=>'<td><input '+(k==='name'?'class="name-input mono"':'class="short-input" type="number" step="any"')+' aria-label="'+esc(q.name+' '+k)+'" data-scope="parameter" data-i="'+i+'" data-field="'+k+'" value="'+esc(q[k]??'')+'"></td>').join('')+'<td><select aria-label="Distribution '+esc(q.name)+'" data-scope="parameter" data-i="'+i+'" data-field="distribution">'+[['fixed','Fixed'],['uniform','Uniform'],['beta','Beta'],['gamma','Gamma'],['lognormal','Lognormal']].map(x=>'<option value="'+x[0]+'" '+(q.distribution===x[0]?'selected':'')+'>'+x[1]+'</option>').join('')+'</select></td><td><input class="short-input" type="number" min="0" step="any" aria-label="SD '+esc(q.name)+'" data-scope="parameter" data-i="'+i+'" data-field="sd" value="'+esc(q.sd??'')+'" '+(['fixed','uniform'].includes(q.distribution)?'disabled':'')+'></td><td><input class="notes-input" aria-label="Notes '+esc(q.name)+'" data-scope="parameter" data-i="'+i+'" data-field="notes" value="'+esc(q.notes||'')+'"></td><td><button class="btn small quiet row-delete" data-action="delete-parameter" data-i="'+i+'" aria-label="Remove parameter '+esc(q.name)+'">×</button></td></tr>').join('')+'</tbody></table></div>'+(p.parameters.length?'':'<div class="empty-state"><p>No named parameters yet. Add inputs to make your formulas readable and enable sensitivity analysis.</p></div>')+'<p class="help">Beta: probabilities in (0,1), using base mean and SD. Gamma/lognormal: positive values using base mean and SD. Uniform: low to high. Fixed: no sampling. Distributions and ranges must be justified from evidence or explicitly labelled as assumptions.</p></div><div class="card"><h3>Expression examples</h3><div class="formula-list"><code>1 - prevalence</code><span>Complement of disease prevalence</span><code>incidence * (1 - efficacy)</code><span>Direct vaccine effect on risk</span><code>if(cycle &lt;= 2, p_ab * rr, p_ab)</code><span>Two-cycle treatment effect</span><code>test_cost + treatment_cost</code><span>Combined pathway cost</span></div></div>';}
  function treeEditor(){
    const s=strategy(),entry=selectedNode();
    if(!entry)return '<div class="empty-state">No tree root found.</div>';
    const n=entry.node;state.nodeId=n.id;
    const ancestry=[];
    const index=allNodes(s.tree);
    for(let item=entry;item;item=index.find(candidate=>candidate.node===item.parent))ancestry.unshift(item.node.name);
    const isRoot=!entry.parent,terminal=n.type==='terminal',markov=n.type==='markov',hybrid=isHybrid(),custom=state.project.settings.outcome==='custom';
    const entryOptions=custom?[['direct','Enter total outcome'],...(n.payoffMode==='utility'?[['utility','Utility × years — direct entry required',true]]:[])]:[['direct','Enter total outcome'],['utility','Utility × years']];
    return '<div class="tree-layout"><div><div class="card"><div class="card-title"><h3>Decision pathway</h3><span class="pill">'+allNodes(s.tree).length+' nodes in selected strategy</span></div>'+symbolLegend(hybrid)+
      '<div class="tree-diagram-controls">'+select('Diagram view',state.treeDiagramMode,[['all','Initial decision and all strategies'],['selected','Selected strategy only']],'id="tree-diagram-view"')+
      '<label><span>Selected node in '+esc(s.name)+'</span><select class="tree-select node-type-'+esc(n.type)+'" aria-label="Select a tree node" id="node-picker">'+allNodes(s.tree).map(x=>'<option class="node-type-'+esc(x.node.type)+'" value="'+esc(x.node.id)+'" '+(x.node.id===n.id?'selected':'')+'>'+esc(' '.repeat(Math.min(x.depth,12))+nodeGlyph(x.node.type)+' '+x.node.name+' · '+nodeTypeLabel(x.node.type))+'</option>').join('')+'</select></label></div>'+
      '<div id="model-diagram" class="diagram-scroll"></div><p class="help">'+(state.treeDiagramMode==='all'?'The square at the left is the initial decision. Click a node in any strategy to edit that pathway. ':'Click a node to edit it. ')+
      'Chance branches sum to 1; use <code>auto</code> for one residual probability. Decision nodes select the alternative with the highest NMB at the chosen WTP.</p></div>'+
      '<div class="card"><div class="field-grid">'+field('Strategy name',s.name,'data-scope="strategy" data-field="name"')+'<label><span>Model assumptions and sources</span><textarea data-scope="project" data-field="notes">'+esc(state.project.notes)+'</textarea></label></div>'+
      (state.project.strategies.length>1?'<div class="copy-tree-row"><button class="btn small" data-action="copy-tree">Copy this tree to another strategy</button></div>':'')+'</div></div>'+
      '<section class="card tree-inspector"><h3>Node inspector</h3><p class="node-location">'+[s.name,...ancestry].map(esc).join(' › ')+'</p><div class="node-kind-badge node-type-'+esc(n.type)+'">'+nodeSymbol(n.type)+'<span>'+esc(nodeTypeLabel(n.type))+'</span></div><div class="inspector-fields">'+field('Node name',n.name,'data-scope="node" data-field="name"')+
      select('Node type',n.type,[['chance','○ Chance event'],['decision','□ Decision'],['terminal','△ Terminal outcome'],...(hybrid?[['markov','M Markov cohort branch']]:[])],'class="node-type-'+esc(n.type)+'" data-scope="node" data-field="type"')+
      (terminal?field('Pathway label (optional)',n.pathway||'','data-scope="node" data-field="pathway"','For example A, B or C in a teaching table.'):'')+
      (!isRoot&&entry.parent.type==='chance'?field('Branch probability',n.prob,'class="mono" data-scope="node" data-field="prob"','Probability conditional on the parent event.'):'')+
      field(markov?'Additional entry cost':'Incremental cost at this node',n.cost,'class="mono" data-scope="node" data-field="cost"')+
      field(markov?'Markov entry time (years)':'Payoff time (years)',n.time,'class="mono" data-scope="node" data-field="time"',markov?'Years after the initial decision. The cohort starts here; later rewards are discounted from this entry time.':'Discount this node’s cost and effect at this year.')+
      (terminal?select('Outcome entry',n.payoffMode,entryOptions,'data-scope="node" data-field="payoffMode"'):'')+
      (custom&&terminal&&n.payoffMode==='utility'?'<div class="notice error full">Custom outcomes require direct payoffs. Select Enter total outcome and enter a value in '+esc(outcomeUnit())+' units. Existing utility and duration inputs are retained until you choose how to represent them.</div>':'')+
      (terminal&&n.payoffMode==='utility'&&!custom?field('Utility',n.utility,'class="mono" data-scope="node" data-field="utility"')+field('Years of survival',n.years,'class="mono" data-scope="node" data-field="years"')+
      '<p class="help full">'+(state.project.settings.outcome==='qalys'?'QALYs = utility × years.':'Life-years = years; utility is ignored for this outcome.')+' The total is discounted at the payoff time above.</p>':
      field((markov?'Additional entry ':'Incremental ')+outcome()+' at this node',n.effect,'class="mono" data-scope="node" data-field="effect"'))+
      '</div>'+(markov?markovBranchCard(n):'')+'<hr style="border:0;border-top:1px solid var(--line);margin:15px 0">'+(terminal?'<div class="split-leaf"><button class="btn small" data-action="split-terminal">Split into two outcomes</button><p class="help">Move this payoff to both new endpoints. Enter the new conditional probabilities and payoffs in Input tables.</p></div>':'')+(!markov?'<div class="field-label">Add a child</div><div class="node-actions">'+
      '<button class="btn small node-add node-type-chance" data-action="add-node" data-type="chance">'+nodeSymbol('chance')+'<span>+ Chance</span></button><button class="btn small node-add node-type-terminal" data-action="add-node" data-type="terminal">'+nodeSymbol('terminal')+'<span>+ Outcome</span></button><button class="btn small node-add node-type-decision" data-action="add-node" data-type="decision">'+nodeSymbol('decision')+'<span>+ Decision</span></button>'+(hybrid?'<button class="btn small node-add node-type-markov" data-action="add-node" data-type="markov">'+nodeSymbol('markov')+'<span>+ Markov</span></button>':'')+'</div>':'')+
      '<div class="node-actions" style="margin-top:8px"><button class="btn small" data-action="clone-node" '+(isRoot?'disabled':'')+'>Duplicate branch</button>'+
      (window.Pathways.canMergeOutcome(entry.parent,n)?'<button class="btn small" data-action="merge-outcome">Merge outcome into '+esc(entry.parent.name)+'</button>':'')+
      '<button class="btn small danger" data-action="delete-node" '+(isRoot?'disabled':'')+'>Delete selected box</button></div>'+
      '<p class="help">Node costs and effects accumulate along a path. Parent costs are paid once before subsequent branch outcomes.</p><p class="help"><strong>Outcome units:</strong> direct effects use the selected outcome units. Switching between QALYs, life-years and a custom outcome does not convert numerical values. Review all direct payoffs, including adverse-event losses, after changing the outcome.</p></section></div>';
  }
  function resultContent(){const p=state.project,r=state.result;let text='<div class="content-header"><div><h2>Model results</h2></div><div class="content-tools"><button class="btn small primary" data-action="export-menu">Export outputs</button><button class="btn small" data-action="export">CSV tables</button><button class="btn small" data-action="print">Print / PDF</button></div></div>'+notice()+'<div class="print-only print-heading"><h1>'+esc(p.name)+'</h1><p>'+esc(p.type==='markov'?'Markov cohort model':isHybrid(p)?'Combined decision tree and Markov':'Decision tree')+' · '+esc(p.settings.currency)+' · '+esc(outcome())+' · WTP '+fmt(Number(p.settings.wtp),0)+'</p></div>';
    if(state.stale&&!state.errors.length)return text+'<div class="empty-state card"><h3>Your model inputs have changed</h3><p>Run the model again to refresh the charts and tables.</p><button class="btn primary" data-action="run">Run analysis</button></div>';
    if(!r?.valid)return text+'<div class="empty-state card"><h3>'+(state.errors.length?'Resolve the input issues above':'Ready when you are')+'</h3><p>Check the input values, then run the analysis again.</p><button class="btn" data-tab="build">Review model inputs</button> <button class="btn primary" data-action="run">Run analysis</button></div>';
    const cohortFirst=!fullEditor && window.ModelCharts?.hasPatientCounts?.(p);
    if(cohortFirst)text+='<div id="results-charts"></div>';
    if(p.strategies.length>1)text+='<div class="comparison-strip">'+
      select('Compare strategies against',state.comparatorId,p.strategies.map(s=>[s.id,s.name]),'id="comparator-select"')+
      '<span>Willingness to pay <strong>'+money(Number(p.settings.wtp))+' per '+esc(outcomeUnit())+'</strong></span></div>';
    return text+(cohortFirst?'':'<div id="results-charts"></div>')+runSettingsCard();}
  function runSettingsCard(){const p=state.project,s=p.settings,markov=p.type==='markov',hybrid=hasMarkov();const comparator=p.strategies.find(x=>x.id===state.comparatorId);const target=p.strategies.find(x=>x.id===state.targetId);const rows=[['Model',p.name,'Structure',markov?'Markov cohort model':hybrid?'Decision tree with Markov branches':'Decision tree'],['Time horizon',markov?fmt(Number(s.cycles)*Number(s.cycleLength))+' years ('+fmt(Number(s.cycles),0)+' cycles)':hybrid?'Node entry times + branch horizons':'Node-specific payoff times','Cycle length',markov?fmt(Number(s.cycleLength))+' years':hybrid?'Specified in each Markov branch':'Not applicable'],['State reward timing',markov?({end:'End of cycle',start:'Start of cycle',half:'Half-cycle average'}[s.timing]||s.timing):hybrid?'Specified in each Markov branch':'Node-specific payoffs','Discount timing',markov?'Cycle end; initial costs at time zero':hybrid?'Tree payoffs at node time; cohort rewards at cycle end relative to entry':'Each node’s specified payoff time'],['Annual cost discount',fmt(Number(s.discountCost)*100)+'%','Annual effect discount',fmt(Number(s.discountEffect)*100)+'%'],['Outcome',outcome(),'Currency',s.currency],['WTP per outcome unit',fmt(Number(s.wtp),2)+' '+s.currency,'Cohort size',fmt(Number(s.cohort),0)],[p.strategies.length>1?'Comparator':'Cohort',comparator?.name||'Not selected','Sensitivity target',p.strategies.length>1?(target?.name||'Not selected'):'Requires two strategies']];if(state.psa?.valid)rows.push(['Last successful PSA iterations',fmt(Number(state.psa.iterations),0),'PSA random seed',String(state.psa.seed)]);return '<details class="card run-settings"><summary>Run settings and assumptions</summary><p>'+esc(p.description||'No description entered.')+'</p><div class="table-scroll"><table class="data-table"><tbody>'+rows.map(row=>'<tr><th scope="row">'+esc(row[0])+'</th><td>'+esc(row[1])+'</td><th scope="row">'+esc(row[2])+'</th><td>'+esc(row[3])+'</td></tr>').join('')+'</tbody></table></div><p class="help">Expected costs and effects are per initial person. '+(markov?'Transition probabilities are per cycle; recurring state and treatment costs are annual rates.':'Direct effects use the selected outcome units; changing outcome does not convert numerical payoffs.')+'</p><h3>Documented assumptions and sources</h3><p style="white-space:pre-wrap">'+esc(p.notes||'No assumptions or evidence sources entered.')+'</p><p class="help">'+esc(p.provenance||'')+'</p></details>';}
  function rangeStatus(parameter) {
    const supplied = key => parameter[key] != null && String(parameter[key]).trim() !== '';
    if (!supplied('low') && !supplied('high')) return 'missing';
    return supplied('low') && supplied('high') && finite(Number(parameter.low)) &&
      finite(Number(parameter.high)) && Number(parameter.low) < Number(parameter.high) ? 'ready' : 'incomplete';
  }
  function mountStudentSensitivity() {
    const host=$('#student-sensitivity');
    if (!host) return;
    const project=state.project;
    window.StudentSensitivity.mount(host,project,{
      session:studentSensitivitySession, comparatorId:state.comparatorId, targetId:state.targetId,
      onSave(scenarios) {
        if (!host.isConnected || project!==state.project || !Array.isArray(scenarios)) return false;
        return commit(()=>{project.analysis.studentScenarios=copy(scenarios);},{render:false,analysisOnly:true});
      }
    });
  }

  function sensitivityContent() {
    if (simpleView()) return '<div class="simple-workspace" id="student-sensitivity"></div>';
    const p = state.project;
    const heading = '<div class="content-header"><div><h2>Sensitivity analysis</h2>';
    if(p.strategies.length < 2) return heading + '<p>This model follows one cohort.</p></div></div>' +
      '<section class="card"><h3>A second strategy enables incremental sensitivity analysis</h3>'+
      '<p>Add an alternative on the Build model tab to compare how uncertain inputs affect costs and outcomes.</p>'+
      '<button class="btn" data-tab="build">Return to the model</button></section>' + runSettingsCard();
    const options = p.strategies.map(s=>[s.id,s.name]);
    const eligible = p.parameters.filter(q=>rangeStatus(q)==='ready');
    const incomplete = p.parameters.filter(q=>rangeStatus(q)==='incomplete');
    const uncertain = p.parameters.filter(q=>q.distribution && q.distribution !== 'fixed');
    const internal = p.type==='tree' && p.strategies.some(s=>allNodes(s.tree).some(e=>e.node.type==='decision'));
    const selected = eligible.filter(q=>state.sensitivityParams===null || state.sensitivityParams.includes(q.name));
    const targetOptions = options.filter(([id])=>id!==state.comparatorId);
    const parameterLink = '<button class="inline-link" data-build-tab="parameters">Edit parameters</button>';
    let html=heading+'<p>Compare the same two strategies while varying their shared inputs.</p></div>'+
      '<div class="content-tools"><button class="btn small" data-action="export">Export tables</button>'+
      '<button class="btn small" data-action="print">Print / PDF</button></div></div>'+notice()+
      '<div class="card comparison-context"><div class="analysis-controls">'+
      select('Comparator',state.comparatorId,options,'id="sensitivity-comparator"')+
      select('Technology / target',state.targetId,targetOptions,'id="sensitivity-target"')+
      field('WTP ('+p.settings.currency+' per '+outcomeUnit()+')',p.settings.wtp,'type="number" min="0" step="any" data-scope="settings" data-field="wtp"')+
      '</div><p class="help">Differences are target minus comparator. Positive incremental net monetary benefit favours the target at the chosen WTP.</p></div>';
    html+='<section class="card"><div class="card-title"><h3>One-way sensitivity</h3>'+
      '<button class="btn primary small" data-action="owsa" '+(!selected.length || state.busy || incomplete.length?'disabled':'')+'>Run one-way analysis</button></div>'+
      '<p>Vary one input across its range. Keep the other parameters at their base values.</p>';
    if(eligible.length) html+='<div class="param-checks">'+eligible.map(q=>'<label><input type="checkbox" data-sensitive-param="'+esc(q.name)+'" '+
      (selected.includes(q)?'checked':'')+'><span>'+esc(q.name)+' <small>'+fmt(Number(q.low))+' to '+fmt(Number(q.high))+'</small></span></label>').join('')+'</div>';
    if(incomplete.length)html+='<p class="notice">Enter a complete, increasing range for '+incomplete.map(q=>esc(q.name)).join(', ')+'. Clear both bounds to exclude a parameter.</p>';
    html+='<p class="help">'+(eligible.length?'Select the inputs to vary.':'Enter a low and high value for at least one named parameter.')+' '+parameterLink+'</p></section>';
    html+='<section class="card"><div class="card-title"><h3>Probabilistic sensitivity analysis</h3></div><p>'+
      (uncertain.length?uncertain.length+' uncertain parameter'+(uncertain.length===1?'':'s')+'. Each draw is shared across strategies.':
      'All parameters are fixed. Add a distribution to an input with a justified uncertainty estimate.')+' '+parameterLink+'</p>';
    if(internal) html+='<div class="policy-setting">'+select('Internal decisions during PSA',state.policyMode,[
      ['reoptimize','Re-optimise for each draw and WTP'],['fixed-base','Hold base-case choices fixed']
    ],'id="psa-policy"')+'<p class="help">Re-optimisation lets later decisions use the sampled values as if known. Fixed choices use the actions selected at base inputs and base WTP throughout the simulation, including the acceptability curve.</p></div>';
    html+='<div class="analysis-controls">'+field('Iterations',state.iterations,'id="psa-iterations" type="number" min="10" max="5000" step="1" required')+
      field('Random seed',state.seed,'id="psa-seed" type="number" min="0" max="4294967295" step="1" required')+
      field('Maximum WTP',state.wtpMax,'id="psa-wtp-max" type="number" min="'+Math.max(0,Number(p.settings.wtp)||0)+'" step="any" required')+
      '<button class="btn primary" data-action="psa" '+(state.busy||!uncertain.length?'disabled':'')+'>'+ (state.busy?'Running…':'Run PSA')+'</button>'+
      (state.busy?'<button class="btn" data-action="cancel-psa">Cancel</button>':'')+'</div>'+
      '<p class="help">The seed reproduces the sequence of draws. Invalid draws stop the run so you can revise the distribution or probability row.</p>'+
      '<div id="psa-progress" '+(!state.busy?'hidden':'')+'><progress max="100" value="'+state.progress+'"></progress><span role="status">'+state.progress+'% complete</span></div></section>';
    return html+'<div id="sensitivity-charts"></div>'+runSettingsCard();
  }
  function clearSensitivityOutput(method) {
    state[method]=null;
    state.errors=[];
    state.warnings=[];
    autosave();
    const charts=$('#sensitivity-charts');
    if(charts) {
      charts.replaceChildren();
      if(state.owsa||state.psa)window.ModelCharts.renderSensitivity(state.project,state.owsa,state.psa,charts,
        {comparatorId:state.comparatorId,targetId:state.targetId,wtp:state.project.settings.wtp});
    }
    const settings=$('.run-settings');
    if(settings){const open=settings.open;settings.outerHTML=runSettingsCard();$('.run-settings').open=open;}
    document.querySelectorAll('.main-panel > .notice').forEach(item=>item.remove());
  }
  function guideContent(){
    if(simpleView()) return '<div class="content-header"><h2>Model guide</h2></div>'+
      '<section class="card"><h3>Decision tree</h3><p>The initial square connects all strategies. Select any event to edit its branch. Enter branch probabilities as percentages. The outcomes at each chance event must total 100%. For a terminal outcome, enter its cost and health outcome on the same row. Add branch creates another outcome at this event. Add chance event continues one branch. Open Results to see the payoffs and preferred choice.</p></section>'+
      '<section class="card"><h3>Markov model</h3><p>Set the number of cycles and their length. In the state table, enter the starting share, cost per cycle and utility. Each transition row describes where people go in one cycle and must total 100%. Select a state or arrow on the diagram to find its entry.</p></section>'+
      '<section class="card"><h3>Decision tree + Markov</h3><p>Start with a decision between strategies such as lifestyle alone and lifestyle plus treatment. Each arm can lead directly to its own cohort. Select a cohort to edit its states and transitions. The strategy and pathway identify the cohort you are editing.</p></section>'+
      '<section class="card"><h3>Results and saving</h3><p>Open <strong>Results</strong> to calculate the expected cost and health outcome for each strategy. <strong>Save model JSON</strong> downloads an editable copy. Use <strong>Open model</strong> to reopen it later.</p></section>';
    return `<div class="content-header"><div><h2>A practical modelling workbench</h2><p>Create, evaluate and document health-economic models. Everything runs within this HTML file, without licence fees or a server.</p></div></div>
    <section class="card guided-guide"><h3>Structure → Input tables → Run</h3><ol class="guided-stages"><li><strong>Build the structure.</strong> Choose one of the three model types under Start a model: Decision tree, Markov model, or Decision tree + Markov. Guided setup helps you name strategies, add branches or states, and check your draft. The direct editor is available too.</li><li><strong>Enter inputs together.</strong> Click Edit inputs in tables. Select a strategy to see its compact probability, cost and outcome tables. Expand details for expressions, advanced fields and shared settings. You can edit rows in any order.</li><li><strong>Evaluate.</strong> Check probability totals, click Run analysis, then review the graphs, tables and sensitivity analyses.</li></ol><p>Within Guided setup, Edit all model inputs in tables offers the same layout for your draft. Apply the draft when ready; Cancel keeps the committed model unchanged. Undo and Redo are available for edits made directly in the main workspace.</p><p><strong>Choosing a model:</strong> all three model types are available together in Start a model. Ordinary decision trees contain decision, chance and terminal nodes; choose Decision tree + Markov when you need cohort branches. Symbols use consistent colours, and compact input tables focus on the selected strategy. New models default to USD. Existing models and examples retain their stated currency; relabelling a currency does not convert any cost.</p></section>
    ${symbolLegend(false)}
    <div class="guide-grid"><section class="card"><h3>1. Create a decision tree</h3><ol><li>Start with the two strategies at the initial square, for example Sumatriptan and Caffeine/ergotamine.</li><li>Add a chance event called Response to treatment. Its outgoing branches are Relief and No relief. The event is the question; its branches are the possible outcomes.</li><li>Under Relief, add No recurrence and Recurrence. Under No relief, add Endures attack and ER; ER can branch again into Relief and Hospitalisation.</li><li>For strategies with the same pathways, use Copy this tree to another strategy in Structure. Review any shared parameter links. Use Input tables to fill conditional probabilities and pathway costs and outcomes for each strategy. The probability table shows the parent event so each value has a clear context.</li><li>Run analysis and compare expected costs and outcomes across strategies.</li></ol><p class="help">The initial square appears automatically above the strategies. A strategy does not have a probability: it is an option being compared. At each chance event, the outgoing branch probabilities sum to 1. Use <code>auto</code> for one residual branch.</p></section>
    <section class="card"><h3>2. Create a Markov model</h3><ol><li>Define mutually exclusive health states and the initial proportion in each state. Initial proportions sum to 1.</li><li>Use Decision tree + Markov to compare treatment arms.</li><li>Open Input tables to enter each strategy’s transition matrix, state costs and utilities, and treatment costs.</li><li>Set the number of cycles, years per cycle, discount rates and reward timing in the settings table.</li><li>Run analysis for state occupancy, survival, cycle rewards and economic results.</li></ol><p class="help">Rows of a transition matrix are states at the start of a cycle; columns are states at the end. Each row sums to 1. A death state is absorbing and has zero recurring cost and utility.</p></section>
    <section class="card"><h3>3. Enter and check the inputs</h3><ul><li>Tables follow the current structure. Add or remove branches and states using Structure or Guided setup, then return to Input tables. Use the strategy selector or sidebar to move between options; choosing All strategies displays them together.</li><li>Enter numbers directly or use named parameters such as <code>p_relief</code>, <code>test_cost</code> and <code>utility_well</code>. Parameter values, ranges and distributions remain editable under Parameters.</li><li>Tree costs and effects accumulate along a path. If a terminal cost represents the full pathway total, keep costs at earlier nodes zero to avoid counting them twice.</li><li>Tree payoffs can use a direct outcome value or utility × years. Direct values retain their numerical value when outcome units change; review each payoff yourself.</li><li>The migraine example uses a custom per-attack expected utility score. A duration was not supplied, so these scores are not described as QALYs.</li><li>New models use USD. Historical examples retain their source currency or unspecified cost units. Changing the currency label does not apply an exchange rate.</li></ul></section>
    <section class="card"><h3>4. Understand timing and units</h3><ul><li>Transition probabilities are per cycle. They are not automatically converted when cycle length changes.</li><li>Markov state and treatment costs are annual rates, multiplied by years per cycle. Initial strategy costs occur once at time zero.</li><li>Half-cycle correction averages start and end state occupancy. Transition-event costs occur once for each transition and are not multiplied by cycle length or half-cycle corrected.</li><li>Markov cycle rewards are discounted at the cycle end. Tree costs and effects are discounted at each node’s payoff year.</li><li>Tree utility × years is treated as one total at the specified payoff year.</li></ul></section>
    <section class="card"><h3>5. Read the economic results</h3><ul><li>Costs and effects are per initial person. Cohort plots also show counts using the entered cohort size.</li><li>ICER = incremental cost ÷ incremental effect. Check dominance before interpreting the ratio.</li><li>NMB = WTP × effect − cost. The highest NMB is preferred at that willingness to pay.</li><li>Incremental values are relative to the selected comparator. One standalone cohort reports totals; an incremental comparison requires at least two strategies.</li><li>The chosen WTP is a model input. Changing it can change which strategy has the highest NMB.</li><li>Pathway tables show joint probabilities and probability-weighted contributions to costs and outcomes.</li></ul></section>
    <section class="card"><h3>6. Explore uncertainty</h3><ul><li>Define a named parameter’s low and high values for one-way analysis.</li><li>For PSA, provide distributions and SDs from evidence, or document the assumptions used.</li><li>Each sampled value is shared across strategies. Parameters are sampled independently in this MVP.</li><li>For a tree with later decisions, select a PSA policy. The original mode selects an action using each draw and WTP. Fixed base-case choices use the action selected at base inputs and base WTP for every draw and threshold. These modes answer different questions.</li><li>The acceptability curve shows the fraction of draws with the highest NMB at each WTP.</li><li>Sampled transition rows still need to sum to 1. A residual <code>auto</code> probability can help preserve the row total.</li></ul></section>
    <section class="card"><h3>7. Save and share your work</h3><p>Students need only the ModelLab HTML file. Download it and open it in a browser; no installation, licence account or internet connection is required. Save model JSON or an Excel inputs workbook separately to keep your work.</p><ul><li><strong>Save model JSON</strong> retains structure, expressions, parameters and analysis selections, including the PSA seed. It also supports unfinished direct-editor models. Apply guided drafts before saving the complete model.</li><li><strong>Export → Excel inputs</strong> creates an editable workbook that can be opened again with Open model. Edit the marked value cells and retain identifiers and sheet names. Enter ModelLab expressions as text, not Excel formulas. Structural changes are made in the app.</li><li>Excel imports show their edits before you apply them. Correct invalid Excel inputs in the workbook. An unfinished JSON model can be opened explicitly as a draft.</li><li><strong>Export → Excel results</strong> includes output tables and the cohort trace and rewards for every cycle. PowerPoint teaching slides, CSV tables, SVG graphs and Print / PDF are also available.</li><li>Browser autosave is a convenience and may be unavailable for local files. Download your model regularly. New model and Guide offer the last replaced workspace when available. With storage blocked, this recovery copy lasts only for this session.</li><li>The app works without an internet connection and sends no model data to a server.</li></ul>${recoveryControl()}<p>See <button class="inline-link" data-tab="about">About &amp; licence</button> for permissions and acknowledgement wording.</p></section>
    <section class="card"><h3>Decision tree + Markov</h3><p>Choose Decision tree + Markov from the three options in New model. This model type allows an M branch at the start of a strategy or after a chance event. Ordinary decision trees keep their own three node types, and existing combined models continue to open with their cohort branches intact.</p><p>Each M branch contains one cohort. Use Guided branch setup or Edit branch directly, then Apply branch &amp; return. Cancel keeps the previous branch. Entry costs and effects are additional one-off amounts.</p><p class="help">Branches share the tree’s named parameters, currency, outcome units and discount rates. Each branch has its own cycle count, cycle length and timing. Branch charts are conditional on entering the cohort; tree totals weight them by the probability of reaching it. Only QALYs or life-years are supported for embedded cohorts.</p></section>
    <section class="card"><h3>Scope of this MVP</h3><p>Classroom expected-value decision trees and deterministic cohort Markov models, with multiple alternatives, mathematical expressions, time-dependent transitions and parameter uncertainty.</p><p class="help">Vaccine examples represent direct effects in a static population. Dynamic transmission, herd effects, individual microsimulation, correlated PSA, calibration and direct import of proprietary TreeAge files are outside this version.</p></section></div>
    <div class="card" style="margin-top:17px"><h3>Expression reference</h3><div class="formula-list"><code>+ − * / ^ ( )</code><span>Arithmetic with numbers and named parameters</span><code>if(condition, yes, no)</code><span>Conditional value; comparisons include &lt;, &lt;=, &gt;, &gt;= and ==</span><code>min(a,b), max(a,b), abs(x)</code><span>Common mathematical functions</span><code>exp(x), log(x), sqrt(x), pow(a,b)</code><span>Additional functions</span><code>cycle, t, dt</code><span>Markov cycle number (starts at 1), years at cycle start, and years per cycle</span><code>auto</code><span>One complementary probability in each transition row or chance-event group</span></div><p class="help">Expressions are parsed as mathematics. Arbitrary JavaScript is not executed.</p></div>`;}

  function aboutContent(){
    const l=window.ModelLabLegal;
    if(!l)return '<div class="content-header"><div><h2>About, licence and use</h2><p>Licence information is unavailable in this build. Please use the complete standalone HTML release.</p></div></div>';
    const officialLink=(url,title)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(title)+' <span aria-hidden="true">↗</span></a>';
    const fullText=(title,text)=>text?'<details class="legal-full-text"><summary>'+esc(title)+'</summary><pre>'+esc(text)+'</pre></details>':'';
    return '<div class="content-header"><div><h2>About, licence and use</h2><p>A teaching tool you can keep using, adapting and sharing.</p></div></div>'+
      '<section class="card legal-intro" aria-labelledby="legal-app-title"><div><span class="legal-eyebrow">Created by '+esc(l.creator)+'</span><h3 id="legal-app-title">'+esc(l.appName)+'</h3><p>'+esc(l.purpose)+'</p><p>'+esc(l.permissions)+'</p></div><div class="legal-version"><span>Teaching release</span><strong>'+esc(l.version)+'</strong><small>'+esc(l.year)+'</small></div></section>'+
      '<div class="legal-grid"><section class="card legal-licence"><span class="legal-eyebrow">App and source code</span><h3>'+esc(l.softwareLicenseName)+'</h3><p>'+esc(l.softwareScope)+'</p><ul><li>Use, copy, modify and share the software, including for commercial purposes.</li><li>Retain the copyright and permission notices in copies or substantial portions.</li></ul><p class="legal-official">'+officialLink(l.softwareLicenseUrl,'Official MIT licence')+'</p>'+fullText('Read the full MIT licence',l.softwareLicenseText)+'</section>'+
      '<section class="card legal-licence"><span class="legal-eyebrow">Original documentation and teaching content</span><h3>'+esc(l.contentLicenseName)+'</h3><p>'+esc(l.contentScope)+'</p><ul><li>Share and adapt the covered content, including for commercial purposes.</li><li>Give appropriate credit, link to the licence and indicate changes.</li></ul><p class="legal-official">'+officialLink(l.contentLicenseUrl,'Official CC BY 4.0 licence')+'</p>'+fullText('Read the full CC BY 4.0 licence',l.contentLicenseText)+'</section></div>'+
      '<section class="card legal-credit" aria-labelledby="legal-credit-heading"><h3 id="legal-credit-heading">Acknowledging the tool</h3><p>'+esc(l.attributionNote)+'</p><div class="legal-copy-block"><label for="legal-citation">Suggested citation</label><textarea id="legal-citation" rows="3" readonly spellcheck="false">'+esc(l.citation)+'</textarea><button class="btn small" data-action="copy-acknowledgement" data-copy-target="legal-citation">Copy citation</button></div><div class="legal-copy-block"><label for="legal-acknowledgement">Short acknowledgement</label><textarea id="legal-acknowledgement" rows="3" readonly spellcheck="false">'+esc(l.acknowledgement)+'</textarea><button class="btn small" data-action="copy-acknowledgement" data-copy-target="legal-acknowledgement">Copy acknowledgement</button></div></section>'+
      '<section class="card legal-disclaimer" aria-labelledby="legal-use-heading"><h3 id="legal-use-heading">Purpose and responsibility</h3><ul>'+l.disclaimer.map(text=>'<li>'+esc(text)+'</li>').join('')+'</ul></section>'+
      '<div class="legal-grid"><section class="card"><h3>Your own models and outputs</h3><p>These licences apply to ModelLab’s software and covered original content. They do not automatically apply to your independently created model inputs or analytical conclusions.</p><p class="help">Reused ModelLab content and third-party material retain their applicable terms. Document the sources and assumptions behind your analysis.</p></section><section class="card"><h3>Teaching examples and third-party sources</h3><p>'+esc(l.thirdPartyNotice)+'</p></section></div>'+
      (l.thirdPartySoftwareNotice?'<section class="card"><h3>Bundled software components</h3><p>'+esc(l.thirdPartySoftwareNotice)+'</p>'+fullText('Read bundled software notices and licences',l.thirdPartySoftwareText)+'</section>':'')+'<p class="legal-bottom">© '+esc(l.year)+' '+esc(l.creator)+'. Permissions and exclusions are set out above. Licence texts are included for offline reference; official links open externally.</p>';
  }

  async function copyAcknowledgement(targetId){
    const field=document.getElementById(targetId);
    if(!field)return;
    const text=field.value;
    try{
      if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);notify('Acknowledgement copied.');return;}
    }catch(_){}
    field.focus();field.select();field.setSelectionRange(0,field.value.length);
    try{if(document.execCommand?.('copy')){notify('Acknowledgement copied.');return;}}catch(_){}
    notify('Text selected. Press Ctrl+C or ⌘C to copy.');
  }
  function lockEditorControls(){
    if(state.busy||state.ioBusy){$('#app').querySelectorAll('input,select,textarea').forEach(el=>{el.disabled=true;});$('#app').querySelectorAll('[data-action]').forEach(el=>{if(state.ioBusy||!['save','export','print','cancel-psa','toggle-transition-costs'].includes(el.dataset.action))el.disabled=true;});}
    if(state.branchContext){$('#app').querySelectorAll('[data-action="new"],[data-action="examples"],[data-action="import"],[data-action="add-strategy"],[data-action="clone-strategy"],[data-action="delete-strategy"]').forEach(el=>el.disabled=true);for(const key of inheritedSettings)$('#app').querySelectorAll('[data-scope="settings"][data-field="'+key+'"]').forEach(el=>{el.disabled=true;el.title='Inherited from the parent decision tree';});}
  }
  function refreshEditorChrome(){
    const fragment=document.createElement('div');fragment.innerHTML=header();
    const subline=$('.project-subline'),nextSubline=fragment.querySelector('.project-subline');if(subline&&nextSubline)subline.innerHTML=nextSubline.innerHTML;
    const title=$('.project-title');if(title&&title.value!==state.project.name)title.value=state.project.name;
    const undo=$('.project-actions [data-action="undo"]'),redo=$('.project-actions [data-action="redo"]');if(undo)undo.disabled=!state.history.length||state.busy||state.ioBusy;if(redo)redo.disabled=!state.future.length||state.busy||state.ioBusy;
    const side=$('.side-panel');if(side){
      fragment.innerHTML=sidebar();const nextSide=fragment.firstElementChild;
      for(const button of side.querySelectorAll('[data-strategy]')){const modelStrategy=state.project.strategies.find(s=>s.id===button.dataset.strategy);if(modelStrategy)button.querySelector('.strategy-name').textContent=modelStrategy.name;}
      // Keep existing controls in place: a blur change can happen between a
      // pointer-down and click on Run, Undo, or a sidebar strategy/settings field.
      let after=side.querySelector('[data-scope="settings"][data-field="outcome"]').closest('label');
      for(const key of ['outcomeLabel','outcomeUnit']){
        const selector='[data-scope="settings"][data-field="'+key+'"]',existing=side.querySelector(selector)?.closest('label'),incoming=nextSide.querySelector(selector)?.closest('label');
        if(incoming){if(existing)after=existing;else{const added=incoming.cloneNode(true);after.insertAdjacentElement('afterend',added);after=added;}}else existing?.remove();
      }
      const oldHelp=side.querySelector('.custom-outcome-help'),newHelp=nextSide.querySelector('.custom-outcome-help');if(newHelp&&!oldHelp)after.insertAdjacentElement('afterend',newHelp.cloneNode(true));else if(oldHelp&&!newHelp)oldHelp.remove();
      for(const input of side.querySelectorAll('[data-scope="settings"][data-field]')){const fresh=nextSide.querySelector('[data-scope="settings"][data-field="'+input.dataset.field+'"]');if(fresh){if(input.value!==fresh.value)input.value=fresh.value;const label=input.closest('label')?.querySelector('span'),freshLabel=fresh.closest('label')?.querySelector('span');if(label&&freshLabel)label.textContent=freshLabel.textContent;}}
      const horizon=side.querySelector('.horizon-help'),nextHorizon=nextSide.querySelector('.horizon-help');if(horizon&&nextHorizon)horizon.textContent=nextHorizon.textContent;
    }
    document.querySelectorAll('.main-panel > .notice, .simple-workspace > .notice').forEach(el=>el.remove());
    lockEditorControls();
  }
  function mountInputTables(){
    inputsController=null;const container=$('#model-input-tables');if(!container||!window.ModelInputs)return;
    try{inputsController=window.ModelInputs.render(state.project,container,{section:'all',student:!fullEditor,selectedStrategyId:selectedInputStrategy(),embedded:!!state.branchContext,allowEmbeddedParameters:!!state.branchContext,onStrategyChange:(id)=>{
      if(!container.isConnected)return;
      if(state.busy||state.ioBusy){inputsController?.refresh(state.project,{selectedStrategyId:selectedInputStrategy()});lockEditorControls();return;}
      if(id==='all')state.inputStrategyId='all';
      else if(state.project.strategies.some(s=>s.id===id)){state.strategyId=id;state.inputStrategyId=null;state.nodeId=strategy().tree?.id||null;}
      else return;
      syncStrategySelection();
    },onChange:(nextProject)=>{
      if(!container.isConnected)return;
      if(state.busy||state.ioBusy){inputsController?.refresh(state.project);lockEditorControls();return;}
      if(state.branchContext)for(const key of inheritedSettings)nextProject.settings[key]=state.project.settings[key];
      commit(()=>{state.project=nextProject;},{render:false});
    }});}catch(e){container.innerHTML='<div class="notice error">Could not display input tables: '+esc(e.message)+'</div>';}
  }
  function focusPage() {
    const heading=$('.main-panel h2');
    if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
    window.scrollTo(0,0);
  }
  function render(){if(!state.project)return;pendingEditorRender=false;clearTimeout(editorTimer);const scroll=window.scrollY;$('#app').innerHTML=header()+'<div id="edit-feedback"></div><div class="app-layout">'+(state.tab==='build'&&!simpleView()?sidebar():'')+'<main id="workspace-main" tabindex="-1" class="main-panel '+(state.tab==='build'&&!simpleView()?'':'wide')+'">'+({build:buildContent,results:resultContent,sensitivity:sensitivityContent,guide:guideContent,about:aboutContent}[state.tab])()+'</main></div><footer class="app-footer"><span>ModelLab · Version '+esc(window.ModelLabLegal?.version||'0.7')+' · Offline, browser-based calculations <button class="inline-link footer-licence" data-tab="guide">Guide</button> <button class="inline-link footer-licence" data-tab="about">About &amp; licence</button></span><span>Save your model as JSON or an Excel inputs workbook. Review all assumptions before interpreting results.</span></footer>';
    mountInputTables();
    mountSimpleEditor();
    mountStudentSensitivity();
    try{if($('#model-diagram')&&window.ModelCharts){if((state.project.type==='markov'||state.treeDiagramMode==='all')&&window.ModelCharts.renderModelDiagram)window.ModelCharts.renderModelDiagram(state.project,$('#model-diagram'),{onSelectNode:(id,strategyId)=>{if(strategyId)state.strategyId=strategyId;state.nodeId=typeof id==='object'?id.id:id;render();}});else window.ModelCharts.renderDiagram(state.project,strategy(),$('#model-diagram'),{selectedNodeId:state.nodeId,onSelectNode:id=>{state.nodeId=typeof id==='object'?id.id:id;render();}});}if($('#results-charts')&&state.result?.valid&&!state.stale)window.ModelCharts.renderResults(state.project,state.result,$('#results-charts'),{student:!fullEditor,economicFirst:simpleView()});if($('#sensitivity-charts')&&(state.owsa||state.psa))window.ModelCharts.renderSensitivity(state.project,state.owsa,state.psa,$('#sensitivity-charts'),{comparatorId:state.comparatorId,targetId:state.targetId,wtp:state.project.settings.wtp});}catch(e){console.error(e);const box=$('#results-charts')||$('#model-diagram')||$('#sensitivity-charts');if(box)box.innerHTML='<div class="notice error">Could not draw this view: '+esc(e.message)+'</div>';}
    displayRejectedEdit();
    placeEconomicControl();
    lockEditorControls();
    window.scrollTo(0,scroll);}

  function download(name,text,type='application/json'){const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function safeName(s){return String(s||'model').replace(/[^a-z0-9_-]+/gi,'_').replace(/^_+|_+$/g,'').slice(0,80)||'model';}
  function downloadModel() {
    if(wizardOpen())return;
    const active=document.activeElement;
    if(active?.matches('input:not([type=file]), textarea, select'))active.blur();
    captureAnalysis();
    try {
      download(safeName(state.project.name)+'.json',JSON.stringify(state.project,null,2));
      notify(state.branchContext ? 'Downloading this branch as a separate model. Apply the branch to save the complete tree.' : 'JSON download requested. Open this file in ModelLab to resume.');
    } catch(error) { notify('Could not download the model. '+error.message); }
  }
  function csvValue(v){if(v==null)return '';if(typeof v==='object')v=JSON.stringify(v);let s=String(v);if(typeof v==='string'&&/^[=+@\t\r-]/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
  function csv(rows){if(!rows.length)return '';const keys=[...new Set(rows.flatMap(x=>Object.keys(x)))];return keys.map(csvValue).join(',')+'\r\n'+rows.map(row=>keys.map(k=>csvValue(row[k])).join(',')).join('\r\n');}
  function exportTables(){const r=state.result;if(!r?.valid||state.stale){notify('Run the current model before exporting results.');return;}let tables={};try{tables=window.ModelCharts.tableRows(state.project,r)||{};}catch(_){}if(!tables||Array.isArray(tables))tables={};if(!Object.keys(tables).length){tables.CEA=r.cea;for(const x of r.results||[]){if(x.trace?.length)tables['Cohort - '+x.name]=x.trace.map(v=>({cycle:v.cycle,time:v.time,alive:v.alive,...v.states}));if(x.rewards?.length)tables['Annual rewards - '+x.name]=x.rewards;if(x.nodeDetails?.length)tables['Tree - '+x.name]=x.nodeDetails;}}if(state.owsa?.valid){tables['One-way sensitivity']=state.owsa.rows;tables['One-way curves']=state.owsa.curves;}if(state.psa?.valid){tables['PSA draws']=state.psa.draws;tables.CEAC=state.psa.ceac.map(x=>({wtp:x.wtp,...x.probabilities}));}const names=Object.keys(tables).filter(k=>Array.isArray(tables[k])&&tables[k].length);if(!names.length){notify('No numerical tables are available.');return;}modal('Export a numerical table','<p class="muted">Choose a table to download as CSV. See column labels for units and denominators. Markov branch tables distinguish conditional values per entrant from weighted values per initial person.</p><label><span>Table</span><select id="export-table" style="width:100%">'+names.map((n,i)=>'<option value="'+i+'">'+esc(n)+'</option>').join('')+'</select></label><div class="modal-actions"><button class="btn" data-close-modal>Cancel</button><button class="btn primary" id="download-csv">Download CSV</button></div>');$('#download-csv').onclick=()=>{const n=names[Number($('#export-table').value)];download(safeName(state.project.name)+'_'+safeName(n)+'.csv',csv(tables[n]),'text/csv;charset=utf-8');closeModal();};}
  function modal(title,body){modalPreviousFocus=document.activeElement;$('#modal-root').innerHTML='<div class="modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div class="modal-head"><h2>'+esc(title)+'</h2><button class="modal-close" data-close-modal aria-label="Close dialog">×</button></div>'+body+'</section></div>';setTimeout(()=>$('#modal-root button, #modal-root input, #modal-root select')?.focus(),0);}
  function closeModal(){if(pendingEditorRender)queueEditorRender();const hadModal=!!$('#modal-root').firstElementChild;$('#modal-root').innerHTML='';if(hadModal&&modalPreviousFocus?.isConnected)modalPreviousFocus.focus();modalPreviousFocus=null;}
  function launchWizard(project=state.project,isNew=false){
    if(state.busy||state.ioBusy){notify('Wait for the current operation to finish before changing models.');return false;}
    if(wizardOpen())return false;
    if(!window.ModelWizard?.open){notify('The guided builder could not be loaded. The direct editor remains available.');return false;}
    let draft;
    try{draft=normalize(project);}catch(e){notify('Could not start guided setup: '+e.message);return false;}
    closeModal();
    window.ModelWizard.open({project:draft,isNew,student:!fullEditor,embedded:!!state.branchContext,breadcrumb:state.branchContext?.breadcrumb,onComplete:(completed,options={})=>{
      let candidate;
      try{candidate=normalize(completed);}catch(e){notify('Please check the model before applying it: '+e.message);return false;}
      const checked=window.ModelEngine.run(candidate,{comparatorId:candidate.analysis?.comparatorId});
      if(!checked.valid){notify('Please resolve the model inputs before applying: '+checked.errors.join(' '));return false;}
      if(isNew&&!replaceConfirm())return false;
      const before=!isNew?JSON.stringify(state.project):null;
      if (isNew) installReplacement(candidate); else installProject(candidate);
      if(before&&before!==JSON.stringify(state.project))state.history=[before];
      state.tab=options.run===false?'build':'results';render();
      notify(options.run===false?'Model applied. Continue in the direct editor.':'Model applied and evaluated.');
      return true;
    },onCancel:()=>{notify('Guided setup closed. Your current model is unchanged.');}});
    return true;
  }
  function chooseNew() {
    if(fullEditor)return chooseDetailedModel();
    const types = [
      ['tree','Decision tree','Follow events to a final outcome.','chance'],
      ['markov','Markov model','Follow one cohort through health states over time.','markov'],
      ['hybrid','Decision tree + Markov','Compare strategies, each with its own Markov process. A chance event can come first.','markov']
    ];
    const choices = types.map(([key,title,help,symbol]) =>
      '<button class="template-card" data-new-type="'+key+'"><span class="model-symbol" aria-hidden="true">'+(key==='markov' ? nodeSymbol('markov') : nodeSymbol('decision')+' → '+nodeSymbol(symbol))+'</span><strong>'+title+'</strong><p>'+help+'</p></button>').join('');
    modal('Start a model','<div class="template-grid three-choices">'+choices+'</div>'+
      '<details class="direct-choice"><summary>Guided setup</summary><div class="content-tools">'+
      types.map(([key,title])=>'<button class="btn small" data-guided-type="'+key+'">'+title+'</button>').join('')+
      '</div></details>'+recoveryControl());
  }

  function chooseDetailedModel(){
    modal('Create your own model','<button class="btn primary" data-action="new-comparison">Compare two strategies</button><p class="muted">Choose a model type. Build its structure first, then enter probabilities, costs and outcomes in compact input tables.</p>'+
      '<section class="guided-choice"><div class="guided-choice-heading"><h3>Guided setup</h3><span class="pill teal">Recommended</span></div><div class="template-grid three-choices">'+
      '<button class="template-card guided-card" data-guided-type="tree"><span class="model-symbol" aria-hidden="true">'+nodeSymbol('decision')+'<span>→</span>'+nodeSymbol('chance')+'<span>→</span>'+nodeSymbol('terminal')+'</span><strong>Decision tree</strong><p>Compare options through decisions, uncertain events and final outcomes.</p></button>'+
      '<button class="template-card guided-card" data-guided-type="markov"><span class="model-symbol" aria-hidden="true">'+'<svg viewBox="0 0 64 25" width="64" height="25" fill="none" stroke="#147d8d" stroke-width="2" aria-hidden="true"><rect x="2" y="4" width="16" height="16" rx="4"/><path d="M21 9h20l-4-3m4 10H21l4 3"/><rect x="45" y="4" width="16" height="16" rx="4"/></svg>'+'<span></span></span><strong>Markov model</strong><p>Follow one cohort through health states over repeated cycles.</p></button>'+
      '<button class="template-card guided-card" data-guided-type="hybrid"><span class="model-symbol" aria-hidden="true">'+nodeSymbol('decision')+'<span>→</span>'+nodeSymbol('markov')+'</span><strong>Decision tree + Markov</strong><p>Compare strategies, each with its own Markov process. A chance event can come first.</p></button></div>'+
      '<div class="guided-example-links"><span>Learn with a course example:</span><button class="btn small" data-guided-template="migraine_tree">Migraine decision tree</button><button class="btn small" data-guided-template="hiv_monotherapy">HIV monotherapy cohort</button><button class="btn small" data-guided-template="hiv_decision_markov">HIV decision tree + Markov</button></div></section>'+
      '<details class="direct-choice"><summary>Open the direct editor</summary><p class="help">Build with node inspectors or state tables, then use Input tables for the numbers. Guided setup remains available for all three model types.</p><div class="content-tools direct-model-options">'+
      '<button class="btn" data-new-type="tree">Decision tree</button><button class="btn" data-new-type="markov">Markov model</button><button class="btn" data-new-type="hybrid">Decision tree + Markov</button></div></details>'+recoveryControl());
  }

  function chooseExamples() {
    const list=templates().filter(t=>!t.id.startsWith('blank'));
    const groups=[
      {key:'tree',name:'Decision tree',featured:['treatment_tree','migraine_tree']},
      {key:'markov',name:'Markov model',featured:['recovery_markov','hiv_monotherapy']},
      {key:'hybrid',name:'Decision tree + Markov',featured:['procedure_follow_up','hiv_decision_markov']}
    ];
    const titles={
      treatment_tree:'Treatment success and failure',migraine_tree:'Migraine treatment',
      diagnostic_tree:'Diagnostic testing',vaccine_tree:'Vaccination',
      hiv_monotherapy:'HIV monotherapy',hiv_decision_markov:'HIV treatment by strategy'
    };
    const summaries={
      treatment_tree:'Compare a new treatment with current care using two possible outcomes.',
      migraine_tree:'Trace relief, recurrence and emergency care after a migraine attack.',
      hiv_monotherapy:'Follow one cohort on monotherapy over 20 annual cycles.',
      hiv_decision_markov:'Follow each treatment choice into its own HIV cohort.'
    };
    function card(t) {
      return '<button type="button" class="example-card" data-template="'+esc(t.id)+'"><strong>'+
        esc(titles[t.id] || t.name)+'</strong><span>'+esc(summaries[t.id] || t.description)+'</span></button>';
    }
    function band({key,name,featured}) {
      const members=list.filter(t=>(t.type==='markov'?'markov':isHybrid(t)?'hybrid':'tree')===key);
      const first=featured.map(id=>members.find(t=>t.id===id)).filter(Boolean);
      const more=members.filter(t=>!first.includes(t));
      return '<section class="example-band example-'+key+'" aria-labelledby="examples-'+key+'"><h3 id="examples-'+key+'">'+
        esc(name)+'</h3><div class="example-cards">'+first.map(card).join('')+'</div>'+
        (more.length?'<details><summary>More '+esc(name.toLowerCase())+' examples ('+more.length+')</summary>'+
          '<div class="example-cards">'+more.map(card).join('')+'</div></details>':'')+'</section>';
    }
    modal('Worked examples','<div class="examples-gallery">'+groups.map(band).join('')+
      '</div><p class="examples-note">HIV and migraine use course data. The other examples use illustrative values.</p>');
  }
  function replaceConfirm(){return !state.project||pristineStarter||confirm('Replace the current model? Save the current model as JSON or Excel first if you want to keep this version.');}
  function duplicateTree(n){const v=copy(n);function ids(x){x.id=uid('node');x.children?.forEach(ids);}ids(v);return v;}
  function newNode(type,prob='0'){const n={id:uid('node'),type,name:type==='markov'?'Markov cohort':type==='terminal'?'New outcome':type==='decision'?'New decision':'New event',prob,cost:'0',effect:'0',time:'0',payoffMode:'direct',utility:'1',years:'1',children:[]};if(type==='markov')n.markovModel=blankBranch();return n;}

  const inheritedSettings=['outcome','outcomeLabel','outcomeUnit','currency','discountCost','discountEffect','wtp','cohort'];
  function startingProject(type) {
    if (type === 'comparison') type='hybrid';
    if (!window.StudentEditor) {
      const id = type === 'markov' ? 'blank_markov_single' : type === 'hybrid' ? 'blank_hybrid' : 'blank_tree';
      return window.ModelTemplates.get(id);
    }
    if (type === 'tree') {
      const project = window.ModelTemplates.get('blank_tree');
      project.parameters = [];
      project.notes = '';
      project.provenance = '';
      for (const arm of project.strategies) {
        arm.tree.children[0].prob = '';
        arm.tree.children.forEach(child => { child.effect = '0'; });
      }
      return project;
    }
    const project = window.StudentEditor.create();
    if (type === 'hybrid') return window.ModelTemplates.asDecisionMarkov(project);
    if (type === 'markov') {
      project.name = 'New Markov model';
      project.strategies = [project.strategies[0]];
      project.strategies[0].name = 'Cohort';
    }
    return project;
  }
  function blankBranch(){const p=startingProject('markov');if(p.parameters.length){const env=Object.fromEntries(p.parameters.map(q=>[q.name,Number(q.value)]));for(const s of p.strategies)for(const row of Object.values(s.transitions))for(const key of Object.keys(row))if(String(row[key]).toLowerCase()!=='auto')row[key]=String(window.ModelEngine.evaluateExpression(row[key],env));p.parameters=[];}return p;}
  function hasMarkov(p=state.project){return p.type==='tree'&&p.strategies.some(s=>allNodes(s.tree).some(e=>e.node.type==='markov'));}
  function markovBranchCard(n){const m=n.markovModel;return '<div class="markov-branch-card"><span class="pill teal">Markov cohort</span><h4>'+esc(m?.name||n.name)+'</h4><p>'+esc(m?.states?.length||0)+' states · '+esc(m?.settings?.cycles||0)+' cycles × '+esc(m?.settings?.cycleLength||0)+' years</p><div class="content-tools"><button class="btn small primary" data-action="wizard-markov">Guided branch setup</button><button class="btn small" data-action="edit-markov">Edit branch directly</button></div><p class="help">The cohort supplies future costs and outcomes. Entry rewards above are additional one-off amounts. Model parameters and discount rates are shared with the tree.</p></div>';}
  function branchBanner(){const ctx=state.branchContext;if(!ctx)return state.ioBusy?'<div class="operation-banner" role="status">'+esc(state.ioMessage)+'</div>':'';return '<section class="branch-banner" aria-label="Markov branch draft"><div><div class="branch-breadcrumb">'+esc(ctx.breadcrumb)+'</div><strong>Markov cohort inputs</strong><p>Apply your changes to return to this branch.</p></div><div class="content-tools"><button class="btn" data-action="cancel-branch">Cancel branch changes</button><button class="btn primary" data-action="apply-branch">Apply branch &amp; return</button></div></section>';}
  function openMarkovBranch(nodeId,guided=false){
    if(state.busy||state.ioBusy||state.branchContext||state.project.type!=='tree')return false;
    const owner=strategy(),node=owner&&allNodes(owner.tree).find(e=>e.node.id===nodeId)?.node;
    if(!node||node.type!=='markov')return false;
    try {
      const draft=window.ModelEngine.effectiveMarkovProject(state.project,node);
      const nodes=allNodes(owner.tree);
      const path=[];
      for (let entry=nodes.find(item=>item.node===node); entry; entry=nodes.find(item=>item.node===entry.parent)) path.unshift(entry.node.name);
      state.branchContext={snapshot:{...state},ownerId:owner.id,nodeId,breadcrumb:[owner.name,...path].join(' › ')};
      installProject(draft,{save:false,analyze:false});
      state.branchContext.initial=JSON.stringify(state.project);
      state.autosave='Branch draft · apply to save in the tree';
      render();
      if(guided)launchWizard(state.project);
      return true;
    } catch(e) {
      if(state.branchContext){Object.assign(state,state.branchContext.snapshot);state.branchContext=null;render();}
      notify('Could not open this Markov branch: '+e.message);
      return false;
    }
  }
  function applyBranch(){
    const ctx=state.branchContext;if(!ctx||state.busy||state.ioBusy)return false;
    const branch=copy(state.project);if(branch.strategies.length!==1){notify('Each Markov branch must contain exactly one cohort strategy.');return false;}
    const checked=window.ModelEngine.run(branch);if(!checked.valid){state.errors=checked.errors;render();notify('Resolve the branch inputs before applying it.');return false;}
    const parent=copy(ctx.snapshot.project);parent.parameters=copy(branch.parameters);for(const key of inheritedSettings)branch.settings[key]=parent.settings[key];branch.parameters=[];
    const node=allNodes(parent.strategies.find(s=>s.id===ctx.ownerId).tree).find(e=>e.node.id===ctx.nodeId).node;node.markovModel=branch;
    const validated=window.ModelEngine.run(parent,{comparatorId:ctx.snapshot.comparatorId});
    // Editing one complete cohort is possible while another branch is still unfinished.
    // A change to shared parameters must still validate everywhere before being applied.
    const wasValid=ctx.snapshot.result?.valid && !ctx.snapshot.stale;
    const sharedChanged=JSON.stringify(parent.parameters)!==JSON.stringify(ctx.snapshot.project.parameters);
    if(!validated.valid && (wasValid || sharedChanged)){
      state.errors=validated.errors;render();notify('Resolve the combined model errors before applying the branch.');return false;
    }
    Object.assign(state,ctx.snapshot);state.branchContext=null;
    commit(()=>{state.project=parent;state.strategyId=ctx.ownerId;state.nodeId=ctx.nodeId;state.tab='build';state.buildTab='tree';state.treeDiagramMode='all';});
    if(validated.valid){run(false);notify('Cohort applied. The decision tree has been evaluated.');}
    else notify('Cohort applied. Complete the remaining branches before running the model.');
    return true;
  }
  function cancelBranch(){const ctx=state.branchContext;if(!ctx||state.busy||state.ioBusy)return false;if(JSON.stringify(state.project)!==ctx.initial&&!confirm('Discard this branch draft and return to the unchanged decision tree?'))return false;Object.assign(state,ctx.snapshot);state.branchContext=null;render();notify('Returned to the decision tree. Branch changes were discarded.');return true;}
  function chooseExport(){const ready=state.result?.valid&&!state.stale&&!state.busy,available=!!window.ModelExports;let inputsValid=false;try{inputsValid=window.ModelEngine.run(state.project).valid;}catch(_){}modal('Export your work','<p class="muted">Files are created in your browser and work offline. Excel inputs can be opened again with <strong>Open model</strong>.</p>'+(state.branchContext?'<div class="notice">This exports the current branch draft. Apply and return to export the full decision tree.</div>':'')+'<div class="export-options">'+[
      ['inputs','Editable inputs · Excel','Settings, shared parameters, states, transitions and tree payoffs, plus the complete model for reimport.',available&&inputsValid],
      ['results','Results & cycle tables · Excel','CEA summary, individual pathways, cohort traces, outcomes for every cycle and any completed sensitivity analyses.',available&&ready],
      ['slides','Teaching slides · PowerPoint','Model structure, inputs, expected outcomes, cohort charts and completed sensitivity analyses.',available&&ready]
    ].map(([key,title,description,enabled])=>'<button class="template-card" data-action="export-file-'+key+'" '+(enabled?'':'disabled')+'><strong>'+title+'</strong><p>'+description+'</p></button>').join('')+'</div>'+(!ready?'<p class="help">Run the current model successfully to enable result and slide exports. Excel inputs require a valid model; save unfinished drafts as JSON.</p>':'')+(!available?'<div class="notice error">Excel and PowerPoint tools are unavailable in this build. JSON and CSV exports remain available.</div>':'')+'<div class="modal-footer content-tools"><button class="btn" data-action="save">Model JSON</button><button class="btn" data-action="export" '+(ready?'':'disabled')+'>Individual CSV table</button><button class="btn" data-close-modal>Close</button></div>');}
  async function exportFile(kind){
    if(state.busy||state.ioBusy||!window.ModelExports)return false;
    if(kind!=='inputs'&&(!state.result?.valid||state.stale)){notify('Run the current model before exporting outputs.');return false;}
    captureAnalysis();const project=copy(state.project),result=state.result?copy(state.result):null,analysis={owsa:state.owsa?copy(state.owsa):null,psa:state.psa?copy(state.psa):null};
    const currentView=$('.result-view-tabs [aria-selected="true"]')?.textContent;
    state.ioBusy=true;state.ioMessage=kind==='slides'?'Preparing PowerPoint slides…':'Preparing Excel workbook…';closeModal();render();
    try{await new Promise(resolve=>setTimeout(resolve,0));const bytes=kind==='inputs'?await window.ModelExports.parametersWorkbook(project):kind==='results'?await window.ModelExports.resultsWorkbook(project,result,analysis):await window.ModelExports.presentation(project,result,analysis);const ext=kind==='slides'?'pptx':'xlsx';download(safeName(project.name)+'_'+kind+'.'+ext,bytes,kind==='slides'?'application/vnd.openxmlformats-officedocument.presentationml.presentation':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');notify('Your '+(kind==='slides'?'PowerPoint':'Excel')+' file is ready.');return true;}catch(e){notify('Export could not be completed: '+e.message);return false;}finally{
      state.ioBusy=false;state.ioMessage='';render();
      if(currentView)Array.from(document.querySelectorAll('.result-view-tabs [role="tab"]'))
        .find(tab=>tab.textContent===currentView)?.click();
    }
  }
  function readFile(file,asBuffer){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('The selected file could not be read.'));asBuffer?reader.readAsArrayBuffer(file):reader.readAsText(file);});}
  async function importFile(file){
    if(state.busy||state.ioBusy||state.branchContext)return;
    const xlsx=/\.xlsx$/i.test(file.name);if(file.size>30*1024*1024){notify('Choose a model file of 30 MB or less.');return;}
    state.ioBusy=true;state.ioMessage='Reading model file…';render();
    try{const contents=await readFile(file,xlsx);if(xlsx){if(!window.ModelExports)throw new Error('Excel import is unavailable in this build.');const imported=await window.ModelExports.importParametersWorkbook(contents);state.ioBusy=false;state.ioMessage='';render();return reviewWorkbook(imported);}const raw=JSON.parse(String(contents));
      if (raw?.type==='tree' && Array.isArray(raw.strategies) && raw.strategies.some(s=>!s?.tree))
        throw new Error('A tree strategy is missing its root node.');
      if (raw?.type==='markov' && (!Array.isArray(raw.states) || !raw.states.length))
        throw new Error('The cohort file contains no health states.');
      const candidate=normalize(raw);
      const checked=window.ModelEngine.run(candidate,{comparatorId:candidate.analysis.comparatorId});
      state.ioBusy=false;state.ioMessage='';
      if (!checked.valid) {
        modal('Open an unfinished model?', '<p><strong>'+esc(candidate.name)+'</strong> contains inputs that need correction.</p>' +
          '<ul class="notice">'+checked.errors.map(error=>'<li>'+esc(error)+'</li>').join('')+'</ul>' +
          '<p>Open the draft to repair it, or keep the current workspace.</p><div class="modal-footer content-tools">'+
          '<button class="btn" data-close-modal>Keep current model</button><button class="btn primary" id="open-json-draft">Open draft</button></div>');
        $('#open-json-draft').onclick=()=>{installReplacement(candidate);state.buildTab='inputs';render();notify('Draft opened for correction.');};
      } else if(replaceConfirm()){installReplacement(candidate);notify('Model opened and evaluated.');}}
    catch(e){modal('Could not open model','<div class="notice error">'+esc(e.message)+'</div><p>The current model has been kept. Correct the file and try opening it again.</p><div class="modal-footer"><button class="btn primary" data-close-modal>Close</button></div>');}finally{state.ioBusy=false;state.ioMessage='';render();}
  }
  function reviewWorkbook(imported){
    if(state.busy||state.ioBusy||state.branchContext)return false;let candidate,checked;
    try{candidate=normalize(imported.project);checked=window.ModelEngine.run(candidate,{comparatorId:candidate.analysis?.comparatorId});}catch(e){notify('Could not open workbook: '+e.message);return false;}
    if(!checked.valid){modal('Excel model needs correction','<div class="notice error"><p>Correct these inputs in the workbook before importing:</p><ul>'+checked.errors.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div><p>The current model has been kept.</p><button class="btn primary" data-close-modal>Close</button>');return false;}
    const changes=imported.changes||[],warnings=imported.warnings||[];
    modal('Review Excel model import','<p><strong>'+esc(candidate.name)+'</strong> · '+esc(candidate.type==='tree'?(isHybrid(candidate)?'Combined decision tree and Markov':'Decision tree'):'Markov cohort')+' · '+candidate.strategies.length+' '+(candidate.strategies.length===1?'strategy':'strategies')+'</p><p>'+changes.length+' editable input'+(changes.length===1?'':'s')+' changed compared with the model saved in this workbook.</p>'+(changes.length?'<div class="table-scroll import-changes"><table class="data-table"><thead><tr><th>Sheet / input</th><th>Saved value</th><th>Excel value</th></tr></thead><tbody>'+changes.slice(0,150).map(c=>'<tr><th scope="row">'+esc(c.sheet)+' · '+esc(c.label)+'</th><td>'+esc(c.oldValue)+'</td><td>'+esc(c.newValue)+'</td></tr>').join('')+'</tbody></table></div>'+(changes.length>150?'<p class="help">Showing the first 150 changes; all '+changes.length+' are included.</p>':''):'')+(warnings.length?'<div class="notice"><ul>'+warnings.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>':'')+(checked.valid?'<div class="notice success">The imported model passes validation.</div>':'<div class="notice error"><strong>Inputs require correction before analysis.</strong><ul>'+checked.errors.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul><p>You can open the draft to correct these inputs.</p></div>')+'<p class="help">Opening replaces the current workspace. Save the current model first if you need to retain it.</p><div class="modal-footer content-tools"><button class="btn" data-action="save">Save current model JSON</button><button class="btn" data-close-modal>Cancel</button><button class="btn primary" id="confirm-workbook-import">Open imported '+(checked.valid?'model':'draft')+'</button></div>');
    $('#confirm-workbook-import').onclick=()=>{if(state.busy||state.ioBusy)return;installReplacement(candidate);notify(checked.valid?'Excel model opened and evaluated.':'Excel draft opened. Correct the highlighted inputs before analysis.');};return true;
  }

  document.addEventListener('change',event=>{const el=event.target;if(wizardOpen()||el.closest?.('#wizard-root')||el.closest?.('#model-input-tables'))return;if(!state.project)return;if(state.busy||state.ioBusy){if(el.id==='import-file')el.value='';render();return;}if(el.id==='import-file'){const file=el.files?.[0];el.value='';if(file)importFile(file);return;}
    if(el.id==='simple-strategy'){
      state.strategyId=el.value;state.nodeId=strategy().tree?.id || null;state.inputStrategyId=null;
      render();$('#simple-strategy')?.focus({preventScroll:true});return;
    }
    if(el.id==='simple-arm-name'||el.id==='simple-arm-cost'){
      const arm=strategy(), name=el.id==='simple-arm-name';
      if(!name && el.value===el.dataset.originalDisplay)return;
      const value=name?el.value.trim():window.SimpleFields.read(el);
      if(value===null || value===''){el.value=name?arm.name:el.dataset.originalDisplay;window.SimpleFields.rejected(el,(name?'Strategy name':'Initial cost')+' edit rejected. Retained '+(el.value||'a blank value')+'.');return;}
      const key=name?'name':'initialCost';
      if(String(arm[key])!==value){
        commit(()=>{arm[key]=value;},{render:false});
        if(name)$('#simple-strategy').selectedOptions[0].textContent=value;
        else el.dataset.originalDisplay=el.value;
        queueEditorRender();
      }
      return;
    }
    if(el.id==='node-picker'){state.nodeId=el.value;render();return;}
    if(el.id==='tree-diagram-view'){state.treeDiagramMode=el.value==='all'?'all':'selected';render();return;}
    if(el.id==='comparator-select'||el.id==='sensitivity-comparator'){const returnToComparison=!!el.closest('[data-economic-panel]');state.comparatorId=el.value;if(state.targetId===state.comparatorId||!state.project.strategies.some(s=>s.id===state.targetId))state.targetId=(state.project.strategies.find(s=>s.id!==state.comparatorId)||state.project.strategies[0]).id;state.owsa=null;state.psa=null;autosave();run(false);
      if(returnToComparison){
        const label=$('[data-economic-panel]')?.getAttribute('aria-labelledby');
        if(label)document.getElementById(label)?.click();
        $('#comparator-select')?.focus({preventScroll:true});
      }
      return;}
    if(el.id==='sensitivity-target'){state.targetId=el.value;state.owsa=null;state.psa=null;autosave();render();return;}
    const psaFields={'psa-iterations':'iterations','psa-seed':'seed','psa-wtp-max':'wtpMax'};
    if(psaFields[el.id]) {
      const value=Number(el.value);
      el.setCustomValidity(el.id==='psa-wtp-max' && value<=0?'Enter a positive maximum WTP.':'');
      if(el.checkValidity()) state[psaFields[el.id]]=value;
      else el.reportValidity();
      clearSensitivityOutput('psa');
      return;
    }
    if(el.id==='psa-policy') {state.policyMode=el.value;clearSensitivityOutput('psa');return;}
    if(el.dataset.sensitiveParam){
      state.sensitivityParams=[...document.querySelectorAll('[data-sensitive-param]:checked')].map(x=>x.dataset.sensitiveParam);
      clearSensitivityOutput('owsa');
      const button=$('[data-action="owsa"]');
      if(button)button.disabled=!state.sensitivityParams.length||state.project.parameters.some(q=>rangeStatus(q)==='incomplete');
      return;
    }
    const scope=el.dataset.scope,key=el.dataset.field;if(!scope||state.busy||state.ioBusy)return;if(state.branchContext&&scope==='settings'&&inheritedSettings.includes(key)){render();return;}let value=el.type==='checkbox'?el.checked:el.type==='number'?(el.value===''?null:Number(el.value)):el.value;if(el.dataset.percent && value!==null && value!=='')value=Number(value)/100;
    if(scope==='node'&&key==='type'){if(value==='markov'&&!isHybrid()){notify('Markov branches are available in the Decision tree + Markov model type.');render();return;}const n=selectedNode().node;if(n.type!==value&&((['terminal','markov'].includes(value)&&n.children?.length)||n.type==='markov')&&!confirm('Changing this node type replaces its later branches or Markov cohort. You can undo this change.')){render();return;}}
    const deferred=event.isTrusted && el.matches('textarea,input:not([type=checkbox])');
    commit(()=>{const p=state.project,s=strategy();if(scope==='project')p[key]=value;else if(scope==='settings'){p.settings[key]=value;if(key==='outcome'&&value==='custom'){p.settings.outcomeLabel=p.settings.outcomeLabel||'Expected utility';p.settings.outcomeUnit=p.settings.outcomeUnit||'utility unit';}if(key==='wtp')state.wtpMax=Math.max(state.wtpMax,Number(value)||0);}else if(scope==='strategy')s[key]=value;else if(scope==='parameter')p.parameters[Number(el.dataset.i)][key]=value;else if(scope==='state'){const x=p.states[Number(el.dataset.i)];x[key]=value;if(key==='death'&&value){x.cost='0';x.utility='0';for(const st of p.strategies){for(const dest of p.states)st.transitions[x.id][dest.id]=dest.id===x.id?'1':'0';delete st.stateCosts[x.id];delete st.stateUtilities[x.id];}}}else if(scope==='transition'||scope==='transitionCost'){const target=scope==='transition'?s.transitions:s.transitionCosts;target[el.dataset.from]=target[el.dataset.from]||{};target[el.dataset.from][el.dataset.to]=value;}else if(scope==='stateOverrideCost'||scope==='stateOverrideUtility'){const target=scope==='stateOverrideCost'?s.stateCosts:s.stateUtilities;if(String(value).trim()==='')delete target[el.dataset.state];else target[el.dataset.state]=value;}else if(scope==='node'){const n=selectedNode().node;n[key]=value;if(key==='type'){if(['terminal','markov'].includes(value))n.children=[];if(value==='markov'){n.markovModel=n.markovModel||blankBranch();n.payoffMode='direct';}else delete n.markovModel;}}},{render:!deferred});
    if(deferred)queueEditorRender();
    if(scope==='settings'&&key==='cycleLength')notify('Cycle length changed. Review transition probabilities and any formulas using cycle number.');
    if(scope==='settings'&&key==='currency')notify('Currency label changed. Cost inputs and willingness to pay retain their numerical values.');
    if(scope==='settings'&&key==='outcome'&&state.project.type==='tree')notify('Outcome units changed. Review direct payoffs; values are not automatically converted. Custom outcomes require direct entries.');
  });
  document.addEventListener('click',async event=>{if(wizardOpen()||event.target.closest?.('#wizard-root')||event.target.closest?.('#model-input-tables'))return;const button=event.target.closest('button,[data-close-modal]');if(!button)return;if(button.hasAttribute('data-close-modal')){closeModal();return;}if(!state.project)return;
    if(button.dataset.tab){if(button.dataset.tab==='results' && simpleView() && (state.stale || !state.result?.valid)){run(true);return;}state.tab=button.dataset.tab;render();focusPage();return;}if(button.dataset.buildTab){if(button.dataset.buildTab==='parameters')fullEditor=true;settingsOpen=false;state.tab='build';state.buildTab=button.dataset.buildTab;render();focusPage();return;}if(button.dataset.strategy){state.strategyId=button.dataset.strategy;state.inputStrategyId=null;state.nodeId=strategy().tree?.id||null;render();return;}
    if(state.ioBusy||(state.busy&&!['save','export','print','cancel-psa','toggle-transition-costs'].includes(button.dataset.action))){notify('Wait for the PSA run to finish or cancel it before editing inputs.');return;}
    if(button.dataset.guidedType){const type=button.dataset.guidedType;const p=startingProject(type);launchWizard(p,true);return;}
    if(button.dataset.guidedTemplate){const p=templates().find(x=>x.id===button.dataset.guidedTemplate);if(p)launchWizard(p,true);else notify('This example is unavailable in this build.');return;}
    if(button.dataset.newType){if(!replaceConfirm())return;const type=button.dataset.newType;const p=startingProject(type);installReplacement(p,{analyze:false});notify('New '+(type==='tree'?'decision tree':type==='hybrid'?'combined decision tree and Markov model':'Markov model')+' created.');return;}
    if(button.dataset.template){if(!replaceConfirm())return;const list=templates().filter(t=>!String(t.id||'').startsWith('blank'));const p=list.find(x=>String(x.id)===button.dataset.template)||list[Number(button.dataset.template)];if(p){installReplacement(p);notify('Example loaded. Edit it to make your own model.');}return;}
    const action=button.dataset.action;if(!action)return;if(state.branchContext&&['new','examples','import','add-strategy','clone-strategy','delete-strategy'].includes(action))return;
    if(action==='new-comparison') {
      if(!replaceConfirm())return;
      fullEditor=false;
      installReplacement(startingProject('comparison'),{analyze:false});focusPage();return;
    }
    if(action==='switch-editor') {
      fullEditor=!fullEditor;settingsOpen=false;state.tab='build';
      state.buildTab=state.project.type==='markov'?'diagram':'tree';
      render();focusPage();return;
    }
    if(action==='copy-tree') {
      const source=strategy(), targets=state.project.strategies.filter(s=>s.id!==source.id);
      if(state.project.type!=='tree'||!targets.length)return;
      modal('Copy this tree to another strategy','<p>Use the pathways from <strong>'+esc(source.name)+
        '</strong> as the starting point for another arm. The copy includes its probabilities, payoffs and any embedded cohorts. Named parameters stay shared.</p>'+
        select('Replace the tree in',targets[0].id,targets.map(s=>[s.id,s.name]),'id="copy-tree-target"')+
        '<p class="help">The destination keeps its strategy name and initial cost. Its existing tree will be replaced. This change can be undone.</p>'+
        '<div class="modal-footer content-tools"><button class="btn" data-close-modal>Cancel</button><button class="btn primary" id="apply-tree-copy">Replace destination tree</button></div>');
      $('#apply-tree-copy').onclick=()=>{
        const target=state.project.strategies.find(s=>s.id===$('#copy-tree-target').value);
        if(!target||target.id===source.id)return;
        closeModal();
        commit(()=>{
          target.tree=duplicateTree(source.tree);
          state.strategyId=target.id;state.inputStrategyId=null;state.nodeId=target.tree.id;state.buildTab='inputs';
        });
        focusPage();notify('Tree copied to '+target.name+'. Review the inputs for this strategy.');
      };
      return;
    }
    if(action==='edit-markov'||action==='wizard-markov')return openMarkovBranch(state.nodeId,action==='wizard-markov');
    if(action==='dismiss-edit'){rejectedEdit='';displayRejectedEdit();return;}
    if(action==='restore-workspace' && previousWorkspace && !state.branchContext){
      if(!replaceConfirm())return;
      installReplacement(previousWorkspace.project);
      notify('Previous workspace restored.');
      return;
    }
    if(action==='apply-branch')return applyBranch();if(action==='cancel-branch')return cancelBranch();
    if(action==='convert-hybrid'){if(state.project.type!=='markov'||state.branchContext)return;const converted=window.ModelTemplates.asDecisionMarkov(state.project);const before=JSON.stringify(state.project);installProject(converted);state.history=[before];notify('The cohort now follows an explicit initial decision. Add chance events or other options in the tree builder.');return;}
    if(action==='export-menu')return chooseExport();if(action?.startsWith('export-file-'))return exportFile(action.slice(12));
    if(action==='copy-acknowledgement')return copyAcknowledgement(button.dataset.copyTarget);
    if(action==='new')return chooseNew();if(action==='wizard')return launchWizard(state.project,false);if(action==='examples')return chooseExamples();if(action==='save')return downloadModel();if(action==='import')return $('#import-file').click();if(action==='run')return run(true);if(action==='export')return exportTables();if(action==='print'){if(state.stale){notify('Run the current model before printing.');return;}if(!['results','sensitivity'].includes(state.tab)){state.tab='results';render();}setTimeout(()=>window.print(),100);return;}
    if(action==='undo'||action==='redo') {
      const from=action==='undo'?state.history:state.future;
      const to=action==='undo'?state.future:state.history;
      if(!from.length)return;
      to.push(JSON.stringify(state.project));
      state.project=JSON.parse(from.pop());
      studentSensitivitySession={};
      Object.assign(state,analysisSettings(state.project,state.project.analysis));
      state.strategyId=strategy().id;
      state.nodeId=state.project.type==='tree'?selectedNode().node.id:null;
      state.stale=true;state.owsa=null;state.psa=null;state.errors=[];state.warnings=[];
      autosave();render();return;
    }
    if(action==='toggle-transition-costs'){state.showTransitionCosts=!state.showTransitionCosts;render();return;}
    if(action==='add-strategy'||action==='clone-strategy'){
      if(state.project.type==='markov')return;
      const original=strategy();
      commit(()=>{
        const arm=copy(original);arm.id=uid('strategy');
        if(action==='add-strategy'){
          const names=new Set(state.project.strategies.map(s=>s.name));
          let number=state.project.strategies.length+1;
          while(names.has('Strategy '+number))number++;
          arm.name='Strategy '+number;
        } else arm.name=original.name+' copy';
        if(arm.tree)arm.tree=duplicateTree(arm.tree);
        state.project.strategies.push(arm);state.strategyId=arm.id;state.nodeId=arm.tree?.id || null;
      });
      notify('Strategy added using a copy of '+original.name+'.');return;
    }
    if(action==='delete-strategy'&&state.project.strategies.length>1){if(!confirm('Remove '+strategy().name+'? You can undo this change.'))return;commit(()=>{state.project.strategies=state.project.strategies.filter(s=>s.id!==state.strategyId);state.strategyId=state.project.strategies[0].id;state.nodeId=strategy().tree?.id || null;state.comparatorId=state.project.strategies.some(s=>s.id===state.comparatorId)?state.comparatorId:state.strategyId;state.targetId=(state.project.strategies[1]||state.project.strategies[0]).id;});return;}
    if(action==='add-state'){commit(()=>{const p=state.project,id=uid('S');p.states.push({id,name:'New state',initial:'0',cost:'0',utility:'1',death:false});for(const s of p.strategies){s.transitions[id]={};for(const st of p.states){if(!s.transitions[st.id])s.transitions[st.id]={};s.transitions[st.id][id]=st.id===id?'auto':'0';if(st.id!==id)s.transitions[id][st.id]='0';}}});return;}
    if(action==='delete-state'&&state.project.states.length>1){const index=Number(button.dataset.i),removed=state.project.states[index];if(!confirm('Remove state '+removed.name+' and its transition entries? Check the remaining initial proportions and transition rows afterward.'))return;commit(()=>{state.project.states.splice(index,1);for(const s of state.project.strategies){for(const key of ['transitions','transitionCosts']){delete s[key][removed.id];Object.values(s[key]).forEach(row=>delete row[removed.id]);}delete s.stateCosts[removed.id];delete s.stateUtilities[removed.id];}});return;}
    if(action==='add-parameter'){commit(()=>{let name='new_parameter',n=2;while(state.project.parameters.some(q=>q.name===name))name='new_parameter_'+n++;state.project.parameters.push({name,value:0,low:0,high:1,distribution:'fixed',sd:0,notes:''});});return;}
    if(action==='delete-parameter'){const i=Number(button.dataset.i);commit(()=>state.project.parameters.splice(i,1));return;}
    if(action==='split-terminal') {
      const leaf=selectedNode().node;
      if(leaf.type!=='terminal')return;
      commit(()=>{
        const children=['0.5','auto'].map((prob,index)=>{
          const child=newNode('terminal',prob);
          child.name='Outcome '+(index+1);
          for(const key of ['cost','effect','utility','years','time','payoffMode'])child[key]=leaf[key];
          if(!index&&leaf.pathway)child.pathway=leaf.pathway;
          return child;
        });
        Object.assign(leaf,{type:'chance',cost:'0',effect:'0',time:'0',payoffMode:'direct',children});
        delete leaf.pathway;
      });
      notify('Two outcomes added. Each starts with the former terminal payoff. Edit their names and inputs.');
      return;
    }
    if(action==='add-node'){
      const n=selectedNode().node;
      if((button.dataset.type==='markov'&&!isHybrid()) || n.type==='markov')return;
      if(n.type==='terminal' && n.payoffMode==='utility'){
        notify('Use Split into two outcomes to carry the utility and duration into the next branches.');return;
      }
      const promoted=n.type==='terminal';
      commit(()=>{
        if(promoted)n.type='chance';
        const child=newNode(button.dataset.type,n.children.length?'0':'1');
        if(!['terminal','markov'].includes(child.type)){
          child.children=[newNode('terminal','0.5'),newNode('terminal','auto')];
          child.children.forEach((item,i)=>item.name='Outcome '+(i+1));
        }
        n.children.push(child);state.nodeId=child.id;
      });
      if(promoted && (String(n.cost)!=='0'||String(n.effect)!=='0'))
        notify(n.name+' now has an intermediate payoff. Set it to zero when entering full pathway totals.');
      return;
    }
    if(action==='clone-node'){const entry=selectedNode();if(!entry.parent)return;commit(()=>{const n=duplicateTree(entry.node);n.name+=' copy';n.prob='0';entry.parent.children.push(n);state.nodeId=n.id;});return;}
    if (action==='delete-node' || action==='merge-outcome') {
      const {parent,node}=selectedNode();
      const keepPayoff=action==='merge-outcome';
      if (!parent || (keepPayoff && !window.Pathways.canMergeOutcome(parent,node))) return;
      if (!confirm(window.Pathways.deleteBranchPrompt(parent,node,keepPayoff))) return;
      commit(()=>{
        window.Pathways.deleteBranch(parent,node,keepPayoff);
        state.nodeId=parent.id;
      });
      return;
    }
    if(action==='cancel-psa'){state.cancelPSA=true;notify('Stopping the PSA run…');return;}
    if(action==='owsa'){const result=run(false);if(!result?.valid)return;if(state.comparatorId===state.targetId){state.errors=['Select two different strategies for incremental sensitivity analysis.'];render();return;}try{const parameterNames=state.sensitivityParams===null?state.project.parameters.filter(q=>rangeStatus(q)!=='missing').map(q=>q.name):state.sensitivityParams;state.owsa=window.ModelEngine.oneway(state.project,{comparatorId:state.comparatorId,targetId:state.targetId,parameterNames,points:21,wtp:Number(state.project.settings.wtp)});state.errors=state.owsa.errors||[];state.warnings=state.owsa.warnings||[];render();if(state.owsa.valid)notify('One-way sensitivity analysis completed.');}catch(e){state.errors=[e.message];render();}return;}
    if(action==='psa'){
      const invalidControl=['psa-iterations','psa-seed','psa-wtp-max'].map(id=>document.getElementById(id)).find(el=>el&&!el.checkValidity());
      if(invalidControl){invalidControl.reportValidity();return;}
      const result=run(false);if(!result?.valid)return;if(state.comparatorId===state.targetId){state.errors=['Select two different strategies for incremental sensitivity analysis.'];render();return;}if(!state.project.parameters.some(q=>q.distribution&&q.distribution!=='fixed')){state.errors=['No uncertain parameters are specified. Choose distributions and justified uncertainty inputs in Parameters before running PSA.'];render();return;}const psaProject=copy(state.project);state.busy=true;state.cancelPSA=false;state.progress=0;state.errors=[];state.psa=null;render();try{state.psa=await window.ModelEngine.psa(psaProject,{iterations:state.iterations,seed:state.seed,comparatorId:state.comparatorId,targetId:state.targetId,wtpMax:state.wtpMax,policyMode:state.policyMode,onProgress:(a,completed,total)=>{let v=typeof a==='object'?(a.percent??(a.completed/a.total*100)):Number(a)*100;state.progress=Math.max(0,Math.min(100,Math.round(v||0)));const progress=$('#psa-progress');if(progress){progress.hidden=false;progress.innerHTML='<div class="progress"><div style="width:'+state.progress+'%"></div></div><p class="help" role="status">'+state.progress+'% complete</p>';}},shouldCancel:()=>state.cancelPSA});state.errors=state.psa.cancelled?[]:state.psa.errors||[];state.warnings=state.psa.warnings||[];
      if(state.psa.cancelled)notify('Simulation cancelled. No partial estimates were kept.');
      else if(state.psa.invalidDraw) {
        const values=Object.entries(state.psa.invalidDraw.parameters||{}).map(([k,v])=>k+' = '+fmt(v,7)).join(', ');
        state.errors.push('Draw '+state.psa.invalidDraw.number+' · seed '+state.psa.seed+'. Sampled inputs: '+values);
      }}catch(e){state.errors=[e.message||String(e)];}finally{state.busy=false;render();if(state.psa?.valid)notify('PSA completed with '+state.psa.iterations+' paired parameter draws.');}return;}
  });
  document.addEventListener('keydown',e=>{if(document.querySelector('.schedule-dialog[open]')){if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s')e.preventDefault();return;}if(wizardOpen()){if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();notify('Apply the guided draft before saving its model file.');}return;}if(e.key==='Tab'&&$('#modal-root').firstElementChild){const controls=[...$('#modal-root').querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary,[tabindex="0"]')]
      .filter(el=>!el.hidden && !el.closest('[hidden]') && (!el.closest('details:not([open])') || el.matches('details:not([open]) > summary')));const first=controls[0],last=controls[controls.length-1];if(e.shiftKey&&(document.activeElement===first||!$('#modal-root').contains(document.activeElement))){e.preventDefault();last?.focus();}else if(!e.shiftKey&&(document.activeElement===last||!$('#modal-root').contains(document.activeElement))){e.preventDefault();first?.focus();}}if(e.key==='Escape')closeModal();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();if(state.project)downloadModel();}});
  let collapsedPrintSettings=[];
  window.addEventListener('beforeprint',()=>{
    collapsedPrintSettings=[...document.querySelectorAll('details.run-settings:not([open])')];
    collapsedPrintSettings.forEach(item=>item.open=true);
  });
  window.addEventListener('afterprint',()=>{
    collapsedPrintSettings.forEach(item=>item.open=false);
    collapsedPrintSettings=[];
  });
  window.ModelLab={getProject:()=>copy(state.project),setProject:p=>installProject(p),run:()=>run(true),showTab:tab=>{if(['build','results','sensitivity','guide','about'].includes(tab)){if(tab==='sensitivity')fullEditor=true;state.tab=tab;render();}},render,downloadModel,getResult:()=>state.result,getState:()=>state,
    showInputTables:()=>{fullEditor=true;state.tab='build';state.buildTab='inputs';render();},openMarkovBranch,applyBranch,cancelBranch,importWorkbook:reviewWorkbook,exportFile,evaluate:()=>window.ModelEngine.run(state.project,{comparatorId:state.comparatorId}),openWizard:(project=state.project,options={})=>launchWizard(project,!!options.isNew)};
  function start(){if(!$('#app')){document.body.innerHTML='<div id="app"></div><div id="modal-root"></div><div id="toast-root" role="status" aria-live="polite"></div><input id="import-file" type="file" accept="application/json,.json" hidden>';}$('#import-file').accept='.json,application/json,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';let p;
    try {
      const backup=JSON.parse(localStorage.getItem(recoveryKey));
      if(backup?.project)previousWorkspace={project:normalize(backup.project),time:backup.time};
    } catch(_) {}
    try{const saved=localStorage.getItem(STORE);if(saved){p=normalize(JSON.parse(saved));state.autosave='Restored from this browser';}}catch(_){}const restored=!!p;if(!p)p=startingProject('tree');installProject(p,{save:false,analyze:restored});if(!state.autosave)autosave();render();}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
