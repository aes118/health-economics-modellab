/* Inline state rewards and transition probabilities for the selected Markov cohort. */
(function (global) {
  'use strict';

  const own = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);
  const clone = value => JSON.parse(JSON.stringify(value));
  const decimal = value => Number(value.toPrecision(12)).toString();
  const isAuto = value => String(value).trim().toLowerCase() === 'auto';

  function resolve(project, strategyId, nodeId) {
    const outer = project.strategies.find(strategy => strategy.id === strategyId) || project.strategies[0];
    if (project.type === 'markov') return {model:project, arm:outer};
    const nodes = [outer?.tree];
    while (nodes.length) {
      const node = nodes.pop();
      if (node?.id === nodeId && node.type === 'markov') {
        return {model:node.markovModel, arm:node.markovModel?.strategies?.[0], node};
      }
      if (node?.children) nodes.push(...node.children);
    }
    return {};
  }

  function rowInfo(states, arm, from, env) {
    const row = arm.transitions?.[from.id] || {};
    const raw = states.map(to => own(row,to.id) ? row[to.id] : from.id === to.id ? 'auto' : '0');
    const remainder = raw.findIndex(isAuto);
    const explicit = states.filter(to => own(row,to.id));
    let error = !from.death && !explicit.some(to => String(row[to.id] ?? '').trim()) ? 'Enter probabilities' : '';
    let sum = 0;
    const values = raw.map((value, index) => {
      if (index === remainder) return 0;
      let amount;
      try {
        if (value == null || String(value).trim() === '') throw new Error();
        amount = global.ModelEngine.evaluateExpression(value,env);
      } catch (_) { error = 'Check inputs'; return NaN; }
      sum += amount;
      return amount;
    });
    if (remainder >= 0) values[remainder] = 1 - sum;
    if (!error && values.some(value => value < -1e-8 || value > 1+1e-8)) error = 'Outside 0–100%';
    if (!error && from.death && values.some((value,i) => Math.abs(value-(states[i].id===from.id?1:0))>1e-8)) error = 'Death must stay absorbing';
    const total = values.reduce((a,b)=>a+b,0);
    const valid = !error && Math.abs(total-1) < 1e-8;
    return {raw,values,remainder,total,valid,error};
  }

  function mount(host, options) {
    const {esc,input,env,read} = global.SimpleFields;
    let project = options.project;
    const scope = (p=project) => resolve(p,options.strategyId,options.nodeId);
    if (!scope().arm || !scope().model?.states) {
      host.textContent = 'This cohort needs health states and a strategy.';
      return;
    }
    const newField = (raw,kind,label,config={}) => {
      const {state,from,to,scale=1,percent=false,cycle=1} = config;
      const attrs = 'data-sm-field="'+kind+'"'+
        (state ? ' data-state="'+esc(state)+'"' : '')+
        (from ? ' data-from="'+esc(from)+'" data-to="'+esc(to)+'"' : '');
      const dt = Number(scope().model.settings?.cycleLength ?? 1);
      const scheduled = cycle>0 && ['cost','utility','transition','cycleCost'].includes(kind) && /\b(cycle|t)\b/.test(String(raw));
      const field=input(raw,{label,percent,env:env(project,cycle,dt),attrs:attrs+(scheduled?' readonly':''),scale});
      if (!scheduled) return field;
      return '<span class="scheduled-field">'+field+'<button class="pw-link" type="button" data-sm-schedule="'+esc(raw)+'" aria-label="'+esc('View schedule for '+label)+'">Varies by cycle</button></span>';
    };
    const countField = (name,key,raw) =>
      '<label>'+esc(name)+newField(raw,key,name)+'</label>';
    const output = (value,attrs) => '<output tabindex="-1" '+attrs+'>'+esc(value)+'</output>';
    const percentText = n => Number.isFinite(n) ? decimal(n*100)+'%' : '—';

    function stateRow(st,arm,dt,states) {
      const currency = project.settings?.currency || 'USD';
      const cost = own(arm.stateCosts,st.id) ? arm.stateCosts[st.id] : st.cost;
      const utility = own(arm.stateUtilities,st.id) ? arm.stateUtilities[st.id] : st.utility;
      const attr = 'data-state="'+esc(st.id)+'"';
      const name = '<input type="text" '+attr+' data-sm-field="name" aria-label="'+esc(st.name+' state name')+'" value="'+esc(st.name)+'">';
      const initial = newField(st.initial,'initial',st.name+' starting share (%)',{state:st.id,percent:true,cycle:0});
      const value = (raw,key,caption,scale) => st.death ?
        output('0',attr+' data-sm-locked="'+key+'" aria-label="'+esc(caption)+'"') :
        newField(raw,key,caption,{state:st.id,scale});
      const remove = states.length > 1 ? '<button type="button" class="btn small" data-sm-remove="'+esc(st.id)+'" aria-label="'+esc('Remove '+st.name)+'">Remove</button>' : '';
      return '<tr '+attr+'><th scope="row">'+name+'</th><td>'+initial+'</td><td>'+
        value(cost,'cost',st.name+' cost per cycle ('+currency+')',dt)+'</td><td>'+value(utility,'utility',st.name+' utility',1)+
        '</td><td class="simple-state-actions">'+remove+'</td></tr>';
    }

    function matrixRow(from,states,arm,environment) {
      const info = rowInfo(states,arm,from,environment);
      const cells = states.map((to,i) => {
        const label = from.name+' to '+to.name+' (%)';
        const attrs = 'data-from="'+esc(from.id)+'" data-to="'+esc(to.id)+'"';
        if (i === info.remainder || from.death) {
          const auto = i === info.remainder && !from.death;
          return '<td>'+output(percentText(info.values[i]),attrs+' data-sm-remainder class="simple-remainder" aria-label="'+
            esc(label+(auto?' calculated remainder':''))+'" title="'+(auto?'Remaining probability':'Absorbing state')+'"')+'</td>';
        }
        return '<td>'+newField(info.raw[i],'transition',label,{from:from.id,to:to.id,percent:true})+'</td>';
      });
      return '<tr><th scope="row" data-sm-caption="'+esc(from.id)+'">'+esc(from.name)+'</th>'+cells.join('')+
        '<td>'+output(info.error || percentText(info.total),'data-sm-total="'+esc(from.id)+'" class="simple-prob-total" data-valid="'+info.valid+'"')+'</td></tr>';
    }

    function draw(target=host) {
      const {model,arm} = scope();
      const states = model.states, dt = Number(model.settings?.cycleLength ?? 1);
      const currency = project.settings?.currency || 'USD';
      const environment = env(project,1,dt);
      const button = (attr,title) => '<button type="button" class="btn small" '+attr+'>'+title+'</button>';
      const startTotal = states.reduce((n,st)=>{
        try {return n+global.ModelEngine.evaluateExpression(st.initial,env(project,0,dt));}
        catch (_) {return NaN;}
      },0);
      target.innerHTML = '<section class="simple-markov" aria-label="Markov cohort inputs">'+
        '<div data-sm-diagram></div><div class="simple-section-head"><h3>Health states</h3>'+
        '<div>'+button('data-sm-add','Add state')+(!states.some(st=>st.death)?button('data-sm-add-death','Add death state'):'')+'</div></div>'+
        (model.strategies.length>1?'<p class="help">State names and starting shares apply to every strategy.</p>':'')+
        '<div class="simple-table-wrap"><table class="simple-table" data-sm-state-table aria-label="Health states"><thead><tr><th>State</th>'+
        '<th>Starting share (%)</th><th>Cost per cycle ('+esc(currency)+')</th><th>Utility</th><th><span class="mi-sr-only">Actions</span></th></tr></thead><tbody>'+
        states.map(st=>stateRow(st,arm,dt,states)).join('')+'</tbody></table></div>'+
        '<p class="help">Starting shares total '+output(percentText(startTotal),'data-sm-initial-total class="simple-prob-total" data-valid="'+(Math.abs(startTotal-1)<1e-8)+'"')+'</p>'+
        '<div class="simple-section-head"><h3>Transition probabilities per cycle (%)</h3></div>'+
        '<div class="simple-table-wrap"><table class="simple-table" data-sm-matrix aria-label="Transition probabilities per cycle"><thead><tr><th>From ↓ / To →</th>'+
        states.map(st=>'<th scope="col" data-sm-caption="'+esc(st.id)+'">'+esc(st.name)+'</th>').join('')+'<th>Total</th></tr></thead><tbody>'+
        states.map(st=>matrixRow(st,states,arm,environment)).join('')+'</tbody></table></div>'+
        '<div class="simple-section-head"><h3>Cohort settings</h3></div>'+
        (global.ModelEngine.sharedCohortClock(project) && project.strategies.length>1 ?
          '<p class="help">Changing the number or length of cycles sets the duration for every strategy.</p>' : '')+
        '<div class="simple-markov-settings">'+
        countField('Number of cycles','cycles',model.settings?.cycles ?? 20)+countField('Cycle length (years)','cycleLength',dt)+
        '<label>One-off entry cost per patient ('+esc(currency)+')'+newField(arm.initialCost ?? 0,'initialCost','One-off entry cost per patient ('+currency+')',{cycle:0})+'</label>'+
        '<label>Treatment cost per cycle while alive ('+esc(currency)+')'+newField(arm.cycleCost ?? 0,'cycleCost','Treatment cost per cycle while alive',{scale:dt})+
        '</label></div><p class="help">'+(project.type==='tree' ?
          'The entry cost is charged once to each patient who reaches this cohort on the selected branch.' :
          'The entry cost is charged once to each patient at the start of the model.')+
        '</p><p role="status" data-sm-feedback></p></section>';
      if (target === host) drawDiagram();
    }

    function drawDiagram() {
      const target = host.querySelector('[data-sm-diagram]');
      if (!target || !global.ModelCharts?.renderDiagram) return;
      const {model,arm} = scope();
      const view = {...model,parameters:project.parameters,settings:{...model.settings,currency:project.settings?.currency}};
      const focus = (selector,test) => Array.from(host.querySelectorAll(selector)).find(test)?.focus();
      global.ModelCharts.renderDiagram(view,arm,target,{
        onSelectState(id) {
          const death = model.states.find(st=>st.id===id)?.death;
          focus(death ? '[data-sm-field="name"]' : '[data-sm-field="cost"]',el=>el.dataset.state===id);
        },
        onSelectTransition(from,to) {
          focus('[data-sm-field="transition"],[data-sm-remainder]',el=>el.dataset.from===from && el.dataset.to===to);
        }
      });
    }

    function refreshRow(fromId) {
      const {model,arm} = scope();
      const info = rowInfo(model.states,arm,model.states.find(st=>st.id===fromId),env(project,1,Number(model.settings?.cycleLength ?? 1)));
      for (const el of host.querySelectorAll('[data-sm-remainder]')) {
        if (el.dataset.from === fromId) {
          const i = model.states.findIndex(st=>st.id===el.dataset.to);
          el.textContent=percentText(info.values[i]);
        }
      }
      const total = Array.from(host.querySelectorAll('[data-sm-total]')).find(el=>el.dataset.smTotal===fromId);
      total.textContent = info.error || percentText(info.total);
      total.dataset.valid = String(info.valid);
    }

    function commit(next) {
      const accepted = options.onChange?.(next);
      if (accepted === false) return false;
      project = accepted && typeof accepted === 'object' && accepted.schemaVersion ? accepted : next;
      return true;
    }
    function feedback(message) {host.querySelector('[data-sm-feedback]').textContent = message;}
    function setReward(model,arm,st,field,value) {
      const key = field==='cost'?'stateCosts':'stateUtilities';
      if (model.strategies.length>1 || own(arm[key],st.id)) {
        arm[key] ||= {};
        arm[key][st.id]=value;
      } else st[field]=value;
    }
    function editSchedule(button) {
      const control=button.previousElementSibling, raw=button.dataset.smSchedule;
      const {settings}=scope().model, factor=Number(control.dataset.scale);
      const periods=[];
      for(let cycle=1;cycle<=settings.cycles;cycle++){
        let display='';
        try {display=decimal(global.ModelEngine.evaluateExpression(raw,env(project,cycle,settings.cycleLength))*factor);}
        catch (_) { /* An invalid period remains available for repair. */ }
        const last=periods.at(-1);
        if(last && last.display===display) last.end=cycle;
        else periods.push({start:cycle,end:cycle,display});
      }
      const dialog=document.createElement('dialog');
      dialog.className='schedule-dialog';dialog.setAttribute('aria-label','Edit cycle schedule');
      dialog.innerHTML='<form method="dialog"><h2>'+esc(control.getAttribute('aria-label'))+'</h2>'+
        '<label>Period<select data-period>'+periods.map((p,i)=>'<option value="'+i+'">'+
          (p.start===p.end?'Cycle '+p.start:'Cycles '+p.start+'–'+p.end)+' · '+esc(p.display||'Incomplete')+
          '</option>').join('')+'<option value="all">All cycles (replace schedule)</option></select></label>'+
        '<label>Value<input inputmode="decimal" data-value></label><p data-status role="status"></p>'+
        '<div class="content-tools"><button type="button" class="btn" data-cancel>Cancel</button>'+
        '<button class="btn primary" type="submit">Apply value</button></div></form>';
      document.body.appendChild(dialog);
      const select=dialog.querySelector('select'), field=dialog.querySelector('input');
      const choose=()=>{field.value=periods[Number(select.value)]?.display||'';};
      choose();select.onchange=choose;
      dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
      dialog.onclose=()=>{dialog.remove();if(button.isConnected)button.focus();};
      dialog.querySelector('form').onsubmit=event=>{
        event.preventDefault();
        field.dataset.scale=String(factor);
        const value=read(field), period=periods[Number(select.value)];
        if(value===null || control.dataset.smField==='transition' && (Number(value)<0||Number(value)>1)){
          dialog.querySelector('[data-status]').textContent=control.dataset.smField==='transition'?'Enter a percentage from 0 to 100.':'Enter a numeric value.';return;
        }
        const replacement=period ? 'if((cycle >= '+period.start+') * (cycle <= '+period.end+'), '+value+', '+raw+')' : value;
        if(period && Number(field.value)===Number(period.display) && period.display!==''){dialog.close();return;}
        try {
          global.ModelEngine.evaluateExpression(replacement,env(project,period?.start||1,settings.cycleLength));
        } catch(error) {
          dialog.querySelector('[data-status]').textContent=error.message;return;
        }
        dialog.close();change({target:control},replacement);draw();
      };
      dialog.showModal();
    }
    function change(e,replacement) {
      const control = e.target.closest('[data-sm-field]');
      if (!control) return;
      const {smField:key,state,from,to} = control.dataset;
      const next = clone(project);
      const {model,arm} = scope(next);
      const st = model.states.find(item=>item.id===state);
      const scheduled=typeof replacement==='string';
      const value = scheduled ? replacement : key === 'name' ? control.value.trim() : read(control);
      const original = control.dataset.originalDisplay;
      if (!scheduled && key !== 'name' && value !== null && original !== '' && Number(original) === Number(control.value.trim())) return;
      const number = Number(value);
      if (value === null || value === '' || key==='cycles' && (!Number.isInteger(number)||number<1||number>2000) ||
          key==='cycleLength' && number<=0 || ['transition','initial'].includes(key) && (number<0||number>1)) {
        const rejected=control.value;
        control.value = key==='name' ? st.name : original ?? '';
        global.SimpleFields.rejected(control,control.getAttribute('aria-label')+': “'+rejected+'” was rejected. Retained '+(control.value||'a blank value')+'.');
        feedback(key==='name'?'Enter a state name.':key==='cycles'?'Enter a whole number of cycles from 1 to 2,000.':
          key==='cycleLength'?'Enter a positive cycle length.':['transition','initial'].includes(key)?'Enter a percentage from 0 to 100.':'Enter a number.');
        return;
      }
      control.removeAttribute('aria-invalid');
      feedback('');
      if (key==='transition') {
        arm.transitions ||= {};
        const row = arm.transitions[from] ||= {};
        row[to]=value;
        // A valid fixed numeric row can balance on the diagonal after an off-diagonal edit.
        // Preserve a user-authored diagonal expression and any explicitly chosen remainder.
        const previousRow = scope().arm.transitions?.[from] || {};
        const diagonal = previousRow[from];
        const previous = rowInfo(model.states,scope().arm,model.states.find(st=>st.id===from),env(project,1,model.settings?.cycleLength??1));
        if (from!==to && previous.valid && previous.remainder<0 && diagonal!=null && Number.isFinite(Number(diagonal))) {
          row[from]='auto';
        }
      } else if (key==='cost'||key==='utility') setReward(model,arm,st,key,value);
      else if (key==='initial'||key==='name') st[key]=value;
      else if (key==='cycles'||key==='cycleLength') {model.settings ||= {}; model.settings[key]=number;}
      else if (key==='initialCost'||key==='cycleCost') arm[key]=value;
      else return;
      if (!commit(next)) {draw();return;}
      if (key!=='name') {
        control.dataset.originalDisplay=control.value.trim();
        control.removeAttribute('title');
      }
      if (key==='transition') {
        // When the diagonal changes from a fixed value to the remainder, replace that cell alone.
        const row = arm.transitions[from];
        if (from!==to && isAuto(row[from])) {
          const diagonal = Array.from(host.querySelectorAll('[data-sm-field="transition"]')).find(el=>el.dataset.from===from&&el.dataset.to===from);
          if (diagonal) {
            const stateName = model.states.find(s=>s.id===from).name;
            diagonal.closest('td').innerHTML = output('', 'data-sm-remainder data-from="'+esc(from)+'" data-to="'+esc(from)+'" class="simple-remainder" aria-label="'+esc(stateName+' remaining (%)')+'" title="Remaining probability"');
          }
        }
        refreshRow(from);
        drawDiagram();
      } else if (key==='initial') {
        const values = model.states.map(s=>{
          try {return global.ModelEngine.evaluateExpression(s.initial,env(project,0,model.settings?.cycleLength??1));}
          catch (_) {return NaN;}
        });
        const total = values.reduce((a,b)=>a+b,0), out=host.querySelector('[data-sm-initial-total]');
        out.textContent=percentText(total);out.dataset.valid=String(Math.abs(total-1)<1e-8);
        drawDiagram();
      } else if (key==='name' || key==='cycleLength') {
        // Retain the input elements so committing with Tab or by clicking another cell keeps that destination.
        refreshControls();
      }
    }

    function refreshControls() {
      const previous = host.firstElementChild;
      // Stage the new labels and units off-screen so the editable controls keep keyboard focus.
      const buffer=document.createElement('div');
      draw(buffer);
      const current = buffer.firstElementChild;
      const oldInputs = previous.querySelectorAll('input'), newInputs=current.querySelectorAll('input');
      if (oldInputs.length !== newInputs.length) return;
      for (let i=0;i<newInputs.length;i++) {
        const field=oldInputs[i],fresh=newInputs[i];
        for (const attr of Array.from(field.attributes)) if(!fresh.hasAttribute(attr.name))field.removeAttribute(attr.name);
        for (const attr of fresh.attributes) field.setAttribute(attr.name,attr.value);
        field.value=fresh.value;
      }
      for (const selector of ['[data-sm-caption]','[data-sm-total]','[data-sm-remainder]','[data-sm-initial-total]','[data-sm-remove]']) {
        const oldNodes=previous.querySelectorAll(selector), newNodes=current.querySelectorAll(selector);
        oldNodes.forEach((item,i)=>{
          if(!newNodes[i])return;
          item.textContent=newNodes[i].textContent;
          for(const attr of newNodes[i].attributes)item.setAttribute(attr.name,attr.value);
        });
      }
      drawDiagram();
    }

    function addState(death) {
      const next=clone(project), {model}=scope(next);
      const states=model.states;
      if (states.length>=100) {feedback('A cohort can contain up to 100 health states.');return;}
      const id='state_'+(global.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2));
      let n=states.filter(st=>!st.death).length+1;
      while(states.some(st=>st.name==='State '+n))n++;
      const st={id,name:death?'Death':'State '+n,initial:'0',cost:'0',utility:death?'0':'1',death};
      const before = states.findIndex(st=>st.death);
      states.splice(before<0||death?states.length:before,0,st);
      for(const strategy of model.strategies) {
        const transitions=strategy.transitions ||= {};
        transitions[id]={};
        for(const other of states) {
          if(other.id===id) {transitions[id][id]=death?'1':'auto';continue;}
          const row=transitions[other.id] ||= {};
          row[id]='0';transitions[id][other.id]='0';
        }
      }
      if(commit(next)) {
        draw();
        Array.from(host.querySelectorAll('[data-sm-field="name"]')).find(el=>el.dataset.state===id)?.focus();
      }
    }

    function removeState(id) {
      const next=clone(project),{model}=scope(next);
      const index=model.states.findIndex(st=>st.id===id);
      if(index<0||model.states.length<=1)return;
      const count=model.strategies.length;
      if(!global.confirm('Remove '+model.states[index].name+' and its transitions'+(count>1?' from every strategy':' from this cohort')+'?'))return;
      model.states.splice(index,1);
      for(const arm of model.strategies) {
        for(const key of ['transitions','transitionCosts']) {
          const matrix=arm[key]||{};
          delete matrix[id];
          for(const row of Object.values(matrix))delete row[id];
        }
        if(arm.stateCosts)delete arm.stateCosts[id];
        if(arm.stateUtilities)delete arm.stateUtilities[id];
      }
      if(commit(next))draw();
    }
    // Replacing an editor mounted on the same host must also replace its handlers.
    host.onchange = change;
    host.onclick = event => {
      const button=event.target.closest('button');
      if(!button)return;
      if(button.hasAttribute('data-sm-schedule'))editSchedule(button);
      else if(button.hasAttribute('data-sm-add'))addState(false);
      else if(button.hasAttribute('data-sm-add-death'))addState(true);
      else if(button.hasAttribute('data-sm-remove'))removeState(button.dataset.smRemove);
    };
    draw();
    return {getProject:()=>project};
  }

  global.ModelSimpleMarkov = {mount};
})(window);
