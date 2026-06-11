// Tiny request/response helpers shared by all API functions. Written against
// plain Node req/res so the same handlers run on Vercel and in the local dev
// server.
'use strict';

const MAX_BODY = 64 * 1024;

function sendJson(res, status, body, headers) {
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, headers));
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  // Vercel parses JSON bodies before invoking the function.
  if (req.body !== undefined) {
    return Promise.resolve(typeof req.body === 'object' && req.body !== null ? req.body : {});
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(new Error('invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function cleanName(value, max) {
  return String(value || '').trim().slice(0, max);
}

// Wraps a handler with method enforcement and error -> JSON conversion.
function handler(method, fn) {
  return async (req, res) => {
    if (req.method !== method) return sendJson(res, 405, { error: 'Method not allowed' });
    try {
      await fn(req, res);
    } catch (err) {
      const client = err.message === 'invalid JSON' || err.message === 'body too large';
      sendJson(res, client ? 400 : 500, { error: client ? err.message : 'Server error: ' + err.message });
    }
  };
}

module.exports = { sendJson, readJsonBody, cleanName, handler };
