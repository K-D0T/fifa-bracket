'use strict';

const crypto = require('node:crypto');
const db = require('../lib/db');
const auth = require('../lib/auth');
const { sendJson, readJsonBody, cleanName, handler } = require('../lib/http');

module.exports = handler('POST', async (req, res) => {
  const body = await readJsonBody(req);
  const username = cleanName(body.username, 30).toLowerCase();
  const displayName = cleanName(body.displayName, 40) || username;
  const password = String(body.password || '');

  if (!/^[a-z0-9_.-]{2,30}$/.test(username)) {
    return sendJson(res, 400, { error: 'Username must be 2-30 characters: letters, numbers, _ . -' });
  }
  if (password.length < 6) {
    return sendJson(res, 400, { error: 'Password must be at least 6 characters' });
  }

  const { config, users } = await db.loadCore();
  const firstUser = users.length === 0;
  if (!firstUser && String(body.inviteCode || '').trim() !== config.inviteCode) {
    return sendJson(res, 403, { error: 'Wrong invite code — ask the commissioner for it' });
  }
  if (users.some((u) => u.username === username)) {
    return sendJson(res, 409, { error: 'That username is taken' });
  }

  const user = {
    id: crypto.randomUUID(),
    username,
    displayName,
    passHash: auth.hashPassword(password),
    isAdmin: firstUser, // the first account becomes the commissioner
    createdAt: new Date().toISOString()
  };
  users.push(user);
  await db.saveUsers(users);

  sendJson(res, 200, { user: auth.publicUser(user), firstUser }, {
    'Set-Cookie': await auth.sessionCookie(user.id)
  });
});
