# Health Economics ModelLab

Student guide · Version 0.8 · Anderson E. Stanciole

## 1. Set up the comparison

Download **Health_Economics_ModelLab.html** and open the file in a desktop browser. Choose **Start a model → Compare two strategies**. A new workspace can also open directly to this comparison.

**The question:** What would happen to the same 1,000 people with prediabetes under lifestyle support alone, and under semaglutide plus lifestyle support? Each strategy starts with all 1,000 people. Each has a separate set of transition probabilities.

1. Under **Strategies to compare**, name the treatments **Lifestyle alone** and **Semaglutide + lifestyle**. These names also identify their charts.
2. Under **Starting cohort and time**, enter a starting cohort size of **1000**, **1** cycle, a cycle length of **68** and the unit **Weeks**. Both strategies use this duration.
3. Rename the two living states **Normal glycaemia** and **Prediabetes**. Choose **Add state** and name the new state **Type 2 diabetes**. The starter already includes an absorbing **Death** state. In this order, enter starting proportions of **0, 1, 0, 0**.
4. Enter the two matrices on the next page. The starting population and state names apply to both treatments. A transition value entered for one strategy belongs to that strategy.

### Choosing a different structure

| Model choice | Use it when |
| --- | --- |
| Decision tree | A short sequence of possible events leads to final outcomes, such as relief or hospitalisation after one attack. |
| Markov model | A cohort moves among health states over time. You can follow one cohort or compare strategies with separate transition matrices. |
| Decision tree + Markov | Some patients reach a cohort process through an earlier event. For example, patients who continue treatment and those who stop may have different later outcomes. |

Use **Full editor** for additional structure or settings. In a tree diagram, a square represents a decision, a circle a chance event, a triangle a terminal outcome and a double circle marked M a Markov cohort.

## 2. Enter one matrix per treatment

Read each row as “Of the people who start this period in this state, where are they at the end?” Enter probabilities as decimals between 0 and 1. Each row sums to 1. You can use **auto** in one cell of a row for the remaining probability.

### Lifestyle alone

| From state | Normal glycaemia | Prediabetes | Type 2 diabetes | Death |
| --- | ---: | ---: | ---: | ---: |
| Normal glycaemia | 0.89004 | 0.10868 | 0 | 0.00128 |
| Prediabetes | 0.47765 | 0.49067 | 0.03040 | 0.00128 |
| Type 2 diabetes | 0 | 0 | 0.99872 | 0.00128 |
| Death | 0 | 0 | 0 | 1 |

### Semaglutide + lifestyle

| From state | Normal glycaemia | Prediabetes | Type 2 diabetes | Death |
| --- | ---: | ---: | ---: | ---: |
| Normal glycaemia | 0.96988 | 0.02884 | 0 | 0.00128 |
| Prediabetes | 0.84008 | 0.15323 | 0.00541 | 0.00128 |
| Type 2 diabetes | 0 | 0 | 0.99872 | 0.00128 |
| Death | 0 | 0 | 0 | 1 |

**Try a formula.** A transition cell can hold a number or an arithmetic expression. For a separate exercise, a baseline probability of 0.10 and a relative risk of 0.70 give `0.10 * 0.70`, which evaluates to 0.07. Focus the cell to see or edit the expression. The worked matrices above already incorporate the treatment difference.

**Where the values come from.** This classroom example adapts the STEP 1 glycaemic outcomes at week 68. It adds an illustrative 0.00128 probability of death to living states; the type 2 diabetes row assumes a person stays diabetic or dies. Annual or long-term models require transition estimates for the chosen interval and evidence on how treatment effects evolve. See [Perreault et al., Diabetes Care (2022)](https://doi.org/10.2337/dc21-1785).

## 3. Check, interpret and download

Select **Run analysis**, then look under **Results → Patient counts**. Each chart follows one strategy. Cycle 0 shows the starting distribution. Cycle 1 is the end of week 68 in this exercise.

| Expected patients at week 68 | Normal glycaemia | Prediabetes | Type 2 diabetes | Death |
| --- | ---: | ---: | ---: | ---: |
| Lifestyle alone | 477.65 | 490.67 | 30.40 | 1.28 |
| Semaglutide + lifestyle | 840.08 | 153.23 | 5.41 | 1.28 |

**Check a result by hand.** Everyone starts with prediabetes, so the lifestyle diabetes count is 1,000 × 0.03040 = 30.40 expected patients. For semaglutide it is 1,000 × 0.00541 = 5.41. Expected counts may be fractional. All four states together should account for the original 1,000 in each strategy.

**Download both charts** saves a ZIP containing one labelled SVG per strategy. Open the ZIP to use the individual pictures. Look in the patient-count tables for precise values, or export **Results & cycle tables · Excel** for counts across the full horizon. A one-cycle exercise yields two observations per strategy: baseline and the end of the cycle.

### If the exercise also asks about cost-effectiveness

Enter costs and utilities under **Costs and outcomes**. Specify the currency, price year, horizon and perspective with your assumptions. New models use USD. A currency label does not convert an entered price. A one-off treatment cost is charged at entry. Recurring state and treatment costs are annual rates; ModelLab scales them by cycle length under its reward-timing rules.

Run again and choose the comparator in **Economic comparison**. Incremental cost and effect are calculated as the strategy value minus the comparator value. With an additional cost of 200 and an additional effect of 0.01 QALY, the incremental cost-effectiveness ratio is 20,000 per QALY. When one strategy costs less and yields more health, describe it as dominant. The worked matrices on page 2 supply the probabilities for a patient-count exercise; an economic evaluation also needs evidence for its costs and utilities.

## 4. Save a model and use it again

| What you want to do | Which file or control to use |
| --- | --- |
| Continue the exercise later | Choose **Save model JSON**, keep the downloaded file and use **Open model** next time. Save again after revising it. |
| Give another student an editable model | Share the saved JSON and the ModelLab HTML (or its download link). The recipient opens the HTML, loads the JSON and reruns the analysis. |
| Reopen an earlier ModelLab model | Use **Open model**. Earlier files can contain named parameters, formulas and branch-specific settings. **Full editor** gives access to their additional structure and settings. |
| Edit assumptions in Excel | Export the **Excel inputs** workbook. Edit the designated values, retain the worksheet names and hidden model information, and import that workbook with **Open model**. Review proposed changes before applying them. |
| Report the results | Export the results workbook for calculations or PowerPoint for a presentation. These export functions work offline. A results workbook is a report; the inputs workbook supports reimport. |

### Troubleshooting a comparison

- **A probability row fails.** Check the strategy, source state and time period. Look for a percentage entered as a whole number, a missing probability or two `auto` entries in the same row.
- **A chart looks unexpected.** Check the starting proportions and look first at cycle 1. Compare the row for the initial state across strategies. In a tree with an early event, the people entering a later cohort depend on the probability of reaching its branch.
- **A model has more inputs than expected.** A saved model may include shared formulas. In the full editor, inspect those definitions before changing values that the author used across strategies.
- **You want last week's version.** Open the JSON copy saved at that time. The browser workspace is convenient between sessions; a downloaded file can be moved, shared and backed up.

Created by Anderson E. Stanciole. Original software is licensed under MIT. Original teaching content is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Third-party materials retain their own terms. The project includes the [licensing and attribution notices](LICENSING-AND-NOTICES.txt) and both licence texts.
