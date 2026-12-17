import assert from 'node:assert/strict';
import test from 'node:test';
import { projectName, searchPattern } from './projects.mjs';

test('normalizes a project name and bounds storage input', () => {
  assert.equal(projectName('  Product\t  QA  '), 'Product QA');
  assert.equal(projectName('  '), null);
  assert.equal(projectName('a'.repeat(100)), 'a'.repeat(100));
  assert.equal(projectName('a'.repeat(101)), null);
});

test('builds a case-insensitive search pattern with literal wildcard characters', () => {
  assert.equal(searchPattern(' Project 001 '), '%Project 001%');
  assert.equal(searchPattern('100%_' + String.fromCharCode(92)), '%100\\%\\_\\\\%');
});
