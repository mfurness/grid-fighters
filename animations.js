/* GRID FIGHTERS - animation system: a software pixel rasteriser, the skeleton
 * and key poses for every move, the sprite frame cache, particles and comic
 * effects. Every sprite in the game is generated here at run time. */
(function () {
  'use strict';
  const GF = window.GF, X = GF.Gfx, { clamp, lerp, BAYER } = X;
  const D2R = Math.PI / 180;

  // ================================================== pixel rasteriser ====
  // Shapes carry a surface normal, so everything is lit from the same lamp and
  // reduced to five tones per material, like hand shaded sprite work.
  const LX = -.5, LY = -.66, LZ = .56;
  class Raster {
    constructor(w, h, S, ox, oy, pal) {
      this.w = w; this.h = h; this.S = S; this.ox = ox; this.oy = oy; this.pal = pal; this.mats = []; this.mi = {};
      const n = w * h; this.mat = new Uint8Array(n); this.sh = new Uint8Array(n); this.grp = new Uint8Array(n); this.ord = new Uint16Array(n); this.o = 0; this.rot = 0; this.px = 0; this.py = 0; this.g = 1;
    }
    m(name) { let i = this.mi[name]; if (i) return i; const glow = name[0] === '$', base = this.pal[name] || (name[0] === '#' ? name : '#ff00ff'); this.mats.push({ r: X.ramp(base, glow), glow }); return this.mi[name] = this.mats.length; }
    turn(deg, px, py) { this.rot = deg * D2R; this.px = px; this.py = py; this.rc = Math.cos(this.rot); this.rs = Math.sin(this.rot); }
    T(x, y) { if (this.rot) { const a = x - this.px, b = y - this.py; x = this.px + a * this.rc - b * this.rs; y = this.py + a * this.rs + b * this.rc; } return [this.ox + x * this.S, this.oy + y * this.S]; }
    put(i, x, y, m, nx, ny, nz, bias) {
      const M = this.mats[m - 1]; let v;
      if (M.glow) v = 1.6 + nz * 2.6 + (bias || 0);
      else { const l = nx * LX + ny * LY + nz * LZ; v = 1.86 + l * 2.3 + (bias || 0); if (nx > .74 && ny < .5 && ny > -.75 && !this.noRim) { this.mat[i] = m; this.sh[i] = 5; this.grp[i] = this.g; this.ord[i] = this.o; return; } }
      v = Math.floor(v + (BAYER[(y & 3) * 4 + (x & 3)] - .5) * .42);
      this.mat[i] = m; this.sh[i] = v < 0 ? 0 : v > 4 ? 4 : v; this.grp[i] = this.g; this.ord[i] = this.o;
    }
    cap(name, x1, y1, r1, x2, y2, r2, bias) { // tapered limb
      const m = this.m(name); this.o++; const [ax, ay] = this.T(x1, y1), [bx, by] = this.T(x2, y2); r1 *= this.S; r2 *= this.S; const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1, R = Math.max(r1, r2);
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R)), xe = Math.min(this.w - 1, Math.ceil(Math.max(ax, bx) + R)), y0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), ye = Math.min(this.h - 1, Math.ceil(Math.max(ay, by) + R));
      for (let y = y0; y <= ye; y++) for (let x = x0; x <= xe; x++) { const px = x + .5 - ax, py = y + .5 - ay, t = clamp((px * dx + py * dy) / L, 0, 1), r = r1 + (r2 - r1) * t, qx = px - dx * t, qy = py - dy * t, d = qx * qx + qy * qy; if (d > r * r) continue; const nx = qx / r, ny = qy / r; this.put(y * this.w + x, x, y, m, nx, ny, Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)), bias); }
    }
    ell(name, cx, cy, rx, ry, deg, bias) {
      const m = this.m(name); this.o++; const [ax, ay] = this.T(cx, cy), a = (deg || 0) * D2R + this.rot, c = Math.cos(a), s = Math.sin(a); rx *= this.S; ry *= this.S; const R = Math.max(rx, ry);
      const x0 = Math.max(0, Math.floor(ax - R)), xe = Math.min(this.w - 1, Math.ceil(ax + R)), y0 = Math.max(0, Math.floor(ay - R)), ye = Math.min(this.h - 1, Math.ceil(ay + R));
      for (let y = y0; y <= ye; y++) for (let x = x0; x <= xe; x++) { const px = x + .5 - ax, py = y + .5 - ay, u = (px * c + py * s) / rx, v = (-px * s + py * c) / ry, d = u * u + v * v; if (d > 1) continue; const nx = u * c - v * s, ny = u * s + v * c; this.put(y * this.w + x, x, y, m, nx, ny, Math.sqrt(1 - d), bias); }
    }
    poly(name, pts, bias, flat) { // cloth and plates, shaded as a rounded surface
      const m = this.m(name); this.o++; const P = pts.map(p => this.T(p[0], p[1])); let a = 1e9, b = -1e9; for (const p of P) { a = Math.min(a, p[1]); b = Math.max(b, p[1]); }
      for (let y = Math.max(0, Math.floor(a)); y <= Math.min(this.h - 1, Math.ceil(b)); y++) { const xs = [], Y = y + .5; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const p = P[i], q = P[j]; if (p[1] > Y !== q[1] > Y) xs.push(p[0] + (Y - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); } xs.sort((p, q) => p - q);
        for (let i = 0; i + 1 < xs.length; i += 2) { const l = Math.max(0, Math.round(xs[i])), r = Math.min(this.w, Math.max(Math.round(xs[i + 1]), Math.round(xs[i]) + 1)), hw = Math.max(1, (r - l) / 2); for (let x = l; x < r; x++) { const u = flat ? 0 : (x + .5 - l - hw) / hw * .85; this.put(y * this.w + x, x, y, m, u, flat ? 0 : (y - a) / (b - a + 1) * .5 - .25, Math.sqrt(1 - u * u), bias); } } }
    }
    dot(name, x, y, w, h, shade) { // small detail, keeps the group below it
      const m = this.m(name), [ax, ay] = this.T(x, y); w = Math.max(1, Math.round((w || 1) * this.S)); h = Math.max(1, Math.round((h || 1) * this.S)); const x0 = Math.round(ax - w / 2), y0 = Math.round(ay - h / 2);
      for (let j = y0; j < y0 + h; j++) for (let i = x0; i < x0 + w; i++) if (i >= 0 && j >= 0 && i < this.w && j < this.h) { const k = j * this.w + i; this.mat[k] = m; this.sh[k] = shade == null ? 2 : shade; this.grp[k] = this.grp[k] || this.g; this.ord[k] = this.ord[k] || ++this.o; }
    }
    seg(name, x1, y1, x2, y2, th, shade) { const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) * this.S) + 1; for (let i = 0; i <= n; i++) this.dot(name, lerp(x1, x2, i / n), lerp(y1, y2, i / n), th || 1, th || 1, shade); }
    done(outline) {
      const { w, h, mat, sh, grp, ord } = this, [c, x] = X.mk(w, h), im = x.createImageData(w, h), d = im.data, O = X.rgb(outline || '#160a22');
      for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
        const k = y * w + i; let col = null; const M = mat[k];
        const nb = [i ? k - 1 : -1, i < w - 1 ? k + 1 : -1, y ? k - w : -1, y < h - 1 ? k + w : -1];
        if (!M) { for (const q of nb) if (q >= 0 && mat[q] && !(this.mats[mat[q] - 1].glow)) { col = O; break; } if (!col) for (const q of nb) if (q >= 0 && mat[q]) { col = this.mats[mat[q] - 1].r[0]; break; } if (!col) continue; }
        else {
          const R = this.mats[M - 1]; let s = sh[k], edge = 0; if (!R.glow) for (const q of nb) if (q >= 0 && mat[q] && ord[q] > ord[k]) { if (grp[q] !== grp[k]) { edge = 2; break; } if (mat[q] === M || this.mats[mat[q] - 1].glow) edge = Math.max(edge, 0); else edge = 1; }
          col = edge === 2 ? X.mix(R.r[0], O, .55) : R.r[edge === 1 ? Math.max(0, s === 5 ? 2 : s - 1) : s];
        }
        d[k * 4] = col[0]; d[k * 4 + 1] = col[1]; d[k * 4 + 2] = col[2]; d[k * 4 + 3] = 255;
      }
      x.putImageData(im, 0, 0); return c;
    }
  }

  // ================================================== skeleton ============
  // Angles in degrees, distances in model units, y grows downwards, feet at 0.
  function ik(ax, ay, bx, by, l1, l2, bend) {
    let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || .01; const mx = l1 + l2 - .3; if (d > mx) { bx = ax + dx / d * mx; by = ay + dy / d * mx; d = mx; } const mn = Math.abs(l1 - l2) + 1; if (d < mn) { bx = ax + dx / d * mn; by = ay + dy / d * mn; d = mn; }
    const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), b = Math.atan2(by - ay, bx - ax) + a * bend; return [ax + Math.cos(b) * l1, ay + Math.sin(b) * l1, bx, by];
  }
  function skeleton(p, B) {
    const J = {}, l = p.l * D2R, H = J.hip = [p.h[0], p.h[1] * B.leg / 25]; const R = (x, y) => [H[0] + x * Math.cos(l) - y * Math.sin(l), H[1] + x * Math.sin(l) + y * Math.cos(l)];
    J.R = R; J.neck = R(0, -B.tor); J.shN = R(-B.sw * .8, -B.tor + 5); J.shF = R(B.sw * .85, -B.tor + 4.5); J.waist = R(0, -8); J.chest = R(1, -B.tor + 9);
    const nk = J.neck, a = B.arm; const E = (s, h, b) => ik(s[0], s[1], nk[0] + h[0] * a / 18, nk[1] + h[1] * a / 18, a, a, b);
    J.aN = E(J.shN, p.n, p.nb || 1); J.aF = E(J.shF, p.f, p.fb || 1);
    const hn = R(-B.hw, 1), hf = R(B.hw * .8, 1); J.hN = hn; J.hF = hf; J.lN = ik(hn[0], hn[1], p.N[0], p.N[1] - 4, B.leg, B.leg, -1); J.lF = ik(hf[0], hf[1], p.F[0], p.F[1] - 4, B.leg, B.leg, -1);
    J.head = [nk[0] + (p.hx || 0) + Math.sin((p.t + p.l * .4) * D2R) * 9 + 2, nk[1] - 9 + (p.hy || 0)]; J.tilt = p.t; return J;
  }

  // ================================================== key poses ===========
  // n/f near and far hand (relative to the neck), N/F near and far foot
  const P = (o) => Object.assign({ h: [0, -46], l: 8, n: [8, 9], f: [23, 9], N: [-17, 0, 0], F: [17, 0, 0], t: 0, r: 0, e: 'n', c: 0, w: 0 }, o);
  const NUM = (a, b, t) => { const o = {}; for (const k in b) { const x = a[k], y = b[k]; o[k] = Array.isArray(y) ? y.map((v, i) => lerp((x || y)[i] == null ? v : (x || y)[i], v, t)) : typeof y === 'number' ? lerp(x == null ? y : x, y, t) : t < .5 && x != null ? x : y; } return o; };
  const ease = { o: t => 1 - (1 - t) * (1 - t), i: t => t * t, l: t => t, s: t => t * t * (3 - 2 * t) };
  // turn [[pose, frames, ease], ...] into a list of frames
  function frames(keys, loop) { const out = []; let prev = loop ? keys[keys.length - 1][0] : keys[0][0]; for (const [p, n, e] of keys) { for (let i = 1; i <= n; i++) out.push(NUM(prev, p, ease[e || 's'](i / n))); prev = p; } return out; }
  const MOVES = {
    jab: g => [[g, 1], [P({ h: [-5, -44], l: -6, n: [-14, 8], f: [18, 4], e: 'a', c: .4 }), 2, 'o'], [P({ h: [13, -44], l: 20, n: [44, 5], f: [2, 10], N: [-22, 0, 0], F: [28, 0, 0], e: 'a', c: 1, t: 6 }), 1, 'i'], [P({ h: [15, -44], l: 22, n: [46, 4], f: [0, 11], N: [-21, 0, 0], F: [29, 0, 0], e: 'a', c: .8, t: 6 }), 2], [g, 3]],
    upper: g => [[g, 1], [P({ h: [2, -34], l: 26, n: [0, 30], f: [20, 6], e: 'a', c: .5 }), 2, 'o'], [P({ h: [12, -56], l: -10, n: [18, -34], f: [4, 14], N: [-4, -6, 30], F: [22, -10, 10], e: 'a', c: 1, t: -14 }), 1, 'i'], [P({ h: [13, -60], l: -14, n: [14, -36], f: [0, 16], N: [-6, -14, 40], F: [20, -20, 20], e: 'a', c: .8, t: -16 }), 2], [g, 3]],
    kick: g => [[g, 1], [P({ h: [2, -46], l: -8, n: [-10, 10], f: [14, 8], N: [6, -26, -10], F: [8, 0, 0], e: 'a', c: .4 }), 2, 'o'], [P({ h: [8, -49], l: -30, n: [-22, 16], f: [10, 4], N: [58, -66, -70], F: [6, 0, 0], e: 'a', c: 1, t: 16 }), 1, 'i'], [P({ h: [9, -49], l: -32, n: [-24, 17], f: [9, 5], N: [60, -62, -60], F: [6, 0, 0], e: 'a', c: .8, t: 18 }), 2], [g, 3]],
    slash: g => [[g, 1], [P({ h: [-4, -44], l: -14, n: [-14, -28], f: [18, 6], e: 'a', c: .3, w: -120 }), 2, 'o'], [P({ h: [14, -42], l: 24, n: [36, 10], f: [-4, 14], N: [-24, 0, 0], F: [29, 0, 0], e: 'a', c: 1, w: 25 }), 1, 'i'], [P({ h: [16, -41], l: 28, n: [28, 28], f: [-6, 14], N: [-23, 0, 0], F: [30, 0, 0], e: 'a', c: .7, w: 70 }), 2], [g, 3]],
    palm: g => [[g, 1], [P({ h: [-6, -42], l: -8, n: [-10, 18], f: [-4, 16], e: 'a', c: .5 }), 2, 'o'], [P({ h: [10, -43], l: 14, n: [36, 6], f: [38, 9], N: [-24, 0, 0], F: [26, 0, 0], e: 'a', c: 1 }), 1, 'i'], [P({ h: [11, -43], l: 15, n: [37, 5], f: [39, 8], N: [-24, 0, 0], F: [26, 0, 0], e: 'a', c: 1 }), 2], [g, 3]],
    hook: g => [[g, 1], [P({ h: [-6, -43], l: -16, n: [-26, 2], f: [20, 8], e: 'a', c: .5 }), 2, 'o'], [P({ h: [14, -43], l: 20, n: [38, -6], f: [-2, 12], N: [-20, 0, 0], F: [30, 0, 0], e: 'a', c: 1, t: 8 }), 1, 'i'], [P({ h: [16, -42], l: 26, n: [34, 6], f: [-4, 12], N: [-19, 0, 0], F: [31, 0, 0], e: 'a', c: .8, t: 8 }), 2], [g, 3]],
    claw: g => [[g, 1], [P({ h: [-6, -40], l: 6, n: [-8, -26], f: [-2, -22], e: 'a', c: .4 }), 2, 'o'], [P({ h: [16, -40], l: 34, n: [38, 14], f: [36, 4], N: [-22, 0, 0], F: [30, 0, 0], e: 'a', c: 1, t: 4 }), 1, 'i'], [P({ h: [17, -39], l: 36, n: [30, 26], f: [34, 18], N: [-22, 0, 0], F: [30, 0, 0], e: 'a', c: .8 }), 2], [g, 3]],
    slam: g => [[g, 1], [P({ h: [-2, -52], l: -12, n: [2, -38], f: [12, -38], e: 'a', c: .6, N: [-15, -6, 20], F: [16, -8, 0] }), 3, 'o'], [P({ h: [12, -34], l: 38, n: [30, 30], f: [34, 28], N: [-22, 0, 0], F: [26, 0, 0], e: 'a', c: 1 }), 1, 'i'], [P({ h: [12, -34], l: 38, n: [30, 30], f: [34, 28], N: [-22, 0, 0], F: [26, 0, 0], e: 'a', c: .9 }), 3], [g, 3]],
    raise: g => [[g, 1], [P({ h: [0, -40], l: 12, n: [0, 22], f: [14, 24], e: 'a', c: .4 }), 2, 'o'], [P({ h: [0, -49], l: -8, n: [-6, -34], f: [20, -32], e: 'a', c: 1, t: -10 }), 2, 'i'], [P({ h: [0, -50], l: -9, n: [-7, -35], f: [21, -33], e: 'a', c: 1, t: -10 }), 4], [g, 3]]
  };
  const WINS = {
    fist: [P({ h: [0, -48], l: -4, n: [0, 26], f: [14, -34], N: [-13, 0, 0], F: [14, 0, 0], e: 'w', t: -6 }), P({ h: [0, -50], l: -6, n: [0, 24], f: [15, -37], N: [-13, 0, 0], F: [14, 0, 0], e: 'a', t: -10 })],
    arms: [P({ h: [0, -49], l: 0, n: [14, 13], f: [2, 14], N: [-12, 0, 0], F: [12, 0, 0], e: 'w', t: 0 }), P({ h: [0, -48], l: 2, n: [14, 14], f: [2, 15], N: [-12, 0, 0], F: [12, 0, 0], e: 'w', t: 5 })],
    both: [P({ h: [0, -46], l: 0, n: [-16, -26], f: [22, -26], N: [-15, 0, 0], F: [16, 0, 0], e: 'a', t: -4 }), P({ h: [0, -52], l: -4, n: [-14, -34], f: [20, -34], N: [-14, -4, 14], F: [15, -4, 14], e: 'a', t: -8 })],
    flex: [P({ h: [0, -48], l: 0, n: [-24, -12], f: [30, -12], N: [-16, 0, 0], F: [17, 0, 0], e: 'w', nb: 1, fb: -1 }), P({ h: [0, -49], l: -3, n: [-18, -18], f: [24, -18], N: [-16, 0, 0], F: [17, 0, 0], e: 'a', nb: 1, fb: -1 })],
    pose: [P({ h: [0, -48], l: -10, n: [-2, 28], f: [22, -10], N: [-10, 0, 0], F: [18, 0, 0], e: 'w', t: 6 }), P({ h: [1, -47], l: -12, n: [-3, 28], f: [23, -13], N: [-10, 0, 0], F: [18, 0, 0], e: 'w', t: 9 })],
    howl: [P({ h: [0, -38], l: 26, n: [12, 32], f: [24, 30], e: 'n', t: 0 }), P({ h: [0, -46], l: -14, n: [-22, 14], f: [26, 12], e: 'a', t: -26 })]
  };
  const HURT = [[P({ h: [-9, -44], l: -24, n: [12, 0], f: [24, 2], N: [-21, 0, 0], F: [12, 0, 0], e: 'h', t: -22 }), 1, 'o'], [P({ h: [-13, -43], l: -28, n: [6, 14], f: [20, 12], N: [-23, 0, 0], F: [10, 0, 0], e: 'h', t: -26 }), 2, 'o']];
  const FALL = [[P({ h: [-6, -48], l: -30, n: [10, -6], f: [20, -12], N: [-16, 0, 0], F: [16, -8, -20], e: 'k', t: -28 }), 2, 'o'], [P({ h: [-14, -56], l: -30, n: [-10, -20], f: [22, -22], N: [4, -26, -30], F: [22, -34, -40], e: 'k', r: -40, t: -24 }), 3, 'o'], [P({ h: [-22, -14], l: -6, n: [-14, -14], f: [20, -10], N: [2, -14, -30], F: [18, -10, -30], e: 'k', r: -84, t: -10 }), 3, 'i'], [P({ h: [-22, -19], l: -6, n: [-16, -6], f: [18, -4], N: [4, -10, -20], F: [22, -20, -30], e: 'k', r: -86, t: -6 }), 1, 'o'], [P({ h: [-20, -12], l: -4, n: [-14, 4], f: [14, 12], N: [-25, 36, 0], F: [-14, 32, 0], e: 'k', r: -88, t: 0 }), 2, 'i']];

  // every animation for one fighter: {name: {f:[poses], fps, loop}}
  const sets = {};
  function setFor(def) {
    if (sets[def.id]) return sets[def.id]; const g = P(def.stance), b = NUM(g, P(Object.assign({}, def.stance, { h: [g.h[0] + .6, g.h[1] + 2.2], n: [g.n[0] - 1, g.n[1] + 1.6], f: [g.f[0] - 1, g.f[1] - 1.2], t: g.t + 2 })), 1), w = WINS[def.win];
    const tense = P(Object.assign({}, def.stance, { h: [g.h[0] - 5, g.h[1] + 5], l: g.l + 5, n: [g.n[0] + 2, g.n[1] - 3], f: [g.f[0] - 3, g.f[1] - 4], e: 'h' }));
    const S = { idle: { f: frames([[b, 4], [g, 4]], true), fps: 8, loop: 1 }, danger: { f: frames([[tense, 2], [NUM(tense, g, .3), 2]], true), fps: 11, loop: 1 }, hurt: { f: frames(HURT).concat(frames([[HURT[1][0], 1], [g, 3]])), fps: 13 }, win: { f: frames([[w[1], 4], [w[0], 4]], true), fps: 8, loop: 1 }, defeat: { f: frames(FALL), fps: 12 } };
    def.attacks.forEach((a, i) => S['attack' + (i + 1)] = { f: frames(MOVES[a](g)), fps: 16 }); S.special = { f: frames(MOVES[def.special](g)), fps: 13 };
    S.intro = { f: frames([[w[0], 1], [w[1], 3], [w[1], 2], [g, 4]]), fps: 9 }; return sets[def.id] = S;
  }

  // ================================================== sprite cache ========
  const FW = 184, FH = 156, OX = 82, OY = 146, cache = new Map(), whites = new Map();
  function bake(def, cos, anim, i, S) {
    const pose = setFor(def)[anim].f[i], pal = GF.Characters.palette(def, cos), r = new Raster(Math.ceil(FW * S), Math.ceil(FH * S), S, OX * S, OY * S, pal), J = skeleton(pose, def.body);
    if (pose.r) r.turn(pose.r, J.hip[0], J.hip[1]); GF.Characters.draw(r, def, J, pose, i / setFor(def)[anim].f.length, S); return r.done(def.outline);
  }
  function frame(def, cos, anim, i, S) { S = S || 1; const k = def.id + cos + anim + i + '@' + S; let c = cache.get(k); if (!c) { c = bake(def, cos, anim, i, S); if (cache.size > 900) { const f = cache.keys().next().value; cache.delete(f); whites.delete(f); } cache.set(k, c); } return c; }
  function white(def, cos, anim, i, S, col) { const k = def.id + cos + anim + i + '@' + (S || 1) + (col || ''); let c = whites.get(k); if (!c) whites.set(k, c = X.silhouette(frame(def, cos, anim, i, S), col || '#ffffff')); if (whites.size > 300) whites.delete(whites.keys().next().value); return c; }
  // list of thunks that pre-render a fighter while the VS screen is showing
  function preload(def, cos, S) { const L = [], set = setFor(def); for (const a of ['idle', 'attack1', 'attack2', 'hurt', 'special', 'danger', 'win', 'defeat', 'intro']) set[a].f.forEach((_, i) => L.push(() => frame(def, cos, a, i, S))); return L; }
  const ports = new Map();
  function portrait(def, cos, expr, i, sz) { // framed head and shoulders, drawn at high detail
    const k = [def.id, cos, expr, i, sz].join(); let c = ports.get(k); if (c) return c; const B = def.body, S = sz / 34 * (def.port || 1), pose = P({ l: 4, n: [-4, 34], f: [16, 34], e: expr, t: [0, 1.5, 3, 1.5][i & 3], h: [0, -46 + [0, .4, .8, .4][i & 3]] }), J = skeleton(pose, B), r = new Raster(sz, sz, S, sz * .47 - J.head[0] * S, sz * .5 - J.head[1] * S, GF.Characters.palette(def, cos));
    r.port = true; r.blink = expr === 'b'; if (expr === 'b') pose.e = 'n'; GF.Characters.draw(r, def, J, pose, (i & 3) / 4, S); c = r.done(def.outline); ports.set(k, c); return c;
  }

  class Sprite { // an animated fighter on stage
    constructor(def, cos, flip) { this.def = def; this.cos = cos; this.flip = flip; this.set = setFor(def); this.base = 'idle'; this.a = 'idle'; this.t = Math.random(); this.x = 0; this.y = 0; this.ox = 0; this.flash = 0; this.shake = 0; this.trail = []; this.alpha = 1; }
    play(a, base) { if (base) this.base = base; this.a = a; this.t = 0; }
    rest(b) { this.base = b; if (this.set[this.a].loop) this.a = b; }
    get idx() { const s = this.set[this.a], i = Math.floor(this.t * s.fps); return s.loop ? i % s.f.length : Math.min(i, s.f.length - 1); }
    get over() { const s = this.set[this.a]; return !s.loop && this.t * s.fps >= s.f.length; }
    update(dt) { this.t += dt; if (this.over && this.a !== 'defeat') { this.a = this.base; this.t = 0; } this.flash = Math.max(0, this.flash - dt * 6); this.shake = Math.max(0, this.shake - dt * 3); }
    draw(ctx, S, tint) {
      S = S || 1; const i = this.idx, c = frame(this.def, this.cos, this.a, i, S), fl = this.def.floats ? Math.sin(performance.now() / 420) * 2.5 : 0, jx = this.shake ? (Math.random() - .5) * 6 * this.shake : 0, x = Math.round(this.x + this.ox + jx), y = Math.round(this.y + (this.a === 'defeat' ? 0 : fl));
      ctx.save(); ctx.globalAlpha *= this.alpha; ctx.translate(x, y); if (this.flip) ctx.scale(-1, 1); ctx.drawImage(c, -OX * S, -OY * S);
      if (this.flash > .05) { ctx.globalAlpha *= Math.min(1, this.flash); ctx.drawImage(white(this.def, this.cos, this.a, i, S), -OX * S, -OY * S); } else if (tint) { ctx.globalAlpha *= tint[1]; ctx.drawImage(white(this.def, this.cos, this.a, i, S, tint[0]), -OX * S, -OY * S); }
      ctx.restore();
    }
    shadow(ctx, S) { S = S || 1; const w = this.a === 'defeat' && this.idx > 6 ? 46 : 27; ctx.save(); ctx.globalAlpha = .45 * this.alpha; ctx.fillStyle = '#05020c'; for (let j = -3; j <= 3; j++) { const q = Math.round(Math.sqrt(1 - j * j / 12) * w * S); ctx.fillRect(Math.round(this.x + this.ox * .6) - q, Math.round(this.y + j * S), q * 2, Math.ceil(S)); } ctx.restore(); }
  }

  // ================================================== particles ===========
  class FX {
    constructor() { this.p = []; this.words = []; this.rings = []; this.bolts = []; this.shake = 0; this.flash = 0; this.flashCol = '#fff'; this.sx = this.sy = 0; }
    get calm() { return GF.Save && GF.Save.data.settings.reducedMotion; }
    add(o) { if (this.p.length < (this.calm ? 90 : 520)) this.p.push(Object.assign({ vx: 0, vy: 0, g: 0, life: .6, t: 0, s: 2, col: '#fff', k: 'sq', dr: 0 }, o)); }
    quake(v) { if (!this.calm && GF.Save.data.settings.shake) this.shake = Math.max(this.shake, v); }
    blink(col, a) { if (this.calm || !GF.Save.data.settings.flashes) a *= .15; this.flash = Math.max(this.flash, a); this.flashCol = col; }
    sparks(x, y, n, cols, sp, o) { if (this.calm) n = Math.ceil(n / 4); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = (sp || 120) * (.3 + Math.random()); this.add(Object.assign({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, g: 260, life: .3 + Math.random() * .5, s: 1 + (Math.random() * 3 | 0), col: cols[Math.random() * cols.length | 0], k: 'spark' }, o)); } }
    ring(x, y, r, col, life) { this.rings.push({ x, y, r, col, t: 0, life: life || .4 }); }
    word(s, x, y, style, big) { this.words.push({ s, x, y, style, t: 0, big, rot: Math.random() * 3, life: .75 }); if (this.words.length > 5) this.words.shift(); }
    bolt(x0, y0, x1, y1, col, life) { this.bolts.push({ x0, y0, x1, y1, col, t: 0, life: life || .25 }); }
    element(kind, x, y, n) { // signature particles for each fighter
      if (this.calm) n = Math.ceil(n / 4); const R = Math.random;
      for (let i = 0; i < n; i++) { const a = R() * 6.283, v = 30 + R() * 110, bx = { x: x + (R() - .5) * 14, y: y + (R() - .5) * 14, vx: Math.cos(a) * v, vy: Math.sin(a) * v };
        if (kind === 'fire') this.add(Object.assign(bx, { g: -190, life: .35 + R() * .5, s: 3 + R() * 4, k: 'fire' }));
        else if (kind === 'ice') this.add(Object.assign(bx, { g: 200, life: .5 + R() * .5, s: 2 + R() * 4, k: 'shard', col: ['#fff', '#b8f2ff', '#5cc8ff'][i % 3], a }));
        else if (kind === 'volt') this.add(Object.assign(bx, { vx: bx.vx * 1.7, vy: bx.vy * 1.7, life: .15 + R() * .3, s: 2, k: 'zap', col: ['#fff', '#fff27a', '#ffd000'][i % 3] }));
        else if (kind === 'shadow') this.add(Object.assign(bx, { g: -40, life: .5 + R() * .6, s: 4 + R() * 6, k: 'smoke', col: ['#2a1248', '#5a24a0', '#c23cff'][i % 3], dr: 2 }));
        else if (kind === 'steel') this.add(Object.assign(bx, { g: 420, vx: bx.vx * 1.5, life: .4 + R() * .4, s: 2 + R() * 4, k: 'rock', col: ['#ffd98a', '#c9a06a', '#7f93c4', '#fff'][i % 4] }));
        else if (kind === 'neon') this.add(Object.assign(bx, { vx: Math.round(Math.cos(a)) * v * 1.5, vy: Math.round(Math.sin(a)) * v * 1.5, life: .3 + R() * .4, s: 2 + R() * 3, col: ['#ff3cc8', '#3cf5ff', '#fff'][i % 3] }));
        else if (kind === 'toxic') this.add(Object.assign(bx, { g: 260, vy: bx.vy - 50, life: .5 + R() * .5, s: 2 + R() * 4, k: 'blob', col: ['#9dff3c', '#3fc22c', '#e8ff8a', '#a040d8'][i % 4] }));
        else if (kind === 'ghost') this.add(Object.assign(bx, { g: -70, life: .6 + R() * .7, s: 3 + R() * 5, k: 'wisp', col: ['#d8fff0', '#7ef0d0', '#3aa8c0'][i % 3], ph: R() * 6 }));
        else this.add(Object.assign(bx, { g: -30, vx: -bx.vx, life: .4 + R() * .6, s: 3 + R() * 5, k: 'smoke', col: ['#ff2a3c', '#200410', '#ffc23c'][i % 3], dr: 2 })); }
    }
    update(dt) {
      for (let i = this.p.length - 1; i >= 0; i--) { const p = this.p[i]; p.t += dt; if (p.t >= p.life) { this.p[i] = this.p[this.p.length - 1]; this.p.pop(); continue; } p.vy += p.g * dt; const d = 1 - (p.dr || 0) * dt; p.vx *= d; p.x += p.vx * dt; p.y += p.vy * dt; }
      for (const L of ['words', 'rings', 'bolts']) this[L] = this[L].filter(o => (o.t += dt) < o.life);
      this.shake = Math.max(0, this.shake - dt * 26 * (.4 + this.shake * .06)); this.flash = Math.max(0, this.flash - dt * 3.4); const q = Math.min(this.shake, 14); this.sx = q ? Math.round((Math.random() - .5) * q) : 0; this.sy = q ? Math.round((Math.random() - .5) * q) : 0;
    }
    draw(ctx) {
      for (const p of this.p) { const k = 1 - p.t / p.life, x = Math.round(p.x), y = Math.round(p.y); let s = Math.max(1, Math.round(p.s)); ctx.fillStyle = p.col;
        if (p.k === 'fire') { ctx.fillStyle = k > .75 ? '#fff6c0' : k > .5 ? '#ffc83c' : k > .28 ? '#ff6a1c' : '#a01c24'; s = Math.max(1, Math.round(p.s * (k + .25))); ctx.fillRect(x - (s >> 1), y - (s >> 1), s, s); if (s > 2) ctx.fillRect(x - (s >> 2), y - s, Math.max(1, s >> 1), s); }
        else if (p.k === 'spark') { const m = 1 + (k * 2 | 0); ctx.fillRect(x, y, s, 1); ctx.fillRect(Math.round(p.x - p.vx * .018 * m), Math.round(p.y - p.vy * .018 * m), 1, 1); ctx.fillRect(Math.round(p.x - p.vx * .009 * m), Math.round(p.y - p.vy * .009 * m), 1, 1); }
        else if (p.k === 'shard') { for (let j = 0; j < s; j++) ctx.fillRect(x + (j >> 1), y + j, Math.max(1, s - j >> 1), 1); ctx.fillStyle = '#fff'; ctx.fillRect(x, y, 1, 1); }
        else if (p.k === 'zap') { let a = p.x, b = p.y; for (let j = 0; j < 4; j++) { const c = a - p.vx * .012 + (Math.random() - .5) * 5, d = b - p.vy * .012 + (Math.random() - .5) * 5; X.line(ctx, a, b, c, d, p.col); a = c; b = d; } }
        else if (p.k === 'smoke') { ctx.globalAlpha = Math.min(1, k * 1.4) * .8; X.disc(ctx, x, y, s * (1.3 - k * .6), p.col); ctx.globalAlpha = 1; }
        else if (p.k === 'blob') { X.disc(ctx, x, y, Math.max(1, s * k * .8), p.col); }
        else if (p.k === 'wisp') { ctx.globalAlpha = k * .85; const q = Math.sin(p.t * 9 + p.ph) * 4; X.disc(ctx, x + q, y, s * .7 * (k + .3), p.col); ctx.fillRect(Math.round(x + q * .5), y + s, 1, s); ctx.globalAlpha = 1; }
        else if (p.k === 'rock') { ctx.fillRect(x, y, s, s); ctx.fillStyle = '#0006'; ctx.fillRect(x, y + s - 1, s, 1); }
        else if (p.k === 'conf') { ctx.fillRect(x, y, Math.max(1, Math.abs(Math.round(Math.cos(p.t * 9 + p.s) * 3))), 3); }
        else ctx.fillRect(x, y, s, s); }
      for (const r of this.rings) { const k = r.t / r.life, R = r.r * (1 - (1 - k) * (1 - k)), n = Math.max(16, R | 0); ctx.fillStyle = r.col; ctx.globalAlpha = 1 - k; const th = Math.max(1, Math.round(4 * (1 - k))); for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n; ctx.fillRect(Math.round(r.x + Math.cos(a) * R), Math.round(r.y + Math.sin(a) * R * .75), th, th); } ctx.globalAlpha = 1; }
      for (const b of this.bolts) FX.lightning(ctx, b.x0, b.y0, b.x1, b.y1, b.col, 1 - b.t / b.life);
    }
    drawWords(ctx) { for (const w of this.words) { const k = w.t / w.life, z = k < .16 ? .4 + k / .16 * .8 : k < .26 ? 1.2 - (k - .16) * 2 : 1; if (k > .8 && Math.floor(k * 40) & 1) continue; const st = X.STYLES[w.style], sp = X.bigSprite(w.s, w.big ? 2 : 1, w.style, { slant: .15 }), r = (sp.width * .62 + 8) * z; X.burst(ctx, w.x, w.y, r + 4, '#12061f', 11, w.rot); X.burst(ctx, w.x, w.y, r, st[3], 11, w.rot); X.burst(ctx, w.x, w.y, r * .82, st[1], 11, w.rot + .2); ctx.drawImage(sp, Math.round(w.x - sp.width * z / 2), Math.round(w.y - sp.height * z / 2), Math.round(sp.width * z), Math.round(sp.height * z)); } }
    overlay(ctx, w, h) { if (this.flash > .02) { ctx.globalAlpha = Math.min(.85, this.flash); ctx.fillStyle = this.flashCol; ctx.fillRect(-20, -20, w + 40, h + 40); ctx.globalAlpha = 1; } }
    static lightning(ctx, x0, y0, x1, y1, col, a) { const n = Math.max(4, Math.hypot(x1 - x0, y1 - y0) / 14 | 0); let px = x0, py = y0; ctx.globalAlpha = clamp(a, 0, 1); const pts = [[x0, y0]]; for (let i = 1; i <= n; i++) { const k = i / n, j = i === n ? 0 : 9; pts.push([lerp(x0, x1, k) + (Math.random() - .5) * j * 2, lerp(y0, y1, k) + (Math.random() - .5) * j]); } for (const [c, t] of [[col, 3], ['#ffffff', 1]]) { px = x0; py = y0; for (const q of pts) { X.line(ctx, px, py, q[0], q[1], c, t); px = q[0]; py = q[1]; } } ctx.globalAlpha = 1; }
  }
  GF.Anim = { Raster, skeleton, P, setFor, frame, portrait, preload, Sprite, FX, OX, OY, FW, FH, cacheSize: () => cache.size };
})();
