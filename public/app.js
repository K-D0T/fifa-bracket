/* World Cup 2026 bracket pool — frontend. Uses the same Bracket module as the server. */
(function () {
  'use strict';

  var state = null; // last /api/state payload
  var myPicks = {}; // working copy of my picks
  var adminResults = {}; // working copy of results (commissioner)
  var viewingUserId = null; // whose bracket is shown (null = mine)
  var saveTimer = null;

  var $ = function (sel) { return document.querySelector(sel); };

  function api(method, url, body) {
    return fetch(url, {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
        return data;
      });
    });
  }

  // ------------------------------------------------------------ navigation

  function showView(name) {
    document.querySelectorAll('.view').forEach(function (v) { v.classList.add('hidden'); });
    $('#view-' + name).classList.remove('hidden');
    document.querySelectorAll('.navbtn').forEach(function (b) {
      b.classList.toggle('active', b.dataset.view === name);
    });
    if (name !== 'bracket') viewingUserId = null;
  }

  document.querySelectorAll('.navbtn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      viewingUserId = null;
      showView(btn.dataset.view);
      render();
    });
  });

  $('#logoutBtn').addEventListener('click', function () {
    api('POST', '/api/logout').then(function () { location.reload(); });
  });

  // ------------------------------------------------------------------ auth

  $('#tabLogin').addEventListener('click', function () { switchAuthTab(true); });
  $('#tabRegister').addEventListener('click', function () { switchAuthTab(false); });

  function switchAuthTab(login) {
    $('#tabLogin').classList.toggle('active', login);
    $('#tabRegister').classList.toggle('active', !login);
    $('#loginForm').classList.toggle('hidden', !login);
    $('#registerForm').classList.toggle('hidden', login);
    $('#authError').textContent = '';
  }

  function formData(form) {
    var out = {};
    new FormData(form).forEach(function (v, k) { out[k] = v; });
    return out;
  }

  $('#loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    api('POST', '/api/login', formData(e.target))
      .then(boot)
      .catch(function (err) { $('#authError').textContent = err.message; });
  });

  $('#registerForm').addEventListener('submit', function (e) {
    e.preventDefault();
    api('POST', '/api/register', formData(e.target))
      .then(function (res) {
        if (res.firstUser) alert('You are the first player, so you are the commissioner! Find the invite code for the others in the Commissioner tab.');
        boot();
      })
      .catch(function (err) { $('#authError').textContent = err.message; });
  });

  // ------------------------------------------------------- bracket rendering

  function teamName(slot) {
    if (slot === null || slot === undefined) return null;
    return state.teams[slot] || ('Team ' + (slot + 1));
  }

  function userById(id) {
    return state.users.find(function (u) { return u.id === id; });
  }

  // Build one match card.
  // opts: { picks, editable, onPick, grade } — grade=true colours the pick
  // against the real results.
  function matchCard(m, opts) {
    var card = document.createElement('div');
    card.className = 'match';
    var label = document.createElement('div');
    label.className = 'mlabel';
    label.textContent = matchLabel(m);
    card.appendChild(label);

    var ents = Bracket.entrants(m, opts.picks);
    var pick = opts.picks[m] !== undefined ? Number(opts.picks[m]) : null;
    var result = state.results[m] !== undefined ? Number(state.results[m]) : null;

    ents.forEach(function (slot) {
      var row = document.createElement('div');
      row.className = 'teamrow';
      if (slot === null) {
        row.classList.add('tbd');
        row.textContent = '—';
      } else {
        row.textContent = teamName(slot);
        if (slot === pick) {
          row.classList.add('picked');
          if (opts.grade && result !== null) {
            row.classList.remove('picked');
            row.classList.add(result === pick ? 'correct' : 'wrong');
          }
        }
        if (opts.grade && result !== null && slot === result) row.classList.add('actual-winner');
        if (opts.editable) {
          row.classList.add('clickable');
          row.addEventListener('click', function () { opts.onPick(m, slot); });
        }
      }
      card.appendChild(row);
    });
    return card;
  }

  function matchLabel(m) {
    if (m <= 15) return 'R32 · ' + (m + 1);
    if (m <= 23) return 'R16 · ' + (m - 15);
    if (m <= 27) return 'QF · ' + (m - 23);
    if (m <= 29) return 'SF · ' + (m - 27);
    if (m === 30) return 'Final';
    return 'Third place';
  }

  function roundCol(label, matchIds, opts) {
    var col = document.createElement('div');
    col.className = 'round-col';
    if (label) {
      var l = document.createElement('div');
      l.className = 'round-label';
      l.textContent = label;
      col.appendChild(l);
    }
    matchIds.forEach(function (m) { col.appendChild(matchCard(m, opts)); });
    return col;
  }

  function renderBracket(root, opts) {
    root.innerHTML = '';
    var wrap = document.createElement('div');
    wrap.className = 'bracket';

    wrap.appendChild(roundCol('Round of 32', [0, 1, 2, 3, 4, 5, 6, 7], opts));
    wrap.appendChild(roundCol('Round of 16', [16, 17, 18, 19], opts));
    wrap.appendChild(roundCol('Quarterfinals', [24, 25], opts));
    wrap.appendChild(roundCol('Semifinals', [28], opts));

    var center = document.createElement('div');
    center.className = 'round-col center-col';
    var fl = document.createElement('div');
    fl.className = 'round-label';
    fl.textContent = 'Final';
    center.appendChild(fl);
    center.appendChild(matchCard(30, opts));

    var champ = document.createElement('div');
    champ.className = 'champion-box';
    var champPick = opts.picks[30] !== undefined ? Number(opts.picks[30]) : null;
    champ.innerHTML = '<div class="clabel">🏆 Champion</div><div class="cname"></div>';
    champ.querySelector('.cname').textContent = champPick !== null ? teamName(champPick) : '—';
    center.appendChild(champ);

    var tl = document.createElement('div');
    tl.className = 'round-label';
    tl.textContent = 'Third place';
    center.appendChild(tl);
    center.appendChild(matchCard(31, opts));
    wrap.appendChild(center);

    wrap.appendChild(roundCol('Semifinals', [29], opts));
    wrap.appendChild(roundCol('Quarterfinals', [26, 27], opts));
    wrap.appendChild(roundCol('Round of 16', [20, 21, 22, 23], opts));
    wrap.appendChild(roundCol('Round of 32', [8, 9, 10, 11, 12, 13, 14, 15], opts));

    root.appendChild(wrap);
  }

  // ------------------------------------------------------------- my bracket

  function onMyPick(m, slot) {
    if (Number(myPicks[m]) === slot) delete myPicks[m]; // click winner again to undo
    else myPicks[m] = slot;
    myPicks = Bracket.clean(myPicks); // drops downstream picks that no longer make sense
    renderBracketView();
    $('#bracketStatus').textContent = 'Saving…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      api('PUT', '/api/picks', { picks: myPicks })
        .then(function () { $('#bracketStatus').textContent = 'Saved ✓'; })
        .catch(function (err) { $('#bracketStatus').textContent = 'Save failed: ' + err.message; });
    }, 500);
  }

  function renderBracketView() {
    var notice = $('#bracketNotice');
    notice.classList.add('hidden');

    if (!state.teamsSet) {
      $('#bracketTitle').textContent = 'My Bracket';
      $('#bracketStatus').textContent = '';
      notice.textContent = 'The group stage isn’t finished yet — the bracket opens once the commissioner enters the 32 knockout teams.';
      notice.classList.remove('hidden');
      $('#bracketRoot').innerHTML = '';
      return;
    }

    var viewingOther = viewingUserId && viewingUserId !== state.me.id;
    if (viewingOther) {
      var u = userById(viewingUserId);
      $('#bracketTitle').textContent = (u ? (u.displayName || u.username) : 'Player') + '’s Bracket';
      $('#bracketStatus').textContent = '';
      renderBracket($('#bracketRoot'), {
        picks: (state.allPicks && state.allPicks[viewingUserId]) || {},
        editable: false,
        grade: true
      });
      return;
    }

    $('#bracketTitle').textContent = 'My Bracket';
    if (state.locked) {
      $('#bracketStatus').textContent = 'Picks are locked 🔒 — scores update as results come in.';
    } else {
      $('#bracketStatus').textContent = 'Click a team to advance it. Picks save automatically.';
    }
    renderBracket($('#bracketRoot'), {
      picks: myPicks,
      editable: !state.locked,
      onPick: onMyPick,
      grade: state.locked
    });
  }

  // ------------------------------------------------------------ leaderboard

  function renderLeaderboard() {
    var tbody = $('#leaderboardBody');
    tbody.innerHTML = '';
    var players = state.users.slice().sort(function (a, b) {
      return (state.scores[b.id] - state.scores[a.id]) || (state.possible[b.id] - state.possible[a.id]);
    });
    players.forEach(function (u, i) {
      var tr = document.createElement('tr');
      if (u.id === state.me.id) tr.classList.add('me');

      var champCell;
      if (state.locked && state.allPicks) {
        var p = state.allPicks[u.id] || {};
        champCell = p[30] !== undefined ? teamName(Number(p[30])) : '—';
      } else if (u.id === state.me.id) {
        champCell = myPicks[30] !== undefined ? teamName(Number(myPicks[30])) : '—';
      } else {
        champCell = '🙈 hidden until lock';
      }

      var name = u.displayName || u.username;
      tr.innerHTML = '<td>' + (i + 1) + '</td><td></td><td></td><td>' +
        state.scores[u.id] + '</td><td>' + state.possible[u.id] + '</td>';
      if (state.locked && state.allPicks) {
        var btn = document.createElement('button');
        btn.className = 'viewlink';
        btn.textContent = name;
        btn.addEventListener('click', function () {
          viewingUserId = u.id;
          showView('bracket');
          renderBracketView();
        });
        tr.children[1].appendChild(btn);
      } else {
        tr.children[1].textContent = name;
      }
      tr.children[2].textContent = champCell;
      tbody.appendChild(tr);
    });

    $('#leaderboardNote').textContent = state.locked
      ? 'Brackets are locked — click a player to see their picks.'
      : 'Brackets stay private until the commissioner locks picks.';

    var p = state.points;
    $('#pointsKey').textContent = 'Points per correct pick — Round of 32: ' + p.r32 +
      ' · Round of 16: ' + p.r16 + ' · Quarterfinal: ' + p.qf + ' · Semifinal: ' + p.sf +
      ' · Third place: ' + p.third + ' · Final: ' + p.final;
  }

  // ----------------------------------------------------------- commissioner

  function renderAdmin() {
    if (!state.me.isAdmin) return;
    $('#inviteCode').textContent = state.inviteCode || '';
    $('#lockBtn').textContent = state.locked ? '🔓 Unlock picks' : '🔒 Lock picks';

    var grid = $('#teamsForm');
    grid.innerHTML = '';
    for (var m = 0; m < 16; m++) {
      var row = document.createElement('div');
      row.className = 'matchrow';
      var label = document.createElement('span');
      label.className = 'mn';
      label.textContent = 'M' + (m + 1);
      row.appendChild(label);
      [2 * m, 2 * m + 1].forEach(function (slot, idx) {
        var input = document.createElement('input');
        input.dataset.slot = slot;
        input.placeholder = idx === 0 ? 'Home team' : 'Away team';
        input.value = state.teams[slot] || '';
        row.appendChild(input);
        if (idx === 0) row.appendChild(document.createTextNode('vs'));
      });
      grid.appendChild(row);
    }

    renderBracket($('#resultsRoot'), {
      picks: adminResults,
      editable: true,
      onPick: onResultPick,
      grade: false
    });
  }

  function onResultPick(m, slot) {
    if (Number(adminResults[m]) === slot) delete adminResults[m];
    else adminResults[m] = slot;
    adminResults = Bracket.clean(adminResults);
    $('#resultsStatus').textContent = 'Saving…';
    api('PUT', '/api/admin/results', { results: adminResults })
      .then(function () {
        $('#resultsStatus').textContent = 'Saved ✓';
        return refresh(false);
      })
      .then(renderAdmin)
      .catch(function (err) { $('#resultsStatus').textContent = 'Save failed: ' + err.message; });
  }

  $('#saveTeamsBtn').addEventListener('click', function () {
    var teams = new Array(32).fill('');
    document.querySelectorAll('#teamsForm input').forEach(function (input) {
      teams[Number(input.dataset.slot)] = input.value.trim();
    });
    $('#teamsStatus').textContent = 'Saving…';
    api('PUT', '/api/admin/teams', { teams: teams })
      .then(function () {
        $('#teamsStatus').textContent = 'Saved ✓';
        return refresh(true);
      })
      .catch(function (err) { $('#teamsStatus').textContent = 'Save failed: ' + err.message; });
  });

  $('#lockBtn').addEventListener('click', function () {
    var locking = !state.locked;
    if (locking && !confirm('Lock all brackets? Nobody will be able to change picks, and everyone’s picks become visible.')) return;
    api('POST', '/api/admin/lock', { locked: locking }).then(function () { refresh(true); });
  });

  // ------------------------------------------------------------------ boot

  function refresh(rerender) {
    return api('GET', '/api/state').then(function (s) {
      state = s;
      myPicks = Object.assign({}, s.myPicks);
      adminResults = Object.assign({}, s.results);
      if (rerender) render();
    });
  }

  function render() {
    $('#poolTitle').textContent = state.title;
    $('#whoami').textContent = state.me.displayName || state.me.username;
    $('#adminNavBtn').classList.toggle('hidden', !state.me.isAdmin);
    renderBracketView();
    renderLeaderboard();
    renderAdmin();
  }

  function boot() {
    api('GET', '/api/state')
      .then(function (s) {
        state = s;
        myPicks = Object.assign({}, s.myPicks);
        adminResults = Object.assign({}, s.results);
        $('#view-auth').classList.add('hidden');
        $('#topbar').classList.remove('hidden');
        showView('bracket');
        render();
      })
      .catch(function () {
        $('#topbar').classList.add('hidden');
        document.querySelectorAll('.view').forEach(function (v) { v.classList.add('hidden'); });
        $('#view-auth').classList.remove('hidden');
      });
  }

  boot();
})();
