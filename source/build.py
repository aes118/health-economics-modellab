"""Assemble ModelLab into a single portable, offline HTML file.

Run with Python 3; the produced app itself does not require Python.
"""
from pathlib import Path
import hashlib
import json

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = ROOT / "deliverables"
OUT.mkdir(exist_ok=True)

css = "\n".join((SRC / name).read_text(encoding="utf-8") for name in ("styles.css", "inputs.css", "wizard.css", "results.css", "workspace.css", "student.css", "pathways.css", "simple.css", "student-sensitivity.css"))
body = (SRC / "shell.html").read_text(encoding="utf-8")
scripts = []
script_paths = [ROOT / "vendor" / name for name in ("exceljs.min.js", "pptxgen.bundle.js")]
script_paths += [SRC / name for name in ("engine.js", "templates.js", "charts.js", "inputs.js", "wizard.js", "legal.js", "exports.js", "student.js", "pathways.js", "simple-fields.js", "simple-markov.js", "simple-tree.js", "sensitivity-inputs.js", "sensitivity-analysis.js", "student-sensitivity.js", "app.js")]
for script_path in script_paths:
    name = script_path.name
    content = script_path.read_text(encoding="utf-8").replace("</script", "<\\/script")
    scripts.append(f"<!-- {name} -->\n<script>\n{content}\n</script>")

html = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="An offline classroom workbench for decision trees, cohort Markov models and cost-effectiveness analysis.">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>Health Economics ModelLab</title>
<style>
""" + css + """
</style>
</head>
<body>
<noscript><p style="margin:30px;padding:25px;background:white;border:1px solid #ddd">ModelLab needs JavaScript. Download this HTML file and open it in a desktop web browser to build and run models.</p></noscript>
""" + body + "\n" + "\n".join(scripts) + "\n</body>\n</html>\n"

destination = OUT / "Health_Economics_ModelLab.html"
destination.write_bytes(html.encode("utf-8"))
manifest = {"app": destination.name, "version": "0.14.0-preview.1", "sha256": hashlib.sha256(destination.read_bytes()).hexdigest(), "bytes": destination.stat().st_size}
(OUT / "build_manifest.json").write_bytes((json.dumps(manifest, indent=2) + "\n").encode("utf-8"))
print(json.dumps(manifest))
