"""Join benchmark attempt artifacts with GitHub job timestamps."""
from datetime import datetime
import json
from pathlib import Path
import sys


def epoch(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp() if value else None


def elapsed(start, end):
    if start is None or end is None or end < start:
        return None
    return round(end - start, 3)


def collect(jobs, raw_directory, workload="setup-heavy-playwright"):
    raw_rows = {}
    for artifact in raw_directory.glob("*/bench-result.json"):
        row = json.loads(artifact.read_text())
        if row.get("workload") != workload:
            raise ValueError(f"Artifact {artifact} is for a different workload.")
        raw_rows[row["runner"]] = row

    rows = []
    gate = next((job for job in jobs if job["name"] == "turnstile-gate"), {})
    gate_seconds = elapsed(epoch(gate.get("created_at")), epoch(gate.get("completed_at")))
    for job in jobs:
        if not job["name"].startswith("benchmark-"):
            continue
        runner = job["name"].removeprefix("benchmark-")
        row = raw_rows.get(runner, {"runner": runner, "status": job.get("conclusion") or "missing"})
        created = epoch(job.get("created_at"))
        started = epoch(job.get("started_at"))
        row["queueSeconds"] = elapsed(created, started) if job.get("conclusion") != "skipped" else None
        row["measuredSetupSeconds"] = row.get("setupSeconds")
        row["setupSeconds"] = elapsed(started, row.get("testStartedUnixSeconds"))
        if runner == "turnstile":
            row["dispatchGateSeconds"] = gate_seconds
        row["jobUrl"] = job.get("html_url")
        row["runnerLabels"] = job.get("labels", [])
        row["jobConclusion"] = job.get("conclusion")
        rows.append(row)
    return {"schemaVersion": 1, "workload": workload, "measurements": rows}


if __name__ == "__main__":
    _, jobs_path, artifacts_dir, output_path, *options = sys.argv
    jobs = json.loads(Path(jobs_path).read_text())
    bundle = collect(jobs, Path(artifacts_dir), *options)
    Path(output_path).write_text(json.dumps(bundle, indent=2) + "\n")
