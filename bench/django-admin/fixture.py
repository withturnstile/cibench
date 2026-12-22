"""Two independent workloads using the same verified Django source tree."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.request
import venv

HERE = Path(__file__).resolve().parent
ROOT = Path(os.environ['CIBENCH_FIXTURE_STATE'])
SOURCE = ROOT / 'django-5.2.20'
PYTHON = ROOT / 'env/bin/python'
URL = 'https://files.pythonhosted.org/packages/f3/8d/6acf296dc3bbc421d0f6b763aea6921083ae531e1c9a2b6840c1c8f3ce21/django-5.2.20.tar.gz'
DIGEST = '37a2895b4039ad388ffc8fb62603aba497b0c2fe884eb40ead3e8ad7a3ccad57'
MODULES = ('queries', 'aggregation', 'expressions', 'prefetch_related', 'select_related',
           'many_to_many', 'transactions', 'update', 'admin_views')
ENV = {**os.environ, 'PYTHONPATH': str(SOURCE), 'PLAYWRIGHT_BROWSERS_PATH': str(ROOT / 'browsers')}
if ENV.get('GITHUB_ACTIONS'):
    ENV.pop('CIBENCH_LOCAL_CHROMIUM', None)


def setup():
    if sys.version_info[:2] != (3, 12):
        raise RuntimeError('Use Python 3.12')
    venv.create(ROOT / 'env', with_pip=True)
    subprocess.run([PYTHON, '-m', 'pip', 'install', '--disable-pip-version-check',
                    '--only-binary=:all:', '--no-cache-dir', '--require-hashes',
                    '-r', HERE / 'requirements.txt'], check=True)
    archive = ROOT / 'source.tar.gz'
    urllib.request.urlretrieve(URL, archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != DIGEST:
        raise ValueError('Django archive digest mismatch')
    with tarfile.open(archive) as source:
        source.extractall(ROOT, filter='data')


def setup_browser():
    setup()
    for name in ('package.json', 'package-lock.json', 'admin.spec.mjs', 'playwright.config.mjs'):
        shutil.copy(HERE / name, ROOT)
    subprocess.run(['npm', 'ci', '--no-audit', '--no-fund', '--cache', ROOT / 'npm'],
                   cwd=ROOT, env=ENV, check=True)
    if not ENV.get('CIBENCH_LOCAL_CHROMIUM'):
        subprocess.run(['node_modules/.bin/playwright', 'install', '--only-shell', 'chromium'],
                       cwd=ROOT, env=ENV, check=True)
    with (ROOT / 'server.log').open('w') as log:
        server = subprocess.Popen([PYTHON, HERE / 'server.py'], cwd=ROOT, env=ENV,
                                  stdout=log, stderr=log, start_new_session=True)
    (ROOT / 'server.pid').write_text(str(server.pid))
    deadline = time.monotonic() + 60
    while server.poll() is None and time.monotonic() < deadline:
        if (ROOT / 'url').exists():
            with urllib.request.urlopen((ROOT / 'url').read_text() + '/admin/login/', timeout=10) as page:
                if page.status == 200:
                    return
        time.sleep(0.1)
    raise RuntimeError((ROOT / 'server.log').read_text()[-2000:] or 'Django startup timed out')


if __name__ == '__main__':
    match sys.argv[1]:
        case 'setup':
            setup()
        case 'integration':
            os.chdir(SOURCE)
            os.execve(PYTHON, [str(PYTHON), 'tests/runtests.py', '--parallel', '2',
                               '--verbosity', '0', *MODULES], ENV)
        case 'setup-browser':
            setup_browser()
        case 'browser':
            os.chdir(ROOT)
            os.execve('node_modules/.bin/playwright', ['playwright', 'test'], ENV)
        case _:
            raise ValueError('Unknown fixture command')
