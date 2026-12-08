/* Fresh, editable examples. HIV and migraine use supplied course slides;
   other example values are explicit teaching assumptions. */
(function (global) {
  'use strict';
  const parameter = (name, value, low, high, distribution = 'fixed', sd = '', notes = '') =>
    ({name, value, low, high, distribution, sd, notes});
  const settings = (outcome = 'qalys') => ({cycles: 20, cycleLength: 1, cohort: 1000, currency: 'USD',
    discountCost: 0.03, discountEffect: 0.03, timing: 'end', outcome, wtp: 20000});
  const node = (id, name, type = 'terminal', extra = {}) => Object.assign({id, name, type, prob: '1',
    cost: '0', effect: '0', time: '0', payoffMode: 'direct', utility: '1', years: '1', children: []}, extra);
  const strategy = (id, name, extra = {}) => Object.assign({id, name, initialCost: '0', cycleCost: '0',
    transitions: {}, transitionCosts: {}, stateCosts: {}, stateUtilities: {}}, extra);
  const base = (id, name, type, description) => ({schemaVersion: 1, id, name, type, description,
    settings: settings(), parameters: [], states: [], strategies: [], notes: '', provenance: ''});
  function hiv() {
    const p = base('hiv_markov', 'HIV treatment · checked example', 'markov',
      'Recreates the course HIV model: two years of combination treatment, then monotherapy.');
    p.settings = Object.assign(settings('lifeYears'), {currency: 'GBP', discountCost: 0.06, discountEffect: 0});
    p.parameters = [
      parameter('p_ab', 0.202, 0.18, 0.22), parameter('p_ac', 0.067, 0.05, 0.08), parameter('p_ad', 0.010, 0.008, 0.012),
      parameter('p_bc', 0.407, 0.35, 0.45), parameter('p_bd', 0.012, 0.01, 0.015), parameter('p_cd', 0.250, 0.20, 0.30),
      parameter('rr', 0.509, 0.4072, 0.6108, 'uniform', '', 'PSA range is an illustrative teaching assumption, not an estimate from the slide.'),
      parameter('treatment_cycles', 2, 1, 5, 'fixed', '', 'Combination effect and lamivudine costs apply for this many cycles.'),
      parameter('cost_A', 2756, 2204.8, 3307.2), parameter('cost_B', 3052, 2441.6, 3662.4), parameter('cost_C', 9007, 7205.6, 10808.4),
      parameter('azt_cost', 2278, 1822.4, 2733.6),
      parameter('lam_cost', 2086, 1668.8, 2503.2, 'gamma', 417.2, '20% cost SD is illustrative for the PSA demonstration.')
    ];
    p.states = [
      {id: 'A', name: 'A · CD4 200–500', initial: '1', cost: 'cost_A', utility: '1', death: false},
      {id: 'B', name: 'B · CD4 below 200', initial: '0', cost: 'cost_B', utility: '1', death: false},
      {id: 'C', name: 'C · AIDS', initial: '0', cost: 'cost_C', utility: '1', death: false},
      {id: 'D', name: 'Death', initial: '0', cost: '0', utility: '0', death: true}
    ];
    const matrix = {
      A: {A: 'auto', B: 'p_ab', C: 'p_ac', D: 'p_ad'},
      B: {A: '0', B: 'auto', C: 'p_bc', D: 'p_bd'},
      C: {A: '0', B: '0', C: 'auto', D: 'p_cd'},
      D: {A: '0', B: '0', C: '0', D: '1'}
    };
    const combo = JSON.parse(JSON.stringify(matrix));
    [['A','B'],['A','C'],['A','D'],['B','C'],['B','D'],['C','D']].forEach(([from,to]) =>
      combo[from][to] = matrix[from][to] + ' * if(cycle <= treatment_cycles, rr, 1)');
    p.strategies = [
      strategy('mono', 'Monotherapy', {cycleCost: 'azt_cost', transitions: matrix}),
      strategy('combo', 'Combination strategy', {cycleCost: 'azt_cost + if(cycle <= treatment_cycles, lam_cost, 0)', transitions: combo})
    ];
    p.notes = 'Historical teaching model. Annual probabilities and costs follow the supplied slide; death remains absorbing. Utilities of 1 represent survival rewards, not measured health-state quality of life. The default outcome is life-years. Sensitivity bounds and PSA distributions are illustrative. Transition probabilities stay fixed in the default PSA; only RR and lamivudine cost are sampled.';
    p.provenance = 'Supplied course slide based on Chancellor et al. (1997); additional evaluation settings checked against Briggs Exercise 2.5 reimplementation: https://cran.r-project.org/web/packages/rdecision/vignettes/SM01-HIV.html. Expected base outputs: monotherapy cost 44613.850822 and 7.979172682 LY; combination cost 50553.807559 and 8.925505082 LY; ICER 6276.818521 per LY.';
    return p;
  }
  function hivMonotherapy() {
    const p=hiv();
    p.id='hiv_monotherapy';
    p.name='HIV monotherapy';
    p.description='Follow one HIV cohort on monotherapy over 20 annual cycles.';
    p.strategies=[p.strategies[0]];
    p.parameters=p.parameters.filter(x=>!['rr','treatment_cycles','lam_cost'].includes(x.name));
    p.notes='Historical teaching example. Utilities of 1 represent survival rewards. The outcome is life-years.';
    p.provenance='Supplied course slide based on Chancellor et al. (1997). Monotherapy benchmark: GBP 44,613.85 and 7.979173 life-years per person.';
    return p;
  }
  function treatment() {
    const p = base('treatment_tree', 'Treatment comparison · decision tree', 'tree',
      'Compare current care with a new treatment using success and failure pathways.');
    p.settings = Object.assign(settings('qalys'), {cycles: 1, discountCost: 0, discountEffect: 0});
    p.parameters = [
      parameter('p_success_standard', 0.60, 0.50, 0.70),
      parameter('p_success_new', 0.80, 0.70, 0.90, 'beta', 0.06, 'Illustrative uncertainty.'),
      parameter('cost_standard', 500, 400, 600), parameter('cost_new', 1500, 1200, 1800, 'gamma', 300),
      parameter('cost_failure', 4000, 3000, 5000), parameter('u_success', 0.9, 0.8, 1), parameter('u_failure', 0.5, 0.4, 0.6),
      parameter('years_followup', 1, 0.5, 2)
    ];
    function root(id, success, cost) {
      return node(id, 'Treatment outcome', 'chance', {cost, children: [
        node(id + '_success', 'Treatment succeeds', 'terminal', {prob: success, payoffMode: 'utility', utility: 'u_success', years: 'years_followup'}),
        node(id + '_failure', 'Treatment fails', 'terminal', {prob: 'auto', cost: 'cost_failure', payoffMode: 'utility', utility: 'u_failure', years: 'years_followup'})
      ]});
    }
    p.strategies = [strategy('standard', 'Current treatment', {tree: root('standard_root', 'p_success_standard', 'cost_standard')}),
      strategy('new', 'New treatment', {tree: root('new_root', 'p_success_new', 'cost_new')})];
    p.notes = 'Entirely illustrative input values. Each treatment cost is paid once at the strategy root. Failure incurs additional costs. Utilities apply over the terminal duration. Base outputs: current treatment cost 2100, QALYs 0.74; new treatment cost 2300, QALYs 0.82; ICER 2500 per QALY.';
    p.provenance = 'ModelLab teaching example; not a clinical or economic estimate.';
    return p;
  }
  function migraine() {
    const p = base('migraine_tree', 'Migraine treatment · course example', 'tree',
      'One migraine attack: compare sumatriptan with caffeine/ergotamine through relief, recurrence, emergency care and hospitalisation.');
    p.settings = Object.assign(settings('custom'), {cycles: 1, cohort: 1,
      discountCost: 0, discountEffect: 0, currency: 'Cost units', wtp: 0,
      outcomeLabel: 'Expected utility', outcomeUnit: 'utility unit'});
    const source = 'Value transcribed from the supplied migraine decision-tree slide. No uncertainty estimate is supplied.';
    p.parameters = [
      parameter('p_relief_sumatriptan', 0.558, '', '', 'fixed', '', source),
      parameter('p_relief_caffeine', 0.379, '', '', 'fixed', '', source),
      parameter('p_no_recurrence_sumatriptan', 0.594, '', '', 'fixed', '', source),
      parameter('p_no_recurrence_caffeine', 0.703, '', '', 'fixed', '', source),
      parameter('p_er_after_no_relief', 0.08, '', '', 'fixed', '', source),
      parameter('p_hospital_after_er', 0.002, '', '', 'fixed', '', source),
      parameter('cost_sumatriptan', 16.10, '', '', 'fixed', '', source),
      parameter('cost_sumatriptan_recurrence', 32.20, '', '', 'fixed', '', source),
      parameter('cost_sumatriptan_er', 79.26, '', '', 'fixed', '', source),
      parameter('cost_sumatriptan_hospital', 1172.00, '', '', 'fixed', '', source),
      parameter('cost_caffeine', 1.32, '', '', 'fixed', '', source),
      parameter('cost_caffeine_recurrence', 2.64, '', '', 'fixed', '', source),
      parameter('cost_caffeine_er', 64.45, '', '', 'fixed', '', source),
      parameter('cost_caffeine_hospital', 1157.00, '', '', 'fixed', '', source),
      parameter('utility_no_recurrence', 1.00, '', '', 'fixed', '', 'Per-attack utility score from the slide; no duration is specified, so this is not a QALY payoff.'),
      parameter('utility_recurrence', 0.90, '', '', 'fixed', '', 'Per-attack utility score from the slide.'),
      parameter('utility_no_relief', -0.30, '', '', 'fixed', '', 'Negative utility score in the slide, used for enduring the attack and hospitalisation.'),
      parameter('utility_er_relief', 0.10, '', '', 'fixed', '', 'Per-attack utility score from the slide.')
    ];
    function root(id, suffix, letters) {
      return node(id + '_root', 'Initial response', 'chance', {children: [
        node(id + '_relief', 'Relief', 'chance', {prob: 'p_relief_' + suffix, children: [
          node(id + '_no_recurrence', 'No recurrence', 'terminal', {pathway: letters[0], prob: 'p_no_recurrence_' + suffix,
            cost: 'cost_' + suffix, effect: 'utility_no_recurrence'}),
          node(id + '_recurrence', 'Recurrence', 'terminal', {pathway: letters[1], prob: 'auto',
            cost: 'cost_' + suffix + '_recurrence', effect: 'utility_recurrence'})
        ]}),
        node(id + '_no_relief', 'No relief', 'chance', {prob: 'auto', children: [
          node(id + '_endures', 'Endures attack', 'terminal', {pathway: letters[2], prob: 'auto',
            cost: 'cost_' + suffix, effect: 'utility_no_relief'}),
          node(id + '_er', 'Emergency room', 'chance', {prob: 'p_er_after_no_relief', children: [
            node(id + '_er_relief', 'Relief after emergency care', 'terminal', {pathway: letters[3], prob: 'auto',
              cost: 'cost_' + suffix + '_er', effect: 'utility_er_relief'}),
            node(id + '_hospital', 'Hospitalisation', 'terminal', {pathway: letters[4], prob: 'p_hospital_after_er',
              cost: 'cost_' + suffix + '_hospital', effect: 'utility_no_relief'})
          ]})
        ]})
      ]});
    }
    p.strategies = [
      strategy('sumatriptan', 'Sumatriptan', {tree: root('suma', 'sumatriptan', ['A','B','C','D','E'])}),
      strategy('caffeine_ergotamine', 'Caffeine/ergotamine', {tree: root('caff', 'caffeine', ['F','G','H','I','J'])})
    ];
    p.notes = 'One migraine attack per person. All costs are complete terminal-path costs; initial and intermediate node costs are zero, so costs are not counted twice. The slide labels outcomes as utility but supplies no duration: this model therefore reports expected utility scores, not QALYs or life-years. Negative utility scores are retained. Currency, price year and willingness to pay are not given; the currency label is Cost units and WTP defaults to zero, which makes NMB rank cost alone. Enter a justified threshold per utility unit before interpreting a threshold-based decision. Conditional probabilities are multiplied at full precision; displayed pathway probabilities and weighted totals in the slide contain rounding or inconsistencies. Exact model totals are 22.0580389728 cost units and 0.416860912 utility for sumatriptan, and 4.713437328 cost units and 0.201275956 utility for caffeine/ergotamine. The slide prints total costs 22.06 and 4.73 and utilities 0.41 and 0.20. No uncertainty ranges or distributions were supplied; all inputs remain fixed until the student adds justified uncertainty assumptions.';
    p.provenance = 'User-supplied Migraine decision tree image: conditional branch probabilities, terminal pathway costs A–J and utility scores transcribed directly. No external clinical inputs or inferred duration were added.';
    return p;
  }
  function diagnostic() {
    const p = base('diagnostic_tree', 'Diagnostic testing · decision tree', 'tree',
      'Use prevalence, sensitivity and specificity to evaluate testing and treatment decisions.');
    p.settings = Object.assign(settings('qalys'), {cycles: 1, discountCost: 0, discountEffect: 0});
    p.parameters = [
      parameter('prevalence', 0.20, 0.10, 0.30, 'beta', 0.03), parameter('sensitivity', 0.90, 0.80, 0.98, 'beta', 0.03),
      parameter('specificity', 0.95, 0.85, 0.99, 'beta', 0.015),
      parameter('test_cost', 100, 50, 150), parameter('treatment_cost', 1000, 800, 1200), parameter('untreated_disease_cost', 5000, 4000, 6000),
      parameter('treated_disease_cost', 500, 300, 700), parameter('u_treated', 0.85, 0.75, 0.95),
      parameter('u_untreated', 0.50, 0.40, 0.60), parameter('u_healthy', 1, 0.95, 1), parameter('u_false_positive', 0.95, 0.85, 1)
    ];
    p.strategies = [
      strategy('no_test', 'No testing / no treatment', {tree: node('nt_root', 'Disease status', 'chance', {children: [
        node('nt_disease', 'Disease untreated', 'terminal', {prob: 'prevalence', cost: 'untreated_disease_cost', payoffMode: 'utility', utility: 'u_untreated'}),
        node('nt_healthy', 'No disease', 'terminal', {prob: 'auto', payoffMode: 'utility', utility: 'u_healthy'})
      ]})}),
      strategy('test_treat', 'Test and treat positives', {tree: node('test_root', 'Disease status', 'chance', {cost: 'test_cost', children: [
        node('has_disease', 'Has disease', 'chance', {prob: 'prevalence', children: [
          node('true_positive', 'True positive → treated', 'terminal', {prob: 'sensitivity', cost: 'treatment_cost + treated_disease_cost', payoffMode: 'utility', utility: 'u_treated'}),
          node('false_negative', 'False negative → untreated', 'terminal', {prob: 'auto', cost: 'untreated_disease_cost', payoffMode: 'utility', utility: 'u_untreated'})
        ]}),
        node('no_disease', 'No disease', 'chance', {prob: 'auto', children: [
          node('true_negative', 'True negative', 'terminal', {prob: 'specificity', payoffMode: 'utility', utility: 'u_healthy'}),
          node('false_positive', 'False positive → treated', 'terminal', {prob: 'auto', cost: 'treatment_cost', payoffMode: 'utility', utility: 'u_false_positive'})
        ]})
      ]})})
    ];
    p.notes = 'Illustrative test-and-treat example. Sensitivity and specificity are conditional on disease status; the tree also accounts for prevalence. False positives incur treatment cost and a utility penalty. This one-year example omits sequential tests, adherence and long-term sequelae; students can add branches or build a Markov model for those outcomes.';
    p.provenance = 'ModelLab teaching example; all values and uncertainty assumptions are illustrative.';
    return p;
  }
  function vaccine() {
    const p = base('vaccine_tree', 'Vaccination · direct-effect model', 'tree',
      'A static one-year vaccination comparison with vaccine efficacy, uptake and adverse events.');
    p.settings = Object.assign(settings('qalys'), {cycles: 1, discountCost: 0, discountEffect: 0});
    p.parameters = [
      parameter('infection_risk', 0.10, 0.05, 0.20, 'beta', 0.02),
      parameter('vaccine_efficacy', 0.70, 0.50, 0.90, 'beta', 0.08),
      parameter('uptake', 0.80, 0.60, 1), parameter('vaccine_cost', 50, 25, 100),
      parameter('infection_cost', 1000, 500, 2000), parameter('u_healthy', 1, 0.95, 1), parameter('u_infection', 0.80, 0.65, 0.90),
      parameter('ae_risk', 0.01, 0.001, 0.02), parameter('ae_cost', 100, 50, 200), parameter('ae_qaly_loss', 0.002, 0.001, 0.004)
    ];
    function outcomes(id, risk, extra = {}) {
      return node(id, 'Infection outcome', 'chance', Object.assign({children: [
        node(id + '_infection', 'Infection', 'terminal', {prob: risk, cost: 'infection_cost', payoffMode: 'utility', utility: 'u_infection'}),
        node(id + '_well', 'No infection', 'terminal', {prob: 'auto', payoffMode: 'utility', utility: 'u_healthy'})
      ]}, extra));
    }
    p.strategies = [
      strategy('no_vaccination', 'No vaccination programme', {tree: outcomes('novax_root', 'infection_risk')}),
      strategy('vaccination', 'Vaccination programme', {tree: node('vax_root', 'Vaccine uptake', 'chance', {children: [
        outcomes('vaccinated', 'infection_risk * (1 - vaccine_efficacy)', {prob: 'uptake', cost: 'vaccine_cost + ae_risk * ae_cost', effect: '-ae_risk * ae_qaly_loss'}),
        outcomes('not_vaccinated', 'infection_risk', {prob: 'auto'})
      ]})})
    ];
    p.notes = 'Entirely illustrative static direct-effect model. Vaccination reduces individual infection risk; uptake and expected adverse-event costs/losses are included. It does not estimate transmission, herd protection, changing force of infection or vaccine waning. Outcomes are one-year QALYs.';
    p.provenance = 'ModelLab teaching example; no empirical disease- or vaccine-specific estimates.';
    return p;
  }
  function blankMarkov() {
    const p = base('blank_markov', 'New Markov model', 'markov', 'Start with two living states and an absorbing death state.');
    p.parameters = [parameter('p_progress', 0.10, 0.05, 0.15), parameter('p_death', 0.05, 0.02, 0.08),
      parameter('rr', 0.7, 0.5, 0.9), parameter('intervention_cost', 100, 50, 150)];
    p.states = [{id:'well',name:'Well',initial:'1',cost:'100',utility:'1',death:false},
      {id:'ill',name:'Ill',initial:'0',cost:'1000',utility:'0.6',death:false},
      {id:'dead',name:'Death',initial:'0',cost:'0',utility:'0',death:true}];
    const transitions = {well:{well:'auto',ill:'p_progress',dead:'0'}, ill:{well:'0',ill:'auto',dead:'p_death'}, dead:{well:'0',ill:'0',dead:'1'}};
    const other = JSON.parse(JSON.stringify(transitions)); other.well.ill='p_progress * rr';
    p.strategies = [strategy('comparator','Comparator',{transitions}), strategy('intervention','Intervention',{cycleCost:'intervention_cost',transitions:other})];
    p.notes='Replace the starter values with inputs for your own project. All numbers here are illustrative. Transition probabilities are per cycle; recurring state and strategy costs are annual rates.';
    p.provenance='Blank teaching starter with illustrative placeholders.';
    return p;
  }
  function blankTree() {
    const p = base('blank_tree', 'New decision tree', 'tree', 'Build a custom treatment, diagnostic, prevention or service-delivery pathway.');
    p.settings = Object.assign(settings('qalys'), {cycles:1,discountCost:0,discountEffect:0});
    p.parameters = [parameter('p_success',0.6,0.4,0.8),parameter('new_success',0.8,0.6,0.95)];
    function root(id,prob,cost) { return node(id,'Response to treatment','chance',{cost,children:[
      node(id+'_good','Favourable outcome','terminal',{prob,effect:'1'}),
      node(id+'_poor','Unfavourable outcome','terminal',{prob:'auto',effect:'0.5'})]}); }
    p.strategies=[strategy('comparator','Comparator',{tree:root('base_root','p_success','0')}),
      strategy('intervention','Intervention',{tree:root('new_root','new_success','0')})];
    p.notes='Replace the illustrative starter probabilities and outcomes and add chance, decision or terminal nodes. Starter costs are zero. Branch probabilities are conditional on their parent chance node. Costs and effects at each node are incremental and accumulate down each path.';
    p.provenance='Blank teaching starter with illustrative placeholders.';
    return p;
  }
  function asDecisionMarkov(project) {
    if (!project || project.type !== 'markov' || !Array.isArray(project.strategies) || !project.strategies.length) throw new Error('Choose a Markov model with at least one strategy to create decision branches.');
    const original = JSON.parse(JSON.stringify(project));
    const p = JSON.parse(JSON.stringify(project));
    p.type = 'tree';
    p.modelKind = 'hybrid';
    p.states = [];
    p.strategies = original.strategies.map((s, i) => {
      const embedded = JSON.parse(JSON.stringify(original));
      embedded.id = (original.id || 'model') + '_branch_' + (i + 1);
      embedded.name = s.name + ' · Markov model';
      embedded.parameters = [];
      embedded.strategies = [JSON.parse(JSON.stringify(s))];
      delete embedded.analysis;
      return strategy(s.id, s.name, {tree: node('markov_branch_' + (i + 1), s.name + ' · Markov process', 'markov', {markovModel: embedded})});
    });
    const explanation = 'An initial decision compares the strategies. Each branch runs its own Markov cohort process. Shared parameters and uncertainty belong to the containing decision model; branch cycle counts, cycle lengths and state reward timing remain editable. All entry times and additional tree costs are initially zero, preserving the original Markov results.';
    p.notes = [p.notes || '', explanation].filter(Boolean).join('\n\n');
    return p;
  }
  function blankMarkovSingle() {
    const p = blankMarkov();
    p.id = 'blank_markov_single';
    p.name = 'Standalone Markov model';
    p.description = 'Follow one cohort through health states and calculate costs and outcomes for every cycle.';
    p.strategies = [p.strategies[0]];
    p.strategies[0].name = 'Cohort';
    p.parameters = p.parameters.filter(x => !['rr', 'intervention_cost'].includes(x.name));
    p.notes += ' This standalone model has one cohort. Use Decision tree + Markov to compare treatment strategies.';
    return p;
  }
  function blankHybrid() {
    const p = asDecisionMarkov(blankMarkov());
    p.id = 'blank_hybrid';
    p.name = 'New decision tree + Markov';
    p.description = 'Choose between two options, then follow a separate Markov cohort process in each branch.';
    return p;
  }
  function hivDecisionMarkov() {
    const p = asDecisionMarkov(hiv());
    p.id = 'hiv_decision_markov';
    p.name = 'HIV treatment decision · Markov branches';
    p.description = 'Compare monotherapy with combination treatment at an explicit decision node, with the checked HIV Markov process in each branch.';
    return p;
  }
  function recovery() {
    const p=base('recovery_markov','Recovery after discharge','markov',
      'Follow 1,000 patients through recovery over two annual cycles.');
    Object.assign(p.settings,{cycles:2,discountCost:0,discountEffect:0});
    p.states=[
      {id:'recovering',name:'Recovering',initial:'1',cost:'1000',utility:'0.65',death:false},
      {id:'recovered',name:'Recovered',initial:'0',cost:'200',utility:'0.9',death:false},
      {id:'dead',name:'Death',initial:'0',cost:'0',utility:'0',death:true}
    ];
    p.strategies=[strategy('follow_up','Follow-up care',{transitions:{
      recovering:{recovering:'auto',recovered:'0.25',dead:'0.05'},
      recovered:{recovering:'0',recovered:'auto',dead:'0.02'},
      dead:{recovering:'0',recovered:'0',dead:'1'}
    }})];
    p.notes='Illustrative classroom assumptions. Of the 1,000 people starting in recovery, 250 are recovered after one year and 420 after two years.';
    p.provenance='ModelLab teaching exercise with hypothetical inputs.';
    return p;
  }

  function procedureFollowUp() {
    const p=base('procedure_follow_up','Procedure and follow-up','tree',
      'Compare two procedures. Patients who survive the procedure enter a two-year recovery cohort.');
    p.modelKind='hybrid';
    Object.assign(p.settings,{cycles:2,discountCost:0,discountEffect:0});
    const pathways=[['standard','Standard procedure','0.95','500'],['alternative','Alternative procedure','0.98','750']];
    p.strategies=pathways.map(([id,name,survival,initialCost])=>strategy(id,name,{initialCost,
      tree:node(id+'_event','Procedure outcome','chance',{children:[
        node(id+'_follow_up','Survived procedure','markov',{prob:survival,markovModel:recovery()}),
        node(id+'_death','Died during procedure','terminal',{prob:'auto'})
      ]})
    }));
    p.notes='Illustrative classroom assumptions. The procedure cost applies to everyone. Immediate deaths have no subsequent costs or QALYs. Per 1,000 patients, 950 or 980 enter the same recovery process.';
    p.provenance='ModelLab teaching exercise with hypothetical inputs.';
    return p;
  }
  const constructors = [hiv, migraine, treatment, diagnostic, vaccine, blankMarkov, blankTree, blankMarkovSingle, blankHybrid, hivDecisionMarkov, recovery, procedureFollowUp];
  const all = () => constructors.map((create) => create());
  // Paired numerical models also supply the independent branches of combined examples.
  const list = () => [hivMonotherapy(), ...all().filter(p=>p.type==='tree' || p.strategies.length===1)];
  global.ModelTemplates = {all, list, get: id => id==='hiv_monotherapy' ? hivMonotherapy() : all().find(p=>p.id===id) || null, asDecisionMarkov};
  if (global.ModelEngine) global.ModelEngine.templates = all;
})(typeof window !== 'undefined' ? window : globalThis);
