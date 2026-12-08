MODELLAB SOURCE PACKAGE

Release 0.13.2 | 8 December 2026 | Anderson E. Stanciole

Run qa/rollback_13.cjs against the assembled HTML for diagram selection,
full-path payoffs, threshold reversals, ties and Markov representation equivalence.
Run qa/classroom_12.cjs against the assembled HTML for the shared follow-up,
schedule, missing-input, chart and export checks introduced in 0.12.

The strategy bar is shared by both tree modes in src/app.js. The standalone Markov editor operates on one cohort. The example
gallery presents two featured exercises per model type. The hypothetical recovery
and procedure examples are defined in src/templates.js and in the examples folder.
Run qa/gallery_11.cjs with Playwright and Chromium to verify the gallery and
strategy controls against the built app.

EARLY RELEASE DESIGN PRINCIPLE
Design around the current student workflow. Earlier file formats and interface
behaviours may change. Verify saving and reopening work made in this version.
Revisit migration and backward compatibility when classroom use warrants it.

CROSS-MODE RELEASE CHECK
For every student interface change, compare Decision tree, Markov model and
Decision tree + Markov side by side. Run qa/gallery_11.cjs and qa/simple_editor.cjs
against the distributable HTML. Check the placement, labels, keyboard access and
behaviour of the common controls. In the tree modes exercise switching, adding, renaming and removing
a strategy, editing its initial cost, Undo, Results, and JSON save and reopen. Verify
that editing one strategy leaves the other arms intact. Check that embedded cohort
inputs omit tree-building actions, including in a saved pathway with an earlier event. Only the pathway, state
or cohort inputs and their applicable outputs should vary with the model type.

REPRODUCE THIS RELEASE

From this source directory, run:

  python build.py

Use python3 if that is the name of your Python 3 interpreter. The standard
library assembles the UTF-8 HTML with deterministic LF line endings. All
runtime libraries, styles, scripts, icons, examples and licence notices are
embedded in deliverables/Health_Economics_ModelLab.html, beside its generated
build_manifest.json. The repository root contains the published copy of that
HTML and manifest. Use the root HTML for distribution and check its SHA-256
against the manifest after rebuilding.

The default editor shows the diagram and inputs on one page in all three
model types. The tree editor uses pathways.js and simple-tree.js. The
standalone and embedded cohorts share simple-markov.js. Simple fields
display numerical values from the existing model schema. State costs in
the project remain annual rates. The state table shows cost per cycle.
The full editor is accessible through Model settings. The version 0.9
student guide contains worked examples using the previous interface.

Current browser regression (Playwright and Chromium):

  node qa/simple_editor.cjs deliverables/Health_Economics_ModelLab.html

An optional second argument supplies a two-arm decision tree with Markov
cohorts for an additional import, editing and save/reopen check.
Set CHROME_PATH to select a local Chromium executable.

Version 0.9 regression tests for the previous interface:

  node qa/pathways_09.cjs deliverables/Health_Economics_ModelLab.html
  node qa/student_workflow.cjs deliverables/Health_Economics_ModelLab.html
  node qa/branch_capacity_browser.cjs

The capacity browser test opens the published HTML from the repository root.
It edits the last of 8,192 outcomes, runs the tree, saves it, and checks it in
a fresh browser session. Set CHROME_PATH to use a local Chromium executable.
To check wide decisions and nested chance events with Node.js alone, run
  node qa/branch_capacity.cjs

REGRESSION SUITES FROM 0.7

Several test filenames retain "_07" to identify their original scenarios.
The historical descriptions below record earlier releases and controls.

Node.js is a development dependency. For the reference tests, set PYTHON to
the path to your Python 3 executable if python3 is unavailable on your PATH.
No npm installation is needed for these suites or the bundled Office tests.

  node qa/engine.test.cjs
  node qa/migraine.test.cjs
  node qa/hybrid_engine.test.cjs
  node qa/numerics_07.cjs
  node qa/exports_07.cjs deliverables/Health_Economics_ModelLab.html

