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
