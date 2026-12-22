"""Run a CI Bench workload and write one raw attempt as JSON."""
import argparse
import json
import os
from pathlib import Path
import platform
import signal
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parent.parent


def execute(commands, env, timeout):
    deadline = time.monotonic() + timeout
    for command in commands:
        try:
            remaining = max(0.01, deadline - time.monotonic())
            subprocess.run(command, cwd=ROOT, env=env, timeout=remaining, check=True)
        except (OSError, subprocess.SubprocessError) as error:
            return str(error)
    return None


def main():
    specs = json.loads((ROOT / "bench/workloads.json").read_text())
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workload", choices=specs)
    parser.add_argument("--runner", default="local", help="Runner configuration ID")
    parser.add_argument("--mode", choices=("fresh", "prepared"), default="fresh")
    parser.add_argument("--output", type=Path, default=Path("bench-result.json"))
    args = parser.parse_args()
    workload = specs[args.workload]
    env = {**os.environ, "CIBENCH_MODE": args.mode}
    fixture_workloads = {"setup-heavy-playwright", "project-api-integration"}
    isolated = fixture_workloads | {"python-upstream", "django-integration", "django-playwright"}
    fixture = tempfile.TemporaryDirectory(prefix="cibench-") if args.workload in isolated else None
    if fixture:
        env["CIBENCH_FIXTURE_STATE"] = fixture.name

    revision = subprocess.run(
        ["git", "rev-parse", "--verify", "HEAD"], cwd=ROOT, capture_output=True, text=True
    )
    record = {
        "schemaVersion": 1,
        "workload": args.workload,
        "category": workload["category"],
        "runner": args.runner,
        "mode": args.mode,
        "revision": revision.stdout.strip() if revision.returncode == 0 else None,
        "host": {"os": platform.platform(), "arch": platform.machine(), "logicalCpus": os.cpu_count()},
        "source": {
            "runId": os.getenv("GITHUB_RUN_ID"),
            "attempt": os.getenv("GITHUB_RUN_ATTEMPT"),
        },
        "queueSeconds": None,
        "setupSeconds": None,
        "testSeconds": None,
        "cleanupSeconds": None,
        "costUsd": None,
        "status": "passed",
    }
    try:
        for phase in ("setup", "test"):
            if phase == "test":
                record["testStartedUnixSeconds"] = time.time()
            started = time.monotonic()
            print(f"::phase::{phase}", flush=True)
            error = execute(workload[phase], env, workload["timeoutSeconds"])
            record[f"{phase}Seconds"] = round(time.monotonic() - started, 3)
            if error:
                record.update(status="failed", failedPhase=phase, failure=error)
                break
    finally:
        started = time.monotonic()
        cleanup_error = execute(workload.get("cleanup", []), env, 30)
        if fixture:
            workspace = Path(fixture.name)
            fixture_metadata = workspace / "fixture.json"
            record["requestedMode"] = record["mode"]
            if args.workload in fixture_workloads:
                record["mode"] = None
            if fixture_metadata.exists():
                metadata = json.loads(fixture_metadata.read_text())
                record["preparedHit"] = metadata["preparedHit"]
                record["mode"] = "prepared" if record["preparedHit"] else "fresh"
            server_pid = workspace / "server.pid"
            if server_pid.exists():
                try:
                    os.kill(int(server_pid.read_text()), signal.SIGTERM)
                except ProcessLookupError:
                    pass
            fixture.cleanup()
        record["cleanupSeconds"] = round(time.monotonic() - started, 3)
        if cleanup_error:
            record["cleanupFailure"] = cleanup_error
            if record["status"] == "passed":
                record.update(status="failed", failedPhase="cleanup")
        args.output.parent.mkdir(parents=True, exist_ok=True)
        temporary = args.output.with_suffix(".tmp")
        temporary.write_text(json.dumps(record, indent=2) + "\n")
        temporary.replace(args.output)
    print(f"{record['status']}: {args.output}")
    return 0 if record["status"] == "passed" else 1


if __name__ == "__main__":
    sys.exit(main())
