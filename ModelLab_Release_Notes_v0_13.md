# ModelLab 0.13.4

8 December 2026

Select a decision-tree box to delete the branch and its descendants. Removing the last child turns the parent into an endpoint. A separate merge action can move a single guaranteed outcome onto its parent while retaining its cost, outcome and payoff timing. Both actions support Undo.

# ModelLab 0.13.3

8 December 2026

In Markov results, open **Patients, costs and utilities** to see state counts, mean utility, costs and QALYs for each cycle. Costs and QALYs are available per patient entering the cohort and for all entrants. Cycle 0 shows the one-off entry cost. In a combined model, cohort totals reflect the patients who reach the selected branch. The chart-data CSV and the Excel results workbook include the cycle results.

# ModelLab 0.13.2

8 December 2026

The student workspace puts modelling notes below **Model settings** in all three model types. Expand the notes to read them. Inputs that prevent calculation appear above the editor. Editing an input clears messages from the previous calculation.

# ModelLab 0.13.1

8 December 2026

Open **Results** in either tree mode to see the rolled-back tree, branch payoffs and preferred strategy. **Economic comparison** is available beside **Pathways**. The separate **Roll back tree** button has been removed. Standalone Markov models still open **Expected outcomes**. In both tree modes, the strategy dropdown and Add strategy button align on the same row. Strategy settings moves below them on small screens.

# ModelLab 0.13

8 December 2026 · Anderson E. Stanciole

## Student changes

- **Build model** shows a left-to-right tree with every strategy branching from the same decision square. Select a node on either arm to edit it in the existing input table. The strategy selector follows the selection. Ordinary decision trees keep their finite pathway controls.
- **Roll back tree** opens **Results → Pathways**. Endpoints show the full discounted cost and outcome if that path is followed. Chance events show conditional expected payoffs, including earlier rewards, and decisions mark the preferred alternative at the entered willingness to pay. In a combined tree, each Markov leaf includes the expected downstream cohort payoff.
- Root-level ties mark every tied strategy. If a nested decision has equivalent net monetary benefits, the branch used for the numerical total is identified. The engine’s validated result supplies every payoff and preference at the root.
- The model chooser distinguishes a single Markov cohort from an explicit decision between treatments with a cohort on each arm. The standalone editor has one cohort and no strategy selector or add-strategy control. Both standalone examples follow one cohort. Start a combined model for treatment comparisons.
- The [student guide](ModelLab_Student_Guide_v0_13.md) includes a hand-calculated threshold exercise. The two treatments tie at USD 100 per QALY.

## Verification

The offline browser test [rollback_13.cjs](source/qa/rollback_13.cjs) checks both arms in one tree, keyboard editing across strategies with duplicate node IDs, payoff accumulation including strategy and event costs, conditional probabilities, root and nested ties, reversal of preference as willingness to pay changes, invalid input, and agreement between the standalone HIV cohort and its corresponding arm in the comparison. Gallery, simple-editor, results, classroom and Office-export regressions were also exercised. The 8,192-branch check edits the final outcome and reopens the exported model.

The diagram uses horizontal and vertical scrolling for large trees. Representative desktop Chrome sessions were tested. Native screen-reader usability and observed student comprehension have not been evaluated.

See also [TreeAge’s explanation of decision-tree rollback](https://www.treeage.com/help/Content/2-Build-Decision-Trees-Topics/6-Analysis-Rollback-Decision-Tree.htm).

