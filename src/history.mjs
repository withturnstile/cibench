import { summarize } from './results.mjs';

export const time = (ms) =>
  ms == null ? '—' : ms < 1000 ? ms + ' ms' : (Math.round(ms / 10) / 100).toFixed(2) + ' s';
export const dateLabel = (date) =>
  new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

export function seriesFor(history, workload, runners, metric) {
  return history.flatMap((day) => {
    const rows = day.rows.filter((row) => row.workload === workload);
    if (!rows.length) return [];
    return [{ day, results: runners.map((runner) => summarize(rows, runner, metric)) }];
  });
}

export function distribution(rows, metric, label, previous) {
  return rows
    .map(({ runner, attempts, value }) => {
      const times = attempts.filter((a) => a.total != null).map((a) => a[metric]);
      if (!times.length) return `<div><strong>${runner.name}</strong><span>No passing jobs</span></div>`;
      const min = Math.min(...times);
      const max = Math.max(...times);
      const last = previous?.results.find((r) => r.runner.id === runner.id && r.value != null);
      const delta = last ? value - last.value : 0;
      const diff = delta ? time(Math.abs(delta)) + (delta > 0 ? ' slower' : ' faster') : 'Unchanged';
      return `<div><strong>${runner.name}</strong>
      <span>${time(value)} median</span>
      <span>${time(min)} – ${time(max)}</span>
      <small>${label} · fastest to slowest</small>
      ${last ? `<small class="delta">${diff} vs ${dateLabel(previous.day.date)}</small>` : ''}</div>`;
    })
    .join('');
}

export function trend(series, runners, selected) {
  const max = Math.max(1, ...series.flatMap((point) => point.results.map((r) => r.value)));
  return `<table><thead><tr><th>Date · UTC</th>${runners.map((r) => `<th>${r.name}</th>`).join('')}</tr></thead>
    <tbody>${series
      .slice()
      .reverse()
      .map(
        ({ day, results }) => `
      <tr class="${selected === day ? 'selected' : ''}">
        <th><button class="text-button" data-date="${day.date}">${dateLabel(day.date)}</button></th>
        ${results.map((r) => `<td><span class="history-bar" style="--size:${(100 * r.value) / max}%">${time(r.value)}</span></td>`).join('')}
      </tr>`,
      )
      .join('')}</tbody></table>`;
}
