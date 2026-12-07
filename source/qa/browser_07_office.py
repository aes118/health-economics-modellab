"""Independent checks of Chromium downloads. Development only: openpyxl, python-pptx."""
import sys
from pathlib import Path
from math import isclose
from xml.etree import ElementTree
from openpyxl import load_workbook
from pptx import Presentation

directory = Path(sys.argv[1])
results = load_workbook(directory / "browser-results.xlsx", read_only=True, data_only=True)


def records(sheet, first_heading):
    rows = iter(sheet.values)
    for row in rows:
        if str(row[0]).lower() == first_heading:
            return [dict(zip(row, data)) for data in rows if data[0] is not None]
    raise AssertionError(f"Heading {first_heading} missing in {sheet.title}")


cea = records(results["CEA"], "strategy id")
costs = {"mono": 44613.850822135435, "combo": 50553.80755933354}
effects = {"mono": 7.979172681814987, "combo": 8.925505082046602}
cycles = records(results["Cycle rewards"], "strategy id")
cohorts = records(results["Cohort by cycle"], "strategy id")
for row in cea:
    arm = row["Strategy ID"]
    assert isclose(row["Cost (GBP)"], costs[arm], abs_tol=1e-8)
    assert isclose(row["Life-years"], effects[arm], abs_tol=1e-10)
    subset = [x for x in cycles if x["Strategy ID"] == arm]
    assert [r["Cycle"] for r in subset] == list(range(21))
    value_key = next(k for k in subset[0] if str(k).startswith("Weighted cycle cost"))
    assert isclose(sum(r[value_key] for r in subset), costs[arm], abs_tol=1e-8)
    states = [x for x in cohorts if x["Strategy ID"] == arm]
    assert len(states) == 4 * 21
    assert {r["Cycle"] for r in states} == set(range(21))
assert len(cea) == 2
assert (directory / "browser-table.csv").read_text(encoding="utf-8-sig").strip()
assert ElementTree.parse(directory / "browser-chart.svg").getroot().tag.endswith("svg")
slides = Presentation(directory / "browser-results.pptx")
assert len(slides.slides) > 2

# Independent spreadsheet editor: change just the number of analysis cycles.
inputs = load_workbook(directory / "browser-inputs.xlsx")
for row in inputs["Settings"]:
    if row[0].value == "/settings/cycles":
        assert row[4].value == 20
        row[4].value = 15
        break
else:
    raise AssertionError("No editable cycle count")
inputs.save(directory / "one-cell-edit.xlsx")
print(f"Read two CEA arms, all {len(cycles)} cycle rewards, {len(cohorts)} state-boundary records and {len(slides.slides)} PowerPoint slides; changed 20 cycles to 15.")
