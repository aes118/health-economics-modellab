# ModelLab guided builders, version 0.7

## Guided and direct input behaviour in 0.7

The probability, terminal-reward and transition grids accept rectangular tab-
and newline-separated blocks of decimal numbers. Probability cells also accept
`auto`. Paste begins at the focused input and stays inside one table and
strategy. The operation is one model edit. A malformed cell, overflow, changed
locked or linked value, or a compound input rejects the entire block. Normal
row-total validation remains visible after partial-row edits. Enter and
Shift+Enter commit the focused value and move within its column.

A shared input's p button identifies its parameter. “Use a separate value
here” replaces only this reference with its current numeric base value.
All other references, definitions and uncertainty settings keep their identity.
Copying a pathway preserves its references and explains how to enter different
values for the destination strategy.

Input issues link to the affected table and open enclosing disclosures.
Interval settings show the resulting horizon alongside the per-cycle probability
convention. The combined wizard offers QALYs and life-years. In the tree builder,
renaming an outcome updates the outline and breadcrumb on commit, and selecting
an outline item focuses the editor. Back from Review returns to All model inputs
when that shortcut was used. Ctrl+S inside a draft explains how to save.

User request: a real guided wizard for custom nested decision trees like the
attached migraine example, and the same guided approach for Markov models. Keep
the advanced/direct editor available. No new server or runtime dependencies.

## Module ownership and interface

`wizard.js` + `wizard.css` implement a modal/full-screen guided workflow. The
existing app controls creating/replacing the committed project. Wizard must edit
a deep-copy draft and commit only after a successful final validation, leaving the
current project unchanged on cancellation.

Public API:

```
ModelWizard.open({
  project,                 // complete schema-v1 project; cloned inside wizard
  isNew: false,
  onComplete(project, {run: true|false}),
  onCancel()
})
ModelWizard.close()        // closes without applying draft
ModelWizard.isOpen()       // boolean
ModelWizard.getDraft()     // deep copy for testing
ModelWizard.getStep()      // current step number (0-based)
```

Wizard uses its own `#wizard-root` DOM mount, created on demand, to avoid the app's
modal handlers. All wizard click/change events must stop propagation to the app's
global handlers where relevant. Use `data-wizard-action`, `data-wizard-*` names;
do not use `data-action` or `data-scope` to avoid collisions. Scope listeners to
the wizard root. Escape all user-controlled strings. Keep existing formulas,
parameters, settings, and advanced fields intact unless the user edits them.

Both wizards have visible labelled progress, Back / Next, contextual examples,
step validation, final review, Cancel, and final Create/Apply-and-run or Open
direct editor. Allow direct editing of numbers or existing expressions. Do not
silently normalize probabilities or reset advanced fields.

Suggested stages: Question and strategies; Structure; Probabilities;
Costs and outcomes; Evaluation settings; Review and create.

Version 0.6 keeps the stages but defaults numerical entry to compact ModelInputs
tables filtered by the selected strategy. The Strategy selector also offers All
strategies. Structure offers Edit all model inputs in tables,
which opens a combined numerical/settings view and then proceeds to Review.
The Guided fields view remains optional. The tables use the same isolated draft
as the focused controls, so Cancel and Back retain their established semantics.
Strategy filtering changes the view only; it does not mark a draft as modified.
The last concrete strategy is retained when switching into All strategies.

The ordinary tree wizard exposes decision, chance and terminal nodes. Markov
controls appear only for a tree with modelKind:'hybrid' or an existing Markov
node, including older imported models. The First branching event field names
the initial chance event (for example Response to treatment), whose child
outcomes can be Relief and No relief. A visible symbol legend explains square,
circle and triangle; combined models additionally explain the M process node.
The main chooser offers all three model types directly; there is no enable-
combined option in the ordinary tree builder.

Symbol colours are consistent with charts and the main editor: decision blue
#2563EB, chance amber #B45309, terminal green #15803D, Markov purple #7C3AED.
Shape and text labels remain available independently of colour. Terminal symbols
point right; Markov symbols use a double circle with a white M.

Tree structure must support nested chance events (including relief→recurrence and
no relief→ER→hospitalisation), any number of outcomes, and duplication of a
strategy's structure. Explain conditional vs joint/path probabilities. A novice
should be able to choose 'This outcome ends here' or 'Another event follows', add
branches, and follow the chain without needing raw IDs or manual JSON.

Tree costs: show strategy initial cost and editable costs/outcomes along paths.
For a new tree with zero parent rewards, a terminal cost is the total pathway
cost. For existing models with parent rewards, clearly distinguish additional
terminal cost and show ancestor costs. Never silently double-count or flatten
costs; retain intermediate rewards/payoff years.

Markov structure: states, initial proportions, death flag; transitions per strategy
and originating state with one auto residual and a row-total check; annual costs,
utilities and strategy costs; duration/cycles, cycle length, discount rates,
reward timing, cohort and WTP. Copying a row or reference strategy must be explicit.

Review uses `ModelEngine.run(draft)` and blocks completion on invalid input.
For whole-tree preview root will add:
`ModelCharts.renderModelDiagram(project, container)` (read-only full comparison).
Fallback `renderDiagram(project, project.strategies[0], container)` is acceptable
until that API exists. Review should show outcomes/pathway summary and validation.

## Custom outcomes for the migraine teaching example

Engine will support `settings.outcome='custom'` for decision trees only, with:
`settings.outcomeLabel='Expected utility'`, `settings.outcomeUnit='utility unit'`.
Custom outcome payoffs must use `payoffMode:'direct'` and `effect`. Do not describe
the slide's per-attack utility values as QALYs; a duration is not provided.

New shared helpers:
`ModelEngine.outcomeLabel(project)` -> QALYs / Life-years / custom label
`ModelEngine.outcomeUnit(project)` -> QALY / life-year / custom unit

Tree direct editor and wizard expose custom outcome labels safely. Markov keeps
the current QALY/LY options. Changing an outcome does not convert direct payoffs.
Unselected outcome fields in custom tree results are null.

Engine paths gain `nodeId`, `pathway` (optional node.pathway label), `expectedCost`,
`expectedEffect` equal to probability × complete discounted path payoff.
Old schema-v1 projects continue to load; these are additive fields only.

## Migraine template

New `ModelTemplates.get('migraine_tree')` matches supplied image topology:
two strategies (Sumatriptan; Caffeine/ergotamine), five terminal pathways each.
Relief probabilities .558/.379; no recurrence given relief .594/.703;
ER given no relief .08; hospitalisation given ER .002.
Complement probabilities use auto or explicit residuals.
Path costs A–E: 16.10, 32.20, 16.10, 79.26, 1172.00.
Path costs F–J: 1.32, 2.64, 1.32, 64.45, 1157.00.
Direct outcome values in each arm: 1.00, .90, -.30, .10, -.30.
Initial and all intermediate costs/effects zero, so terminal costs are full paths.
No currency symbol, price year, QALY duration or WTP is supplied; label currency
'Cost units', outcome 'Expected utility', WTP0 with explicit note. Use undiscounted
payoffs at t0. Do not calibrate inputs to the rounded/internally inconsistent
totals printed in the image. Compute with all supplied conditional probabilities.

## QA

Build wizard-generated nested tree from blank through DOM events; verify same
topology/path counts and arithmetic as independent migraine calculation. Test
custom Markov wizard creation including added states, transitions, costs, cycles,
validation blocks, Back, cancel isolation, final commit, and reopening in direct
editor. Existing 19 numerical tests + old DOM/chart regressions must still pass,
with template count assertions updated from six to seven as appropriate.
