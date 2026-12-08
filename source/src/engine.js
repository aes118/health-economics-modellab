/* ModelLab numerical engine. Plain JavaScript; no dynamic code execution. */
(function (global) {
  'use strict';
  const EPS = 1e-10;
  const RESERVED = new Set(['cycle', 't', 'dt', 'pi', 'e', '__proto__', 'prototype', 'constructor']);
  const cache = new Map();
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
  const finite = (v) => typeof v === 'number' && Number.isFinite(v);
  const fail = (message) => { throw new Error(message); };
  const near = (a, b, tolerance = EPS) => Math.abs(a - b) <= tolerance;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  const number = (value, label) => {
    if (!(typeof value === 'number' || (typeof value === 'string' && value.trim()))) fail(label + ' must be a number.');
    const n = Number(value);
    if (!Number.isFinite(n)) fail(label + ' must be a finite number.');
    return n;
  };
  function tokens(text) {
    if (text.length > 1000) fail('Expression is too long (maximum 1,000 characters).');
    const out = [];
    let at = 0;
    while (at < text.length) {
      const tail = text.slice(at);
      let m;
      if ((m = /^\s+/.exec(tail))) { at += m[0].length; continue; }
      if ((m = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(tail))) {
        out.push({type: 'number', value: Number(m[0])}); at += m[0].length;
      } else if ((m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(tail))) {
        out.push({type: 'name', value: m[0]}); at += m[0].length;
      } else if ((m = /^(?:<=|>=|==|!=|&&|\|\||[+\-*/^(),<>!?:])/.exec(tail))) {
        out.push({type: m[0], value: m[0]}); at += m[0].length;
      } else fail('Unsupported character near "' + tail.slice(0, 16) + '". Use arithmetic, parameters and listed functions.');
    }
    out.push({type: 'end'});
    return out;
  }
  function parse(text) {
    if (cache.has(text)) return cache.get(text);
    const ts = tokens(text);
    let pos = 0, depth = 0;
    const take = (type) => ts[pos].type === type ? (pos++, true) : false;
    const expect = (type) => { if (!take(type)) fail('Expected "' + type + '" in expression.'); };
    function atom() {
      if (++depth > 100) fail('Expression nesting is too deep.');
      let node;
      if (ts[pos].type === 'number') node = ['number', ts[pos++].value];
      else if (ts[pos].type === 'name') {
        const name = ts[pos++].value;
        if (take('(')) {
          const args = [];
          if (!take(')')) {
            do { args.push(conditional()); } while (take(','));
            expect(')');
          }
          node = ['call', name, args];
        } else node = ['name', name];
      } else if (take('(')) { node = conditional(); expect(')'); }
      else fail('Expected a number, parameter or parenthesis in expression.');
      depth--;
      return node;
    }
    function power() { const left = atom(); return take('^') ? ['binary', '^', left, unary()] : left; }
    function unary() {
      if (take('+')) return unary();
      if (take('-')) return ['unary', '-', unary()];
      if (take('!')) return ['unary', '!', unary()];
      return power();
    }
    function binary(next, allowed) {
      let left = next();
      while (allowed.includes(ts[pos].type)) { const op = ts[pos++].type; left = ['binary', op, left, next()]; }
      return left;
    }
    const multiply = () => binary(unary, ['*', '/']);
    const add = () => binary(multiply, ['+', '-']);
    const compare = () => binary(add, ['<', '<=', '>', '>=', '==', '!=']);
    const and = () => binary(compare, ['&&']);
    const or = () => binary(and, ['||']);
    function conditional() {
      const condition = or();
      if (!take('?')) return condition;
      const yes = conditional(); expect(':');
      return ['conditional', condition, yes, conditional()];
    }
    const ast = conditional();
    if (ts[pos].type !== 'end') fail('Unexpected token "' + ts[pos].value + '" in expression.');
    if (cache.size > 4000) cache.clear();
    cache.set(text, ast);
    return ast;
  }
  function evaluateAst(node, env) {
    const kind = node[0];
    if (kind === 'number') return node[1];
    if (kind === 'name') {
      if (node[1] === 'pi') return Math.PI;
      if (node[1] === 'e') return Math.E;
      if (!own(env, node[1])) fail('Unknown parameter "' + node[1] + '". Add it to Parameters or correct its name.');
      return env[node[1]];
    }
    if (kind === 'unary') { const v = evaluateAst(node[2], env); return node[1] === '-' ? -v : Number(!v); }
    if (kind === 'conditional') return evaluateAst(evaluateAst(node[1], env) ? node[2] : node[3], env);
    if (kind === 'binary') {
      const op = node[1], a = evaluateAst(node[2], env);
      if (op === '&&') return a ? Number(Boolean(evaluateAst(node[3], env))) : 0;
      if (op === '||') return a ? 1 : Number(Boolean(evaluateAst(node[3], env)));
      const b = evaluateAst(node[3], env);
      switch (op) {
        case '+': return a + b; case '-': return a - b; case '*': return a * b;
        case '/': if (b === 0) fail('Division by zero.'); return a / b;
        case '^': return Math.pow(a, b); case '<': return Number(a < b);
        case '<=': return Number(a <= b); case '>': return Number(a > b);
        case '>=': return Number(a >= b); case '==': return Number(a === b);
        case '!=': return Number(a !== b);
      }
    }
    if (kind === 'call') {
      const name = node[1].toLowerCase(), args = node[2];
      if (name === 'if') {
        if (args.length !== 3) fail('if() needs condition, true value and false value.');
        return evaluateAst(evaluateAst(args[0], env) ? args[1] : args[2], env);
      }
      const functions = {min: Math.min, max: Math.max, exp: Math.exp, log: Math.log, ln: Math.log,
        sqrt: Math.sqrt, abs: Math.abs, pow: Math.pow, floor: Math.floor, ceil: Math.ceil, round: Math.round};
      if (!own(functions, name)) fail('Unknown function "' + node[1] + '".');
      const fn = functions[name];
      const count = name === 'pow' ? 2 : ['min', 'max'].includes(name) ? null : 1;
      if ((count !== null && args.length !== count) || !args.length) fail('Wrong number of arguments for ' + name + '().');
      return fn(...args.map((a) => evaluateAst(a, env)));
    }
    fail('Invalid expression.');
  }
  function evaluateExpression(input, environment = {}) {
    if (input === undefined || input === null || input === '') return 0;
    if (typeof input === 'number') { if (!Number.isFinite(input)) fail('Expression value must be finite.'); return input; }
    if (typeof input !== 'string') fail('Expressions must be text or numbers.');
    const text = input.trim();
    if (!text) return 0;
    const result = evaluateAst(parse(text), environment);
    if (!Number.isFinite(result)) fail('Expression does not produce a finite number.');
    return result;
  }
  function expr(text, env, label) {
    try { return evaluateExpression(text, env); }
    catch (error) { fail(label + ': ' + error.message); }
  }
  function outcomeLabel(project) {
    const settings = project && project.settings || {};
    if (settings.outcome === 'qalys') return 'QALYs';
    if (settings.outcome === 'lifeYears') return 'Life-years';
    return String(settings.outcomeLabel || 'Custom outcome');
  }
  function outcomeUnit(project) {
    const settings = project && project.settings || {};
    if (settings.outcome === 'qalys') return 'QALY';
    if (settings.outcome === 'lifeYears') return 'life-year';
    return String(settings.outcomeUnit || 'outcome unit');
  }
  function getSettings(project, options = {}) {
    const settings = Object.assign({cycles: 20, cycleLength: 1, cohort: 1000, currency: 'USD',
      discountCost: 0, discountEffect: 0, timing: 'end', outcome: 'qalys', wtp: 20000}, project.settings || {});
    if (options.wtp !== undefined) settings.wtp = options.wtp;
    const labels = {discountCost:'Annual cost discount', discountEffect:'Annual outcome discount'};
    ['cycles', 'cycleLength', 'cohort', 'discountCost', 'discountEffect', 'wtp'].forEach((k) => settings[k] = number(settings[k], labels[k] || k));
    if (!Number.isInteger(settings.cycles) || settings.cycles < 1 || settings.cycles > 2000) fail('Cycles must be a whole number from 1 to 2,000.');
    if (settings.cycleLength <= 0) fail('Cycle length must be greater than zero.');
    if (settings.cohort <= 0) fail('Cohort size must be greater than zero.');
    if (settings.discountCost < 0 || settings.discountEffect < 0) fail('Discount rates must be nonnegative decimals, for example 0.03.');
    if (settings.wtp < 0) fail('Willingness to pay must be nonnegative.');
    if (!['end', 'start', 'half'].includes(settings.timing)) fail('Reward timing must be start, end or half.');
    if (!['lifeYears', 'qalys', 'custom'].includes(settings.outcome)) fail('Outcome must be lifeYears, qalys or custom.');
    if (settings.outcome === 'custom') {
      if (project.type !== 'tree') fail('Custom outcome units are supported for decision trees. Markov models use QALYs or life-years.');
      if (settings.outcomeLabel !== undefined && typeof settings.outcomeLabel !== 'string') fail('Custom outcome label must be text.');
      if (settings.outcomeUnit !== undefined && typeof settings.outcomeUnit !== 'string') fail('Custom outcome unit must be text.');
      settings.outcomeLabel = (settings.outcomeLabel || 'Custom outcome').trim() || 'Custom outcome';
      settings.outcomeUnit = (settings.outcomeUnit || 'outcome unit').trim() || 'outcome unit';
    }
    return settings;
  }
  function parameters(project, overrides = {}) {
    if (!Array.isArray(project.parameters)) fail('Parameters must be a list.');
    const values = Object.create(null);
    for (const parameter of project.parameters) {
      if (!parameter || typeof parameter.name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(parameter.name)) fail('Parameter names must start with a letter or underscore and use letters, digits and underscores.');
      if (RESERVED.has(parameter.name)) fail('Parameter name "' + parameter.name + '" is reserved.');
      if (own(values, parameter.name)) fail('Duplicate parameter name "' + parameter.name + '".');
      values[parameter.name] = number(own(overrides, parameter.name) ? overrides[parameter.name] : parameter.value, 'Parameter ' + parameter.name);
    }
    for (const key of Object.keys(overrides)) if (!own(values, key)) fail('Override refers to unknown parameter "' + key + '".');
    return values;
  }
  function structural(project) {
    if (!project || typeof project !== 'object' || Array.isArray(project)) fail('Project must be a model object.');
    if (project.schemaVersion !== 1) fail('Unsupported project version. Import a ModelLab version 1 JSON file.');
    if (!['tree', 'markov'].includes(project.type)) fail('Choose a decision tree or Markov model.');
    if (!Array.isArray(project.strategies) || !project.strategies.length) fail('Add at least one strategy.');
    if (project.strategies.length > 100) fail('This browser MVP supports up to 100 strategies per project.');
    const ids = new Set();
    for (const strategy of project.strategies) {
      if (!strategy || typeof strategy.id !== 'string' || !strategy.id || RESERVED.has(strategy.id)) fail('Each strategy needs a valid identifier.');
      if (ids.has(strategy.id)) fail('Strategy identifiers must be unique.');
      ids.add(strategy.id);
    }
    if (project.type === 'markov') {
      if (!Array.isArray(project.states) || !project.states.length) fail('Add at least one health state.');
      if (project.states.length > 100) fail('This browser MVP supports up to 100 health states.');
      const stateIds = new Set();
      for (const state of project.states) {
        if (!state || typeof state.id !== 'string' || !state.id || RESERVED.has(state.id)) fail('Each state needs a valid identifier.');
        if (stateIds.has(state.id)) fail('State identifiers must be unique.');
        if (state.death !== undefined && typeof state.death !== 'boolean') fail('State ' + (state.name || state.id) + ': the death flag must be true or false.');
        stateIds.add(state.id);
      }
      for (const strategy of project.strategies) {
        for (const key of ['transitions', 'transitionCosts', 'stateCosts', 'stateUtilities']) {
          const mapping = strategy[key];
          if (mapping === undefined) continue;
          if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) fail((strategy.name || strategy.id) + ': ' + key + ' must be a mapping of state identifiers.');
          for (const id of Object.keys(mapping)) {
            if (!stateIds.has(id)) fail((strategy.name || strategy.id) + ': ' + key + ' refers to unknown state "' + id + '".');
            if (key === 'transitions' || key === 'transitionCosts') {
              if (!mapping[id] || typeof mapping[id] !== 'object' || Array.isArray(mapping[id])) fail((strategy.name || strategy.id) + ': ' + key + ' row ' + id + ' must be a mapping of destination states.');
              for (const destination of Object.keys(mapping[id])) if (!stateIds.has(destination)) fail((strategy.name || strategy.id) + ': ' + key + ' from ' + id + ' refers to unknown destination "' + destination + '".');
            }
          }
        }
      }
    }
  }
  function probabilityRow(inputs, env, label) {
    const values = [], autos = [];
    inputs.forEach((input, index) => {
      if (typeof input === 'string' && input.trim().toLowerCase() === 'auto') { values.push(0); autos.push(index); }
      else values.push(expr(input, env, label + ', probability ' + (index + 1)));
    });
    if (autos.length > 1) fail(label + ': only one probability can be auto.');
    if (autos.length) values[autos[0]] = 1 - sum(values);
    values.forEach((v, i) => { if (v < -EPS || v > 1 + EPS) fail(label + ': probability ' + (i + 1) + ' is ' + v.toPrecision(6) + ', outside 0–1.'); });
    if (!near(sum(values), 1)) fail(label + ': probabilities sum to ' + sum(values).toPrecision(8) + ', not 1. Use one auto complement or correct the inputs.');
    return values.map((v) => Math.max(0, Math.min(1, v)));
  }
  function addWarning(warnings, text) { if (!warnings.includes(text)) warnings.push(text); }
  function effectiveMarkovProject(parent, node) {
    const prefix = 'Markov branch ' + (node && (node.name || node.id) || 'unnamed');
    if (!parent || parent.type !== 'tree') fail(prefix + ': the containing project must be a decision tree.');
    if (!node || node.type !== 'markov' || !node.markovModel || typeof node.markovModel !== 'object' || Array.isArray(node.markovModel)) fail(prefix + ': add a Markov submodel.');
    const source = node.markovModel;
    if (source.type !== 'markov') fail(prefix + ': the embedded model must be a Markov model.');
    if (!Array.isArray(source.strategies) || source.strategies.length !== 1) fail(prefix + ': each embedded Markov model must contain exactly one strategy. Put competing strategies on separate decision branches.');
    if (parent.settings && parent.settings.outcome === 'custom') fail(prefix + ': embedded Markov models require QALYs or life-years; custom tree outcome units cannot be combined with Markov rewards.');
    const shared = new Map((parent.parameters || []).map(p => [p.name, p]));
    const repeated = new Set();
    const definition = p => JSON.stringify([p.value, p.low ?? '', p.high ?? '', p.distribution || 'fixed', p.sd ?? '']);
    if (source.parameters !== undefined && !Array.isArray(source.parameters)) fail(prefix + ': parameters must be a list.');
    for (const local of source.parameters || []) {
      if (!local || !shared.has(local.name)) fail(prefix + ': define every parameter on the containing decision tree so it is included in sensitivity analysis. Unknown branch parameter ' + (local && local.name || 'unnamed') + '.');
      if (repeated.has(local.name)) fail(prefix + ': duplicate branch parameter ' + local.name + '.');
      repeated.add(local.name);
      if (definition(local) !== definition(shared.get(local.name))) fail(prefix + ': parameter ' + local.name + ' conflicts with its shared definition. Keep one definition on the containing decision tree.');
    }
    const effective = clone(source);
    effective.parameters = clone(parent.parameters || []);
    effective.settings = Object.assign({}, source.settings || {});
    const parentSettings = getSettings(parent);
    for (const key of ['outcome', 'currency', 'discountCost', 'discountEffect', 'wtp', 'cohort']) effective.settings[key] = parentSettings[key];
    delete effective.settings.outcomeLabel;
    delete effective.settings.outcomeUnit;
    structural(effective);
    getSettings(effective);
    return effective;
  }
  function runMarkov(project, strategy, settings, params, warnings) {
    const states = project.states, count = states.length, dt = settings.cycleLength;
    const baseEnv = Object.assign(Object.create(null), params, {cycle: 0, t: 0, dt});
    let population = states.map((state) => expr(state.initial, baseEnv, 'Initial proportion for ' + state.name));
    if (population.some((v) => v < 0 || v > 1) || !near(sum(population), 1)) fail('Initial state proportions must be in 0–1 and sum to 1. Current total: ' + sum(population).toPrecision(7));
    const alive = states.map((state) => state.death ? 0 : 1);
    const label = strategy.name || strategy.id;
    for (const from of states) {
      const row = strategy.transitions?.[from.id];
      const present = row && typeof row === 'object' && !Array.isArray(row)
        ? states.filter(to => own(row, to.id)) : [];
      if ((!present.length || present.every(to => String(row[to.id] ?? '').trim() === '')) && !from.death)
        fail(label + ': enter the missing transition row for ' + from.name + '.');
      if (present.length && present.length < count)
        addWarning(warnings, label + ', transitions from ' + from.name + ': omitted cells use zero, or the remaining probability for an omitted diagonal.');
      for (const to of present) {
        if (row[to.id] == null || String(row[to.id]).trim() === '')
          fail(label + ': enter a transition probability from ' + from.name + ' to ' + to.name + '.');
      }
    }
    const initialCost = expr(strategy.initialCost, baseEnv, label + ' initial cost');
    let cost = initialCost, effect = 0, ly = 0, qalys = 0, rawCost = initialCost, rawLY = 0, rawQ = 0;
    const trace = [], rewards = [], stateDetails = [];
    function pushTrace(cycle, pop) {
      const memberships = Object.create(null);
      states.forEach((state, i) => memberships[state.id] = pop[i]);
      trace.push({cycle, time: cycle * dt, states: memberships, alive: sum(pop.map((v, i) => v * alive[i]))});
    }
    pushTrace(0, population);
    for (let cycle = 1; cycle <= settings.cycles; cycle++) {
      const env = Object.assign(Object.create(null), params, {cycle, t: (cycle - 1) * dt, dt});
      const transition = states.map((from, i) => {
        const row = strategy.transitions && strategy.transitions[from.id] || {};
        return probabilityRow(states.map((to, j) => own(row, to.id) ? row[to.id] : (i === j ? 'auto' : '0')), env,
          label + ', cycle ' + cycle + ', transitions from ' + from.name);
      });
      for (let i = 0; i < count; i++) if (states[i].death) {
        if (!near(transition[i][i], 1) || transition[i].some((v, j) => i !== j && Math.abs(v) > EPS)) fail(label + ', cycle ' + cycle + ': death state ' + states[i].name + ' must remain absorbing.');
      }
      const end = Array(count).fill(0);
      for (let i = 0; i < count; i++) for (let j = 0; j < count; j++) end[j] += population[i] * transition[i][j];
      if (!near(sum(end), 1, 1e-7) || end.some((v) => v < -EPS)) fail('Cohort conservation failed at cycle ' + cycle + '.');
      const weights = population.map((v, i) => settings.timing === 'start' ? v : settings.timing === 'half' ? (v + end[i]) / 2 : end[i]);
      const care = states.map((state) => expr(own(strategy.stateCosts, state.id) ? strategy.stateCosts[state.id] : state.cost, env,
        label + ', cycle ' + cycle + ', cost in ' + state.name));
      const utilities = states.map((state) => expr(own(strategy.stateUtilities, state.id) ? strategy.stateUtilities[state.id] : state.utility, env,
        label + ', cycle ' + cycle + ', utility in ' + state.name));
      states.forEach((state, i) => {
        if (state.death && (!near(care[i], 0) || !near(utilities[i], 0))) fail(label + ': death state ' + state.name + ' must have zero recurring cost and utility. Use transition costs for a one-off death-related cost.');
        if (utilities[i] > 1) addWarning(warnings, 'A state utility exceeds 1. Check the utility scale or document the reason.');
      });
      const drug = expr(strategy.cycleCost, env, label + ', cycle ' + cycle + ', annual strategy cost');
      let transitionCost = 0;
      for (let i = 0; i < count; i++) for (let j = 0; j < count; j++) {
        const row = strategy.transitionCosts && strategy.transitionCosts[states[i].id];
        if (row && own(row, states[j].id)) transitionCost += population[i] * transition[i][j] * expr(row[states[j].id], env,
          label + ', cycle ' + cycle + ', transition cost ' + states[i].name + ' → ' + states[j].name);
      }
      const discountC = Math.pow(1 + settings.discountCost, -cycle * dt);
      const discountE = Math.pow(1 + settings.discountEffect, -cycle * dt);
      const cycleLY = sum(weights.map((v, i) => v * alive[i])) * dt;
      const cycleQ = sum(weights.map((v, i) => v * alive[i] * utilities[i])) * dt;
      const careCost = sum(weights.map((v, i) => v * care[i])) * dt;
      const strategyCost = sum(weights.map((v, i) => v * alive[i])) * drug * dt;
      const cycleCost = (careCost + strategyCost + transitionCost) * discountC;
      const cycleEffect = (settings.outcome === 'lifeYears' ? cycleLY : cycleQ) * discountE;
      cost += cycleCost; effect += cycleEffect; ly += cycleLY * discountE; qalys += cycleQ * discountE;
      rawCost += careCost + strategyCost + transitionCost; rawLY += cycleLY; rawQ += cycleQ;
      rewards.push({cycle, time: cycle * dt, cost: cycleCost, effect: cycleEffect,
        lifeYears: cycleLY * discountE, qalys: cycleQ * discountE, cumulativeCost: cost, cumulativeEffect: effect,
        careCost: careCost * discountC, strategyCost: strategyCost * discountC,
        transitionCost: transitionCost * discountC, undiscountedCost: careCost + strategyCost + transitionCost,
        undiscountedLifeYears: cycleLY, undiscountedQalys: cycleQ});
      states.forEach((state, i) => stateDetails.push({cycle, state: state.id, name: state.name,
        start: population[i], end: end[i], occupancy: weights[i],
        careCost: weights[i] * care[i] * dt * discountC,
        strategyCost: weights[i] * alive[i] * drug * dt * discountC,
        lifeYears: weights[i] * alive[i] * dt * discountE,
        qalys: weights[i] * alive[i] * utilities[i] * dt * discountE}));
      population = end;
      pushTrace(cycle, population);
    }
    return {id: strategy.id, name: label, cost, effect, lifeYears: ly, qalys,
      undiscountedCost: rawCost, undiscountedLifeYears: rawLY, undiscountedQalys: rawQ,
      initialCost, trace, rewards, stateDetails, nodeDetails: [], paths: [], policy: []};
  }
  function runTree(project, strategy, settings, params, warnings, fixedChoices) {
    const label = strategy.name || strategy.id, env = Object.assign(Object.create(null), params, {cycle: 0, t: 0, dt: settings.cycleLength});
    const initialCost = expr(strategy.initialCost, env, label + ' initial cost');
    if (!strategy.tree) fail(label + ': add a tree root.');
    if (strategy.tree.prob !== undefined && !near(expr(strategy.tree.prob, env, label + ' root probability'), 1)) fail(label + ': the strategy root must have probability 1. Probabilities on children define chance branches.');
    const seen = new WeakSet(), identifiers = new Set(), records = new Map(), policy = [], embedded = new Map();
    function rollback(node, depth) {
      if (!node || typeof node !== 'object' || Array.isArray(node)) fail(label + ': invalid tree node.');
      if (seen.has(node)) fail(label + ': a tree cannot contain cycles or shared child objects.');
      seen.add(node);
      if (depth > 150) fail(label + ': this pathway is more than 150 levels deep. Shorten the nested path before running it.');
      if (typeof node.id !== 'string' || !node.id || identifiers.has(node.id)) fail(label + ': every tree node needs a unique identifier.');
      identifiers.add(node.id);
      const name = node.name || node.id, prefix = label + ', node ' + name;
      if (!['chance', 'decision', 'terminal', 'markov'].includes(node.type)) fail(prefix + ': choose chance, decision, terminal or Markov.');
      if (node.type === 'markov' && node.payoffMode === 'utility') fail(prefix + ': a Markov node uses direct additional entry rewards. Set payoff mode to direct; health-state utilities and durations belong inside its Markov model.');
      const time = expr(node.time, env, prefix + ' payoff year');
      if (time < 0) fail(prefix + ': payoff year cannot be negative.');
      const nodeCost = expr(node.cost, env, prefix + ' cost') * Math.pow(1 + settings.discountCost, -time);
      let rawEffect;
      if (node.type === 'terminal' && node.payoffMode === 'utility') {
        if (settings.outcome === 'custom') fail(prefix + ': custom outcomes need a direct payoff in the selected outcome units. Utility × years is reserved for QALYs or life-years.');
        const years = expr(node.years, env, prefix + ' years'), utility = expr(node.utility, env, prefix + ' utility');
        if (years < 0) fail(prefix + ': outcome duration cannot be negative.');
        if (utility > 1) addWarning(warnings, 'A terminal utility exceeds 1. Check the utility scale or document the reason.');
        rawEffect = settings.outcome === 'lifeYears' ? years : utility * years;
      } else rawEffect = expr(node.effect, env, prefix + ' outcome');
      const nodeEffect = rawEffect * Math.pow(1 + settings.discountEffect, -time);
      let cost = nodeCost, effect = nodeEffect, probabilities = [], selectedChild = null;
      if (node.children != null && !Array.isArray(node.children)) fail(prefix + ': children must be a list of branches.');
      const children = node.children || [];
      const leaf = node.type === 'terminal' || node.type === 'markov';
      if (leaf && children.length) fail(prefix + ': terminal and Markov nodes cannot have tree children.');
      if (!leaf && !children.length) fail(prefix + ': add at least one branch.');
      if (node.type === 'chance') {
        const missing = children.find(child => child && (child.prob == null || String(child.prob).trim()===''));
        if (missing) fail(prefix + ': enter the probability for ' + (missing.name || missing.id) + '. Use 0 for an impossible branch or auto for the remainder.');
      }
      if (node.type === 'markov') {
        const model = effectiveMarkovProject(Object.assign({}, project, {settings}), node);
        model.parameters.forEach(parameter => parameter.value = params[parameter.name]);
        const branchSettings = getSettings(model);
        const branchWarnings = [];
        const result = runMarkov(model, model.strategies[0], branchSettings, params, branchWarnings);
        branchWarnings.forEach(message => addWarning(warnings, prefix + ': ' + message));
        if (branchSettings.cycleLength !== 1) addWarning(warnings, prefix + ': transition probabilities apply to the selected cycle length and are not automatically converted.');
        const discountedCost = result.cost * Math.pow(1 + settings.discountCost, -time);
        const discountedEffect = result.effect * Math.pow(1 + settings.discountEffect, -time);
        cost += discountedCost;
        effect += discountedEffect;
        embedded.set(node.id, {nodeId: node.id, nodeName: name, startTime: time,
          model, result, discountedCost, discountedEffect});
        addWarning(warnings, 'Embedded Markov rewards use the containing tree’s outcome units and discount rates. Markov cycle and t formulas restart at branch entry; entry time shifts discounting to the overall analysis start.');
      }
      const childResults = children.map((child) => rollback(child, depth + 1));
      if (node.type === 'chance') {
        probabilities = probabilityRow(children.map((child) => child.prob), env, prefix + ' branches');
        childResults.forEach((child, i) => { cost += probabilities[i] * child.cost; effect += probabilities[i] * child.effect; });
      } else if (node.type === 'decision') {
        let best = 0;
        if (fixedChoices) {
          best = children.findIndex(child => child.id === fixedChoices.get(node.id));
          if (best < 0) fail(prefix + ': the base-case choice is missing from this decision.');
        } else {
          let bestNmb = -Infinity;
          childResults.forEach((child, i) => {
            const nmb = settings.wtp * child.effect - child.cost;
            if (!finite(nmb)) fail(prefix + ': net monetary benefit is not finite. Check costs, effects and willingness to pay.');
            if (nmb > bestNmb + 1e-9) { bestNmb = nmb; best = i; }
          });
        }
        selectedChild = children[best].id;
        probabilities = children.map((_, i) => Number(i === best));
        cost += childResults[best].cost; effect += childResults[best].effect;
        policy.push({nodeId: node.id, nodeName: name, selectedChildId: selectedChild,
          selectedChildName: children[best].name || selectedChild, wtp: settings.wtp});
      }
      const record = {id: node.id, name, type: node.type, nodeCost, nodeEffect, subtreeCost: cost,
        subtreeEffect: effect, selectedChild, reachProbability: 0, time, probabilities};
      records.set(node.id, record);
      return {cost, effect};
    }
    const totals = rollback(strategy.tree, 0), paths = [], embeddedMarkov = [];
    function tracePaths(node, probability, cost, effect, labels) {
      const rec = records.get(node.id);
      rec.reachProbability = probability;
      let nextCost = cost + rec.nodeCost, nextEffect = effect + rec.nodeEffect;
      const names = labels.concat(rec.name);
      if (node.type === 'markov') {
        const entry = embedded.get(node.id);
        nextCost += entry.discountedCost;
        nextEffect += entry.discountedEffect;
        embeddedMarkov.push(Object.assign({}, entry, {path: names.join(' → '), probability,
          weightedCost: probability * entry.discountedCost,
          weightedEffect: probability * entry.discountedEffect}));
      }
      if (node.type === 'terminal' || node.type === 'markov') {
        if (probability > 0) paths.push({nodeId: node.id, pathway: node.pathway === undefined ? '' : String(node.pathway),
          path: names.join(' → '), label: rec.name, probability, cost: nextCost, effect: nextEffect,
          expectedCost: probability * nextCost, expectedEffect: probability * nextEffect});
      } else node.children.forEach((child, i) => tracePaths(child, probability * rec.probabilities[i], nextCost, nextEffect, names));
    }
    tracePaths(strategy.tree, 1, initialCost, 0, []);
    return {id: strategy.id, name: label, cost: totals.cost + initialCost, effect: totals.effect,
      lifeYears: settings.outcome === 'lifeYears' ? totals.effect : null,
      qalys: settings.outcome === 'qalys' ? totals.effect : null, initialCost,
      trace: [], rewards: [], nodeDetails: Array.from(records.values()), paths, policy, embeddedMarkov};
  }
  function ceaTable(results, settings, comparatorId) {
    const comparator = results.find((r) => r.id === comparatorId) || results[0];
    return results.map((result) => {
      const dc = result.cost - comparator.cost, de = result.effect - comparator.effect;
      let status, icer = null;
      if (result.id === comparator.id) status = 'Comparator';
      else if (near(dc, 0, 1e-8) && near(de, 0)) status = 'Equivalent to comparator';
      else if (de >= -EPS && dc <= 1e-8) status = 'Dominates comparator';
      else if (de <= EPS && dc >= -1e-8) status = 'Dominated by comparator';
      else { status = de > 0 ? 'More effective, more costly' : 'Less effective, less costly'; icer = near(de, 0) ? null : dc / de; }
      const dominatedBy = results.filter((other) => other.id !== result.id && other.effect >= result.effect - EPS && other.cost <= result.cost + 1e-8 &&
        (other.effect > result.effect + EPS || other.cost < result.cost - 1e-8)).map((other) => other.id);
      return {id: result.id, name: result.name, cost: result.cost, effect: result.effect,
        deltaCost: result.id === comparator.id ? null : dc, deltaEffect: result.id === comparator.id ? null : de,
        icer, nmb: settings.wtp * result.effect - result.cost, status, dominatedBy,
        averageCostEffect: near(result.effect, 0) ? null : result.cost / result.effect};
    });
  }
  function efficientFrontier(results) {
    const sorted = results.slice().sort((a, b) => a.effect - b.effect || a.cost - b.cost);
    const nondominated = sorted.filter((r) => !results.some((s) => s.id !== r.id && s.effect >= r.effect - EPS && s.cost <= r.cost + 1e-8 && (s.effect > r.effect + EPS || s.cost < r.cost - 1e-8)));
    const unique = [], equivalents = new Map();
    for (const r of nondominated) {
      const point = unique.find(u => near(u.effect, r.effect) && near(u.cost, r.cost, 1e-8));
      if (point) equivalents.get(point.id).push(r.id);
      else { unique.push(r); equivalents.set(r.id, [r.id]); }
    }
    const frontier = [], extendedDominated = [];
    for (const r of unique) {
      while (frontier.length >= 2) {
        const a = frontier[frontier.length - 2], b = frontier[frontier.length - 1];
        const previousSlope = (b.cost - a.cost) / (b.effect - a.effect);
        const nextSlope = (r.cost - b.cost) / (r.effect - b.effect);
        // At equal sequential ICERs all three alternatives tie at the crossing WTP.
        const rounding = 16 * Number.EPSILON * Math.max(Math.abs(previousSlope), Math.abs(nextSlope));
        if (nextSlope >= previousSlope - rounding) break;
        extendedDominated.push(...equivalents.get(frontier.pop().id));
      }
      frontier.push(r);
    }
    return {points: frontier.map((r, i) => ({id: r.id, name: r.name, cost: r.cost, effect: r.effect,
      equivalentIds: equivalents.get(r.id).filter(id => id !== r.id),
      incrementalICER: i ? (r.cost - frontier[i - 1].cost) / (r.effect - frontier[i - 1].effect) : null})), extendedDominated};
  }
  // Only strategy-root cohorts entering at the same fixed time use a shared clock.
  function sharedCohortClock(project) {
    if (project.type !== 'tree' || !project.strategies.length) return false;
    const roots = project.strategies.map(arm => arm.tree);
    const start = Number(roots[0]?.time ?? 0);
    return roots.every(node => node?.type === 'markov' && node.markovModel?.settings &&
      Number.isFinite(start) && Number(node.time ?? 0) === start);
  }
  function setCohortClock(project, values) {
    for (const settings of [project.settings, ...project.strategies.map(arm => arm.tree.markovModel.settings)]) {
      Object.assign(settings, values);
    }
  }
  function run(project, options = {}) {
    const errors = [], warnings = [];
    try {
      structural(project);
      const settings = getSettings(project, options), params = parameters(project, options.parameters || {});
      if (project.strategies.length === 1 && project.type !== 'markov') addWarning(warnings, 'Only one strategy is defined. Add a comparator to calculate incremental cost-effectiveness.');
      if (project.type === 'markov' && settings.cycleLength !== 1) addWarning(warnings, 'Transition probabilities are interpreted per chosen cycle. Annual probabilities are not automatically converted.');
      if (project.type === 'tree') addWarning(warnings, 'Tree outcomes are discounted at each node’s payoff year. Utility × years is treated as a total at that time, not an annual stream.');
      if (settings.outcome === 'custom') {
        addWarning(warnings, 'Custom outcome payoffs use the entered units; they are not interpreted as QALYs or life-years.');
        if (settings.wtp === 0) addWarning(warnings, 'WTP is zero, so net monetary benefit ranks strategies by cost alone. Enter a justified threshold per custom outcome unit if you want a cost-effectiveness decision at a positive threshold.');
      }
      const results = project.strategies.map((strategy) => project.type === 'markov' ? runMarkov(project, strategy, settings, params, warnings) : runTree(project, strategy, settings, params, warnings, options.fixedChoices?.get(strategy.id)));
      if (results.some((r) => !finite(r.cost) || !finite(r.effect))) fail('A model outcome is not finite. Check inputs and horizon.');
      const followUp = results.flatMap(arm => (arm.embeddedMarkov || [])
        .filter(branch => branch.probability > 0)
        .map(branch => ({strategy:arm.name, path:branch.path, entry:branch.startTime,
          end:branch.startTime + branch.result.trace.at(-1).time})));
      const unequalFollowUp = followUp.some(branch => !near(branch.end, followUp[0].end, 1e-8));
      if (unequalFollowUp && sharedCohortClock(project)) {
        fail('The strategies have unequal follow-up: ' + followUp.map(b => b.strategy + ' ends at year ' +
          Number(b.end.toPrecision(9))).join(', ') + '. Align the cohort durations before comparing results.');
      }
      if (unequalFollowUp) addWarning(warnings, 'Cohort branches end at different times. Check entry years and follow-up when interpreting the comparison.');
      const cea = ceaTable(results, settings, options.comparatorId), frontier = efficientFrontier(results);
      if (cea.some((r) => !finite(r.nmb))) fail('Net monetary benefit is not finite. Check costs, effects and willingness to pay.');
      cea.forEach((row) => {
        row.extendedDominated = frontier.extendedDominated.includes(row.id);
        row.equivalentTo = results.filter(other => other.id !== row.id && near(other.effect, row.effect) && near(other.cost, row.cost, 1e-8)).map(other => other.id);
      });
      const best = Math.max(...cea.map((r) => r.nmb));
      return {valid: true, errors, warnings, results, cea, parameters: params, settings, frontier, followUp, unequalFollowUp,
        comparatorId: (results.find((r) => r.id === options.comparatorId) || results[0]).id,
        preferred: cea.filter((r) => near(r.nmb, best, 1e-8)).map((r) => r.id)};
    } catch (error) { errors.push(error.message || String(error)); return {valid: false, errors, warnings, results: [], cea: [], parameters: {}}; }
  }
  function selectPair(project, result, options) {
    const comparator = result.results.find((r) => r.id === options.comparatorId) || result.results[0];
    const target = result.results.find((r) => r.id === options.targetId) || result.results.find((r) => r.id !== comparator.id);
    if (!target || target.id === comparator.id) fail('Choose two different strategies for sensitivity analysis.');
    return {comparator, target};
  }
  function oneway(project, options = {}) {
    const warnings = [], rows = [], curves = [];
    try {
      const base = run(project, options);
      if (!base.valid) fail(base.errors.join(' '));
      const {comparator, target} = selectPair(project, base, options), wtp = base.settings.wtp;
      const baseINMB = wtp * (target.effect - comparator.effect) - (target.cost - comparator.cost);
      const points = Math.max(2, Math.min(101, Math.trunc(number(options.points === undefined ? 21 : options.points, 'Sensitivity points'))));
      const chosen = project.parameters.filter((p) => !options.parameterNames || options.parameterNames.includes(p.name));
      for (const parameter of chosen) {
        const missing = value => value == null || (typeof value === 'string' && !value.trim());
        if (missing(parameter.low) && missing(parameter.high)) continue;
        if (missing(parameter.low) || missing(parameter.high)) fail(parameter.name + ': enter both lower and upper bounds, or clear both to exclude this parameter.');
        const low = number(parameter.low, parameter.name + ' lower bound'), high = number(parameter.high, parameter.name + ' upper bound');
        if (low >= high) fail(parameter.name + ': sensitivity lower bound must be less than the upper bound.');
        const midpoint = base.parameters[parameter.name];
        if (midpoint < low || midpoint > high) addWarning(warnings, parameter.name + ': the base value is outside the selected sensitivity range.');
        let lowResult, highResult, minINMB = Infinity, maxINMB = -Infinity;
        for (let step = 0; step < points; step++) {
          const value = low + (high - low) * step / (points - 1);
          const override = Object.assign({}, options.parameters || {}, {[parameter.name]: value});
          const result = run(project, {parameters: override, wtp, comparatorId: comparator.id});
          if (!result.valid) fail('Sensitivity ' + parameter.name + ' = ' + value.toPrecision(6) + ': ' + result.errors.join(' '));
          const a = result.results.find((r) => r.id === comparator.id), b = result.results.find((r) => r.id === target.id);
          const cost = b.cost - a.cost, effect = b.effect - a.effect, inmb = wtp * effect - cost;
          const item = {parameter: parameter.name, value, cost, effect, inmb};
          curves.push(item);
          minINMB = Math.min(minINMB, inmb);
          maxINMB = Math.max(maxINMB, inmb);
          if (step === 0) lowResult = item;
          if (step === points - 1) highResult = item;
        }
        rows.push({parameter: parameter.name, low, base: midpoint, high,
          lowINMB: lowResult.inmb, highINMB: highResult.inmb, lowCost: lowResult.cost, highCost: highResult.cost,
          lowEffect: lowResult.effect, highEffect: highResult.effect, minINMB, maxINMB, span: maxINMB - minINMB});
      }
      if (!rows.length) fail('Enter low and high bounds for at least one parameter to run one-way sensitivity analysis.');
      rows.sort((a, b) => b.span - a.span);
      return {valid: true, errors: [], warnings, baseINMB, rows, curves, comparatorId: comparator.id, targetId: target.id, wtp};
    } catch (error) { return {valid: false, errors: [error.message], warnings, rows: [], curves: []}; }
  }
  function randomGenerator(seed) {
    let state = seed >>> 0;
    return function () { state += 0x6D2B79F5; let t = state; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function normal(rng) { const a = Math.max(rng(), Number.MIN_VALUE), b = rng(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b); }
  function gamma(shape, scale, rng) {
    if (shape < 1) return gamma(shape + 1, scale, rng) * Math.pow(Math.max(rng(), Number.MIN_VALUE), 1 / shape);
    const d = shape - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (let i = 0; i < 10000; i++) {
      const x = normal(rng), a = 1 + c * x;
      if (a <= 0) continue;
      const v = a * a * a, u = rng();
      if (u < 1 - 0.0331 * x ** 4 || Math.log(Math.max(u, Number.MIN_VALUE)) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v * scale;
    }
    fail('Could not draw a gamma value. Check the specified mean and standard deviation.');
  }
  function sampler(parameter) {
    const name = parameter.name, type = parameter.distribution || 'fixed', mean = number(parameter.value, name + ' mean');
    if (type === 'fixed') return null;
    if (type === 'uniform') {
      const low = number(parameter.low, name + ' lower bound'), high = number(parameter.high, name + ' upper bound');
      if (!(high > low)) fail(name + ': uniform distribution needs high > low.');
      return (rng) => low + (high - low) * rng();
    }
    const sd = number(parameter.sd, name + ' standard deviation');
    if (sd <= 0) fail(name + ': standard deviation must be positive for ' + type + '. Use fixed for no uncertainty.');
    if (type === 'beta') {
      if (!(mean > 0 && mean < 1) || sd * sd >= mean * (1 - mean)) fail(name + ': beta requires mean in (0,1) and SD² < mean × (1−mean).');
      const factor = mean * (1 - mean) / (sd * sd) - 1, a = mean * factor, b = (1 - mean) * factor;
      return (rng) => { const x = gamma(a, 1, rng), y = gamma(b, 1, rng); return x / (x + y); };
    }
    if (type === 'gamma') {
      if (!(mean > 0)) fail(name + ': gamma requires a positive mean.');
      return (rng) => gamma(mean * mean / (sd * sd), sd * sd / mean, rng);
    }
    if (type === 'lognormal') {
      if (!(mean > 0)) fail(name + ': lognormal requires a positive arithmetic mean.');
      const sigma2 = Math.log(1 + sd * sd / (mean * mean)), mu = Math.log(mean) - sigma2 / 2;
      return (rng) => Math.exp(mu + Math.sqrt(sigma2) * normal(rng));
    }
    fail(name + ': unsupported distribution ' + type + '.');
  }
  function hasDecision(node) { return node && (node.type === 'decision' || (node.children || []).some(hasDecision)); }
  function nmbCurve(project, options = {}) {
    try {
      const max = number(options.wtpMax === undefined ? Math.max(50000, Number(project.settings && project.settings.wtp || 0) * 2) : options.wtpMax, 'Maximum WTP');
      if (max <= 0) fail('Maximum WTP must be positive.');
      const points = Math.max(2, Math.min(201, Math.trunc(number(options.points === undefined ? 51 : options.points, 'NMB curve points'))));
      const rows = [], warnings = [];
      for (let i = 0; i < points; i++) {
        const wtp = max * i / (points - 1), result = run(project, {parameters: options.parameters || {}, wtp, comparatorId: options.comparatorId});
        if (!result.valid) fail(result.errors.join(' '));
        const values = Object.create(null);
        result.cea.forEach((r) => values[r.id] = r.nmb);
        rows.push({wtp, values, preferred: result.preferred});
      }
      return {valid: true, errors: [], warnings, rows};
    } catch (error) { return {valid: false, errors: [error.message], warnings: [], rows: []}; }
  }
  async function psa(project, options = {}) {
    const warnings = [];
    let completedDraws = 0, invalidDraw = null, activeSeed;
    try {
      const base = run(project, options);
      if (!base.valid) fail(base.errors.join(' '));
      const {comparator, target} = selectPair(project, base, options);
      const iterations = number(options.iterations === undefined ? 1000 : options.iterations, 'PSA iterations');
      if (!Number.isInteger(iterations) || iterations < 10 || iterations > 10000) fail('PSA iterations must be a whole number from 10 to 10,000.');
      const seed = number(options.seed === undefined ? 12345 : options.seed, 'Random seed');
      if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) fail('Use a whole-number random seed from 0 to 4,294,967,295.');
      activeSeed = seed;
      const maxWtp = number(options.wtpMax === undefined ? Math.max(50000, base.settings.wtp * 2) : options.wtpMax, 'Maximum WTP');
      if (maxWtp <= 0) fail('Maximum WTP must be positive.');
      const uncertain = project.parameters.map((p) => ({name: p.name, draw: sampler(p)})).filter((p) => p.draw);
      if (!uncertain.length) fail('Select an uncertainty distribution for at least one parameter before running PSA.');
      const rng = randomGenerator(seed), draws = [], grid = Array.from({length: 51}, (_, i) => maxWtp * i / 50);
      const counts = grid.map(() => Object.fromEntries(project.strategies.map((s) => [s.id, 0])));
      const hasDecisions = project.type === 'tree' && project.strategies.some((s) => hasDecision(s.tree));
      const requestedMode = options.policyMode ?? 'reoptimize';
      if (!['fixed-base', 'reoptimize'].includes(requestedMode)) fail('Choose a supported method for internal decisions in PSA.');
      const policyMode = hasDecisions ? requestedMode : null;
      const optimize = policyMode === 'reoptimize';
      let fixedChoices, fixedPolicy = [];
      if (policyMode === 'fixed-base') {
        fixedChoices = new Map();
        for (const strategy of base.results) {
          fixedChoices.set(strategy.id, new Map(strategy.policy.map(choice => [choice.nodeId, choice.selectedChildId])));
          fixedPolicy.push(...strategy.policy.map(choice => ({strategyId: strategy.id, ...choice})));
        }
        addWarning(warnings, 'Internal decisions use the choices selected at base-case values and the selected WTP. These choices stay fixed across every draw and every threshold on the acceptability curve.');
      }
      if (optimize) addWarning(warnings, 'Internal decisions are re-optimized for every sampled set of parameter values and each WTP on the acceptability curve. This assumes those values are known when choosing the internal branches. The scatterplot uses the selected WTP.');
      addWarning(warnings, 'PSA results reflect the entered distributions and independence assumptions. They are not evidence about uncertainty unless those inputs are supported.');
      const cancelled = () => ({valid: false, cancelled: true, errors: ['PSA cancelled.'], warnings, draws: [], ceac: [], iterations: completedDraws, completedDraws, seed});
      let lastYield = Date.now();
      for (let iteration = 0; iteration < iterations; iteration++) {
        if (options.shouldCancel && options.shouldCancel()) return cancelled();
        const overrides = Object.assign(Object.create(null), options.parameters || {});
        invalidDraw = {number: iteration + 1, parameters: overrides};
        uncertain.forEach((p) => overrides[p.name] = p.draw(rng));
        const result = run(project, {parameters: overrides, wtp: base.settings.wtp, comparatorId: comparator.id, fixedChoices});
        if (!result.valid) fail('PSA draw ' + (iteration + 1) + ' produced an invalid model: ' + result.errors.join(' ') + ' Adjust the distributions or parameterize probabilities jointly; invalid draws are not silently discarded.');
        const a = result.results.find((r) => r.id === comparator.id), b = result.results.find((r) => r.id === target.id);
        const dc = b.cost - a.cost, de = b.effect - a.effect, byStrategy = Object.create(null);
        result.results.forEach((r) => byStrategy[r.id] = {cost: r.cost, effect: r.effect});
        draws.push({cost: dc, effect: de, inmb: base.settings.wtp * de - dc, byStrategy, parameters: overrides});
        for (let i = 0; i < grid.length; i++) {
          const wtp = grid[i];
          let candidates = result.results;
          if (optimize && wtp !== base.settings.wtp) {
            if (Date.now() - lastYield >= 60) {
              await new Promise(resolve => setTimeout(resolve, 0));
              lastYield = Date.now();
              if (options.shouldCancel && options.shouldCancel()) return cancelled();
            }
            const optimized = run(project, {parameters: overrides, wtp, comparatorId: comparator.id});
            if (!optimized.valid) fail('PSA draw ' + (iteration + 1) + ', WTP ' + wtp + ': ' + optimized.errors.join(' '));
            candidates = optimized.results;
          }
          const nmbs = candidates.map((r) => wtp * r.effect - r.cost), best = Math.max(...nmbs);
          if (nmbs.some((nmb) => !finite(nmb))) fail('PSA net monetary benefit is not finite. Check costs, effects and willingness to pay.');
          const winners = candidates.filter((_, j) => near(nmbs[j], best, 1e-8));
          winners.forEach((r) => counts[i][r.id] += 1 / winners.length);
        }
        completedDraws = iteration + 1;
        invalidDraw = null;
        if (completedDraws % 25 === 0 || completedDraws === iterations || Date.now() - lastYield >= 60) {
          if (options.onProgress) options.onProgress((iteration + 1) / iterations, iteration + 1, iterations);
          await new Promise((resolve) => setTimeout(resolve, 0));
          lastYield = Date.now();
        }
      }
      const ceac = grid.map((wtp, i) => ({wtp, probabilities: Object.fromEntries(Object.entries(counts[i]).map(([id, count]) => [id, count / iterations]))}));
      return {valid: true, errors: [], warnings, draws, ceac, iterations, completedDraws, seed, policyMode, policyWtp: base.settings.wtp, fixedPolicy,
        comparatorId: comparator.id, targetId: target.id, wtp: base.settings.wtp, uncertainParameters: uncertain.map((p) => p.name)};
    } catch (error) { return {valid: false, errors: [error.message], warnings, draws: [], ceac: [], iterations: 0, completedDraws, seed: activeSeed, invalidDraw}; }
  }
  global.ModelEngine = {run, oneway, psa, nmbCurve, evaluateExpression, outcomeLabel, outcomeUnit, effectiveMarkovProject, sharedCohortClock, setCohortClock,
    validate: (project) => { const r = run(project); return {valid: r.valid, errors: r.errors, warnings: r.warnings}; },
    templates: () => global.ModelTemplates ? global.ModelTemplates.all() : [],
    version: '1.3.0', clone};
})(typeof window !== 'undefined' ? window : globalThis);
