// Password hashing (scrypt) and HMAC-signed cookie sessions.
'use strict';

const crypto = require('node:crypto');
const db = require('./db');

const SESSION_DAYS = 90;
// Secure cookies on Vercel (always https); plain cookies for http://localhost dev.
const SECURE = process.env.VERCEL || process.env.NODE_ENV === 'production' ? ' Secure;' : '';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return salt + ':' + hash;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 32);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

function sign(payload, secret) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

async function sessionCookie(userId) {
  const secret = await db.getSecret();
  const exp = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const payload = userId + '.' + exp;
  const token = payload + '.' + sign(payload, secret);
  return `session=${token}; Path=/; HttpOnly;${SECURE} SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}

function logoutCookie() {
  return `session=; Path=/; HttpOnly;${SECURE} SameSite=Lax; Max-Age=0`;
}

// Returns the logged-in user from `users`, or null.
async function userFromRequest(req, users) {
  const match = /(?:^|;\s*)session=([^;]+)/.exec(req.headers.cookie || '');
  if (!match) return null;
  const parts = match[1].split('.');
  if (parts.length !== 3) return null;
  const [userId, exp, sig] = parts;
  const secret = await db.getSecret();
  const expected = sign(userId + '.' + exp, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Number(exp) < Date.now()) return null;
  return users.find((u) => u.id === userId) || null;
}

function publicUser(u) {
  return { id: u.id, username: u.username, displayName: u.displayName, isAdmin: u.isAdmin };
}

module.exports = { hashPassword, verifyPassword, sessionCookie, logoutCookie, userFromRequest, publicUser };
