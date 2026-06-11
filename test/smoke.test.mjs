// End-to-end smoke test: boots the local dev server (file-backed storage in a
// temp dir) and drives the full pool lifecycle through the HTTP API — the
// same handler code that runs on Vercel.
// Run with: npm test
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const dataDir = mkdtempSync(path.join(tmpdir(), 'bracket-test-'));
process.env.DATA_DIR = dataDir;
delete process.env.KV_REST_API_URL;
delete process.env.UPSTASH_REDIS_REST_URL;

const { server } = await import('../server.js');
const db = (await import('../lib/db.js')).default ?? (await import('../lib/db.js'));
const bracketModule = await import('../public/bracket.js');
const Bracket = bracketModule.default ?? bracketModule;

await new Promise((resolve) => server.listen(0, resolve));
const base = `http://localhost:${server.address().port}`;

const jars = new Map(); // user -> cookie

async function call(user, method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(jars.has(user) ? { Cookie: jars.get(user) } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) jars.set(user, setCookie.split(';')[0]);
  return { status: res.status, body: await res.json() };
}

// A full bracket where the lower (preferLow) or higher slot wins every match.
function chalkPicks(preferLow) {
  const picks = {};
  for (let m = 0; m < 32; m++) {
    const e = Bracket.entrants(m, picks);
    if (e[0] === null || e[1] === null) continue;
    picks[m] = preferLow ? Math.min(e[0], e[1]) : Math.max(e[0], e[1]);
  }
  return picks;
}

let failures = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`  ok - ${name}`);
  } catch (err) {
    failures++;
    console.error(`  FAIL - ${name}\n    ${err.message}`);
  }
}

// ---------------------------------------------------------------- accounts

