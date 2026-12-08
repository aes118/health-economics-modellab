/* Student sensitivity inputs use the same units as the model editor. */
(function (global) {
  'use strict';

  const own = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);
  const literal = value => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(String(value ?? '').trim()) && Number.isFinite(Number(value));
  const auto = value => String(value).trim().toLowerCase() === 'auto';
  const keyOf = parts => JSON.stringify(parts);
  const percent = {unit:'%', scale:100, min:0, max:100};
  const years = {unit:'years', min:0};
  const cycles = {unit:'cycles', min:1, max:2000, integer:true};

  function registry(project) {
    const fields = new Map();
    const rows = [];
    const locals = [];
    const params = new Map((project.parameters || []).map(p => [p.name,{p, direct:[], references:new Set()}]));
    const settings = project.settings || {};
    const currency = settings.currency || 'currency units';
    const cash = {unit:currency};
    const outcome = {unit:global.ModelEngine.outcomeUnit(project)};

    function source(parts, group, label, read, write, spec = {}) {
      return {key:keyOf(parts), group, label, read, write, unit:'', scale:1, note:'', ...spec};
    }
    function property(parts, group, label, owner, name, spec) {
      return source([...parts,name], group, label, () => owner[name], value => { owner[name]=value; }, spec);
    }
    function add(field) {
      const raw = field.read();
      if (literal(raw)) {
        field.base = Number((Number(raw)*field.scale).toPrecision(15));
        if (Number.isFinite(field.base)) fields.set(field.key,field);
      } else if (typeof raw === 'string' && !auto(raw)) {
        const direct = params.get(raw.trim());
        if (direct) direct.direct.push(field);
        for (const name of raw.match(/[a-z_][a-z_0-9]*/gi) || []) {
          params.get(name)?.references.add(field.group+' / '+field.label);
        }
      }
      return field;
    }
    function addProperty(parts, group, label, owner, name, spec) {
      return add(property(parts,group,label,owner,name,spec));
    }

    // Bind changes to the same derived remainder used by the editor. An
    // all-explicit multi-way split without a designated balance is validated,
    // never silently divided proportionally among the other destinations.
    function probabilityRow(members, label, diagonal = null, initial = false) {
      if (members.length < 2) return;
      const remainder = members.find(m => auto(m.read()));
      for (const m of members) {
        if (auto(m.read())) continue;
        const other = members.length === 2 ? members.find(f => f !== m) : null;
        const balance = remainder || (other && literal(other.read()) ? other :
          diagonal && diagonal !== m && literal(diagonal.read()) ? diagonal : null);
        m.note = balance ? balance.label+' takes the remaining share.' :
          'This row must total 100%. Preserve its linked formulas or change the other shares in the same scenario.';
        add(m);
      }
      rows.push({members, label, diagonal, initial, remainder});
    }

    for (const [name,label] of [['discountCost','Annual cost discount'],['discountEffect','Annual outcome discount']]) {
      addProperty(['settings'],'Model settings',label+' (%)',settings,name,{unit:'%',scale:100,min:0});
    }
    const sharedClock = global.ModelEngine.sharedCohortClock(project);
    if (sharedClock) {
      const first = project.strategies[0].tree.markovModel.settings;
      add(source(['settings','shared-cycles'],'Model settings','Number of cycles (all cohorts)',
        () => first.cycles, value => global.ModelEngine.setCohortClock(project,{cycles:value}),cycles));
    }

    function cohort(model, prefix, group) {
      if (!model?.states || !model?.settings || !model.strategies) return;
      if (model !== project) locals.push(...(model.parameters || []));
      const states = model.states;
      const duration = Number(model.settings.cycleLength ?? 1);
      if (!sharedClock) addProperty(prefix,group,'Number of cycles',model.settings,'cycles',cycles);
      probabilityRow(states.map(s => property([...prefix,'state',s.id],group,s.name+' starting share (%)',s,'initial',percent)),
        group+' / starting shares',null,true);
      for (const arm of model.strategies) {
        const armKey = [...prefix,'arm',arm.id];
        const armGroup = model === project ? arm.name : group;
        addProperty(armKey,armGroup,'One-off entry cost per patient',arm,'initialCost',cash);
        const cycleCost = {unit:currency+' per cycle',scale:duration};
        addProperty(armKey,armGroup,'Treatment cost per cycle while alive',arm,'cycleCost',cycleCost);
        for (const state of states) {
          if (!state.death) {
            for (const [field,overrides,spec,label] of [
              ['cost','stateCosts',cycleCost,'cost per cycle'],['utility','stateUtilities',{unit:'utility'},'utility']
            ]) {
              add(source([...armKey,'state',state.id,field],armGroup,state.name+' '+label,
                () => own(arm[overrides],state.id) ? arm[overrides][state.id] : state[field],
                value => {
                  if (model.strategies.length > 1 || own(arm[overrides],state.id)) {
                    (arm[overrides] ||= {})[state.id] = value;
                  } else state[field] = value;
                },spec));
            }
            const members = states.map(to => source([...armKey,'transition',state.id,to.id],armGroup,
              state.name+' to '+to.name+' (%)',() => {
                const row = arm.transitions?.[state.id] || {};
                return own(row,to.id) ? row[to.id] : state.id===to.id ? 'auto' : '0';
              }, value => { ((arm.transitions ||= {})[state.id] ||= {})[to.id]=value; },percent));
            probabilityRow(members,armGroup+' / transitions from '+state.name,members[states.indexOf(state)]);
          }
          for (const to of states) {
            const costs = arm.transitionCosts?.[state.id];
            if (own(costs,to.id)) addProperty([...armKey,'transitionCost',state.id],armGroup,
              state.name+' to '+to.name+' event cost',costs,to.id,cash);
          }
        }
      }
    }

    function tree(arm, n, ancestry) {
      if (!n) return;
      const parts=['tree',arm.id,n.id];
      const group=[...ancestry,n.name].join(' / ');
      const terminal=n.type==='terminal';
      // Intermediate zero payoffs are hidden in the student editor and typically
      // number in the hundreds in large trees.
      if (terminal || !literal(n.cost) || Number(n.cost)!==0)
        addProperty(parts,group,terminal?'Cost':'Cost at entry',n,'cost',cash);
      if (terminal && n.payoffMode==='utility') {
        if (settings.outcome!=='lifeYears') addProperty(parts,group,'Utility',n,'utility',{unit:'utility'});
        addProperty(parts,group,'Years of survival',n,'years',years);
      } else if (terminal || !literal(n.effect) || Number(n.effect)!==0) {
        addProperty(parts,group,terminal?global.ModelEngine.outcomeLabel(project):'Outcome at entry',n,'effect',outcome);
      }
      if (n.time && (!literal(n.time) || Number(n.time)!==0))
        addProperty(parts,group,n.type==='markov'?'Cohort entry year':'Payoff year',n,'time',years);
      const children=n.children || [];
      if (n.type==='chance') {
        probabilityRow(children.map(c => property(['tree',arm.id,c.id],group,c.name+' probability (%)',c,'prob',percent)),
          group+' / branch probabilities');
      }
      if (n.type==='markov') cohort(n.markovModel,['cohort',arm.id,n.id],group);
      for (const child of children) tree(arm,child,[...ancestry,n.name]);
    }
    if (project.type==='markov') cohort(project,['cohort'],'Cohort settings');
    else for (const arm of project.strategies || []) {
      addProperty(['strategy',arm.id],arm.name,'Initial strategy cost',arm,'initialCost',cash);
      tree(arm,arm.tree,[arm.name]);
    }

    for (const {p,direct,references} of params.values()) {
      if (!literal(p.value)) continue;
      const first=direct[0];
      // A shared parameter used in different units is edited in native units.
      const uniform=first && direct.every(d=>d.unit===first.unit && d.scale===first.scale);
      const spec=uniform ? {unit:first.unit,scale:first.scale,min:first.min,max:first.max} : {unit:'model units',scale:1};
      const where=Array.from(references);
      const note=where.length ? 'Shared parameter '+p.name+'. Used at '+where.slice(0,3).join('; ')+
        (where.length>3?' and '+(where.length-3)+' more locations.':'.') : 'Named parameter '+p.name+'.';
      const notes=[...new Set(direct.map(d=>d.note).filter(Boolean))];
      const key=['parameter',p.name,spec.unit,spec.scale];
      const field=source(key,'Named parameters',first ? first.label+' ('+p.name+')' : p.name,
        ()=>p.value, value=>{
          // Some supported imported cohorts duplicate the parent's parameter definitions.
          for (const local of locals) if (local.name===p.name && local.value===p.value) local.value=value;
          p.value=value;
        },{...spec,note:[note,...notes.slice(0,2)].join(' ')});
      field.parameter=p.name;
      if (literal(p.low) && literal(p.high) && Number(p.low)<Number(p.high)) {
        field.low=Number((Number(p.low)*spec.scale).toPrecision(15));
        field.high=Number((Number(p.high)*spec.scale).toPrecision(15));
      }
      add(field);
    }
    return {fields,rows};
  }

  function catalog(project) {
    return Array.from(registry(project).fields.values(), field => {
      const {read, write, scale, parameter, ...info}=field;
      return info;
    });
  }

  function apply(project, overrides) {
    const copy=JSON.parse(JSON.stringify(project));
    const {fields,rows}=registry(copy);
    const changed=new Set(), parameters=new Set();
    for (const edit of overrides) {
      const field=fields.get(edit.key);
      if (!field) throw Error('This input is no longer available in this model. Choose it again.');
      if (changed.has(field.key)) throw Error(field.label+' is entered more than once.');
      const value=Number(edit.value);
      if (!literal(edit.value) || value<field.min || value>field.max || (field.integer && !Number.isInteger(value)))
        throw Error('Check '+field.group+' / '+field.label+' and its permitted range.');
      field.write(value/field.scale);
      changed.add(field.key);
      if (field.parameter) parameters.add(field.parameter);
    }
    for (const {members,label,diagonal,initial,remainder} of rows) {
      const touched=members.filter(m=>changed.has(m.key) ||
        (String(m.read()).match(/[a-z_][a-z_0-9]*/gi)||[]).some(token=>parameters.has(token)));
      if (!touched.length) continue;
      if (!remainder) {
        const other=members.length===2 && touched.length===1 ? members.find(m=>m!==touched[0]) : null;
        const balance=other || diagonal;
        if (balance && !touched.includes(balance) && literal(balance.read())) {
          if (initial) balance.write('1 - ('+touched[0].read()+')');
          else balance.write('auto');
        }
      }
      const values=members.map(m=>m.read());
      if (values.every(v=>literal(v)||auto(v))) {
        const total=values.reduce((sum,v)=>sum+(auto(v)?0:Number(v)),0);
        if (total>1+1e-8 || (!values.some(auto) && Math.abs(total-1)>1e-8))
          throw Error(label+' must total 100%. Adjust the other shares or choose a remainder in Build model.');
      }
    }
    return copy;
  }

  global.ModelSensitivityInputs={catalog,apply};
})(typeof window==='undefined' ? globalThis : window);
