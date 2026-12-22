import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { measure, summarize } from '../src/results.mjs';

const rows = JSON.parse(readFileSync(new URL('../data/attempts.json', import.meta.url)));
const runners = ['github', 'blacksmith', 'depot'];
const workloads = ['project-domain-unit', 'project-api-integration', 'setup-heavy-playwright'];

test('the snapshot contains five matched dispatches per suite', () => {
  assert.equal(new Set(rows.map((row) => row.revision)).size, 1);
  assert.equal(new Set(rows.map((row) => row.job)).size, 45);
  for (const workload of workloads) {
    const suite = rows.filter((row) => row.workload === workload);
    const groups = Object.groupBy(suite, (row) => row.job.split('/job/')[0]);
    assert.equal(Object.keys(groups).length, 5);
    for (const group of Object.values(groups)) {
      assert.deepEqual(group.map((row) => row.runner).sort(), [...runners].sort());
      for (const row of group) {
        const { total, queue, setup, tests } = measure(row);
        assert.equal(total, queue + setup + tests);
      }
    }
  }
});

test('phase rankings are independent of total rankings', () => {
  const unit = rows.filter((row) => row.workload === workloads[0]);
  const times = (key) => runners.map((id) => summarize(unit, { id }, key).value);
  assert.deepEqual(times('total'), [7108, 8437, 7331]);
  assert.deepEqual(times('tests'), [315, 114, 63]);
  assert.throws(() => measure({ ...rows[0], test: 'invalid' }));
  assert.throws(() => summarize([], { id: 'depot' }, 'total'));
});

import { seriesFor, trend } from '../src/history.mjs';

test('daily medians use measured timings and omit dates without that suite', () => {
  const days = JSON.parse(readFileSync(new URL('../data/history.json', import.meta.url)));
  const providers = runners.map((id) => ({ id, name: id }));
  const history = seriesFor(days, 'project-domain-unit', providers, 'total');
  assert.deepEqual(
    history[0].results.map((r) => r.value),
    [7108, 8437, 7332],
  );
  assert.equal(seriesFor(days.slice(0, 1), 'app-cold', providers, 'total').length, 0);
  assert.match(trend(history, providers, days[0]), /2026-12-17/);
  assert.throws(() => measure({ ...days[0].rows[0], queue: -1 }));
});

import { jobCost, outcomes } from '../src/economics.mjs';

test('job charges round by provider before aggregating and support free GitHub', () => {
  const job = { status: 'success', jobSeconds: 61, runner: 'github' };
  assert.equal(jobCost(job, 'public'), 0);
  assert.equal(jobCost(job, 'paid'), 0.024);
  assert.equal(jobCost({ ...job, runner: 'blacksmith' }, 'paid'), 0.016);
  assert.equal(jobCost({ ...job, runner: 'depot' }, 'paid').toFixed(5), '0.01220');
  assert.equal(jobCost({ ...job, jobSeconds: null }, 'paid'), null);
});

test('failures affect pass rate and cost, never successful timings', () => {
  const pass = {
    workload: 'unit',
    runner: 'blacksmith',
    status: 'success',
    jobSeconds: 10,
    job: rows[0].job,
    queue: 1000,
    setup: 500,
    tests: 200,
  };
  const failed = { ...pass, status: 'failure', jobSeconds: 61 };
  const jobs = [pass, { ...pass, tests: 400 }, { ...pass, tests: 600 }, { ...pass, tests: 800 }, failed];
  const stats = outcomes([{ rows: jobs }], 'unit', 'blacksmith', 'paid');
  assert.equal(stats.passRate, 0.8);
  assert.equal(stats.perPass, 0.012);
  assert.equal(summarize(jobs, { id: 'blacksmith' }, 'total').value, 2000);
  assert.equal(summarize(Array(5).fill(failed), { id: 'blacksmith' }, 'total').value, null);
  assert.equal(outcomes([{ rows: [failed] }], 'unit', 'blacksmith', 'paid').perPass, null);
  const repeated = outcomes(
    [{ rows: [pass], earlier: [failed] }, { rows: [{ ...pass, status: undefined }] }],
    'unit',
    'blacksmith',
    'paid',
  );
  assert.equal(repeated.passRate, 0.5);
  assert.equal(repeated.perPass, 0.024);
});

test('the 120-job seed has complete billing inputs and identifiable suite runs', () => {
  const days = JSON.parse(readFileSync(new URL('../data/history.json', import.meta.url)));
  const day = days.find(d => d.run === '51145875781');
  assert.equal(new Set(day.rows.map(job => job.job)).size, 120);
  const suites = new Set(day.rows.map(job => job.workload));
  assert.equal(suites.size, 8);
  assert.ok(suites.has('django-integration'));
  assert.ok(suites.has('django-playwright'));
  for (const suite of suites) {
    for (const runner of runners) {
      const result = outcomes([{rows:day.rows}], suite, runner, 'paid');
      assert.equal(result.jobs.length, 5);
      assert.ok(result.perPass > 0);
    }
  }
});
