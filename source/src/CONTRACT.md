# Health Economics ModelLab MVP contract

Single offline HTML with inline plain JavaScript/CSS/SVG. No external runtime
dependencies; ExcelJS/PptxGenJS bundles are included. No CDNs, network, eval or
Function constructor. Namespace APIs on window.

The simple editor shares cycle count and length across strategy-root cohorts with
the same fixed entry year. A comparison of these arms requires equal end dates.
Other cohorts keep their own clocks. Excel input workbook format 2 exposes the
applicable duration settings and reads format 1 as well. A chance child missing
its probability is an incomplete input. The strategy root retains probability 1.

## Project JSON schema v1

```
{
 schemaVersion:1, name, description, type:'markov'|'tree',
 settings:{cycles:20, cycleLength:1, cohort:1000, currency:'USD',
   discountCost:.06, discountEffect:0, timing:'end'|'start'|'half',
   outcome:'lifeYears'|'qalys'|'custom', outcomeLabel:'Expected utility',
   outcomeUnit:'utility unit', wtp:20000},
 parameters:[{name:'rr',value:.509,low:.4,high:.6,distribution:'fixed'|'uniform'|'beta'|'gamma'|'lognormal',sd:.05,notes:''}],
 states:[{id:'A',name:'State A',initial:'1',cost:'2756',utility:'1',death:false}],
 strategies:[{
   id:'mono',name:'Monotherapy',initialCost:'0',cycleCost:'2278',
   transitions:{A:{A:'auto',B:'p_ab',C:'0.067',D:'0.010'}},
   transitionCosts:{A:{D:'0'}},
   stateCosts:{},stateUtilities:{},
   tree:{id:'n1',type:'chance'|'decision'|'terminal'|'markov',name:'Event',prob:'1',
      cost:'0',effect:'0',time:'0',payoffMode:'direct'|'utility',utility:'1',years:'1',
      pathway:'A',children:[]}
 }],
 notes:'',provenance:''
}
```

The default currency for new models is USD. Explicit saved currencies are
preserved, and changing the label never converts costs. The historical HIV
template uses GBP; the supplied migraine template uses unspecified Cost units.

Optional `modelKind:'hybrid'` is a UI flag for the Decision tree + Markov builder.
It leaves `type:'tree'` and schemaVersion 1 unchanged. Older trees containing a
Markov node are recognized as combined models without requiring the flag. Plain
decision-tree creation and editing expose decision, chance and terminal nodes.
Version 0.6 displays Decision tree, Markov model and Decision tree + Markov as
three equal primary choices. Ordinary trees have no Markov insertion/conversion
control; older combined imports retain their node types and editing capability.

Input tables edit the existing model paths and preserve strategy and state IDs.
In the student editor, changing a transition edits that cell's expression in
the selected strategy. A saved expression referencing a named parameter still
uses that parameter until the student edits the cell. Editing the shared
parameter definition in the full editor updates every reference. Strategy
cost and utility edits target the selected strategy's effective inputs.
The strategy filter is view state, not an analytical assumption or saved model
mutation. Shared parameters/state rewards/settings remain global when one
strategy is selected. Compact mode changes presentation only; formula details,
utility-duration payoffs and earlier/entry rewards preserve their semantics.

Expression strings use parameters, + - * / ^, parentheses, comparisons,
`if(condition, a, b)`, min/max/exp/log/sqrt/abs/pow. Markov expressions can use
`cycle` (1-based) and `t` (elapsed years at cycle start). No arbitrary JavaScript.
`auto` is the complement in a transition row or chance-node siblings: max one.
Parameters are numeric values; expressions reference them rather than duplicating
numbers. A parameter's uncertainty settings are explicit user assumptions.

Markov transition probabilities are per chosen cycle, never silently converted.
Student models may include an optional `settings.studentCycleUnit` of
`years`, `months` or `weeks`. The calculation engine continues to read
`cycleLength` in years. The editor uses 52 weeks or 12 months per model
year. Changing the duration does not transform any transition probabilities.
State and strategy cycle costs are annual rates, multiplied by cycleLength;
cycleCost is paid only while alive. initialCost is one-off at time zero.
State utility * alive occupancy * cycleLength yields QALYs; LY uses alive=1.
State costs/utilities can be overridden per strategy via stateCosts/stateUtilities.
Transition costs are one-off event costs: start occupancy * P * cost, not multiplied
by cycleLength or half-cycle corrected. Discount all cycle rewards at cycle end.
Death must absorb, with zero recurring state cost/utility. Other absorbing states
allowed. Initial fractions sum1. time-dependent probabilities validated each cycle.

