/*
 * Offline Cricket Scorer – scoring engine
 * Pure functions, no DOM. The whole match is stored as a list of events and
 * the state is rebuilt by replaying them, so "Undo" is just removing the last event.
 */
(function (root) {
  'use strict';

  const BOWLER_WICKETS = ['bowled', 'caught', 'lbw', 'stumped', 'hitwicket'];
  const WICKET_LABEL = {
    bowled: 'Bowled', caught: 'Caught', lbw: 'LBW',
    runout: 'Run out', stumped: 'Stumped', hitwicket: 'Hit wicket'
  };

  const oversStr = (balls) => Math.floor(balls / 6) + '.' + (balls % 6);
  const rate = (runs, balls) => (balls ? (runs * 6) / balls : 0);
  const key = (team, name) => team + '|' + name;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

  function newBat() { return { r: 0, b: 0, f4: 0, f6: 0, dots: 0, out: false, how: '' }; }
  function newBowl() { return { balls: 0, r: 0, w: 0, maidens: 0, wd: 0, nb: 0, dots: 0 }; }
  function newInnings(battingTeam) {
    return {
      bt: battingTeam, runs: 0, wkts: 0, balls: 0,
      extras: { wd: 0, nb: 0, b: 0, lb: 0 },
      bat: {}, batOrder: [], bowl: {}, bowlOrder: [], fow: [],
      striker: null, nonStriker: null, bowler: null, lastBowler: null,
      started: false, needBowler: true, complete: false,
      overRuns: 0, thisOver: [], overs: [],
      partnership: { r: 0, b: 0 }
    };
  }

  function howOut(w, bowler) {
    const f = w.f || '';
    switch (w.k) {
      case 'bowled': return 'b ' + bowler;
      case 'caught': return f === bowler ? 'c & b ' + bowler : 'c ' + (f || '?') + ' b ' + bowler;
      case 'lbw': return 'lbw b ' + bowler;
      case 'stumped': return 'st ' + (f || '?') + ' b ' + bowler;
      case 'hitwicket': return 'hit wicket b ' + bowler;
      case 'runout': return f ? 'run out (' + f + ')' : 'run out';
      default: return 'out';
    }
  }

  function ballLabel(e) {
    const r = e.r || 0;
    let s;
    if (e.x === 'wd') s = r ? (1 + r) + 'Wd' : 'Wd';
    else if (e.x === 'nb') s = r ? 'Nb+' + r : 'Nb';
    else if (e.x === 'b') s = r + 'B';
    else if (e.x === 'lb') s = r + 'LB';
    else s = r === 0 ? '•' : String(r);
    if (e.w) s = s === '•' ? 'W' : s + ' W';
    return s;
  }

  function replay(m) {
    const S = { inns: [newInnings(m.battingFirst)], field: {}, target: null, result: null, evInn: [] };
    const wktLimit = m.playersPerSide - 1;
    const ballLimit = m.overs * 6;

    const bat = (I, n) => { if (!I.bat[n]) { I.bat[n] = newBat(); I.batOrder.push(n); } return I.bat[n]; };
    const bowl = (I, n) => { if (!I.bowl[n]) { I.bowl[n] = newBowl(); I.bowlOrder.push(n); } return I.bowl[n]; };
    const fld = (team, n) => { const k = key(team, n); if (!S.field[k]) S.field[k] = { ct: 0, st: 0, ro: 0 }; return S.field[k]; };

    function applyBall(I, e, idx) {
      const r = e.r || 0;
      const striker = I.striker, nonStriker = I.nonStriker, bw = I.bowler;
      const B = bat(I, striker), W = bowl(I, bw);
      let total, toBowler = 0, legal = true, batRuns = 0;

      if (e.x === 'wd') { total = 1 + r; toBowler = total; legal = false; I.extras.wd += total; W.wd += total; }
      else if (e.x === 'nb') { total = 1 + r; toBowler = total; legal = false; I.extras.nb += 1; W.nb += 1; batRuns = r; }
      else if (e.x === 'b' || e.x === 'lb') { total = r; I.extras[e.x] += r; }
      else { total = r; toBowler = r; batRuns = r; }

      I.runs += total;
      W.r += toBowler;
      I.overRuns += toBowler;
      if (e.x !== 'wd') B.b += 1;          // a no-ball counts as a ball faced
      B.r += batRuns;
      if (batRuns === 4) B.f4++;
      if (batRuns === 6) B.f6++;
      if (legal) { I.balls++; W.balls++; }
      if (legal && total === 0) { B.dots++; W.dots++; }
      I.partnership.r += total;
      if (legal) I.partnership.b++;

      let outName = null;
      if (e.w) {
        outName = e.w.who === 'ns' ? nonStriker : striker;
        const OB = bat(I, outName);
        OB.out = true;
        OB.how = howOut(e.w, bw);
        if (BOWLER_WICKETS.includes(e.w.k)) W.w++;
        const fieldTeam = 1 - I.bt;
        if (e.w.f) {
          if (e.w.k === 'caught') fld(fieldTeam, e.w.f).ct++;
          if (e.w.k === 'stumped') fld(fieldTeam, e.w.f).st++;
          if (e.w.k === 'runout') fld(fieldTeam, e.w.f).ro++;
        }
        I.wkts++;
        I.fow.push({ score: I.runs, wkt: I.wkts, name: outName, over: oversStr(I.balls) });
        I.partnership = { r: 0, b: 0 };
      }

      I.thisOver.push({ label: ballLabel(e), w: !!e.w, x: e.x || null, r: batRuns });

      // strike rotation for runs actually run
      if (r % 2 === 1) [I.striker, I.nonStriker] = [I.nonStriker, I.striker];
      if (outName) { if (I.striker === outName) I.striker = null; else I.nonStriker = null; }

      // end of over
      if (legal && I.balls % 6 === 0) {
        if (I.overRuns === 0) W.maidens++;
        I.overs.push(I.thisOver);
        I.thisOver = [];
        I.overRuns = 0;
        [I.striker, I.nonStriker] = [I.nonStriker, I.striker];
        I.lastBowler = bw;
        I.bowler = null;
        I.needBowler = true;
      }

      if (I.wkts >= wktLimit || I.balls >= ballLimit) I.complete = true;
      if (idx === 1 && I.runs >= S.target) I.complete = true;
    }

    for (const e of m.events) {
      const idx = S.inns.length - 1;
      const I = S.inns[idx];
      if (I.complete) break;
      S.evInn.push(idx);
      switch (e.t) {
        case 'openers':
          I.striker = e.s; I.nonStriker = e.ns; I.started = true;
          bat(I, e.s); bat(I, e.ns);
          break;
        case 'bowler':
          I.bowler = e.p; I.needBowler = false; bowl(I, e.p);
          break;
        case 'newBatter':
          if (I.striker === null) I.striker = e.p; else I.nonStriker = e.p;
          bat(I, e.p);
          break;
        case 'swap':
          [I.striker, I.nonStriker] = [I.nonStriker, I.striker];
          break;
        case 'endInnings':
          I.complete = true;
          break;
        case 'ball':
          applyBall(I, e, idx);
          break;
      }
      if (I.complete && idx === 0) {
        S.target = I.runs + 1;
        S.inns.push(newInnings(1 - m.battingFirst));
      }
    }

    const I2 = S.inns[1];
    if (I2 && I2.complete) {
      const t1 = S.inns[0].bt, t2 = I2.bt;
      if (I2.runs >= S.target) {
        const left = wktLimit - I2.wkts;
        S.result = { winner: t2, text: m.teams[t2].name + ' won by ' + plural(left, 'wicket') };
      } else if (I2.runs === S.target - 1) {
        S.result = { winner: null, text: 'Match tied' };
      } else {
        const by = S.target - 1 - I2.runs;
        S.result = { winner: t1, text: m.teams[t1].name + ' won by ' + plural(by, 'run') };
      }
    }
    return S;
  }

  /* One line telling where the match stands */
  function status(m, S) {
    if (S.result) return S.result.text;
    const idx = S.inns.length - 1, I = S.inns[idx];
    const team = m.teams[I.bt].name;
    if (idx === 0) {
      if (!I.balls) {
        const tw = m.teams[m.toss.winner].name;
        return tw + ' won the toss and chose to ' + m.toss.choice;
      }
      const proj = Math.round(I.runs + rate(I.runs, I.balls) * (m.overs * 6 - I.balls) / 6);
      return team + ' batting · Projected score ' + proj;
    }
    const need = S.target - I.runs;
    const left = m.overs * 6 - I.balls;
    return team + ' need ' + plural(need, 'run') + ' from ' + plural(left, 'ball');
  }

  /* Man of the Match points */
  function momTable(m, S) {
    const P = {};
    const get = (team, name) => {
      const k = key(team, name);
      if (!P[k]) P[k] = { team, name, bat: 0, bowl: 0, field: 0, bonus: 0, pts: 0, parts: [] };
      return P[k];
    };
    let allRuns = 0, allBalls = 0;
    S.inns.forEach((I) => { allRuns += I.runs; allBalls += I.balls; });
    const matchRR = rate(allRuns, allBalls) || 6;
    const parSR = (matchRR / 6) * 100;

    S.inns.forEach((I) => {
      const bt = I.bt, ft = 1 - I.bt;
      I.batOrder.forEach((n) => {
        const b = I.bat[n], p = get(bt, n);
        let pts = b.r + b.f4 + b.f6 * 2;
        if (b.r >= 30) pts += 5;
        if (b.r >= 50) pts += 10;
        if (b.r >= 100) pts += 20;
        if (b.b >= 10) pts += clamp((rate(b.r, b.b) / 6 * 100 - parSR) / 5, -10, 15);
        if (b.out && b.r === 0) pts -= 5;
        p.bat += pts;
        p.parts.push(b.r + (b.out ? '' : '*') + '(' + b.b + ')');
      });
      I.bowlOrder.forEach((n) => {
        const w = I.bowl[n], p = get(ft, n);
        let pts = w.w * 25 + w.maidens * 12 + w.dots;
        if (w.w >= 3) pts += 10;
        if (w.w >= 5) pts += 15;
        if (w.balls >= 12) pts += clamp((matchRR - rate(w.r, w.balls)) * 4, -15, 20);
        p.bowl += pts;
        p.parts.push(w.w + '/' + w.r + ' (' + oversStr(w.balls) + ')');
      });
    });
    Object.keys(S.field).forEach((k) => {
      const f = S.field[k];
      const [team, ...rest] = k.split('|');
      const p = get(Number(team), rest.join('|'));
      p.field += f.ct * 8 + f.st * 10 + f.ro * 10;
      const bits = [];
      if (f.ct) bits.push(f.ct + ' ct');
      if (f.st) bits.push(f.st + ' st');
      if (f.ro) bits.push(f.ro + ' ro');
      if (bits.length) p.parts.push(bits.join(', '));
    });
    const winner = S.result ? S.result.winner : null;
    const list = Object.values(P).map((p) => {
      if (winner !== null && p.team === winner) p.bonus = 5;
      p.pts = Math.round((p.bat + p.bowl + p.field + p.bonus) * 10) / 10;
      p.line = p.parts.join(' · ');
      return p;
    });
    list.sort((a, b) => b.pts - a.pts);
    return list;
  }

  const api = { replay, status, momTable, oversStr, rate, WICKET_LABEL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CricketEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
