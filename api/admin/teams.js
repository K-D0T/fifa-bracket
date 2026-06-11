'use strict';

const db = require('../../lib/db');
const auth = require('../../lib/auth');
const { sendJson, readJsonBody, cleanName, handler } = require('../../lib/http');

module.exports = handler('PUT', async (req, res) => {
  const { users } = await db.loadCore();
  const me = await auth.userFromRequest(req, users);
  if (!me) return sendJson(res, 401, { error: 'Not logged in' });
  if (!me.isAdmin) return sendJson(res, 403, { error: 'Commissioner only' });

  const body = await readJsonBody(req);
  const teams = body.teams;
  if (!Array.isArray(teams) || teams.length !== db.TOTAL_SLOTS) {
    return sendJson(res, 400, { error: 'teams must be an array of 32 names' });
  }
  await db.saveTeams(teams.map((t) => cleanName(t, 40)));
  sendJson(res, 200, { ok: true });
});
