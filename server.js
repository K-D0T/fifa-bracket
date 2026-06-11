#!/usr/bin/env node
// Local development server. Routes /api/* to the same functions Vercel runs,
// and serves the static frontend from public/. With no Redis env vars set,
// data lives in data/db.json.
//
//   node server.js          (PORT and DATA_DIR env vars optional)
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');

const routes = {
  '/api/register': require('./api/register'),
  '/api/login': require('./api/login'),
  '/api/logout': require('./api/logout'),
  '/api/state': require('./api/state'),
  '/api/picks': require('./api/picks'),
  '/api/admin/teams': require('./api/admin/teams'),
  '/api/admin/lock': require('./api/admin/lock'),
  '/api/admin/results': require('./api/admin/results')
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  const route = routes[url.pathname];
  if (route) {
    Promise.resolve(route(req, res)).catch((err) => {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    });
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`World Cup bracket pool (local dev) on http://localhost:${PORT}`);
    console.log('First account to register becomes the commissioner.');
  });
}

module.exports = { server };
