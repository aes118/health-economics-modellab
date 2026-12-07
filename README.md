# Health Economics ModelLab

ModelLab is a free, offline teaching tool created by Anderson E. Stanciole. Students can build a decision tree, follow a cohort through health states, or attach a cohort to a branch of a decision tree.

**[Download ModelLab](https://github.com/aes118/health-economics-modellab/raw/refs/heads/main/Health_Economics_ModelLab.html)** and open the HTML file in a desktop browser. The single file includes the application, examples, chart downloads and Excel and PowerPoint exports.

### Start a class exercise

| Model | First steps |
| --- | --- |
| **Decision tree** | Choose a strategy under **Build model → Branches**. Select a node in the outline. Add an outcome at this level or split an endpoint into a later event or decision. |
| **Markov model** | Set the starting population and cycle duration. Enter each strategy's transition probabilities. Follow one state to read its possible destinations and run the model for the full cohort. |
| **Decision tree + Markov** | Build the event pathway. Select the branch that leads to a cohort, edit its Markov process, and check the number of patients reaching it. |

**Compare two strategies** starts a cohort comparison with shared time settings and separate treatment matrices. **Save model JSON** keeps an editable copy. Open it later with **Open model**.

[Download the worked decision tree (JSON)](https://github.com/aes118/health-economics-modellab/raw/refs/heads/main/examples/symptom_follow_up_tree.json) and choose **Open model** to explore the two symptom follow-up pathways.

The [student guide](ModelLab_Student_Guide_v0_9.md) includes a nested decision tree with hand-calculated pathway costs, a branch-to-cohort check and a worked 68-week treatment comparison. A [printable PDF](ModelLab_Student_Guide_v0_9.pdf) and [quickstart](ModelLab_Quickstart.txt) are available.

### For instructors

[Changes, tests and limits in version 0.9](ModelLab_Release_Notes_v0_9.md) · [Example model files](examples/) · [Source and build instructions](source/README.txt) · [Licensing and attribution](LICENSING-AND-NOTICES.txt)

Original software is licensed under MIT. Original explanatory and teaching text is licensed under CC BY 4.0. Third-party materials retain their own terms.
