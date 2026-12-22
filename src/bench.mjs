import { phases, summarize } from './results.mjs';

const $ = (id) => document.getElementById(id);
const icons = {
  unit: 'M12 2 2 7v10l10 5 10-5V7L12 2ZM2 7l10 5 10-5M12 12v10M7 4.5l10 5',
  integration: 'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  e2e: 'M2 4h20v16H2zM2 9h20M6 6.5h.1M9 6.5h.1M9 14l2 2 4-4',
  container: 'M2 7l10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5',
  copy: 'M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2',
  download: 'M12 2v13m-5-5 5 5 5-5M3 15v6h18v-6',
  arrow: 'M9 6l6 6-6 6',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
};
const icon = (key) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[key]}"/></svg>`;
const logos = {
  github:
    '<path d="M12 .4a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.3c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2.1 1.8 1.3 1.8 1.3 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6A4.7 4.7 0 0 1 5.6 8c-.1-.3-.6-1.6.1-3.4 0 0 1-.3 3.3 1.3a11.4 11.4 0 0 1 6 0c2.3-1.6 3.3-1.3 3.3-1.3.7 1.8.2 3.1.1 3.4a4.7 4.7 0 0 1 1.3 3.6c0 4.7-2.8 5.7-5.5 6 .5.4.8 1.1.8 2.2v3.4c0 .3.2.7.8.6A12 12 0 0 0 12 .4"/>',
  blacksmith:
    '<rect width="24" height="24" rx="5"/><path fill="#ff9846" d="M3 8h10V6h8v5l-5 2v3l3 2H8l3-2v-3Q5 13 3 8Z"/>',
  depot:
    '<path fill="#7750da" d="m1 6 11-6 11 6v12l-11 6-11-6z"/><path fill="white" d="m6 7 6-3 7 4v8l-7 4-6-3v-5l4 2v2l2 1 4-2V10l-4-2-3 1Z"/>',
  turnstile: '<path fill="#588150" d="M10 0h4v9l8-5 2 4-8 4 8 4-2 4-8-5v9h-4v-9l-8 5-2-4 8-4-8-4 2-4 8 5Z"/>',
};
const logo = (id) => `<svg class="logo" aria-hidden="true" viewBox="0 0 24 24">${logos[id]}</svg>`;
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
        <span class="name"><small>${rank}</small>${logo(runner.id)}${runner.name}</span>
        <span class="track">${keys.map((k) => `<span class="${k}" style="width:${(middle[k] / max) * 100}%" title="${labels[k]} · ${time(middle[k])}"><span class="sr">${labels[k]} ${time(middle[k])}</span></span>`).join('')}</span>
        <b>${time(value)}</b><span class="relative"><span class="sr">Compared to GitHub Actions </span><span class="${change < 0 ? 'less' : change > 0 ? 'more' : ''}">${relative}</span></span>${icon('arrow')}
      </summary>${detail(row)}</details>`;
      })
      .join('');
  $('legend').innerHTML =
    keys.map((k) => `<span><i class="${k}"></i>${labels[k]}</span>`).join('') +
    '<span>Lower is better</span>';
  $('summary').innerHTML =
    icon('clock') +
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
  const runners = published.runners.filter((r) => Object.hasOwn(logos, r.id));
  runners.find((r) => r.id === 'github').name = 'GitHub Actions';
  const attempts = (s) => records.filter((r) => r.workload === s[2]);
  for (const runner of runners) {
    const labels = new Set(records.filter((row) => row.runner === runner.id).map((row) => row.label));
    if (labels.size !== 1 || !labels.has(runner.label)) throw new Error('Runner label mismatch');
  }
  const categories = suites.slice(0, 4);
  for (const s of categories) {
    const button = document.createElement('button');
    button.innerHTML = icon(s[0]) + s[1];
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
    if (options.length > 1) {
      const select = document.createElement('select');
      select.setAttribute('aria-label', 'Workload');
      select.append(...options.map((s) => new Option(s[3], s[2])));
      select.value = id;
      select.onchange = () => {
        suite = options[select.selectedIndex];
        render();
        $('title').firstChild.focus();
      };
      $('title').replaceChildren(select);
    }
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
        (r) => `<tr><th><span class="name">${logo(r.id)}${r.name}</span><code>${r.label}</code></th>
    ${categories
      .slice(0, 3)
      .map(
        (s) =>
          `<td data-label="${s[1]}"><button data-runner="${r.id}" data-suite="${s[2]}">${time(summarize(attempts(s), r, 'total').value)}</button></td>`,
      )
      .join('')}</tr>`,
      )
      .join('')}
    <tr><th><span class="name">${logo('turnstile')}Turnstile</span></th><td colspan="3">Coming soon</td></tr></tbody></table>`;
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

for (const key of ['copy', 'download']) $(key).insertAdjacentHTML('afterbegin', icon(key));
$('copy').onclick = async () => {
  const url = new URL(location.href);
  url.hash = 'benchmark';
  try {
    await navigator.clipboard.writeText(url.href);
    $('status').textContent = 'Comparison link copied';
    setTimeout(() => ($('status').textContent = ''), 2200);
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
