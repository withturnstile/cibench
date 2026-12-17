const categories = document.querySelector('#categories');
const workloadPicker = document.querySelector('#workload');
const modePicker = document.querySelector('#mode');
const metricPicker = document.querySelector('#metric');
const results = document.querySelector('#results');
const note = document.querySelector('#sample-note');
const announcement = document.querySelector('#announcement');
const copyButton = document.querySelector('#copy');
const downloadButton = document.querySelector('#download');
const datasetPicker = document.querySelector('#datasets');
const columns = document.querySelector('#columns');

const seconds = value => `${value}s`;
const dollars = value => value === null ? '—' : `$${value.toFixed(3)}`;
const percent = value => `${(value * 100).toFixed(1).replace(/\.0$/, '')}%`;
const phaseKeys = ['queue', 'setup', 'tests'];
const modeLabels = { fresh: 'Fresh environment', prepared: 'Prepared environment', comparison: 'Prepared sandbox vs. fresh VMs' };
const sampleMetrics = [
  ['total', 'Total', seconds], ['queue', 'Queue', seconds], ['setup', 'Setup', seconds],
  ['tests', 'Tests', seconds], ['cost', 'Cost / pass', dollars], ['passRate', 'Pass rate', percent],
];

function restoreState(dataset, params) {
  const category = dataset.categories.find(item => item.id === params.get('category')) ?? dataset.categories[0];
  const workload = category.workloads.find(item => item.id === params.get('workload')) ?? category.workloads[0];
  const availableModes = Object.keys(workload.results);
  const preferredMode = params.get('mode') ?? 'prepared';
  const mode = availableModes.includes(preferredMode) ? preferredMode : availableModes[0];
  const metric = [...metricPicker.options].some(option => option.value === params.get('metric'))
    ? params.get('metric') : 'total';
  return { category, workload, mode, metric };
}

function renderColumns(labels) {
  columns.replaceChildren(...labels.map(label => {
    const header = document.createElement('th');
    header.scope = 'col';
    header.textContent = label;
    return header;
  }));
}

function runnerHeading(runner, index) {
  const heading = document.createElement('th');
  const rank = document.createElement('span');
  rank.className = 'rank';
  rank.setAttribute('aria-hidden', 'true');
  rank.textContent = index === null ? '—' : String(index + 1).padStart(2, '0');
  heading.scope = 'row';
  heading.append(rank, runner.name);
  if (runner.profile) {
    const profile = document.createElement('span');
    profile.className = 'runner-profile';
    profile.textContent = runner.profile;
    if (runner.label) profile.title = runner.label;
    heading.append(profile);
  }
  return heading;
}

function renderPublishedRows(rows, runners, workload) {
  const maximum = Math.max(1, ...rows.map(row => row.duration ?? 0));
  const baseline = rows.find(row => row.runner === workload.baseline)?.duration;
  renderColumns(['Runner', workload.scope, 'Time', 'Time vs GitHub']);
  results.replaceChildren(...rows.map((row, index) => {
    const line = document.createElement('tr');
    line.append(runnerHeading(runners.get(row.runner), row.duration === null ? null : index));
    const graph = line.insertCell();
    const duration = line.insertCell();
    const relative = line.insertCell();
    if (row.duration === null) {
      graph.textContent = 'Unavailable';
      graph.className = 'unavailable';
      duration.textContent = relative.textContent = '—';
      return line;
    }
    const track = document.createElement('div');
    track.className = 'track';
    track.setAttribute('aria-hidden', 'true');
    const bar = document.createElement('span');
    bar.className = 'tests';
    bar.style.width = `${row.duration / maximum * 100}%`;
    track.append(bar);
    graph.append(track);
    duration.className = 'metric-value';
    duration.textContent = seconds(row.duration);
    relative.textContent = row.runner === workload.baseline ? 'Baseline'
      : baseline ? `${Math.round(row.duration / baseline * 100)}%` : '—';
    return line;
  }));
}

