// Shared bracket logic for a 32-team single-elimination knockout
// (2026 World Cup format: Round of 32 -> Round of 16 -> QF -> SF -> Third place + Final).
//
// Teams are identified by their entry slot (0-31). Round of 32 match i (0-15)
// is contested by slots 2i and 2i+1. Matches are numbered:
//   0-15  Round of 32
//   16-23 Round of 16
//   24-27 Quarterfinals
//   28-29 Semifinals
//   30    Final
//   31    Third-place match (losers of the two semifinals)
//
// A "picks" map (matchId -> winning slot) is the same shape whether it holds a
// player's predictions or the actual results. This file runs in Node and in
// the browser.
(function (global) {
  'use strict';

  var TOTAL_SLOTS = 32;
  var TOTAL_MATCHES = 32;
  var FINAL = 30;
  var THIRD = 31;

  var ROUNDS = [
    { key: 'r32', name: 'Round of 32', start: 0, count: 16 },
    { key: 'r16', name: 'Round of 16', start: 16, count: 8 },
    { key: 'qf', name: 'Quarterfinals', start: 24, count: 4 },
    { key: 'sf', name: 'Semifinals', start: 28, count: 2 },
    { key: 'final', name: 'Final', start: 30, count: 1 },
    { key: 'third', name: 'Third place', start: 31, count: 1 }
  ];

  var DEFAULT_POINTS = { r32: 1, r16: 2, qf: 4, sf: 8, final: 16, third: 4 };

  function roundKey(m) {
    if (m <= 15) return 'r32';
    if (m <= 23) return 'r16';
    if (m <= 27) return 'qf';
    if (m <= 29) return 'sf';
    if (m === FINAL) return 'final';
    return 'third';
  }

  // The two matches whose outcomes determine the entrants of match m.
  function feeders(m) {
    if (m >= 16 && m <= 23) return [2 * (m - 16), 2 * (m - 16) + 1];
    if (m >= 24 && m <= 27) return [16 + 2 * (m - 24), 16 + 2 * (m - 24) + 1];
    if (m >= 28 && m <= 29) return [24 + 2 * (m - 28), 24 + 2 * (m - 28) + 1];
    if (m === FINAL || m === THIRD) return [28, 29];
    return null;
  }

  function get(picks, m) {
    var v = picks[m];
    return v === undefined || v === null ? null : Number(v);
  }

  // Entrants [a, b] of match m given a picks/results map; null where unknown.
  function entrants(m, picks) {
    if (m <= 15) return [2 * m, 2 * m + 1];
    var f = feeders(m);
    if (m === THIRD) return [loserOf(f[0], picks), loserOf(f[1], picks)];
    return [get(picks, f[0]), get(picks, f[1])];
  }

  function loserOf(m, picks) {
    var e = entrants(m, picks);
    var w = get(picks, m);
    if (w === null || e[0] === null || e[1] === null) return null;
    return e[0] === w ? e[1] : e[0];
  }

  // Returns a normalized copy of `picks` with every invalid or orphaned pick
  // removed (a pick is valid only if the picked team is an entrant of that
  // match given the earlier picks). Keys become numbers 0-31.
  function clean(picks) {
    var out = {};
    for (var m = 0; m < TOTAL_MATCHES; m++) {
      var p = get(picks, m);
      if (p === null || !Number.isInteger(p) || p < 0 || p >= TOTAL_SLOTS) continue;
      var e = entrants(m, out);
      if (e[0] === p || e[1] === p) out[m] = p;
    }
    return out;
  }

  // True if `picks` contains no invalid entries (cleaning changes nothing).
  function isValid(picks) {
    var cleaned = clean(picks);
    for (var k in picks) {
      if (!Object.prototype.hasOwnProperty.call(picks, k)) continue;
      var m = Number(k);
      if (cleaned[m] !== Number(picks[k])) return false;
    }
    return true;
  }

  function score(picks, results, points) {
    var pts = points || DEFAULT_POINTS;
    var total = 0;
    for (var m = 0; m < TOTAL_MATCHES; m++) {
      var r = get(results, m);
      if (r !== null && get(picks, m) === r) total += pts[roundKey(m)] || 0;
    }
    return total;
  }

  // Slots that have lost a completed match, keyed by the match they lost.
  function losses(results) {
    var lost = {}; // slot -> [matchId, ...]
    for (var m = 0; m < TOTAL_MATCHES; m++) {
      var l = loserOf(m, results);
      if (l !== null) (lost[l] = lost[l] || []).push(m);
    }
    return lost;
  }

  // Points still attainable: unscored picks whose team can still win that
  // match. A semifinal loss only rules a team out of the final, not the
  // third-place match.
  function possibleScore(picks, results, points) {
    var pts = points || DEFAULT_POINTS;
    var lost = losses(results);
    var total = score(picks, results, pts);
    for (var m = 0; m < TOTAL_MATCHES; m++) {
      if (get(results, m) !== null) continue;
      var p = get(picks, m);
      if (p === null) continue;
      var defeats = lost[p] || [];
      var alive = m === THIRD
        ? defeats.every(function (d) { return d === 28 || d === 29; })
        : defeats.length === 0;
      if (alive) total += pts[roundKey(m)] || 0;
    }
    return total;
  }

  var api = {
    TOTAL_SLOTS: TOTAL_SLOTS,
    TOTAL_MATCHES: TOTAL_MATCHES,
    FINAL: FINAL,
    THIRD: THIRD,
    ROUNDS: ROUNDS,
    DEFAULT_POINTS: DEFAULT_POINTS,
    roundKey: roundKey,
    feeders: feeders,
    entrants: entrants,
    loserOf: loserOf,
    clean: clean,
    isValid: isValid,
    score: score,
    losses: losses,
    possibleScore: possibleScore
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Bracket = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
