// USD and rounding for the 4-vCPU Linux labels. See the pinned rate source in index.html.
export const rates = {
  github: { minute: 0.012, increment: 60 },
  depot: { minute: 0.012, increment: 1 },
  blacksmith: { minute: 0.008, increment: 60 },
};

export function jobCost(job, plan) {
  if (!job.status) return null;
  if (job.runner === 'github' && plan === 'public') return 0;
  if (!Number.isSafeInteger(job.jobSeconds) || job.jobSeconds <= 0) return null;
  const { minute, increment } = rates[job.runner];
  return (Math.ceil(job.jobSeconds / increment) * increment * minute) / 60;
}

export function outcomes(days, workload, runner, plan) {
  const jobs = days
    .flatMap((day) => [...(day.earlier ?? []), ...day.rows])
    .filter((job) => job.status && job.workload === workload && job.runner === runner);
  const passed = jobs.filter((job) => job.status === 'success').length;
  const amounts = jobs.map((job) => jobCost(job, plan));
  const total = !jobs.length || amounts.includes(null) ? null : amounts.reduce((sum, cost) => sum + cost, 0);
  return {
    jobs,
    passed,
    total,
    passRate: jobs.length ? passed / jobs.length : null,
    perPass: passed && total !== null ? total / passed : null,
  };
}

export const usd = (cost, digits = 5) => (cost === null ? '—' : '$' + cost.toFixed(digits));
const rateLabel = (rate) => (rate === null ? '—' : (100 * rate).toFixed(1).replace(/\.0$/, '') + '%');

export function comparison(days, selected, workload, runners, plan) {
  const window = days.filter((day) => day.date <= selected.date);
  const rows = runners.map((runner) => {
    const today = outcomes([selected], workload, runner.id, plan);
    const rolling = outcomes(window, workload, runner.id, plan);
    return { runner, today, rolling };
  });
  if (rows.every((row) => !row.today.jobs.length)) return '';
  return `<table><thead><tr>
    <th>Runner</th><th>Passed</th><th>Pass rate</th><th>Rolling pass rate</th>
    <th>Est. total</th><th>Est. cost / pass</th><th>Per 1,000 passes</th>
    </tr></thead><tbody>${rows
      .map(({ runner, today, rolling }) => {
        const { minute, increment } = rates[runner.id];
        const rate =
          runner.id === 'github' && plan === 'public'
            ? 'Free public runner'
            : `$${minute.toFixed(3)}/min · ${increment}s increments`;
        return `<tr>
        <th>${runner.name}<code>${rate}</code></th>
        <td data-label="Passed">${today.passed} / ${today.jobs.length}</td>
        <td data-label="Pass rate">${rateLabel(today.passRate)}</td>
        <td data-label="Rolling pass rate">${rateLabel(rolling.passRate)} · ${rolling.jobs.length} jobs</td>
        <td data-label="Est. total">${usd(today.total)}</td>
        <td data-label="Est. cost / pass" class="metric-value">${usd(today.perPass)}</td>
        <td data-label="Per 1,000 passes">${usd(today.perPass === null ? null : today.perPass * 1000, 2)}</td>
      </tr>`;
      })
      .join('')}</tbody></table>`;
}