function renderRows(rows, runners, metric, metrics) {
  const measured = rows.filter(row => row.total != null);
  const maximum = Math.max(1, ...measured.map(row => phaseKeys.reduce((sum, phase) => sum + row[phase], 0)));
  const fragment = document.createDocumentFragment();
  rows.forEach((row, index) => {
    const line = document.createElement('tr');
    line.append(runnerHeading(runners.get(row.runner), row.total == null ? null : index));

    const graph = line.insertCell();
    if (row.total == null) {
      graph.textContent = row.status ?? 'Unavailable';
      graph.className = 'unavailable';
      for (const _ of metrics) line.insertCell().textContent = '—';
      fragment.append(line);
      return;
    }
    const track = document.createElement('div');
    track.className = 'track';
    track.setAttribute('role', 'img');
    track.setAttribute('aria-label', phaseKeys.map(phase => `${phase} ${seconds(row[phase])}`).join(', '));
    for (const phase of phaseKeys) {
      if (row[phase] === 0) continue;
      const bar = document.createElement('span');
      bar.className = phase;
      bar.style.width = `${row[phase] / maximum * 100}%`;
      track.append(bar);
    }
    graph.append(track);
    for (const [key, , format] of metrics) {
      const cell = line.insertCell();
      cell.textContent = row[key] == null ? '—' : format(row[key]);
      if (key === metric) cell.className = 'metric-value';
    }
    fragment.append(line);
  });
  results.replaceChildren(fragment);
}

