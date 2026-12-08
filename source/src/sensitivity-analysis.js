/* Classroom one-way analyses and named comparisons use the same model runner as Results. */
(function (global) {
  'use strict';

  function number(value, label) {
    if ((typeof value !== 'number' && typeof value !== 'string') ||
        String(value).trim() === '' || !Number.isFinite(Number(value))) {
      throw new Error('Enter a number for ' + label + '.');
    }
    return Number(value);
  }

  function summarize(run, targetId, comparatorId) {
    const strategies = run.results.map(({id, name, cost, effect}) => ({id, name, cost, effect}));
    const target = strategies.find(arm => arm.id === targetId);
    const comparator = strategies.find(arm => arm.id === comparatorId);
    const deltaCost = comparator ? target.cost - comparator.cost : null;
    const deltaEffect = comparator ? target.effect - comparator.effect : null;
    const wtp = run.settings.wtp;
    const inmb = comparator && wtp > 0 ? wtp * deltaEffect - deltaCost : null;
    return {strategies, targetId, comparatorId, cost:target.cost, effect:target.effect,
      deltaCost, deltaEffect, inmb, wtp};
  }

  function start(project, options) {
    const run = global.ModelEngine.run(project);
    if (!run.valid) throw new Error('Base case: ' + run.errors.join(' '));
    const arms = run.results;
    const comparatorId = arms.length > 1 ? (options.comparatorId ?? arms[0].id) : null;
    const targetId = arms.length === 1 ? arms[0].id :
      (options.targetId ?? arms.find(arm => arm.id !== comparatorId)?.id);
    if (!arms.some(arm => arm.id === targetId) ||
        (arms.length > 1 && (!arms.some(arm => arm.id === comparatorId) || comparatorId === targetId))) {
      throw new Error('Choose two different strategies from the current model for this comparison.');
    }
    const fields = new Map(global.ModelSensitivityInputs.catalog(project).map(field => [field.key, field]));
    return {project, fields, targetId, comparatorId, base:summarize(run, targetId, comparatorId),
      warnings:run.warnings};
  }

  function input(fields, spec) {
    const field = fields.get(spec?.key);
    if (!field) {
      throw new Error('“' + (spec?.label || 'Saved input') +
        '” is no longer an editable input in this model. Select a current input.');
    }
    if (spec.unit != null && spec.unit !== field.unit) {
      throw new Error('The units for ' + field.label + ' have changed. Re-enter its values in the current units.');
    }
    return field;
  }

  function evaluate(context, changes) {
    const updated = global.ModelSensitivityInputs.apply(context.project, changes);
    const run = global.ModelEngine.run(updated);
    if (!run.valid) throw new Error(run.errors.join(' '));
    return {result:summarize(run, context.targetId, context.comparatorId), warnings:run.warnings};
  }

  function grid(low, high, field) {
    const values = new Set([low, high]);
    if (field.base >= low && field.base <= high) values.add(field.base);
    for (let i = 1; i < 20; i++) {
      const value = low * (1 - i / 20) + high * (i / 20);
      values.add(field.integer ? Math.round(value) : Number(value.toPrecision(15)));
    }
    return [...values].filter(value => value >= low && value <= high).sort((a, b) => a - b);
  }

  function oneWay(project, ranges, options = {}) {
    const warnings = new Set();
    try {
      const ctx = start(project, options);
      ctx.warnings.forEach(message => warnings.add(message));
      const metric = options.metric ?? (ctx.comparatorId === null ? 'cost' : 'deltaCost');
      if (!['cost','effect','deltaCost','deltaEffect','inmb'].includes(metric) || ctx.base[metric] === null) {
        throw new Error('Choose an available measure for this model and willingness to pay.');
      }
      if (!Array.isArray(ranges) || !ranges.length) throw new Error('Add an input and its low and high values.');
      const seen = new Set();
      const rows = ranges.map(range => {
        const field = input(ctx.fields, range);
        if (seen.has(field.key)) throw new Error(field.label + ' is listed twice. Enter one range per input.');
        seen.add(field.key);
        const low = number(range.low, field.label + ' lower bound');
        const high = number(range.high, field.label + ' upper bound');
        if (low >= high) throw new Error(field.label + ': the low value must be less than the high value.');
        if (field.integer && (!Number.isInteger(low) || !Number.isInteger(high))) {
          throw new Error(field.label + ': use whole numbers for both ends of the range.');
        }
        if (field.base < low || field.base > high) warnings.add(field.label + ': the base value is outside the tested range.');
        const samples = grid(low, high, field).map(value => {
          if (value === field.base) return {value, result:ctx.base};
          try {
            const run = evaluate(ctx, [{key:field.key, value}]);
            run.warnings.forEach(message => warnings.add(message));
            return {value, result:run.result};
          } catch (error) {
            throw new Error(field.label + ' at ' + value + (field.unit ? ' ' + field.unit : '') + ': ' + error.message);
          }
        });
        const values = samples.map(sample => sample.result[metric]);
        const min = Math.min(...values), max = Math.max(...values);
        return {key:field.key, label:field.label, unit:field.unit, low, base:field.base, high,
          lowResult:samples[0].result, highResult:samples[samples.length-1].result,
          min, max, span:max-min, samples};
      });
      rows.sort((a, b) => b.span - a.span);
      return {valid:true, errors:[], warnings:[...warnings], base:ctx.base, metric, rows};
    } catch (error) {
      return {valid:false, errors:[error.message], warnings:[...warnings], base:null, rows:[]};
    }
  }

  function compareScenarios(project, scenarios, options = {}) {
    try {
      const ctx = start(project, options);
      if (!Array.isArray(scenarios)) throw new Error('The saved scenario list cannot be read.');
      const rows = scenarios.map(scenario => {
        const id = scenario?.id, name = scenario?.name;
        try {
          if (!Array.isArray(scenario?.overrides) || !scenario.overrides.length) {
            throw new Error('Add at least one changed input to this scenario.');
          }
          const seen = new Set();
          const overrides = scenario.overrides.map(spec => {
            const field = input(ctx.fields, spec);
            if (seen.has(field.key)) throw new Error(field.label + ' is listed twice.');
            seen.add(field.key);
            return {key:field.key, label:field.label, unit:field.unit, group:field.group,
              base:field.base, value:number(spec.value, field.label)};
          });
          const run = evaluate(ctx, overrides);
          return {id, name, overrides, valid:true, errors:[], warnings:run.warnings, result:run.result};
        } catch (error) {
          return {id, name, overrides:Array.isArray(scenario?.overrides) ? scenario.overrides : [],
            valid:false, errors:[error.message], warnings:[], result:null};
        }
      });
      return {valid:true, errors:[], warnings:ctx.warnings, base:ctx.base, rows};
    } catch (error) {
      return {valid:false, errors:[error.message], warnings:[], base:null, rows:[]};
    }
  }

  global.ModelSensitivityAnalysis = {oneWay, compareScenarios};
})(typeof window === 'undefined' ? globalThis : window);
