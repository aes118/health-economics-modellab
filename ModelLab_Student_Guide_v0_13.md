# ModelLab student guide · 0.13.4

Download **Health_Economics_ModelLab.html** and open it in a desktop browser. **Start a model** offers three choices. **Examples** offers two featured exercises for each choice. In tree models, the **Strategy** selector chooses the strategy you are editing. **Add strategy** copies the selected arm. Set its name and one-off cost under **Strategy settings**. A standalone Markov model opens directly on the state table.

In **Build model**, expand the modelling notes below **Model settings** to see the assumptions that apply to your model. Input errors appear above the editor.

## Choose the model for the question

| What will the class model? | Choose |
| --- | --- |
| A treatment decision with outcomes such as response or hospitalisation | Decision tree |
| One cohort moving among health states over repeated cycles | Markov model |
| A treatment decision with a separate state-transition process on each arm | Decision tree + Markov |

For lifestyle alone versus lifestyle plus GLP-1, draw one choice with two arms. Both arms may use the same state names and different probabilities, costs and utilities. Both can enter their cohort immediately. An early event such as treatment eligibility is optional. Each Markov process follows one cohort; the initial decision represents the treatment comparison.

## Build a decision tree

1. Start a decision tree. Select the first strategy and click its chance event. Each row is one possible branch. Type probabilities as percentages. The remainder fills itself.
2. Enter 50 for the favourable branch probability, 100 for its cost and 1 for its QALYs. Give the other outcome zero cost and zero QALYs. Keep the initial strategy cost at zero.
3. Repeat for the other strategy with an 80% favourable outcome. In **Results → Economic comparison**, select the first strategy as comparator. The second costs USD 30 more and gains 0.30 QALYs per person, or USD 100 per additional QALY.
4. To extend one branch, select its endpoint and choose **Add chance event**. **Add branch** on the parent event adds a sibling. A later event reached by 30% of people, with a subsequent branch probability of 25%, sends 7.5% of the starting population down that path. **Results → Pathways** shows the calculation.

### Remove a box

Select the box in **Build model**. **Delete selected box** removes its branch, including any outcomes below it. If it was the last child, the event above becomes the endpoint and retains its own cost and outcome. Check the remaining probabilities when deleting one of several branches.

If a chance event leads to a single guaranteed outcome and all of the payoff is on that outcome, **Merge outcome into [parent name]** keeps the formulas, payoff timing and pathway label on the named parent. For example, an event called Recovery can become the endpoint and carry the payoff previously stored on Outcome 1. **Undo** restores the earlier tree.

## Roll back the decision

Open **Results**. Both tree models open on **Pathways**, with the rolled-back tree visible. Select **Economic comparison** for the cost-effectiveness table. Read from the endpoints towards the initial decision. Each endpoint shows the total discounted cost and outcome along that path, including any initial strategy cost. At a chance event, multiply each branch payoff by its conditional probability and add the products. At a decision, the model compares net monetary benefit (expected outcome × willingness to pay − expected cost). Only decisions receive preference markers. At a tied internal decision the diagram identifies the branch used for the numerical total.

In the example above, the first strategy costs USD 50 and produces 0.50 QALYs. The second costs USD 80 and produces 0.80 QALYs. At USD 100 per QALY they tie. Below that threshold the first is preferred, and above it the second is preferred. Change **Model settings → Willingness to pay per QALY** and open **Results** again. The comparator determines how differences are reported. The preference marker considers every strategy.

## Follow a Markov cohort

Open **Examples → Markov model → Recovery after discharge**. Select **Build model**. Read the transition table across each row. It gives the percentages moving from that state to each destination in one cycle. Each row totals 100%. Enter the state's cost per cycle and its utility in the state table.

Open **Results → Patients, costs and utilities**. The cycle table shows how many patients are in each state, the mean utility across everyone who entered the cohort, and the costs and QALYs accrued in that cycle. The table gives costs and QALYs both per entrant and for the whole cohort. Each uses the discount rate set for that measure. Mean utility is undiscounted, with zero utility for patients who have died.

In **Recovery after discharge**, 1,000 patients start in recovery. After one year, 700 are still recovering, 250 have recovered and 50 have died. Their state costs for the year add up to USD 750,000 (700 × USD 1,000 + 250 × USD 200). Mean utility is 0.68 [(700 × 0.65 + 250 × 0.90) ÷ 1,000]. With one-year cycles and zero discounting, this gives 680 QALYs for the cohort. Use **Expected outcomes** for totals over the full follow-up.

**One-off entry cost per patient** is the amount paid once for each patient entering this cohort. For example, a baseline assessment costing USD 50 per patient adds USD 50,000 at cycle 0 for 1,000 entrants. Enter 50 in the field. Enter 0 if there is no separate entry cost. Cycle 0 records the starting patients and any entry cost. QALYs start accruing in cycle 1.

A field labelled **Varies by cycle** has a saved schedule. Open it, choose a period, enter a value and select **Apply value**. Choose **All cycles (replace schedule)** only for a constant across the entire horizon. Changes to cycle length require transition probabilities appropriate to the new interval.

## Follow a decision-tree branch into a cohort

Open **Examples → Decision tree + Markov → Procedure and follow-up**. Select a strategy, then select the cohort on its survival branch. Of 1,000 starting patients, 950 enter follow-up with the standard procedure and 980 with the alternative. The expected cost per starting patient is the procedure cost plus the follow-up cost per entrant multiplied by the proportion entering.

On a branch, the entry cost applies only to the patients who reach the cohort. For example, entering USD 50 for the standard procedure's follow-up cohort adds USD 47,500 for its 950 entrants at branch entry. The cycle table shows follow-up costs and QALYs discounted to that entry time. The strategy's initial cost applies to everyone starting the strategy. Enter each expense once.

When each strategy starts directly with a cohort at the same fixed entry year, the simple editor applies duration changes to all strategies. When a cohort follows an event, it keeps its own clock. **Cohort follow-up** in the economic results shows entry and end years. For one 68-week cycle, set **Number of cycles** to 1 and **Cycle length (years)** to 1.3076923 using the classroom convention of 52 weeks per year.

## Save, reopen and share

**Save model JSON** downloads the editable model, including unfinished work. **Open model** restores it. **Export → Editable inputs** creates a workbook you can edit and reimport. Change the blue Value cells. **Results & cycle tables** and **Teaching slides** produce outputs for reporting. **Patients, costs and utilities** includes individual SVG charts and a ZIP when there are multiple charts.

Check the strategy, units and effective follow-up before interpreting an ICER. Enter an explicit 0 for a zero discount rate. A rejected edit identifies the retained value. Use the numbers in the worked exercises as classroom checks.

Anderson E. Stanciole · Teaching content licensed under CC BY 4.0. See the repository licensing notices.