function downloadRows(rows, runners, state, kind) {
  const csvCell = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const published = [
    ['dataset_kind', 'category', 'workload', 'runner', 'runner_profile', 'scope', 'seconds', 'source'],
    ...rows.map(row => [kind, state.category.id, state.workload.id, runners.get(row.runner).name,
      runners.get(row.runner).profile, state.workload.scope, row.duration, state.workload.source.url]),
  ];
  const sample = [
    ['dataset_kind', 'category', 'workload', 'environment', 'runner', 'queue_s', 'setup_s', 'tests_s', 'total_s', 'cost_per_pass_usd', 'passed', 'attempts'],
    ...rows.map(row => [kind, state.category.id, state.workload.id, state.mode, runners.get(row.runner).name,
      row.queue, row.setup, row.tests, row.total, row.cost, row.passed, row.attempts]),
  ];
  const csv = (kind === 'published' ? published : sample).map(line => line.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `cibench-${kind}-${state.workload.id}${kind === 'published' ? '' : `-${state.mode}`}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function explorer(datasets) {
  let dataset = datasets[new URLSearchParams(location.search).get('dataset')] ?? datasets.measured;
  let runners;
  let state = restoreState(dataset, new URLSearchParams(location.search));
  let rows = [];

  function render() {
    const published = dataset.kind === 'published';
    for (const button of categories.children) {
      button.setAttribute('aria-pressed', String(button.dataset.category === state.category.id));
    }
    workloadPicker.replaceChildren(...state.category.workloads.map(item => new Option(item.title, item.id)));
    workloadPicker.value = state.workload.id;
    document.querySelector('#environment-filter').hidden = published || Object.keys(state.workload.results).length < 2;
    document.querySelector('#metric-filter').hidden = published;
    document.querySelector('#legend').hidden = published;
    document.querySelector('#workload-title').textContent = state.workload.title;
    document.querySelector('#workload-description').textContent = state.workload.description;
    document.querySelector('#scenario').hidden = !state.workload.scenario;
    document.querySelector('#scenario-assumptions').textContent = state.workload.scenario ?? '';
    document.querySelector('#scenario-caveat').textContent = state.workload.caveat ?? '';
    function citeSource({ source }) {
      const link = document.createElement('a');
      link.href = source.url;
      link.textContent = source.name;
      note.replaceChildren('Source ', link, ` · ${source.note}`);
      if (source.raw) {
        const rawRuns = document.createElement('a');
        rawRuns.href = source.raw;
        rawRuns.textContent = 'Run details';
        note.append(' · ', rawRuns);
      }
    }
    if (published) {
      rows = [...state.workload.results.published].sort((a, b) => (a.duration ?? Infinity) - (b.duration ?? Infinity));
      renderPublishedRows(rows, runners, state.workload);
      citeSource(state.workload);
      announcement.textContent = `${rows.length} runner configurations, ${state.workload.title}, ranked by published time.`;
    } else {
      modePicker.replaceChildren(...Object.keys(state.workload.results).map(mode => new Option(modeLabels[mode], mode)));
      modePicker.value = state.mode;
      rows = state.workload.results[state.mode].map(row => ({ ...row, passRate: row.attempts ? row.passed / row.attempts : null }));
      const metrics = sampleMetrics.filter(([key]) => rows.some(row => row[key] != null));
      const keys = new Set(metrics.map(([key]) => key));
      for (const option of metricPicker.options) option.hidden = option.disabled = !keys.has(option.value);
      if (!keys.has(state.metric)) state.metric = 'total';
      metricPicker.value = state.metric;
      const order = state.metric === 'passRate' ? -1 : 1;
      rows.sort((a, b) => {
        const left = a[state.metric] == null ? Infinity : a[state.metric] * order;
        const right = b[state.metric] == null ? Infinity : b[state.metric] * order;
        return left - right || a.runner.localeCompare(b.runner);
      });
      renderColumns(['Runner', 'Time breakdown', ...metrics.map(([, label]) => label)]);
      renderRows(rows, runners, state.metric, metrics);
      if (state.workload.source) citeSource(state.workload);
      else note.textContent = `Synthetic data · ${rows[0].attempts} simulated attempts per profile · Median times`;
      announcement.textContent = `${rows.length} runner profiles, ${state.workload.title}, ranked by ${metricPicker.selectedOptions[0].text}.`;
    }
    const url = new URL(location.href);
    url.searchParams.set('dataset', dataset.kind);
    url.searchParams.set('category', state.category.id);
    url.searchParams.set('workload', state.workload.id);
    if (published) {
      url.searchParams.delete('mode');
      url.searchParams.delete('metric');
    } else {
      url.searchParams.set('mode', state.mode);
      url.searchParams.set('metric', state.metric);
    }
    history.replaceState(null, '', url);
  }

  function selectWorkload(workload) {
    state.workload = workload;
    if (!(state.mode in workload.results)) state.mode = Object.keys(workload.results)[0];
    render();
  }

  function loadDataset() {
    runners = new Map(dataset.runners.map(runner => [runner.id, runner]));
    for (const button of datasetPicker.children) {
      button.setAttribute('aria-pressed', String(button.dataset.dataset === dataset.kind));
    }
    categories.replaceChildren(...dataset.categories.map(category => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'category';
      button.dataset.category = category.id;
      button.textContent = category.label;
      button.addEventListener('click', () => {
        if (category === state.category) return;
        state.category = category;
        selectWorkload(category.workloads[0]);
      });
      return button;
    }));
    render();
  }
  datasetPicker.addEventListener('click', event => {
    const kind = event.target.closest('button')?.dataset.dataset;
    if (!kind || kind === dataset.kind) return;
    dataset = datasets[kind];
    const params = new URLSearchParams({ category: state.category.id, workload: state.workload.id });
    state = restoreState(dataset, params);
    loadDataset();
  });
  workloadPicker.addEventListener('change', () => {
    selectWorkload(state.category.workloads.find(item => item.id === workloadPicker.value));
  });
  modePicker.addEventListener('change', () => { state.mode = modePicker.value; render(); });
  metricPicker.addEventListener('change', () => { state.metric = metricPicker.value; render(); });
  copyButton.addEventListener('click', async () => {
    const url = new URL(location.href);
    url.hash = 'benchmark';
    try {
      await navigator.clipboard.writeText(url.href);
      copyButton.textContent = 'Copied ✓';
      announcement.textContent = 'Comparison link copied.';
      setTimeout(() => { copyButton.textContent = 'Copy link ↗'; }, 2000);
    } catch {
      window.prompt('Copy this comparison link', url.href);
    }
  });
  downloadButton.addEventListener('click', () => downloadRows(rows, runners, state, dataset.kind));
  loadDataset();
}

try {
  const [measured, published, sample] = await Promise.all(['measured', 'published', 'sample'].map(async name => {
    const response = await fetch(new URL(`../data/${name}.json`, import.meta.url));
    if (!response.ok) throw new Error(`Dataset responded with ${response.status}`);
    return response.json();
  }));
  explorer({ measured, published, sample });
} catch (error) {
  console.error(error);
  document.querySelector('#workload-title').textContent = 'Dataset unavailable';
  note.textContent = 'Try refreshing the page.';
  for (const control of [workloadPicker, modePicker, metricPicker, copyButton, downloadButton]) control.disabled = true;
}