For the real-browser tests, make the Node package playwright available from
qa/ or NODE_PATH and use an installed Chrome or Chromium. CHROME_PATH selects
the browser for browser_07.cjs and workspace_07.cjs. CHROME_EXECUTABLE_PATH
selects it for student_inputs_browser.cjs, and MODELLAB_BROWSER_CHANNEL
selects the Playwright channel for results_07.cjs (default chrome).
For independent Office readback during browser_07.cjs, set MODELLAB_PYTHON
to a Python environment containing openpyxl and python-pptx. The test uses a
temporary output directory unless supplied explicitly after the HTML path.

  node qa/browser_07.cjs deliverables/Health_Economics_ModelLab.html
  node qa/student_inputs_browser.cjs deliverables/Health_Economics_ModelLab.html
  node qa/results_07.cjs deliverables/Health_Economics_ModelLab.html
  node qa/workspace_07.cjs deliverables/Health_Economics_ModelLab.html

The specified HTML path matters. It exercises the exact distribution with its
bundled exports and content-security policy. browser_07.cjs tests blocked
network access, denied/available browser storage, normal input and file
controls, downloads, import review and recovery. results_07.cjs also mounts
focused chart fixtures in a rendered page.

HISTORY AND ORIGINAL DEVELOPMENT SUITES

Student use requires only Health_Economics_ModelLab.html. There is no build step
and there are no runtime packages to install for that file.

The source folder is included for instructor review and customization.

Source files
  src/engine.js      Numerical model engine and uncertainty calculations
  src/templates.js   Ten fresh editable teaching models, including migraine
  src/charts.js      SVG charts, diagrams and table data
  src/inputs.js      Structure-generated input tables shared by app and wizard
  src/inputs.css     Input-table layout, validation and responsive styles
  src/student.js     Student comparison setup and treatment-specific inputs
  src/student.css    Student comparison layout and inputs
  src/app.js         Model editor, analysis controls, saving and exports
  src/legal.js       Licensing scope, attribution and complete offline licence texts
  src/wizard.js      Six-stage isolated-draft tree and Markov guided builders
  src/wizard.css     Guided-builder layout, controls and responsive styles
  src/styles.css    Responsive and print styles
  src/shell.html    Minimal app mount points
  src/CONTRACT.md   Model schema and mathematical conventions
  src/WIZARD_CONTRACT.md  Wizard API, stages and preservation guarantees
  build.py          Single-file HTML assembler (Python standard library)

Rebuild from inside this source folder:

  python3 build.py

The resulting standalone app appears in deliverables/Health_Economics_ModelLab.html.

Numerical tests (Node.js and Python 3; no npm dependencies):

  node qa/engine.test.cjs
  node qa/migraine.test.cjs
  node qa/hybrid_engine.test.cjs

DOM and SVG tests (development only):

  npm ci --prefix qa
  node qa/ui_test.cjs
  node qa/ui_focused.cjs
  node qa/charts_check.js
  node qa/migraine_charts.cjs
  node qa/wizard_app.cjs
  node qa/wizard_unit.cjs
  node qa/hybrid_charts.cjs
  node qa/hybrid_ui.cjs
  node qa/export_roundtrip.cjs
  node qa/input_tables.cjs
  node qa/input_tables_app.cjs
  node qa/wizard_tables.cjs

Run build.py before ui_test.cjs so it tests the current assembled app.
The chart check creates internal SVG/PNG review images under qa/. These files are
not needed to run the app. The development checks were run with Node.js 24,
jsdom 22.1.0 and Sharp 0.35.5. They are not a substitute for a rendered browser
walkthrough on a classroom machine.

No proprietary TreeAge implementation or file format is included. The app follows
the transparent modelling conventions documented in CONTRACT.md and the guide.

Project file format

JSON schemaVersion remains 1. Optional project.analysis metadata stores comparator,
target, PSA iterations/seed/maximum WTP, and selected one-way parameters. The
calculation engine ignores that UI metadata unless those choices are passed in
the options for an analysis call. Saved JSON files contain inputs, not generated
PSA draws or graph images; outputs can be regenerated from the model and seed.

Version 0.2 adds tree settings.outcome='custom', outcomeLabel and outcomeUnit,
plus optional terminal pathway labels. Custom outcomes require direct payoffs
and are not valid for Markov models. They do not populate lifeYears or qalys.
Tree path records include expectedCost/expectedEffect contribution values.

Wizard API

ModelWizard.open({project,isNew,onComplete,onCancel}) clones the project.
ModelWizard.getDraft() returns a copy; close() never applies it. onComplete
receives (project,{run:true|false}); return false to retain the wizard after a
declined replacement. isOpen() and getStep() support integration and QA.
The six stages validate locally and full engine validation gates completion.
Existing formulas, uncertainty specifications and fields outside the guided
forms remain intact. The main application handles committed model history,
autosave and exports; uncommitted wizard drafts never replace those inputs.

