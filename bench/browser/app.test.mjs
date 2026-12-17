import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { chromium } from 'playwright';

test('the application saves a new item and displays it', async () => {
  const items = [];
  const server = createServer((request, response) => {
    if (request.url === '/items') {
      response.setHeader('content-type', 'application/json');
      if (request.method === 'POST') {
        let body = '';
        request.on('data', chunk => { body += chunk; });
        request.on('end', () => {
          items.push(body);
          response.end(JSON.stringify(items));
        });
        return;
      }
      response.end(JSON.stringify(items));
      return;
    }

    response.setHeader('content-type', 'text/html');
    response.end(`<!doctype html>
      <label>Item <input></label>
      <button>Add</button>
      <output aria-live="polite"></output>
      <script>
        document.querySelector('button').onclick = async () => {
          const response = await fetch('/items', { method: 'POST', body: document.querySelector('input').value });
          document.querySelector('output').textContent = (await response.json()).join(', ');
        };
      </script>`);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const baseURL = `http://127.0.0.1:${server.address().port}`;
    const browser = await chromium.launch({
      executablePath: process.env.CIBENCH_CHROMIUM_EXECUTABLE || undefined,
    });
    try {
      const page = await browser.newPage({ baseURL });
      await page.goto('/');
      await page.getByLabel('Item').fill('first item');
      await page.getByRole('button', { name: 'Add' }).click();
      await page.getByText('first item', { exact: true }).waitFor();
      const result = await page.request.get('/items');
      assert.deepEqual(await result.json(), ['first item']);
    } finally {
      await browser.close();
    }
  } finally {
    server.close();
    await once(server, 'close');
  }
});
