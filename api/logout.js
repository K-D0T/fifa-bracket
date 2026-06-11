'use strict';

const auth = require('../lib/auth');
const { sendJson, handler } = require('../lib/http');

module.exports = handler('POST', async (req, res) => {
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': auth.logoutCookie() });
});
