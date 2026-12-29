// Static file server for the app. It holds no market data and talks to no exchange.
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC = /^(index\.html|favicon\.svg|(js|css|vendor)[\\/].+\.(js|mjs|css))$/;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 5180;
const MARK = 'market-overview';
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src https://api.hyperliquid.xyz wss://api.hyperliquid.xyz";

const server = createServer(async (req, res) => {
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).slice(1) || 'index.html'; } catch { path = ''; }
  path = normalize(path);
  if (!PUBLIC.test(path)) return void res.writeHead(404).end('Not found');
  try {
    const body = await readFile(join(ROOT, path));
    res.writeHead(200, { 'Content-Type': `${TYPES[extname(path)]}; charset=utf-8`, 'Cache-Control': 'no-cache', 'X-App': MARK, 'Content-Security-Policy': CSP });
    res.end(body);
  } catch { res.writeHead(404).end('Not found'); }
});

const openBrowser = (url) => {
  if (!process.argv.includes('--open')) return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
};

server.on('error', async (e) => {
  if (e.code !== 'EADDRINUSE') throw e;
  const url = `http://localhost:${PORT}`;
  const ours = await fetch(`http://127.0.0.1:${PORT}`).then((r) => r.headers.get('x-app') === MARK, () => false);
  if (ours) {
    console.log(`Market Overview is already running at ${url}`);
    openBrowser(url);
  } else {
    console.error(`Port ${PORT} is used by another program. Close it, or choose another port: set PORT=5190`);
    process.exitCode = 1;
  }
});

server.listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`Market Overview is running at ${url}\nClose this window or press Ctrl+C to stop it.`);
  openBrowser(url);
});
