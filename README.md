# CI Bench

CI Bench compares CI runners and execution sandboxes by test workload. The explorer shows where the time goes from queue through setup and execution, so teams can choose based on the checks they actually run.

Turnstile maintains this project. Its runner is coming soon and is excluded from the measured results.

The website, benchmark fixtures, workflows, and analysis live together in this repository. [GitHub Pages serves the explorer](https://withturnstile.github.io/cibench/). GitHub Actions keeps individual benchmark runs and their artifacts for review.

## Run locally

The website is static and has no build step.

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Open [the local explorer](http://127.0.0.1:4173/). Use the test type and workload controls to choose a suite, then rank by total, queue, setup or test time. Expand a row to audit the individual jobs. Copy a link or export the selection as CSV. Run the snapshot checks with `node --test bench/explorer.test.mjs` on Node 22 or later.

## Daily measurements

[Daily CI benchmarks](.github/workflows/daily.yml) runs at 05:17 UTC on the upstream main branch. Each of five sequential rounds starts 24 Linux x64 jobs, one per provider and workload. This is **120 benchmark jobs a day**, including 40 each on Depot and Blacksmith. Provider usage can be billable. Failures and timeouts are recorded and the remaining rounds continue. Run all jobs again from Actions or start a fresh dispatch with `gh workflow run daily.yml --ref main`. A partial rerun cannot establish a matched snapshot.

The six test workloads are joined by two builds of the [CI Bench image](bench/Dockerfile). Cold builds use Docker's --no-cache flag. The base image may be local. Cached runs first build the same image, change a source comment and rebuild using the local cache. The first build and edit count as setup. Compare build execution to isolate the second build. Zod and Plausible results remain separately labeled third-party snapshots.

[The collector](bench/daily.py) joins GitHub job timestamps with the harness artifacts. Queue covers job creation to pickup, setup covers pickup to command start, and execution is the monotonic command duration. Phase times are milliseconds. jobSeconds covers pickup through completion in whole seconds. Five samples support a median and observed range. Job times have one-second resolution and reflect any provider concurrency limits. Only complete matrices contribute to the report. Individual failures and timeouts count against the workflow pass rate. Cancelled workflows are excluded.

Within the daily workflow, only the collector has repository write access. It requires 120 matching job records and validates the machine size and harness metadata for passing jobs. It replaces a same-day snapshot or appends a new day to [benchmark-history](https://github.com/withturnstile/cibench/tree/benchmark-history), retaining 30 recorded dates in history.json and older data in Git. The workflow calls Pages directly after pushing. Ordinary Pages builds also load that branch, so a design change preserves new results. If deployment fails after the data commit, rerun Publish website without spending more runner minutes.

Local development uses [two real snapshots](data/history.json), the [December 17 baseline](https://github.com/withturnstile/cibench/blob/b78d887/data/measured-raw.json) and the [first 120-job run](https://github.com/withturnstile/cibench/actions/runs/51145875781). Earlier log estimates in data/attempts.json are retained for audit only. To preview live data, stage the site as in pages.yml with history/history.json checked out from benchmark-history. Run `python3 -m unittest bench.test_daily` and `node --test bench/explorer.test.mjs` before publishing.

## Django integration and browser benchmarks

Both suites use a fresh virtual environment, the same hash-verified [Django 5.2.20 source distribution](https://pypi.org/project/Django/5.2.20/) and pinned dependencies. Use Python 3.12 with venv support (3.12.10 in Actions). The browser suite also needs Node.js, npm and Chromium system libraries.

```sh
python3 bench/run.py django-integration --output /tmp/django-integration.json
python3 bench/run.py django-playwright --output /tmp/django-playwright.json
```

- **Integration** uses Django’s own test runner with two processes and in-memory SQLite. The [module list](bench/django-admin/fixture.py) covers queries, aggregation, expressions, prefetch and select-related loading, many-to-many relationships, transactions, updates and admin views. Test database creation is inside the timed test command. Django discovers 1,618 cases, including skips and expected failures. The original three-test PGlite workload remains available as a separate comparison.
- **Browser E2E** runs [46 CI Bench scenarios](bench/django-admin/admin.spec.mjs) against the stock Django admin. Setup installs Playwright 1.57.0 and its Chromium shell, migrates SQLite, seeds 2,500 members, two staff users and 220 groups, and waits for a loopback server. Execution covers login, permissions, search, pagination, sorting, filters, profile changes, audit trails, group creation and deletion, and validation. Each scenario gets a fresh browser context. Two workers share the disposable database and use distinct edit targets. Retries are disabled. For a local smoke test only, set `CIBENCH_LOCAL_CHROMIUM` to an installed Chromium executable. Actions ignores this override.

Both workloads also appear in the manual Setup-heavy Playwright benchmark workflow. Use the workload picker to compare each against the smaller fixture. Each workload has its own history, timings, pass rate and cost estimates.

## Upstream tests and cost estimates

Run `python3 bench/run.py python-upstream --output /tmp/python-result.json` with Python 3.12. CI uses 3.12.10. [The fixture](bench/python_suite.py) verifies the Click 8.1.8 and Packaging 24.2 archives, installs pinned wheels in a temporary environment and runs both pytest suites sequentially. Setup includes downloading and provisioning. Upstream skips and expected failures follow pytest exit codes.

[The estimator](src/economics.mjs) applies the [pinned RunnersBench rates](https://github.com/lockyer-labs/runnersbench/blob/c29efb236a957c58493d851af6ecbc636c81e7cf/providers.json) to each job before summing. GitHub is free for this public repository, with an optional paid 4-core comparison. Blacksmith and paid GitHub round up to whole minutes. Depot uses seconds. The estimator includes failed jobs and divides total modeled spend by successful jobs. Unknown durations suppress paid estimates. No provider invoices, allowances or subscriptions are included.

The timing chart uses the latest complete matrix per UTC date. Reliability and cost include earlier tracked dispatches for the same date. Legacy success-only snapshots are excluded from both metrics. Rolling pass rates pool tracked jobs through the selected date across up to 30 retained dates. They describe the benchmark workflow, including test and setup failures.

## Add a runner

[RunnersBench accepts suggestions](https://github.com/lockyer-labs/runnersbench#adding-a-provider) and documents provider configuration. [RunsOn](https://github.com/runs-on-demo/benchmark-public#readme) documents running a fork and extending its runner list. CI Bench accepts [suggestions and evidence through issues](https://github.com/withturnstile/cibench/issues/new?template=runner.yml). Maintainers review entries before adding them to the website.

1. Fork the repository and enable Actions. Check public benchmarking terms and spend limits. Install the provider only on the fork. Use isolated, ephemeral runners with no persistent credentials and restrict access to trusted workflows.
2. In Settings → Secrets and variables → Actions → Variables, set `CIBENCH_CANDIDATE` to a single Linux x64 runner label. Prefer Ubuntu 24.04, 4 vCPU and 16 GB for comparability. Verify the GitHub baseline size, especially on private repositories.
3. In Actions → Setup-heavy Playwright benchmark, check candidate, uncheck providers you have not installed and select the workload. Alternate the three suites for five rounds at one commit. Wait for each dispatch to finish before starting the next. From a checkout of the fork, the following launches one comparison. Replace OWNER and the workload as needed.

```sh
gh workflow run setup-heavy-playwright.yml --repo OWNER/cibench \
  -f workload=project-domain-unit -f candidate=true -f blacksmith=false -f depot=false
```

4. Include `project-domain-unit`, `project-api-integration` and `setup-heavy-playwright`. Save the `playwright-results-*` bundles, including failed attempts and any missing jobs. Review files for secrets before sharing. Submit the job links, bundles, revision, runner label, backing hardware, software, cache policy, affiliation and credits in the issue. Keep the suite, workers and pass criteria unchanged. Proposals without measurements are welcome too.

## External comparisons and archive

The [archive](archive.html) retains earlier third-party comparisons and fictional scenarios, including a Turnstile mockup. Synthetic numbers never enter the measured leaderboard.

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

## Future release guidelines

Start with GitHub-hosted Linux x64 as the baseline, two or three replacement runners, and Turnstile on its documented backing runner. Record the backing runner and the integration path for every sandbox. Include two public suites per category, with pinned commits and dependencies. The smoke workloads are for harness checks. Candidate categories:

| Test category | Candidate workload mix | Setup to capture |
| --- | --- | --- |
| Unit | A TypeScript library and a Python library | Checkout, toolchain, dependency install |
| Database integration | A Postgres API and a Postgres plus Redis worker | Service start, migrations, fixture load |
| Browser E2E | A single-node application and a suite with a fixed shard count | Browser dependencies, application build/start, fixtures |

Run matched fresh and prepared configurations in interleaved batches across providers. Keep worker counts, suite coverage, and pass criteria fixed. Record cold resource creation, restore time, and the cost of preparing reusable state and how often it's refreshed. Keep test selection and adaptive sharding out of the first release so the compared configurations execute the same work.

For each measured release, publish a manifest of runner sizes, software versions, provisioned state, date, repeat count, provider credits, and methods. Capture GitHub job timestamps and failed/unavailable jobs outside the work process, then reconcile those records with uploaded attempts. Include job pickup through first-test start in setup, even if some provisioning happened before the harness process ran. Publish the raw attempts alongside comparison outputs. Per-run billed cost should include failures, billing granularity, and stated plan and preparation allocations. Report p95 only with a repeat count that supports it.

Billing collection remains separate from daily publication. Paid subscriptions, cloud infrastructure, and provider accounts are managed separately from this repo. Before onboarding, confirm each provider permits public benchmarking and document any supplied credits or special configuration.

## References and licensing

- [compiler.dev](https://compiler.dev/benchmarks) compares realistic application stacks with a GitHub-hosted baseline.
- [RunsOn](https://runs-on.com/benchmarks/explore/) offers workload filters and publishes its [harness and raw JSON](https://github.com/runs-on-demo/benchmark-public).
- [RunnersBench](https://github.com/lockyer-labs/runnersbench) publishes its harness under MIT, with individual test, build, cache, and hardware metrics.
- [Turnstile](https://withturnstile.com/) is the visual reference for the warm palette and typography.

The code and sample data in this repository are offered under the [MIT license](LICENSE). Third-party workloads retain their original licenses. The published snapshot attributes measurements to their respective sources.
