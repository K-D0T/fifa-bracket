// Storage layer. On Vercel this talks to Upstash Redis over its REST API
// (KV_REST_API_URL/TOKEN or UPSTASH_REDIS_REST_URL/TOKEN). With no Redis env
// vars set — local dev and tests — it falls back to a JSON file on disk.
//
// Keys: config, users, teams, results, picks:<userId>, session-secret.
// Picks are stored per player so two people saving at once never clobber
// each other.
'use strict';

const crypto = require('node:crypto');

const REST_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REST_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

const TOTAL_SLOTS = 32;
const DEFAULT_POINTS = { r32: 1, r16: 2, qf: 4, sf: 8, final: 16, third: 4 };

function restBackend() {
  async function cmd(parts) {
    const res = await fetch(REST_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${REST_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(parts)
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error('Redis error: ' + (data.error || res.status));
    return data.result;
  }
  return {
    get: async (key) => {
      const v = await cmd(['GET', key]);
      return v === null || v === undefined ? null : JSON.parse(v);
    },
    set: async (key, value) => { await cmd(['SET', key, JSON.stringify(value)]); },
    mget: async (keys) => {
      if (keys.length === 0) return [];
      const vs = await cmd(['MGET', ...keys]);
      return vs.map((v) => (v === null || v === undefined ? null : JSON.parse(v)));
    }
  };
}

function fileBackend() {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
  const file = path.join(dir, 'db.json');
  const read = () => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
  };
  const write = (all) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(all, null, 2));
    fs.renameSync(file + '.tmp', file);
  };
  return {
    get: async (key) => { const all = read(); return key in all ? all[key] : null; },
    set: async (key, value) => { const all = read(); all[key] = value; write(all); },
    mget: async (keys) => { const all = read(); return keys.map((k) => (k in all ? all[k] : null)); }
  };
}

const backend = REST_URL && REST_TOKEN ? restBackend() : fileBackend();

// Core pool state, with defaults created on first access.
async function loadCore() {
  let [config, users, teams, results] = await backend.mget(['config', 'users', 'teams', 'results']);
  if (!config) {
    config = {
      title: 'World Cup 2026 Bracket',
      inviteCode: crypto.randomBytes(4).toString('hex'),
      locked: false,
      points: DEFAULT_POINTS
    };
    await backend.set('config', config);
  }
  return {
    config,
    users: users || [],
    teams: teams || new Array(TOTAL_SLOTS).fill(''),
    results: results || {}
  };
}

const saveConfig = (config) => backend.set('config', config);
const saveUsers = (users) => backend.set('users', users);
const saveTeams = (teams) => backend.set('teams', teams);
const saveResults = (results) => backend.set('results', results);

async function getPicks(userId) {
  return (await backend.get('picks:' + userId)) || {};
}

const setPicks = (userId, picks) => backend.set('picks:' + userId, picks);

async function getAllPicks(userIds) {
  const values = await backend.mget(userIds.map((id) => 'picks:' + id));
  const out = {};
  userIds.forEach((id, i) => { out[id] = values[i] || {}; });
  return out;
}

// Session-signing secret: SESSION_SECRET env var if set, otherwise generated
// once and persisted alongside the rest of the data.
async function getSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  let secret = await backend.get('session-secret');
  if (!secret) {
    secret = crypto.randomBytes(32).toString('hex');
    await backend.set('session-secret', secret);
  }
  return secret;
}

module.exports = {
  TOTAL_SLOTS,
  loadCore,
  saveConfig,
  saveUsers,
  saveTeams,
  saveResults,
  getPicks,
  setPicks,
  getAllPicks,
  getSecret
};
