'use strict';

const db = require('../lib/db');
const auth = require('../lib/auth');
const { sendJson, readJsonBody, cleanName, handler } = require('../lib/http');

// Best-effort rate limiting (per serverless instance).
const attempts = new Map(); // ip -> { count, resetAt }

function tooManyAttempts(ip) {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < now) {
    attempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 30;
}

module.exports = handler('POST', async (req, res) => {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0];
  if (tooManyAttempts(ip)) {
    return sendJson(res, 429, { error: 'Too many attempts — try again in 15 minutes' });
  }

  const body = await readJsonBody(req);
  const username = cleanName(body.username, 30).toLowerCase();
  const { users } = await db.loadCore();
  const user = users.find((u) => u.username === username);
  if (!user || !auth.verifyPassword(String(body.password || ''), user.passHash)) {
    return sendJson(res, 401, { error: 'Wrong username or password' });
  }

  sendJson(res, 200, { user: auth.publicUser(user) }, {
    'Set-Cookie': await auth.sessionCookie(user.id)
  });
});
