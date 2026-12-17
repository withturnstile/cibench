# CI Bench

CI Bench compares CI runners and execution sandboxes by test workload. The explorer shows where the time goes from queue through setup and execution, so teams can choose based on the checks they actually run.

CI Bench is a working name. Turnstile maintains this project and plans to include its reusable sandbox in published comparisons.

The website, benchmark fixtures, workflows, and analysis live together in this repository. [GitHub Pages serves the explorer](https://withturnstile.github.io/cibench/). GitHub Actions keeps individual benchmark runs and their artifacts for review.

## Run locally

The website is static and has no build step.

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Open [the local explorer](http://127.0.0.1:4173/). Measured runs, the default view, show queue, setup and test medians from this repository's own benchmark workflow. Published results list named runner configurations and cite the original measurements for each workload. The sample view demonstrates queue, setup, and test timing using invented numbers. The comparison URL preserves the dataset and filters. Download the selected comparison as CSV or either dataset as JSON.

## Measured runs

`data/measured.json` holds the medians the explorer shows, and `data/measured-raw.json` holds every attempt with its job link. Both are built from runs of the [setup-heavy workflow](.github/workflows/setup-heavy-playwright.yml):

```sh
python3 bench/publish.py RUN_ID [RUN_ID ...]
```

The current release is 5 runs per runner for each of the unit, PostgreSQL integration and Playwright workloads on GitHub-hosted, Blacksmith and Depot, run one workflow at a time and rotated between workloads. Turnstile Sandbox is set up on this repository through `tests.yml`; its row stays empty until it runs all three workloads.

## Published comparisons

[RunnersBench](https://runnersbench.com/) supplies selected 4 vCPU Linux x64 configurations for the Zod test command and cold/cached Plausible Docker builds. Rows cite the [December 16, 2026 UTC benchmark run](https://github.com/lockyer-labs/runnersbench/actions/runs/49693493545). [compiler.dev](https://compiler.dev/benchmarks) supplies whole-workflow timings for selected Testcontainers and Playwright stacks and compares a 2 vCPU GitHub runner with its own 8 vCPU runner. Each table uses one source, keeps its published timing scope, and ranks only configurations with available timings. Runner profile descriptions are descriptive labels for the configuration in each comparison. The dataset has no Turnstile measurements yet.

## Exercise the harness

Python 3 runs the unit and SQLite workloads. The browser workload also needs Node.js, npm, and the host libraries required by [Playwright Chromium](https://playwright.dev/docs/ci). The browser install runs as part of the timed setup.

```sh
python3 bench/run.py unit-smoke --output /tmp/cibench-unit.json
python3 bench/run.py database-smoke --output /tmp/cibench-db.json
python3 bench/run.py browser-smoke --output /tmp/cibench-browser.json
```

The pilot includes small original tests so the phase timer and failure handling can be exercised without cloning external projects. Workload commands are declared in [bench/workloads.json](bench/workloads.json). Each invocation stores a raw attempt including measured setup and test seconds, host metadata, failure phase, and cleanup. The local timer has no external queue or billing data. It records those fields as null. For the SQLite fixture, the prepared path can be exercised by running `python3 -m bench.pilot prepare` before the harness with `--mode prepared`. The browser smoke path currently uses the same setup commands in either mode.

The opt-in [GitHub Actions pilot](.github/workflows/pilot.yml) runs one workload on a configured Linux runner label and uploads one raw JSON artifact per attempt. It requires a repository where the runner is registered. The workflow is manual so a fork can install its own providers and control paid usage.

## Run the setup-heavy Playwright benchmark

The [setup-heavy workflow](.github/workflows/setup-heavy-playwright.yml) installs pinned dependencies and Chromium, builds the fixture app, and seeds a PGlite database running PostgreSQL in-process. It starts the app and runs the same browser tests across configured runners. The workflow uploads raw phase records and a reconciled JSON bundle that adds GitHub job queue and start timestamps.

| Provider | Runner configuration |
| --- | --- |
| GitHub-hosted | Linux x64 public-repository baseline, `ubuntu-24.04`. |
| Blacksmith | Managed 4 vCPU Linux x64 runner. Enabled by default for a manually dispatched run. |
| Depot | Opt-in via the 4 vCPU Depot managed runner. Connect the repo through Depot’s [GitHub Actions runner setup](https://depot.dev/docs/github-actions/quickstart) and confirm the runner group allows public repositories. |

For a baseline-only run:

```sh
gh workflow run setup-heavy-playwright.yml -f blacksmith=false -f depot=false
```

Download the `playwright-results-*` artifact from the workflow run. The output records the actual runner label and the GitHub queue time for each job. Review raw artifacts before promoting a run into the website dataset.

## Pull request tests and Turnstile Sandbox

[tests.yml](.github/workflows/tests.yml) runs the fixture's suite the way an ordinary repository does: a unit job, a PostgreSQL integration job, and a Playwright job, on every pull request and on `main`. Run the same commands locally from `bench/setup-heavy`:

```sh
npm ci
npm run test:unit
npm run build && npm run seed
npm run test:api
npx playwright install chromium && npm run test:e2e
```

Turnstile Sandbox is measured through this workflow instead of a runner label. It reads the pull request jobs on `main` and adds a `turnstile` gate job through its standard setup. In shadow mode every job still runs on GitHub, and each pull request gets a Turnstile Sandbox check with the sandbox timing for the same jobs.

## First measured release

Start with GitHub-hosted Linux x64 as the baseline, two or three replacement runners, and Turnstile on its documented backing runner. Record the backing runner and the integration path for every sandbox. Include two public suites per category, with pinned commits and dependencies. The smoke workloads are for harness checks. Candidate categories:

| Test category | Candidate workload mix | Setup to capture |
| --- | --- | --- |
| Unit | A TypeScript library and a Python library | Checkout, toolchain, dependency install |
| Database integration | A Postgres API and a Postgres plus Redis worker | Service start, migrations, fixture load |
| Browser E2E | A single-node application and a suite with a fixed shard count | Browser dependencies, application build/start, fixtures |

Run matched fresh and prepared configurations in interleaved batches across providers. Keep worker counts, suite coverage, and pass criteria fixed. Record cold resource creation, restore time, and the cost of preparing reusable state and how often it's refreshed. Keep test selection and adaptive sharding out of the first release so the compared configurations execute the same work.

For each measured release, publish a manifest of runner sizes, software versions, provisioned state, date, repeat count, provider credits, and methods. Capture GitHub job timestamps and failed/unavailable jobs outside the work process, then reconcile those records with uploaded attempts. Include job pickup through first-test start in setup, even if some provisioning happened before the harness process ran. Publish the raw attempts alongside comparison outputs. Per-run billed cost should include failures, billing granularity, and stated plan and preparation allocations. Report p95 only with a repeat count that supports it.

Billing collection still needs to be wired. Paid subscriptions, cloud infrastructure, and provider accounts are managed separately from this repo. Before onboarding, confirm each provider permits public benchmarking and document any supplied credits or special configuration.

## References and licensing

- [compiler.dev](https://compiler.dev/benchmarks) compares realistic application stacks with a GitHub-hosted baseline.
- [RunsOn](https://runs-on.com/benchmarks/explore/) offers workload filters and publishes its [harness and raw JSON](https://github.com/runs-on-demo/benchmark-public).
- [RunnersBench](https://github.com/lockyer-labs/runnersbench) publishes its harness under MIT, with individual test, build, cache, and hardware metrics.
- [Turnstile](https://withturnstile.com/) is the visual reference for the warm palette and typography.

The code and sample data in this repository are offered under the [MIT license](LICENSE). Third-party workloads retain their original licenses. The published snapshot attributes measurements to their respective sources.
