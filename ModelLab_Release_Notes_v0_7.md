# Health Economics ModelLab 0.7

**18 November 2026 · Anderson E. Stanciole**

Students need the single HTML file. Download it and open it in a desktop browser. Use **Save model JSON** to keep a project and **Open model** to resume it. The optional six-page guide includes the full migraine decision tree, a two-cycle cohort exercise with a hand calculation, and the historical HIV comparison in both model structures.

## What changed

| Student task | Change in 0.7 |
| --- | --- |
| Build a comparison | In a direct tree, **Split into two outcomes** carries the former terminal payoff and timing onto the new endpoints. **Copy this tree to another strategy** copies an arm and opens its inputs for editing. The destination keeps its own name and initial cost. Named inputs remain shared until explicitly separated. |
| Enter a table | Enter and Shift+Enter move vertically. A rectangular spreadsheet paste applies as one undoable edit. An invalid block leaves the original cells intact. Formula and shared-parameter controls make the distinction between editing one value and changing every linked use visible. Validation can take the student to the first issue. |
| Understand an economic comparison | Results separate absolute totals, differences against the selected comparator, and sequential comparisons along the efficient frontier. The interpretation accounts for equal effects, dominance, ties and a WTP of zero. Efficient options with equal sequential ICERs remain on the frontier. |
| Reconcile a cohort or tree | Choose a result view for economic comparisons, pathways, cohort cycles or embedded branches, as available. Inspect a boundary, including time zero, to see occupancy, expected people, current rewards and cumulative totals. Hybrid results distinguish values per entrant from weighted contributions per person at the initial decision. |
| Explore uncertainty | The setup shows eligible one-way ranges and uncertain parameters, with a direct route to edit them. Changes to a simulation setting or one-way selection clear obsolete outputs. A failed draw identifies the draw, seed and sampled values. Cancellation discards partial estimates. |
| Save or recover work | A keyboard JSON save commits the active cell. An unfinished JSON model shows a review before replacing the workspace. The immediately preceding workspace can be restored after opening a file, example or new model. Recovery works for the current session with storage blocked, and across reloads when the browser permits storage. Apply guided and embedded drafts before saving the full project. |
| Report results | Excel results include a reading guide, a labelled sequential frontier, cycle-zero records and conditional/weighted branch reconciliation where applicable. PowerPoint distinguishes tree pathways from cohort processes and includes a sequential comparison. Excel inputs retain shared definitions and compatible saved metadata during reimport. |

The three model choices each retain guided and direct editing. A plain decision tree offers decision, chance and terminal nodes. The combined model adds a Markov process. Schema version 1, the ten teaching examples, offline Office libraries and licensing remain in place. New models use USD. The migraine case retains “Cost units” and the HIV case retains historical GBP.

## Internal decisions in PSA

For trees with decisions **inside** a strategy, the existing default selects the best internal action separately for each sampled parameter set and WTP. This lets that decision use information about the sampled values. The new **Hold base-case choices fixed** option selects each internal action at base inputs and base WTP, then evaluates those same actions across draws and CEAC thresholds. The outer strategies are still compared at each threshold. The saved model records the selected mode. A base-case action is a specified policy for this exercise and can differ from the action that maximises expected NMB under uncertainty.

