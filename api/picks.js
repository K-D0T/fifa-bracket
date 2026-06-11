'use strict';

const db = require('../lib/db');
const auth = require('../lib/auth');
const { sendJson, readJsonBody, handler } = require('../lib/http');
const Bracket = require('../public/bracket.js');

module.exports = handler('PUT', async (req, res) => {
  const { config, users, teams } = await db.loadCore();
  const me = await auth.userFromRequest(req, users);
  if (!me) return sendJson(res, 401, { error: 'Not logged in' });
  if (config.locked) return sendJson(res, 403, { error: 'Picks are locked' });
  if (!teams.every((t) => typeof t === 'string' && t.trim() !== '')) {
    return sendJson(res, 400, { error: 'Teams have not been entered yet' });
  }

  const body = await readJsonBody(req);
  const picks = body.picks;
  if (typeof picks !== 'object' || picks === null || Array.isArray(picks)) {
    return sendJson(res, 400, { error: 'picks must be an object' });
  }
  if (!Bracket.isValid(picks)) return sendJson(res, 400, { error: 'Invalid picks for the bracket' });

  const cleaned = Bracket.clean(picks);
  await db.setPicks(me.id, cleaned);
  sendJson(res, 200, { ok: true, picks: cleaned });
});
