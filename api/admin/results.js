'use strict';

const db = require('../../lib/db');
const auth = require('../../lib/auth');
const { sendJson, readJsonBody, handler } = require('../../lib/http');
const Bracket = require('../../public/bracket.js');

module.exports = handler('PUT', async (req, res) => {
  const { users } = await db.loadCore();
  const me = await auth.userFromRequest(req, users);
  if (!me) return sendJson(res, 401, { error: 'Not logged in' });
  if (!me.isAdmin) return sendJson(res, 403, { error: 'Commissioner only' });

  const body = await readJsonBody(req);
  const results = body.results;
  if (typeof results !== 'object' || results === null || Array.isArray(results)) {
    return sendJson(res, 400, { error: 'results must be an object' });
  }
  if (!Bracket.isValid(results)) return sendJson(res, 400, { error: 'Invalid results for the bracket' });

  await db.saveResults(Bracket.clean(results));
  sendJson(res, 200, { ok: true });
});
