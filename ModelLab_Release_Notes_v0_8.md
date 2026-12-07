# ModelLab 0.8

7 December 2026 · Anderson E. Stanciole

## Student workflow

Start with a treatment decision and name the two strategies. Enter the common starting population and duration once. Each strategy has its own compact transition table. Students can enter numbers, simple arithmetic or one `auto` remainder per row. Costs and outcomes are available within the strategy. The guided sequence and the direct editor operate on the same inputs.

Patient counts are the first Results view for a straightforward cohort comparison. Each chart and count table identifies its strategy. **Download both charts** packages the original, individually downloadable SVG files together for offline use. Economic comparisons and offline Excel and PowerPoint exports remain available.

**Start a model** also offers **Decision tree**, **Markov model** and **Decision tree + Markov**. An ordinary decision tree keeps its own decision, chance and terminal controls. The full editor gives access to detailed structures, existing named parameters and sensitivity analysis. An established model can retain formulas and uncertainty settings from earlier releases. In student tables, editing a linked transition changes that strategy's cell alone.

## Verification

| Check | Result |
|---|---|
| New two-strategy comparison, 1,000 starting patients, one 68-week cycle | Browser-entered probabilities and inline arithmetic produced 890 / 100 / 10 and 910 / 80 / 10 patients in three states. |
| Four-state teaching example saved in the earlier hybrid format | Opening the original reproduced both strategies' results. Entering one 68-week period and the two lifestyle transition corrections gave the counts below. |
| SVG downloads | The two individual chart files matched the two SVGs in the downloaded ZIP byte for byte. Distinct files were also checked when strategy labels matched. |
| Saving and reopening | Reopening a downloaded model JSON restored the strategy inputs and reproduced the original results, including expressions. |
| Excel and PowerPoint | Downloaded Excel patient counts were checked against the model results. The generated PowerPoint package included both strategies. All ten historical example input workbooks passed their input round trips. |
| Calculation engine | Passed 19 general engine, 13 hybrid, nine migraine/custom-outcome and six numerical test groups. Additional cases covered 60 horizon/cycle combinations, delayed and zero branch entry, dominance, incomplete rows and reproducible uncertainty analysis. |

### Four-state benchmark

Each strategy starts with 1,000 people in prediabetes. These are fractional expected counts from the illustrative inputs in the student guide.

| Strategy at week 68 | Normal glycaemia | Prediabetes | Type 2 diabetes | Death |
|---|---:|---:|---:|---:|
| Lifestyle alone | 477.65 | 490.67 | 30.40 | 1.28 |
| Semaglutide plus lifestyle | 840.08 | 153.23 | 5.41 | 1.28 |

## Scope and limitations

- Changing the cycle length sets the time period. The modeller must supply probabilities appropriate to that period. Reusing the 68-week inputs for 20 annual cycles requires additional evidence about annual transitions and treatment effects.
- The comparison editor is intended for a common starting population and duration. View more complex paths, different branch assumptions and legacy uncertainty inputs in the full editor.
- Charts report expected counts. Fractions such as 5.41 are meaningful for a modelled cohort. Economic results depend on the costs, utilities and settings entered.
- Browser verification used desktop Chromium browsers. Mobile and Safari behaviour have not been independently verified for this release.

The [student guide](ModelLab_Student_Guide_v0_8.md) contains the worked matrices and instructions. The build fingerprint is in [build_manifest.json](build_manifest.json). The [source README](source/README.txt) describes rebuilding the offline file.
