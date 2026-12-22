"""Validate one complete Actions matrix and append a UTC snapshot to the history branch."""
from datetime import datetime
from itertools import product
from pathlib import Path
import json
import os

WORKLOADS = ('project-domain-unit', 'project-api-integration', 'setup-heavy-playwright',
             'app-cold', 'app-cached', 'python-upstream', 'django-integration', 'django-playwright')
LABELS = {r['id']: r['label'] for r in json.loads(Path('data/published.json').read_text())['runners']
          if r['id'] in ('github', 'blacksmith', 'depot')}
ROUNDS = range(1, 6)


def snapshot(jobs, directory, revision, run_id, attempt):
    expected = {f'{workload}-{runner}-{n}': (workload, runner, n)
                for workload, runner, n in product(WORKLOADS, LABELS, ROUNDS)}
    rows = []
    for job in jobs:
        name = job['name']
        if name not in expected:
            continue
        workload, runner, n = expected.pop(name)
        if job['labels'] != [LABELS[runner]] or job['head_sha'] != revision:
            raise ValueError(f'Unexpected configuration in {name}')
        result = dict(workload=workload, runner=runner, round=n, job=job['html_url'],
                      label=LABELS[runner], status=job['conclusion'], jobSeconds=None)
        rows.append(result)
        # Use allocation through teardown for pricing. Never bill queue time.
        if job.get('runner_name') and job.get('started_at') and job.get('completed_at'):
            duration = (datetime.fromisoformat(job['completed_at'])
                        - datetime.fromisoformat(job['started_at'])).total_seconds()
            if duration > 0:
                result['jobSeconds'] = int(duration)
        if job['conclusion'] in ('failure', 'timed_out'):
            continue
        if job['conclusion'] != 'success':
            raise ValueError(f'Incomplete job {name}')
        row = json.loads((directory / name / 'bench-result.json').read_text())
        if not (row['revision'] == revision
                and row['source'] == {'runId': run_id, 'attempt': attempt}
                and row['runner'] == runner and row['workload'] == workload
                and row['status'] == 'passed' and row['mode'] == 'fresh'
                and row['host']['arch'] == 'x86_64' and row['host']['logicalCpus'] == 4):
            raise ValueError(f'Invalid measurement in {name}')
        created = datetime.fromisoformat(job['created_at'])
        started = datetime.fromisoformat(job['started_at'])
        queue = int((started - created).total_seconds() * 1000)
        setup = round((row['testStartedUnixSeconds'] - started.timestamp()) * 1000)
        tests = round(row['testSeconds'] * 1000)
        if min(queue, setup) < 0 or tests <= 0:
            raise ValueError(f'Invalid timing in {name}')
        result.update(queue=queue, setup=setup, tests=tests)
    if expected:
        raise ValueError(f'Missing jobs: {list(expected)}')
    return dict(date=min(j['created_at'] for j in jobs)[:10], revision=revision,
                run=run_id, attempt=attempt, rows=sorted(rows, key=lambda r: r['round']))


def update(history, entry):
    if history and history[-1]['date'] > entry['date']:
        raise ValueError('A newer day has already been published')
    # Preserve prior measured jobs when a full dispatch is repeated on the same date.
    if history and history[-1]['date'] == entry['date'] and entry.get('rows'):
        last = history[-1]
        if last.get('run') == entry['run'] and last.get('attempt') == entry['attempt']:
            return history
        entry = dict(entry, earlier=last.get('earlier', []) + [
            row for row in last['rows'] if 'status' in row])
    return ([day for day in history if day['date'] != entry['date']] + [entry])[-30:]


if __name__ == '__main__':
    day = snapshot(json.loads(Path('jobs.json').read_text()), Path('raw'),
                   os.environ['GITHUB_SHA'], os.environ['GITHUB_RUN_ID'], os.environ['GITHUB_RUN_ATTEMPT'])
    path = Path('history/history.json')
    history = update(json.loads(path.read_text()), day)
    path.write_text(json.dumps(history, separators=(',', ':'), allow_nan=False) + '\n')
