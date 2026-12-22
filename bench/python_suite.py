"""Run the upstream Click and Packaging test suites from verified source releases."""
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import urllib.request
import venv

ROOT = Path(os.environ['CIBENCH_FIXTURE_STATE'])
PYTHON = ROOT / 'env/bin/python'
SOURCES = {
    'click-8.1.8': (
        'b9/2e/0090cbf739cee7d23781ad4b89a9894a41538e4fcf4c31dcdd705b78eb8b',
        'ed53c9d8990d83c2a27deae68e4ee337473f6330c040a31d4225c9574d16096a'),
    'packaging-24.2': (
        'd0/63/68dbb6eb2de9cb10ee4c9c14a0148804425e13c4fb20d61cce69f53106da',
        'c228a6dc5e932d346bc5739379109d49e8853dd8223571c7c5b55260edc0b97f'),
}


def setup():
    if sys.version_info[:2] != (3, 12):
        raise RuntimeError('This fixture requires Python 3.12')
    venv.create(ROOT / 'env', with_pip=True)
    subprocess.run([PYTHON, '-m', 'pip', 'install', '--disable-pip-version-check',
                    '--no-cache-dir', '--only-binary=:all:', '--require-hashes',
                    '-r', Path(__file__).with_name('python-suite.txt')], check=True)
    for name, (path, digest) in SOURCES.items():
        archive = ROOT / f'{name}.tar.gz'
        urllib.request.urlretrieve(f'https://files.pythonhosted.org/packages/{path}/{archive.name}', archive)
        if hashlib.sha256(archive.read_bytes()).hexdigest() != digest:
            raise ValueError(f'Unexpected archive for {name}')
        with tarfile.open(archive) as source:
            source.extractall(ROOT, filter='data')


def test():
    for name in SOURCES:
        subprocess.run([PYTHON, '-m', 'pytest', '-q', 'tests'], check=True, cwd=ROOT / name,
                       env={**os.environ, 'PYTHONPATH': str(ROOT / name / 'src'),
                            'PYTEST_DISABLE_PLUGIN_AUTOLOAD': '1'})


if __name__ == '__main__':
    {'setup': setup, 'test': test}[sys.argv[1]]()
