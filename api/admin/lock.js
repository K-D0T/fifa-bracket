'use strict';

const db = require('../../lib/db');
const auth = require('../../lib/auth');
const { sendJson, readJsonBody, handler } = require('../../lib/http');

module.exports = handler('POST', async (req, res) => {
  const { config, users } = await db.loadCore();
  const me = await auth.userFromRequest(req, users);
  if (!me) return sendJson(res, 401, { error: 'Not logged in' });
  if (!me.isAdmin) return sendJson(res, 403, { error: 'Commissioner only' });

  const body = await readJsonBody(req);
  config.locked = Boolean(body.locked);
  await db.saveConfig(config);
  sendJson(res, 200, { ok: true, locked: config.locked });
});
