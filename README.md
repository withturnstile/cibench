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

## December 17 snapshot

[45 job records](data/attempts.json) cover all 15 successful dispatches of [the workflow at 992cbcf](https://github.com/withturnstile/cibench/blob/992cbcf3dc9ee880a8fe2e8fe3456d3dce4d2da9/.github/workflows/setup-heavy-playwright.yml). The public repository baseline uses ubuntu-24.04. Each suite ran five times per provider. All 45 jobs passed. The numbers are estimates from logs, in seconds.

| Suite | GitHub Actions | Blacksmith | Depot |
| --- | ---: | ---: | ---: |
| Unit | 7.11 | 8.44 | 7.33 |
| API integration | 11.08 | 10.78 | 9.38 |
| Browser E2E | 16.24 | 13.63 | 12.97 |

To audit a record, follow its job URL. Use the final numeric ID in `gh api repos/withturnstile/cibench/actions/jobs/JOB_ID` for the labels, revision, created_at and started_at. Check `gh run view --repo withturnstile/cibench --job JOB_ID --log` for WORKLOAD, the test phase marker and the final passed message while GitHub retains the logs. The snapshot preserves these timestamps even after log expiry.

[The calculation](src/results.mjs) parses timestamps to milliseconds. Queue runs from job creation to pickup, setup from pickup to `::phase::test`, and tests through `passed: bench-result.json`, including cleanup. Total spans creation through that same message. Each metric uses the third sorted observation. Stacks show the actual phases of the middle total run. Clock skew, whole-second job timestamps, log overhead and a small sample limit precision. The harness JSON uses different timing boundaries and should stay in a separate series.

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

Billing collection and automatic publication still need to be wired. Paid subscriptions, cloud infrastructure, and provider accounts are managed separately from this repo. Before onboarding, confirm each provider permits public benchmarking and document any supplied credits or special configuration.

## References and licensing

- [compiler.dev](https://compiler.dev/benchmarks) compares realistic application stacks with a GitHub-hosted baseline.
- [RunsOn](https://runs-on.com/benchmarks/explore/) offers workload filters and publishes its [harness and raw JSON](https://github.com/runs-on-demo/benchmark-public).
- [RunnersBench](https://github.com/lockyer-labs/runnersbench) publishes its harness under MIT, with individual test, build, cache, and hardware metrics.
- [Turnstile](https://withturnstile.com/) is the visual reference for the warm palette and typography.

The code and sample data in this repository are offered under the [MIT license](LICENSE). Third-party workloads retain their original licenses. The published snapshot attributes measurements to their respective sources.
