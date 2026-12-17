# CI Bench

CI Bench compares CI runners and execution sandboxes by test workload. The explorer shows where the time goes from queue through setup and execution, so teams can choose based on the checks they actually run.

CI Bench is a working name. Turnstile maintains this project and plans to include its reusable sandbox in published comparisons.

## Run locally

The website is static and has no build step.

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Open [the local explorer](http://127.0.0.1:4173/). Published results list named runner configurations and cite the original measurements for each workload. The sample view demonstrates queue, setup, and test timing using invented numbers. Its setup-heavy Playwright scenario illustrates Turnstile, GitHub-hosted, Blacksmith, and Depot side by side. The comparison URL preserves the dataset and filters. Download the selected comparison as CSV or either dataset as JSON.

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

## First measured release

Start with GitHub-hosted Linux x64 as the baseline, two or three replacement runners, and Turnstile on its documented backing runner. Record the backing runner and the integration path for every sandbox. Include two public suites per category, with pinned commits and dependencies. The smoke workloads are for harness checks. Candidate categories:

| Test category | Candidate workload mix | Setup to capture |
| --- | --- | --- |
| Unit | A TypeScript library and a Python library | Checkout, toolchain, dependency install |
| Database integration | A Postgres API and a Postgres plus Redis worker | Service start, migrations, fixture load |
| Browser E2E | A single-node application and a suite with a fixed shard count | Browser dependencies, application build/start, fixtures |

Run matched fresh and prepared configurations in interleaved batches across providers. Keep worker counts, suite coverage, and pass criteria fixed. Record cold resource creation, restore time, and the cost of preparing reusable state and how often it's refreshed. Keep test selection and adaptive sharding out of the first release so the compared configurations execute the same work.

For each measured release, publish a manifest of runner sizes, software versions, provisioned state, date, repeat count, provider credits, and methods. Capture GitHub job timestamps and failed/unavailable jobs outside the work process, then reconcile those records with uploaded attempts. Include job pickup through first-test start in setup, even if some provisioning happened before the harness process ran. Publish the raw attempts alongside comparison outputs. Per-run billed cost should include failures, billing granularity, and stated plan and preparation allocations. Report p95 only with a repeat count that supports it.

Queue capture, billing collection, provider adapters, and measured-data publishing are still to be wired. Paid subscriptions, cloud infrastructure, and provider accounts are managed separately from this repo. Before onboarding, confirm each provider permits public benchmarking and document any supplied credits or special configuration.

## References and licensing

- [compiler.dev](https://compiler.dev/benchmarks) compares realistic application stacks with a GitHub-hosted baseline.
- [RunsOn](https://runs-on.com/benchmarks/explore/) offers workload filters and publishes its [harness and raw JSON](https://github.com/runs-on-demo/benchmark-public).
- [RunnersBench](https://github.com/lockyer-labs/runnersbench) publishes its harness under MIT, with individual test, build, cache, and hardware metrics.
- [Turnstile](https://withturnstile.com/) is the visual reference for the warm palette and typography.

The code and sample data in this repository are offered under the [MIT license](LICENSE). Third-party workloads retain their original licenses. The published snapshot attributes measurements to their respective sources.
