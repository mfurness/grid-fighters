/* GRID FIGHTERS - rules engine and artificial intelligence.
 * This file is shared by the page and the Web Worker, so the rules the player
 * sees and the rules the AI plans with are always the same code.
 *
 * The board is stored as bitboards. Each column uses 7 bits (6 rows and one
 * empty sentinel bit), split across two 32-bit integers:
 *   lo = columns 0-3 (28 bits), hi = columns 4-6 (21 bits).
 */
(function (root) {
  'use strict';
  const GF = root.GF = root.GF || {};
  const COLS = 7, ROWS = 6, M28 = 0xFFFFFFF, M21 = 0x1FFFFF;
  const BOT_LO = 1 | 1 << 7 | 1 << 14 | 1 << 21, BOT_HI = 1 | 1 << 7 | 1 << 14;
  const BRD_LO = BOT_LO * 63, BRD_HI = BOT_HI * 63;
  const DIRS = [1, 7, 6, 8];
  // state layout ------------------------------------------------------------
  const A = 0, SC = 4, HP = 20, EN = 22, TURN = 24, BLK = 25, BLKT = 26, PHASE = 27,
    PREV = 28, PHP = 32, AB = 33, BATTLE = 35, RES = 36, MOVES = 37, CANUNDO = 38, SIZE = 40;
  const AB_BLAZE = 1, AB_FROST = 2, AB_VOLT = 3, AB_SHADOW = 4, AB_TITAN = 5, AB_NOVA = 6,
    AB_VENOM = 7, AB_PHANTOM = 8, AB_ZERO = 9;
  const PASS = 99, SP = 100;
  // Energy price of each special. Tuned with thousands of AI v AI matches.
  const COST = [0, 75, 55, 100, 65, 55, 95, 65, 100, 60];
  // Direct damage dealt by a special (it can never finish a fighter)
  const CHIP = [0, 8, 10, 0, 15, 10, 8, 15, 0, 25];
  const GAIN = 14, HURT_GAIN = 8, COMBO_DMG = 20, CURSE = 20; // CURSE: the health Phantom pays to rewind

  function pop(x) { x -= x >>> 1 & 0x55555555; x = (x & 0x33333333) + (x >>> 2 & 0x33333333); return (x + (x >>> 4) & 0x0F0F0F0F) * 0x01010101 >>> 24; }
  function hasFour(lo, hi) {
    for (let i = 0; i < 4; i++) {
      const s = DIRS[i], s2 = s * 2;
      const l = lo & (lo >>> s | hi << 28 - s), h = hi & hi >>> s;
      if ((l & (l >>> s2 | h << 28 - s2) & M28) | (h & h >>> s2)) return true;
    }
    return false;
  }
  // every empty cell that would complete a four for this player
  let W0 = 0, W1 = 0;
  function winCells(lo, hi, mlo, mhi) {
    let rl = lo << 1 & lo << 2 & lo << 3, rh = hi << 1 & hi << 2 & hi << 3;
    for (let i = 1; i < 4; i++) {
      const s = DIRS[i], s2 = s * 2, s3 = s * 3;
      // up = shifted left, dn = shifted right
      const u1l = lo << s & M28, u1h = (hi << s | lo >>> 28 - s) & M21;
      const u2l = lo << s2 & M28, u2h = (hi << s2 | lo >>> 28 - s2) & M21;
      const u3l = lo << s3 & M28, u3h = (hi << s3 | lo >>> 28 - s3) & M21;
      const d1l = (lo >>> s | hi << 28 - s) & M28, d1h = hi >>> s;
      const d2l = (lo >>> s2 | hi << 28 - s2) & M28, d2h = hi >>> s2;
      const d3l = (lo >>> s3 | hi << 28 - s3) & M28, d3h = hi >>> s3;
      let pl = u1l & u2l, ph = u1h & u2h; rl |= pl & u3l | pl & d1l; rh |= ph & u3h | ph & d1h;
      pl = d1l & d2l; ph = d1h & d2h; rl |= pl & d3l | pl & u1l; rh |= ph & d3h | ph & u1h;
    }
    W0 = rl & BRD_LO & ~mlo; W1 = rh & BRD_HI & ~mhi;
  }
  const colOf = (lo, hi, c) => c < 4 ? lo >>> c * 7 & 127 : hi >>> (c - 4) * 7 & 127;
  function setCol(s, p, c, v) {
    if (c < 4) { const k = c * 7; s[A + p * 2] = s[A + p * 2] & ~(127 << k) | v << k; }
    else { const k = (c - 4) * 7; s[A + p * 2 + 1] = s[A + p * 2 + 1] & ~(127 << k) | v << k; }
  }
  const getCol = (s, p, c) => colOf(s[A + p * 2], s[A + p * 2 + 1], c);
  const height = (s, c) => { const v = getCol(s, 0, c) | getCol(s, 1, c); return pop(v); };
  function cellAt(s, c, r) { return getCol(s, 0, c) >> r & 1 ? 0 : getCol(s, 1, c) >> r & 1 ? 1 : -1; }
  function put(s, p, c, r) { if (c < 4) s[A + p * 2] |= 1 << c * 7 + r; else s[A + p * 2 + 1] |= 1 << (c - 4) * 7 + r; }
  function removeCell(s, c, r) {
    for (let p = 0; p < 2; p++) { const v = getCol(s, p, c); setCol(s, p, c, v & (1 << r) - 1 | v >> r + 1 << r); }
  }

  function newState(o) {
    o = o || {}; const s = new Int32Array(SIZE);
    s[HP] = o.hp0 == null ? 100 : o.hp0; s[HP + 1] = o.hp1 == null ? 100 : o.hp1;
    s[EN] = o.en0 | 0; s[EN + 1] = o.en1 | 0; s[TURN] = o.first | 0;
    s[AB] = o.ab0 | 0; s[AB + 1] = o.ab1 | 0; s[BATTLE] = o.battle ? 1 : 0;
    return s;
  }
  const full = s => ((s[0] | s[2]) & BRD_LO) === BRD_LO && ((s[1] | s[3]) & BRD_HI) === BRD_HI;

  // score combinations of three that have never been scored before
  function scoreTriples(s, p) {
    const lo = s[A + p * 2], hi = s[A + p * 2 + 1]; let n = 0;
    for (let i = 0; i < 4; i++) {
      const d = DIRS[i], d2 = d * 2, k = SC + p * 8 + i * 2;
      const l = lo & (lo >>> d | hi << 28 - d) & (lo >>> d2 | hi << 28 - d2) & M28, h = hi & hi >>> d & hi >>> d2;
      const nl = l & ~s[k], nh = h & ~s[k + 1];
      if (nl) { n += pop(nl); s[k] |= nl; } if (nh) { n += pop(nh); s[k + 1] |= nh; }
    }
    return n;
  }
  function savePrev(s, p) { s[PREV] = s[0]; s[PREV + 1] = s[1]; s[PREV + 2] = s[2]; s[PREV + 3] = s[3]; s[PHP] = s[HP + (p ^ 1)]; s[CANUNDO] = 1; }
  function settle(s, p) {
    if (!s[BATTLE]) return;
    for (let i = 0; i < 2; i++) {
      const q = i ? p ^ 1 : p, n = scoreTriples(s, q);
      if (n) { s[HP + (q ^ 1)] = Math.max(0, s[HP + (q ^ 1)] - n * COMBO_DMG); s[EN + (q ^ 1)] = Math.min(100, s[EN + (q ^ 1)] + n * HURT_GAIN); }
    }
    if (!s[RES]) { if (s[HP + (p ^ 1)] <= 0) s[RES] = p + 1; else if (s[HP + p] <= 0) s[RES] = (p ^ 1) + 1; }
  }
  function endTurn(s) {
    if (!s[RES] && full(s)) s[RES] = s[BATTLE] && s[HP] !== s[HP + 1] ? (s[HP] > s[HP + 1] ? 1 : 2) : 3;
    s[TURN] ^= 1; s[PHASE] = 0;
    if (s[BLKT] > 0 && --s[BLKT] === 0) s[BLK] = 0;
    if (s[BLK] && !s[RES]) { // never leave a player with nowhere to go
      let ok = false; for (let c = 0; c < COLS; c++) if (!(s[BLK] >> c & 1) && height(s, c) < ROWS) { ok = true; break; }
      if (!ok) { s[BLK] = 0; s[BLKT] = 0; }
    }
  }
  /* Apply an action to a copy of src. Actions: 0-6 drop, 99 pass, 100+ special */
  function apply(src, dst, a) {
    if (src !== dst) dst.set(src);
    const s = dst, p = s[TURN];
    if (a < COLS) {
      const r = height(s, a);
      savePrev(s, p); put(s, p, a, r); s[MOVES]++;
      if (hasFour(s[A + p * 2], s[A + p * 2 + 1])) s[RES] = p + 1;
      settle(s, p);
      if (s[PHASE] === 2 && !s[RES] && !full(s)) { s[PHASE] = 1; return s; }
      if (s[BATTLE] && s[PHASE] === 0) s[EN + p] = Math.min(100, s[EN + p] + GAIN);
      endTurn(s); return s;
    }
    if (a === PASS) { endTurn(s); return s; }
    const t = a - SP, ab = s[AB + p]; s[EN + p] -= COST[ab];
    if (CHIP[ab]) s[HP + (p ^ 1)] = Math.max(1, s[HP + (p ^ 1)] - CHIP[ab]);
    switch (ab) {
      case AB_BLAZE: savePrev(s, p); removeCell(s, t / 7 | 0, t % 7); break;
      case AB_TITAN: savePrev(s, p); removeCell(s, t, 0); break;
      case AB_NOVA: { savePrev(s, p); const c = t / 7 | 0, r = t % 7; setCol(s, p ^ 1, c, getCol(s, p ^ 1, c) & ~(1 << r)); put(s, p, c, r); break; }
      case AB_SHADOW: {
        savePrev(s, p); const k = t >> 1, c = k / 7 | 0, r = k % 7, c2 = t & 1 ? c : c + 1, r2 = t & 1 ? r + 1 : r, q = cellAt(s, c, r);
        setCol(s, q, c, getCol(s, q, c) & ~(1 << r)); setCol(s, q ^ 1, c2, getCol(s, q ^ 1, c2) & ~(1 << r2));
        put(s, q ^ 1, c, r); put(s, q, c2, r2); break;
      }
      case AB_ZERO: savePrev(s, p); for (let c = 0; c < COLS; c++) removeCell(s, c, 0); break;
      case AB_FROST: s[BLK] = 1 << t; s[BLKT] = 2; s[PHASE] = 1; return s;
      case AB_VENOM: s[BLK] = 1 << (t / 7 | 0) | 1 << t % 7; s[BLKT] = 2; s[PHASE] = 1; return s;
      case AB_VOLT: s[PHASE] = 2; return s;
      case AB_PHANTOM:
        s[0] = s[PREV]; s[1] = s[PREV + 1]; s[2] = s[PREV + 2]; s[3] = s[PREV + 3];
        s[HP + p] = Math.max(1, Math.max(s[HP + p], s[PHP]) - CURSE); s[CANUNDO] = 0; s[PHASE] = 1; return s;
    }
    settle(s, p); endTurn(s); return s;
  }
  function dropMakesFour(s, p, c) {
    const r = height(s, c); let lo = s[A + p * 2], hi = s[A + p * 2 + 1];
    if (c < 4) lo |= 1 << c * 7 + r; else hi |= 1 << (c - 4) * 7 + r;
    return hasFour(lo, hi);
  }
  const canDrop = (s, c) => c >= 0 && c < COLS && !(s[BLK] >> c & 1) && height(s, c) < ROWS && !(s[PHASE] && dropMakesFour(s, s[TURN], c));
  function legalDrops(s) { const o = []; if (s[RES]) return o; for (let c = 0; c < COLS; c++) if (canDrop(s, c)) o.push(c); return o; }
  const T = new Int32Array(SIZE);
  function specialSafe(s, a) { // a special may never complete a four for anyone
    T.set(s); T[HP] = T[HP + 1] = 1000; apply(T, T, a);
    return !hasFour(T[0], T[1]) && !hasFour(T[2], T[3]);
  }
  function legalSpecials(s) {
    const o = []; if (!s[BATTLE] || s[RES] || s[PHASE]) return o;
    const p = s[TURN], q = p ^ 1, ab = s[AB + p]; if (!ab || s[EN + p] < COST[ab]) return o;
    const add = a => { if (specialSafe(s, a)) o.push(a); };
    if (ab === AB_BLAZE || ab === AB_NOVA) {
      for (let c = 0; c < COLS; c++) { const v = getCol(s, q, c), h = height(s, c);
        for (let r = 0; r < h; r++) if (v >> r & 1 && (ab === AB_BLAZE || r === h - 1)) add(SP + c * 7 + r); }
    } else if (ab === AB_FROST) { for (let c = 0; c < COLS; c++) if (height(s, c) < ROWS) o.push(SP + c); }
    else if (ab === AB_VENOM) { for (let a = 0; a < COLS; a++) for (let b = a + 1; b < COLS; b++) if (height(s, a) < ROWS && height(s, b) < ROWS) o.push(SP + a * 7 + b); }
    else if (ab === AB_VOLT) o.push(SP);
    else if (ab === AB_TITAN) { for (let c = 0; c < COLS; c++) if (height(s, c)) add(SP + c); }
    else if (ab === AB_ZERO) { if (s[MOVES] > 5) add(SP); }
    else if (ab === AB_PHANTOM) { if (s[CANUNDO]) o.push(SP); }
    else if (ab === AB_SHADOW) {
      for (let c = 0; c < COLS; c++) { const h = height(s, c);
        for (let r = 0; r < h; r++) { const w = cellAt(s, c, r), k = (c * 7 + r) * 2;
          if (c < 6) { const x = cellAt(s, c + 1, r); if (x >= 0 && x !== w) add(SP + k); }
          if (r < h - 1 && cellAt(s, c, r + 1) !== w) add(SP + k + 1); } }
    }
    return o;
  }
  function legalActions(s) { const d = legalDrops(s); if (s[RES]) return d; const sp = legalSpecials(s); if (!d.length && !sp.length) return [PASS]; return d.concat(sp); }
  // cells of every four on the board for player p
  function winningLines(s, p) {
    const out = [], D = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) for (const [dc, dr] of D) {
      const L = []; for (let i = 0; i < 4; i++) { const x = c + dc * i, y = r + dr * i; if (x < COLS && y >= 0 && y < ROWS && cellAt(s, x, y) === p) L.push([x, y]); }
      if (L.length === 4) out.push(L);
    }
    return out;
  }
  function newTriples(a, b, p) { // triples scored between state a and state b
    const out = [], D = [[0, 1], [1, 0], [1, -1], [1, 1]];
    for (let i = 0; i < 4; i++) for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
      const k = SC + p * 8 + i * 2 + (c < 4 ? 0 : 1), bit = 1 << (c < 4 ? c : c - 4) * 7 + r;
      if (b[k] & bit && !(a[k] & bit)) { const [dc, dr] = D[i]; out.push([[c, r], [c + dc, r + dr], [c + 2 * dc, r + 2 * dr]]); }
    }
    return out;
  }
  // columns where player p could complete a four right now
  function threats(s, p) {
    const o = []; for (let c = 0; c < COLS; c++) if (height(s, c) < ROWS && dropMakesFour(s, p, c)) o.push(c); return o;
  }

  // ======================= CLASSIC SEARCH =================================
  const WIN = 1000000, TTN = 1 << 20;
  let ttKey = null, ttVal, ttInfo, nodes = 0, deadline = 0, stop = false;
  function initTT() {
    if (ttKey) { ttKey.fill(0); return; }
    ttKey = new Float64Array(TTN); ttVal = new Int32Array(TTN); ttInfo = new Int32Array(TTN); // info: depth<<8|flag<<4|move
  }
  const now = () => (root.performance && performance.now) ? performance.now() : Date.now();
  const ORDER = [3, 2, 4, 1, 5, 0, 6];
  const rowMask = r => [BOT_LO << r, BOT_HI << r];
  const EVEN_LO = rowMask(2)[0] | rowMask(4)[0], EVEN_HI = rowMask(2)[1] | rowMask(4)[1]; // rows 3 and 5
  const ODD_LO = rowMask(1)[0] | rowMask(3)[0], ODD_HI = rowMask(1)[1] | rowMask(3)[1];
  // positional weights: how many fours pass through each cell
  const PW = []; (function () {
    const w = [3, 4, 5, 5, 4, 3, 0, 4, 6, 8, 8, 6, 4, 0, 5, 8, 11, 11, 8, 5, 0, 7, 10, 13, 13, 10, 7, 0], m = {};
    for (let c = 0; c < 7; c++) for (let r = 0; r < 6; r++) { const v = w[(c < 4 ? c : 6 - c) * 7 + r]; m[v] = m[v] || [0, 0]; if (c < 4) m[v][0] |= 1 << c * 7 + r; else m[v][1] |= 1 << (c - 4) * 7 + r; }
    for (const v in m) PW.push([+v, m[v][0], m[v][1]]);
  })();
  function positional(lo, hi) { let n = 0; for (let i = 0; i < PW.length; i++) n += PW[i][0] * (pop(lo & PW[i][1]) + pop(hi & PW[i][2])); return n; }
  // eval for the player owning (lo,hi); mover0 = 1 when that player started
  function evalSide(lo, hi, mlo, mhi, first) {
    winCells(lo, hi, mlo, mhi);
    const l = W0, h = W1; let v = positional(lo, hi) * 2 + 22 * (pop(l) + pop(h));
    v += 40 * (first ? pop(l & EVEN_LO) + pop(h & EVEN_HI) : pop(l & ODD_LO) + pop(h & ODD_HI));
    return v;
  }
  function cneg(clo, chi, mlo, mhi, alpha, beta, depth, ply, count) {
    if ((++nodes & 2047) === 0 && deadline && now() > deadline) stop = true;
    if (stop) return 0;
    const olo = clo ^ mlo, ohi = chi ^ mhi;
    let pl = mlo + BOT_LO & BRD_LO, ph = mhi + BOT_HI & BRD_HI; // playable cells
    winCells(olo, ohi, mlo, mhi); const wl = W0, wh = W1;
    const fl = pl & wl, fh = ph & wh;
    if (fl | fh) { if (pop(fl) + pop(fh) > 1) return -(WIN - ply - 2); pl = fl; ph = fh; }
    const safeL = pl & ~(wl >>> 1), safeH = ph & ~(wh >>> 1);
    if (!(safeL | safeH)) return count >= 41 ? 0 : -(WIN - ply - 2);
    pl = safeL; ph = safeH;
    if (count >= 40) return 0;
    if (depth <= 0) { const first = (count & 1) === 0; return evalSide(clo, chi, mlo, mhi, first) - evalSide(olo, ohi, mlo, mhi, !first) + 12; }
    const key = clo + mlo + (chi + mhi) * 268435456 + 1, ix = ((clo + mlo) * 31 + Math.imul(chi + mhi, 0x9E3779B1) >>> 0) % TTN;
    let best = -1;
    if (ttKey[ix] === key) {
      const inf = ttInfo[ix]; best = (inf & 15) - 1;
      if (inf >> 8 >= depth) { let v = ttVal[ix]; if (v > WIN / 2) v -= ply; else if (v < -WIN / 2) v += ply; const f = inf >> 4 & 3; if (f === 0 || f === 1 && v >= beta || f === 2 && v <= alpha) return v; }
    }
    const mv = []; // [score, col]
    for (let i = 0; i < 7; i++) {
      const c = ORDER[i], cl = c < 4 ? pl & 127 << c * 7 : 0, ch = c < 4 ? 0 : ph & 127 << (c - 4) * 7;
      if (!(cl | ch)) continue;
      winCells(clo | cl, chi | ch, mlo | cl, mhi | ch);
      let sc = (pop(W0) + pop(W1)) * 16 + (6 - i); if (c === best) sc = 9999;
      let j = mv.length; mv.push(null); while (j > 0 && mv[j - 1][0] < sc) { mv[j] = mv[j - 1]; j--; } mv[j] = [sc, c, cl, ch];
    }
    let v = -Infinity, bm = mv[0][1]; const a0 = alpha;
    for (let i = 0; i < mv.length; i++) {
      const m = mv[i]; const nml = mlo | m[2], nmh = mhi | m[3];
      let x;
      if (i === 0) x = -cneg(olo, ohi, nml, nmh, -beta, -alpha, depth - 1, ply + 1, count + 1);
      else { x = -cneg(olo, ohi, nml, nmh, -alpha - 1, -alpha, depth - 1, ply + 1, count + 1); if (x > alpha && x < beta) x = -cneg(olo, ohi, nml, nmh, -beta, -alpha, depth - 1, ply + 1, count + 1); }
      if (stop) return 0;
      if (x > v) { v = x; bm = m[1]; } if (x > alpha) alpha = x; if (alpha >= beta) break;
    }
    let sv = v; if (v > WIN / 2) sv += ply; else if (v < -WIN / 2) sv -= ply;
    ttKey[ix] = key; ttVal[ix] = sv; ttInfo[ix] = depth << 8 | (v >= beta ? 1 : v <= a0 ? 2 : 0) << 4 | bm + 1;
    return v;
  }
  /* Score every column. Returns {scores:{col:score}, best, depth, nodes} */
  function classicRoot(s, maxDepth, ms, exact) {
    initTT(); nodes = 0; stop = false; const t0 = now(); deadline = ms ? t0 + ms : 0;
    const p = s[TURN], clo = s[p * 2], chi = s[p * 2 + 1], olo = s[2 - p * 2], ohi = s[3 - p * 2], mlo = clo | olo, mhi = chi | ohi;
    const count = pop(mlo) + pop(mhi); let cols = ORDER.filter(c => height(s, c) < ROWS && !(s[BLK] >> c & 1));
    let res = { best: cols[0], score: 0, depth: 0, scores: {} };
    const left = 42 - count;
    for (let d = 1; d <= Math.min(maxDepth, left); d++) {
      const sc = {}; let a = -Infinity, b = cols[0];
      for (const c of cols) {
        const r = height(s, c), cl = c < 4 ? 1 << c * 7 + r : 0, ch = c < 4 ? 0 : 1 << (c - 4) * 7 + r; let v;
        if (hasFour(clo | cl, chi | ch)) v = WIN - 1;
        else {
          winCells(olo, ohi, mlo | cl, mhi | ch); const npl = (mlo | cl) + BOT_LO & BRD_LO, nph = (mhi | ch) + BOT_HI & BRD_HI;
          if (W0 & npl | W1 & nph) v = -(WIN - 2);
          else if (count + 1 >= 42) v = 0;
          else v = -cneg(olo, ohi, mlo | cl, mhi | ch, -Infinity, exact || a === -Infinity ? Infinity : -(a - 1), d - 1, 1, count + 1);
        }
        if (stop) break; sc[c] = v; if (v > a) { a = v; b = c; }
      }
      if (stop) break;
      res = { best: b, score: a, depth: d, scores: sc };
      cols.sort((x, y) => sc[y] - sc[x]);
      if (Math.abs(a) > WIN / 2 && !exact) break;
    }
    res.nodes = nodes; res.ms = now() - t0; return res;
  }

  // ======================= BATTLE SEARCH ==================================
  const STK = []; for (let i = 0; i < 80; i++) STK.push(new Int32Array(SIZE));
  function bhash(s) {
    let a = 0x811C9DC5 | 0, b = 0x1B873593 | 0;
    const mix = v => { a = Math.imul(a ^ v, 0x01000193); a ^= a >>> 15; b = Math.imul(b + v | 0, 0x85EBCA6B | 0); b ^= b >>> 13; };
    mix(s[0]); mix(s[1]); mix(s[2]); mix(s[3]); mix(s[HP] | s[HP + 1] << 8 | s[EN] << 16 | s[EN + 1] << 24);
    mix(s[TURN] | s[BLK] << 1 | s[BLKT] << 9 | s[PHASE] << 12 | s[CANUNDO] << 15);
    if (s[AB + s[TURN]] === AB_PHANTOM) { mix(s[PREV]); mix(s[PREV + 1]); mix(s[PREV + 2]); mix(s[PREV + 3]); }
    return (a >>> 0) * 2097152 + (b >>> 11) + 1;
  }
  // rough worth of holding energy, so the AI saves up and spends wisely
  function energyWorth(s, p) { const c = COST[s[AB + p]]; if (!s[AB + p]) return 0; const e = s[EN + p]; return e >= c ? 70 + (e - c) * .2 : e / c * 55; }
  function beval(s) {
    const p = s[TURN], q = p ^ 1, mlo = s[0] | s[2], mhi = s[1] | s[3], first = ((pop(mlo) + pop(mhi)) & 1) === 0;
    let v = evalSide(s[p * 2], s[p * 2 + 1], mlo, mhi, first) - evalSide(s[q * 2], s[q * 2 + 1], mlo, mhi, !first);
    v += hpv(s[HP + p]) - hpv(s[HP + q]) + energyWorth(s, p) - energyWorth(s, q);
    return v + 10 | 0;
  }
  const hpv = h => h * 3 - (h < 40 ? (40 - h) * 4 : 0);
  function bneg(s, alpha, beta, depth, ply) {
    if ((++nodes & 511) === 0 && deadline && now() > deadline) stop = true;
    if (stop) return 0;
    const p = s[TURN];
    if (s[RES]) { if (s[RES] === 3) return 0; return s[RES] - 1 === p ? WIN - ply : -(WIN - ply); }
    const q = p ^ 1, mlo = s[0] | s[2], mhi = s[1] | s[3];
    let pl = mlo + BOT_LO & BRD_LO, ph = mhi + BOT_HI & BRD_HI;
    if (s[BLK]) for (let c = 0; c < 7; c++) if (s[BLK] >> c & 1) { if (c < 4) pl &= ~(127 << c * 7); else ph &= ~(127 << (c - 4) * 7); }
    if (!s[PHASE]) { winCells(s[p * 2], s[p * 2 + 1], mlo, mhi); if (W0 & pl | W1 & ph) return WIN - ply - 1; }
    if (depth <= 0 || ply > 70) return beval(s);
    const key = bhash(s), ix = key % TTN; let best = -1;
    if (ttKey[ix] === key) {
      const inf = ttInfo[ix]; best = (inf & 1023) - 1;
      if (inf >> 16 >= depth) { let v = ttVal[ix]; if (v > WIN / 2) v -= ply; else if (v < -WIN / 2) v += ply; const f = inf >> 12 & 3; if (f === 0 || f === 1 && v >= beta || f === 2 && v <= alpha) return v; }
    }
    winCells(s[q * 2], s[q * 2 + 1], mlo, mhi); const dl = W0 & pl, dh = W1 & ph;
    const acts = [];
    for (let i = 0; i < 7; i++) { const c = ORDER[i]; if (!canDrop(s, c)) continue; let sc = 6 - i; if (c < 4 ? dl & 127 << c * 7 : dh & 127 << (c - 4) * 7) sc += 500; if (c === best) sc += 9999; acts.push([sc, c]); }
    if (depth >= 2 || ply < 2) {
      const sp = legalSpecials(s);
      if (sp.length) {
        const st = STK[ply + 1]; let list = [];
        for (const a of sp) { apply(s, st, a); let e = st[TURN] === p ? beval(st) : -beval(st);
          if (st[TURN] !== p) { const nl = (st[0] | st[2]) + BOT_LO & BRD_LO, nh = (st[1] | st[3]) + BOT_HI & BRD_HI; winCells(st[q * 2], st[q * 2 + 1], st[0] | st[2], st[1] | st[3]); if (W0 & nl | W1 & nh) e -= 5000; }
          list.push([e, a]); }
        list.sort((x, y) => y[0] - x[0]); list = list.slice(0, ply === 0 ? 14 : ply < 3 ? 5 : 3);
        for (const l of list) acts.push([l[1] === best ? 9999 : dl | dh ? 100 : 3.5, l[1]]);
      }
    }
    if (!acts.length) acts.push([0, PASS]);
    acts.sort((x, y) => y[0] - x[0]);
    let v = -Infinity, bm = acts[0][1]; const a0 = alpha, ch = STK[ply + 1];
    for (let i = 0; i < acts.length; i++) {
      apply(s, ch, acts[i][1]);
      const same = ch[TURN] === p && !ch[RES];
      const x = same ? bneg(ch, alpha, beta, depth - (acts[i][1] < 7 ? 1 : 0), ply + 1)
        : ch[RES] ? (ch[RES] === 3 ? 0 : ch[RES] - 1 === p ? WIN - ply - 1 : -(WIN - ply - 1)) : -bneg(ch, -beta, -alpha, depth - 1, ply + 1);
      if (stop) return 0;
      if (x > v) { v = x; bm = acts[i][1]; } if (x > alpha) alpha = x; if (alpha >= beta) break;
    }
    let sv = v; if (v > WIN / 2) sv += ply; else if (v < -WIN / 2) sv -= ply;
    ttKey[ix] = key; ttVal[ix] = sv; ttInfo[ix] = depth << 16 | (v >= beta ? 1 : v <= a0 ? 2 : 0) << 12 | bm + 1;
    return v;
  }
  function battleRoot(s, maxDepth, ms, exact) {
    initTT(); nodes = 0; stop = false; const t0 = now(); deadline = ms ? t0 + ms : 0; const p = s[TURN];
    let acts = legalActions(s); const rs = STK[79], ch = STK[78]; rs.set(s);
    let res = { best: acts[0], score: 0, depth: 0, scores: {} };
    if (acts.length === 1) return res;
    acts.sort((a, b) => (a < 7 ? ORDER.indexOf(a) : 4) - (b < 7 ? ORDER.indexOf(b) : 4));
    for (let d = 1; d <= maxDepth; d++) {
      const sc = {}; let a = -Infinity, b = acts[0];
      for (const m of acts) {
        apply(rs, STK[1], m); const c1 = STK[1]; let v;
        const beta = exact || a === -Infinity ? Infinity : Infinity, al = exact ? -Infinity : a - 1;
        if (c1[RES]) v = c1[RES] === 3 ? 0 : c1[RES] - 1 === p ? WIN - 1 : -(WIN - 1);
        else if (c1[TURN] === p) v = bneg(c1, al, beta, d - (m < 7 ? 1 : 0), 1);
        else v = -bneg(c1, -beta, -al, d - 1, 1);
        if (stop) break; sc[m] = v; if (v > a) { a = v; b = m; }
      }
      if (stop) break;
      res = { best: b, score: a, depth: d, scores: sc };
      acts.sort((x, y) => sc[y] - sc[x]);
      if (Math.abs(a) > WIN / 2) break;
    }
    res.nodes = nodes; res.ms = now() - t0; return res;
  }

  // ======================= DIFFICULTY =====================================
  /* Every level below NIGHTMARE makes human mistakes. Each number is a chance:
   * win: not noticing its own winning drop, block: not noticing yours,
   * trap: not noticing that a move hands you the win a turn or two later.
   * Diagonals are missed more often and straight stacks less often. */
  const LEVELS = [
    { name: 'ROOKIE', depth: 1, ms: 150, noise: 110, win: .55, block: .7, trap: .9 },
    { name: 'FIGHTER', depth: 2, ms: 250, noise: 60, win: .15, block: .3, trap: .55 },
    { name: 'MASTER', depth: 4, ms: 450, noise: 28, win: .04, block: .11, trap: .26 },
    { name: 'GRANDMASTER', depth: 8, ms: 800, noise: 8, win: 0, block: .03, trap: .09 },
    { name: 'NIGHTMARE', depth: 42, ms: 1700, noise: 0, win: 0, block: 0, trap: 0 }
  ];
  // how hard each Arcade rival and Survival wave is, for each position of the difficulty slider
  const STORY = ['000000001', '000011112', '001112223', '112223334', '223334444'].map(t => [...t].map(Number));
  const waveLevel = (d, n) => Math.min([2, 3, 4, 4, 4][d], [0, 0, 0, 1, 2][d] + Math.floor(n * [.2, .3, .45, .5, .6][d]));
  function analyse(s, depth, ms, exact) { return s[BATTLE] || s[PHASE] || s[BLK] ? battleRoot(s, depth, ms, exact) : classicRoot(s, depth, ms, exact); }
  function spot(s, p, c) { // how easy a winning drop is to overlook
    const t = s.slice(); put(t, p, c, height(t, c)); let k = 1.4; for (const L of winningLines(t, p)) { const dx = L[1][0] - L[0][0], dy = L[1][1] - L[0][1]; k = Math.min(k, !dx ? .6 : !dy ? 1 : 1.4); } return k;
  }
  const glance = (s, a) => { const t = s.slice(), p = s[TURN]; apply(t, t, a); return t[RES] ? 0 : t[TURN] === p ? beval(t) : -beval(t); }; // judge a move by its looks alone
  function choose(s, level, rnd, opt) {
    rnd = rnd || Math.random; opt = opt || {}; const L = typeof level === 'object' ? level : LEVELS[level], ms = opt.ms || L.ms, depth = opt.depth || L.depth, p = s[TURN];
    if (!s[BATTLE] && s[MOVES] === 0 && !L.block) return { best: 3, depth: 0, score: 0 };
    const r = analyse(s, depth, ms, L.noise > 0 || L.trap > 0); if (!L.noise && !L.trap) return r;
    const mine = threats(s, p).filter(c => canDrop(s, c)), yours = threats(s, p ^ 1).filter(c => canDrop(s, c)), sc = {};
    const missed = (l, chance) => l.length > 0 && l.every(c => rnd() < chance * spot(s, l === mine ? p : p ^ 1, c)); // one look at the board per turn
    const noWin = missed(mine, L.win), noBlock = missed(yours, L.block);
    for (const k in r.scores) { let v = r.scores[k]; const a = +k;
      if (v > WIN / 2 && mine.includes(a) && noWin) v = glance0(s, a);
      else if (v < -WIN / 2 && (yours.length ? noBlock : rnd() < L.trap)) v = glance(s, a);
      sc[k] = Math.abs(v) > WIN / 2 ? v : v + (rnd() - .5) * 2 * L.noise; }
    let b = r.best, bv = -Infinity; for (const k in sc) if (sc[k] > bv) { bv = sc[k]; b = +k; } r.best = b; return r;
  }
  const glance0 = () => -60; // an overlooked win is just another dull looking square

  // ======================= DAILY PUZZLE ===================================
  function rng(seed) { let a = seed >>> 0; return function () { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hashStr(t) { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h >>> 0; }
  /* The same date text always gives the same position, on every device. */
  function daily(date) {
    const r = rng(hashStr('grid-fighters:' + date)), want = [2, 3, 3, 3, 4, 4, 3][hashStr(date + '#') % 7];
    let fallback = null;
    for (let tries = 0; tries < 4000; tries++) {
      const s = newState({ first: 0 }), n = 10 + (r() * 7 | 0) * 2; let ok = true;
      for (let i = 0; i < n; i++) {
        const d = legalDrops(s), w = threats(s, s[TURN]), b = threats(s, s[TURN] ^ 1); let c;
        if (w.length) { ok = false; break; }
        c = b.length ? b[0] : d[Math.min(d.length - 1, r() * d.length | 0)]; if (!b.length && r() < .4 && d.includes(3)) c = 3;
        apply(s, s, c); if (s[RES]) { ok = false; break; }
      }
      if (!ok || threats(s, 0).length || threats(s, 1).length) continue;
      const a = classicRoot(s, want * 2 - 1, 0, true); if (a.score < WIN / 2) continue;
      const mate = WIN - a.score, moves = (mate + 1) / 2; // mate in this many of my moves
      const good = Object.keys(a.scores).filter(k => a.scores[k] > WIN / 2);
      if (moves === want && good.length === 1) return { date, state: Array.from(s), moves: want, solution: +good[0], tries };
      if (moves >= 2 && good.length === 1 && !fallback) fallback = { date, state: Array.from(s), moves, solution: +good[0], tries };
    }
    return fallback;
  }
  // Best defence, always the same answer for the same position
  function defend(s, depth) { const a = classicRoot(s, depth, 0, true); let b = a.best, bv = -Infinity; for (const c of ORDER) if (a.scores[c] != null && a.scores[c] > bv) { bv = a.scores[c]; b = c; } a.best = b; return a; }

  GF.Rules = { COLS, ROWS, SIZE, HP, EN, TURN, BLK, BLKT, PHASE, AB, BATTLE, RES, MOVES, CANUNDO, PASS, SP, COST, CHIP, GAIN, COMBO_DMG, CURSE,
    newState, apply, legalDrops, legalSpecials, legalActions, canDrop, cellAt, height, winningLines, newTriples, threats, dropMakesFour, hasFour, full };
  GF.AI = { LEVELS, STORY, waveLevel, WIN, analyse, choose, daily, defend, rng, hashStr };
  GF.AI.handle = function (m) {
    const s = m.state && Int32Array.from(m.state);
    if (m.type === 'move') return choose(s, m.level, null, m.opt);
    if (m.type === 'hint') return analyse(s, m.depth || 10, m.ms || 700, true);
    if (m.type === 'daily') return daily(m.date);
    if (m.type === 'defend') return defend(s, m.depth);
  };

  // Page side client: talks to the worker, or falls back to this thread when
  // workers are unavailable (for example when index.html is opened from disk).
  if (typeof document !== 'undefined') {
    let worker = null, seq = 0; const wait = {};
    const local = (m, res) => setTimeout(() => { if (m.type === 'move') m.opt = Object.assign({ ms: Math.min(LEVELS[m.level].ms, 350) }, m.opt); res(GF.AI.handle(m)); }, 20);
    try {
      worker = new Worker('ai-worker.js');
      worker.onmessage = e => { const w = wait[e.data.id]; if (w) { delete wait[e.data.id]; w.res(e.data.result); } };
      worker.onerror = e => { if (e.preventDefault) e.preventDefault(); worker = null; for (const k in wait) { const w = wait[k]; delete wait[k]; local(w.m, w.res); } };
    } catch (e) { worker = null; }
    GF.AI.usesWorker = () => !!worker;
    GF.AI.ask = m => new Promise(res => { if (m.state) m.state = Array.from(m.state); if (!worker) return local(m, res); const id = ++seq; wait[id] = { m, res }; worker.postMessage({ id, m }); });
  }
})(typeof self !== 'undefined' ? self : globalThis);
