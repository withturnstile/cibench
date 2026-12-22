export const phases = ['queue', 'setup', 'tests'];

export function measure(record) {
  if ('tests' in record) {
    const { job, queue, setup, tests } = record;
    if (
      ![queue, setup, tests].every((value) => Number.isSafeInteger(value) && value >= 0) ||
      !tests ||
      !/^https:\/\/github\.com\/withturnstile\/cibench\/actions\/runs\/\d+\/job\/\d+$/.test(job)
    ) {
      throw new Error('Invalid measured record');
    }
    return { job, queue, setup, tests, total: queue + setup + tests };
  }
  const [created, started, test, end] = ['created', 'started', 'test', 'end'].map((key) =>
    Date.parse(record[key]),
  );
  if (!(created <= started && started <= test && test <= end)) {
    throw new Error('Invalid timing for ' + record.job);
  }
  return {
    job: record.job,
    queue: started - created,
    setup: test - started,
    tests: end - test,
    total: end - created,
  };
}

// The five observations have a single middle run. Keep its actual phases together.
export function summarize(records, runner, metric) {
  const attempts = records.filter((row) => row.runner === runner.id).map(measure);
  if (attempts.length !== 5) throw new Error('Incomplete benchmark');
  const sorted = [...attempts].sort((a, b) => a[metric] - b[metric]);
  return { runner, attempts, middle: sorted[2], value: sorted[2][metric] };
}
