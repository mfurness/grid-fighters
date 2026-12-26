/* GRID FIGHTERS - saved progress: settings, experience, unlocks, statistics,
 * achievements, records and collectible cards. Everything stays on the
 * player's own device in localStorage. */
(function () {
  'use strict';
  const GF = window.GF, KEY = 'grid-fighters-save-v1';
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fresh = () => ({
    v: 1, xp: 0, settings: { sfx: .8, music: .6, ambient: .6, reducedMotion: !!reduce, shake: true, flashes: false, timer: true, level: 0, vibrate: true, speed: 0 },
    stats: { matches: 0, wins: 0, losses: 0, draws: 0, streak: 0, best: 0, kos: 0, perfect: 0, specials: 0, combos: 0, crits: 0, traps: 0, fastest: 0, time: 0, lines: {} },
    f: {}, arenas: {}, cards: {}, ach: {}, fresh: {}, story: { clears: {}, boss: 0, run: null }, survival: { best: 0, score: 0, who: '' }, blitz: { wins: 0, streak: 0, best: 0 }, daily: { log: {}, streak: 0, best: 0, last: '' }, levels: {}, nemesis: {}, versus: 0, trained: 0, tut: 0, live: null, costume: {}, last: { p1: 'blaze', p2: 'frost', arena: 'tokyo' }
  });
  const merge = (a, b) => { for (const k in b) if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') merge(a[k], b[k]); else if (b[k] !== undefined) a[k] = b[k]; return a; };
  const S = GF.Save = {
    data: fresh(), ok: true,
    load() { try { const t = localStorage.getItem(KEY); if (t) S.data = merge(fresh(), JSON.parse(t)); const q = S.data.settings; if (!q.lvSet && q.level < 2) q.level = 0; if (!q.flashSet) q.flashes = false; /* on was only ever the old default: start gentle until the player picks */ } catch (e) { S.ok = false; } },
    write() { try { localStorage.setItem(KEY, JSON.stringify(S.data)); } catch (e) { S.ok = false; } },
    reset() { const keep = S.data.settings; S.data = fresh(); S.data.settings = keep; S.write(); }
  };
  S.load();

  const need = l => 60 * l * (l - 1); // total XP needed to reach level l
  const level = xp => { let l = 1; while (need(l + 1) <= xp) l++; return l; };
  const RANKS = ['ROOKIE', 'BRAWLER', 'CONTENDER', 'STRIKER', 'VETERAN', 'CHAMPION', 'MASTER', 'GRANDMASTER', 'LEGEND', 'GRID GOD'];
  const rank = l => RANKS[Math.min(RANKS.length - 1, Math.floor((l - 1) / 2))];
  const fs = id => S.data.f[id] || (S.data.f[id] = { w: 0, l: 0 });
  const LEVEL_UP = { 3: ['fighter', 'nova'], 5: ['fighter', 'venom'], 7: ['fighter', 'phantom'], 10: ['arena', 'dream'] };

  const A = [
    ['first', 'FIRST BLOOD', 'WIN YOUR FIRST MATCH', d => d.stats.wins >= 1], ['ten', 'GETTING SERIOUS', 'WIN 10 MATCHES', d => d.stats.wins >= 10, d => [d.stats.wins, 10]], ['fifty', 'LIVING LEGEND', 'WIN 50 MATCHES', d => d.stats.wins >= 50, d => [d.stats.wins, 50]],
    ['streak3', 'HEATING UP', 'WIN 3 MATCHES IN A ROW', d => d.stats.best >= 3, d => [d.stats.best, 3]], ['streak5', 'ON FIRE', 'WIN 5 MATCHES IN A ROW', d => d.stats.best >= 5, d => [d.stats.best, 5]], ['streak10', 'UNSTOPPABLE', 'WIN 10 MATCHES IN A ROW', d => d.stats.best >= 10, d => [d.stats.best, 10]],
    ['perfect', 'NOT A SCRATCH', 'WIN A ROUND PERFECTLY', d => d.stats.perfect >= 1], ['perfect10', 'UNTOUCHABLE', 'WIN 10 PERFECT ROUNDS', d => d.stats.perfect >= 10, d => [d.stats.perfect, 10]],
    ['crit', 'CRITICAL HIT', 'SCORE TWO COMBOS WITH ONE MOVE', d => d.stats.crits >= 1], ['combo50', 'COMBO MACHINE', 'SCORE 50 COMBOS', d => d.stats.combos >= 50, d => [d.stats.combos, 50]],
    ['special', 'SIGNATURE MOVE', 'USE A SPECIAL ABILITY', d => d.stats.specials >= 1], ['special25', 'SHOW OFF', 'USE 25 SPECIAL ABILITIES', d => d.stats.specials >= 25, d => [d.stats.specials, 25]],
    ['trap', 'NO WAY OUT', 'CREATE A DOUBLE THREAT', d => d.stats.traps >= 1], ['fast', 'LIGHTNING ROUND', 'WIN A ROUND WITH 5 TOKENS OR FEWER', d => d.stats.fastest > 0 && d.stats.fastest <= 5],
    ['lines', 'EVERY ANGLE', 'WIN WITH A ROW, A COLUMN AND BOTH DIAGONALS', d => ['h', 'v', 'd', 'u'].every(k => d.stats.lines[k]), d => [['h', 'v', 'd', 'u'].filter(k => d.stats.lines[k]).length, 4]],
    ['clutch', 'CLUTCH', 'WIN A BATTLE ROUND WITH 30 HEALTH OR LESS', d => d.stats.clutch], ['revenge', 'SWEET REVENGE', 'BEAT A FIGHTER WHO BEAT YOU LAST TIME', d => d.stats.revenge], ['comeback', 'COMEBACK KING', 'LOSE ROUND ONE AND STILL WIN THE MATCH', d => d.stats.comeback],
    ['master', 'MASTER CLASS', 'BEAT A MASTER OPPONENT', d => d.levels[2] || d.levels[3] || d.levels[4]], ['grand', 'GIANT SLAYER', 'BEAT A GRANDMASTER OPPONENT', d => d.levels[3] || d.levels[4]], ['night', 'WIDE AWAKE', 'BEAT A NIGHTMARE OPPONENT', d => d.levels[4]],
    ['blitz', 'SPEED FREAK', 'WIN A BLITZ MATCH', d => d.blitz.wins >= 1], ['blitz5', 'NO TIME TO THINK', 'WIN 5 BLITZ MATCHES', d => d.blitz.wins >= 5, d => [d.blitz.wins, 5]], ['surv3', 'STILL STANDING', 'BEAT 3 OPPONENTS IN ONE SURVIVAL RUN', d => d.survival.best >= 3, d => [d.survival.best, 3]], ['surv8', 'LAST ONE STANDING', 'BEAT 8 OPPONENTS IN ONE SURVIVAL RUN', d => d.survival.best >= 8, d => [d.survival.best, 8]],
    ['daily', 'DAILY BREAD', 'SOLVE A DAILY CHALLENGE', d => d.daily.best >= 1], ['daily7', 'CREATURE OF HABIT', 'SOLVE THE DAILY 7 DAYS RUNNING', d => d.daily.best >= 7, d => [d.daily.best, 7]],
    ['story', 'ARCADE CHAMPION', 'FINISH ARCADE STORY MODE', d => Object.keys(d.story.clears).length >= 1], ['story4', 'FOUR ENDINGS', 'SEE FOUR DIFFERENT ENDINGS', d => Object.keys(d.story.clears).length >= 4, d => [Object.keys(d.story.clears).length, 4]], ['boss', 'ZERO SUM', 'DEFEAT LORD ZERO', d => d.story.boss],
    ['roster', 'JACK OF ALL FIGHTS', 'WIN WITH ALL EIGHT FIGHTERS', d => wonWith(d) >= 8, d => [wonWith(d), 8]], ['tour', 'WORLD TOUR', 'FIGHT IN ALL EIGHT ARENAS', d => toured(d) >= 8, d => [toured(d), 8]], ['versus', 'SOFA SHOWDOWN', 'FINISH A TWO PLAYER MATCH', d => d.versus >= 1], ['cards9', 'COLLECTOR', 'OWN 9 FIGHTER CARDS', d => Object.keys(d.cards).length >= 9, d => [Object.keys(d.cards).length, 9]], ['cards27', 'FULL DECK', 'OWN ALL 27 FIGHTER CARDS', d => Object.keys(d.cards).length >= 27, d => [Object.keys(d.cards).length, 27]],
    ['gold', 'DRESSED TO WIN', 'UNLOCK A LEGEND COSTUME', d => Object.values(d.f).some(f => f.w >= 10)], ['lv10', 'DOUBLE DIGITS', 'REACH PLAYER LEVEL 10', d => level(d.xp) >= 10, d => [level(d.xp), 10]], ['train', 'GOOD STUDENT', 'WIN A TRAINING ROUND', d => d.trained]
  ].map(a => ({ id: a[0], name: a[1], text: a[2], test: a[3], prog: a[4] }));
  const wonWith = d => GF.Characters.LIST.filter(c => !c.boss && d.f[c.id] && d.f[c.id].w > 0).length, toured = d => GF.Arenas.LIST.filter(a => !a.hidden && d.arenas[a.id]).length;

  const RAR = [['BRONZE', '#d08a4c'], ['SILVER', '#c8d4ec'], ['GOLD', '#ffd24c']];
  const P = GF.Progress = {
    ACH: A, RAR, need, level, rank, fs, get lv() { return level(S.data.xp); },
    fighterOpen(d) { return d.boss ? !!S.data.story.boss : !d.unlock || P.lv >= d.unlock; }, fighterHint(d) { return d.boss ? 'DEFEAT THE SECRET BOSS IN ARCADE' : 'REACH PLAYER LEVEL ' + d.unlock; },
    arenaOpen(a) { return a.id === 'void' ? !!S.data.story.boss : a.id === 'dream' ? P.lv >= 10 : true; },
    costumeOpen(d, i) { return i === 0 || fs(d.id).w >= (i === 1 ? 3 : 10); }, costume(d) { const c = S.data.costume[d.id] | 0; return P.costumeOpen(d, c) ? c : 0; },
    /* add experience and return the list of things that were unlocked */
    addXP(n) { const out = [], a = P.lv; S.data.xp += Math.round(n); const b = P.lv; for (let l = a + 1; l <= b; l++) { out.push({ k: 'level', t: 'LEVEL ' + l, s: rank(l) }); const u = LEVEL_UP[l]; if (u) out.push(u[0] === 'fighter' ? { k: 'fighter', id: u[1], t: GF.Characters.BY[u[1]].name + ' JOINS THE FIGHT', s: 'NEW FIGHTER UNLOCKED' } : { k: 'arena', id: u[1], t: GF.Arenas.BY[u[1]].name, s: 'HIDDEN ARENA UNLOCKED' }); } return out; },
    check() { const out = []; for (const a of A) if (!S.data.ach[a.id] && a.test(S.data)) { S.data.ach[a.id] = Date.now(); out.push({ k: 'ach', id: a.id, t: a.name, s: a.text }); } if (out.length) S.write(); return out; },
    card(def) { // winning can turn up a new card, usually of the fighter you beat
      const all = []; for (const d of GF.Characters.LIST) for (let r = 0; r < 3; r++) if (!S.data.cards[d.id + r] && (!d.boss || S.data.story.boss)) all.push({ d, r, w: [10, 4, 1.4][r] * (d === def ? 6 : 1) }); if (!all.length) return null; let t = Math.random() * all.reduce((s, c) => s + c.w, 0); for (const c of all) if ((t -= c.w) <= 0) { S.data.cards[c.d.id + c.r] = 1; return { k: 'card', id: c.d.id, r: c.r, t: c.d.name + ' ' + RAR[c.r][0] + ' CARD', s: 'NEW CARD FOR YOUR COLLECTION' }; } return null; },
    /* r: {won, draw, mode, me, foe, level, rounds, arena, lostRound, ...} */
    match(r) {
      const d = S.data, st = d.stats, out = [], w = fs(r.me.id); st.matches++; d.arenas[r.arena] = (d.arenas[r.arena] | 0) + 1; st.time += r.time | 0; const rev = d.nemesis[r.foe.id];
      if (r.draw) { st.draws++; } else if (r.won) { st.wins++; st.streak++; st.best = Math.max(st.best, st.streak); w.w++; if (r.level != null) d.levels[r.level] = (d.levels[r.level] | 0) + 1; if (rev) st.revenge = 1; if (r.lostRound) st.comeback = 1; delete d.nemesis[r.foe.id]; if (r.mode === 'blitz') { d.blitz.wins++; d.blitz.streak++; d.blitz.best = Math.max(d.blitz.best, d.blitz.streak); } for (const i of [1, 2]) if (w.w === (i === 1 ? 3 : 10)) out.push({ k: 'costume', id: r.me.id, i, t: GF.Characters.COSTUMES[r.me.id][i], s: 'NEW COSTUME FOR ' + r.me.name }); }
      else { st.losses++; st.streak = 0; w.l++; d.nemesis[r.foe.id] = 1; if (r.mode === 'blitz') d.blitz.streak = 0; }
      const base = r.draw ? 30 : r.won ? 70 + 45 * (r.level || 0) + (r.perfect || 0) * 25 + Math.min(5, st.streak) * 10 : 20 + 5 * (r.level || 0); r.xp = Math.round(base * (r.mode === 'blitz' ? 1.2 : 1)); const up = P.addXP(r.xp); if (r.won && Math.random() < (r.mode === 'story' ? .9 : .6)) { const c = P.card(r.foe); if (c) out.push(c); } S.write(); return up.concat(out, P.check());
    },
    dailyKey(d) { d = d || new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); },
    dailyDone(key, moves, tries, time) { const D = S.data.daily, had = D.log[key]; if (had && had.won) return []; D.log[key] = { won: 1, moves, tries, time }; const y = new Date(); y.setDate(y.getDate() - 1); D.streak = D.last === P.dailyKey(y) ? D.streak + 1 : 1; D.last = key; D.best = Math.max(D.best, D.streak); const o = P.addXP(120 + Math.max(0, 60 - 20 * (tries - 1))); S.write(); return o.concat(P.check()); }
  };
})();
