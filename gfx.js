/* GRID FIGHTERS - pixel graphics toolkit: colour ramps, dithering, the pixel
 * font, chunky arcade title lettering and small drawing helpers. */
(function () {
  'use strict';
  const GF = window.GF = window.GF || {};
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x]; };
  const rgb = h => { if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3]; const n = parseInt(h.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
  const hex = c => '#' + ((1 << 24) + (c[0] << 16) + (c[1] << 8) + (c[2] | 0)).toString(16).slice(1);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (a, b, t) => { const A = typeof a === 'string' ? rgb(a) : a, B = typeof b === 'string' ? rgb(b) : b; return [0, 1, 2].map(i => Math.round(lerp(A[i], B[i], t))); };
  const mixh = (a, b, t) => hex(mix(a, b, t));
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);
  // five tones from shadow to highlight, shadows lean cool, highlights lean warm
  function ramp(base, glow) {
    const b = rgb(base);
    if (glow) return [mix(b, [60, 0, 20], .45), mix(b, [60, 0, 20], .18), b, mix(b, [255, 255, 255], .4), [255, 255, 250], [255, 255, 255]];
    const L = (b[0] * .3 + b[1] * .59 + b[2] * .11) / 255, k = .45 + L * .75; // dark cloth keeps deep highlights
    const sat = (c, f) => { const g = (c[0] + c[1] + c[2]) / 3; return c.map(v => clamp(Math.round(g + (v - g) * f), 0, 255)); }, B = sat(b, 1.12);
    return [mix(B, [18, 4, 52], .7), mix(B, [36, 8, 72], .4), B, sat(mix(B, [255, 226, 170], .3 * k), 1.15), mix(B, [255, 250, 225], .62 * k), mix(B, [190, 225, 255], .5 * k + .1)];
  }

  // ------------------------------------------------------------- pixel font
  const F = { A: 'ehhvhhh', B: 'uhhuhhu', C: 'ehggghe', D: 'u99999u', E: 'vgguggv', F: 'vgguggg', G: 'ehgnhhf', H: 'hhhvhhh', I: 'e44444e', J: '72222ic', K: 'hikokih', L: 'ggggggv', M: 'hrllhhh', N: 'hhpljhh', O: 'ehhhhhe', P: 'uhhuggg', Q: 'ehhhlid', R: 'uhhukih', S: 'fgge11u', T: 'v444444', U: 'hhhhhhe', V: 'hhhhha4', W: 'hhhllla', X: 'hha4ahh', Y: 'hhha444', Z: 'v1248gv',
    0: 'ehjlphe', 1: '4c4444e', 2: 'eh1248v', 3: 'v2421he', 4: '26aiv22', 5: 'vgu11he', 6: '68guhhe', 7: 'v124888', 8: 'ehhehhe', 9: 'ehhf12c',
    '.': '00000cc', ',': '0000c48', '!': '4444404', '?': 'eh12404', ':': '0cc0cc0', ';': '0cc0c48', "'": '4480000', '"': 'aa00000', '-': '000e000', '+': '044v440', '/': '01248g0', '(': '2488842', ')': '8422248', '%': 'op248j3', '&': 'cik8lid', '*': '04lel40', '#': 'aavavaa', '=': '00v0v00', '>': 'g84248g', '<': '248g842', '[': 'e88888e', ']': 'e22222e', '_': '000000v', '@': 'ehnlnge',
    '^': '4ev4444', '~': '4444ve4', '{': '048v840', '}': '042v240', '|': '4444444', '`': '0avve40', '\\': '44veeah', '\u00b7': '000c000' };
  const G = {}; for (const k in F) {
    const rows = [...F[k]].map(c => parseInt(c, 32)); let l = 5, r = -1;
    for (const v of rows) for (let x = 0; x < 5; x++) if (v >> 4 - x & 1) { l = Math.min(l, x); r = Math.max(r, x); }
    if (k >= '0' && k <= '9') { l = 0; r = 4; }
    G[k] = { rows, l, w: r - l + 1 };
  }
  // Taller letters for phones: the same alphabet stretched to 6 x 9, about a third larger
  const G9 = {}; for (const k in G) {
    const g = G[k], wide = g.w === 5 && !/[TIY1]/.test(k), dot = /[.:;,]/.test(k), order = dot ? [0, 0, 1, 2, 3, 4, 5, 5, 6] : [0, 1, 1, 2, 3, 4, 5, 5, 6];
    if (dot) order.splice(0, 9, 0, 0, 0, 1, 2, 3, 4, 5, 6);
    const rows = order.map(i => { const v = g.rows[i]; return wide ? (v >> 2 << 3) | (v >> 2 & 1) << 2 | v & 3 : v; });
    G9[k] = { rows, l: g.l, w: wide ? 6 : g.w, n: wide ? 6 : 5 };
  }
  const tall = sc => GF.Gfx.tall && (sc || 1) === 1;
  const norm = s => String(s).toUpperCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, '-').replace(/\u00e9|\u00c9/g, 'E');
  const chW = (c, t) => c === ' ' ? t ? 4 : 3 : t ? (G9[c] || G9['?']).w : (G[c] || G['?']).w;
  function textW(s, sc, t) { s = norm(s); if (t == null) t = tall(sc); let w = 0; for (const c of s) w += chW(c, t) + 1; return Math.max(0, w - 1) * (sc || 1); }
  const atlas = {};
  function glyph(c, col, t) {
    const k = c + col + (t ? '|9' : ''); if (atlas[k]) return atlas[k]; const F = t ? G9 : G, g = F[c] || F['?'], n = g.n || 5, [cv, x] = mk(g.w, t ? 9 : 7); x.fillStyle = col;
    g.rows.forEach((v, y) => { for (let i = 0; i < g.w; i++) if (v >> n - 1 - i - g.l & 1) x.fillRect(i, y, 1, 1); }); return atlas[k] = cv;
  }
  /* o: {color, align:'l|c|r', shadow, scale} */
  function text(ctx, s, x, y, o) {
    o = o || {}; s = norm(s); const sc = o.scale || 1, t = o.t === 0 ? false : tall(sc), w = textW(s, sc, t); if (t) y -= 1; x = Math.round(o.align === 'c' ? x - w / 2 : o.align === 'r' ? x - w : x); y = Math.round(y);
    const run = (col, dx, dy) => { let X = x + dx; for (const c of s) { if (c !== ' ') { const g = glyph(c, col, t); ctx.drawImage(g, X, y + dy, g.width * sc, g.height * sc); } X += (chW(c, t) + 1) * sc; } };
    if (o.shadow !== 0) run(o.shadow || '#0a0618', sc, sc); run(o.color || '#fff', 0, 0); return w;
  }
  function wrap(s, w) {
    const out = []; for (const para of String(s).split('\n')) { let l = ''; for (const wd of para.split(' ')) { const t = l ? l + ' ' + wd : wd; if (textW(t) > w && l) { out.push(l); l = wd; } else l = t; } out.push(l); } return out;
  }
  function para(ctx, s, x, y, w, o) { o = o || {}; const L = wrap(s, w), lh = GF.Gfx.tall ? Math.max(10, o.lh || 10) + 2 : o.lh || 10; L.forEach((l, i) => text(ctx, l, o.align === 'c' ? x + w / 2 : x, y + i * lh, o)); return L.length * lh; }

  // -------------------------------------------------- big arcade lettering
  function epx(b, w, h) { // smooth pixel doubling
    const o = new Uint8Array(w * h * 4), g = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 0 : b[y * w + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = g(x, y), A = g(x, y - 1), B = g(x + 1, y), C = g(x - 1, y), D = g(x, y + 1); let a = p, c = p, d = p, e = p;
      if (C === A && C !== D && A !== B) a = A; if (A === B && A !== C && B !== D) c = B; if (D === C && D !== B && C !== A) d = C; if (B === D && B !== A && D !== C) e = D;
      const i = y * 2 * w * 2 + x * 2; o[i] = a; o[i + 1] = c; o[i + w * 2] = d; o[i + w * 2 + 1] = e;
    }
    return o;
  }
  const STYLES = {
    fire: ['#fff7c2', '#ffd23e', '#ff8a1e', '#e8321c', '#8c0f2a'], ice: ['#ffffff', '#c8f6ff', '#62d2ff', '#2a7de0', '#1c2f8c'], gold: ['#fffbe0', '#ffe27a', '#f0b02c', '#b86a14', '#6a2c10'],
    steel: ['#ffffff', '#d6def0', '#93a3c8', '#54618f', '#2a2f58'], danger: ['#ffe0e0', '#ff8080', '#ff2a3c', '#b80b30', '#4a0420'], toxic: ['#f6ffd0', '#c6ff5a', '#5fd82a', '#1f8c36', '#0c4030'],
    neon: ['#fff0ff', '#ff9af0', '#ff3cc8', '#a01ae0', '#3c0f8a'], white: ['#fff', '#fff', '#eef', '#ccd', '#99b'], ghost: ['#fff', '#d8fff0', '#8ef0d0', '#3aa8a0', '#1c4a6a']
  };
  const bigCache = new Map();
  /* n = doublings (1: 14px, 2: 28px, 3: 56px tall) */
  function bigSprite(s, n, style, o) {
    o = o || {}; const key = s + '|' + n + '|' + style + '|' + (o.slant || 0) + '|' + (o.outline || '') + (o.extrude || ''); let hit = bigCache.get(key); if (hit) return hit;
    const S = norm(s); let W = 2; for (const c of S) W += c === ' ' ? 4 : (G[c] || G['?']).w + 2; let w = W + 1, h = 9, b = new Uint8Array(w * h), X = 1;
    for (const c of S) { if (c === ' ') { X += 4; continue; } const g = G[c] || G['?']; g.rows.forEach((v, y) => { for (let i = 0; i < g.w; i++) if (v >> 4 - i - g.l & 1) b[(y + 1) * w + X + i] = 1; }); X += g.w + 2; }
    for (let i = 0; i < n; i++) { b = epx(b, w, h); w *= 2; h *= 2; }
    const fat = n === 1 ? 1 : n === 2 ? 2 : 4; // embolden horizontally
    { const o2 = b.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (b[y * w + x]) for (let k = 1; k <= fat; k++) if (x + k < w) o2[y * w + x + k] = 1; b = o2; }
    const sl = o.slant == null ? .22 : o.slant, ol = n === 1 ? 1 : n === 2 ? 2 : 3, ex = o.extrude == null ? n === 1 ? 1 : n * 2 : o.extrude, pad = ol + 2, shift = Math.ceil(h * sl);
    const cw = w + shift + pad * 2 + ex, ch = h + pad * 2 + ex, m = new Uint8Array(cw * ch);
    for (let y = 0; y < h; y++) { const dx = Math.round((h - y) * sl); for (let x = 0; x < w; x++) if (b[y * w + x]) m[(y + pad) * cw + x + pad + dx] = 3; }
    const at = (x, y) => x < 0 || y < 0 || x >= cw || y >= ch ? 0 : m[y * cw + x];
    for (let k = 1; k <= ex; k++) for (let y = ch - 1; y >= 0; y--) for (let x = cw - 1; x >= 0; x--) if (!at(x, y) && at(x - 1, y - 1) === (k === 1 ? 3 : 2)) m[y * cw + x] = 2;
    const base = m.slice(); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (!base[y * cw + x]) { let f = 0; for (let j = -ol; j <= ol && !f; j++) for (let i = -ol; i <= ol; i++) if (i * i + j * j <= ol * ol + 1) { const X2 = x + i, Y2 = y + j; if (X2 >= 0 && Y2 >= 0 && X2 < cw && Y2 < ch && base[Y2 * cw + X2]) { f = 1; break; } } if (f) m[y * cw + x] = 1; }
    const [cv, cx] = mk(cw, ch), im = cx.createImageData(cw, ch), cols = (STYLES[style] || STYLES.fire).map(rgb), dark = rgb(o.outline || '#12061f'), mid = mix(cols[4], dark, .25);
    const top = pad + Math.round(h / 9), H = h * 7 / 9;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const v = m[y * cw + x]; if (!v) continue; let c = v === 1 ? dark : v === 2 ? mid : null;
      if (!c) { let t = (y - top) / H; const lit = at(x, y - 1) !== 3 || at(x - 1, y) !== 3; // chrome split
        let k = t < .48 ? t / .48 * 2.2 : .6 + (t - .48) / .52 * 3; k = clamp(Math.floor(k + (BAYER[(y & 3) * 4 + (x & 3)] - .5) * .9), 0, 3); c = lit && n > 1 ? cols[0] : cols[k]; }
      const i = (y * cw + x) * 4; im.data[i] = c[0]; im.data[i + 1] = c[1]; im.data[i + 2] = c[2]; im.data[i + 3] = 255;
    }
    cx.putImageData(im, 0, 0); if (bigCache.size > 160) bigCache.delete(bigCache.keys().next().value); bigCache.set(key, cv); return cv;
  }
  function big(ctx, s, x, y, n, style, o) { const c = bigSprite(s, n, style, o); const k = o && o.scale || 1, w = c.width * k, h = c.height * k; ctx.drawImage(c, Math.round(x - w / 2), Math.round(y - h / 2), Math.round(w), Math.round(h)); return c; }

  // ------------------------------------------------------------- shapes
  function dither(ctx, x, y, w, h, stops, horiz) { // banded, dithered gradient
    w |= 0; h |= 0; if (w < 1 || h < 1) return; const [c, cx] = mk(w, h), im = cx.createImageData(w, h), d = im.data, C = stops.map(rgb), n = C.length - 1, steps = n * 5;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const t = (horiz ? i / w : j / h) * steps, k = clamp(Math.floor(t + BAYER[(j & 3) * 4 + (i & 3)] - .5), 0, steps - 1) / (steps - 1) * n, a = Math.min(n - 1, k | 0), f = k - a, q = (j * w + i) * 4; for (let z = 0; z < 3; z++) d[q + z] = C[a][z] + (C[a + 1][z] - C[a][z]) * f; d[q + 3] = 255; }
    cx.putImageData(im, 0, 0); ctx.drawImage(c, x, y);
  }
  function disc(ctx, x, y, r, col) { ctx.fillStyle = col; r = Math.round(r); for (let j = -r; j <= r; j++) { const w = Math.floor(Math.sqrt(r * r + r * .8 - j * j)); ctx.fillRect(Math.round(x) - w, Math.round(y) + j, w * 2 + 1, 1); } }
  function line(ctx, x0, y0, x1, y1, col, th) { ctx.fillStyle = col; th = th || 1; x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1); const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1), o = th >> 1; for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(x0 + (x1 - x0) * i / n) - o, Math.round(y0 + (y1 - y0) * i / n) - o, th, th); }
  function poly(ctx, pts, col) { // crisp scanline polygon
    ctx.fillStyle = col; let a = 1e9, b = -1e9; for (const p of pts) { a = Math.min(a, p[1]); b = Math.max(b, p[1]); }
    for (let y = Math.floor(a); y <= Math.ceil(b); y++) { const xs = [], Y = y + .5; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const p = pts[i], q = pts[j]; if (p[1] > Y !== q[1] > Y) xs.push(p[0] + (Y - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); } xs.sort((m, n) => m - n); for (let i = 0; i + 1 < xs.length; i += 2) { const l = Math.round(xs[i]), r = Math.round(xs[i + 1]); if (r > l) ctx.fillRect(l, y, r - l, 1); } }
  }
  const glowC = {};
  function glow(ctx, x, y, r, col, a) { // additive, stepped light pool
    r = Math.max(2, Math.round(r / 4) * 4); const k = col + r; let c = glowC[k];
    if (!c) { const [cv, cx] = mk(r * 2, r * 2), im = cx.createImageData(r * 2, r * 2), C = rgb(col); for (let j = 0; j < r * 2; j++) for (let i = 0; i < r * 2; i++) { const d = Math.hypot(i - r + .5, j - r + .5) / r; if (d >= 1) continue; let v = (1 - d) * (1 - d); v = Math.floor(v * 10 + BAYER[(j & 3) * 4 + (i & 3)]) / 10; const q = (j * r * 2 + i) * 4; im.data[q] = C[0]; im.data[q + 1] = C[1]; im.data[q + 2] = C[2]; im.data[q + 3] = v * 255; } cx.putImageData(im, 0, 0); c = glowC[k] = cv; }
    const g = ctx.globalCompositeOperation, al = ctx.globalAlpha; ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * clamp(a == null ? 1 : a, 0, 1); ctx.drawImage(c, Math.round(x - r), Math.round(y - r)); ctx.globalCompositeOperation = g; ctx.globalAlpha = al;
  }
  function silhouette(c, col) { const [o, x] = mk(c.width, c.height); x.drawImage(c, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); return o; }
  // jagged comic burst
  function burst(ctx, x, y, r, col, spikes, rot, inner) { const p = []; for (let i = 0; i < spikes * 2; i++) { const a = rot + i * Math.PI / spikes, R = i & 1 ? r * (inner || .6) : r * (.85 + .3 * Math.abs(Math.sin(i * 7.3))); p.push([x + Math.cos(a) * R, y + Math.sin(a) * R * .8]); } poly(ctx, p, col); }

  GF.Gfx = { mk, rgb, hex, clamp, lerp, mix, mixh, BAYER, ramp, text, textW, wrap, para, big, bigSprite, STYLES, dither, disc, line, poly, glow, silhouette, burst };
})();
