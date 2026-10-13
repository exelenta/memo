import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import session from './api/session.js';
import memos from './api/memos.js';
import memo from './api/memo.js';
import storage from './api/storage.js';

const handlers = { '/api/session': session, '/api/memos': memos, '/api/memo': memo, '/api/storage': storage };
const assets = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/links.js': ['links.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/icon.svg': ['icon.svg', 'image/svg+xml'] };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (handlers[path]) return handlers[path](req, res);
  if (!assets[path]) { res.writeHead(404); return res.end('Not found'); }
  try { const [file, type] = assets[path]; const content = await readFile(new URL(`public/${file}`, import.meta.url)); res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }); res.end(content); }
  catch { res.writeHead(500); res.end('File unavailable'); }
});
server.listen(Number(process.env.PORT || 3000), '127.0.0.1', () => console.log(`Local: http://127.0.0.1:${server.address().port}`));
