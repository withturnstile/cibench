import { phases, summarize } from './results.mjs';

const $ = (id) => document.getElementById(id);
const suites = [
  ['unit', 'Unit tests', 'project-domain-unit', 'Node.js · Project validation'],
  ['integration', 'Integration tests', 'project-api-integration', 'PostgreSQL · API integration'],
  ['e2e', 'Browser E2E', 'setup-heavy-playwright', 'Playwright · Chromium'],
  ['container', 'Docker builds', 'container-cold', 'Plausible · Cold build'],
  ['container', 'Docker builds', 'container-cached', 'Plausible · Cached rebuild'],
  ['unit', 'Unit tests', 'vitest', 'Zod · Vitest'],
];
const labels = { queue: 'Queue', setup: 'Setup', tests: 'Tests', total: 'Total time' };
const time = (ms) => (ms < 1000 ? ms + ' ms' : (Math.round(ms / 10) / 100).toFixed(2) + ' s');
const params = new URLSearchParams(location.search);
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
        ? `<table><thead><tr><th>Job</th><th>Queue</th><th>Setup</th><th>Tests</th><th>Total</th></tr></thead>
    <tbody>${row.attempts
      .map(
        (a, i) => `<tr><td><a href="${a.job}">#${i + 1} ↗</a></td>
    ${[...phases, 'total'].map((k) => `<td>${time(a[k])}</td>`).join('')}</tr>`,
      )
      .join('')}</tbody></table>`
        : `<p>${row.source.note} · <a href="${row.source.raw}">Original run ↗</a></p>`
    }</div>`;
}

function chart(rows, metric) {
  const max = rows.at(-1).value;
  const base = rows.find((row) => row.runner.id === 'github').value;
  const keys = rows[0].attempts && metric === 'total' ? phases : [metric];
  $('chart').innerHTML =
    `<div class="grid columns"><span>Runner</span><span>${keys.length > 1 ? 'Time breakdown' : labels[metric]}</span><span>Median ↓</span><span>vs GitHub</span></div>` +
    rows
      .map((row) => {
        const { runner, value, middle } = row;
        const rank = rows.findIndex((x) => x.value === value) + 1;
        const change = (value / base - 1) * 100;
        const relative =
          runner.id === 'github' ? 'Baseline' : `${change > 0 ? '+' : ''}${change.toFixed(1)}%`;
        return `<details data-runner="${runner.id}"><summary class="grid">
        <span class="name"><span class="rank">${String(rank).padStart(2,'0')}</span>${runner.name}<span class="runner-profile">${runner.profile}</span></span>
        <span class="track">${keys.map((k) => `<span class="${k}" style="width:${(middle[k] / max) * 100}%" title="${labels[k]} · ${time(middle[k])}"><span class="sr-only">${labels[k]} ${time(middle[k])}</span></span>`).join('')}</span>
        <b class="metric-value">${time(value)}</b><span class="relative"><span class="sr-only">Compared to GitHub Actions </span><span class="${change < 0 ? 'less' : change > 0 ? 'more' : ''}">${relative}</span></span><span class="arrow" aria-hidden="true">›</span>
      </summary>${detail(row)}</details>`;
      })
      .join('');
  $('legend').innerHTML =
    keys.map((k) => `<span><i class="${k}"></i>${labels[k]}</span>`).join('') +
    '<span>Lower is better</span>';
  $('summary').textContent =
    (rows[0].attempts
      ? 'Estimates from job logs · Expand a runner to inspect all five attempts.'
      : 'Command times from RunnersBench · Queue and provisioning excluded.');
}

function download(rows, metric) {
  const lines = [
    [
      'workload',
      'runner',
      'label',
      'rank_by',
      'median_ms',
      'source',
      'queue_ms',
      'setup_ms',
      'tests_ms',
      'total_ms',
    ],
  ];
  for (const row of rows) {
    for (const a of row.attempts ?? [{ job: row.source.raw }]) {
      lines.push([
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
      ]);
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([lines.map((line) => line.join(',')).join('\r\n')], { type: 'text/csv' }),
  );
  link.download = 'ci-bench-' + suite[2] + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function start(records, published) {
  const runners = published.runners.filter((r) => ['github', 'blacksmith', 'depot'].includes(r.id));
  runners.find((r) => r.id === 'github').name = 'GitHub Actions';
  const attempts = (s) => records.filter((r) => r.workload === s[2]);
  for (const runner of runners) {
    const labels = new Set(records.filter((row) => row.runner === runner.id).map((row) => row.label));
    if (labels.size !== 1 || !labels.has(runner.label)) throw new Error('Runner label mismatch');
  }
  const categories = suites.slice(0, 4);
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
    const options = suites.filter((s) => s[0] === category);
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
    const rows = runners
      .map((runner) => {
        if (!external) return summarize(attempts(suite), runner, metric);
        const value = external.results.published.find((r) => r.runner === runner.id).duration * 1000;
        return { runner, value, middle: { total: value }, source: external.source };
      })
      .sort((a, b) => a.value - b.value);
    $('meta').textContent =
      `Linux x64  ·  4 vCPU  ·  ${external ? '3 runs per runner  ·  Dec 16' : '5 runs per runner  ·  Dec 17'}, 2026`;
    $('source').href = external ? external.source.raw : '#methodology';
    $('source').textContent = external ? 'RunnersBench ↗' : 'How we measure →';
    chart(rows, metric);
    $('download').onclick = () => download(rows, metric);
    const url = new URL(location.href);
    url.search = new URLSearchParams({ category, workload: id, metric });
    history.replaceState(null, '', url);
  }
  $('metric').onchange = render;
  $('matrix').innerHTML = `<table><thead><tr><th>Runner / Linux x64</th>${categories
    .slice(0, 3)
    .map((s) => `<th>${s[1]}</th>`)
    .join('')}</tr></thead><tbody>
    ${runners
      .map(
        (r) => `<tr><th><span class="name">${r.name}</span><code>${r.label}</code></th>
    ${categories
      .slice(0, 3)
      .map(
        (s) =>
          `<td data-label="${s[1]}"><button data-runner="${r.id}" data-suite="${s[2]}">${time(summarize(attempts(s), r, 'total').value)}</button></td>`,
      )
      .join('')}</tr>`,
      )
      .join('')}
    <tr><th><span class="name">Turnstile</span></th><td colspan="3">Coming soon</td></tr></tbody></table>`;
  $('matrix').onclick = (event) => {
    const button = event.target.closest('button');
    if (!button) return;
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
    ['attempts', 'published'].map(async (name) => {
      const response = await fetch('./data/' + name + '.json');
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
