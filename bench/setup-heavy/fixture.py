"""Build or restore the benchmark fixture, then run Playwright."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

SOURCE = Path(__file__).resolve().parent


def state():
    return Path(os.environ["CIBENCH_FIXTURE_STATE"]).resolve()


def revision():
    digest = hashlib.sha256()
    for path in sorted(SOURCE.rglob("*")):
        if not path.is_file() or "node_modules" in path.parts or "__pycache__" in path.parts:
            continue
        digest.update(path.relative_to(SOURCE).as_posix().encode())
        digest.update(path.read_bytes())
    digest.update(subprocess.check_output(["node", "--version"]))
    return digest.hexdigest()


def command(directory, *args, env=None):
    subprocess.run(args, cwd=directory, env=env, check=True)


def browser_env(fixture):
    return {**os.environ, "PLAYWRIGHT_BROWSERS_PATH": str(fixture / "browsers")}


def prepare(fixture, browser=True):
    fixture.mkdir(parents=True, exist_ok=True)
    work = fixture / "app"
    shutil.copytree(SOURCE, work, ignore=shutil.ignore_patterns("node_modules", "__pycache__"))
    command(work, "npm", "ci", "--cache", str(fixture / "npm-cache"))
    if browser:
        command(work, "npm", "exec", "--", "playwright", "install", "--only-shell", "chromium", env=browser_env(fixture))
    command(work, "npm", "run", "build")
    command(work, "npm", "run", "seed")


def setup(browser=True):
    workspace = state()
    workspace.mkdir(parents=True, exist_ok=True)
    prepared_root = os.getenv("CIBENCH_PREPARED_ROOT")
    prepared = Path(prepared_root).resolve() / revision() if prepared_root else None
    fixture = workspace / "fixture"
    hit = bool(browser and prepared and (prepared / "ready").is_file())
    if hit:
        shutil.copytree(prepared, fixture, symlinks=True)
    else:
        prepare(fixture, browser)
    with (workspace / "server.log").open("w") as log:
        process = subprocess.Popen(
            ["node", "server.mjs"], cwd=fixture / "app", stdout=log, stderr=subprocess.STDOUT,
            start_new_session=True,
        )
    (workspace / "server.pid").write_text(str(process.pid))
    try:
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            lines = (workspace / "server.log").read_text().splitlines()
            if lines and lines[0].isdigit():
                base_url = f"http://127.0.0.1:{lines[0]}"
                with urllib.request.urlopen(f"{base_url}/health", timeout=3) as response:
                    if response.read() == b"ready":
                        (workspace / "fixture.json").write_text(json.dumps({
                            "baseUrl": base_url, "preparedHit": hit,
                        }))
                        return
            if process.poll() is not None:
                break
            time.sleep(0.15)
        raise RuntimeError(f"Project directory did not become ready. See {workspace / 'server.log'}")
    except BaseException:
        if process.poll() is None:
            process.terminate()
        raise


def test(browser=True):
    workspace = state()
    fixture = workspace / "fixture"
    metadata = json.loads((workspace / "fixture.json").read_text())
    env = {**browser_env(fixture), "CIBENCH_BASE_URL": metadata["baseUrl"]}
    cmd = ("npm", "test") if browser else ("node", "--test", "projects.integration.mjs")
    command(fixture / "app", *cmd, env=env)


def prewarm(target):
    directory = Path(target).resolve()
    directory.mkdir(parents=True, exist_ok=True)
    root = directory / revision()
    if (root / "ready").exists():
        return
    with tempfile.TemporaryDirectory(prefix="prepare-", dir=directory) as scratch:
        fixture = Path(scratch) / "fixture"
        prepare(fixture)
        (fixture / "ready").touch()
        try:
            fixture.rename(root)
        except OSError:
            if not (root / "ready").is_file():
                raise


if __name__ == "__main__":
    if sys.argv[1:] == ["setup"]:
        setup()
    elif sys.argv[1:] == ["test"]:
        test()
    elif sys.argv[1:] == ["setup-api"]:
        setup(browser=False)
    elif sys.argv[1:] == ["test-api"]:
        test(browser=False)
    elif len(sys.argv) == 3 and sys.argv[1] == "prewarm":
        prewarm(sys.argv[2])
    else:
        sys.exit("Expected setup, test, or prewarm DIRECTORY")