Version 0.3 adds About & licence in the main navigation, Guide and footer.
The software is MIT-licensed; original explanatory and teaching content is
CC BY 4.0, with identified third-party material excluded. The source-package
root includes LICENSE-MIT.txt, LICENSE-CC-BY-4.0.txt and LICENSING-AND-NOTICES.txt.
The complete licence texts are also embedded in src/legal.js so the standalone
HTML remains usable offline. build.py loads legal.js before app.js.

Creator attribution: Anderson E. Stanciole. No public contact email is included.
Suggested citations are academic requests; they do not add MIT conditions or
automatically put students' independent models/results under these licences.
The mathematical engine, model schema and numerical conventions are unchanged.

Version 0.4

Three starting workflows: decision tree, standalone one-strategy Markov cohort,
and tree with Markov branches. Optional tree nodes of type "markov" contain one
Markov project in markovModel. Schema version remains 1; original JSON models
remain valid. See CONTRACT.md for entry timing, chance weighting, shared global
parameters and the conditional versus weighted result records.

  src/exports.js      Offline XLSX input/output and PPTX generation/import API
  vendor/             ExcelJS/PptxGenJS bundles, versions and third-party notices

The build includes vendor bundles before exports.js and app.js. No external
script, font, stylesheet or network call is required. Regenerate with Python 3;
vendor bundles are supplied, so a package install is not needed for the build.
The complete licence text is embedded for offline access.

Additional checks: qa/hybrid_engine.test.cjs, qa/hybrid_charts.cjs and the
workflow/export test files included in this source package. Excel inputs are a
model interchange format; results workbooks are numerical snapshots. Import
validates typed values and the preserved model before the app offers Apply.

Version 0.5

Two primary new-model choices: a plain decision tree and a Markov cohort model.
Combined tree/Markov workflows are available under Advanced. modelKind:'hybrid'
marks an explicitly enabled combined tree; an existing node.type:'markov' also
enables that mode, preserving imports created before this UI flag was introduced.
The flag does not change the engine's project.type or schemaVersion.

New models and missing-currency defaults use USD. Explicit model currencies are
preserved; the historical HIV example remains GBP and the supplied migraine
example remains Cost units. Currency labels do not convert numerical inputs.
New blank tree costs are zero; illustrative probabilities/outcomes still need
review. The first event is labelled Response to treatment, and a visible legend
explains the initial decision, chance events and terminal outcomes.

ModelInputs.render(project, container, {section, embedded, onChange}) generates
tables from the actual model structure. section is all, probabilities, rewards
or settings. onChange receives a full deep-cloned next project plus
{path, oldValue, newValue, label}. The input object is not mutated. Table controls
refresh values and validation in place to retain focus during numerical entry.
Direct-editor callbacks enter the usual history/autosave/stale-result path.
Wizard callbacks update only the isolated draft until the user applies it.
Embedded branch economic settings remain inherited and locked.

The build loads inputs.js before wizard.js and app.js, and inputs.css between
the main app styles and wizard styles. No additional external dependencies are
required. Focused table and workflow tests exercise the new module and its two
host integrations. The numerical conventions and export formats are unchanged.

Version 0.6

New model exposes three equal choices: Decision tree, Markov model, and Decision
tree + Markov. Pure trees cannot add Markov nodes or enable combined mode from
their editor. Previously saved combined models are recognized and preserved.

Input tables use compact cells and a Strategy filter, defaulting to the selected
strategy. All strategies remains available. selectedStrategyId and
onStrategyChange(id) connect that view state to the app and wizard; filtering
does not mutate the project, invalidate analysis or add an undo step. Shared
states, parameters and settings remain shared. Show formulas and details exposes
advanced fields; existing rewards and utility-duration semantics are preserved.
Compound expressions display calculated read-only values with a ƒ marker in
compact mode. Shared values use a p marker and remain directly editable; auto
complements remain editable with a resolved value. Tables use horizontal
overflow without a nested vertical scrolling viewport.

Node colours are decision #2563EB, chance #B45309, terminal #15803D, Markov
#7C3AED. Matching shapes/text appear in the editor, wizard and SVG diagrams.
Exported diagrams include their own visible legend. Colour is supplementary to
shape and labels. All code, styles, examples and export libraries are assembled
into the single distributable HTML. The source ZIP is optional and is not a
student runtime dependency.
