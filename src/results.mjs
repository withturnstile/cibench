export const phases = ['queue', 'setup', 'tests'];

export function measure(record) {
  if ('status' in record) {
    if (
      !['success', 'failure', 'timed_out'].includes(record.status) ||
      !/^https:\/\/github\.com\/withturnstile\/cibench\/actions\/runs\/\d+\/job\/\d+$/.test(record.job)
    ) {
      throw new Error('Invalid job');
    }
    if (record.status !== 'success') return record;
  }
  if ('tests' in record) {
    const { job, queue, setup, tests } = record;
    if (
      ![queue, setup, tests].every((value) => Number.isSafeInteger(value) && value >= 0) ||
      !tests ||
      !/^https:\/\/github\.com\/withturnstile\/cibench\/actions\/runs\/\d+\/job\/\d+$/.test(job)
    ) {
      throw new Error('Invalid measured record');
    }
    return { ...record, total: queue + setup + tests };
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

// Failed attempts stay visible and count toward cost, but have no passing duration.
export function summarize(records, runner, metric) {
  const attempts = records.filter((row) => row.runner === runner.id).map(measure);
  if (attempts.length !== 5) throw new Error('Incomplete benchmark');
  const sorted = attempts.filter((a) => a.total != null).sort((a, b) => a[metric] - b[metric]);
  const count = sorted.length;
  if (!count) return { runner, attempts, middle: null, value: null };
  const left = sorted[Math.floor((count - 1) / 2)];
  const right = sorted[Math.floor(count / 2)];
  const middle = Object.fromEntries([...phases, 'total'].map((key) => [key, (left[key] + right[key]) / 2]));
  return { runner, attempts, middle, value: middle[metric] };
}