Trees: each node's cost and direct effect are accumulated on the path and discounted
at node.time (years). Terminal payoffMode utility means effect = utility*years for
QALYs, or years for lifeYears, discounted as one total at payoff time. This timing
approximation is stated in UI. Decision nodes select highest NMB at current WTP;
chance nodes use child.prob summing1. Separate strategy roots are the outer choices.
Tree roots have prob1. No cycles or shared child objects in trees.

Custom outcomes are supported for trees only and require explicit outcomeLabel
and outcomeUnit. Terminals use direct payoffs; changing outcome conventions does
not convert existing numerical values. An attack-level utility score without a
duration is not a QALY. Negative scores are allowed. Custom results have null
lifeYears and qalys. Optional terminal pathway labels identify contribution rows.

## Engine API (window.ModelEngine)

run(project, options={parameters:{name:value},wtp,comparatorId}) ->
{valid,errors:[string],warnings:[string],results:[
 {id,name,cost,effect,lifeYears,qalys,trace:[
  {cycle:0,time:0,states:{A:proportion},alive:proportion}],
  rewards:[{cycle,time,cost,effect,lifeYears,qalys,cumulativeCost,cumulativeEffect}],
  nodeDetails:[], paths:[],policy:[]}
],cea:[{id,name,cost,effect,deltaCost,deltaEffect,icer,nmb,status}],parameters:{}}
Important: cea deltas are against selected comparator (default first); efficient
frontier (including extended dominance) optional extra field, never false labels.

oneway(project,{comparatorId,targetId,parameterNames?,points:21,wtp}) ->
{valid,errors,warnings,baseINMB,rows:[{parameter,low,base,high,lowINMB,highINMB,
 lowCost,highCost,lowEffect,highEffect,span}],curves:[{parameter,value,cost,effect,inmb}]}
cost/effect in sensitivity curves are target minus comparator.

psa(project,{iterations:1000,seed:12345,comparatorId,targetId,wtpMax,policyMode?,onProgress?,shouldCancel?})
 -> Promise<{valid,errors,warnings,draws:[{cost,effect,inmb,byStrategy:{id:{cost,effect}}}],
 ceac:[{wtp,probabilities:{id:number}}],iterations,seed}>
PSA samples each parameter once per draw and shares across strategies, ranking by
NMB; ties split. Every sampled transition/tree probability must be valid. Do not
silently normalize/reject invalid input draws to disguise invalid specifications.
Return clear failure if user distributions produce invalid probabilities.

### Internal decisions in PSA (release 0.7)

An internal decision is a decision node *within* an outer strategy. The student
can choose between two evaluation methods when a tree contains such nodes.

* `policyMode:'reoptimize'` retains the v0.6 method and is the default when no
  mode is supplied. Each draw chooses internal branches using that draw's
  parameter values. The branch may also change with the willingness-to-pay
  threshold used for each CEAC point. The scatterplot uses the selected WTP.
* `policyMode:'fixed-base'` records the internal branches selected using the
  model's base inputs at the selected WTP. Every draw and every CEAC threshold
  evaluates that same policy. Branch identifiers are scoped to their strategy.
  Conditional decisions can still differ between different positions in the tree.
  All branches are validated, including branches with zero reach.

In both modes, at each CEAC threshold the outer strategies compete on that draw's
net monetary benefit. Ties split equally. A policy selected at base inputs is a
specific, reproducible policy. With nonlinear payoffs it may differ from the
policy that maximises expected net benefit over uncertainty. A draw-specific
choice assumes the sampled values are known when the decision is made. ModelLab
does not compute an expected value of perfect information statistic.

The distinction between making a decision with current information and selecting
after learning uncertain parameter values is set out in Rothery C, Strong M,
Koffijberg HE, et al. *Value of Information Analytical Methods: Report 2 of the
ISPOR Value of Information Analysis Emerging Good Practices Task Force* (2020),
equations 1–4. https://pmc.ncbi.nlm.nih.gov/articles/PMC7373630/

Completed PSA results include `policyMode` (null without an internal decision),
`policyWtp`, and `fixedPolicy`. The latter is a list of strategy and decision
identifiers, chosen child identifiers, node and child labels, and the base WTP.
A failed draw discards all partial estimates and reports `invalidDraw.number`,
`invalidDraw.parameters`, `completedDraws` and `seed` for diagnosis.
Cancellation reports the completed draw count and discards partial estimates.
One-way analysis requires both range endpoints for each included parameter.

