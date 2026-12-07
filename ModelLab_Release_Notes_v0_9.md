# ModelLab 0.9

7 December 2026 · Anderson E. Stanciole

## Changes in each model

| Model | Building | Reading the results |
| --- | --- | --- |
| **Decision tree** | Choose a strategy in **Branches**. Its collapsible outline connects each parent to its children. Selecting a node shows its full path, type and relevant inputs. Add another branch at a chance node, add an option at a decision, or split an endpoint into a later event or choice. | **Pathways** shows how the conditional probabilities along a path produce its overall probability. Each path reports expected people and its contributions to the strategy totals. |
| **Markov model** | Enter the starting population, cycle duration and each strategy’s transitions. Open **Follow a state** below a matrix to see where people in the selected state may go in cycle 1. | **Patient counts** follows the cohort across all cycles. In a two-strategy comparison, both labelled SVG charts can be downloaded together. |
| **Decision tree + Markov** | Open **Branches** to follow the sequence of events. Split before an existing cohort or attach a cohort to an endpoint. Select the M node to edit its states and transitions. For compatible cohorts directly under each strategy, **Cohort inputs** provides the shared duration and separate matrices. | Check the probability of reaching an embedded cohort in **Pathways** when the model has an earlier event. **Patient counts** identifies the strategy, path and number of entrants for each cohort. |

### Worked tree

[Download the symptom follow-up model](https://github.com/aes118/health-economics-modellab/raw/refs/heads/main/examples/symptom_follow_up_tree.json) and choose **Open model**. In usual care, 30% have persistent symptoms and 25% of those patients need urgent care. That gives 75 urgent-care visits per 1,000 people. The new programme gives 50 per 1,000. At the exercise’s visit costs, the expected costs are **USD 45** and **USD 30** per starting person. The [student guide](ModelLab_Student_Guide_v0_9.md) walks through building the tree and includes the 68-week Markov exercise.

## Verification

| Check | Verified outcome |
| --- | --- |
| Nested tree | Built a chance event and a later decision in the browser. Twelve sibling branches, selection of the preferred option, conditional path probabilities, Undo, JSON save and reopen all worked. |
| Wide and deep trees | Edited the last of 8,192 sibling branches in the browser, ran the model and reopened its saved file. The engine included the last branch in the expected totals, selected the last option when it was optimal in a separate decision case, and followed 100 nested chance events to the expected outcome. |
| Markov model | Entered independent three-state matrices in the student editor. Starting with 1,000 people in each strategy gave 100 versus 80 in the tested destination state after the first cycle. |
| Combined model | Added a chance event before a cohort and a second cohort further down a branch. The two embedded processes received 250 and 150 people from their strategy’s starting 1,000. Save and reopen reproduced the results. |
| Earlier saved models | Reopened an earlier hybrid, reproduced its strategy results and edited one previously linked transition in the student table without changing the other strategy. Reviewed and reran a saved hybrid with delayed cohort entry and separate entry costs. |
| Offline files and exports | The three-mode browser run recorded zero external requests or uncaught browser errors. Individual SVGs matched their chart ZIP. Ten example input workbooks passed exact round trips. Independent Office readers checked the Excel results and PowerPoint package, and a workbook edited outside ModelLab could be reopened and rerun. |

## Capacity and remaining limits

There is no licence cap or fixed number of sibling branches per chance event or decision. The previous 5,000-node calculation limit has been removed. An 8,192-branch example passed verification. Larger models will depend on the limits below.

The engine still checks nesting depth and rejects a pathway deeper than 150 levels. JSON files are subject to a 30 MiB file-size limit and a 100,000-object reader limit, including arrays. Large trees also depend on browser memory. Detailed Excel and PowerPoint exports have their own size safeguards. Desktop Chromium-based browsers were tested. Safari and physical mobile devices were outside this verification.

[Quickstart](ModelLab_Quickstart.txt) · [Printable student guide](ModelLab_Student_Guide_v0_9.pdf) · [Source and verification commands](source/README.txt) · [Build fingerprint](build_manifest.json)
