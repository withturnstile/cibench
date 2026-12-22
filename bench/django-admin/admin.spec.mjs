import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const password = readFileSync('password', 'utf8');
const users = '/admin/auth/user/';
const groups = '/admin/auth/group/';

async function login(page, username = 'operator', secret = password) {
  await page.goto('/admin/login/');
  await page.locator('#id_username').fill(username);
  await page.locator('#id_password').fill(secret);
  await page.locator('input[type=submit]').click();
  if (secret === password) await expect(page.locator('#user-tools')).toContainText(username);
}

async function search(page, term) {
  await page.locator('#searchbar').fill(term);
  await page.locator('#searchbar').press('Enter');
  await expect(page.locator('#searchbar')).toHaveValue(term);
}

test('anonymous requests retain their destination through login', async ({ page }) => {
  await page.goto(users);
  await expect(page).toHaveURL(/login\/\?next=/);
  await page.locator('#id_username').fill('operator');
  await page.locator('#id_password').fill(password);
  await page.locator('input[type=submit]').click();
  await expect(page.locator('#result_list tbody tr')).toHaveCount(100);
});

test('invalid credentials leave the visitor signed out', async ({ page }) => {
  await login(page, 'operator', 'incorrect');
  await expect(page.locator('.errornote')).toBeVisible();
  await page.goto(users);
  await expect(page.locator('#login-form')).toBeVisible();
});

test('logging out revokes access to protected lists', async ({ page }) => {
  await login(page);
  await page.locator('#logout-form button').click();
  await expect(page.getByText('Log in again')).toBeVisible();
  await page.goto(groups);
  await expect(page.locator('#login-form')).toBeVisible();
});

test('read-only staff can view users but cannot change profiles', async ({ page }) => {
  await login(page, 'reader');
  await page.goto(users);
  await expect(page.locator('.addlink')).toHaveCount(0);
  await page.locator('#result_list tbody th a').first().click();
  await expect(page.locator('.field-username .readonly')).toBeVisible();
  await expect(page.locator('[name=_save]')).toHaveCount(0);
});

for (const target of [groups, users + 'add/', users + '1/delete/']) {
  test(`read-only staff cannot access ${target}`, async ({ page }) => {
    await login(page, 'reader');
    expect((await page.goto(target)).status()).toBe(403);
  });
}