The distinction between averaging a specified decision and choosing after observing uncertainty follows Rothery et al., *Value of Information Analytical Methods*, ISPOR Report 2, equations 1–4 (2020). [Methodological reference](https://doi.org/10.1016/j.jval.2020.01.004)

## Numerical checks

| Worked example | Cost per original person or attack | Outcome | Incremental comparison |
| --- | ---: | ---: | --- |
| Migraine, caffeine/ergotamine | 4.713437328 cost units | 0.201275956 utility units/attack | Comparator |
| Migraine, sumatriptan | 22.0580389728 cost units | 0.416860912 utility units/attack | 80.45367342 cost units per additional utility unit |
| HIV, monotherapy | £44,613.850822 | 7.979172682 life-years | Comparator |
| HIV, combination | £50,553.807559 | 8.925505082 life-years | £6,276.818521 per life-year gained |

All ten migraine paths reconciled. Discounted HIV totals, boundary traces and rewards matched in the standalone and combined implementations. The guide’s two-cycle single-cohort exercise yielded USD 481 and 1.881 QALYs per person, including the USD 25 initial charge.

## Verification record

**Exact HTML tested** · SHA-256 `78487b10fcfef62c609eee9611f6bba91495a3e8152019c2e81c438095615be9` · 2,247,455 bytes. The v0.6 baseline matched the handoff checksum before changes. The supplied independent Python reference implementations and original 41 numerical groups established the baseline.

| Evidence | Completed checks |
| --- | --- |
| Calculation tests | All 47 numerical groups passed. The six new groups cover collinear/equivalent frontier points, both PSA policy modes at all 51 CEAC thresholds, duplicate node IDs across strategies, malformed ranges, invalid draws and cancellation. The original 41 cover positive and negative rewards, discounting, timing, event and initial costs, death absorption, conditional reach and shared draws. |
| Real browser and offline operation | Chrome 157.0.8103.79 on Windows opened the final HTML from a local file with network access disabled. Eight student journeys ran, including building the migraine model from blank, creating a single cohort, editing a nested hybrid, and checking a legacy unflagged hybrid with 30% reach, delayed entry and four separately accounted costs. A zero-reach branch displayed zero entrants. No HTTP requests or uncaught page errors were observed. |
| Focused browser checks | Four guided/input groups, eight results/diagram groups and five workspace groups passed. They cover all ten templates, transaction-level undo/redo, shared parameter separation, protected paste, keyboard entry, focus during Run, focused-field Ctrl+S, tree copy/split, invalid draft review and stale-analysis clearing. Paste tests used browser clipboard events containing rectangular text. |
| Reuse and recovery | Tested storage available and denied, JSON reopen, a cancelled import, malformed JSON, incorrect workbook type, a recoverable unfinished model, and restoring the preceding workspace. All ten examples passed unchanged Excel input round trips. An independently edited workbook changed the HIV horizon from 20 to 15 cycles. Import review, cancellation, acceptance and the 16 resulting boundaries were checked. |
| Output files | Independently read browser-downloaded XLSX and PPTX files using openpyxl and python-pptx. The HIV output workbook contained 42 cycle-reward records and 168 state-boundary records. Cycle costs summed to each strategy’s CEA total. The browser-downloaded teaching deck contained 20 slides. CSV and SVG downloads were checked. A second independent workbook edit changed the combination-therapy RR to 0.55 and produced exactly one reviewed change and a valid rerun. |
| Layout and printing | Inspected rendered laptop and narrow views, tested 390-pixel page reflow, keyboard dialog traversal, result views and diagram sizing. Chromium produced a 17-page A4 landscape print export with the run assumptions. The separate six-page student guide was rendered and reviewed. |

## Boundaries

- Browser acceptance covered desktop Chromium. Safari, Firefox, mobile touch, physical printing and screen-reader use remain unverified. The older jsdom/Sharp suites are included with the source. Their historical v0.6 counts are not reported as v0.7 results.
- Native Excel and PowerPoint could not be opened through desktop automation in this environment. Independent readers verified the exported files, and slide geometry was checked for objects outside the page. Final classroom-device rendering and Office print layout remain unverified.
- Browser storage depends on the browser, profile and file location. The previous-workspace feature keeps one replacement. A downloaded JSON is the portable copy of a student’s editable work.
- Transition probabilities apply to the chosen cycle length. Changing that length requires reviewing the matrix and cycle-dependent expressions. A change of currency or outcome label leaves values unchanged.
- The tool evaluates expected-value decision trees and deterministic cohort models. PSA samples independent parameters. Correlated PSA, patient-level simulation, dynamic transmission and value-of-information calculations remain outside the model engine. The historical examples are classroom inputs.

Original software is MIT licensed. Original teaching content is CC BY 4.0. Third-party materials keep their own notices. The standalone HTML includes the full terms and attribution.
