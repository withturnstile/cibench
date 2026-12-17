import assert from 'node:assert/strict';
import test from 'node:test';

const base = process.env.CIBENCH_BASE_URL;

async function search(query) {
  const response = await fetch(`${base}/projects?q=${encodeURIComponent(query)}`);
  assert.equal(response.status, 200);
  return response.json();
}

test('queries seeded PostgreSQL records with case-insensitive matching and a result limit', async () => {
  assert.deepEqual(await search('PROJECT 50000'), [{ name: 'Project 50000' }]);
  assert.equal((await search('Project')).length, 10);
});

test('persists a valid project and treats wildcard characters as literal input', async () => {
  const name = 'Integration 100%_complete';
  const response = await fetch(`${base}/projects`, { method: 'POST', body: name });
  assert.equal(response.status, 200);
  assert.deepEqual(await search('100%_complete'), [{ name }]);
  assert.deepEqual(await search('100Xacomplete'), []);
});

test('rejects empty project names before writing to PostgreSQL', async () => {
  const response = await fetch(`${base}/projects`, { method: 'POST', body: '   ' });
  assert.equal(response.status, 400);
});
