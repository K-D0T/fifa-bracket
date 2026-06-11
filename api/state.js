'use strict';

const db = require('../lib/db');
const auth = require('../lib/auth');
const { sendJson, handler } = require('../lib/http');
const Bracket = require('../public/bracket.js');

module.exports = handler('GET', async (req, res) => {
  const { config, users, teams, results } = await db.loadCore();
  const me = await auth.userFromRequest(req, users);
  if (!me) return sendJson(res, 401, { error: 'Not logged in' });

  const allPicks = await db.getAllPicks(users.map((u) => u.id));
  const scores = {};
  const possible = {};
  for (const u of users) {
    scores[u.id] = Bracket.score(allPicks[u.id], results, config.points);
    possible[u.id] = Bracket.possibleScore(allPicks[u.id], results, config.points);
  }

  const state = {
    me: auth.publicUser(me),
    title: config.title,
    locked: config.locked,
    teamsSet: teams.every((t) => typeof t === 'string' && t.trim() !== ''),
    teams,
    points: config.points,
    results,
    myPicks: allPicks[me.id] || {},
    users: users.map(auth.publicUser),
    scores,
    possible,
    // Other players' brackets stay hidden until picks lock.
    allPicks: config.locked ? allPicks : null
  };
  if (me.isAdmin) state.inviteCode = config.inviteCode;
  sendJson(res, 200, state);
});
