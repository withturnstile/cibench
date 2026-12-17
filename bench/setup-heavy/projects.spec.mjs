import { expect, test } from '@playwright/test';

const base = process.env.CIBENCH_BASE_URL;
test('finds the last seeded record', async ({ page }) => {
  await page.goto(base);
  await page.getByLabel('Search projects').fill('Project 50000');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('listitem')).toHaveText(['Project 50000']);
});

test('creates a project and finds it in search', async ({ page }) => {
  const name = `Browser fixture ${crypto.randomUUID()}`;
  await page.goto(base);
  await page.getByLabel('Project name').fill(name);
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('status')).toHaveText('Project saved');
  await page.getByLabel('Search projects').fill(name);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('listitem')).toHaveText([name]);
});
