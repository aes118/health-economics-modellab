(function (global) {
  'use strict';

  const own = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);
  const clone = value => JSON.parse(JSON.stringify(value));
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]));
  const format = value => Number.isFinite(value) ? String(Number(value.toPrecision(10))) : '';
  const scales = {years:1, months:12, weeks:52};
  const rowTolerance = 1e-10; // Match ModelEngine's probability-row checks.
  const uid = () => 'state_' + (global.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2)));
  const read = (obj, path) => path.reduce((value, key) => value?.[key], obj);
  function write(obj, path, value) {
    let parent = obj;
    for (const key of path.slice(0, -1)) {
      if (!own(parent, key) || parent[key] == null) parent[key] = {};
      parent = parent[key];
    }
    parent[path[path.length - 1]] = value;
  }
  function modelPath(project, i) {
    return project.type === 'markov' ? [] : ['strategies', i, 'tree', 'markovModel'];
  }
  function armPath(project, i) {
    return project.type === 'markov' ? ['strategies', i] : modelPath(project, i).concat('strategies', 0);
  }
  function modelPaths(project) {
    return project.type === 'markov' ? [[]] : project.strategies.map((s, i) => modelPath(project, i));
  }
  function model(project, i = 0) { return read(project, modelPath(project,i)); }
  function supports(project) {
    if (!project || !Array.isArray(project.strategies) || !project.strategies.length) return false;
    if (project.type === 'markov') return Array.isArray(project.states) && project.states.length > 0;
    if (project.type !== 'tree') return false;
    if (!project.strategies.every(s => s.tree?.type === 'markov' && !s.tree.children?.length &&
      ['cost','effect','time'].every(key => Number(s.tree[key] ?? 0) === 0) &&
      (!s.tree.payoffMode || s.tree.payoffMode === 'direct') &&
      s.tree.markovModel?.type === 'markov' && !s.tree.markovModel.parameters?.length &&
      s.tree.markovModel.strategies?.length === 1 && s.tree.markovModel.states?.length)) return false;
    const signature = m => JSON.stringify([m.settings.cycles, m.settings.cycleLength, m.settings.timing,
      m.states.map(st => [st.id, st.name, String(st.initial), !!st.death])]);
    const first = signature(model(project));
    return project.strategies.every((s,i) => signature(model(project,i)) === first);
  }
  function newStrategy(id, name, states) {
    const transitions = {};
    for (const from of states) {
      const row = {};
      for (const to of states) row[to.id] = from.death ? (from === to ? '1' : '0') : (from === to ? 'auto' : '');
      transitions[from.id] = row;
    }
    return {id, name, initialCost:'0', cycleCost:'0', transitions, transitionCosts:{}, stateCosts:{}, stateUtilities:{}};
  }
  function createProject() {
    const states = [{id:'state1', name:'State 1', initial:'1', cost:'0', utility:'1', death:false},
      {id:'state2', name:'State 2', initial:'0', cost:'0', utility:'1', death:false},
      {id:'death', name:'Death', initial:'0', cost:'0', utility:'0', death:true}];
    return {schemaVersion:1, type:'markov', name:'New comparison', description:'', parameters:[], states,
      settings:{cohort:1000, cycles:1, cycleLength:1, studentCycleUnit:'years', currency:'USD', outcome:'qalys', discountCost:0, discountEffect:0, timing:'end', wtp:20000},
      strategies:[newStrategy('comparator','Strategy 1',states),newStrategy('intervention','Strategy 2',states)], notes:'', provenance:''};
  }
  function unitFor(project) {
    const unit = model(project).settings.studentCycleUnit;
    return own(scales, unit) ? unit : 'years';
  }
  function environment(project, stage = 'cycle') {
    const values = Object.create(null);
    for (const p of project.parameters || []) values[p.name] = Number(p.value);
    return Object.assign(values,{cycle:stage === 'start' ? 0 : 1, t:0, dt:Number(model(project).settings.cycleLength)});
  }
  function evaluate(raw, env) {
    if (String(raw ?? '').trim() === '') throw Error('Enter a value.');
    return global.ModelEngine.evaluateExpression(raw, env);
  }
  function mount(host, project, options = {}) {
    if (!supports(project)) return null;
    let current = project;
    let fields = [];
    host.__studentDispose?.();
    const listeners = [];
    function listen(type, fn, capture = false) {
      host.addEventListener(type, fn, capture);
      listeners.push(() => host.removeEventListener(type, fn, capture));
    }
    host.__studentDispose = () => listeners.forEach(remove => remove());
    const paths = () => modelPaths(current);
    const states = () => model(current).states;
    const scope = () => environment(current);
    const open = new Set();
    const fromByStrategy = new Map();
    const stateLabel = i => '<span data-st-name="' + i + '">' + esc(states()[i].name) + '</span>';
    const strategyLabel = i => '<span data-st-arm="' + i + '">' + esc(current.strategies[i].name) + '</span>';
    function addField(spec) {
      const index = fields.push(spec)-1;
      const attributes = ' data-st-field="' + index + '" aria-label="' + esc(spec.label()) + '"';
      if (spec.options) return '<select' + attributes + '>' + spec.options.map(([value,label]) =>
        '<option value="' + esc(value) + '"' + (String(spec.get()) === String(value) ? ' selected' : '') + '>' + esc(label) + '</option>').join('') + '</select>';
      return '<input type="text"' + attributes + (spec.number ? ' inputmode="decimal"' : '') +
        (spec.locked ? ' readonly' : '') + (spec.placeholder ? ' placeholder="' + esc(spec.placeholder) + '"' : '') +
        ' autocomplete="off" value="' + esc(spec.get()) + '">';
    }
    function field(path, label, config = {}) {
      const spec = {...config, label:typeof label === 'function' ? label : () => label,
        get:config.get || (() => read(current,path) ?? ''),
        set:config.set || ((p,value) => write(p,path,value))};
      return addField(spec);
    }
    function sharedSetting(key, value, next) {
      for (const path of paths()) write(next,path.concat('settings',key),value);
      next.settings[key] = value;
    }
    function numberField(path,label,min,max,integer,config = {}) {
      return field(path,label,{...config,number:true, validate:raw => {
        const value = Number(raw);
        if (!raw.trim() || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
          return 'Enter ' + (integer ? 'a whole number' : 'a number') + (Number.isFinite(max) ? ' from ' + min + ' to ' + max : min === Number.MIN_VALUE ? ' greater than zero' : ' of at least ' + min) + '.';
        }
      },set:(p,value) => config.set ? config.set(p,Number(value)) : write(p,path,Number(value))});
    }
    const labelField = (caption,control) => '<label class="st-labeled"><span>' + caption + '</span>' + control + '</label>';
    function stateEdit(fieldName,index) {
      const label = () => fieldName === 'name' ? 'Health state ' + (index+1) + ' name' : 'Starting proportion: ' + states()[index].name;
      const spec = {get:() => states()[index][fieldName], set:(p,value) => {
        for (const path of paths()) write(p,path.concat('states',index,fieldName),value);
      }};
      if (fieldName === 'name') spec.validate = value => !value.trim() && 'Enter a state name.';
      else Object.assign(spec,{expression:true,stage:'start',min:0,max:1});
      return field([],label,spec);
    }
    function diagram() {
      if (options.embedded) return '';
      const single = current.strategies.length === 1;
      const header = '<section class="st-block" data-st-step="strategies"><div class="st-title"><h2>' +
        (single ? 'Strategy' : 'Strategies to compare') + '</h2><button type="button" data-st-add-arm class="btn small">Add strategy</button></div>';
      const strategyName = i => field(['strategies',i,'name'],'Strategy '+(i+1)+' name',{validate:v => !v.trim() && 'Enter a strategy name.'});
      if (single) return header + labelField('Strategy name',strategyName(0)) + '</section>';
      return header + '<div class="st-choice"><span class="st-root"><i class="st-decision-square" aria-hidden="true"></i> Treatment decision</span><div class="st-arms">' +
        current.strategies.map((s,i) => '<label class="st-branch"><span><i aria-hidden="true">M</i> Strategy ' + (i+1) + '</span>' +
          strategyName(i) + '</label>').join('') + '</div></div></section>';
    }
    function cohort() {
      const first = modelPath(current,0);
      const count = options.embedded ? '' : labelField('Starting cohort size',numberField(['settings','cohort'],'Starting cohort size',Number.MIN_VALUE,Infinity,false));
      const cycles = numberField(first.concat('settings','cycles'),'Number of cycles',1,2000,true,{set:(p,v) => sharedSetting('cycles',v,p)});
      const length = numberField([], 'Cycle length',Number.MIN_VALUE,Infinity,false,{
        get:() => format(Number(model(current).settings.cycleLength)*scales[unitFor(current)]),
        set:(p,v) => sharedSetting('cycleLength',v/scales[unitFor(current)],p)});
      const unit = field([],'Cycle unit',{get:() => unitFor(current),options:[['years','Years'],['months','Months'],['weeks','Weeks']],
        set:(p,u) => {const amount=Number(model(current).settings.cycleLength)*scales[unitFor(current)];sharedSetting('studentCycleUnit',u,p);sharedSetting('cycleLength',amount/scales[u],p);}});
      return '<section class="st-block" data-st-step="cohort"><h2>Starting cohort and time</h2><div class="st-inline">' +
        count + labelField('Number of cycles',cycles) + labelField('Cycle length',length) + labelField('Unit',unit) +
        '</div><p class="st-horizon" data-st-horizon></p><div class="st-scroll"><table class="st-states"><caption>Starting population</caption><thead><tr><th>Health state</th><th>Starting proportion (0-1)</th><th></th></tr></thead><tbody>' +
        states().map((s,j) => '<tr><td>' + stateEdit('name',j) + '</td><td>' + stateEdit('initial',j) + '</td><td>' +
          (s.death ? '<span class="st-muted">Absorbing</span>' : states().filter(x=>!x.death).length>1 ? '<button type="button" class="st-remove" data-st-remove="'+j+'" aria-label="Remove health state '+(j+1)+'">Remove</button>' : '') +
          '</td></tr>').join('') + '</tbody></table></div><div class="st-footer"><button type="button" class="btn small" data-st-add>Add state</button><output data-st-start></output></div></section>';
    }
    function transition(i,from,to,j,k) {
      const path = armPath(current,i).concat('transitions',from.id,to.id);
      return field(path,() => current.strategies[i].name+': '+states()[j].name+' to '+states()[k].name,
        {expression:true,transition:true,arm:i,row:j,col:k,locked:!!from.death,placeholder:'0–1',get:()=>rawValues(i,j)[k]});
    }
    function tableHeads(titles) { return '<thead><tr>'+titles.map(t=>'<th scope="col">'+t+'</th>').join('')+'</tr></thead>'; }
    function matrix(i) {
      return '<div class="st-scroll"><table class="st-matrix" aria-label="Transition probabilities, strategy '+(i+1)+'">' +
        tableHeads(['From ↓ / To →',...states().map((s,k)=>stateLabel(k)),'Total']) +
        '<tbody>'+states().map((from,j)=>'<tr><th scope="row">'+stateLabel(j)+'</th>'+
          states().map((to,k)=>'<td>'+transition(i,from,to,j,k)+'</td>').join('')+'<td><output data-st-total="'+i+'-'+j+'"></output></td></tr>').join('')+
        '</tbody></table></div>';
    }

    function stateFlow(i) {
      const saved = fromByStrategy.get(current.strategies[i].id);
      let from = states().find(st => st.id === saved);
      if (!from) {
        const env = environment(current, 'start');
        from = states().find(st => {
          try { return evaluate(st.initial, env) > 0; } catch { return false; }
        }) || states()[0];
      }
      const choices = states().map((st,j) => '<option data-st-name="'+j+'" value="'+esc(st.id)+'"'+
        (st.id === from.id ? ' selected' : '')+'>'+esc(st.name)+'</option>').join('');
      return '<details class="st-flow" data-st-flow="'+i+'" data-st-section="flow-'+i+'"><summary>Follow a state</summary>'+
        '<div class="st-flow-body"><label class="st-labeled">Starting state<select data-st-flow-from>'+choices+
        '</select></label><div data-st-flow-result aria-live="polite"></div></div></details>';
    }

    function updateFlow(panel, traces) {
      if (!panel.open) return;
      const i = Number(panel.dataset.stFlow);
      const fromId = panel.querySelector('[data-st-flow-from]').value;
      const j = states().findIndex(st => st.id === fromId);
      if (j === -1) return;
      const row = traces?.get(i+'-'+j) || rowInfo(i,j,scope());
      const unit = unitFor(current);
      const length = model(current,i).settings.cycleLength * scales[unit];
      let html;
      if (row.message) {
        html = '<p>'+esc(row.message)+'</p>';
      } else {
        const destinations = states().map((st,k) => {
          if (!(row.values[k] > 0)) return '';
          const stays = k === j ? (st.death ? ' (absorbing)' : ' (stay)') : '';
          return '<li><span>'+esc(st.name)+stays+'</span><strong>'+format(100*row.values[k])+'%</strong></li>';
        }).join('');
        html = '<p>End of cycle 1 ('+format(length)+' '+(length===1 ? unit.slice(0,-1) : unit)+')</p>'+
          '<ul class="st-destinations">'+destinations+'</ul>';
      }
      const result = panel.querySelector('[data-st-flow-result]');
      if (result.innerHTML !== html) result.innerHTML = html;
    }

    function rewards(i) {
      const outer = ['strategies',i], inner = armPath(current,i);
      const arm = () => read(current,inner);
      const unit = () => current.settings.currency || 'USD';
      const owner = () => current.strategies[i].name;
      const costField = (path, name, stage = 'cycle') => labelField(name,field(path,() => owner()+': '+name,{expression:true,stage}));
      const initialCost = costField(outer.concat('initialCost'),'Initial treatment cost','start');
      const annualCost = costField(inner.concat('cycleCost'),'Annual treatment cost while alive');
      const branchEntry = current.type==='tree' && Number(arm().initialCost)!==0 ?
        costField(inner.concat('initialCost'),'Additional initial cost inside this cohort','start') : '';
      function stateValue(st,j,key,from) {
        return field(inner.concat(key,st.id),() => owner()+': '+states()[j].name+' '+from,{
          expression:true,locked:!!st.death,get:() => own(arm()[key],st.id) ? arm()[key][st.id] : model(current,i).states[j][from]});
      }
      const events=[];
      for (const [j,from] of states().entries()) for (const [k,to] of states().entries()) {
        const costPath=inner.concat('transitionCosts',from.id,to.id);
        const amount=read(current,costPath);
        if (amount == null || Number(amount)===0) continue;
        const eventLabel=() => owner()+': '+states()[j].name+' to '+states()[k].name+' event cost';
        events.push('<tr><th scope="row">'+stateLabel(j)+' → '+stateLabel(k)+'</th><td>'+field(costPath,eventLabel,{expression:true})+'</td></tr>');
      }
      const eventTable=events.length ? '<div class="st-scroll"><table><caption>One-off transition costs</caption>'+
        tableHeads(['Transition','Cost'])+'<tbody>'+events.join('')+'</tbody></table></div>' : '';
      return '<details class="st-rewards" data-st-section="rewards-'+i+'"><summary>Costs and outcomes</summary><div class="st-inline">'+
        initialCost+annualCost+branchEntry+'</div><div class="st-scroll"><table>'+tableHeads(['Health state','Annual cost (<span data-st-currency>'+esc(unit())+'</span>)','Utility'])+
        '<tbody>'+states().map((s,j)=>'<tr><th scope="row">'+stateLabel(j)+'</th><td>'+stateValue(s,j,'stateCosts','cost')+'</td><td>'+stateValue(s,j,'stateUtilities','utility')+'</td></tr>').join('')+
        '</tbody></table></div>'+eventTable+'</details>';
    }
    function financialSettings() {
      const timingField = labelField('State reward timing',field([],'State reward timing',{get:()=>model(current).settings.timing,options:[['end','End of cycle'],['half','Half-cycle average'],['start','Start of cycle']],set:(p,v)=>sharedSetting('timing',v,p)}));
      if (options.embedded) return '<details class="st-block st-eval" data-st-step="evaluation" data-st-section="evaluation"><summary>Reward timing</summary>'+timingField+'</details>';
      return '<details class="st-block st-eval" data-st-step="evaluation" data-st-section="evaluation"><summary>Evaluation settings</summary><div class="st-inline">'+
        labelField('Currency',field(['settings','currency'],'Currency',{validate:value=>!value.trim() && 'Enter a currency.'}))+
        labelField('Outcome',field(['settings','outcome'],'Outcome',{options:[['qalys','QALYs'],['lifeYears','Life-years']]}))+
        labelField('Willingness to pay',numberField(['settings','wtp'],'Willingness to pay',0,Infinity,false))+
        labelField('Annual cost discount (%)',numberField([],'Annual cost discount (%)',0,Infinity,false,{get:()=>format(current.settings.discountCost*100),set:(p,v)=>p.settings.discountCost=v/100}))+
        labelField('Annual outcome discount (%)',numberField([],'Annual outcome discount (%)',0,Infinity,false,{get:()=>format(current.settings.discountEffect*100),set:(p,v)=>p.settings.discountEffect=v/100}))+
        timingField+
        '</div></details>';
    }
    function render() {
      fields = [];
      host.innerHTML = '<div class="student-editor">'+diagram()+cohort()+'<section class="st-block st-transitions" data-st-step="transitions"><h2>Transition probabilities</h2>'+
        '<p class="st-hint">Each row covers one cycle and must total 1. Use <code>auto</code> for one remainder. Click a cell to edit its number or formula.</p>'+
        current.strategies.map((s,i)=>'<section class="st-arm-table">'+(options.embedded ? '' : '<h3>'+strategyLabel(i)+'</h3>')+matrix(i)+stateFlow(i)+rewards(i)+'</section>').join('')+
        '</section>'+financialSettings()+'<p class="st-message" data-st-message role="status" aria-live="polite"></p></div>';
      host.querySelectorAll('details[data-st-section]').forEach(el=>{el.open=open.has(el.dataset.stSection);});
      refresh();
    }
    function rawValues(i,j) {
      const from = states()[j];
      const transitions = read(current,armPath(current,i)).transitions;
      const row = transitions?.[from.id] || {};
      const present=states().some(st=>own(row,st.id));
      return states().map(to=>{
        if (own(row,to.id)) return row[to.id];
        if (!present && !from.death) return '';
        if (from.id!==to.id) return '0';
        return from.death ? '1' : 'auto';
      });
    }
    function rowInfo(i,j,env) {
      const raw = rawValues(i,j), values=[], autos=[];
      let sum=0, pending=false;
      for (let k=0;k<raw.length;k++) {
        if (String(raw[k] ?? '').trim().toLowerCase()==='auto') {autos.push(k);continue;}
        if (String(raw[k] ?? '').trim()==='') {pending=true;continue;}
        try {values[k]=evaluate(raw[k],env);}
        catch (err) {return {values,message:err.message};}
        if (values[k]<-rowTolerance || values[k]>1+rowTolerance) return {values,message:'Each probability must be between 0 and 1.'};
        sum+=values[k];
      }
      if (autos.length>1) return {values,message:'Use auto in only one cell.'};
      if (sum>1+rowTolerance) return {values,message:'The entries exceed 1.'};
      if (pending) return {values,pending:true,message:'Enter each probability, including zero.'};
      if (autos.length) {
        values[autos[0]]=1-sum;
        sum=1;
      }
      if (states()[j].death && values.some((v,k)=>Math.abs(v-(k===j?1:0))>rowTolerance)) {
        return {values,sum,message:'A death state must stay in the same state with probability 1.'};
      }
      return {values:values.map(v=>Math.max(0,Math.min(1,v))),sum,message:Math.abs(sum-1)>rowTolerance ? 'This row must total 1.' : ''};
    }
    function describeRow(info) {
      if (info.pending) return 'Enter values';
      if (info.message) return Number.isFinite(info.sum) ? format(info.sum)+' – check row' : 'Check row';
      return format(info.sum);
    }
    function refresh() {
      const env = scope(), initialEnv=environment(current,'start'), traces=new Map();
      host.querySelectorAll('[data-st-name]').forEach(el=>{el.textContent=states()[Number(el.dataset.stName)].name;});
      host.querySelectorAll('[data-st-arm]').forEach(el=>{el.textContent=current.strategies[Number(el.dataset.stArm)].name;});
      host.querySelectorAll('[data-st-currency]').forEach(el=>{el.textContent=current.settings.currency;});
      host.querySelectorAll('[data-st-total]').forEach(el=>{
        const [i,j]=el.dataset.stTotal.split('-').map(Number);
        const info=rowInfo(i,j,env);
        traces.set(el.dataset.stTotal,info);
        el.textContent=describeRow(info); el.title=info.message;
        el.classList.toggle('st-invalid',!!info.message && !info.pending);
      });
      host.querySelectorAll('[data-st-flow][open]').forEach(panel=>updateFlow(panel,traces));
      for (const el of host.querySelectorAll('[data-st-field]')) {
        const spec=fields[Number(el.dataset.stField)], raw=String(spec.get() ?? '');
        let displayed=raw, error='';
        if (spec.expression && raw.trim() && raw.trim().toLowerCase()!=='auto') {
          try {
            const value=evaluate(raw,spec.stage==='start'?initialEnv:env);
            if (spec.transition && (value<0 || value>1) || spec.min!=null && value<spec.min || spec.max!=null && value>spec.max) {
              error='Value outside the permitted range.';
            }
            if (!Number.isFinite(Number(raw))) displayed=format(value);
          } catch (err) {error=err.message;}
        } else if (spec.transition && raw.trim().toLowerCase()==='auto') {
          const val=traces.get(spec.arm+'-'+spec.row)?.values[spec.col];
          if (Number.isFinite(val)) displayed='auto = '+format(val);
        }
        if (spec.expression && !spec.transition && raw.trim()==='') error='Enter a value.';
        if (el!==host.ownerDocument.activeElement) el.value=displayed;
        el.setAttribute('aria-label',spec.label());
        el.title=error || (displayed!==raw?'Expression: '+raw:'');
        el.setAttribute('aria-invalid',String(!!error));
      }
      const horizon=Number(model(current).settings.cycles)*Number(model(current).settings.cycleLength)*scales[unitFor(current)];
      const unit=unitFor(current);
      host.querySelector('[data-st-horizon]').textContent='Time horizon: '+format(horizon)+' '+(horizon===1 ? unit.slice(0,-1) : unit)+'.';
      const start=host.querySelector('[data-st-start]');
      try {
        const total=states().reduce((n,st)=>n+evaluate(st.initial,initialEnv),0);
        start.textContent='Starting proportions: '+format(total)+' / 1';
        start.classList.toggle('st-invalid',Math.abs(total-1)>1e-8);
      } catch (_) {start.textContent='Check starting proportions.';start.classList.add('st-invalid');}
    }
    function commit(next, kind, structural) {
      if (options.onChange?.(next,{kind,structural})===false) return false;
      current=next;
      if (structural) render(); else refresh();
      return true;
    }
    function message(text) {
      const target=host.querySelector('[data-st-message]');
      if (target) target.textContent=text;
    }
    function addState() {
      const next=clone(current), id=uid();
      const st={id,name:'State '+(states().filter(x=>!x.death).length+1),initial:'0',cost:'0',utility:'1',death:false};
      for (const path of paths()) {
        const m=read(next,path);
        const before=m.states.findIndex(s=>s.death);
        m.states.splice(before<0 ? m.states.length : before,0,{...st});
        for (const arm of m.strategies) {
          const mat=arm.transitions || (arm.transitions={});
          for (const from of m.states) {
            mat[from.id] ||= {};
            if (from.id===id) {
              for (const to of m.states) mat[id][to.id]=to.id===id?'auto':'';
            } else mat[from.id][id]='0';
          }
        }
      }
      commit(next,'add-state',true);
    }
    function removeState(j) {
      const st=states()[j];
      if (!st || st.death || states().filter(s=>!s.death).length<2) return;
      if (typeof global.confirm==='function' && !global.confirm('Remove '+st.name+' and its inputs from every strategy?')) return;
      const next=clone(current);
      for (const path of paths()) {
        const m=read(next,path);m.states.splice(j,1);
        for (const arm of m.strategies) {
          for (const key of ['transitions','transitionCosts']) {
            const rows=arm[key] || {}; delete rows[st.id];
            Object.values(rows).forEach(row=>{if(row)delete row[st.id];});
          }
          if(arm.stateCosts)delete arm.stateCosts[st.id];
          if(arm.stateUtilities)delete arm.stateUtilities[st.id];
        }
      }
      commit(next,'remove-state',true);
    }
    function addStrategy() {
      const next=clone(current), name='Strategy '+(current.strategies.length+1), id='strategy_'+uid().slice(6);
      if (current.type==='markov') next.strategies.push(newStrategy(id,name,states()));
      else {
        const m=clone(model(current));
        m.id='process_'+id; m.name=name; m.strategies=[newStrategy('cohort',name,m.states)];
        const outer={...newStrategy(id,name,[]), tree:{id:'node_'+id,name,type:'markov',prob:'1',cost:'0',effect:'0',time:'0',
          payoffMode:'direct',utility:'1',years:'1',children:[],markovModel:m}};
        next.strategies.push(outer);
      }
      commit(next,'add-strategy',true);
    }
    host.onchange=event=>{
      if (event.target.matches('[data-st-flow-from]')) {
        const panel = event.target.closest('[data-st-flow]');
        fromByStrategy.set(current.strategies[Number(panel.dataset.stFlow)].id, event.target.value);
        updateFlow(panel);
        return;
      }
      const input=event.target.closest('[data-st-field]');
      if (!input || !host.contains(input)) return;
      const spec=fields[Number(input.dataset.stField)];
      if (spec.locked) return;
      const raw=input.value.trim(), error=spec.validate?.(raw);
      if (error) {message(spec.label()+': '+error);input.value=String(spec.get() ?? '');return;}
      if (String(spec.get())===raw) return;
      const next=clone(current);
      spec.set(next,raw);
      commit(next,'input',false);
      message('');
    };
    listen('focusin',event=>{
      const input=event.target.closest('[data-st-field]');
      if(!input)return;
      const spec=fields[Number(input.dataset.stField)];
      if(spec?.expression && !spec.locked) {
        const raw=String(spec.get() ?? '');
        if(input.value!==raw){input.value=raw;input.select();}
      }
    });
    listen('focusout',event=>{
      if(event.target.matches('[data-st-field]')) queueMicrotask(()=>{if(host.isConnected) refresh();});
    });
    host.onclick=event=>{
      const button=event.target.closest('button');if(!button)return;
      if(button.hasAttribute('data-st-add')) addState();
      if(button.hasAttribute('data-st-remove')) removeState(Number(button.dataset.stRemove));
      if(button.hasAttribute('data-st-add-arm')) addStrategy();
    };
    host.onkeydown=event=>{
      if(event.key==='Enter' && !event.isComposing && event.target.matches('input[data-st-field]')){
        event.preventDefault();
        const field=fields[Number(event.target.dataset.stField)];
        const nextIndex=field.transition ? fields.findIndex(candidate=>candidate.transition && !candidate.locked &&
          candidate.arm===field.arm && candidate.col===field.col && candidate.row===field.row+(event.shiftKey?-1:1)) : -1;
        if(nextIndex<0)event.target.blur();
        else {const target=host.querySelector('[data-st-field="'+nextIndex+'"]');target.focus();target.select();}
      }
    };
    listen('paste',event=>{
      const input=event.target.closest('input[data-st-field]'), raw=event.clipboardData?.getData('text/plain');
      if(!input || !raw || !/[\r\n\t]/.test(raw))return;
      const start=fields[Number(input.dataset.stField)];
      if(!start.transition)return;
      event.preventDefault();
      const block=raw.replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n').map(line=>line.split('\t'));
      if(block.some(row=>row.length!==block[0].length) || start.row+block.length>states().length ||
        start.col+block[0].length>states().length){message('Paste a rectangle that fits within this strategy’s transition table.');return;}
      const next=clone(current);
      for(const [y,row] of block.entries())for(const [x,cell] of row.entries()){
        const j=start.row+y, k=start.col+x, value=cell.trim();
        if(states()[j].death) {
          if(value==='' || Number(value)!==(j===k?1:0)){message('A death state must stay in Death with probability 1.');return;}
        } else {
          const path=armPath(current,start.arm).concat('transitions',states()[j].id,states()[k].id);
          write(next,path,value);
        }
      }
      if(commit(next,'paste-transitions',false)){input.value=String(start.get());message('Transition values pasted into '+current.strategies[start.arm].name+'.');}
    });
    listen('toggle',event=>{
      const key=event.target.dataset.stSection;if(!key)return;
      if(event.target.open)open.add(key);else open.delete(key);
      if(event.target.hasAttribute('data-st-flow')) updateFlow(event.target);
    },true);
    render();
    return {getProject:()=>current};
  }
  global.StudentEditor={supports,create:createProject,createProject,mount};
})(typeof window==='undefined' ? globalThis : window);
