import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const database = new PGlite('database');
await database.query('SELECT 1 FROM projects LIMIT 1');
const html = await readFile('public/index.html');
const script = await readFile('public/app.js');
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/health') return res.end('ready');
    if (url.pathname === '/app.js') {
      res.setHeader('Content-Type', 'text/javascript');
      return res.end(script);
    }
    if (url.pathname === '/projects') {
      res.setHeader('Content-Type', 'application/json');
      if (req.method === 'POST') {
        let name = '';
        for await (const chunk of req) name += chunk;
        await database.query('INSERT INTO projects (name) VALUES ($1)', [name]);
        return res.end('{}');
      }
      const { rows } = await database.query(
        'SELECT name FROM projects WHERE name ILIKE $1 ORDER BY name LIMIT 10',
        [`%${url.searchParams.get('q') ?? ''}%`],
      );
      return res.end(JSON.stringify(rows));
    }
    res.setHeader('Content-Type', 'text/html');
    res.end(html);
  } catch {
    res.writeHead(500).end('Request failed');
  }
});
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
process.once('SIGTERM', () => server.close(() => database.close()));
