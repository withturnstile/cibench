import { comparison, jobCost, usd } from './economics.mjs';
import { phases, summarize } from './results.mjs';

import { dateLabel, distribution, seriesFor, time, trend } from './history.mjs';

const $ = (id) => document.getElementById(id);
const suites = [
  ['unit', 'Unit tests', 'project-domain-unit', 'Node.js · Project validation'],
  ['integration', 'Integration tests', 'django-integration', 'Django · ORM and admin views'],
  ['integration', 'Integration tests', 'project-api-integration', 'PostgreSQL · API integration'],
  ['e2e', 'Browser E2E', 'django-playwright', 'Django admin · Playwright'],
  ['e2e', 'Browser E2E', 'setup-heavy-playwright', 'Playwright · Chromium'],
  ['container', 'Docker builds', 'app-cold', 'CI Bench · Cold build'],
  ['container', 'Docker builds', 'app-cached', 'CI Bench · Cached rebuild'],
  ['container', 'Docker builds', 'container-cold', 'Plausible · Cold build'],
  ['container', 'Docker builds', 'container-cached', 'Plausible · Cached rebuild'],
  ['unit', 'Unit tests', 'python-upstream', 'Python · Click + Packaging'],
  ['unit', 'Unit tests', 'vitest', 'Zod · Vitest'],
];
const descriptions = {
  'django-integration':
    '1,618 tests across nine Django 5.2.20 modules. Two processes run database queries, joins, transactions and admin views against SQLite.',
  'django-playwright':
    '46 browser scenarios against Django 5.2.20 admin. Two Chromium workers exercise sign-in, read-only access, filters, profile edits, permissions and audit history.',
  'python-upstream':
    'Run the upstream Click 8.1.8 and Packaging 24.2 pytest suites on Python 3.12.10. Setup verifies source archives and installs locked dependencies in a fresh environment.',
  'project-domain-unit':
    'Two Node.js tests validate project names and search patterns. No dependency install.',
  'project-api-integration': 'Three HTTP tests exercise a PostgreSQL API with 50,000 seeded records.',
  'setup-heavy-playwright':
    'Two Chromium workers test search and project creation after a fresh install, build and database seed.',
  'app-cold':
    'Build the app image with Docker layer caching disabled. The base image may already be present.',
  'app-cached':
    'Setup includes a cold build and a source edit. Select build execution to isolate the rebuild.',
};
const labels = { queue: 'Queue', setup: 'Setup', tests: 'Tests', total: 'Total time' };
const params = new URLSearchParams(location.search);
if (params.get('plan') === 'paid') $('plan').value = 'paid';
if (['published', 'sample'].includes(params.get('dataset'))) {
  location.replace('./archive.html' + location.search + location.hash);
}
let suite =
  suites.find((s) => s[2] === params.get('workload')) ??
  suites.find((s) => s[0] === params.get('category')) ??
  suites[0];
if (Object.hasOwn(labels, params.get('metric'))) $('metric').value = params.get('metric');

function detail(row) {
  return `<div class="detail"><code>${row.runner.label}</code>
    ${
      row.attempts
        ? `<table><thead><tr><th>Job</th><th>Queue</th><th>Setup</th><th>${labels.tests}</th><th>Total</th><th>Job result</th><th>Allocated</th><th>Est. cost</th></tr></thead>
    <tbody>${row.attempts
      .map(
        (a, i) => `<tr><td><a href="${a.job}">#${i + 1} ↗</a></td>
    ${[...phases, 'total'].map((k) => `<td>${time(a[k])}</td>`).join('')}
    <td>${a.status ?? 'Passed'}</td><td>${a.jobSeconds ? a.jobSeconds + ' s' : '—'}</td>
    <td>${usd(jobCost(a, $('plan').value))}</td></tr>`,
      )
      .join('')}</tbody></table>`
        : `<p>${row.source.note} · <a href="${row.source.raw}">Original run ↗</a></p>`
    }</div>`;
}

function chart(rows, metric) {
  const max = Math.max(1, ...rows.map((r) => r.value ?? 0));
  const base = rows.find((row) => row.runner.id === 'github').value;
  const keys = rows[0].attempts && metric === 'total' ? phases : [metric];
  $('chart').innerHTML =
    `<div class="grid columns"><span>Runner</span><span>${keys.length > 1 ? 'Time breakdown' : labels[metric]}</span><span>Median ↓</span><span>vs GitHub</span></div>` +
    rows
      .map((row) => {
        const { runner, value, middle } = row;
        const rank = rows.findIndex((x) => x.value === value) + 1;
        const change = base ? (value / base - 1) * 100 : 0;
        const relative =
          value === null
            ? '—'
            : runner.id === 'github'
              ? 'Baseline'
              : !base
                ? '—'
                : `${change > 0 ? '+' : ''}${change.toFixed(1)}%`;
        return `<details data-runner="${runner.id}"><summary class="grid">
        <span class="name"><span class="rank">${value === null ? '—' : String(rank).padStart(2, '0')}</span>${runner.name}<span class="runner-profile">${runner.profile}</span></span>
        <span class="track">${!middle ? 'No passing jobs' : keys.map((k) => `<span class="${k}" style="width:${(middle[k] / max) * 100}%" title="${labels[k]} · ${time(middle[k])}"><span class="sr-only">${labels[k]} ${time(middle[k])}</span></span>`).join('')}</span>
        <b class="metric-value">${time(value)}</b><span class="relative"><span class="sr-only">Compared to GitHub Actions </span><span class="${change < 0 ? 'less' : change > 0 ? 'more' : ''}">${relative}</span></span><span class="arrow" aria-hidden="true">›</span>
      </summary>${detail(row)}</details>`;
      })
      .join('');
  $('legend').innerHTML =
    keys.map((k) => `<span><i class="${k}"></i>${labels[k]}</span>`).join('') +
    '<span>Lower is better</span>';
  $('summary').textContent = rows[0].attempts
    ? 'Passing times · Expand a runner to inspect all five job results.'
    : 'Command times from RunnersBench · Queue and provisioning excluded.';
}

