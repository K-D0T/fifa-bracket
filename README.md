# 🏆 World Cup 2026 Bracket Pool

A March Madness–style bracket pool for the 2026 World Cup knockout stage.
After the group stage, every player logs in and picks the winner of every
match from the **Round of 32** all the way to the **Final** (plus the
third-place match). Picks lock when the knockouts kick off, brackets are
revealed, and the leaderboard updates as real results come in.

Built with zero npm dependencies: plain Node.js serverless functions, a
vanilla-JS bracket UI, and Redis for storage.

## How the pool works

1. **The first account to register becomes the commissioner** (admin) — no
   invite code needed. Everyone after that needs the invite code shown in the
   commissioner's admin tab.
2. After the group stage ends, the commissioner enters the 16 Round-of-32
   matchups in bracket order on the **Commissioner** tab.
3. Players fill in their brackets by clicking teams — picks cascade through
   the rounds and save automatically. Everyone's bracket stays private.
4. When the Round of 32 kicks off, the commissioner **locks picks**. Locking
   reveals all brackets to all players.
5. The commissioner clicks winners on the results bracket as matches finish.
   The leaderboard updates instantly for everyone.

### Scoring

| Round | Points per correct pick |
|---|---|
| Round of 32 | 1 |
| Round of 16 | 2 |
| Quarterfinal | 4 |
| Semifinal | 8 |
| Third-place match | 4 |
| Final | 16 |

Maximum possible: **84**. The leaderboard also shows each player's
"max possible" — points they could still reach given the results so far.

## Deploying to Vercel

1. **Import the repo**: at [vercel.com/new](https://vercel.com/new), import
   this GitHub repository. Framework preset **Other**, no build command —
   the defaults work as-is.
2. **Add Redis storage**: in the Vercel project, go to **Storage → Create
   Database → Upstash (Redis)** (free tier is plenty) and connect it to the
   project. This automatically sets the `KV_REST_API_URL` and
   `KV_REST_API_TOKEN` environment variables the app reads.
   - Already have an Upstash account? Setting `UPSTASH_REDIS_REST_URL` and
     `UPSTASH_REDIS_REST_TOKEN` manually works too.
3. **Redeploy** so the functions pick up the env vars, then open the app URL.
4. Register yourself first (you become commissioner), grab the invite code
   from the Commissioner tab, and send it to the others along with the URL.

Optional: set a `SESSION_SECRET` env var (any long random string) so logins
survive even if the Redis data is ever migrated.

## Running locally

```bash
node server.js          # http://localhost:3000
```

No Redis needed locally — data is stored in `data/db.json`. The same API
handler code runs locally and on Vercel.

### Tests

```bash
npm test
```

Boots the real server against a temp data directory and exercises the whole
lifecycle: registration/invite codes, login, pick validation, locking,
privacy rules, results entry, and scoring.

## Project layout

```
api/              Vercel serverless functions (auth, picks, admin)
lib/              shared server code (storage, auth, helpers)
public/           static frontend; bracket.js is shared with the server
server.js         local dev server wrapping the same API handlers
test/             end-to-end smoke test
```
