# Health Economics ModelLab

ModelLab is a free, offline teaching tool created by Anderson E. Stanciole. Students can build a decision tree, follow a cohort through health states, or attach a cohort to a branch of a decision tree.

**[Download this ModelLab preview](Health_Economics_ModelLab.html?raw=1)** and open the HTML file in a desktop browser. The single file includes the application, examples, chart downloads and Excel and PowerPoint exports.

Preview build: **0.14.0-preview.1** · [Worked student guide](ModelLab_Student_Guide_v0_13.md) · [Changes and verification](ModelLab_Release_Notes_v0_13.md)

In the student editor, open **Sensitivity** beside **Results**. Vary one input across a range or save a named scenario with several changed assumptions. The comparison uses the current model as the base case. Saved scenarios travel with the model JSON.

### Start a class exercise

The two tree modes use the **Strategy** selector at the top of **Build model**. A standalone Markov model opens directly on its single cohort. Choose the arm you want to edit. **Add strategy** makes an independent copy to edit. **Strategy settings** contains its name and initial cost.

**Examples** groups worked models into three labelled bands. Each band offers two examples. Expand **More decision tree examples** for diagnostic testing and vaccination. **Recovery after discharge** and **Procedure and follow-up** use hypothetical figures for teaching.

| Model | First steps |
| --- | --- |
| **Decision tree** | Select an event in the tree showing all strategies. Edit its branches and their probabilities in the table below. Enter costs and health outcomes for endpoints. |
| **Markov model** | Start with one cohort. Enter each state's starting share, cost per cycle and utility in the state table. Edit the transition probabilities below it. |
| **Decision tree + Markov** | Compare treatment strategies, with one cohort on each arm. Select the relevant cohort. Its state and transition tables appear on the same page as the tree. |

Open **Results** to see the rolled-back tree. Choose **Economic comparison** for the cost-effectiveness table. A standalone cohort opens on **Expected outcomes**. Open **Patients, costs and utilities** to see each cycle's state counts, mean utility, costs and QALYs. **Save model JSON** keeps an editable copy that you can reopen with **Open model**. For named parameters and formulas, open the full editor from model settings.

[Download the worked decision tree (JSON)](https://github.com/aes118/health-economics-modellab/raw/refs/heads/main/examples/symptom_follow_up_tree.json) and choose **Open model** to explore the two symptom follow-up pathways.

The [version 0.9 student guide](ModelLab_Student_Guide_v0_9.md) includes worked examples from the earlier interface, with a nested decision tree with hand-calculated pathway costs, a branch-to-cohort check and a worked 68-week treatment comparison. A [printable PDF](ModelLab_Student_Guide_v0_9.pdf) and [quickstart](ModelLab_Quickstart.txt) are available.

### For instructors

[Earlier changes in version 0.11](ModelLab_Release_Notes_v0_11.md) · [Example model files](examples/) · [Source and build instructions](source/README.txt) · [Licensing and attribution](LICENSING-AND-NOTICES.txt)

Original software is licensed under MIT. Original explanatory and teaching text is licensed under CC BY 4.0. Third-party materials retain their own terms.