function download(rows, metric, date) {
  const lines = [
    [
      'date_utc',
      'workload',
      'runner',
      'label',
      'rank_by',
      'median_ms',
      'source',
      'queue_ms',
      'setup_ms',
      'execution_ms',
      'total_ms',
      'result',
      'job_seconds',
      'github_pricing',
      'estimated_job_usd',
    ],
  ];
  for (const row of rows) {
    for (const a of row.attempts ?? [{ job: row.source.raw }]) {
      lines.push([
        date,
        suite[2],
        row.runner.name,
        row.runner.label,
        metric,
        row.value,
        a.job,
        a.queue,
        a.setup,
        a.tests,
        a.total,
        a.status,
        a.jobSeconds,
        a.status ? $('plan').value : '',
        jobCost(a, $('plan').value),
      ]);
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([lines.map((line) => line.join(',')).join('\r\n')], { type: 'text/csv' }),
  );
  link.download = 'ci-bench-' + suite[2] + '-' + date + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function start(days, published) {
  for (const day of days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !/^[a-f0-9]{40}$/.test(day.revision))
      throw new Error('Invalid snapshot');
  }
  const latest = days.at(-1);
  const records = latest.rows;
  const available = suites.filter((s) => !descriptions[s[2]] || records.some((row) => row.workload === s[2]));
  if (!available.includes(suite)) suite = available.find((s) => s[0] === suite[0]);
  let selectedDate = params.get('date');
  $('latest').textContent = 'Latest complete snapshot · ' + dateLabel(latest.date) + ' UTC.';
  const runners = published.runners.filter((r) => ['github', 'blacksmith', 'depot'].includes(r.id));
  runners.find((r) => r.id === 'github').name = 'GitHub Actions';
  const attempts = (s) => records.filter((r) => r.workload === s[2]);
  for (const runner of runners) {
    const labels = new Set(records.filter((row) => row.runner === runner.id).map((row) => row.label));
    if (labels.size !== 1 || !labels.has(runner.label)) throw new Error('Runner label mismatch');
  }
  const categories = [...new Set(available.map((s) => s[0]))].map((id) => available.find((s) => s[0] === id));
  for (const s of categories) {
    const button = document.createElement('button');
    button.className = 'category';
    button.textContent = s[1];
    button.onclick = () => {
      suite = s;
      render();
    };
    $('categories').append(button);
  }
  function render() {
    const [category, , id, title] = suite;
    [...$('categories').children].forEach((button, i) =>
      button.setAttribute('aria-pressed', categories[i][0] === category),
    );
    const options = available.filter((s) => s[0] === category);
    $('title').textContent = title;
    const select = $('workload');
    select.replaceChildren(...options.map((s) => new Option(s[3], s[2])));
    select.value = id;
    select.disabled = options.length === 1;
    select.onchange = () => {
      suite = options[select.selectedIndex];
      render();
    };
    const external = published.categories.flatMap((c) => c.workloads).find((w) => w.id === id);
    if (external) $('metric').value = 'total';
    const metric = $('metric').value;
    $('rank').hidden = !!external;
    $('description').textContent = external?.description || descriptions[id];
    const dailySuite = available.find((s) => s[0] === category && descriptions[s[2]]);
    const larger = dailySuite?.[2].startsWith('django-') && dailySuite !== suite;
    $('daily-link').hidden = !dailySuite || (!external && !larger);
    $('daily-link').textContent = larger ? 'Compare the larger Django suite →' : 'View daily CI Bench results →';
    $('daily-link').onclick = () => {
      suite = dailySuite;
      render();
    };
    $('day-filter').hidden = $('insights').hidden = $('economics').hidden = !!external;
    labels.tests = category === 'container' ? 'Build' : 'Tests';
    $('metric').querySelector('[value=tests]').textContent =
      category === 'container' ? 'Build execution' : 'Test execution';
    let rows, date;
    if (external) {
      rows = runners.map((runner) => {
        const value = external.results.published.find((r) => r.runner === runner.id).duration * 1000;
        return { runner, value, middle: { total: value }, source: external.source };
      });
      date = '2026-12-16';
      $('source').href = external.source.raw;
      $('source').textContent = 'RunnersBench ↗';
    } else {
      const series = seriesFor(days, id, runners, metric);
      const point = series.find((p) => p.day.date === selectedDate) ?? series.at(-1);
      const { day, results } = point;
      rows = [...results];
      const model = comparison(days, day, id, runners, $('plan').value);
      $('economics').hidden = !model;
      $('cost-table').innerHTML = model;
      $('scope').textContent = title + ' · ' + dateLabel(day.date) + ' UTC';
      date = day.date;
      $('day').replaceChildren(
        ...series
          .slice()
          .reverse()
          .map((p) => new Option(dateLabel(p.day.date), p.day.date)),
      );
      $('day').value = date;
      if (selectedDate) selectedDate = date;
      $('revision').href = 'https://github.com/withturnstile/cibench/tree/' + day.revision + '/bench';
      $('revision').textContent = 'Fixtures · ' + day.revision.slice(0, 7) + ' ↗';
      $('trend-title').textContent = title + ' · ' + labels[metric].toLowerCase();
      $('trend').innerHTML = trend(series, runners, day);
      $('spread').innerHTML = distribution(rows, metric, labels[metric], series[series.indexOf(point) - 1]);
      $('source').href = day.run
        ? 'https://github.com/withturnstile/cibench/actions/runs/' + day.run
        : '#methodology';
      $('source').textContent = day.run ? 'Workflow run ↗' : 'How we measure →';
    }
    rows.sort((a, b) => (a.value ?? Infinity) - (b.value ?? Infinity));
    $('meta').textContent =
      `Linux x64 · 4 vCPU · ${external ? 'External snapshot · 3' : '5'} runs per runner · ${dateLabel(date)} UTC`;
    chart(rows, metric);
    $('download').onclick = () => download(rows, metric, date);
    const url = new URL(location.href);
    url.search = new URLSearchParams({ category, workload: id, metric });
    if (!external && date !== latest.date) url.searchParams.set('date', date);
    if ($('plan').value === 'paid') url.searchParams.set('plan', 'paid');
    history.replaceState(null, '', url);
  }
  document.querySelector('a[href="#pricing"]').onclick = () => {
    $('pricing').open = true;
  };
  if (location.hash === '#pricing') $('pricing').open = true;
  $('plan').onchange = render;
  $('metric').onchange = render;
  $('day').onchange = () => {
    selectedDate = $('day').value;
    render();
  };
  $('trend').onclick = (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    selectedDate = button.dataset.date;
    render();
    $('day').focus();
    $('benchmark').scrollIntoView();
  };
  const measured = available.filter((s) => descriptions[s[2]]);
  const matrixNames = {
    'python-upstream': 'Python suites',
    'django-integration': 'Django ORM',
    'django-playwright': 'Django E2E',
    'project-api-integration': 'API',
    'setup-heavy-playwright': 'App E2E',
    'app-cold': 'Cold build',
    'app-cached': 'Rebuild',
  };
  const matrixLabel = s => matrixNames[s[2]] ?? s[1];

  $('matrix').innerHTML = `<table><thead><tr><th>Runner / Linux x64</th>${measured
    .map((s) => `<th>${matrixLabel(s)}</th>`)
    .join('')}</tr></thead><tbody>
    ${runners
      .map(
        (r) => `<tr><th><span class="name">${r.name}</span><code>${r.label}</code></th>
    ${measured
      .map(
        (s) =>
          `<td data-label="${matrixLabel(s)}"><button data-runner="${r.id}" data-suite="${s[2]}">${time(summarize(attempts(s), r, 'total').value)}</button></td>`,
      )
      .join('')}</tr>`,
      )
      .join('')}
    <tr><th><span class="name">Turnstile</span></th><td colspan="${measured.length}">Coming soon</td></tr></tbody></table>`;
  $('matrix').onclick = (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    selectedDate = latest.date;
    suite = suites.find((s) => s[2] === button.dataset.suite);
    $('metric').value = 'total';
    render();
    const item = $('chart').querySelector(`details[data-runner="${button.dataset.runner}"]`);
    item.open = true;
    item.querySelector('summary').focus();
    $('benchmark').scrollIntoView();
  };
  render();
}

$('copy').onclick = async () => {
  const url = new URL(location.href);
  url.hash = 'benchmark';
  if (!$('day-filter').hidden) url.searchParams.set('date', $('day').value);
  try {
    await navigator.clipboard.writeText(url.href);
    $('status').textContent = 'Comparison link copied';
    $('copy').textContent = 'Copied ✓';
    setTimeout(() => {
      $('status').textContent = '';
      $('copy').textContent = 'Copy link';
    }, 2200);
  } catch {
    prompt('Copy comparison link', url.href);
  }
};
try {
  const data = await Promise.all(
    ['history', 'published'].map(async (name) => {
      const response = await fetch('./data/' + name + '.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error(name + ' unavailable');
      return response.json();
    }),
  );
  start(...data);
} catch (error) {
  console.error(error);
  $('title').textContent = 'Results unavailable. Refresh to retry.';
  $('download').disabled = true;
}
