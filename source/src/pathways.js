/* Student editor for the finite event paths in a decision tree. */
(function (global) {
  'use strict';

  const labels = {chance:'Chance event', decision:'Decision', terminal:'Outcome', markov:'Markov cohort'};
  const clone = value => JSON.parse(JSON.stringify(value));
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[ch]);
  const id = () => 'path_' + (global.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));
  const button = (action, label, kind = '') => '<button type="button" class="btn small '+kind+'" data-pw-action="'+action+'">'+escape(label)+'</button>';

  function symbol(type) {
    const shape = {
      chance:'<circle cx="12" cy="12" r="8"/>',
      decision:'<rect x="4" y="4" width="16" height="16"/>',
      terminal:'<path d="M5 3L21 12L5 21Z"/>',
      markov:'<circle cx="12" cy="12" r="10" class="node-markov-outer"/><circle cx="12" cy="12" r="8" class="node-markov-inner"/><text x="12" y="15.6" text-anchor="middle" class="node-symbol-letter">M</text>'
    };
    return '<svg viewBox="0 0 24 24" class="app-node-symbol node-type-'+type+'" aria-hidden="true">'+(shape[type]||'')+'</svg>';
  }

  function nodes(root) {
    const index = new Map();
    function visit(node, parent) {
      if (!node || index.has(node.id)) return;
      index.set(node.id, {node, parent});
      for (const child of node.children || []) visit(child, node);
    }
    visit(root, null);
    return index;
  }

  function endpoint(name, prob) {
    return {id:id(), name, type:'terminal', prob, children:[], cost:'0', effect:'0', time:'0',
      payoffMode:'direct', utility:'1', years:'1'};
  }

  function splitTerminal(node, type) {
    const children = ['1', type === 'chance' ? 'auto' : '1'].map((prob, i) => {
      const child = endpoint((type === 'chance' ? 'Outcome ' : 'Option ') + (i+1), prob);
      for (const key of ['cost','effect','time','utility','years','payoffMode']) {
        if (node[key] != null) child[key] = node[key];
      }
      if (i === 0 && node.pathway !== undefined) child.pathway = node.pathway;
      return child;
    });
    if (type === 'chance') children[0].prob = '0.5';
    Object.assign(node, {type, children, cost:'0', effect:'0', time:'0', utility:'1', years:'1', payoffMode:'direct'});
    delete node.pathway;
    return node;
  }

  function insertBeforeCohort(strategy, record, type) {
    const node = record.node;
    const wrapper = Object.assign(endpoint(type === 'chance' ? 'New event' : 'New decision', node.prob ?? '1'), {type});
    if (record.parent) {
      const siblings = record.parent.children;
      siblings[siblings.findIndex(s => s.id === node.id)] = wrapper;
    } else strategy.tree = wrapper;
    node.prob = '1';
    wrapper.children = [node, endpoint(type === 'chance' ? 'Other outcome' : 'Other option', type === 'chance' ? 'auto' : '1')];
    return wrapper;
  }

  function canMergeOutcome(parent, node) {
    if (node?.type !== 'terminal' || node.children?.length ||
        parent?.children?.length !== 1 || parent.children[0] !== node) return false;
    // Parameter-dependent values may change in sensitivity analyses.
    const numericLiteral = (value, expected) =>
      /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(String(value).trim()) && Number(value) === expected;
    const zero = value => value == null || String(value).trim() === '' ||
      numericLiteral(value, 0);
    const probability = String(node.prob ?? '').trim();
    const deterministic = parent.type === 'decision' || (parent.type === 'chance' &&
      (probability.toLowerCase() === 'auto' || numericLiteral(probability, 1)));
    return deterministic && zero(parent.cost) && zero(parent.effect);
  }

  function deleteBranchPrompt(parent, node, keepPayoff = false) {
    if (keepPayoff) return 'Remove “'+node.name+'” and keep its payoff on “'+parent.name+'”? The parent becomes the outcome, with the same cost, health outcome, timing and pathway label. You can undo this change.';
    let message = 'Delete “'+node.name+'”';
    if (node.children?.length) message += ' and all boxes below it';
    message += '? ';
    if (node.type === 'markov') message += 'This removes its Markov cohort and payoff. ';
    else message += 'This removes the payoff on the deleted '+(node.children?.length ? 'branch. ' : 'box. ');
    if (parent.children.length === 1) message += '“'+parent.name+'” becomes an outcome and keeps its own cost and outcome. ';
    else if (parent.type === 'chance' && parent.children.length === 2) message += 'The remaining branch will have 100% probability. ';
    return message+'You can undo this change.';
  }

  function deleteBranch(parent, node, keepPayoff = false) {
    if (!parent || !['chance','decision'].includes(parent.type)) return false;
    const index = parent.children?.indexOf(node) ?? -1;
    if (index < 0 || (keepPayoff && !canMergeOutcome(parent, node))) return false;
    parent.children.splice(index, 1);
    if (parent.children.length === 0) {
      parent.type = 'terminal';
      // Events use their direct effect even when an imported record has a dormant utility payoff.
      parent.payoffMode = 'direct';
      if (keepPayoff) {
        for (const field of ['cost','effect','time','payoffMode','utility','years','pathway']) {
          if (Object.hasOwn(node, field)) parent[field] = node[field];
          else delete parent[field];
        }
      }
    } else if (parent.type === 'chance' && parent.children.length === 1) {
      const survivor = parent.children[0];
      if (String(survivor.prob).trim().toLowerCase() !== 'auto') survivor.prob = '1';
    }
    return true;
  }

  function mount(host, project, options = {}) {
    if (!host || project?.type !== 'tree' || !project.strategies?.length) return null;
    const simple = options.simple === true;
    let current = project;
    let strategyId = project.strategies.find(s => s.id === options.strategyId)?.id || project.strategies[0].id;
    let nodeId = options.nodeId;
    let outline, notice = '';
    const collapsedArms = new Map();
    let treeButtons = new Map();
    function folded() {
      if (!collapsedArms.has(strategyId)) {
        const set=new Set();
        if (outline.size > 75) {
          for (const {node,parent} of outline.values()) if (parent && node.children?.length) set.add(node.id);
          for (let r=selected(); r; r=r.parent && outline.get(r.parent.id)) set.delete(r.node.id);
        }
        collapsedArms.set(strategyId,set);
      }
      return collapsedArms.get(strategyId);
    }
    const strategy = () => current.strategies.find(s => s.id === strategyId);
    const selected = () => outline.get(nodeId);
    function reindex() {
      outline = nodes(strategy().tree);
      if (!outline.has(nodeId)) nodeId = strategy().tree.id;
    }
    function hybrid() {
      return current.modelKind === 'hybrid' || current.strategies.some(s =>
        Array.from(nodes(s.tree).values()).some(r => r.node.type === 'markov'));
    }
    function ancestry() {
      const chain = [];
      for (let r=selected(); r; r=r.parent && outline.get(r.parent.id)) chain.unshift(r.node.name);
      return [strategy().name, ...chain];
    }
    function probabilities(parent) {
      if (parent?.type !== 'chance') return null;
      const env = Object.create(null);
      for (const p of current.parameters || []) env[p.name] = Number(p.value);
      Object.assign(env,{cycle:0,t:0,dt:Number(current.settings?.cycleLength || 1)});
      const values = new Map(); let sum=0, remainder=null;
      const children = parent.children || [];
      if (!children.length) return {values,message:'Add a branch.'};
      for (const child of children) {
        const raw=String(child.prob ?? '').trim();
        if (!raw) return {values,message:'Enter a probability for '+child.name+'.'};
        if (raw.toLowerCase() === 'auto') {
          if (remainder !== null) return {values,message:'Use auto for one branch only.'};
          remainder=child.id;
        } else {
          try {
            const value=global.ModelEngine.evaluateExpression(raw,env);
            if (!Number.isFinite(value) || value < -1e-9 || value > 1+1e-9) throw Error();
            values.set(child.id,value); sum+=value;
          } catch (_) {return {values,message:'Check the probability for '+child.name+'.'};}
        }
      }
      if (remainder !== null && sum <= 1+1e-9) {values.set(remainder, Math.max(0,1-sum));sum=1;}
      const ok = Math.abs(sum-1) < 1e-8;
      return {values, message: ok ? 'Branch probabilities total 1.' : 'Branch probabilities total '+Number(sum.toPrecision(7))+'. Enter values that total 1.', ok};
    }
    function rawField(owner, key, label, attrs='') {
      const value = key === 'strategyName' ? owner.name : key === 'initialCost' ? (owner.initialCost ?? '0') : owner[key];
      return '<label class="pw-field"><span>'+escape(label)+'</span><input type="text" autocomplete="off" data-pw-owner="'+
        escape(owner.id)+'" data-pw-field="'+key+'" aria-label="'+escape(label)+'" '+attrs+' value="'+escape(value)+'"></label>';
    }
    function branchRow(node, parent, incoming) {
      const hasChildren=!!node.children?.length;
      const open=hasChildren && !folded().has(node.id);
      const info=open ? probabilities(node) : null;
      const items=open ? node.children.map(child => branchRow(child,node,info)).join('') : '';
      const toggle=hasChildren ? '<button type="button" class="pw-fold" data-pw-fold="'+escape(node.id)+'" aria-expanded="'+open+
        '" aria-label="'+(open?'Collapse':'Expand')+' branches of '+escape(node.name)+'">'+(open?'▾':'▸')+'</button>' : '';
      const selectedHere = node.id === nodeId;
      let chanceTag = '';
      if (parent?.type === 'chance') {
        const p = incoming?.values.get(node.id);
        const short = simple ? global.SimpleTree.percent(p) :
          p === undefined ? 'p = '+(node.prob || '…') : 'p = '+Number(p.toPrecision(6));
        chanceTag = '<span class="pw-prob">'+escape(short)+'</span>';
      }
      return '<li><div class="pw-node-line">'+toggle+'<button type="button" class="pw-node" data-pw-node="'+escape(node.id)+'" aria-pressed="'+selectedHere+'">'+
        symbol(node.type)+'<span class="pw-node-name">'+escape(displayName(node))+'</span>'+
        (simple && displayName(node)===labels[node.type] ? '' : '<span class="pw-kind">'+escape(labels[node.type])+'</span>')+chanceTag+'</button></div>'+(items?'<ul>'+items+'</ul>':'')+'</li>';
    }
    function displayName(node) {
      if (simple && node.type === 'markov' && /^(Comparator|Intervention) · Markov process$/i.test(node.name || '')) return 'Markov cohort';
      return node.name;
    }
    function outlineHTML() {
      if (simple) return global.ModelCharts.studentTree(current,{strategyId,nodeId,probabilities,displayName})+
        '<div data-pw-tree-actions><div class="simple-actions"><strong data-pw-action-name></strong> '+
        button('delete-branch','Delete selected box','danger')+
        '<span data-pw-merge-action>'+button('merge-outcome','Merge outcome into parent')+'</span></div></div>';
      return '<h3>Branch outline</h3><p class="pw-note">Select a node to edit it. The lines connect each event or decision to its branches.</p>'+
        '<div class="pw-outline-scroll"><ul class="pw-outline" aria-label="Branches for '+escape(strategy().name)+'">'+
        branchRow(strategy().tree,null,null)+'</ul></div>';
    }

    function syncTreeActions() {
      const controls = host.querySelector('[data-pw-tree-actions]');
      if (!controls) return;
      const {node, parent} = selected();
      controls.hidden = !parent;
      if (!parent) return;
      controls.querySelector('[data-pw-action-name]').textContent = node.name;
      const merge = controls.querySelector('[data-pw-merge-action]');
      merge.hidden = !canMergeOutcome(parent,node);
      if (!merge.hidden) merge.querySelector('button').textContent = 'Merge outcome into '+parent.name;
    }
    function strategyControls() {
      return '<div class="pw-strategies"><h2>Strategies</h2><div class="pw-tabs" aria-label="Select a strategy">'+
        current.strategies.map(s=>'<button type="button" class="pw-tab" aria-pressed="'+(s.id===strategyId)+'" data-pw-strategy="'+escape(s.id)+'">'+escape(s.name)+'</button>').join('')+
        button('add-strategy','Add strategy','quiet')+'</div><details data-pw-details="strategy"><summary>Strategy settings</summary><div class="pw-fields">'+
        rawField(strategy(),'strategyName','Strategy name')+rawField(strategy(),'initialCost','Initial strategy cost ('+current.settings.currency+')')+'</div>'+
        (current.strategies.length>1 ? button('delete-strategy','Remove strategy','quiet') : '')+'</details></div>';
    }
    function group(node) {
      if (node.type !== 'chance' && node.type !== 'decision') return '';
      const chance=node.type==='chance';
      const status=chance ? probabilities(node) : null;
      return '<section class="pw-group"><h4>'+ (chance?'Branches from this event':'Options at this decision')+'</h4>'+
        (chance?'':'<p class="pw-note">ModelLab selects the option with the highest net monetary benefit at the chosen willingness to pay.</p>')+
        (chance?'<div class="pw-child-head" aria-hidden="true"><span>Branch</span><span>Probability</span></div>':'')+
        '<ul class="pw-children">'+(node.children||[]).map(child=>'<li><button class="pw-link" type="button" data-pw-jump="'+
          escape(child.id)+'">'+symbol(child.type)+escape(child.name)+'</button>'+
          (chance?rawField(child,'prob','Probability for '+child.name):'')+'</li>').join('')+'</ul>'+
        (status?'<p class="pw-status" data-pw-total role="status">'+escape(status.message)+'</p>':'')+
        button('add-branch',chance?'Add branch':'Add option')+'</section>';
    }
    function detailHTML() {
      const rec=selected(), n=rec.node, parent=rec.parent;
      if (simple) {
        const path=[];
        for (let part=rec; part; part=part.parent && outline.get(part.parent.id)) path.unshift(displayName(part.node));
        return global.SimpleTree.selectedInputs({project:current,node:n,parent,path:[strategy().name,...path],
          status:probabilities(n.type==='chance' || n.type==='decision' ? n : parent),hybrid:hybrid(),symbol});
      }
      const leaf=n.type==='terminal', markov=n.type==='markov';
      const unit=global.ModelEngine?.outcomeLabel(current)||'Outcome', currency=current.settings.currency;
      const path='<div class="pw-path"><span>Selected path</span><div data-pw-path>'+ancestry().map(escape).join(' <b aria-hidden="true">›</b> ')+'</div></div>';
      const fields = rawField(n,'name','Node name') + (parent?.type==='chance'? rawField(n,'prob','Probability from '+parent.name):'');
      const cost=rawField(n,'cost',(leaf?'Outcome cost':markov?'Additional entry cost':'Cost at this node')+' ('+currency+')');
      const effect=leaf && n.payoffMode==='utility' ?
        (current.settings.outcome==='lifeYears'?'':rawField(n,'utility','Utility weight'))+rawField(n,'years','Years in this outcome') :
        rawField(n,'effect',(leaf?'Outcome':markov?'Additional entry outcome':'Outcome at this node')+' ('+unit+')');
      const hasTime=String(n.time??'0').trim()!=='0';
      const timing=leaf && !hasTime ? '<details data-pw-details="time"><summary>Payoff timing</summary>'+rawField(n,'time','Payoff year')+'</details>' : rawField(n,'time',markov?'Cohort entry year':'Payoff year');
      const hasReward = [n.cost,n.effect,n.time].some(v=>v!=null && String(v).trim()!=='' && Number(v)!==0);
      const rewards=leaf ? '<div class="pw-fields">'+cost+effect+'</div>'+timing :
        '<details data-pw-details="rewards"'+(hasReward?' open':'')+'><summary>'+(markov?'Entry costs and timing':'Costs and timing at this node')+'</summary>'+
        '<div class="pw-fields">'+cost+effect+timing+'</div></details>';
      const actions = (leaf||markov)?
        '<section class="pw-tools"><h4>'+(markov?'Before this cohort':'Continue this branch')+'</h4>'+
        button('split-chance','Split by chance')+button('split-decision','Split by decision')+
        (leaf&&hybrid()?button('attach-cohort','Continue with a Markov cohort'):'')+'</section>':'';
      return path+'<h3 class="pw-node-title">'+symbol(n.type)+escape(labels[n.type])+'</h3><div class="pw-fields">'+fields+'</div>'+
        (markov?'<div class="pw-model">'+button('edit-cohort','Edit cohort','primary')+'</div>':'')+
        group(n)+rewards+actions+
        (parent?'<details data-pw-details="manage"><summary>Manage this branch</summary>'+
         button('add-sibling',parent.type==='decision'?'Add another option here':'Add another branch here')+
         button('delete-branch','Delete selected box','danger')+
         (canMergeOutcome(parent,n)?button('merge-outcome','Merge outcome into '+parent.name):'')+'</details>':'');
    }
    function mountCohort() {
      const container=host.querySelector('[data-pw-cohort]');
      if (!simple || !container || selected()?.node.type!=='markov') return;
      options.mountCohort?.(container,current,{strategyId,nodeId,onChange(next) {
        if (!container.isConnected) return false;
        // The surrounding tree fields may have changed since the cohort was mounted.
        const updatedNode=nodes(next.strategies.find(s=>s.id===strategyId)?.tree).get(nodeId)?.node;
        if (!updatedNode?.markovModel) return false;
        const merged=clone(current), owner=merged.strategies.find(s=>s.id===strategyId);
        const previous=nodes(owner.tree).get(nodeId).node;
        const oldClock=previous.markovModel.settings, newClock=updatedNode.markovModel.settings;
        previous.markovModel=updatedNode.markovModel;
        if (global.ModelEngine.sharedCohortClock(merged) &&
            (oldClock.cycles!==newClock.cycles || oldClock.cycleLength!==newClock.cycleLength)) {
          global.ModelEngine.setCohortClock(merged,{cycles:newClock.cycles,cycleLength:newClock.cycleLength});
        }
        return apply(merged,strategyId,nodeId,false);
      }});
    }
    function indexRows() {
      treeButtons=new Map(Array.from(host.querySelectorAll('[data-pw-node]')).filter(el=>!simple || el.dataset.pwArm===strategyId).map(el=>[el.dataset.pwNode,el]));
    }
    function drawOutline() {
      host.querySelector('[data-pw-outline]').innerHTML=outlineHTML();
      indexRows();
      syncTreeActions();
    }
    function render() {
      reindex();
      const opened = new Set(Array.from(host.querySelectorAll('details[open][data-pw-details]'), el=>el.dataset.pwDetails));
      host.innerHTML='<section data-pathways class="pw-editor'+(simple?' simple-tree':'')+'">'+(simple?'':strategyControls())+
        '<div class="'+(simple?'simple-tree-content':'pw-columns')+'"><section class="pw-card" data-pw-outline>'+outlineHTML()+'</section>'+
        '<section class="pw-card pw-inspector'+(simple?' simple-inputs':'')+'" data-pw-inspector>'+detailHTML()+'</section></div>'+
        '<p role="status" aria-live="polite" class="pw-feedback">'+escape(notice)+'</p></section>';
      indexRows();
      syncTreeActions();
      mountCohort();
      host.querySelectorAll('[data-pw-details]').forEach(el=>{if (opened.has(el.dataset.pwDetails)) el.open=true;});
    }
    function choose(sid,nid,focus=false) {
      const differentArm=sid!==strategyId, previous=nodeId;
      strategyId=sid; nodeId=nid; notice='';
      if (differentArm || !outline.has(nodeId)) reindex();
      options.onSelect?.(strategyId,nodeId);
      if (differentArm) render();
      else {
        if (!treeButtons.has(nodeId)) {
          for (let r=selected();r;r=r.parent && outline.get(r.parent.id)) folded().delete(r.node.id);
          drawOutline();
        }
        treeButtons.get(previous)?.setAttribute('aria-pressed','false');
        treeButtons.get(nodeId)?.setAttribute('aria-pressed','true');
        syncTreeActions();
        host.querySelector('[data-pw-inspector]').innerHTML=detailHTML();
        mountCohort();
        host.querySelector('.pw-feedback').textContent='';
      }
      if (focus) treeButtons.get(nodeId)?.focus({preventScroll:true});
    }
    function apply(next,sid,nid,structural,message='') {
      if (options.onChange?.(next,{strategyId:sid,nodeId:nid,structural}) === false) return false;
      current=next;strategyId=sid;nodeId=nid;notice=message;reindex();
      return true;
    }
    function change(input) {
      const key=input.dataset.pwField, owner=input.dataset.pwOwner;
      let raw=input.value.trim();
      if (!key || !owner) return;
      const strategyField=key==='strategyName' || key==='initialCost';
      const prop=key==='strategyName'?'name':key;
      const old=strategyField ? strategy() : outline.get(owner)?.node;
      if (!old || owner!==old.id) return;
      if (simple && prop!=='name') {
        if (raw===input.dataset.originalDisplay) return;
        const displayed=input.dataset.originalDisplay;
        raw=global.SimpleFields.read(input);
        if (raw===null || (key==='prob' && (Number(raw)<0 || Number(raw)>1))) {
          const rejected=input.value;
          input.value=displayed;
          global.SimpleFields.rejected(input,(input.getAttribute('aria-label')||key)+': “'+rejected+
            '” was rejected. Retained '+(displayed||'a blank value')+'.');
          host.querySelector('.pw-feedback').textContent=key==='prob' ?
            'Enter a probability between 0% and 100%. The previous value was retained.' :
            'Enter a number. The previous value was retained.';
          return;
        }
        if (displayed!=='' && Number(input.value)===Number(displayed)) return;
      }
      if (String(old[prop]??'')===raw) return;
      if (prop==='name' && !raw) {input.value=old.name;return;}
      const next=clone(current), st=next.strategies.find(s=>s.id===strategyId);
      const item=strategyField ? st : nodes(st.tree).get(owner).node;
      item[prop]=raw;
      if (!apply(next,strategyId,nodeId,false)) {input.value=old[prop];return;}
      syncTreeActions();
      if (simple && prop!=='name') {
        input.dataset.originalDisplay=input.value;
        input.removeAttribute('title');
      }
      // Keep the active inspector controls in place so Tab and following clicks retain their target.
      if (key==='name') {
        if (simple) {
          host.querySelectorAll('[data-pw-owner]').forEach(el=>{
            if (el.dataset.pwOwner!==owner) return;
            const label=el.getAttribute('aria-label');
            if (label?.endsWith(' for '+old.name)) el.setAttribute('aria-label',label.slice(0,-old.name.length)+raw);
          });
        }
        const row=treeButtons.get(owner);
        if (row) {
          row.querySelector('.pw-node-name').textContent=raw;
          const fold=simple?null:row.parentElement.querySelector('[data-pw-fold]');
          if (fold) fold.setAttribute('aria-label',(folded().has(owner)?'Expand':'Collapse')+' branches of '+raw);
        }
      }
      if (key==='prob') {
        const parent=outline.get(owner)?.parent;
        if (parent?.type==='chance') {
          const values=probabilities(parent).values;
          for (const child of parent.children) {
            const tag=treeButtons.get(child.id)?.querySelector('.pw-prob');
            if (tag) tag.textContent=simple ? global.SimpleTree.percent(values.get(child.id)) :
              'p = '+(values.has(child.id)?Number(values.get(child.id).toPrecision(6)):child.prob||'…');
          }
          if (simple) for (const out of host.querySelectorAll('[data-pw-remainder]')) {
            if (parent.children.some(child=>child.id===out.dataset.pwRemainder)) {
              out.textContent=global.SimpleTree.percent(values.get(out.dataset.pwRemainder));
            }
          }
        }
      }
      const path=host.querySelector('[data-pw-path]');
      if (!simple) path.innerHTML=ancestry().map(escape).join(' <b aria-hidden="true">›</b> ');
      else {
        const names=[];
        for (let part=selected(); part; part=part.parent && outline.get(part.parent.id)) names.unshift(displayName(part.node));
        path.textContent=[strategy().name,...names].join(' › ');
        if (key==='strategyName' && selected().node.type==='markov') {
          mountCohort();
        }
      }
      host.querySelectorAll('[data-pw-strategy]').forEach(el=>{if(el.dataset.pwStrategy===strategyId)el.textContent=strategy().name;});
      const status=host.querySelector('[data-pw-total]');
      if (status) {
        const rec=selected(), group=simple && rec.node.type!=='chance' ? rec.parent : rec.node;
        const info=probabilities(group);
        status.textContent=simple ? global.SimpleTree.totalLabel(info,group) : info.message;
      }
      host.querySelector('.pw-feedback').textContent='';
    }
    function structural(action,targetId=nodeId) {
      const next=clone(current), st=next.strategies.find(s=>s.id===strategyId);
      const rec=nodes(st.tree).get(targetId), n=rec.node;
      let nextNode=n, nextStrategy=st;
      if (action === 'add-strategy') {
        const root=Object.assign(endpoint('First event','1'),{type:'chance',
          children:[endpoint('Outcome 1','0.5'),endpoint('Outcome 2','auto')]});
        if (simple && hybrid() && current.strategies.every(s=>s.tree.type==='markov') && options.createCohort) {
          const cohort=options.createCohort();
          if (cohort) Object.assign(root,{type:'markov',name:'Markov cohort',children:[],markovModel:cohort});
        }
        nextStrategy={id:id(),name:'Strategy '+(next.strategies.length+1),initialCost:'0',cycleCost:'0',transitions:{},
          transitionCosts:{},stateCosts:{},stateUtilities:{},tree:root};
        next.strategies.push(nextStrategy);nextNode=root;
      } else if (action==='delete-strategy') {
        if (next.strategies.length<2 || !global.confirm('Remove '+st.name+' and its entire pathway?')) return;
        next.strategies=next.strategies.filter(s=>s.id!==st.id);nextStrategy=next.strategies[0];nextNode=nextStrategy.tree;
      } else if (action==='add-branch' || action==='add-sibling') {
        const parent=action==='add-branch'?n:rec.parent;
        if (!parent || !['chance','decision'].includes(parent.type)) return;
        const number=parent.children.length+1;
        nextNode=endpoint((parent.type==='chance'?'Outcome ':'Option ')+number,
          parent.type==='chance' && parent.children.length ? '0':'1');
        parent.children.push(nextNode);
        if (simple) nextNode=parent;
      } else if (action==='delete-branch' || action==='merge-outcome') {
        const keepPayoff=action==='merge-outcome';
        if (!rec.parent || (keepPayoff && !canMergeOutcome(rec.parent,n)) ||
            !global.confirm(deleteBranchPrompt(rec.parent,n,keepPayoff))) return;
        if (!deleteBranch(rec.parent,n,keepPayoff)) return;
        nextNode=rec.parent;
      } else if (action==='split-chance' || action==='split-decision') {
        const type=action==='split-chance'?'chance':'decision';
        if (n.type==='terminal') nextNode=splitTerminal(n,type);
        else if (n.type==='markov' && hybrid()) nextNode=insertBeforeCohort(st,rec,type);
        else return;
      } else if (action==='attach-cohort') {
        if (n.type!=='terminal' || !hybrid() || !options.createCohort) return;
        const m=options.createCohort();
        if (!m) return;
        if (n.payoffMode==='utility') n.effect=current.settings.outcome==='lifeYears' ? n.years :
          '('+(n.utility ?? '1')+') * ('+(n.years ?? '1')+')';
        Object.assign(n,{type:'markov',payoffMode:'direct',children:[],markovModel:m});
        n.markovModel.name=n.name;
      } else return;
      if (apply(next,nextStrategy.id,nextNode.id,true)) {
        for (let r=selected(); r; r=r.parent && outline.get(r.parent.id)) folded().delete(r.node.id);
        render(); host.querySelector('[data-pw-node][aria-pressed="true"]')?.focus({preventScroll:true});
      }
    }
    host.onchange=event=>{const input=event.target.closest('[data-pw-field]');if(input)change(input);};
    host.onclick=event=>{
      const target=event.target.closest('button');
      if (!target || !host.contains(target)) return;
      if ('pwStrategy' in target.dataset) {choose(target.dataset.pwStrategy,null);return;}
      if ('pwFold' in target.dataset) {
        const fid=target.dataset.pwFold, fold=folded();
        if (fold.has(fid)) fold.delete(fid);
        else {
          for (let r=selected(); r?.parent; r=outline.get(r.parent.id)) {
            if (r.parent.id===fid) {choose(strategyId,fid);break;}
          }
          fold.add(fid);
        }
        drawOutline();
        treeButtons.get(fid)?.parentElement.querySelector('[data-pw-fold]')?.focus({preventScroll:true});
        return;
      }
      if ('pwNode' in target.dataset || 'pwJump' in target.dataset) {
        choose(target.dataset.pwArm||strategyId,target.dataset.pwNode||target.dataset.pwJump,true);return;
      }
      if (target.dataset.pwAction==='edit-cohort') {options.onEditCohort?.(strategyId,nodeId);return;}
      if (target.dataset.pwAction) structural(target.dataset.pwAction,target.dataset.pwTarget || nodeId);
    };
    host.onkeydown=event=>{
      if (event.key==='Enter' && event.target.matches('[data-pw-field]') && !event.isComposing) {
        event.preventDefault();change(event.target);return;
      }
      if (event.key==='Delete' && event.target.matches('[data-pw-node]') && !event.repeat &&
          !event.isComposing && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
        event.preventDefault();
        const sid=event.target.dataset.pwArm || strategyId, nid=event.target.dataset.pwNode;
        if (sid!==strategyId || nid!==nodeId) choose(sid,nid);
        if (selected()?.parent) structural('delete-branch');
        return;
      }
      if (!event.target.matches('[data-pw-node]') || !['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      const ids=Array.from(treeButtons.keys()), i=ids.indexOf(nodeId);
      const targets={ArrowDown:ids[i+1],ArrowUp:ids[i-1],ArrowLeft:selected().parent?.id,
        ArrowRight:selected().node.children?.[0]?.id,Home:ids[0],End:ids.at(-1)};
      event.preventDefault();if(targets[event.key])choose(strategyId,targets[event.key],true);
    };
    render();
    return {getProject:()=>current,getSelection:()=>({strategyId,nodeId})};
  }
  global.Pathways={mount,canMergeOutcome,deleteBranchPrompt,deleteBranch};
})(typeof window==='undefined' ? globalThis : window);