### Efficiency frontier

Strictly decreasing consecutive slopes identify an alternative above the
lower cost–effect envelope. Equal slopes leave the middle strategy on that
envelope, tied at the common threshold. Equivalent points are plotted once.
Each point reports other strategy IDs at the same location in `equivalentIds`.
Comparator rows retain all strategies and identify equivalent peers in
`equivalentTo`. Equivalent points above the envelope share the same extended
dominance status. Numerical tolerances for equal cost/effect remain 1e-8 and
1e-10 respectively. See NICE's economic evaluation manual, section on fully
incremental analysis. https://www.nice.org.uk/process/pmg36/chapter/economic-evaluation-2

evaluateExpression(text, environment) optional exported for UI validation/tests.
templates() -> array of fresh project objects with id/name/description metadata.
outcomeLabel(project) and outcomeUnit(project) -> display-safe text (caller escapes).
Tree paths include nodeId, pathway, probability, cost, effect, expectedCost and
expectedEffect. Expected contributions multiply joint path probability by the
complete discounted path reward, including ancestor and initial costs once.

## Standalone Markov and decision-tree Markov branches

A `type:'markov'` project with exactly one strategy is a valid standalone cohort
model. It reports expected costs, outcomes and each cycle's trace without requiring
a comparator. The student application accepts one cohort per standalone Markov project. Model comparisons use a tree with a separate cohort on each strategy arm.
A `type:'tree'` project can contain one or more Markov processes at any leaf,
including after chance events or further decisions. The separate outer strategy
roots continue to represent the initial decision; they are not chance branches.

The additive schema-v1 node representation is:

```js
{
  id:'long_term', name:'Long-term cohort', type:'markov',
  prob:'0.3', cost:'11', effect:'0.1', time:'2',
  payoffMode:'direct', children:[],
  markovModel:{
    schemaVersion:1, type:'markov', name:'Long-term model',
    settings:{cycles:20, cycleLength:1, timing:'half'},
    parameters:[], states:[/* ordinary Markov state objects */],
    strategies:[/* exactly one ordinary Markov strategy */]
  }
}
```

`markovModel` is a full Markov project with exactly one strategy and no nested tree
branches. A Markov node cannot have tree children. `node.cost` and `node.effect`
are additional one-off rewards at entry, not replacements for submodel rewards;
`payoffMode:'utility'` is invalid on a Markov node. The submodel's strategy
`initialCost` is also paid once at entry. Custom-outcome trees cannot contain
Markov nodes; shared outcomes must be QALYs or life-years.

`ModelEngine.effectiveMarkovProject(parent, node)` returns a validated deep copy
of the embedded project. The parent supplies `outcome`, `currency`,
`discountCost`, `discountEffect`, `wtp` and `cohort`. The submodel retains its own
`cycles`, `cycleLength` and `timing`. Every branch parameter is shared through the
parent's `parameters` list, so sensitivity draws and overrides affect all branches
that reference the same name. The canonical stored child has `parameters:[]`.
For compatibility an embedded list may repeat an identical parent definition;
unknown, duplicate or conflicting local definitions are rejected. Equality uses
value, low/high, distribution and SD; source-note text does not affect equality.

Editors should obtain an isolated draft using `effectiveMarkovProject`, apply
edited shared parameters back to the parent, clear the stored child's parameter
list, and validate the complete parent before committing. Evaluating just a child
cannot detect a changed shared parameter that invalidates another branch.

`node.time` is the entry year measured from overall analysis time zero. Within a
Markov process, `cycle` starts at 1, `t` starts at 0 and `dt` is the branch's cycle
length. These clocks restart on entry; entry time does not change time-dependent
transition formulas. All ordinary Markov cycle rewards are discounted to branch
entry first. If the conditional Markov cost is C, entry time is e, reach
probability is p and annual cost discount is r, its overall contribution is
`p * C / (1+r)^e`. Effects use the effect discount rate in the same way. The
entry-time factor is applied exactly once. Entry-node, ancestor and outer
strategy initial rewards are accumulated separately and included once in the
complete tree path.

Every tree strategy result includes `embeddedMarkov`, an array of:

```js
{
  nodeId, nodeName, path, probability, startTime,
  model, result,
  discountedCost, discountedEffect,
  weightedCost, weightedEffect
}
```

- `model` is the effective full Markov project, with evaluated shared parameter
  values, so it can reproduce the conditional result under parameter overrides.