test.describe('operator', () => {
  test.beforeEach(async ({ page }) => login(page));

  for (const [term, expected] of [
    ['MEMBER0001', 'member0001'],
    ['person1234@example.test', 'member1234'],
    ['Family2499', 'member2499'],
    ['cohort02 family0102', 'member0102'],
    ['member0234 person0234', 'member0234'],
    ['operator', 'operator'],
  ]) {
    test(`find the user matching ${term}`, async ({ page }) => {
      await page.goto(users);
      await search(page, term);
      await expect(page.locator('#result_list tbody th a')).toHaveText([expected]);
      await page.locator('#result_list tbody th a').click();
      await expect(page.locator('#id_username')).toHaveValue(expected);
    });
  }

  test('empty search results can be cleared', async ({ page }) => {
    await page.goto(users);
    await search(page, 'no-such-member');
    await expect(page.locator('.paginator')).toContainText('0 users');
    await search(page, '');
    await expect(page.locator('#result_list tbody tr')).toHaveCount(100);
  });

  for (const [path, number, first] of [
    [users, 2, 'member0100'],
    [users, 3, 'member0200'],
    [users, 4, 'member0300'],
    [users, 25, 'member2400'],
    [users, 26, 'operator'],
    [groups, 2, 'Team 100'],
    [groups, 3, 'Team 200'],
  ]) {
    test(`paginate ${path} to page ${number}`, async ({ page }) => {
      await page.goto(path);
      await page.locator(`.paginator a[href$="p=${number}"]`).click();
      await expect(page.locator('#result_list tbody th a').first()).toHaveText(first);
      await expect(page.locator('.paginator .this-page')).toHaveText(String(number));
    });
  }

  for (const [field, heading] of [
    ['is_staff', 'staff status'],
    ['is_active', 'active'],
    ['is_superuser', 'superuser status'],
  ]) {
    for (const [label, value] of [
      ['Yes', '1'],
      ['No', '0'],
    ]) {
      test(`filter users by ${heading} = ${label}`, async ({ page }) => {
        await page.goto(users);
        await page
          .locator(`details[data-filter-title="${heading}"]`)
          .getByText(label, { exact: true })
          .click();
        await expect(page).toHaveURL(new RegExp(`${field}__exact=${value}`));
        await expect(page.locator('#result_list tbody tr').first()).toBeVisible();
        if (field === 'is_superuser' && value === '1') {
          await expect(page.locator('#result_list tbody th a')).toHaveText(['operator']);
        }
        await page.getByText('Clear all filters', { exact: false }).click();
        await expect(page).toHaveURL(/\/auth\/user\/\??$/);
      });
    }
  }

  for (const column of ['username', 'email', 'first_name', 'last_name']) {
    test(`sort and reverse ${column}`, async ({ page }) => {
      await page.goto(users);
      const header = page.locator(`th.column-${column}`);
      await header.locator('.text a').click();
      await expect(header).toHaveClass(/sorted/);
      const first = await page.locator('#result_list tbody th').first().innerText();
      await header.locator('.toggle').click();
      await expect(page.locator('#result_list tbody th').first()).not.toHaveText(first);
    });
  }

  for (const [i, field, value] of [
    [1, 'first_name', 'Renée'],
    [2, 'last_name', 'O’Neil'],
    [3, 'email', 'new@example.test'],
    [4, 'first_name', '東京'],
    [5, 'last_name', 'Smith & Jones'],
    [6, 'email', 'demo+ops@example.test'],
  ]) {
    test(`save user ${i} and inspect its audit trail`, async ({ page }) => {
      await page.goto(users);
      await search(page, 'member000' + i);
      await page.locator('#result_list tbody th a').click();
      await page.locator('#id_' + field).fill(value);
      await page.locator('[name=_continue]').click();
      await expect(page.locator('.messagelist .success')).toBeVisible();
      await page.reload();
      await expect(page.locator('#id_' + field)).toHaveValue(value);
      await page.locator('.historylink').click();
      await expect(page.locator('#change-history')).toContainText('Changed');
    });
  }

  for (const [name, permission] of [
    ['Editors', 'Can change user'],
    ['Auditors', 'Can view log entry'],
    ['Managers', 'Can add group'],
    ['Operators', 'Can delete session'],
  ]) {
    test(`create a group, assign ${permission} and delete it`, async ({ page }) => {
      await page.goto(groups + 'add/');
      await page.locator('#id_name').fill(name);
      const option = page.locator('#id_permissions_from option').filter({ hasText: permission }).first();
      const key = await option.getAttribute('value');
      await page.locator('#id_permissions_from').selectOption(key);
      await page.locator('#id_permissions_add').click();
      await page.locator('[name=_continue]').click();
      await expect(page.locator('#id_permissions_to option')).toHaveText([new RegExp(permission, 'i')]);
      await page.locator('.deletelink').click();
      await page.locator('input[type=submit]').click();
      await expect(page.locator('.messagelist .success')).toContainText('deleted');
      await search(page, name);
      await expect(page.locator('#result_list')).toHaveCount(0);
    });
  }

  for (const [path, field, value] of [
    [groups + 'add/', 'name', 'Team 000'],
    [groups + 'add/', 'name', ''],
    [users + 'add/', 'username', 'invalid name'],
    [users + 'add/', 'username', 'reader'],
    [users + '1/change/', 'email', 'missing-domain'],
  ]) {
    test(`reject invalid ${field} "${value}"`, async ({ page }) => {
      await page.goto(path);
      await page.locator('#id_' + field).fill(value);
      await page.locator('[name=_save]').click();
      await expect(page.locator('.field-' + field + ' .errorlist')).toBeVisible();
    });
  }
});
