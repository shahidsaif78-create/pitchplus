/* Offline Cricket Scorer – UI */
(function () {
  'use strict';
  const APP_VERSION = '1.7.0';   // keep in sync with VERSION in sw.js
  const E = window.CricketEngine;
  const LS_CUR = 'ocs.current';
  const LS_HIST = 'ocs.history';
  const app = document.getElementById('app');

  let M = load(LS_CUR, null);   // current match
  let draft = null;             // new-match form open?
  let tab = 'live';             // live | card | mom
  let pv = null;                // individual player record: null | 'home' | 'form'
  let pEdit = null;             // index of the entry being edited
  let pPrefill = null;          // entry filled from a saved match

  /* ---------- storage & helpers ---------- */
  function load(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full / blocked */ } }
  function save() { if (M) store(LS_CUR, M); else localStorage.removeItem(LS_CUR); }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = (n) => n.toFixed(2);
  const sr = (r, b) => (b ? (r / b * 100).toFixed(1) : '-');
  const ovs = (n) => n + (n === 1 ? ' over' : ' overs');
  const pad2 = (n) => String(n).padStart(2, '0');
  const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
  const nowStr = () => { const d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };

  /* date / day / time / place of a match */
  function matchWhen(m) {
    let d;
    if (m.date) { const [y, mo, da] = m.date.split('-').map(Number); d = new Date(y, mo - 1, da); }
    else d = new Date(m.created);
    const day = d.toLocaleDateString('en-GB', { weekday: 'long' });
    const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    let time = '';
    const t = m.time || (!m.date && m.created ? pad2(new Date(m.created).getHours()) + ':' + pad2(new Date(m.created).getMinutes()) : '');
    if (t) {
      const [h, mi] = t.split(':').map(Number);
      time = ((h % 12) || 12) + ':' + pad2(mi) + (h < 12 ? ' AM' : ' PM');
    }
    return { day, date, time, place: m.venue || '' };
  }
  function infoHtml(m) {
    const w = matchWhen(m);
    return '<div class="info"><span>📅 ' + esc(w.day) + ', ' + esc(w.date) + '</span>' +
      (w.time ? '<span>🕒 ' + esc(w.time) + '</span>' : '') +
      (w.place ? '<span>📍 ' + esc(w.place) + '</span>' : '') + '</div>';
  }
  function infoText(m) {
    const w = matchWhen(m);
    return '📅 ' + w.day + ', ' + w.date + (w.time ? ' · 🕒 ' + w.time : '') + (w.place ? '\n📍 ' + w.place : '');
  }

  function push(ev) { M.events.push(ev); save(); render(); }
  function undo() {
    if (!M || !M.events.length) return;
    const hasBall = M.events.some((e) => e.t === 'ball');
    if (hasBall) {
      while (M.events.length && M.events[M.events.length - 1].t !== 'ball') M.events.pop();
    }
    M.events.pop();
    save(); render();
  }

  /* ---------- bottom sheet ---------- */
  function sheet(title, html, mount) {
    closeSheet();
    const el = document.createElement('div');
    el.className = 'overlay';
    el.innerHTML = '<div class="sheet"><div class="sheet-head"><h3>' + esc(title) +
      '</h3><button class="x" data-close>✕</button></div>' + html + '</div>';
    el.addEventListener('click', (ev) => { if (ev.target === el || ev.target.hasAttribute('data-close')) closeSheet(); });
    document.body.appendChild(el);
    if (mount) mount(el);
  }
  function closeSheet() { document.querySelectorAll('.overlay').forEach((o) => o.remove()); }

  /* ---------- router ---------- */
  function render() {
    closeSheet();
    if (pv) return pv === 'form' ? renderPForm() : renderPHome();
    if (!M) return draft ? renderSetup() : renderHome();
    const S = E.replay(M);
    if (S.result) return renderResult(S);
    const idx = S.inns.length - 1, I = S.inns[idx];
    if (!I.started) return renderOpeners(S, I);
    if (I.needBowler) return renderPickBowler(S, I);
    if (I.striker === null || I.nonStriker === null) return renderPickBatter(S, I);
    renderLive(S, I, idx);
  }

  /* ---------- home ---------- */
  function renderHome() {
    const hist = load(LS_HIST, []);
    let h = '<header class="top"><div class="brand">🏏 PitchPlus</div><span class="ver">v' + APP_VERSION + '</span></header>' +
      '<main class="wrap"><div class="modes">' +
      '<button class="mode" id="newM"><span class="mi">🏟️</span><b>New Match</b><span class="muted small">Score a full team match</span></button>' +
      '<button class="mode" id="myRec"><span class="mi">👤</span><b>Individual Player</b><span class="muted small">Only my batting & bowling record</span></button></div>';
    h += '<h2 class="sec">Saved matches</h2>';
    if (!hist.length) h += '<p class="muted">No saved matches yet.</p>';
    hist.slice().reverse().forEach((m, i) => {
      const realIdx = hist.length - 1 - i;
      const S = E.replay(m);
      h += '<div class="card hist"><div><b>' + esc(m.teams[0].name) + ' vs ' + esc(m.teams[1].name) + '</b>' +
        infoHtml(m) + '<div class="muted small">' + ovs(m.overs) + '</div>' +
        '<div class="small">' + esc(S.result ? S.result.text : 'Incomplete') + '</div></div>' +
        '<div class="row"><button class="btn sm" data-view="' + realIdx + '">View</button>' +
        '<button class="btn sm ghost" data-del="' + realIdx + '">Delete</button></div></div>';
    });
    h += '</main>';
    app.innerHTML = h;
    app.querySelector('#newM').onclick = () => { draft = true; render(); };
    app.querySelector('#myRec').onclick = () => { pv = 'home'; render(); };
    app.querySelectorAll('[data-view]').forEach((b) => b.onclick = () => {
      const m = hist[+b.dataset.view], S = E.replay(m);
      sheet(m.teams[0].name + ' vs ' + m.teams[1].name,
        infoHtml(m) + '<div class="result-banner">' + esc(E.status(m, S)) + '</div>' + momHtml(m, S, 3) + scorecardHtml(m, S) +
        '<button class="btn" id="shareH">Share summary</button>',
        (el) => { el.querySelector('#shareH').onclick = () => share(m, S); });
    });
    app.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => {
      if (!confirm('Delete this match?')) return;
      hist.splice(+b.dataset.del, 1); store(LS_HIST, hist); render();
    });
  }

  /* ---------- new match setup ---------- */
  function renderSetup() {
    app.innerHTML =
      '<header class="top"><button class="back" id="back">←</button><div class="brand">New Match</div></header>' +
      '<main class="wrap"><form id="f" class="form">' +
      '<div class="grid2"><label>Team A<input name="a" value="Team A" required maxlength="30"></label>' +
      '<label>Team B<input name="b" value="Team B" required maxlength="30"></label></div>' +
      '<div class="grid3"><label>Overs<input name="overs" type="number" min="1" max="50" value="10" required></label>' +
      '<label>Players / side<input name="pps" type="number" min="2" max="11" value="11" required></label>' +
      '<label>Max overs / bowler<input name="maxo" type="number" min="1" max="50" placeholder="auto"></label></div>' +
      '<label>Team A players <span class="muted">(one name per line — blank = auto)</span><textarea name="pa" rows="5"></textarea></label>' +
      '<label>Team B players <span class="muted">(one name per line — blank = auto)</span><textarea name="pb" rows="5"></textarea></label>' +
      '<label>Place / Venue<input name="venue" maxlength="60" placeholder="e.g. Govt High School Ground, Peshawar"></label>' +
      '<div class="grid2"><label>Date<input name="date" type="date" value="' + todayStr() + '" required></label>' +
      '<label>Time<input name="time" type="time" value="' + nowStr() + '"></label></div>' +
      '<div class="grid2"><label>Toss won by<select name="tw"><option value="0">Team A</option><option value="1">Team B</option></select></label>' +
      '<label>Elected to<select name="tc"><option value="bat">Bat</option><option value="bowl">Bowl</option></select></label></div>' +
      '<button class="btn primary big" type="submit">Start Match</button></form></main>';
    const f = app.querySelector('#f');
    const syncToss = () => {
      f.tw.options[0].text = f.a.value || 'Team A';
      f.tw.options[1].text = f.b.value || 'Team B';
    };
    f.a.oninput = syncToss; f.b.oninput = syncToss;
    app.querySelector('#back').onclick = () => { draft = null; render(); };
    f.onsubmit = (ev) => {
      ev.preventDefault();
      const overs = Math.max(1, +f.overs.value);
      const pps = Math.min(11, Math.max(2, +f.pps.value));
      const names = [f.a.value.trim() || 'Team A', f.b.value.trim() || 'Team B'];
      if (names[0] === names[1]) names[1] += ' (2)';
      const mkPlayers = (txt, team) => {
        const list = [];
        txt.split('\n').map((s) => s.trim()).filter(Boolean).forEach((n) => {
          let nm = n.slice(0, 30), k = 2;
          while (list.includes(nm)) nm = n + ' ' + k++;
          list.push(nm);
        });
        for (let i = list.length; i < pps; i++) {
          let nm = team + ' P' + (i + 1), k = 2;
          while (list.includes(nm)) nm = team + ' P' + (i + 1) + '-' + k++;
          list.push(nm);
        }
        return list.slice(0, pps);
      };
      const tw = +f.tw.value, tc = f.tc.value;
      M = {
        id: Date.now(), created: new Date().toISOString(),
        teams: [{ name: names[0], players: mkPlayers(f.pa.value, names[0]) },
                { name: names[1], players: mkPlayers(f.pb.value, names[1]) }],
        venue: f.venue.value.trim(), date: f.date.value || todayStr(), time: f.time.value || '',
        overs, playersPerSide: pps,
        maxOversPerBowler: +f.maxo.value || Math.max(1, Math.ceil(overs / 5)),
        toss: { winner: tw, choice: tc },
        battingFirst: tc === 'bat' ? tw : 1 - tw,
        events: []
      };
      draft = null; tab = 'live'; save(); render();
    };
  }

  /* ---------- shared pieces ---------- */
  function scoreHead(S, I, idx) {
    const team = M.teams[I.bt].name;
    let meta = 'CRR ' + f1(E.rate(I.runs, I.balls));
    if (idx === 1) {
      const left = M.overs * 6 - I.balls;
      meta += ' · Target ' + S.target + ' · RRR ' + (left ? f1((S.target - I.runs) * 6 / left) : '-');
    } else {
      meta += ' · ' + ovs(M.overs);
    }
    meta += ' · P\'ship ' + I.partnership.r + '(' + I.partnership.b + ')';
    return '<section class="scorebox"><div class="team">' + esc(team) + (idx === 1 ? ' <span class="pill">2nd inns</span>' : '') + '</div>' +
      '<div class="big">' + I.runs + '/' + I.wkts + ' <small>(' + E.oversStr(I.balls) + ')</small></div>' +
      '<div class="status">' + esc(E.status(M, S)) + '</div><div class="meta">' + meta + '</div>' +
      (idx === 1 ? '<div class="meta">' + esc(M.teams[S.inns[0].bt].name) + ' ' + S.inns[0].runs + '/' + S.inns[0].wkts + ' (' + E.oversStr(S.inns[0].balls) + ')</div>' : '') +
      '</section>';
  }
  function topBar(title) {
    return '<header class="top"><div class="brand">' + esc(title) + '</div><button class="icon" id="more">⋯</button></header>' +
      (M ? infoHtml(M) : '');
  }
  function bindMore(S) {
    const b = app.querySelector('#more');
    if (!b) return;
    b.onclick = () => sheet('Menu',
      '<button class="btn" id="mNames">✎ Edit player names</button>' +
      '<button class="btn" id="mInfo">📍 Date, time & place</button>' +
      '<button class="btn" id="mShare">Share summary</button>' +
      '<button class="btn" id="mRec">👤 My player record</button>' +
      '<button class="btn" id="mExport">Export match (JSON)</button>' +
      '<button class="btn" id="mEnd">End current innings</button>' +
      '<button class="btn danger" id="mAbandon">Abandon match</button>' +
      '<p class="muted small center">PitchPlus v' + APP_VERSION + '</p>',
      (el) => {
        el.querySelector('#mNames').onclick = () => renameSheet();
        el.querySelector('#mInfo').onclick = () => infoSheet();
        el.querySelector('#mShare').onclick = () => share(M, S);
        el.querySelector('#mRec').onclick = () => { pv = 'home'; render(); };
        el.querySelector('#mExport').onclick = () => exportJson(M);
        el.querySelector('#mEnd').onclick = () => { if (confirm('End this innings now?')) push({ t: 'endInnings' }); };
        el.querySelector('#mAbandon').onclick = () => {
          if (!confirm('Abandon this match? It will be saved as incomplete.')) return;
          archive(); M = null; save(); render();
        };
      });
  }
  function undoBtn() { return M.events.length ? '<button class="btn ghost" id="undo">↶ Undo</button>' : ''; }
  function bindUndo() { const u = app.querySelector('#undo'); if (u) u.onclick = undo; }

  /* ---------- player profiles: batting hand, bowling arm & type ---------- */
  const BOWL_TYPES = [['F', 'Fast'], ['FM', 'Fast-medium'], ['MF', 'Medium-fast'], ['M', 'Medium'], ['OB', 'Off-spin'], ['LB', 'Leg-spin']];
  function profOf(m, team, name) {
    return (m.profiles && m.profiles[team] && m.profiles[team][name]) || {};
  }
  function setProf(team, name, data) {
    if (!M.profiles) M.profiles = [{}, {}];
    M.profiles[team][name] = Object.assign({}, M.profiles[team][name], data);
  }
  function bowlLabel(p) {
    if (!p.style) return '';
    const L = p.arm === 'L';
    if (p.style === 'OB') return L ? 'Left-arm orthodox spin' : 'Right-arm off-spin';
    if (p.style === 'LB') return L ? 'Left-arm wrist-spin' : 'Right-arm leg-spin';
    const t = BOWL_TYPES.find((x) => x[0] === p.style);
    return (L ? 'Left' : 'Right') + '-arm ' + (t ? t[1].toLowerCase() : '');
  }
  function bowlShort(p) {
    if (!p.style) return '';
    const L = p.arm === 'L';
    if (p.style === 'OB') return L ? 'SLA' : 'OB';
    if (p.style === 'LB') return L ? 'SLW' : 'LB';
    return (L ? 'L' : 'R') + p.style;
  }
  const handTag = (m, team, n) => { const h = profOf(m, team, n).bat; return h ? ' <span class="hand">' + h + '</span>' : ''; };
  const bowlTag = (m, team, n) => { const b = bowlShort(profOf(m, team, n)); return b ? ' <span class="hand bw">' + b + '</span>' : ''; };

  const askHand = (team, n) => profOf(M, team, n).bat ? handTag(M, team, n) :
    ' <button class="hand ask" data-ah="' + team + '" data-an="' + esc(n) + '">RHB/LHB?</button>';
  const askBowl = (team, n) => profOf(M, team, n).style ? bowlTag(M, team, n) :
    ' <button class="hand bw ask" data-ab="' + team + '" data-an="' + esc(n) + '">Style?</button>';
  function setHandSheet(team, name) {
    sheet(name + ' – batting hand', handSeg(profOf(M, team, name).bat) + '<button class="btn primary big" id="hSave">Save</button>', (el) => {
      bindSegs(el);
      el.querySelector('#hSave').onclick = () => { setProf(team, name, { bat: segVal(el, 'bat') }); save(); render(); };
    });
  }
  function setBowlSheet(team, name) {
    sheet(name + ' – bowling style', bowlForm(profOf(M, team, name)) + '<button class="btn primary big" id="bSave">Save</button>', (el) => {
      bindSegs(el);
      el.querySelector('#bSave').onclick = () => {
        const style = segVal(el, 'style');
        if (!style) return alert('Please choose the bowling type.');
        setProf(team, name, { arm: segVal(el, 'arm'), style }); save(); render();
      };
    });
  }

  /* form pieces (used in pop-ups) */
  function handSeg(cur) {
    return '<div class="seg2" data-g="bat">' + ['RHB', 'LHB'].map((h) =>
      '<button type="button" data-v="' + h + '" class="' + ((cur || 'RHB') === h ? 'on' : '') + '">' + (h === 'RHB' ? 'Right-hand bat (RHB)' : 'Left-hand bat (LHB)') + '</button>').join('') + '</div>';
  }
  function bowlForm(p) {
    return '<div class="seg2" data-g="arm">' + [['R', 'Right-arm'], ['L', 'Left-arm']].map(([v, l]) =>
      '<button type="button" data-v="' + v + '" class="' + ((p.arm || 'R') === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' +
      '<div class="seg3" data-g="style">' + BOWL_TYPES.map(([v, l]) =>
      '<button type="button" data-v="' + v + '" class="' + (p.style === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
  }
  function bindSegs(el) {
    el.querySelectorAll('[data-g]').forEach((g) => g.querySelectorAll('button').forEach((b) => b.onclick = () => {
      g.querySelectorAll('button').forEach((o) => o.classList.toggle('on', o === b));
    }));
  }
  const segVal = (el, g) => { const b = el.querySelector('[data-g="' + g + '"] .on'); return b ? b.dataset.v : null; };

  /* ask batting hand the first time a batter comes in */
  function chooseBatter(team, name, ev) {
    if (profOf(M, team, name).bat) return push(ev);
    sheet(name + ' – batting hand', handSeg('RHB') + '<button class="btn primary big" id="hOk">Send in</button>', (el) => {
      bindSegs(el);
      el.querySelector('#hOk').onclick = () => { setProf(team, name, { bat: segVal(el, 'bat') }); push(ev); };
    });
  }
  /* ask arm & bowling type the first time a bowler bowls */
  function chooseBowler(team, name) {
    if (profOf(M, team, name).style) return push({ t: 'bowler', p: name });
    sheet(name + ' – bowling style', bowlForm(profOf(M, team, name)) +
      '<button class="btn primary big" id="bOk">Start bowling</button>', (el) => {
      bindSegs(el);
      el.querySelector('#bOk').onclick = () => {
        const style = segVal(el, 'style');
        if (!style) return alert('Please choose the bowling type.');
        setProf(team, name, { arm: segVal(el, 'arm'), style });
        push({ t: 'bowler', p: name });
      };
    });
  }

  /* ---------- selections ---------- */
  // In the 2nd innings, list the players a team already used in the 1st innings first
  // (its bowlers/fielders now bat, its batters now bowl).
  function usedFirst(S, team) {
    const all = M.teams[team].players;
    if (S.inns.length < 2) return { list: all, used: new Set() };
    const I1 = S.inns[0];
    let used = [];
    if (team === I1.bt) used = I1.batOrder.slice();
    else {
      used = I1.bowlOrder.slice();
      Object.keys(S.field).forEach((k) => {
        const i = k.indexOf('|');
        if (+k.slice(0, i) === team) used.push(k.slice(i + 1));
      });
    }
    used = used.filter((n, i) => all.includes(n) && used.indexOf(n) === i);
    return { list: used.concat(all.filter((n) => !used.includes(n))), used: new Set(used) };
  }
  const usedTag = (u, p) => (u.has(p) ? ' <span class="tag2">played 1st inns</span>' : '');
  function renderOpeners(S, I) {
    const idx = S.inns.length - 1;
    const ps = usedFirst(S, I.bt).list;
    const opts = (sel) => ps.map((p, i) => '<option' + (i === sel ? ' selected' : '') + '>' + esc(p) + '</option>').join('');
    app.innerHTML = topBar(M.teams[0].name + ' vs ' + M.teams[1].name) + '<main class="wrap">' +
      (idx === 1 ? scoreHead(S, I, idx) : '<section class="scorebox"><div class="status">' + esc(E.status(M, S)) + '</div></section>') +
      '<div class="card"><h2 class="sec">' + esc(M.teams[I.bt].name) + ' – opening batters</h2>' +
      '<label>Striker<select id="s">' + opts(0) + '</select></label><div id="sh"></div>' +
      '<label>Non-striker<select id="ns">' + opts(1) + '</select></label><div id="nsh"></div>' +
      '<button class="btn primary big" id="go">Continue</button></div>' + undoBtn() + '</main>';
    const showHand = (sel, box) => {
      const b = app.querySelector(box);
      b.innerHTML = handSeg(profOf(M, I.bt, app.querySelector(sel).value).bat);
      bindSegs(b);
    };
    app.querySelector('#s').onchange = () => showHand('#s', '#sh');
    app.querySelector('#ns').onchange = () => showHand('#ns', '#nsh');
    showHand('#s', '#sh'); showHand('#ns', '#nsh');
    app.querySelector('#go').onclick = () => {
      const s = app.querySelector('#s').value, ns = app.querySelector('#ns').value;
      if (s === ns) return alert('Striker and non-striker must be different.');
      setProf(I.bt, s, { bat: segVal(app.querySelector('#sh'), 'bat') });
      setProf(I.bt, ns, { bat: segVal(app.querySelector('#nsh'), 'bat') });
      push({ t: 'openers', s, ns });
    };
    bindUndo(); bindMore(S);
  }

  function renderPickBowler(S, I) {
    const idx = S.inns.length - 1, ft = 1 - I.bt;
    const max = M.maxOversPerBowler * 6;
    let list = '';
    const uf = usedFirst(S, ft);
    uf.list.forEach((p) => {
      const w = I.bowl[p];
      const done = w && w.balls >= max;
      const prev = p === I.lastBowler;
      const fig = w ? E.oversStr(w.balls) + '-' + w.maidens + '-' + w.r + '-' + w.w : '';
      list += '<button class="pick" data-p="' + esc(p) + '"' + (done || prev ? ' disabled' : '') + '>' +
        '<span>' + esc(p) + usedTag(uf.used, p) + (bowlLabel(profOf(M, ft, p)) ? '<div class="muted small">' + esc(bowlLabel(profOf(M, ft, p))) + '</div>' : '') +
        '</span><span class="muted small">' + (prev ? 'bowled last over' : done ? 'quota done' : fig) + '</span></button>';
    });
    app.innerHTML = topBar(M.teams[0].name + ' vs ' + M.teams[1].name) + '<main class="wrap">' + scoreHead(S, I, idx) +
      '<div class="card"><h2 class="sec">Select bowler – over ' + (Math.floor(I.balls / 6) + 1) + '</h2>' + list + '</div>' + undoBtn() + '</main>';
    app.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => chooseBowler(ft, b.dataset.p));
    bindUndo(); bindMore(S);
  }

  function renderPickBatter(S, I) {
    const idx = S.inns.length - 1;
    const uf = usedFirst(S, I.bt);
    const avail = uf.list.filter((p) => !I.batOrder.includes(p));
    const last = I.fow[I.fow.length - 1];
    let list = avail.map((p) => '<button class="pick" data-p="' + esc(p) + '"><span>' + esc(p) + handTag(M, I.bt, p) + usedTag(uf.used, p) + '</span></button>').join('');
    if (!avail.length) list = '<p class="muted">No batters left.</p><button class="btn" id="endI">End innings</button>';
    app.innerHTML = topBar(M.teams[0].name + ' vs ' + M.teams[1].name) + '<main class="wrap">' + scoreHead(S, I, idx) +
      (last ? '<div class="card wk">Wicket! <b>' + esc(last.name) + '</b> ' + esc(I.bat[last.name].how) + ' – ' +
        I.bat[last.name].r + '(' + I.bat[last.name].b + ')</div>' : '') +
      '<div class="card"><h2 class="sec">Next batter</h2>' + list + '</div>' + undoBtn() + '</main>';
    app.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => chooseBatter(I.bt, b.dataset.p, { t: 'newBatter', p: b.dataset.p }));
    const e = app.querySelector('#endI'); if (e) e.onclick = () => push({ t: 'endInnings' });
    bindUndo(); bindMore(S);
  }

  /* ---------- live scoring ---------- */
  function renderLive(S, I, idx) {
    let body = '';
    if (tab === 'live') {
      const row = (n, star) => {
        const b = I.bat[n];
        return '<tr><td><button class="nmbtn" data-rt="' + I.bt + '" data-rn="' + esc(n) + '">' + esc(n) + ' <span class="pen">✎</span></button>' + (star ? ' <b class="star">*</b>' : '') + askHand(I.bt, n) + '</td><td><b>' + b.r + '</b></td><td>' + b.b +
          '</td><td>' + b.f4 + '</td><td>' + b.f6 + '</td><td>' + sr(b.r, b.b) + '</td></tr>';
      };
      const w = I.bowl[I.bowler];
      const chips = I.thisOver.map((c) => '<span class="chip ' + (c.w ? 'cw' : c.r === 4 ? 'c4' : c.r === 6 ? 'c6' : c.x ? 'cx' : '') + '">' + esc(c.label) + '</span>').join('') || '<span class="muted small">New over</span>';
      body = '<section class="card tight"><table class="t"><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>' +
        row(I.striker, true) + row(I.nonStriker, false) + '</tbody></table>' +
        '<table class="t"><thead><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Econ</th></tr></thead><tbody><tr><td><button class="nmbtn" data-rt="' + (1 - I.bt) + '" data-rn="' + esc(I.bowler) + '">' + esc(I.bowler) + ' <span class="pen">✎</span></button>' + askBowl(1 - I.bt, I.bowler) +
        '</td><td>' + E.oversStr(w.balls) + '</td><td>' + w.maidens + '</td><td>' + w.r + '</td><td><b>' + w.w + '</b></td><td>' + f1(E.rate(w.r, w.balls)) + '</td></tr></tbody></table></section>' +
        '<section class="over"><span class="muted small">This over</span><div class="chips">' + chips + '</div></section>' +
        '<section class="pad">' +
        [0, 1, 2, 3, 4, 6].map((r) => '<button class="key' + (r === 4 ? ' k4' : r === 6 ? ' k6' : '') + '" data-r="' + r + '">' + r + '</button>').join('') +
        '<button class="key kx" data-x="wd">Wd</button><button class="key kx" data-x="nb">Nb</button>' +
        '<button class="key kx" data-x="b">Bye</button><button class="key kx" data-x="lb">LB</button>' +
        '<button class="key kw" id="wkt">OUT</button><button class="key ku" id="undo">↶</button>' +
        '</section><div class="row tools"><button class="btn sm ghost" id="swap">⇄ Swap strike</button>' +
        '<button class="btn sm ghost" id="chBowl">⟳ Change bowler</button>' +
        '<button class="btn sm ghost" id="names">✎ Names</button></div>';
    } else if (tab === 'card') {
      body = scorecardHtml(M, S);
    } else {
      body = '<p class="muted small">Live points – final Man of the Match is decided when the match ends.</p>' + momHtml(M, S, 8);
    }
    app.innerHTML = topBar(M.teams[0].name + ' vs ' + M.teams[1].name) + '<main class="wrap">' + scoreHead(S, I, idx) +
      '<nav class="tabs">' + [['live', 'Live'], ['card', 'Scorecard'], ['mom', 'MoM race']].map(([k, l]) =>
        '<button data-tab="' + k + '" class="' + (tab === k ? 'on' : '') + '">' + l + '</button>').join('') + '</nav>' + body + '</main>';

    app.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { tab = b.dataset.tab; render(); });
    bindMore(S);
    if (tab !== 'live') return;
    app.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => push({ t: 'ball', r: +b.dataset.r }));
    app.querySelectorAll('[data-x]').forEach((b) => b.onclick = () => extraSheet(b.dataset.x));
    app.querySelector('#wkt').onclick = () => wicketSheet(I);
    app.querySelector('#undo').onclick = undo;
    app.querySelector('#swap').onclick = () => push({ t: 'swap' });
    app.querySelector('#chBowl').onclick = () => changeBowlerSheet(I);
    app.querySelector('#names').onclick = () => renameSheet();
    app.querySelectorAll('[data-rn]').forEach((b) => b.onclick = () => quickRename(+b.dataset.rt, b.dataset.rn));
    app.querySelectorAll('[data-ah]').forEach((b) => b.onclick = () => setHandSheet(+b.dataset.ah, b.dataset.an));
    app.querySelectorAll('[data-ab]').forEach((b) => b.onclick = () => setBowlSheet(+b.dataset.ab, b.dataset.an));
  }

  function extraSheet(x) {
    const cfg = {
      wd: { title: 'Wide', opts: [[0, 'Wd'], [1, 'Wd +1'], [2, 'Wd +2'], [3, 'Wd +3'], [4, 'Wd +4']] },
      nb: { title: 'No-ball (runs off bat)', opts: [[0, 'Nb'], [1, 'Nb +1'], [2, 'Nb +2'], [3, 'Nb +3'], [4, 'Nb +4'], [6, 'Nb +6']] },
      b: { title: 'Byes', opts: [[1, '1'], [2, '2'], [3, '3'], [4, '4']] },
      lb: { title: 'Leg byes', opts: [[1, '1'], [2, '2'], [3, '3'], [4, '4']] }
    }[x];
    sheet(cfg.title, '<div class="pad">' + cfg.opts.map(([r, l]) => '<button class="key kx" data-v="' + r + '">' + l + '</button>').join('') + '</div>',
      (el) => el.querySelectorAll('[data-v]').forEach((b) => b.onclick = () => push({ t: 'ball', x, r: +b.dataset.v })));
  }

  function wicketSheet(I) {
    const kinds = ['bowled', 'caught', 'lbw', 'runout', 'stumped', 'hitwicket'];
    const fielders = M.teams[1 - I.bt].players;
    sheet('Wicket',
      '<div class="seg" id="kinds">' + kinds.map((k, i) => '<button data-k="' + k + '" class="' + (i === 0 ? 'on' : '') + '">' + E.WICKET_LABEL[k] + '</button>').join('') + '</div>' +
      '<div id="roOpts" hidden><label>Who is out?<select id="who"><option value="s">' + esc(I.striker) + ' (striker)</option><option value="ns">' + esc(I.nonStriker) + ' (non-striker)</option></select></label>' +
      '<label>Runs completed<select id="rr"><option>0</option><option>1</option><option>2</option><option>3</option></select></label></div>' +
      '<label id="fl" hidden>Fielder<select id="fld"><option value="">—</option>' + fielders.map((p) => '<option' + (p === I.bowler ? '' : '') + '>' + esc(p) + '</option>').join('') + '</select></label>' +
      '<button class="btn danger big" id="ok">Confirm wicket</button>',
      (el) => {
        let kind = 'bowled';
        const upd = () => {
          el.querySelector('#roOpts').hidden = kind !== 'runout';
          el.querySelector('#fl').hidden = !['caught', 'runout', 'stumped'].includes(kind);
        };
        el.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => {
          kind = b.dataset.k;
          el.querySelectorAll('[data-k]').forEach((o) => o.classList.toggle('on', o === b));
          upd();
        });
        el.querySelector('#ok').onclick = () => {
          const w = { k: kind, who: 's' };
          let r = 0;
          if (kind === 'runout') { w.who = el.querySelector('#who').value; r = +el.querySelector('#rr').value; }
          const f = el.querySelector('#fld').value;
          if (f && ['caught', 'runout', 'stumped'].includes(kind)) w.f = f;
          push({ t: 'ball', r, w });
        };
      });
  }

  /* ---------- change bowler mid-over ---------- */
  function changeBowlerSheet(I) {
    const max = M.maxOversPerBowler * 6;
    const list = M.teams[1 - I.bt].players.map((p) => {
      const w = I.bowl[p];
      const off = p === I.bowler || p === I.lastBowler || (w && w.balls >= max);
      const note = p === I.bowler ? 'bowling now' : p === I.lastBowler ? 'bowled last over' : (w && w.balls >= max) ? 'quota done' : '';
      return '<button class="pick" data-p="' + esc(p) + '"' + (off ? ' disabled' : '') + '><span>' + esc(p) + bowlTag(M, 1 - I.bt, p) +
        '</span><span class="muted small">' + note + '</span></button>';
    }).join('');
    sheet('Change bowler (rest of this over)',
      '<p class="muted small">Use this if the bowler gets injured or leaves mid-over. To fix a wrong selection before any ball, Undo is also fine.</p>' + list,
      (el) => el.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => chooseBowler(1 - I.bt, b.dataset.p)));
  }

  /* ---------- edit date / time / place ---------- */
  function infoSheet() {
    sheet('Date, time & place',
      '<label>Place / Venue<input id="iv" maxlength="60" value="' + esc(M.venue || '') + '"></label>' +
      '<div class="grid2"><label>Date<input id="id" type="date" value="' + esc(M.date || todayStr()) + '"></label>' +
      '<label>Time<input id="it" type="time" value="' + esc(M.time || '') + '"></label></div>' +
      '<button class="btn primary big" id="iSave">Save</button>',
      (el) => {
        el.querySelector('#iSave').onclick = () => {
          M.venue = el.querySelector('#iv').value.trim();
          M.date = el.querySelector('#id').value || M.date || todayStr();
          M.time = el.querySelector('#it').value;
          save(); render();
        };
      });
  }

  /* ---------- rename players (works mid-match, keeps all stats) ---------- */
  function applyNames(next) {
    const map = [{}, {}];
    for (let t = 0; t < 2; t++) M.teams[t].players.forEach((old, i) => { if (old !== next[t][i]) map[t][old] = next[t][i]; });
    const S = E.replay(M);
    const ren = (team, n) => (n in map[team] ? map[team][n] : n);
    M.events.forEach((e, i) => {
      const inn = S.evInn[i];
      if (inn === undefined) return;
      const bt = S.inns[inn].bt, ft = 1 - bt;
      if (e.t === 'openers') { e.s = ren(bt, e.s); e.ns = ren(bt, e.ns); }
      if (e.t === 'newBatter') e.p = ren(bt, e.p);
      if (e.t === 'bowler') e.p = ren(ft, e.p);
      if (e.t === 'ball' && e.w && e.w.f) e.w.f = ren(ft, e.w.f);
    });
    if (M.profiles) for (let t = 0; t < 2; t++) {
      const old = M.profiles[t] || {}, nu = {};
      Object.keys(old).forEach((n) => { nu[ren(t, n)] = old[n]; });
      M.profiles[t] = nu;
    }
    M.teams[0].players = next[0];
    M.teams[1].players = next[1];
  }
  function quickRename(team, oldName) {
    const pf = profOf(M, team, oldName);
    sheet('Edit player',
      '<label>' + esc(M.teams[team].name) + ' player<input id="qn" maxlength="30" value="' + esc(oldName) + '"></label>' +
      '<div class="lbl">Batting</div>' + handSeg(pf.bat) +
      '<div class="lbl">Bowling</div>' + bowlForm(pf) +
      '<button class="btn primary big" id="qSave">Save</button>',
      (el) => {
        bindSegs(el);
        const inp = el.querySelector('#qn');
        el.querySelector('#qSave').onclick = () => {
          const nn = inp.value.trim();
          if (!nn) return alert('Name cannot be empty.');
          const upd = { bat: segVal(el, 'bat'), arm: segVal(el, 'arm') };
          const st = segVal(el, 'style'); if (st) upd.style = st;
          setProf(team, oldName, upd);
          if (nn === oldName) { save(); return render(); }
          if (M.teams[team].players.includes(nn)) return alert(M.teams[team].name + ' already has a player named ' + nn + '.');
          const next = [[...M.teams[0].players], [...M.teams[1].players]];
          next[team][next[team].indexOf(oldName)] = nn;
          applyNames(next);
          save(); render();
        };
      });
  }
  function renameSheet() {
    let h = '<p class="muted small">Tip: on the scoring screen you can also tap a batter or bowler name to change it.</p>';
    const S0 = E.replay(M), I0 = S0.inns[S0.inns.length - 1];
    const live = !S0.result && I0.started;
    const order = live ? [1 - I0.bt, I0.bt] : [0, 1];   // bowling side first during play
    order.forEach((ti) => {
      const t = M.teams[ti];
      const role = live ? (ti === I0.bt ? ' – batting' : ' – bowling') : '';
      h += '<h2 class="sec">' + esc(t.name) + role + '</h2>';
      t.players.forEach((p, pi) => {
        let tag = '';
        if (live && ti === I0.bt && (p === I0.striker || p === I0.nonStriker)) tag = 'batting now';
        if (live && ti !== I0.bt && p === I0.bowler) tag = 'bowling now';
        h += '<div class="nmrow"><input class="nm" data-t="' + ti + '" data-i="' + pi + '" value="' + esc(p) + '" maxlength="30">' +
          (tag ? '<span class="tag">' + tag + '</span>' : '') + '</div>';
      });
    });
    h += '<button class="btn primary big" id="saveNames">Save names</button>';
    sheet('Edit player names', h, (el) => {
      el.querySelector('#saveNames').onclick = () => {
        const next = [[...M.teams[0].players], [...M.teams[1].players]];
        el.querySelectorAll('.nm').forEach((inp) => { next[+inp.dataset.t][+inp.dataset.i] = inp.value.trim(); });
        for (let t = 0; t < 2; t++) {
          if (next[t].some((n) => !n)) return alert('Name cannot be empty.');
          if (new Set(next[t]).size !== next[t].length) return alert(M.teams[t].name + ': two players have the same name.');
        }
        applyNames(next);
        save(); render();
      };
    });
  }

  /* ---------- scorecard / MoM ---------- */
  function scorecardHtml(m, S) {
    let h = '';
    S.inns.forEach((I, i) => {
      if (!I.started && i === 1) return;
      const ex = I.extras, exT = ex.wd + ex.nb + ex.b + ex.lb;
      h += '<section class="card tight"><h2 class="sec">' + esc(m.teams[I.bt].name) + ' – ' + I.runs + '/' + I.wkts + ' (' + E.oversStr(I.balls) + ' ov)</h2>' +
        '<table class="t"><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>';
      I.batOrder.forEach((n) => {
        const b = I.bat[n];
        const st = b.out ? b.how : (n === I.striker || n === I.nonStriker) && !I.complete ? 'batting' : 'not out';
        h += '<tr><td>' + esc(n) + handTag(m, I.bt, n) + '<div class="muted small">' + esc(st) + '</div></td><td><b>' + b.r + '</b></td><td>' + b.b + '</td><td>' + b.f4 + '</td><td>' + b.f6 + '</td><td>' + sr(b.r, b.b) + '</td></tr>';
      });
      h += '</tbody></table><div class="small">Extras ' + exT + ' (wd ' + ex.wd + ', nb ' + ex.nb + ', b ' + ex.b + ', lb ' + ex.lb + ')</div>';
      const ytb = m.teams[I.bt].players.filter((p) => !I.batOrder.includes(p));
      if (ytb.length) h += '<div class="small muted">Yet to bat: ' + esc(ytb.join(', ')) + '</div>';
      if (I.fow.length) h += '<div class="small muted">FOW: ' + I.fow.map((f) => f.score + '-' + f.wkt + ' (' + esc(f.name) + ', ' + f.over + ')').join(', ') + '</div>';
      h += '<table class="t"><thead><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Econ</th></tr></thead><tbody>';
      I.bowlOrder.forEach((n) => {
        const w = I.bowl[n];
        const bl = bowlLabel(profOf(m, 1 - I.bt, n));
        const sub = [bl, w.wd || w.nb ? 'wd ' + w.wd + ', nb ' + w.nb : ''].filter(Boolean).join(' · ');
        h += '<tr><td>' + esc(n) + (sub ? '<div class="muted small">' + esc(sub) + '</div>' : '') + '</td><td>' + E.oversStr(w.balls) + '</td><td>' + w.maidens + '</td><td>' + w.r + '</td><td><b>' + w.w + '</b></td><td>' + f1(E.rate(w.r, w.balls)) + '</td></tr>';
      });
      h += '</tbody></table></section>';
    });
    return h;
  }

  function momHtml(m, S, n) {
    const list = E.momTable(m, S);
    if (!list.length) return '';
    const top = list[0];
    let h = '<section class="card mom"><div class="muted small">' + (S.result ? '🏆 Man of the Match' : 'Current leader') + '</div>' +
      '<div class="mom-name">' + esc(top.name) + '</div><div class="small">' + esc(m.teams[top.team].name) + ' · ' + esc(top.line) + '</div>' +
      '<div class="pts">' + top.pts + ' pts</div></section>';
    h += '<section class="card tight"><table class="t mt"><thead><tr><th>#</th><th>Player</th><th>Bat</th><th>Bowl</th><th>Fld</th><th>Total</th></tr></thead><tbody>';
    list.slice(0, n).forEach((p, i) => {
      h += '<tr><td>' + (i + 1) + '</td><td>' + esc(p.name) + '<div class="muted small">' + esc(p.line) + '</div></td><td>' + Math.round(p.bat) +
        '</td><td>' + Math.round(p.bowl) + '</td><td>' + p.field + '</td><td><b>' + p.pts + '</b></td></tr>';
    });
    return h + '</tbody></table></section>';
  }

  /* ---------- result ---------- */
  function renderResult(S) {
    app.innerHTML = topBar('Match finished') + '<main class="wrap">' +
      '<div class="result-banner">' + esc(S.result.text) + '</div>' + momHtml(M, S, 5) + scorecardHtml(M, S) +
      '<div class="row tools"><button class="btn" id="share">Share</button><button class="btn" id="exp">Export</button><button class="btn ghost" id="undo">↶ Undo last ball</button></div>' +
      '<button class="btn primary big" id="done">Save & New Match</button></main>';
    app.querySelector('#share').onclick = () => share(M, S);
    app.querySelector('#exp').onclick = () => exportJson(M);
    app.querySelector('#done').onclick = () => { archive(); M = null; save(); draft = true; render(); };
    bindUndo(); bindMore(S);
  }

  function archive() {
    const hist = load(LS_HIST, []);
    hist.push(M);
    store(LS_HIST, hist.slice(-50));
  }

  /* ---------- share / export ---------- */
  function summary(m, S) {
    let t = '🏏 ' + m.teams[0].name + ' vs ' + m.teams[1].name + ' (' + ovs(m.overs) + ')\n' + infoText(m) + '\n\n';
    S.inns.forEach((I) => { if (I.started) t += m.teams[I.bt].name + ' ' + I.runs + '/' + I.wkts + ' (' + E.oversStr(I.balls) + ')\n'; });
    t += E.status(m, S) + '\n';
    const top = E.momTable(m, S)[0];
    if (top) t += (S.result ? 'Man of the Match: ' : 'Leader: ') + top.name + ' – ' + top.line + '\n';
    return t;
  }
  function share(m, S) {
    const text = summary(m, S);
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => alert('Summary copied.'), () => prompt('Copy:', text));
    else prompt('Copy:', text);
  }
  function exportJson(m) {
    const blob = new Blob([JSON.stringify(m, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (m.teams[0].name + '-vs-' + m.teams[1].name).replace(/[^\w-]+/g, '_') + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ---------- individual player record (separate from team matches) ---------- */
  const LS_PLAYER = 'ocs.player';
  const HOW_OUT = ['not out', 'bowled', 'caught', 'lbw', 'run out', 'stumped', 'hit wicket', 'retired out'];
  function loadP() {
    const p = load(LS_PLAYER, null);
    return p && Array.isArray(p.entries) ? p : { name: '', entries: [] };
  }
  const storeP = (p) => store(LS_PLAYER, p);
  const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  const byDateDesc = (P) => P.entries.map((e, i) => ({ e, i }))
    .sort((x, y) => (y.e.date || '').localeCompare(x.e.date || '') || (y.e.created || '').localeCompare(x.e.created || ''));

  function careerStats(entries) {
    const c = { m: entries.length, won: 0, lost: 0, inn: 0, no: 0, r: 0, b: 0, f4: 0, f6: 0, hs: -1, hsNo: false, c30: 0, c50: 0, c100: 0, ducks: 0,
      binn: 0, balls: 0, md: 0, br: 0, w: 0, wd: 0, nb: 0, best: null, w3: 0, w5: 0, ct: 0, st: 0, ro: 0 };
    entries.forEach((e) => {
      if (e.result === 'won') c.won++; else if (e.result === 'lost') c.lost++;
      c.ct += e.ct || 0; c.st += e.st || 0; c.ro += e.ro || 0;
      const B = e.bat;
      if (B) {
        c.inn++; c.r += B.r; c.b += B.b; c.f4 += B.f4; c.f6 += B.f6;
        if (!B.out) c.no++;
        if (B.r > c.hs || (B.r === c.hs && !B.out)) { c.hs = B.r; c.hsNo = !B.out; }
        if (B.r >= 100) c.c100++; else if (B.r >= 50) c.c50++; else if (B.r >= 30) c.c30++;
        if (B.out && B.r === 0) c.ducks++;
      }
      const W = e.bowl;
      if (W) {
        c.binn++; c.balls += W.balls; c.md += W.m; c.br += W.r; c.w += W.w; c.wd += W.wd; c.nb += W.nb;
        if (!c.best || W.w > c.best.w || (W.w === c.best.w && W.r < c.best.r)) c.best = { w: W.w, r: W.r };
        if (W.w >= 5) c.w5++; else if (W.w >= 3) c.w3++;
      }
    });
    return c;
  }
  function entryLine(e) {
    const p = [];
    if (e.bat) p.push('🏏 ' + e.bat.r + (e.bat.out ? '' : '*') + ' (' + e.bat.b + ')' + (e.bat.out && e.bat.how ? ' – ' + e.bat.how : ''));
    if (e.bowl) p.push('🎯 ' + e.bowl.w + '/' + e.bowl.r + ' (' + E.oversStr(e.bowl.balls) + ' ov)');
    const f = [e.ct ? e.ct + ' ct' : '', e.st ? e.st + ' st' : '', e.ro ? e.ro + ' ro' : ''].filter(Boolean).join(', ');
    if (f) p.push('🧤 ' + f);
    return p.join(' · ') || 'Did not bat or bowl';
  }
  const RES_LABEL = { won: 'Won', lost: 'Lost', tied: 'Tied', nr: 'No result' };
  const stat = (v, l) => '<div class="stat"><b>' + v + '</b><span>' + l + '</span></div>';

  function profileFormHtml(P) {
    return '<label>Your name<input id="pName" maxlength="30" value="' + esc(P.name || '') + '" placeholder="e.g. Shahid"></label>' +
      '<div class="lbl">Batting</div>' + handSeg(P.bat) +
      '<div class="lbl">Bowling <span class="small">(optional)</span></div>' + bowlForm(P);
  }
  function readProfile(el, P) {
    const nm = el.querySelector('#pName').value.trim();
    if (!nm) { alert('Please enter your name.'); return false; }
    P.name = nm; P.bat = segVal(el, 'bat'); P.arm = segVal(el, 'arm');
    const st = segVal(el, 'style'); if (st) P.style = st;
    storeP(P); return true;
  }

  function renderPHome() {
    const P = loadP();
    let h = '<header class="top"><button class="back" id="pBack">←</button><div class="brand">👤 My Player Record</div></header><main class="wrap">';
    if (!P.name) {
      app.innerHTML = h + '<div class="card form"><h2 class="sec">Set up your player profile</h2>' +
        '<p class="muted small">Keep your own batting and bowling record, separate from team match scoring.</p>' +
        profileFormHtml(P) + '<button class="btn primary big" id="pSaveProf">Save profile</button></div></main>';
      bindSegs(app);
      app.querySelector('#pBack').onclick = () => { pv = null; render(); };
      app.querySelector('#pSaveProf').onclick = () => { if (readProfile(app, P)) render(); };
      return;
    }
    const c = careerStats(P.entries);
    const outs = c.inn - c.no;
    const bl = bowlLabel(P);
    h += '<section class="scorebox"><div class="team">' + esc(P.name) + (P.bat ? ' <span class="pill">' + P.bat + '</span>' : '') + '</div>' +
      '<div class="big">' + c.r + ' <small>runs</small> · ' + c.w + ' <small>wkts</small></div>' +
      '<div class="meta">' + c.m + (c.m === 1 ? ' match' : ' matches') + ' · Won ' + c.won + ' · Lost ' + c.lost + '</div>' +
      (bl ? '<div class="meta">' + esc(bl) + '</div>' : '') + '</section>' +
      '<button class="btn primary big" id="pAdd">+ Add match performance</button>';
    if (P.entries.length) {
      const last5 = byDateDesc(P).slice(0, 5).filter((x) => x.e.bat);
      h += '<section class="card"><h2 class="sec">🏏 Batting</h2><div class="stats">' +
        stat(c.inn, 'Innings') + stat(c.r, 'Runs') + stat(c.hs < 0 ? '-' : c.hs + (c.hsNo ? '*' : ''), 'Highest') +
        stat(outs ? f1(c.r / outs) : '-', 'Average') + stat(sr(c.r, c.b), 'Strike rate') + stat(c.no, 'Not outs') +
        stat(c.f4, '4s') + stat(c.f6, '6s') + stat(c.c30, '30s') + stat(c.c50, '50s') + stat(c.c100, '100s') + stat(c.ducks, 'Ducks') +
        '</div>' + (last5.length ? '<div class="lbl">Recent scores</div><div class="chips">' + last5.map((x) =>
          '<span class="chip' + (x.e.bat.r >= 50 ? ' c6' : x.e.bat.r >= 30 ? ' c4' : x.e.bat.out && !x.e.bat.r ? ' cw' : '') + '">' +
          x.e.bat.r + (x.e.bat.out ? '' : '*') + '</span>').join('') + '</div>' : '') + '</section>';
      h += '<section class="card"><h2 class="sec">🎯 Bowling</h2><div class="stats">' +
        stat(c.binn, 'Innings') + stat(E.oversStr(c.balls), 'Overs') + stat(c.w, 'Wickets') + stat(c.br, 'Runs') +
        stat(c.best ? c.best.w + '/' + c.best.r : '-', 'Best') + stat(c.w ? f1(c.br / c.w) : '-', 'Average') +
        stat(c.balls ? f1(E.rate(c.br, c.balls)) : '-', 'Economy') + stat(c.w ? (c.balls / c.w).toFixed(1) : '-', 'Strike rate') +
        stat(c.md, 'Maidens') + stat(c.w3, '3W') + stat(c.w5, '5W') + stat(c.wd + '/' + c.nb, 'Wd / Nb') +
        '</div></section>';
      h += '<section class="card"><h2 class="sec">🧤 Fielding</h2><div class="stats s3">' +
        stat(c.ct, 'Catches') + stat(c.st, 'Stumpings') + stat(c.ro, 'Run outs') + '</div></section>';
    }
    h += '<h2 class="sec">My matches</h2>';
    if (!P.entries.length) h += '<p class="muted">No matches added yet. Tap “Add match performance” after each game.</p>';
    byDateDesc(P).forEach(({ e, i }) => {
      h += '<div class="card hist"><div><b>vs ' + esc(e.opp || '—') + '</b>' + (e.team ? ' <span class="muted small">for ' + esc(e.team) + '</span>' : '') +
        (e.result ? ' <span class="tag2">' + RES_LABEL[e.result] + '</span>' : '') + infoHtml(e) +
        '<div class="small">' + esc(entryLine(e)) + '</div>' + (e.notes ? '<div class="muted small">' + esc(e.notes) + '</div>' : '') + '</div>' +
        '<div class="row"><button class="btn sm" data-pe="' + i + '">Edit</button><button class="btn sm ghost" data-pd="' + i + '">Delete</button></div></div>';
    });
    h += '<div class="row tools"><button class="btn sm" id="pShare">Share record</button><button class="btn sm" id="pProf">✎ Profile</button></div>' +
      '<div class="row tools"><button class="btn sm ghost" id="pExp">Backup (export)</button><button class="btn sm ghost" id="pImp">Restore backup</button></div>' +
      '<input type="file" id="pFile" accept=".json,application/json" hidden></main>';
    app.innerHTML = h;
    app.querySelector('#pBack').onclick = () => { pv = null; render(); };
    app.querySelector('#pAdd').onclick = () => { pv = 'form'; pEdit = null; pPrefill = null; render(); };
    app.querySelectorAll('[data-pe]').forEach((b) => b.onclick = () => { pv = 'form'; pEdit = +b.dataset.pe; pPrefill = null; render(); });
    app.querySelectorAll('[data-pd]').forEach((b) => b.onclick = () => {
      if (!confirm('Delete this match from your record?')) return;
      P.entries.splice(+b.dataset.pd, 1); storeP(P); render();
    });
    app.querySelector('#pShare').onclick = () => shareP(P);
    app.querySelector('#pProf').onclick = () => sheet('My profile', profileFormHtml(P) + '<button class="btn primary big" id="pSaveProf">Save</button>', (el) => {
      bindSegs(el);
      el.querySelector('#pSaveProf').onclick = () => { if (readProfile(el, P)) render(); };
    });
    app.querySelector('#pExp').onclick = () => {
      const blob = new Blob([JSON.stringify(P, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = ('player-record-' + P.name).replace(/[^\w-]+/g, '_') + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    const file = app.querySelector('#pFile');
    app.querySelector('#pImp').onclick = () => file.click();
    file.onchange = () => {
      const f = file.files[0]; if (!f) return;
      f.text().then((t) => {
        let d; try { d = JSON.parse(t); } catch (e) { d = null; }
        if (!d || !d.name || !Array.isArray(d.entries)) return alert('This is not a PitchPlus player record backup.');
        if (!confirm('Replace your current record with the backup of ' + d.name + ' (' + d.entries.length + ' matches)?')) return;
        storeP(d); render();
      });
    };
  }

  /* matches from "Saved matches" in which a player with my name played */
  function matchesWithMe(P) {
    const out = [];
    load(LS_HIST, []).forEach((m) => {
      const t = [0, 1].find((k) => m.teams[k].players.some((n) => sameName(n, P.name)));
      if (t !== undefined) out.push({ m, t, n: m.teams[t].players.find((n) => sameName(n, P.name)) });
    });
    return out.reverse();
  }
  function entryFromMatch({ m, t, n }) {
    const S = E.replay(m);
    const e = { src: m.id, date: m.date || todayStr(), time: m.time || '', venue: m.venue || '', opp: m.teams[1 - t].name, team: m.teams[t].name,
      overs: m.overs, bat: null, bowl: null, ct: 0, st: 0, ro: 0, notes: '' };
    S.inns.forEach((I) => {
      if (I.bt === t && I.bat[n]) {
        const b = I.bat[n];
        e.bat = { r: b.r, b: b.b, f4: b.f4, f6: b.f6, out: b.out, how: b.out ? b.how : '' };
      }
      if (I.bt !== t && I.bowl[n]) {
        const w = I.bowl[n];
        e.bowl = { balls: w.balls, m: w.maidens, r: w.r, w: w.w, wd: w.wd, nb: w.nb };
      }
    });
    const f = S.field[t + '|' + n];
    if (f) { e.ct = f.ct; e.st = f.st; e.ro = f.ro; }
    if (S.result) e.result = S.result.winner === null ? 'tied' : S.result.winner === t ? 'won' : 'lost';
    return e;
  }

  function renderPForm() {
    const P = loadP();
    const editing = pEdit !== null && P.entries[pEdit];
    const v = pPrefill || editing || {};
    const isNew = !editing && !pPrefill;
    const B = v.bat || {}, W = v.bowl || {};
    const batOn = isNew ? true : !!v.bat, bowlOn = isNew ? true : !!v.bowl;
    const yn = (g, on) => '<div class="seg2" data-g="' + g + '">' + [['1', 'Yes'], ['0', 'No']].map(([k, l]) =>
      '<button type="button" data-v="' + k + '" class="' + ((on ? '1' : '0') === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
    const num = (id, label, val) => '<label>' + label + '<input id="' + id + '" type="number" inputmode="numeric" min="0" value="' + (val === undefined || val === '' ? '' : val) + '" placeholder="0"></label>';
    const how = v.bat ? (B.out ? B.how || 'out' : 'not out') : 'not out';
    const hows = HOW_OUT.includes(how) ? HOW_OUT : HOW_OUT.concat([how]);
    const res = v.result || '';
    const cands = isNew ? matchesWithMe(P) : [];
    app.innerHTML = '<header class="top"><button class="back" id="pBack">←</button><div class="brand">' + (editing ? 'Edit match' : 'Add match performance') + '</div></header>' +
      '<main class="wrap"><div class="form">' +
      (cands.length ? '<button class="btn" id="pFill">📥 Fill from a saved match (' + cands.length + ')</button>' : '') +
      (pPrefill ? '<p class="muted small">Filled from the saved match – check and save.</p>' : '') +
      '<div class="card"><h2 class="sec">Match</h2>' +
      '<div class="grid2"><label>Against (opponent)<input id="fOpp" maxlength="30" value="' + esc(v.opp || '') + '" placeholder="e.g. Mardan XI"></label>' +
      '<label>My team<input id="fTeam" maxlength="30" value="' + esc(v.team || '') + '" placeholder="optional"></label></div>' +
      '<label>Place / Venue<input id="fVenue" maxlength="60" value="' + esc(v.venue || '') + '" placeholder="optional"></label>' +
      '<div class="grid3"><label>Date<input id="fDate" type="date" value="' + esc(v.date || todayStr()) + '"></label>' +
      num('fOvers', 'Match overs', v.overs) +
      '<label>Result<select id="fRes"><option value="">—</option>' + Object.keys(RES_LABEL).map((k) =>
        '<option value="' + k + '"' + (res === k ? ' selected' : '') + '>' + RES_LABEL[k] + '</option>').join('') + '</select></label></div></div>' +
      '<div class="card"><h2 class="sec">🏏 Batting – did you bat?</h2>' + yn('didBat', batOn) +
      '<div id="batBox"' + (batOn ? '' : ' hidden') + '><div class="grid2">' + num('bR', 'Runs', B.r) + num('bB', 'Balls faced', B.b) + '</div>' +
      '<div class="grid2">' + num('b4', 'Fours', B.f4) + num('b6', 'Sixes', B.f6) + '</div>' +
      '<label>How out<select id="bHow">' + hows.map((x) => '<option' + (x === how ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select></label></div></div>' +
      '<div class="card"><h2 class="sec">🎯 Bowling – did you bowl?</h2>' + yn('didBowl', bowlOn) +
      '<div id="bowlBox"' + (bowlOn ? '' : ' hidden') + '><div class="grid2">' +
      '<label>Overs <span class="small">(e.g. 3.2)</span><input id="wO" inputmode="decimal" value="' + (v.bowl ? E.oversStr(W.balls) : '') + '" placeholder="0"></label>' +
      num('wM', 'Maidens', W.m) + '</div><div class="grid2">' + num('wR', 'Runs given', W.r) + num('wW', 'Wickets', W.w) + '</div>' +
      '<div class="grid2">' + num('wWd', 'Wides', W.wd) + num('wNb', 'No-balls', W.nb) + '</div></div></div>' +
      '<div class="card"><h2 class="sec">🧤 Fielding</h2><div class="grid3">' + num('fCt', 'Catches', v.ct) + num('fSt', 'Stumpings', v.st) + num('fRo', 'Run outs', v.ro) + '</div>' +
      '<label>Notes<input id="fNotes" maxlength="120" value="' + esc(v.notes || '') + '" placeholder="optional"></label></div>' +
      '<button class="btn primary big" id="pSave">Save</button></div></main>';
    bindSegs(app);
    const q = (s) => app.querySelector(s);
    q('[data-g="didBat"]').addEventListener('click', () => { q('#batBox').hidden = segVal(app, 'didBat') !== '1'; });
    q('[data-g="didBowl"]').addEventListener('click', () => { q('#bowlBox').hidden = segVal(app, 'didBowl') !== '1'; });
    q('#pBack').onclick = () => { pv = 'home'; pEdit = null; pPrefill = null; render(); };
    if (q('#pFill')) q('#pFill').onclick = () => sheet('Fill from a saved match', cands.map((c, k) => {
      const done = P.entries.some((e) => e.src === c.m.id);
      return '<button class="pick" data-c="' + k + '"><span><b>' + esc(c.m.teams[0].name) + ' vs ' + esc(c.m.teams[1].name) + '</b>' +
        '<div class="muted small">' + esc(matchWhen(c.m).date) + ' · playing as ' + esc(c.n) + '</div></span>' +
        '<span class="muted small">' + (done ? 'already added' : '') + '</span></button>';
    }).join(''), (el) => el.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => { pPrefill = entryFromMatch(cands[+b.dataset.c]); render(); }));
    q('#pSave').onclick = () => {
      const n = (id) => Math.max(0, Math.floor(+q('#' + id).value || 0));
      const e = { id: v.id || Date.now(), created: v.created || new Date().toISOString(), date: q('#fDate').value || todayStr(), time: v.time || '',
        opp: q('#fOpp').value.trim(), team: q('#fTeam').value.trim(), venue: q('#fVenue').value.trim(), overs: n('fOvers') || '',
        result: q('#fRes').value, bat: null, bowl: null, ct: n('fCt'), st: n('fSt'), ro: n('fRo'), notes: q('#fNotes').value.trim() };
      if (v.src) e.src = v.src;
      if (segVal(app, 'didBat') === '1') {
        const h = q('#bHow').value;
        e.bat = { r: n('bR'), b: n('bB'), f4: n('b4'), f6: n('b6'), out: h !== 'not out', how: h === 'not out' ? '' : h };
        if (e.bat.f4 * 4 + e.bat.f6 * 6 > e.bat.r) return alert('Fours and sixes add up to more than your runs. Please check.');
      }
      if (segVal(app, 'didBowl') === '1') {
        const o = q('#wO').value.trim() || '0';
        if (!/^\d+(\.[0-5])?$/.test(o)) return alert('Overs should look like 4 or 3.2 (balls after the dot: 0–5).');
        const [ov, bl] = o.split('.');
        e.bowl = { balls: +ov * 6 + (+bl || 0), m: n('wM'), r: n('wR'), w: n('wW'), wd: n('wWd'), nb: n('wNb') };
        if (e.bowl.w > 10) return alert('Wickets cannot be more than 10.');
        if (!e.bowl.balls && !e.bowl.w && !e.bowl.r) e.bowl = null;
      }
      if (editing) P.entries[pEdit] = e; else P.entries.push(e);
      storeP(P);
      pv = 'home'; pEdit = null; pPrefill = null; render();
    };
  }

  function shareP(P) {
    const c = careerStats(P.entries), outs = c.inn - c.no;
    let t = '🏏 ' + P.name + ' – my cricket record (PitchPlus)\n' +
      'Matches ' + c.m + ' · Won ' + c.won + ' · Lost ' + c.lost + '\n\n' +
      'Batting: ' + c.r + ' runs in ' + c.inn + ' inns · HS ' + (c.hs < 0 ? '-' : c.hs + (c.hsNo ? '*' : '')) +
      ' · Avg ' + (outs ? f1(c.r / outs) : '-') + ' · SR ' + sr(c.r, c.b) + ' · 50s ' + c.c50 + ' · 100s ' + c.c100 + ' · 4s ' + c.f4 + ' · 6s ' + c.f6 + '\n' +
      'Bowling: ' + c.w + ' wkts in ' + E.oversStr(c.balls) + ' ov · Best ' + (c.best ? c.best.w + '/' + c.best.r : '-') +
      ' · Avg ' + (c.w ? f1(c.br / c.w) : '-') + ' · Econ ' + (c.balls ? f1(E.rate(c.br, c.balls)) : '-') + ' · 5W ' + c.w5 + '\n' +
      'Fielding: ' + c.ct + ' catches, ' + c.st + ' stumpings, ' + c.ro + ' run outs\n';
    const recent = byDateDesc(P).slice(0, 3);
    if (recent.length) t += '\nLast matches:\n' + recent.map(({ e }) => '• vs ' + (e.opp || '—') + ' (' + matchWhen(e).date + '): ' + entryLine(e)).join('\n') + '\n';
    if (navigator.share) navigator.share({ text: t }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => alert('Record copied.'), () => prompt('Copy:', t));
    else prompt('Copy:', t);
  }

  /* ---------- boot ---------- */
  /* ---------- updates: show a bar when a new version is on GitHub ---------- */
  let userUpdate = false;
  function askWorker(w) {
    return new Promise((res) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = (e) => res(e.data || {});
      w.postMessage('GET_VERSION', [ch.port2]);
      setTimeout(() => res({}), 2000);
    });
  }
  async function showUpdateBar(worker) {
    if (document.getElementById('updBar')) return;
    const info = await askWorker(worker);
    const bar = document.createElement('div');
    bar.id = 'updBar';
    bar.className = 'upd';
    bar.innerHTML = '<span class="dot"></span><span>Update' + (info.version ? ' v' + esc(info.version) : '') +
      ' available</span><button id="updNow">Update</button>';
    document.body.prepend(bar);
    bar.querySelector('#updNow').onclick = () => {
      bar.querySelector('#updNow').textContent = 'Updating…';
      userUpdate = true;
      worker.postMessage('SKIP_WAITING');
    };
  }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!userUpdate || reloading) return;   // only reload when the user tapped "Update"
      reloading = true;
      location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
        const watch = (w) => w && w.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdateBar(w);
        });
        if (reg.waiting && navigator.serviceWorker.controller) showUpdateBar(reg.waiting);
        reg.addEventListener('updatefound', () => watch(reg.installing));
        // check GitHub for a new version on open, when coming back to the app, and every 30 min
        const check = () => { if (navigator.onLine) reg.update().catch(() => {}); };
        document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
        window.addEventListener('online', check);
        setInterval(check, 30 * 60 * 1000);
      }).catch(() => {});
    });
  }
  render();
})();
