# ModelLab 0.12

8 December 2026 · Anderson E. Stanciole

## Changes students will see

- **Comparable follow-up.** In the simple combined-model editor, changing duration applies the number and length of cycles to all strategy-root cohorts that enter at the same fixed year. A saved comparison with unequal end years for those cohorts opens for repair. The engine identifies each end year and requires alignment before calculating an ICER. Event-to-cohort pathways keep their branch-specific timing. Economic results show the entry and end years of reached cohorts and flag differences for interpretation.
- **Missing and rejected inputs.** A blank annual discount rate requires an entry. Zero remains a valid rate. A chance branch with a missing probability opens as an unfinished model. Rejected edits in the simple pathway and cohort tables identify the field and retained value, with feedback that survives a switch to Results or a JSON download.
- **Scheduled values.** Select **Varies by cycle** on a scheduled state reward, transition or treatment cost to see the periods and their current values. Apply a change to the selected period, or explicitly choose a constant for all cycles. Ordinary numbers are still edited directly in the table. The schedule uses the current parameter values and analysis horizon.
- **Charts and exports.** Numeric axes increase precision when tick labels would repeat. Individual and zipped patient SVGs retain the branch-entry caption. Exporting an Office file preserves the selected Results tab. Direct-cohort PowerPoint titles use the outer strategy name. The Excel Branches sheet includes the end year.
- **Editable workbooks.** New format-2 workbooks expose the applicable duration fields. In a procedure followed by a cohort, change each branch's duration in its own settings rows. Format-1 workbooks remain readable. A shared duration edit applies to direct cohorts. An ambiguous edit to an older whole-model duration for nested cohorts asks for a branch-specific edit. Previously saved JSON uses the existing schema.
- **Student resources.** The [worked guide](ModelLab_Student_Guide_v0_12.md) and [quickstart](ModelLab_Quickstart.txt) explain the three workflows, patient denominators, schedules and follow-up.

## Verification

The offline Chromium regression [classroom_12.cjs](source/qa/classroom_12.cjs) exercises duration editing and Excel reimport, the unequal-horizon guard, a two-year HIV cost change and an all-cycle replacement, blank and zero discounts, retained-input messages, incomplete JSON, SVG captions, tick labels and Results tab retention.

The release checks include the core engine, hybrid, migraine and custom-outcome tests, numerical and robustness suites, Excel round trips, branch capacity, all eight gallery examples, the simple editor, results and workspace. The two older browser suites now target the current controls and template count. The robustness suite includes 60 cohort scenarios and reproducible probabilistic sensitivity draws. Compatibility checks also use actual format-1 workbooks and an 80-level nested tree exported and reimported through Excel.

## Scope

Student use requires the one HTML file. Testing used offline desktop Chromium and programmatic checks of Office files. Native Office rendering, Safari, physical mobile devices and student observation remain outside these release checks. The worked models are teaching examples.
