# Health Economics ModelLab

Student guide · Version 0.9 · Anderson E. Stanciole

## 1. Choose the model for your question

Download [Health_Economics_ModelLab.html](https://github.com/aes118/health-economics-modellab/raw/refs/heads/main/Health_Economics_ModelLab.html) and open it in a desktop browser. Choose **Start a model**. The application and its Excel, PowerPoint and chart exports work offline.

| Your question | Model choice | Where to work |
| --- | --- | --- |
| What happens after a treatment or test over a short sequence of events? | **Decision tree** | Choose a strategy in **Build model → Branches**. Follow the events in its outline. |
| How many people occupy each health state over time? | **Markov model** | Set the starting population and cycle length, then enter the transition probabilities for each strategy. |
| Which patients enter long-term follow-up after an earlier event? | **Decision tree + Markov** | Build the early pathway in **Branches**. Select the branch that leads to the cohort. |

**Compare two strategies** is a shortcut for following the same starting population under two treatments. It gives you a separate transition table and chart for each treatment.

### Reading a tree

The **strategy** names a choice such as two treatment programmes. A **node** marks one point in that strategy's pathway. A **branch** connects the parent node to the next event, choice or outcome. Read the indentation in **Branch outline** from the selected strategy down to the endpoint. **Selected path** shows how you reached the node you are editing.

| Symbol | Meaning | What to enter |
| --- | --- | --- |
| Square · decision | A choice can be made here. | Give each alternative a name. ModelLab compares their net monetary benefit at the selected willingness to pay. |
| Circle · chance | More than one event can occur. | Enter the probability of each next branch *among people who reached this event*. The probabilities leaving this node sum to 1. |
| Triangle · terminal outcome | This pathway ends here. | Enter the cost and health outcome associated with this endpoint. |
| Double circle · M | A cohort enters a Markov process here. | In **Decision tree + Markov**, open **Edit cohort** to define its states, cycle duration and transitions. |

## 2. Build a decision tree with a nested event

[Download the worked tree (JSON)](https://github.com/aes118/health-economics-modellab/raw/refs/heads/main/examples/symptom_follow_up_tree.json) and choose **Open model** to explore it, or build it using the steps below.

**Classroom exercise.** Compare two programmes that may relieve symptoms. People with persistent symptoms attend a planned or an urgent visit. Use these illustrative probabilities and costs.

1. Choose **Decision tree**. In **Build model → Branches**, select the first strategy. Open **Strategy settings** to name it **Usual care**. Name its starting chance node **Initial response** and its two child outcomes **Relief** and **Persistent symptoms**.
2. Enter **0.70** for Relief and **0.30** for Persistent symptoms. Select **Persistent symptoms** in the outline and choose **Split by chance**. Name the two outcomes under it **Planned visit** and **Urgent visit**. Set their probabilities to **0.75** and **0.25**.
3. Give the endpoints the costs shown below. Set all other costs, outcomes and times to zero for this cost-only exercise. For the second strategy, **New programme**, use the same event structure and costs, with **0.80** relief and **0.20** persistent symptoms.
4. Choose **Run analysis → Pathways**. Follow the sequence for **Urgent visit**. You can check its patient count by multiplying the conditional branch probabilities.

| Endpoint | Cost (USD) | Fraction of all patients, usual care | Fraction of all patients, new programme |
| --- | ---: | ---: | ---: |
| Relief | 0 | 0.70 | 0.80 |
| Planned visit | 100 | 0.30 × 0.75 = 0.225 | 0.20 × 0.75 = 0.15 |
| Urgent visit | 300 | 0.30 × 0.25 = 0.075 | 0.20 × 0.25 = 0.05 |

**Follow the usual-care branch**

```mermaid
flowchart LR
    A(("Initial response")) -->|0.70| B@{ shape: tri, label: "Relief" }
    A -->|0.30| C(("Persistent symptoms"))
    C -->|0.75| D@{ shape: tri, label: "Planned visit" }
    C -->|0.25| E@{ shape: tri, label: "Urgent visit" }
    classDef event fill:#fff7ed,stroke:#b45309,color:#412711
    classDef endpoint fill:#f0fdf4,stroke:#15803d,color:#143a22
    class A,C event
    class B,D,E endpoint
```

**Check your result.** With 1,000 starting patients, usual care should show **75 urgent visits**, and the new programme **50**. The expected costs per starting person are **USD 45** and **USD 30**, respectively. For usual care, multiply 0.225 by USD 100 and 0.075 by USD 300, then add the two amounts.

**Where to add another node.** At a chance node use **Add branch** for another possible outcome. At a decision node use **Add option** for another choice. Select an endpoint and use **Split by chance** to add a later uncertain event or **Split by decision** to add a later choice. Check **Selected path** before editing two outcomes that share a name. You can add more than two branches at a node. ModelLab places no licence-based limit on the number of branches. Very large trees remain subject to browser resources and import and export safeguards.

## 3. Follow an early branch into a cohort

Choose **Decision tree + Markov** when the patients who reach an event need follow-up over several cycles. A strategy can have both a terminal outcome and a pathway leading to a Markov cohort.

1. Open **Build model → Branches** and choose the strategy. In the starter, select its **M** node and choose **Split by chance** under **Before this cohort**. Name the new event and its two branches, then enter their probabilities. If you already have a terminal endpoint that should lead to follow-up, select it and choose **Continue with a Markov cohort** instead.
2. Select the **M** node and choose **Edit cohort**. Enter starting state proportions for the patients entering this cohort, its duration and its transition table. Use **Apply branch & return** to return to the tree. Repeat for other branches that need cohort follow-up.
3. Run the model. In **Pathways**, check the probability of reaching the cohort. In **Patient counts**, find the strategy and branch that feed it and check the starting patient count.

**Check the denominator.** Suppose 20% of a strategy's 1,000 patients reach a follow-up cohort. That branch starts with **200 entrants**. If all enter the same living state and 10% of them move to a second state in cycle 1, its expected count is **20**. The 0.10 belongs in the cohort transition table. The 0.20 belongs on the earlier chance branch.

When the combined model starts with one comparable cohort in each strategy, **Cohort inputs** lets you edit both matrices and the shared duration. When earlier events lead to different cohorts, select the relevant **M** node to edit its settings.

### Set up the worked Markov comparison

**Question.** What would happen to the same 1,000 people with prediabetes under lifestyle support alone and under semaglutide plus lifestyle support?

1. Choose **Start a model → Compare two strategies**. Under **Strategies to compare**, name the strategies **Lifestyle alone** and **Semaglutide + lifestyle**.
2. Under **Starting cohort and time**, enter a cohort size of **1000**, **1** cycle, a cycle length of **68** and the unit **Weeks**.
3. Name the two living states **Normal glycaemia** and **Prediabetes**. Choose **Add state** and enter **Type 2 diabetes**. Keep the absorbing **Death** state. Enter starting proportions of **0, 1, 0, 0** in that order.
4. Enter the two matrices in section 4. Each strategy starts with all 1,000 people. Its own transition table specifies where they go.

## 4. Enter one Markov matrix per treatment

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

**Follow one state.** Beneath a strategy’s matrix, open **Follow a state** and choose **Prediabetes**. Read the possible destinations and their cycle-one probabilities. Compare the same starting state across strategies.

**Try a formula.** A transition cell can hold a number or an arithmetic expression. For a separate exercise, a baseline probability of 0.10 and a relative risk of 0.70 give `0.10 * 0.70`, which evaluates to 0.07. Focus the cell to see or edit the expression. The worked matrices above already incorporate the treatment difference.

**Where the values come from.** This classroom example adapts the STEP 1 glycaemic outcomes at week 68. It adds an illustrative 0.00128 probability of death to living states. The type 2 diabetes row assumes a person stays diabetic or dies. Annual or long-term models require transition estimates for the chosen interval and evidence on how treatment effects evolve. See [Perreault et al., Diabetes Care (2022)](https://doi.org/10.2337/dc21-1785).

## 5. Check, interpret and download

Select **Run analysis**, then look under **Results → Patient counts**. Each chart follows one strategy. Cycle 0 shows the starting distribution. Cycle 1 is the end of week 68 in this exercise.

| Expected patients at week 68 | Normal glycaemia | Prediabetes | Type 2 diabetes | Death |
| --- | ---: | ---: | ---: | ---: |
| Lifestyle alone | 477.65 | 490.67 | 30.40 | 1.28 |
| Semaglutide + lifestyle | 840.08 | 153.23 | 5.41 | 1.28 |

**Check a result by hand.** Everyone starts with prediabetes, so the lifestyle diabetes count is 1,000 × 0.03040 = 30.40 expected patients. For semaglutide it is 1,000 × 0.00541 = 5.41. Expected counts may be fractional. All four states together should account for the original 1,000 in each strategy.

**Download both charts** saves a ZIP containing one labelled SVG per strategy. Open the ZIP to use the individual pictures. Look in the patient-count tables for precise values, or export **Results & cycle tables · Excel** for counts across the full horizon. A one-cycle exercise yields two observations per strategy: baseline and the end of the cycle.

### If the exercise also asks about cost-effectiveness

Enter costs and utilities under **Costs and outcomes**. Specify the currency, price year, horizon and perspective with your assumptions. New models use USD. A currency label does not convert an entered price. A one-off treatment cost is charged at entry. Recurring state and treatment costs are annual rates. ModelLab scales them by cycle length under its reward-timing rules.

Run again and choose the comparator in **Economic comparison**. Incremental cost and effect are calculated as the strategy value minus the comparator value. With an additional cost of 200 and an additional effect of 0.01 QALY, the incremental cost-effectiveness ratio is 20,000 per QALY. When one strategy costs less and yields more health, describe it as dominant. The worked matrices in section 4 supply the probabilities for a patient-count exercise. An economic evaluation also needs evidence for its costs and utilities.

## 6. Save a model and use it again

| What you want to do | Which file or control to use |
| --- | --- |
| Continue the exercise later | Choose **Save model JSON**, keep the downloaded file and use **Open model** next time. Save again after revising it. |
| Give another student an editable model | Share the saved JSON and the ModelLab HTML (or its download link). The recipient opens the HTML, loads the JSON and reruns the analysis. |
| Reopen an earlier ModelLab model | Use **Open model**. Earlier files can contain named parameters, formulas and branch-specific settings. **Full editor** gives access to their additional structure and settings. |
| Edit assumptions in Excel | Export the **Excel inputs** workbook. Edit the designated values, retain the worksheet names and hidden model information, and import that workbook with **Open model**. Review proposed changes before applying them. |
| Report the results | Export the results workbook for calculations or PowerPoint for a presentation. These export functions work offline. A results workbook is a report. The inputs workbook supports reimport. |

### Troubleshooting a comparison

- **A probability row fails.** Check the strategy, source state and time period. Look for a percentage entered as a whole number, a missing probability or two `auto` entries in the same row.
- **A chart looks unexpected.** Check the starting proportions and look first at cycle 1. Compare the row for the initial state across strategies. In a tree with an early event, the people entering a later cohort depend on the probability of reaching its branch.
- **A model has more inputs than expected.** A saved model may include shared formulas. In the full editor, inspect those definitions before changing values that the author used across strategies.
- **You want last week's version.** Open the JSON copy saved at that time. The browser workspace is convenient between sessions. A downloaded file can be moved, shared and backed up.

Created by Anderson E. Stanciole. Original software is licensed under MIT. Original teaching content is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Third-party materials retain their own terms. The project includes the [licensing and attribution notices](LICENSING-AND-NOTICES.txt) and both licence texts.
