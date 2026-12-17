// Start the fixture app, run a test command against it, then stop the app.
// Usage: node with-server.mjs <command> [args...]
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  console.error('Usage: node with-server.mjs <command> [args...]');
  process.exit(2);
}

const server = spawn('node', ['server.mjs'], { stdio: ['ignore', 'pipe', 'inherit'] });
const port = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('The fixture app did not report a port within 40 seconds.')), 40_000);
  server.once('exit', (code) => reject(new Error(`The fixture app exited with code ${code} before it was ready.`)));
  createInterface({ input: server.stdout }).once('line', (line) => {
    clearTimeout(timer);
    resolve(Number(line));
  });
});

const base = `http://127.0.0.1:${port}`;
const health = await fetch(`${base}/health`);
if ((await health.text()) !== 'ready') throw new Error('The fixture app did not report ready.');

const test = spawn(cmd, args, { stdio: 'inherit', env: { ...process.env, CIBENCH_BASE_URL: base } });
const code = await new Promise((resolve) => test.once('exit', (c, signal) => resolve(c ?? (signal ? 1 : 0))));
server.kill();
process.exit(code);
