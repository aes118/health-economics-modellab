# ModelLab 0.11

8 December 2026 · Anderson E. Stanciole

### Choosing a strategy

All three student editors now begin with the same strategy selector. **Add strategy** creates an independent copy of the selected arm. Under **Strategy settings**, change its name or initial cost, or remove it. A tree shows the selected arm’s pathway below the selector. A Markov model shows its states and transitions. Selecting a cohort on a combined pathway opens the same state and transition editor. An embedded cohort can also have a separate cost charged only to patients who enter it. Its student editor now ends with the cohort settings. The controls for inserting an event or decision before the cohort have been removed from this panel. Earlier pathways with those structures can still be opened, edited and evaluated.

### Choosing a worked example

The **Examples** window has three labelled bands and two featured examples in each. **More decision tree examples** opens diagnostic testing and vaccination. All six earlier examples remain available.

![Worked examples grouped by the three model types](docs/worked-examples.png)

The two new models use hypothetical classroom assumptions.

| Model | Teaching check |
| --- | --- |
| [Recovery after discharge](examples/recovery_markov.json) | Of 1,000 patients initially recovering, 250 have recovered after one year and 420 after two years. |
| [Procedure and follow-up](examples/procedure_follow_up.json) | Of 1,000 patients receiving each procedure, 950 or 980 enter follow-up. Each arm’s total cost equals its initial procedure cost plus the cost of follow-up weighted by its entry probability. |

### Verification

The [cross-mode browser test](source/qa/gallery_11.cjs) opens all eight examples, checks their results, and exercises the common controls in a tree, a Markov model and a combined model. It switches strategies using the keyboard, creates an independent copy, edits its name and cost, removes it, undoes the removal and checks the saved model after reopening. The [student editing test](source/qa/simple_editor.cjs) also checks branch, state and transition edits. The release checks run on the self-contained HTML in offline desktop Chromium. A narrow viewport is included. Safari and physical mobile devices were outside this verification.