await test('first registered user becomes commissioner', async () => {
  const r = await call('kaiden', 'POST', '/api/register', {
    username: 'Kaiden', password: 'secret1', displayName: 'Kaiden'
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.isAdmin, true);
  assert.equal(r.body.firstUser, true);
});

await test('registration requires the invite code', async () => {
  const r = await call('josh', 'POST', '/api/register', {
    username: 'josh', password: 'secret1', inviteCode: 'wrong-code'
  });
  assert.equal(r.status, 403);
});

const { config } = await db.loadCore();
const invite = config.inviteCode;
const points = config.points;
const MAX_SCORE = 16 * points.r32 + 8 * points.r16 + 4 * points.qf + 2 * points.sf + points.final + points.third;

await test('friends can register with the invite code', async () => {
  for (const name of ['josh', 'caitlin', 'josh2']) {
    const r = await call(name, 'POST', '/api/register', {
      username: name, password: 'secret1', inviteCode: invite
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.isAdmin, false);
  }
});

await test('duplicate usernames are rejected', async () => {
  const r = await call('dup', 'POST', '/api/register', {
    username: 'JOSH', password: 'secret1', inviteCode: invite
  });
  assert.equal(r.status, 409);
});

await test('login works and bad passwords are rejected', async () => {
  jars.delete('josh');
  let r = await call('josh', 'POST', '/api/login', { username: 'josh', password: 'nope' });
  assert.equal(r.status, 401);
  r = await call('josh', 'POST', '/api/login', { username: 'josh', password: 'secret1' });
  assert.equal(r.status, 200);
});

await test('state requires login', async () => {
  const r = await call('anon', 'GET', '/api/state');
  assert.equal(r.status, 401);
});

// ------------------------------------------------------------------- teams

await test('picks are rejected before teams are set', async () => {
  const r = await call('josh', 'PUT', '/api/picks', { picks: { 0: 0 } });
  assert.equal(r.status, 400);
});

const teams = Array.from({ length: 32 }, (_, i) => `Team ${i + 1}`);

await test('only the commissioner can set teams', async () => {
  const r = await call('josh', 'PUT', '/api/admin/teams', { teams });
  assert.equal(r.status, 403);
  const r2 = await call('kaiden', 'PUT', '/api/admin/teams', { teams });
  assert.equal(r2.status, 200);
});

// ------------------------------------------------------------------- picks

await test('a full valid bracket is accepted and persisted', async () => {
  const picks = chalkPicks(true);
  assert.equal(Object.keys(picks).length, 32);
  const r = await call('josh', 'PUT', '/api/picks', { picks });
  assert.equal(r.status, 200);
  const s = await call('josh', 'GET', '/api/state');
  assert.deepEqual(s.body.myPicks, picks);
});

await test('inconsistent picks are rejected', async () => {
  // Team in slot 5 can't win match 0 (its entrants are slots 0 and 1).
  const r = await call('caitlin', 'PUT', '/api/picks', { picks: { 0: 5 } });
  assert.equal(r.status, 400);
});

await test('partial brackets are allowed', async () => {
  const r = await call('caitlin', 'PUT', '/api/picks', { picks: { 0: 1, 1: 2, 16: 1 } });
  assert.equal(r.status, 200);
});

await test('other players’ picks and the invite code are hidden', async () => {
  const s = await call('caitlin', 'GET', '/api/state');
  assert.equal(s.body.allPicks, null);
  assert.equal(s.body.inviteCode, undefined);
});

// -------------------------------------------------------------------- lock

await test('commissioner can lock picks', async () => {
  const r = await call('kaiden', 'POST', '/api/admin/lock', { locked: true });
  assert.equal(r.status, 200);
});

await test('picks are rejected after lock', async () => {
  const r = await call('josh', 'PUT', '/api/picks', { picks: { 0: 0 } });
  assert.equal(r.status, 403);
});

await test('all picks become visible after lock', async () => {
  const s = await call('caitlin', 'GET', '/api/state');
  const joshId = s.body.users.find((u) => u.username === 'josh').id;
  assert.notEqual(s.body.allPicks, null);
  assert.equal(Object.keys(s.body.allPicks[joshId]).length, 32);
});

// ----------------------------------------------------------------- results

await test('commissioner enters results and scoring is correct', async () => {
  let r = await call('kaiden', 'PUT', '/api/admin/results', { results: { 0: 0, 1: 2 } });
  assert.equal(r.status, 200);

  let s = await call('josh', 'GET', '/api/state');
  const ids = Object.fromEntries(s.body.users.map((u) => [u.username, u.id]));
  // Josh picked the low slot everywhere: match 0 -> 0 and match 1 -> 2, both correct.
  assert.equal(s.body.scores[ids.josh], 2 * points.r32);
  // Caitlin picked 0:1 (wrong) and 1:2 (correct).
  assert.equal(s.body.scores[ids.caitlin], points.r32);

  // Now the high slot wins everything — the exact opposite of Josh's bracket.
  r = await call('kaiden', 'PUT', '/api/admin/results', { results: chalkPicks(false) });
  assert.equal(r.status, 200);
  s = await call('josh', 'GET', '/api/state');
  assert.equal(s.body.scores[ids.josh], 0);
  assert.equal(s.body.possible[ids.josh], 0);
});

await test('non-admins cannot write results', async () => {
  const r = await call('josh', 'PUT', '/api/admin/results', { results: { 0: 0 } });
  assert.equal(r.status, 403);
});

await test('a perfect bracket scores the maximum', async () => {
  const results = chalkPicks(false);
  assert.equal(Bracket.score(results, results, points), MAX_SCORE);
  assert.equal(MAX_SCORE, 84);
});

await test('possibleScore lets a semifinal loser win third place', async () => {
  // Results through the quarterfinals only; the picks match them exactly.
  const all = chalkPicks(false);
  const results = {};
  for (let m = 0; m < 28; m++) results[m] = all[m];
  assert.equal(Bracket.isValid(results), true);
  // Earned so far: all of R32 + R16 + QF. Everything else is still live,
  // including the third-place pick (a predicted semifinal loser).
  assert.equal(Bracket.possibleScore(all, results, points), MAX_SCORE);
});

// ------------------------------------------------------------------ wrapup

server.close();
rmSync(dataDir, { recursive: true, force: true });

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log('\nAll smoke tests passed.');
