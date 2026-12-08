/* ModelLab structure-generated input tables. No model objects are mutated. */
(function (global) {
  'use strict';
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
  const copy = (o) => JSON.parse(JSON.stringify(o));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const get = (o, path) => path.reduce((value, key) => value == null ? undefined : value[key], o);
  const stringify = (value) => value === undefined || value === null ? '' : String(value);
  const fmt = (value) => Number.isFinite(value) ? Number(value.toPrecision(9)).toLocaleString('en-US', {maximumFractionDigits:9}) : '—';
  const pathKey = (path) => JSON.stringify(path);
  const entryTables = '.mi-probabilities,.mi-matrix,.mi-payoff-table';
  let serial = 0;
  const engine = () => global.ModelEngine;
  function set(o, path, value, remove) {
    let at = o;
    path.forEach((key, index) => {
      if (['__proto__', 'constructor', 'prototype'].includes(String(key))) throw new Error('This identifier cannot be edited.');
      if (index === path.length - 1) { if (remove) delete at[key]; else at[key] = value; }
      else { if (!at[key] || typeof at[key] !== 'object') at[key] = typeof path[index + 1] === 'number' ? [] : {}; at = at[key]; }
    });
  }
  const rootScope = (p) => ({path:[], type:p.type, label:p.name || 'Model', inherited:false});
  const isSelected = (state, strategy) => state.selectedStrategyId === 'all' || state.selectedStrategyId === strategy.id;
  function strategiesFor(state, scope) {
    const p = get(state.project, scope.path) || state.project;
    return (p.strategies || []).map((strategy, index) => ({strategy,index})).filter(({strategy}) => scope.path.length || isSelected(state, strategy));
  }
  const entriesFor = (state) => treeEntries(state.project).filter((entry) => isSelected(state, entry.strategy));
  function treeEntries(project) {
    const entries = [];
    (project.strategies || []).forEach((strategy, si) => {
      function visit(node, path, ancestors) {
        if (!node || typeof node !== 'object') return;
        const entry = {node, path, ancestors, strategy, si, names:ancestors.map((a) => a.node.name || a.node.id).concat(node.name || node.id)};
        entries.push(entry);
        (node.children || []).forEach((child, ci) => visit(child, path.concat('children', ci), ancestors.concat(entry)));
      }
      visit(strategy.tree, ['strategies', si, 'tree'], []);
    });
    return entries;
  }
  function scopesFor(project) {
    if (project.type !== 'tree') return [];
    return treeEntries(project).filter((entry) => entry.node.type === 'markov' && entry.node.markovModel).map((entry) => ({
      path:entry.path.concat('markovModel'), nodePath:entry.path, type:'markov', inherited:true, strategyId:entry.strategy.id,
      label:(entry.strategy.name || entry.strategy.id) + ' · ' + entry.names.join(' → ')
    }));
  }
  function scopedProject(state, scope) {
    if (!scope.path.length) return state.project;
    return engine().effectiveMarkovProject(state.project, get(state.project, scope.nodePath));
  }
  function env(state, scope, cycle) {
    const p = scopedProject(state, scope), result = Object.create(null);
    (p.parameters || []).forEach((parameter) => {
      const n = Number(parameter.value);
      if (parameter.value === '' || parameter.value == null || !Number.isFinite(n)) throw new Error('Parameter ' + parameter.name + ' needs a finite number.');
      result[parameter.name] = n;
    });
    const chosen = cycle ?? (scope.type === 'markov' ? 1 : 0);
    return Object.assign(result, {cycle:chosen, t:0, dt:Number(p.settings?.cycleLength ?? 1)});
  }
  function evaluate(state, expression, scope, cycle) { return engine().evaluateExpression(expression, env(state, scope, cycle)); }
  function read(state, path, fallback) { const value = get(state.project, path); return value === undefined || value === null ? fallback : value; }
  function outcome(state) { return engine().outcomeLabel(state.project); }
  function currency(state) { return state.project.settings?.currency || 'USD'; }
  function field(state, path, label, options = {}) {
    const id = 'mi-' + state.id + '-f' + state.fields.length;
    const meta = Object.assign({id, path, label, kind:'expression', fallback:'0', scope:rootScope(state.project)}, options);
    state.fields.push(meta);
    const value = read(state, path, meta.fallback), disabled = meta.disabled ? ' disabled' : '';
    const attrs = ' id="' + id + '" data-mi-field="' + id + '" data-mi-path="' + esc(pathKey(path)) + '" aria-label="' + esc(label) + '" aria-describedby="' + id + '-error' + (meta.group ? ' ' + meta.group : '') + '"' + disabled;
    let control;
    if (meta.kind === 'select') control = '<select' + attrs + '>' + meta.options.map((option) => '<option value="' + esc(option[0]) + '"' + (String(value) === String(option[0]) ? ' selected' : '') + '>' + esc(option[1]) + '</option>').join('') + '</select>';
    else control = '<input type="text"' + attrs + ' value="' + esc(value) + '"' + (meta.kind === 'number' ? ' inputmode="decimal"' : '') + (meta.placeholder ? ' placeholder="' + esc(meta.placeholder) + '"' : '') + ' autocomplete="off">';
    return '<div class="mi-field">' + (meta.visibleLabel ? '<label for="' + id + '">' + esc(meta.visibleLabel) + '</label>' : '') + control + '<span id="' + id + '-error" data-mi-field-error="' + id + '" class="mi-field-error"></span></div>';
  }
  function computed(state, spec, css = '') {
    const id = 'mi-' + state.id + '-o' + state.outputs.length;
    state.outputs.push(Object.assign({id}, spec));
    return '<output data-mi-output="' + id + '" class="mi-value ' + css + '">—</output>';
  }
  function expression(state, path, label, options = {}) {
    const value = read(state, path, options.fallback ?? '0');
    const parameterIndex = (state.project.parameters || []).findIndex((p) => p.name === String(value).trim());
    const shared = parameterIndex >= 0;
    const derived = !shared && String(value).trim() !== '' && !Number.isFinite(Number(value)) && String(value).trim().toLowerCase() !== 'auto';
    const preview = options.group ? {kind:'probability', group:options.group, index:options.index,derived} : {kind:'expression', path, scope:options.scope || rootScope(state.project), cycle:options.cycle, fallback:options.fallback ?? '0',derived};
    const meta = Object.assign({kind:'expression'}, options);
    const expressionId = 'mi-' + state.id + '-x' + state.expressions.length;
    if (state.options.student) {
      // Edit the expression at this exact model path, including old parameter references.
      // The evaluated number is a preview. It must never be an editor for a global parameter.
      state.expressions.push({id:expressionId,path,fallback:options.fallback ?? '0'});
      return '<div class="mi-expression" data-mi-expression="' + expressionId + '"><div class="mi-cell-value">' +
        field(state, path, label, meta) + '<span class="mi-evaluation" title="Calculated value">= ' +
        computed(state,preview) + '</span></div></div>';
    }
    let html;
    if (shared) {
      const p = state.project.parameters[parameterIndex];
      html = field(state, ['parameters', parameterIndex, 'value'], label + ' — shared parameter ' + p.name, {
        kind:'number', scope:options.scope || rootScope(state.project), disabled:!!options.disabled || (!!state.options.embedded && !state.options.allowEmbeddedParameters),
        group:options.group, groupIndex:options.index, parameterReference:p.name, fallback:'', min:options.min, max:options.max, minExclusive:options.minExclusive, integer:options.integer
      }) + '<button type="button" class="mi-param-marker mi-param-button" data-mi-link="' + expressionId + '" aria-label="Shared parameter ' + esc(p.name) + ': inspect link" aria-expanded="false" aria-controls="' + expressionId + '-link" title="Shared parameter: ' + esc(p.name) + '. Inspect link.">p</button>';
    } else if (derived) html = '<span class="mi-derived" role="textbox" aria-readonly="true" tabindex="0" aria-label="' + esc(label + ' — calculated value, read only') + '">' + computed(state,preview) + '</span><span class="mi-calc-marker" title="Calculated from an expression; use Show formulas and details to edit.">ƒ</span>';
    else html = field(state, path, label, meta);
    const linkInfo = shared ? '<div class="mi-link-info" id="' + expressionId + '-link" hidden>Changing <strong>' + esc(value) + '</strong> updates every reference to it. ' + (options.disabled ? '' : '<button type="button" data-mi-detach="' + expressionId + '">Use a separate value here</button>') + '</div>' : '';
    state.expressions.push({id:expressionId,path,fallback:options.fallback ?? '0',shared,derived});
    return '<div class="mi-expression" data-mi-expression="' + expressionId + '"><div class="mi-cell-value">' + html + (!derived ? '<span class="mi-evaluation" title="Evaluated base value">= ' + computed(state, preview) + '</span>' : '') + '</div>' + linkInfo + (derived ? '<span class="mi-field-error" data-mi-calc-error></span>' : '') + (shared || derived ? '<div class="mi-formula-detail"><span class="mi-formula-label">Expression</span>' + field(state, path, label + ' expression', meta) + '</div>' : '') + '</div>';
  }
  function section(title, description, content, extra = '') {
    return '<section class="mi-section ' + extra + '"><h3>' + esc(title) + '</h3>' + (description ? '<p class="mi-help">' + description + '</p>' : '') + content + '</section>';
  }
  function table(caption, headers, rows, css = '') {
    return '<div class="mi-table-scroll" tabindex="0" role="region" aria-label="' + esc(caption) + '"><table class="mi-table ' + css + '"><caption class="mi-sr-only">' + esc(caption) + '</caption><thead><tr>' + headers.map((header) => '<th scope="col">' + esc(header) + '</th>').join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function group(state, spec) {
    const result = Object.assign({id:'mi-' + state.id + '-g' + state.groups.length, allowAuto:true}, spec);
    state.groups.push(result); return result;
  }
  function groupStatus(g) { return '<span class="mi-total" id="' + g.id + '" data-mi-group="' + g.id + '" role="status" aria-label="Probability total">Σ …</span>'; }
  function probabilityGroups(state) {
    const scope = rootScope(state.project), entries = entriesFor(state).filter((e) => e.node.type === 'chance');
    if (!entries.length) return section('Probabilities', 'No chance events in this selection. Decision branches have no probabilities.', '');
    let rows = '', lastStrategy = null;
    entries.forEach((entry) => {
      const label = (entry.strategy.name || entry.strategy.id) + ' — ' + entry.names.join(' → ');
      const children = entry.node.children || [];
      const g = group(state, {scope, label, paths:children.map((_, i) => entry.path.concat('children', i, 'prob')), defaults:children.map(() => '0'), names:children.map((n) => n.name || n.id)});
      if (state.selectedStrategyId === 'all' && lastStrategy !== entry.si) {
        rows += '<tr class="mi-strategy-row"><th colspan="3" scope="rowgroup">' + esc(entry.strategy.name) + '</th></tr>'; lastStrategy = entry.si;
      }
      if (!children.length) rows += '<tr><th scope="row">' + esc(entry.node.name) + '</th><td colspan="2">' + groupStatus(g) + '</td></tr>';
      children.forEach((child, ci) => {
        const eventCell = ci === 0 ? '<th scope="rowgroup" rowspan="' + children.length + '" class="mi-event-cell" title="' + esc(entry.names.join(' → ')) + '"><span>' + esc(entry.node.name || entry.node.id) + '</span>' + groupStatus(g) + (state.showDetails ? '<span class="mi-path">' + esc(entry.names.join(' → ')) + '</span>' : '') + '</th>' : '';
        rows += '<tr data-mi-row="' + esc(pathKey(entry.path.concat('children', ci))) + '">' + eventCell + '<th scope="row" class="mi-branch-name">' + esc(child.name || 'Unnamed outcome') + '</th><td>' + expression(state, g.paths[ci], label + ' — ' + child.name + ' conditional probability', {scope, group:g.id, index:ci, groupIndex:ci}) + '</td></tr>';
      });
    });
    return section('Probabilities', 'Within each event, probabilities must total 1. Use <code>auto</code> once for the remaining branch.', table('Conditional branch probabilities', ['Event', 'Branch', 'Probability'], rows, 'mi-probabilities'));
  }
  function strategyCosts(state, scope, recurring) {
    const rows = strategiesFor(state, scope).map(({strategy:s,index:si}) => '<tr><th scope="row">' + esc(s.name || s.id) + '</th><td>' + expression(state, scope.path.concat('strategies', si, 'initialCost'), s.name + ' upfront cost', {scope, cycle:0}) + '</td>' + (recurring ? '<td>' + expression(state, scope.path.concat('strategies', si, 'cycleCost'), s.name + ' annual technology cost', {scope}) + '</td>' : '') + '</tr>').join('');
    return section('Strategy costs', recurring ? 'Annual technology costs apply while alive, in addition to state costs.' : 'Paid once before the pathways. Leave zero if already included in terminal costs.', table('Strategy costs in ' + currency(state), recurring ? ['Strategy', 'Upfront cost (' + currency(state) + ')', 'Annual technology cost'] : ['Strategy', 'Upfront cost (' + currency(state) + ')'], rows, 'mi-strategy-costs'));
  }
  function priorOutput(state, entry, kind) { return computed(state, {kind, entryPath:entry.path, ancestorPaths:entry.ancestors.map((a) => a.path), strategyIndex:entry.si}); }
  function treeRewards(state) {
    const scope = rootScope(state.project), entries = entriesFor(state), terminals = entries.filter((e) => e.node.type === 'terminal'), prior = entries.filter((e) => !['terminal','markov'].includes(e.node.type)), cohort = entries.filter((e) => e.node.type === 'markov');
    let html = strategyCosts(state, scope, false);
    function nonzero(path) { try { return Math.abs(evaluate(state, read(state, path, '0'), scope)) > 1e-12; } catch (_) { return true; } }
    const hasTime = (list) => state.showDetails || list.some((e) => {
      const value = String(read(state,e.path.concat('time'),'0')).trim();
      return value !== '' && (!Number.isFinite(Number(value)) || Number(value) !== 0);
    });
    const showTime = hasTime(terminals);
    if (terminals.length) {
      let last = -1, rows = '';
      const headers = ['Pathway', 'Cost (' + currency(state) + ')', outcome(state)];
      if (showTime) headers.push('Payoff time (years)');
      if (state.showDetails) headers.push('Pathway label', 'Outcome entry');
      terminals.forEach((entry) => {
        const n = entry.node, prefix = entry.strategy.name + ' — ' + entry.names.join(' → ');
        if (state.selectedStrategyId === 'all' && last !== entry.si) { rows += '<tr class="mi-strategy-row"><th colspan="' + headers.length + '" scope="rowgroup">' + esc(entry.strategy.name) + '</th></tr>'; last = entry.si; }
        const lifeYears = state.project.settings?.outcome === 'lifeYears';
        let modes = [['direct', 'Direct ' + outcome(state)], ['utility', lifeYears ? 'Years of survival' : 'Utility × years']];
        if (state.project.settings?.outcome === 'custom') modes = n.payoffMode === 'utility' ? [['utility', 'Existing utility × years'], ['direct', 'Direct outcome score']] : [['direct', 'Direct outcome score']];
        const utility = n.payoffMode === 'utility';
        let reward;
        if (utility) {
          reward = '<div class="mi-utility-entry">' + ((!lifeYears || state.showDetails) ? '<span class="mi-mini-label" title="' + (lifeYears ? 'Retained for QALYs; life-years use years only.' : 'Utility weight') + '">u</span>' + expression(state, entry.path.concat('utility'), prefix + ' utility weight', {scope, fallback:'1'}) + '<span class="mi-operator">' + (lifeYears ? ';' : '×') + '</span>' : '') + expression(state, entry.path.concat('years'), prefix + ' years of survival', {scope, fallback:'1', min:0}) + '<span class="mi-mini-label">years</span><span class="mi-utility-result">= ' + computed(state, {kind:'nodeOutcome',path:entry.path,scope}) + '</span></div>';
          if (state.project.settings?.outcome === 'custom') reward += '<span class="mi-field-error">Choose direct outcome entry in details for a custom score.</span>';
        } else reward = expression(state, entry.path.concat('effect'), prefix + ' direct ' + outcome(state), {scope});
        const displayPath = (n.pathway ? n.pathway + ' · ' : '') + (entry.names.slice(1).join(' → ') || n.name || n.id);
        rows += '<tr data-mi-row="' + esc(pathKey(entry.path)) + '"><th scope="row" class="mi-pathway" title="' + esc(entry.names.join(' → ')) + '">' + esc(displayPath) + '</th><td><div class="mi-reward-cell">' + expression(state, entry.path.concat('cost'), prefix + ' terminal cost', {scope}) + '<span class="mi-prior-note" data-mi-prior-cost>' + priorOutput(state, entry, 'costKind') + '; earlier ' + priorOutput(state, entry, 'priorCost') + '</span></div></td><td>' + reward + '<span class="mi-prior-note" data-mi-prior-effect>Plus earlier ' + priorOutput(state, entry, 'priorEffect') + '</span></td>' + (showTime ? '<td>' + expression(state, entry.path.concat('time'), prefix + ' payoff time in years', {scope, min:0}) + '</td>' : '') + (state.showDetails ? '<td>' + field(state, entry.path.concat('pathway'), prefix + ' pathway label', {kind:'text', fallback:'', placeholder:'Optional'}) + '</td><td>' + field(state, entry.path.concat('payoffMode'), prefix + ' outcome entry method', {kind:'select', options:modes, fallback:'direct', redraw:true}) + '</td>' : '') + '</tr>';
      });
      const utilityNote = terminals.some((e) => e.node.payoffMode === 'utility') ? (state.project.settings?.outcome === 'lifeYears' ? ' Life-years use years only; retained utilities are in details.' : ' u × years calculates QALYs; direct outcomes are entered as totals.') : '';
      html += section('Terminal outcomes', 'Per person reaching the pathway, before probability weighting. Earlier rewards are additional where shown.' + utilityNote, table('Terminal pathways — costs in ' + currency(state) + ', outcomes in ' + outcome(state), headers, rows, 'mi-payoff-table'));
    }
    if (prior.length) {
      const timed = hasTime(prior), active = prior.some((entry) => ['cost','effect','time'].some((key) => nonzero(entry.path.concat(key))));
      const id = 'mi-' + state.id + '-prior-' + state.disclosures.length;
      state.disclosures.push({id,entries:prior,active});
      const headers = ['Event', 'Cost (' + currency(state) + ')', outcome(state)]; if (timed) headers.push('Payoff time (years)');
      let last = -1, rows = '';
      prior.forEach((entry) => {
        if (state.selectedStrategyId === 'all' && last !== entry.si) { rows += '<tr class="mi-strategy-row"><th colspan="' + headers.length + '" scope="rowgroup">' + esc(entry.strategy.name) + '</th></tr>'; last = entry.si; }
        const prefix = entry.strategy.name + ' — ' + entry.names.join(' → ');
        rows += '<tr data-mi-row="' + esc(pathKey(entry.path)) + '"><th scope="row" title="' + esc(entry.names.join(' → ')) + '">' + esc(entry.names.join(' → ')) + '</th><td>' + expression(state, entry.path.concat('cost'), prefix + ' event cost', {scope}) + '</td><td>' + expression(state, entry.path.concat('effect'), prefix + ' event outcome', {scope}) + '</td>' + (timed ? '<td>' + expression(state, entry.path.concat('time'), prefix + ' event payoff time', {scope, min:0}) + '</td>' : '') + '</tr>';
      });
      html += '<details class="mi-details" data-mi-detail="earlier-rewards" data-mi-earlier-events="' + id + '"' + (active ? ' open' : '') + '><summary>Earlier event rewards <span data-mi-earlier-summary>' + (active ? '· includes nonzero values' : '· all zero') + '</span></summary><p class="mi-help">These amounts are added before the terminal outcome. Count each cost or outcome once.</p>' + table('Earlier event rewards', headers, rows) + '</details>';
    }
    if (cohort.length) {
      const rows = cohort.map((entry) => { const prefix = entry.strategy.name + ' — ' + entry.names.join(' → '); return '<tr><th scope="row">' + esc(state.selectedStrategyId === 'all' ? entry.strategy.name + ' · ' : '') + esc(entry.names.join(' → ')) + '</th><td>' + expression(state, entry.path.concat('cost'), prefix + ' additional cohort entry cost', {scope}) + '</td><td>' + expression(state, entry.path.concat('effect'), prefix + ' additional cohort entry outcome', {scope}) + '</td><td>' + expression(state, entry.path.concat('time'), prefix + ' cohort entry time', {scope, min:0}) + '</td></tr>'; }).join('');
      html += section('Cohort entry', 'One-off amounts in addition to the cohort model; entry year determines when the cohort starts.', table('Embedded cohort entries', ['Entry', 'Additional cost', 'Additional ' + outcome(state), 'Entry year'], rows));
    }
    return html;
  }
  function stateTable(state, scope, probabilities, rewards) {
    const p = get(state.project, scope.path) || state.project, states = p.states || [];
    const g = probabilities ? group(state, {scope, label:scope.label + ' — initial distribution', cycle:0, allowAuto:false, paths:states.map((_, i) => scope.path.concat('states', i, 'initial')), defaults:states.map(() => '0'), names:states.map((s) => s.name || s.id)}) : null;
    const headers = ['Health state']; if (probabilities) headers.push('Initial proportion'); if (rewards) headers.push('Annual cost (' + currency(state) + ')', 'Utility');
    const rows = states.map((s, si) => '<tr><th scope="row">' + esc(s.name || s.id) + (s.death ? '<span class="mi-state-note" title="Absorbing death state">Death</span>' : '') + '</th>' + (probabilities ? '<td>' + expression(state, scope.path.concat('states', si, 'initial'), scope.label + ' — ' + s.name + ' initial proportion', {scope, cycle:0, group:g.id, index:si, groupIndex:si}) + '</td>' : '') + (rewards ? '<td>' + expression(state, scope.path.concat('states', si, 'cost'), scope.label + ' — ' + s.name + ' annual state cost', {scope, disabled:!!s.death, min:s.death ? 0 : undefined, max:s.death ? 0 : undefined}) + '</td><td>' + expression(state, scope.path.concat('states', si, 'utility'), scope.label + ' — ' + s.name + ' utility weight', {scope, fallback:s.death ? '0' : '1', disabled:!!s.death, min:s.death ? 0 : undefined, max:s.death ? 0 : undefined}) + '</td>' : '') + '</tr>').join('');
    const title = probabilities && rewards ? 'Health state inputs' : probabilities ? 'Initial distribution' : 'State costs and utilities';
    return section(title + ' · shared', (probabilities ? 'Initial proportions must total 1. ' : '') + (rewards ? 'Annual state costs and utilities are shared across strategies.' + (state.project.settings?.outcome === 'lifeYears' ? ' Life-years use alive time; utilities are retained for QALYs.' : '') : 'Shared across strategies.'), (g ? '<div class="mi-inline-total">' + groupStatus(g) + '</div>' : '') + table(scope.label + ' — shared health state inputs', headers, rows));
  }
  function transitionTables(state, scope) {
    const p = get(state.project, scope.path) || state.project, states = p.states || [];
    let html = '';
    strategiesFor(state, scope).forEach(({strategy,index:si}) => {
      let rows = '';
      states.forEach((from) => {
        const paths = states.map((to) => scope.path.concat('strategies', si, 'transitions', from.id, to.id));
        const g = group(state, {scope, label:scope.label + ' — ' + strategy.name + ' — transitions from ' + from.name, paths, defaults:states.map((to) => from.id === to.id ? 'auto' : '0'), names:states.map((s) => s.name || s.id), deathIndex:from.death ? states.findIndex((s) => s.id === from.id) : null});
        rows += '<tr><th scope="row">' + esc(from.name || from.id) + '</th>' + states.map((to, ti) => '<td>' + expression(state, paths[ti], strategy.name + ' — ' + from.name + ' to ' + to.name + ' transition probability', {scope, group:g.id, index:ti, groupIndex:ti, fallback:from.id === to.id ? 'auto' : '0', disabled:!!from.death}) + '</td>').join('') + '<td>' + groupStatus(g) + '</td></tr>';
      });
      html += (state.selectedStrategyId === 'all' && !scope.path.length ? '<h4 class="mi-strategy-title">' + esc(strategy.name) + '</h4>' : '') + table(strategy.name + ' — transition probabilities per cycle', ['From ↓ / To →'].concat(states.map((s) => s.name || s.id), 'Total'), rows, 'mi-matrix');
    });
    return section('Transition probabilities', 'Each row totals 1. Use <code>auto</code> for a remainder. Values shown are for cycle 1; Run checks all cycles.', html);
  }
  function markovExtras(state, scope) {
    const p = get(state.project, scope.path) || state.project, states = p.states || [];
    let overrides = '', events = '', hasOverrides = false, hasEvents = false;
    const student = state.options.student;
    strategiesFor(state, scope).forEach(({strategy,index:si}) => {
      if (state.selectedStrategyId === 'all' && !scope.path.length) {
        overrides += '<tr class="mi-strategy-row"><th colspan="3" scope="rowgroup">' + esc(strategy.name) + '</th></tr>';
        events += '<tr class="mi-strategy-row"><th colspan="2" scope="rowgroup">' + esc(strategy.name) + '</th></tr>';
      }
      states.forEach((s) => {
        const label = strategy.name + ' — ' + s.name;
        if (own(strategy.stateCosts,s.id) || own(strategy.stateUtilities,s.id)) hasOverrides = true;
        const cost = expression(state, scope.path.concat('strategies', si, 'stateCosts', s.id), label + (student ? ' annual state cost' : ' annual state cost override'), {
          scope, fallback:student ? (s.cost ?? '0') : '', optional:true, disabled:!!s.death,
          min:s.death ? 0 : undefined, max:s.death ? 0 : undefined, placeholder:student ? '' : 'Shared'
        });
        const utility = expression(state, scope.path.concat('strategies', si, 'stateUtilities', s.id), label + (student ? ' utility weight' : ' utility override'), {
          scope, fallback:student ? (s.utility ?? (s.death ? '0' : '1')) : '', optional:true, disabled:!!s.death,
          min:s.death ? 0 : undefined, max:s.death ? 0 : undefined, placeholder:student ? '' : 'Shared'
        });
        overrides += '<tr><th scope="row">' + esc(s.name) + '</th><td>' + cost + '</td><td>' + utility + '</td></tr>';
        states.forEach((to) => {
          const value = strategy.transitionCosts?.[s.id]?.[to.id];
          if (value != null && String(value).trim() && String(value).trim() !== '0') hasEvents = true;
          events += '<tr><th scope="row">' + esc(s.name + ' → ' + to.name) + '</th><td>' + expression(state, scope.path.concat('strategies', si, 'transitionCosts', s.id, to.id), strategy.name + ' — ' + s.name + ' to ' + to.name + ' event cost', {scope, fallback:'0', optional:true}) + '</td></tr>';
        });
      });
    });
    const stateRewards = student
      ? section('State costs and utilities', '', table(scope.label + ' - state costs and utilities', ['State', 'Annual cost (' + currency(state) + ')', 'Utility'], overrides))
      : '<details class="mi-details" data-mi-detail="' + esc(pathKey(scope.path) + '-overrides') + '"' + (hasOverrides ? ' open' : '') + '><summary>Strategy-specific state overrides' + (hasOverrides ? ' · entries present' : '') + '</summary><p class="mi-help">Replaces a shared value for this strategy. Empty uses the shared value; zero is an override.</p>' + table(scope.label + ' — optional state overrides', ['State', 'Annual cost override', 'Utility override'], overrides) + '</details>';
    const eventCosts = '<details class="mi-details" data-mi-detail="' + esc(pathKey(scope.path) + '-events') + '"' + (hasEvents ? ' open' : '') + '><summary>Transition event costs' + (hasEvents ? ' · entries present' : '') + '</summary><p class="mi-help">Paid per transition, including self-transitions, in addition to recurring costs. Discounted at cycle end.</p>' + table(scope.label + ' — transition event costs', ['Transition', 'Event cost (' + currency(state) + ')'], events) + '</details>';
    return stateRewards + eventCosts;
  }
  function markovInputs(state, scope, probabilities, rewards) {
    if (state.options.student) {
      let html = probabilities ? stateTable(state, scope, true, false) + transitionTables(state, scope) : '';
      if (rewards) html += strategyCosts(state, scope, true) + markovExtras(state, scope);
      return html;
    }
    let html = stateTable(state, scope, probabilities, rewards);
    if (probabilities) html += transitionTables(state, scope);
    if (rewards) html += strategyCosts(state, scope, true) + markovExtras(state, scope);
    return html;
  }
  function parameterTable(state, open) {
    if (!(state.project.parameters || []).length) return '';
    const rows = state.project.parameters.map((p, pi) => {
      const base = ['parameters', pi], disabled = !!state.options.embedded && !state.options.allowEmbeddedParameters, numberOptions = {kind:'number', fallback:'', disabled};
      return '<tr><th scope="row"><code>' + esc(p.name) + '</code></th><td>' + field(state, base.concat('value'), p.name + ' base value', numberOptions) + '</td><td>' + field(state, base.concat('low'), p.name + ' sensitivity lower value', Object.assign({}, numberOptions, {optional:true})) + '</td><td>' + field(state, base.concat('high'), p.name + ' sensitivity upper value', Object.assign({}, numberOptions, {optional:true})) + '</td><td>' + field(state, base.concat('distribution'), p.name + ' uncertainty distribution', {kind:'select', fallback:'fixed', disabled, options:[['fixed','Fixed'],['uniform','Uniform'],['beta','Beta'],['gamma','Gamma'],['lognormal','Lognormal']]}) + '</td><td>' + field(state, base.concat('sd'), p.name + ' standard deviation', Object.assign({}, numberOptions, {optional:true, min:0})) + '</td><td>' + field(state, base.concat('notes'), p.name + ' source or notes', {kind:'text', fallback:'', disabled}) + '</td></tr>';
    }).join('');
    return '<details class="mi-details" data-mi-detail="parameters"' + (open ? ' open' : '') + '><summary>Named parameters and uncertainty (' + state.project.parameters.length + ')</summary><p class="mi-help">A named parameter can be used by several branches or states. Editing its base value updates every use without replacing formulas. Ranges and distributions stay unchanged until you edit them.' + (state.options.embedded ? state.options.allowEmbeddedParameters ? ' These parameters are shared with the containing model; changes apply across all its branches.' : ' These definitions are inherited; edit them in the containing model.' : ' Add or rename definitions in the Parameters editor.') + '</p>' + table('Shared parameter definitions', ['Parameter', 'Base value', 'Low', 'High', 'Distribution', 'SD', 'Source / notes'], rows, 'mi-parameters') + '</details>';
  }
  function settingsTable(state, scope, localsOnly) {
    const p = scope.inherited ? scopedProject(state, scope) : state.project, settings = p.settings || {}, rows = [];
    const locked = !!state.options.embedded || scope.inherited;
    function row(key, label, hint, options = {}) {
      const inherited = ['outcome','outcomeLabel','outcomeUnit','currency','cohort','discountCost','discountEffect','wtp'].includes(key);
      const path = (scope.inherited && inherited ? [] : scope.path).concat('settings', key);
      rows.push('<tr><th scope="row" title="' + esc(hint) + '">' + esc(label) + (locked && inherited ? '<span class="mi-state-note">Inherited</span>' : '') + (state.showDetails ? '<small>' + esc(hint) + '</small>' : '') + '</th><td>' + field(state, path, scope.label + ' — ' + label, Object.assign({kind:'number', fallback:settings[key] ?? '', disabled:locked && inherited}, options)) + '</td></tr>');
    }
    if (scope.type === 'markov') {
      row('cycles', 'Number of cycles', 'Whole cycles; time horizon = cycles × years per cycle.', {min:1,max:2000,integer:true,fallback:20});
      row('cycleLength', 'Years per cycle', 'Enter years as a decimal, e.g. 0.25 for a quarter. Each transition row must represent this interval.', {minExclusive:0,fallback:1});
      row('timing', 'State reward timing', 'Start, end, or average occupancy (half-cycle correction).', {kind:'select', fallback:'end', options:[['start','Start of cycle'],['end','End of cycle'],['half','Half-cycle correction']]});
    }
    if (!localsOnly) {
      row('currency', 'Currency / cost unit', 'This label does not convert costs; all inputs must use the same currency and price year.', {kind:'text',fallback:'USD',redraw:true});
      row('cohort', 'Starting cohort size', 'Results per person are also scaled to this cohort.', {minExclusive:0,fallback:1000});
      row('outcome', 'Effectiveness measure', 'Choose the units used to compare strategies.', {kind:'select', fallback:'qalys', redraw:true, options:scope.type === 'tree' && state.project.modelKind !== 'hybrid' && !scopesFor(state.project).length ? [['qalys','QALYs'],['lifeYears','Life-years'],['custom','Custom outcome']] : [['qalys','QALYs'],['lifeYears','Life-years']]});
      if (settings.outcome === 'custom') {
        row('outcomeLabel', 'Custom outcome label', 'For example Expected utility or Cases prevented.', {kind:'text',fallback:'Custom outcome',redraw:true});
        row('outcomeUnit', 'Custom outcome unit', 'The unit in the cost-effectiveness ratio and willingness-to-pay threshold.', {kind:'text',fallback:'outcome unit',redraw:true});
      }
      row('discountCost', 'Annual cost discount (0.03 = 3%)', 'Enter a decimal: 0.03 means 3%.', {min:0,fallback:''});
      row('discountEffect', 'Annual outcome discount (0.03 = 3%)', 'Enter a decimal: 0.03 means 3%.', {min:0,fallback:''});
      if (state.project.type==='tree') row('wtp', 'Willingness to pay (' + currency(state) + '/' + engine().outcomeUnit(state.project) + ')', currency(state) + ' per ' + engine().outcomeUnit(state.project) + '.', {min:0,fallback:0});
    }
    const horizon = scope.type === 'markov' ? '<p class="mi-time-note">Time horizon: <strong>' + computed(state,{kind:'horizon',scope}) + ' years</strong>. Changing years per cycle leaves transition probabilities unchanged. Enter probabilities for the new interval. Annual costs scale with cycle length.</p>' : '';
    return section(localsOnly ? 'Cohort duration and timing' : 'Evaluation settings', scope.inherited ? 'The containing model supplies currency, outcome units, discount rates, cohort size and named parameters. Each cohort keeps its own duration and reward timing.' : scope.type === 'tree' ? 'Tree rewards are discounted at their payoff time. Utility × years is a total at that time; it is not an annual stream.' : '', horizon + table(scope.label + ' — evaluation settings', ['Setting', 'Value'], rows.join(''), 'mi-settings'));
  }
  function groupValues(state, g) {
    const values = [], messages = [], cellErrors = [], autos = [];
    g.paths.forEach((path, i) => {
      const value = read(state, path, g.defaults[i]);
      if (String(value).trim().toLowerCase() === 'auto') {
        if (!g.allowAuto) { values.push(NaN); cellErrors[i] = 'Enter an initial proportion or expression; auto is only for chance branches and transition rows.'; }
        else { autos.push(i); values.push(0); }
      } else {
        try { values.push(evaluate(state, value, g.scope, g.cycle)); }
        catch (error) { values.push(NaN); cellErrors[i] = error.message; }
      }
    });
    if (autos.length > 1) { messages.push('Only one probability in this group can be auto.'); autos.forEach((i) => cellErrors[i] = 'Only one auto complement is allowed.'); }
    else if (autos.length === 1) values[autos[0]] = 1 - values.reduce((sum, n) => sum + n, 0);
    values.forEach((value, i) => {
      if (Number.isFinite(value) && (value < -1e-10 || value > 1 + 1e-10)) cellErrors[i] = 'Probability must be between 0 and 1 (currently ' + fmt(value) + ').';
      if (g.deathIndex != null && Number.isFinite(value) && Math.abs(value - (i === g.deathIndex ? 1 : 0)) > 1e-10) cellErrors[i] = 'A death state must remain in itself with probability 1.';
    });
    const total = values.reduce((sum, value) => sum + value, 0);
    if (!values.length) messages.push('Add outcomes to this event in the structure.');
    cellErrors.forEach((message, i) => { if (message) messages.push((g.names[i] || 'Branch ' + (i + 1)) + ': ' + message); });
    if (Number.isFinite(total) && Math.abs(total - 1) > 1e-10) messages.push('Probabilities total ' + fmt(total) + '; they must total 1.');
    return {values,total,cellErrors,messages,valid:!messages.length};
  }
  function fieldError(state, meta, groups) {
    const value = read(state, meta.path, meta.fallback);
    if (meta.kind === 'select' && meta.path[meta.path.length - 1] === 'payoffMode' && state.project.settings?.outcome === 'custom' && value === 'utility') return 'For a custom outcome, choose direct entry and enter the intended score. Existing utility and duration are retained.';
    if (meta.kind === 'text' || meta.kind === 'select') return '';
    if (meta.optional && String(value).trim() === '') return '';
    if (meta.group) {
      const g = groups.get(meta.group);
      if (g?.cellErrors[meta.groupIndex ?? meta.index]) return g.cellErrors[meta.groupIndex ?? meta.index];
      if (g && !g.valid && g.messages.length) return g.messages[0];
      return '';
    }
    let n;
    try {
      if (meta.kind === 'number') { if (String(value).trim() === '' || value === null) return 'Enter a number.'; n = Number(value); if (!Number.isFinite(n)) return 'Enter a finite number.'; }
      else n = evaluate(state, value, meta.scope, meta.cycle);
      if (meta.min !== undefined && n < meta.min) return 'Value must be at least ' + meta.min + '.';
      if (meta.max !== undefined && n > meta.max) return 'Value must be at most ' + meta.max + '.';
      if (meta.minExclusive !== undefined && n <= meta.minExclusive) return 'Value must be greater than ' + meta.minExclusive + '.';
      if (meta.integer && !Number.isInteger(n)) return 'Enter a whole number.';
      return '';
    } catch (error) { return error.message; }
  }
  function priorValues(state, spec) {
    const scope = rootScope(state.project), settings = state.project.settings || {};
    let cost = evaluate(state, state.project.strategies[spec.strategyIndex]?.initialCost ?? '0', scope, 0), effect = 0, hasEarlierCost = Math.abs(cost) > 1e-12;
    spec.ancestorPaths.forEach((path) => {
      const node = get(state.project, path), time = evaluate(state, node.time ?? '0', scope), rawCost = evaluate(state, node.cost ?? '0', scope);
      cost += rawCost / Math.pow(1 + Number(settings.discountCost || 0), time);
      effect += evaluate(state, node.effect ?? '0', scope) / Math.pow(1 + Number(settings.discountEffect || 0), time);
      if (Math.abs(rawCost) > 1e-12) hasEarlierCost = true;
    });
    return {cost,effect,hasEarlierCost};
  }
  function refreshComputed(state) {
    if (state.container.__modelInputs !== state) return;
    const groups = new Map(), errors = new Set();
    state.groups.forEach((g) => {
      const result = groupValues(state, g); groups.set(g.id, result);
      const target = state.container.querySelector('[data-mi-group="' + g.id + '"]');
      if (target) { target.textContent = 'Σ ' + fmt(result.total) + (result.valid ? ' ✓' : ' — ' + result.messages.join(' ')); target.classList.toggle('mi-invalid', !result.valid); target.classList.toggle('mi-valid', result.valid); }
      result.messages.forEach((message) => errors.add(g.label + ': ' + message));
    });
    state.fields.forEach((meta) => {
      const input = state.container.querySelector('[data-mi-field="' + meta.id + '"]'); if (!input) return;
      const value = stringify(read(state, meta.path, meta.fallback));
      if (input !== global.document.activeElement && input.value !== value) input.value = value;
      const error = fieldError(state, meta, groups);
      input.setAttribute('aria-invalid', error ? 'true' : 'false');
      const message = state.container.querySelector('[data-mi-field-error="' + meta.id + '"]'); if (message) message.textContent = meta.group ? groups.get(meta.group)?.cellErrors[meta.groupIndex ?? meta.index] || '' : error;
      if (error && !meta.group) errors.add(meta.label + ': ' + error);
    });
    state.outputs.forEach((spec) => {
      const target = state.container.querySelector('[data-mi-output="' + spec.id + '"]'); if (!target) return;
      target.removeAttribute('title');
      const derivedError = spec.derived ? target.closest('[data-mi-expression]')?.querySelector('[data-mi-calc-error]') : null;
      if (derivedError) derivedError.textContent = '';
      try {
        let value;
        let message = '';
        if (spec.kind === 'horizon') {
          const settings = get(state.project, spec.scope.path).settings;
          value = Number(settings.cycles) * Number(settings.cycleLength);
        } else if (spec.kind === 'probability') {
          const result = groups.get(spec.group); value = result?.values[spec.index];
          if (spec.derived && result && !result.valid) message = result.cellErrors[spec.index] || result.messages[0];
        }
        else if (spec.kind === 'nodeOutcome') {
          const node = get(state.project, spec.path);
          value = evaluate(state, node.years ?? '1', spec.scope) * (state.project.settings?.outcome === 'lifeYears' ? 1 : evaluate(state, node.utility ?? '1', spec.scope));
        } else if (spec.kind === 'expression') {
          const raw = read(state, spec.path, spec.fallback);
          if (raw === '' && spec.fallback === '') { target.textContent = 'Shared'; target.classList.remove('mi-invalid'); return; }
          value = evaluate(state, raw, spec.scope, spec.cycle);
        } else {
          const prior = priorValues(state, spec);
          if (spec.kind === 'costKind') {
            target.textContent = prior.hasEarlierCost ? 'Additional' : 'Complete'; target.classList.remove('mi-invalid');
            const note = target.closest('[data-mi-prior-cost]'); if (note) note.hidden = !prior.hasEarlierCost;
            return;
          }
          if (spec.kind === 'priorEffect') { const note = target.closest('[data-mi-prior-effect]'); if (note) note.hidden = Math.abs(prior.effect) < 1e-12; }
          value = spec.kind === 'priorCost' ? prior.cost : prior.effect;
        }
        target.textContent = fmt(value); target.classList.toggle('mi-invalid', !Number.isFinite(value) || !!message); if (derivedError) derivedError.textContent=message;
      } catch (error) { target.textContent = spec.kind === 'costKind' ? 'Review earlier costs' : 'Error'; target.title = error.message; target.classList.add('mi-invalid'); if(derivedError)derivedError.textContent=error.message; const note=target.closest('.mi-prior-note'); if(note)note.hidden=false; }
    });
    state.expressions.forEach((spec) => {
      const target = state.container.querySelector('[data-mi-expression="' + spec.id + '"]'); if (!target) return;
      const raw = String(read(state,spec.path,spec.fallback)).trim();
      target.dataset.miValueType = spec.shared ? 'shared' : spec.derived ? 'derived' : raw === '' ? 'empty' : Number.isFinite(Number(raw)) ? 'literal' : 'formula';
    });
    state.disclosures.forEach((spec) => {
      const target = state.container.querySelector('[data-mi-earlier-events="' + spec.id + '"]'); if (!target) return;
      const active = spec.entries.some((entry) => ['cost','effect','time'].some((key) => {
        try { return Math.abs(evaluate(state,read(state,entry.path.concat(key),'0'),rootScope(state.project))) > 1e-12; } catch (_) { return true; }
      }));
      if (active && !spec.active) target.open = true;
      spec.active = active;
      target.querySelector('[data-mi-earlier-summary]').textContent = active ? '· includes nonzero values' : '· all zero';
    });
    if (state.project.type === 'tree' && state.project.settings?.outcome === 'custom') entriesFor(state).filter((entry) => entry.node.type === 'terminal' && entry.node.payoffMode === 'utility').forEach((entry) => errors.add(entry.strategy.name + ' — ' + entry.node.name + ': choose direct outcome entry in details for a custom score.'));
    state.localValidation = {valid:errors.size === 0, errors:[...errors], warnings:[]};
    const summary = state.container.querySelector('[data-mi-summary]');
    if (summary) {
      summary.hidden = !errors.size;
      summary.classList.toggle('mi-invalid', !!errors.size);
      summary.innerHTML = errors.size ? errors.size + ' input ' + (errors.size === 1 ? 'issue needs' : 'issues need') + ' attention. <button type="button" class="mi-issue-jump" data-mi-first-issue>Go to first issue</button>' : '';
    }
  }
  function view(state) {
    const part = state.options.section || 'all', all = part === 'all', probabilities = all || part === 'probabilities', rewards = all || part === 'rewards', settings = all || part === 'settings', p = state.project, scope = rootScope(p);
    state.fields = []; state.outputs = []; state.groups = []; state.expressions = []; state.disclosures = [];
    const strategies = p.strategies || [];
    let html = '<div class="mi-toolbar">' + (strategies.length > 1 && part !== 'settings' ? '<label class="mi-strategy-control" for="mi-' + state.id + '-strategy">Strategy<select id="mi-' + state.id + '-strategy" data-mi-strategy aria-label="Strategy shown in input tables">' + strategies.map((s) => '<option value="' + esc(s.id) + '"' + (state.selectedStrategyId === s.id ? ' selected' : '') + '>' + esc(s.name || s.id) + '</option>').join('') + '<option value="all"' + (state.selectedStrategyId === 'all' ? ' selected' : '') + '>All strategies</option></select></label>' : '<span class="mi-selection-label">' + esc(part === 'settings' ? 'Shared model settings' : strategies[0]?.name || 'Model inputs') + '</span>');
    if (state.options.student) html += '</div>';
    else html += '<label class="mi-details-toggle"><input type="checkbox" data-mi-show-details aria-label="Show formulas and details"' + (state.showDetails ? ' checked' : '') + '>Show formulas and details</label></div><p class="mi-key"><span class="mi-param-marker" aria-hidden="true">p</span> = shared input; edits update every use. ƒ = calculated (read only). Use <strong>Show formulas and details</strong> to edit expressions.</p>';
    html += '<p class="mi-validation-summary" data-mi-summary role="status" aria-live="polite" hidden></p>';
    if (!state.options.student && (probabilities || (p.type === 'tree' && rewards))) html += '<p class="mi-entry-hint">Probability, transition and terminal tables accept a block of numbers copied from a spreadsheet. Start in its top-left input. Enter moves down a column, Shift+Enter moves up.</p>';
    if (p.type === 'tree') { if (probabilities) html += probabilityGroups(state); if (rewards) html += treeRewards(state); }
    else if (probabilities || rewards) html += markovInputs(state, scope, probabilities, rewards);
    scopesFor(p).filter((branch) => state.selectedStrategyId === 'all' || branch.strategyId === state.selectedStrategyId).forEach((branch, bi) => {
      const direct = state.options.student && branch.nodePath.length === 3;
      const label = direct ? p.strategies[branch.nodePath[1]].name : branch.label;
      html += '<details class="mi-details mi-branch" data-mi-detail="branch-' + bi + '"><summary>Cohort inputs: ' + esc(label) + '</summary>' + ((probabilities || rewards) ? markovInputs(state, branch, probabilities, rewards) : '') + (settings ? settingsTable(state, branch, true) : '') + '</details>';
    });
    if (!state.options.student) html += parameterTable(state, part === 'settings');
    if (settings) html += settingsTable(state, scope, false);
    return html;
  }
  function redraw(state, focus) {
    const opened = [...state.container.querySelectorAll('details[open][data-mi-detail]')].map((node) => node.getAttribute('data-mi-detail'));
    state.container.classList.toggle('mi-show-details',state.showDetails);
    state.container.innerHTML = view(state);
    state.container.querySelectorAll('details[data-mi-detail]').forEach((node) => { if (opened.includes(node.getAttribute('data-mi-detail'))) node.open = true; });
    refreshComputed(state);
    if (focus) {
      const target = focus.control ? state.container.querySelector(focus.control) : [...state.container.querySelectorAll('[data-mi-path]')].find((node) => node.getAttribute('data-mi-path') === focus.path);
      if (target) { target.focus({preventScroll:true}); if (target.setSelectionRange && focus.start != null) { try { target.setSelectionRange(focus.start, focus.end); } catch (_) {} } }
    }
  }
  // Only data cells participate. Group headers and merged event labels do not
  // shift spreadsheet columns in the probability table.
  function rowCells(row) {
    return Array.from(row.cells).filter(cell => cell.tagName === 'TD');
  }
  function primaryFields(cell) {
    return [...cell.querySelectorAll('[data-mi-field]')].filter(el => !el.closest('.mi-formula-detail'));
  }
  function entryMessage(table, message, failed) {
    const region = table.closest('.mi-table-scroll');
    let note = region.previousElementSibling;
    if (!note?.classList.contains('mi-entry-message')) {
      note = table.ownerDocument.createElement('p');
      note.className = 'mi-entry-message';
      note.setAttribute('role','status');
      region.before(note);
    }
    note.textContent = message;
    note.classList.toggle('mi-invalid',!!failed);
    note.scrollIntoView?.({block:'nearest'});
  }
  function gridEvents(state) {
    const container = state.container;
    function location(input) {
      const table = input?.closest(entryTables);
      if (!table || !input.matches('input[data-mi-field]') || input.closest('.mi-formula-detail')) return null;
      const cell = input.closest('td'), row = cell.parentElement;
      return {table, rows:[...table.tBodies[0].rows], startRow:row.sectionRowIndex, startColumn:rowCells(row).indexOf(cell)};
    }
    function keyboard(event) {
      if (event.key !== 'Enter' || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
      const pos = location(event.target);
      if (!pos) return;
      event.preventDefault();
      const step = event.shiftKey ? -1 : 1;
      const ownFields = primaryFields(event.target.closest('td'));
      const fieldIndex = ownFields.indexOf(event.target);
      let destination;
      for (let i = pos.startRow + step; i >= 0 && i < pos.rows.length; i += step) {
        const cell = rowCells(pos.rows[i])[pos.startColumn];
        if (!cell) break;
        const fields = primaryFields(cell);
        if (fields.length !== ownFields.length) break;
        if (fields[fieldIndex]?.matches('input:enabled')) {
          destination = {id:fields[fieldIndex].dataset.miField, path:fields[fieldIndex].dataset.miPath};
          break;
        }
      }
      event.target.dispatchEvent(new global.Event('change',{bubbles:true}));
      if (!destination || container.__modelInputs !== state) return;
      const target = [...container.querySelectorAll('[data-mi-field]')].find(el => el.dataset.miField === destination.id && el.dataset.miPath === destination.path);
      if (target) { target.focus(); target.select(); }
    }
    function paste(event) {
      const pos = location(event.target), raw = event.clipboardData?.getData('text/plain');
      if (!pos || !raw || !/[\t\r\n]/.test(raw)) return;
      event.preventDefault();
      const rows = raw.replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n').map(line => line.split('\t'));
      const width = rows[0].length;
      const edits = [];
      try {
        if (rows.some(row => row.length !== width)) throw Error('Copy a rectangular block of values.');
        rows.forEach((row,i) => {
          const dest = pos.rows[pos.startRow + i];
          const cells = dest ? rowCells(dest) : [];
          if (pos.startColumn + width > cells.length) throw Error('The block extends past this table or strategy. Select a smaller block.');
          row.forEach((rawValue,j) => {
            const value = (state.options.student ? rawValue.replace(/^\s*=/, '') : rawValue).trim(), cell = cells[pos.startColumn + j];
            const fields = primaryFields(cell), input = fields[0];
            const description = 'Clipboard row ' + (i+1) + ', column ' + (j+1) + ': ';
            const meta = input && state.fields.find(f => f.id === input.dataset.miField);
            const expression = cell.querySelector('.mi-derived');
            if (fields.length !== 1 || !meta || input.tagName !== 'INPUT' || meta.kind === 'text') {
              throw Error(description + (expression ? 'a calculated expression is protected. Paste into the editable cells separately.' : 'choose a column with one editable number per cell.'));
            }
            const old = read(state,meta.path,meta.fallback);
            const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && Number.isFinite(Number(value));
            const auto = value.toLowerCase() === 'auto' && !!meta.group;
            if (!numeric && !auto) {
              if (!state.options.student || meta.kind !== 'expression' || !value) throw Error(description + 'enter a number' + (meta.group ? ' or auto.' : '.'));
              try {
                const result = evaluate(state, value, meta.scope, meta.cycle);
                if (meta.group && (result < 0 || result > 1)) throw Error('Probability must be between 0 and 1.');
              } catch (error) { throw Error(description + error.message); }
            }
            const same = numeric && String(old).trim() !== '' && Number(old) === Number(value) || String(old).trim() === value;
            if (same) return;
            if (meta.disabled || input.disabled) throw Error(description + 'this input is locked.');
            if (meta.parameterReference) throw Error(description + 'this cell uses shared parameter ' + meta.parameterReference + '. Edit its value individually, or use the p button to give this field a separate value.');
            if (meta.group && numeric && (Number(value) < 0 || Number(value) > 1)) throw Error(description + 'probability must be between 0 and 1.');
            if (meta.min != null && numeric && Number(value) < meta.min) throw Error(description + 'minimum value is ' + meta.min + '.');
            edits.push({path:meta.path, oldValue:old, newValue:meta.kind === 'number' ? Number(value) : auto ? 'auto' : value, label:meta.label});
          });
        });
        if (edits.length) {
          const next = copy(state.project);
          edits.forEach(edit => set(next,edit.path,edit.newValue));
          if (state.options.onChange?.(next,{label:'Paste table values',changes:edits}) === false) throw Error('The model is unavailable for editing.');
          state.project = copy(next);
          // The focused editor normally keeps its text during refresh.
          event.target.value = stringify(get(next,JSON.parse(event.target.dataset.miPath)));
          refreshComputed(state);
        }
        entryMessage(pos.table,edits.length ? 'Pasted ' + edits.length + ' changed ' + (edits.length === 1 ? 'value.' : 'values.') : 'These values already match the table.');
      } catch (error) {
        entryMessage(pos.table,'Paste cancelled. ' + error.message,true);
      }
    }
    function linkAction(event) {
      if (event.target.closest('[data-mi-first-issue]')) {
        const invalid = [...container.querySelectorAll('[aria-invalid=true],.mi-total.mi-invalid,.mi-derived .mi-invalid')].find(el => !el.closest('.mi-formula-detail') || state.showDetails);
        if (invalid) {
          for (let parent = invalid.parentElement; parent && parent !== container; parent = parent.parentElement) {
            if (parent.tagName === 'DETAILS') parent.open = true;
          }
          const target = invalid.disabled || !invalid.matches('input,select') ? invalid.closest('tr')?.querySelector('input:enabled,select:enabled') || invalid : invalid;
          if (!target.matches('input,select,button,[tabindex]')) target.tabIndex = -1;
          target.focus();
          target.scrollIntoView?.({block:'nearest'});
        }
        return;
      }
      const button = event.target.closest('[data-mi-link],[data-mi-detach]');
      if (!button || button.disabled) return;
      const id = button.dataset.miLink || button.dataset.miDetach;
      const spec = state.expressions.find(item => item.id === id);
      if (!spec?.shared) return;
      const wrapper = button.closest('.mi-expression');
      if (button.dataset.miLink) {
        const panel = wrapper.querySelector('.mi-link-info');
        panel.hidden = !panel.hidden;
        button.setAttribute('aria-expanded',String(!panel.hidden));
        return;
      }
      const name = read(state,spec.path,spec.fallback);
      const parameter = state.project.parameters.find(p => p.name === String(name).trim());
      const value = parameter?.value;
      if (value == null || String(value).trim() === '' || !Number.isFinite(Number(value))) {
        entryMessage(button.closest('table'),'Enter a finite base value for ' + name + ' before separating this input.',true);
        return;
      }
      const next = copy(state.project);
      set(next,spec.path,String(value));
      if (state.options.onChange?.(next,{path:spec.path,oldValue:name,newValue:String(value),label:'Use a separate value here'}) === false) return;
      state.project = copy(next);
      redraw(state,{path:pathKey(spec.path)});
    }
    container.addEventListener('keydown',keyboard);
    container.addEventListener('paste',paste);
    container.addEventListener('click',linkAction);
    return () => {
      container.removeEventListener('keydown',keyboard);
      container.removeEventListener('paste',paste);
      container.removeEventListener('click',linkAction);
    };
  }
  function render(project, container, options = {}) {
    if (typeof container === 'string') container = global.document.querySelector(container);
    if (!container) throw new Error('Input tables need a container element.');
    const previous = container.__modelInputs;
    if (previous?.listener) container.removeEventListener('change', previous.listener);
    previous?.removeGridEvents?.();
    const selection = (p, id) => id === 'all' || (p.strategies || []).some((s) => s.id === id) ? id : p.strategies?.[0]?.id || 'all';
    const sameModel = !!previous && previous.project?.id === project.id;
    const state = {id:++serial, project:copy(project), container, options:Object.assign({section:'all',embedded:false}, options), fields:[], groups:[], outputs:[], expressions:[], disclosures:[],
      selectedStrategyId:selection(project, options.selectedStrategyId ?? (sameModel ? previous?.selectedStrategyId : undefined)), showDetails:options.showDetails ?? (sameModel ? previous?.showDetails : false) ?? false};
    container.__modelInputs = state; container.classList.add('model-inputs');
    if (!sameModel) container.replaceChildren();
    function flushActive(exclude) {
      const active = global.document.activeElement;
      if (!active || active === exclude || !container.contains(active) || !active.matches('[data-mi-field]') || active.disabled) return;
      const meta = state.fields.find((f) => f.id === active.getAttribute('data-mi-field'));
      if (meta && active.value !== stringify(read(state,meta.path,meta.fallback))) active.dispatchEvent(new global.Event('change',{bubbles:true}));
    }
    state.listener = (event) => {
      const strategyControl = event.target.closest('[data-mi-strategy]');
      if (strategyControl && container.contains(strategyControl)) {
        event.stopPropagation(); if (strategyControl.disabled) return;
        const chosen = strategyControl.value, old = state.selectedStrategyId;
        flushActive(strategyControl); if (container.__modelInputs !== state) return;
        state.selectedStrategyId = selection(state.project,chosen);
        redraw(state,{control:'[data-mi-strategy]'});
        if (state.selectedStrategyId !== old && state.options.onStrategyChange) {
          try { if (state.options.onStrategyChange(state.selectedStrategyId) === false && container.__modelInputs === state) { state.selectedStrategyId = old; redraw(state,{control:'[data-mi-strategy]'}); } }
          catch (error) { if (container.__modelInputs === state) { state.selectedStrategyId = old; redraw(state,{control:'[data-mi-strategy]'}); const summary=container.querySelector('[data-mi-summary]'); summary.hidden=false; summary.textContent='Strategy selection could not be updated: '+error.message; } }
        }
        return;
      }
      const detailsControl = event.target.closest('[data-mi-show-details]');
      if (detailsControl && container.contains(detailsControl)) {
        event.stopPropagation(); if (detailsControl.disabled) return;
        const chosen = detailsControl.checked;
        flushActive(detailsControl); if (container.__modelInputs !== state) return;
        state.showDetails = chosen; redraw(state,{control:'[data-mi-show-details]'}); return;
      }
      const input = event.target.closest('[data-mi-field]'); if (!input || !container.contains(input)) return;
      event.stopPropagation();
      const meta = state.fields.find((f) => f.id === input.getAttribute('data-mi-field'));
      if (!meta || meta.disabled || input.disabled) return;
      const oldProject = state.project, oldValue = get(oldProject, meta.path);
      const raw = state.options.student && meta.kind === 'expression' ? input.value.replace(/^\s*=/, '').trim() : input.value;
      if (raw !== input.value) input.value = raw;
      const remove = !!meta.optional && !raw.trim();
      const value = meta.kind === 'number' && raw.trim() !== '' && Number.isFinite(Number(raw)) ? Number(raw) : raw;
      if ((remove && oldValue === undefined) || (!remove && oldValue === value)) { refreshComputed(state); return; }
      const next = copy(oldProject), change = {path:meta.path.slice(), oldValue, newValue:remove ? undefined : value, label:meta.label};
      try {
        set(next, meta.path, value, remove); state.project = copy(next);
        const accepted = state.options.onChange ? state.options.onChange(next, change) : undefined;
        if (accepted === false) { state.project = oldProject; input.value = stringify(read(state, meta.path, meta.fallback)); }
        if (container.__modelInputs !== state) return;
        const shape = (value) => {
          const text=String(value ?? '').trim();
          return (state.project.parameters || []).some((p)=>p.name===text) ? 'shared' : text==='' || Number.isFinite(Number(text)) || text.toLowerCase()==='auto' ? 'literal' : 'derived';
        };
        if (meta.redraw || (!state.options.student && meta.kind === 'expression' && (shape(oldValue) !== shape(raw) || shape(raw) === 'shared'))) redraw(state, {path:pathKey(meta.path),start:input.selectionStart,end:input.selectionEnd});
        else refreshComputed(state);
      } catch (error) {
        state.project = oldProject; input.value = stringify(read(state, meta.path, meta.fallback)); refreshComputed(state);
        const summary = container.querySelector('[data-mi-summary]'); if (summary) { summary.textContent = 'This change could not be applied: ' + error.message; summary.hidden=false; summary.classList.add('mi-invalid'); }
      }
    };
    container.addEventListener('change', state.listener);
    state.removeGridEvents = gridEvents(state);
    redraw(state);
    return {
      refresh(nextProject, ui = {}) { if (container.__modelInputs !== state) return; if (nextProject) state.project = copy(nextProject); state.selectedStrategyId=selection(state.project,ui.selectedStrategyId ?? state.selectedStrategyId); if(own(ui,'showDetails'))state.showDetails=!!ui.showDetails; redraw(state); },
      validate() { refreshComputed(state); return copy(state.localValidation); },
      destroy() { container.removeEventListener('change', state.listener); state.removeGridEvents(); if (container.__modelInputs === state) delete container.__modelInputs; }
    };
  }
  function validate(project, options = {}) {
    // Full engine validation is explicit; ordinary edits only refresh the visible cells.
    try { const result = engine().run(project, options); return {valid:!!result.valid, errors:result.errors || [], warnings:result.warnings || []}; }
    catch (error) { return {valid:false, errors:[error.message], warnings:[]}; }
  }
  global.ModelInputs = {render, validate};
})(typeof window !== 'undefined' ? window : globalThis);
