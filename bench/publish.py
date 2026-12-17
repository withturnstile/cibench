"""Build the website's measured dataset from benchmark workflow runs.

Usage: python3 bench/publish.py RUN_ID [RUN_ID ...]

Downloads each run's reconciled result bundle with the GitHub CLI (kept in
$CIBENCH_DOWNLOADS when set, so a rerun skips finished downloads), then writes
data/measured.json (medians per runner) and data/measured-raw.json (every attempt).
"""
import json
import os
from pathlib import Path
from statistics import median
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent.parent
REPO = "withturnstile/cibench"
WORKFLOW_URL = f"https://github.com/{REPO}/actions/workflows/setup-heavy-playwright.yml"

RUNNERS = [
    {"id": "github", "name": "GitHub-hosted", "profile": "Standard hosted VM · 4 vCPU / 16 GB", "label": "ubuntu-24.04"},
    {"id": "blacksmith", "name": "Blacksmith", "profile": "Managed CI VM · 4 vCPU / 16 GB", "label": "blacksmith-4vcpu-ubuntu-2404"},
    {"id": "depot", "name": "Depot", "profile": "Managed CI VM · 4 vCPU / 16 GB", "label": "depot-ubuntu-24.04-4"},
    {"id": "turnstile", "name": "Turnstile", "profile": "Reusable sandbox · prepared environment"},
]
PENDING = {"turnstile": "Not measured yet"}
SCENARIO = (
    "Each runner ran the same commit through the same harness (bench/run.py) in one workflow run, so the runners "
    "started together. Runs were spread over time and rotated between workloads. GitHub-hosted, Blacksmith and Depot "
    "start from a fresh VM on every run, with no dependency cache."
)
CAVEAT = (
    "{runs} per runner is enough for a median, not for a p95. Queue time has one-second resolution. "
    "Turnstile Sandbox is set up on this repository, and its results will be added once it runs all three workloads."
)

WORKLOADS = {
    "project-domain-unit": {
        "category": ("unit", "Unit"),
        "title": "Node test runner · project rules",
        "description": "Two Node.js unit tests for project-name validation and search escaping. Setup is checkout and the runner's own Node.js, so this mostly measures how fast a job starts.",
    },
    "project-api-integration": {
        "category": ("integration", "Integration"),
        "title": "PostgreSQL API · seeded database",
        "description": "Installs dependencies, builds the app, seeds 50,000 rows into PGlite (PostgreSQL in-process), starts the API, then runs three HTTP tests against it.",
    },
    "setup-heavy-playwright": {
        "category": ("e2e", "Browser E2E"),
        "title": "Playwright · setup-heavy web app",
        "description": "Installs dependencies and Chromium, builds the app, seeds 50,000 rows into PGlite, starts the app, then runs two Chromium tests with two workers.",
    },
}


def bundles(run_ids, scratch):
    for run_id in run_ids:
        target = scratch / run_id
        if not any(target.glob("*/benchmark-results.json")):
            subprocess.run(["gh", "run", "download", run_id, "-R", REPO, "-p", "playwright-results-*", "-D", str(target)], check=True)
        for path in target.glob("*/benchmark-results.json"):
            bundle = json.loads(path.read_text())
            for row in bundle["measurements"]:
                yield bundle["workload"], run_id, row


def runs_label(count):
    return f"{count} run" if count == 1 else f"{count} runs"


def rounded(values):
    return round(median(values), 1) if values else None


def summary(runner, attempts):
    if runner in PENDING:
        return {"runner": runner, "queue": None, "setup": None, "tests": None, "total": None, "passed": None, "attempts": None, "status": PENDING[runner]}
    passing = [a for a in attempts if a["status"] == "passed"]
    totals = [a["queue"] + a["setup"] + a["tests"] for a in passing]
    return {
        "runner": runner,
        "queue": rounded([a["queue"] for a in passing]),
        "setup": rounded([a["setup"] for a in passing]),
        "tests": rounded([a["tests"] for a in passing]),
        "total": rounded(totals),
        "passed": len(passing),
        "attempts": len(attempts),
    }


def main(run_ids):
    raw = []
    with tempfile.TemporaryDirectory() as temporary:
        scratch = Path(os.environ.get("CIBENCH_DOWNLOADS") or temporary)
        for workload, run_id, row in bundles(run_ids, scratch):
            phases = (row.get("queueSeconds"), row.get("setupSeconds"), row.get("testSeconds"))
            passed = row.get("status") == "passed" and None not in phases
            raw.append({
                "workload": workload, "runner": row["runner"], "runId": run_id, "jobUrl": row.get("jobUrl"),
                "status": "passed" if passed else row.get("status", "failed"),
                "queue": phases[0], "setup": phases[1], "tests": phases[2],
                "host": row.get("host"), "revision": row.get("revision"),
            })
    raw.sort(key=lambda a: (a["workload"], a["runner"], a["runId"]))
    runs = sorted({a["runId"] for a in raw})
    dates = subprocess.run(["gh", "run", "view", runs[0], "-R", REPO, "--json", "createdAt", "--jq", ".createdAt[:10]"], capture_output=True, text=True, check=True).stdout.strip()

    categories = {}
    for workload_id, meta in WORKLOADS.items():
        attempts = [a for a in raw if a["workload"] == workload_id]
        per_runner = max([sum(1 for a in attempts if a["runner"] == r["id"]) for r in RUNNERS] or [0])
        category_id, label = meta["category"]
        categories.setdefault(category_id, {"id": category_id, "label": label, "workloads": []})["workloads"].append({
            "id": workload_id,
            "title": meta["title"],
            "description": meta["description"],
            "source": {
                "name": "CI Bench workflow",
                "url": WORKFLOW_URL,
                "note": f"Measured {dates} · {runs_label(per_runner)} per runner · medians of passing runs",
            },
            "scenario": SCENARIO,
            "caveat": CAVEAT.format(runs=runs_label(per_runner).capitalize()),
            "results": {"fresh": [summary(r["id"], [a for a in attempts if a["runner"] == r["id"]]) for r in RUNNERS]},
        })

    dataset = {"schemaVersion": 1, "kind": "measured", "runners": RUNNERS, "categories": [categories[c] for c in ("unit", "integration", "e2e")]}
    (ROOT / "data/measured.json").write_text(json.dumps(dataset, indent=2, ensure_ascii=False) + "\n")
    (ROOT / "data/measured-raw.json").write_text(json.dumps({"schemaVersion": 1, "runs": runs, "attempts": raw}, indent=2, ensure_ascii=False) + "\n")
    print(f"Wrote {len(raw)} attempts from {len(runs)} runs.")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    main(sys.argv[1:])