- `result` is the ordinary conditional per-entrant Markov result, including
  `initialCost`, `trace`, `rewards` and `stateDetails`. Trace times are years since
  entry; rewards and their cumulative totals are discounted to entry.
- `discountedCost` and `discountedEffect` are conditional per-entrant Markov
  totals discounted to overall analysis time zero.
- `weightedCost` and `weightedEffect` multiply those totals by the branch reach
  probability. They exclude additional tree-node and ancestor rewards.
- `probability` follows the selected nested decision policy. Unselected Markov
  leaves remain present with probability 0 and weighted totals 0; their
  conditional results are retained for inspection. All branches, even unselected
  ones, must have valid specifications.

Markov nodes also appear as terminal outcomes in `paths`. Path cost and effect
include the complete submodel plus initial and ancestor rewards, while
`expectedCost` and `expectedEffect` multiply by the joint path probability. Sum
the expected path contributions to recover the outer strategy total. Do not sum
node `subtreeCost` columns: those values intentionally contain descendant rewards.
Pure tree results have an empty `embeddedMarkov` list. Standalone Markov results
retain their original shape.

Cycle rewards begin at cycle 1; their cost sum excludes `result.initialCost`.
The cumulative-cost column already includes that initial cost. Expected state
counts for a branch are `conditional state proportion * parent cohort size *
reach probability`; a branch with reach 0 has zero counts even though its
conditional state probabilities still sum to one. Exported tables must distinguish
conditional per-entrant values at entry from weighted values at analysis start,
and distinguish years since entry from overall analysis year.

`ModelTemplates.asDecisionMarkov(project)` clones a standalone or multi-strategy
Markov project into a tree whose outer strategy roots end in Markov nodes. Shared
parameters remain on the outer project; all entry times and extra tree rewards
are zero, preserving each strategy's costs, outcomes and every cohort trace.
The source project is unchanged. New templates are `blank_markov_single`,
`blank_hybrid` and `hiv_decision_markov`; the original seven examples, including
the `hiv_markov` benchmark, remain available.

Focused numerical checks are in `qa/hybrid_engine.test.cjs`: conversion parity,
chance weighting, delayed entry, initial and ancestor cost accounting, multiple
processes, zero-reach decision branches, shared OWSA/PSA, and invalid submodels.

## Chart API (window.ModelCharts)

svg utilities return SVG strings, all escaped. Main:
renderResults(project, engineResult, containerElement) -> creates charts/tables
renderSensitivity(project, onewayResult, psaResult, containerElement, options?)
renderDiagram(project,strategy,containerElement,{onSelectNode?,selectedNodeId?})
renderModelDiagram(project,containerElement) -> read-only overview of all strategies
renderDiagram may use existing controls via event delegation on data-node-id.
SVG exports via downloadable Blob handled in app shell. Tables simple HTML, no libs.

## UI namespace

window.ModelLab contains current project, latest result and exported API for QA.
Save/load JSON with schema validation; localStorage autosave best effort, visible
status, explicit Download model reliable. Import never executes expressions as JS.
App tabs: Build, Results, Sensitivity, Guide. New project (type choice), templates,
strategy add/clone/remove, state add/remove, matrix editor, parameter table, settings,
tree node inspector/add/delete/clone. Undo/redo across model edits.

Version 0.2 adds a six-stage guided builder for both types without replacing direct
editing. ModelWizard clones a draft, validates each stage and runs full engine
validation before applying it. Cancel leaves the committed project unchanged.
See WIZARD_CONTRACT.md for integration details and public methods. JSON schema
version remains 1; the new outcome and pathway fields are additive.


## Student pathways and tree capacity (0.9)

Version 0.9 retains schema version 1. The student Branches editor works on
the selected strategy's existing tree. The outline, selected path and fold
state identify nodes in the UI. Expanding or collapsing a branch does not
alter chance probabilities, decision policy, rewards or the saved model.
Conditional probabilities belong to children of a chance node. A terminal
path's joint probability is the product of its chance probabilities under the
evaluated strategy and decision policy. Cohort entrants are the original
cohort size multiplied by the probability of reaching that Markov node.

The engine has no per-node sibling limit and no fixed total-node limit for a
strategy tree. It rejects a tree path deeper than 150 levels. The JSON import
reader separately limits files to 30 MiB and 100,000 objects (arrays included)
and checks JSON nesting. Browser memory and individual export formats impose
further practical limits. `qa/branch_capacity.cjs` covers wide sibling groups,
deep paths and incomplete chance branches. `qa/pathways_09.cjs` exercises
ordinary trees, cohorts and hybrids through the student interface.
