# ModelLab student guide · 0.12

Download **Health_Economics_ModelLab.html** and open it in a desktop browser. **Start a model** offers three choices. **Examples** offers two featured exercises for each choice. The **Strategy** selector above the model always selects the strategy you are editing. **Add strategy** copies the selected strategy. Set its name and one-off cost under **Strategy settings**.

## Build a decision tree

1. Start a decision tree. Select the first strategy and click its chance event. Each row is one possible branch. Type probabilities as percentages. The remainder fills itself.
2. Enter 50 for the favourable branch probability, 100 for its cost and 1 for its QALYs. Give the other outcome zero cost and zero QALYs. Keep the initial strategy cost at zero.
3. Repeat for the other strategy with an 80% favourable outcome. In **Results → Economic comparison**, select the first strategy as comparator. The second costs USD 30 more and gains 0.30 QALYs per person, or USD 100 per additional QALY.
4. To extend one branch, select its endpoint and choose **Add chance event**. **Add branch** on the parent event adds a sibling. A later event reached by 30% of people, with a subsequent branch probability of 25%, sends 7.5% of the starting population down that path. **Results → Pathways** shows the calculation.

## Follow a Markov cohort

Open **Examples → Markov model → Recovery after discharge**. Select **Build model**. Read the transition table across each row. It gives the percentages moving from that state to each destination in one cycle. Each row totals 100%. Enter the state's cost per cycle and its utility in the state table.

Open **Results → Patient counts**. Of 1,000 people starting in recovery, 250 have recovered after one year and 420 after two years. **Add strategy** lets you compare a second set of transitions, state rewards and treatment costs. Both strategies start with the same patient population. Select the comparator in **Economic comparison**.

A field labelled **Varies by cycle** has a saved schedule. Open it, choose a period, enter a value and select **Apply value**. Choose **All cycles (replace schedule)** only for a constant across the entire horizon. Changes to cycle length require transition probabilities appropriate to the new interval.

## Follow a decision-tree branch into a cohort

Open **Examples → Decision tree + Markov → Procedure and follow-up**. Select a strategy, then select the cohort on its survival branch. Of 1,000 starting patients, 950 enter follow-up with the standard procedure and 980 with the alternative. The expected cost per starting patient is the procedure cost plus the follow-up cost per entrant multiplied by the proportion entering.

When each strategy starts directly with a cohort at the same fixed entry year, the simple editor applies duration changes to all strategies. When a cohort follows an event, it keeps its own clock. **Cohort follow-up** in the economic results shows entry and end years. For one 68-week cycle, set **Number of cycles** to 1 and **Cycle length (years)** to 1.3076923 using the classroom convention of 52 weeks per year.

## Save, reopen and share

**Save model JSON** downloads the editable model, including unfinished work. **Open model** restores it. **Export → Editable inputs** creates a workbook you can edit and reimport. Change the blue Value cells. **Results & cycle tables** and **Teaching slides** produce outputs for reporting. **Patient counts** includes individual SVG charts and a ZIP when there are multiple charts.

Check the strategy, units and effective follow-up before interpreting an ICER. Enter an explicit 0 for a zero discount rate. A rejected edit identifies the retained value. Use the numbers in the worked exercises as classroom checks.

Anderson E. Stanciole · Teaching content licensed under CC BY 4.0. See the repository licensing notices.
