import json
from pathlib import Path
import tempfile
import unittest
from itertools import product

from bench.daily import LABELS, ROUNDS, WORKLOADS, snapshot, update


class DailyTests(unittest.TestCase):
    def test_matrix_requires_matched_jobs_at_one_revision(self):
        with tempfile.TemporaryDirectory() as name:
            directory = Path(name)
            jobs = []
            for workload, runner, n in product(WORKLOADS, LABELS, ROUNDS):
                job = f'{workload}-{runner}-{n}'
                jobs.append(dict(name=job, labels=[LABELS[runner]], head_sha='abcdef',
                                 conclusion='success', runner_name='host', completed_at='2026-01-01T00:00:12Z', created_at='2026-01-01T00:00:01Z',
                                 started_at='2026-01-01T00:00:03Z', html_url=f'https://github.com/withturnstile/cibench/actions/runs/1/job/{len(jobs)}'))
                row = dict(workload=workload, runner=runner, revision='abcdef', status='passed',
                           mode='fresh', source={'runId': '1', 'attempt': '1'},
                           host={'arch': 'x86_64', 'logicalCpus': 4},
                           testStartedUnixSeconds=1767225605.5, testSeconds=0.124)
                (directory / job).mkdir()
                (directory / job / 'bench-result.json').write_text(json.dumps(row))
            args = (directory, 'abcdef', '1', '1')
            result = snapshot(jobs, *args)
            self.assertEqual(len(result['rows']), 120)
            self.assertEqual(result['rows'][0]['jobSeconds'], 9)
            first = result['rows'][0]
            self.assertEqual((first['queue'], first['setup'], first['tests']), (2000, 2500, 124))
            with self.assertRaises(ValueError):
                snapshot(jobs[:-1], *args)
            with self.assertRaises(ValueError):
                snapshot(jobs, directory, 'different', '1', '1')
            jobs[0]['conclusion'] = 'failure'
            (directory / jobs[0]['name'] / 'bench-result.json').unlink()
            failed = snapshot(jobs, *args)['rows'][0]
            self.assertEqual(failed['status'], 'failure')
            self.assertEqual(failed['jobSeconds'], 9)
            self.assertNotIn('tests', failed)
            jobs[0]['conclusion'] = 'cancelled'
            with self.assertRaises(ValueError):
                snapshot(jobs, *args)

    def test_repeat_preserves_failed_jobs(self):
        first = dict(date='2026-01-01', attempt='1', run='1', rows=[{'status': 'failure'}])
        second = dict(date='2026-01-01', attempt='1', run='2', rows=[{'status': 'success'}])
        result = update([first], second)
        self.assertEqual(result[0]['earlier'], first['rows'])
        self.assertEqual(update(result, second), result)

    def test_rolling_history(self):
        days = [{'date': f'2026-01-{n:02}'} for n in range(1, 31)]
        newest = {'date': '2026-01-31', 'run': '2'}
        result = update(days, newest)
        self.assertEqual(result, days[1:] + [newest])
        self.assertEqual(update(result, newest), result)
        with self.assertRaises(ValueError):
            update(result, days[0])
