/* ═══════════════════════════════════════════════════════════
   RNBeamX — ui/fields.js
   Layer Studio ▸ Fields: draw a photonic structure and send light
   through it. Maxwell's equations in 2D (engine/fdtd.js).

   • shapes, source, flux monitors and a probe on a drawing board:
     add, drag, nudge with the arrow keys, or type the numbers;
   • the field while it is being calculated, and the movie afterwards;
     the wave at one wavelength (looping) and |E|²;
   • transmission and reflection spectra, resonances with their Q;
   • picture and spectrum into the figure, GIF, CSV.
   A design is the plain data of engine/fdtd.js plus a name (µm).
═══════════════════════════════════════════════════════════ */
(function () {
'use strict';
const RNBX = window.RNBX, U = RNBX.util, S = RNBX.state, D = RNBX.dom, el = D.el;
const FS = RNBX.fieldStudio = {};
const ST = () => RNBX.studio, UI = () => RNBX.studio.ui, TF = () => RNBX.thinfilm, FD = () => RNBX.fdtd;
const KEY = 'rnbx-fields-v1', COL = ['#2166ac', '#1b9e77', '#e08214', '#7b3294', '#666666', '#c51b7d'], RCOL = '#d62728';
const M = (mat, n, k) => (mat === 'custom' ? { mat, n, k: k || 0 } : { mat }), SI = M('custom', 3.476), OX = M('custom', 1.444), AIR = M('air'), PEC = { mat: 'pec' };
const rect = (x, y, w, h, m, o) => Object.assign({ type: 'rect', x, y, w, h, m }, o), disc = (x, y, r, m) => ({ type: 'circle', x, y, r, m }), V = (name, x, y, l, o) => Object.assign({ kind: 'v', name, x, y, l }, o), Hm = (name, x, y, l, o) => Object.assign({ kind: 'h', name, x, y, l }, o);
const base = o => Object.assign({ name: '', w: 8, h: 4, bg: AIR, pol: 'Ez', per: false, lam: 1.55, band: 0.3, cw: false, res: 14, time: 0, src: { type: 'mode', x: -3.5, y: 0, h: 2, w: 1, order: 0, angle: 0 }, shapes: [], mons: [], probe: null }, o);
const lensPts = (r, t, n = 14) => { const a = Math.asin(Math.min(1, r / ((r * r + t * t) / (2 * t)))), R = (r * r + t * t) / (2 * t), p = [[0, -r]]; for (let i = 0; i <= n; i++) { const q = -a + 2 * a * i / n; p.push([+(R * Math.cos(q) - R + t).toFixed(4), +(R * Math.sin(q)).toFixed(4)]); } p.push([0, r]); return p; };

const PRESETS = FS.PRESETS = [
  { id: 'guide', name: 'Silicon waveguide', make: () => base({ name: 'Silicon waveguide', w: 8, h: 3, bg: OX, shapes: [rect(0, 0, 8, 0.4, SI)], mons: [V('Through', 3.4, 0, 2.4)] }) },
  { id: 'bend', name: 'Waveguide bend', make: () => base({ name: 'Waveguide bend', w: 6, h: 6, bg: OX, src: { type: 'mode', x: -2.6, y: -1.5, h: 2, order: 0 }, shapes: [rect(-1.75, -1.5, 2.5, 0.4, SI), { type: 'arc', x: -0.5, y: 0.5, r: 2, w: 0.4, a0: -90, a1: 0, m: SI }, rect(1.5, 1.75, 0.4, 2.5, SI)], mons: [Hm('Through the bend', 1.5, 2.6, 2.4)] }) },
  { id: 'coupler', name: 'Directional coupler', make: () => base({ name: 'Directional coupler', w: 12, h: 4.5, bg: OX, src: { type: 'mode', x: -5.6, y: -1.03, h: 1.6, order: 0 }, shapes: [rect(-5.25, -1.03, 1.5, 0.35, SI), { type: 'sbend', x: -3.25, y: -0.64, w: 2.5, h: 0.35, dy: 0.78, m: SI }, rect(0, -0.25, 4, 0.35, SI), { type: 'sbend', x: 3.25, y: -0.64, w: 2.5, h: 0.35, dy: -0.78, m: SI }, rect(5.25, -1.03, 1.5, 0.35, SI), rect(-5.25, 1.03, 1.5, 0.35, SI), { type: 'sbend', x: -3.25, y: 0.64, w: 2.5, h: 0.35, dy: -0.78, m: SI }, rect(0, 0.25, 4, 0.35, SI), { type: 'sbend', x: 3.25, y: 0.64, w: 2.5, h: 0.35, dy: 0.78, m: SI }, rect(5.25, 1.03, 1.5, 0.35, SI)], mons: [V('Same guide', 5.5, -1.03, 1.6), V('Other guide', 5.5, 1.03, 1.6)] }) },
  { id: 'ring', name: 'Ring resonator (add–drop)', make: () => base({ name: 'Ring resonator', w: 6, h: 5.2, bg: OX, band: 0.16, res: 12, points: 201, time: 2500, src: { type: 'mode', x: -2.6, y: -1.9, h: 1.4, order: 0 }, shapes: [rect(0, -1.9, 6, 0.3, SI), rect(0, 1.9, 6, 0.3, SI), { type: 'ring', x: 0, y: 0, r: 1.5, w: 0.3, m: SI }], mons: [V('Through', 2.5, -1.9, 1.4), V('Drop', -2.5, 1.9, 1.4, { flip: true })], probe: { x: 1.5, y: 0 } }) },
  { id: 'splitter', name: 'Y-splitter', make: () => base({ name: 'Y-splitter', w: 8, h: 3.8, bg: OX, src: { type: 'mode', x: -3.6, y: 0, h: 1.6, order: 0 }, shapes: [rect(-3.45, 0, 1.1, 0.3, SI), { type: 'poly', x: -2.5, y: 0, pts: [[-0.5, -0.15], [0.5, -0.3], [0.5, 0.3], [-0.5, 0.15]], m: SI }, { type: 'sbend', x: -0.5, y: 0.525, w: 3, h: 0.3, dy: 0.75, m: SI }, { type: 'sbend', x: -0.5, y: -0.525, w: 3, h: 0.3, dy: -0.75, m: SI }, rect(2.5, 0.9, 3, 0.3, SI), rect(2.5, -0.9, 3, 0.3, SI)], mons: [V('Upper arm', 3.5, -0.9, 1.4), V('Lower arm', 3.5, 0.9, 1.4)] }) },
  { id: 'grating', name: 'Resonant grating (periodic)', make: () => base({ name: 'Resonant grating', w: 5, h: 0.86, per: true, bg: AIR, band: 0.4, res: 20, points: 201, time: 4000, src: { type: 'plane', x: -1.8, y: 0 }, shapes: [rect(1.55, 0, 2.1, 4, M('custom', 1.444)), rect(0.25, 0, 0.5, 0.43, M('custom', 2.2)), rect(0.4, 0, 0.2, 4, M('custom', 2.2))], mons: [V('Transmitted', 2.1, 0, 0.86)] }) },
  { id: 'phcguide', name: 'Photonic-crystal bend', make: () => base({ name: 'Photonic-crystal bend', w: 7.8, h: 7.8, bg: AIR, band: 0.25, src: { type: 'mode', x: -3.6, y: -1.2, h: 1.1, order: 0 }, res: 10, time: 1500, shapes: [rect(-3.6, -1.2, 0.6, 0.3, SI), { type: 'lattice', x: 0.3, y: 0, a: 0.6, r: 0.12, nx: 12, ny: 13, lat: 'sq', skip: '1-9,5; 9,5-13', m: M('custom', 3.4) }], mons: [Hm('Around the corner', 1.8, 3.8, 1.1)] }) },
  { id: 'cavity', name: 'Photonic-crystal cavity', make: () => base({ name: 'Photonic-crystal cavity', w: 5.6, h: 5.6, bg: AIR, lam: 1.52, band: 0.36, res: 10, time: 2500, src: { type: 'dipole', x: 0.05, y: 0 }, shapes: [{ type: 'lattice', x: 0, y: 0, a: 0.6, r: 0.12, nx: 9, ny: 9, lat: 'sq', skip: '5,5', m: M('custom', 3.0) }], probe: { x: 0, y: 0.05 } }) },
  { id: 'gold', name: 'Gold nanodisc pair (plasmon)', make: () => base({ name: 'Gold nanodisc pair', w: 1.2, h: 1.2, bg: AIR, pol: 'Hz', lam: 0.6, band: 0.3, dx: 0.004, src: { type: 'beam', x: -0.5, y: 0, w: 0.45, angle: 0 }, shapes: [disc(0, -0.05, 0.04, M('Au')), disc(0, 0.05, 0.04, M('Au'))], mons: [{ kind: 'box', name: 'Absorbed', x: 0, y: 0, w: 0.16, h: 0.26, flip: true }] }) },
  { id: 'lens', name: 'Microlens focus', make: () => base({ name: 'Microlens', w: 14, h: 8, bg: AIR, lam: 0.8, band: 0.1, cw: true, res: 12, src: { type: 'beam', x: -6.4, y: 0, w: 3, angle: 0 }, shapes: [{ type: 'poly', x: -5, y: 0, pts: lensPts(3.4, 1.5), m: M('custom', 1.5) }] }) },
  { id: 'slits', name: 'Double slit', make: () => base({ name: 'Double slit', w: 12, h: 10, bg: AIR, lam: 0.6, band: 0.1, cw: true, res: 12, src: { type: 'beam', x: -5.5, y: 0, w: 3, angle: 0 }, shapes: [rect(-4, -3.45, 0.2, 3.3, PEC), rect(-4, 0, 0.2, 1.6, PEC), rect(-4, 3.45, 0.2, 3.3, PEC)] }) },
  { id: 'tir', name: 'Total internal reflection', make: () => base({ name: 'Total internal reflection', w: 10, h: 7, bg: AIR, lam: 0.8, band: 0.1, cw: true, res: 12, src: { type: 'beam', x: -4.6, y: 2, w: 1.1, angle: -45 }, shapes: [rect(0, 1.2, 10, 4.6, M('custom', 1.5))] }) },
];

/* ---------- state ---------- */
let d = null, root = null, views = {}, undo = [], redo = [], lastKey = '', lastAt = 0, sel = null, tool = '', ctl = null, res = null, frames = [], stride = 1, seen = 0, last = null, peak = 0, view = 'movie', logI = false, play = null, target = null, err = '', live = null, auto = false;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* optional */ } };
const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && v.shapes && v.src ? v : null; } catch (e) { return null; } };
const kill = () => { if (ctl && !ctl.over) ctl.kill(); ctl = null; stopPlay(); };
const dirty = () => { kill(); res = null; frames = []; last = null; err = ''; live = null; };
const stopPlay = () => { if (play) { cancelAnimationFrame(play.raf); play = null; } };
FS.loaded = () => !!d; FS.design = () => d; FS.result = () => res; FS.running = () => !!(ctl && !ctl.over);
FS.load = obj => { if (obj && obj.props && obj.props.fdtd) { target = obj; d = U.deepClone(obj.props.fdtd); dirty(); } else { target = null; d = d || load() || PRESETS[0].make(); } undo = []; redo = []; sel = null; };
FS.setDesign = (v, run) => { step(); d = v; sel = null; save(); dirty(); if (root) FS.render(root); if (run) FS.run(); };
FS.closed = () => { kill(); root = null; target = null; };
const step = key => { const now = Date.now(); if (!(key && key === lastKey && now - lastAt < 900)) { undo.push(JSON.stringify(d)); if (undo.length > 120) undo.shift(); redo = []; } lastKey = key || ''; lastAt = now; };
const swap = (a, b) => { if (!a.length) return; b.push(JSON.stringify(d)); d = JSON.parse(a.pop()); lastKey = ''; sel = null; save(); dirty(); FS.render(root); };
FS.undo = () => swap(undo, redo); FS.redo = () => swap(redo, undo);
const change = (fn, key, what) => { step(key); fn(); save(); dirty(); if (what === 'list') buildLeft(); draw(); results(); };
const item = () => (!sel ? null : sel.k === 'shape' ? d.shapes[sel.i] : sel.k === 'mon' ? d.mons[sel.i] : sel.k === 'src' ? d.src : d.probe);
const removeSel = () => { const q = sel; if (!q || q.k === 'src') return; change(() => { if (q.k === 'shape') d.shapes.splice(q.i, 1); else if (q.k === 'mon') d.mons.splice(q.i, 1); else d.probe = null; sel = null; }, null, 'list'); };
FS.key = (e, typing) => {
  if (typing || document.querySelector('.modal-back') || !root) return false; const q = item();
  if (e.key === 'Escape' && (tool || sel)) { tool = ''; sel = null; buildLeft(); draw(); return true; } if (!q) return false;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); return true; }
  const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!m || !e.target.closest || e.target.closest('.st-left, .st-right, .st-head')) return false; e.preventDefault(); const s = e.shiftKey ? 0.1 : 0.01; change(() => { q.x = U.round(q.x + m[0] * s, 4); q.y = U.round((q.y || 0) + m[1] * s, 4); }, 'nudge', 'list'); return true;
};

/* ---------- shapes as outlines (px, from the shape's own centre) ---------- */
const outline = (s, k) => {
  const f = v => (v * k).toFixed(2), C = (x, y, r) => `M${f(x + r)} ${f(y)}A${f(r)} ${f(r)} 0 1 0 ${f(x - r)} ${f(y)}A${f(r)} ${f(r)} 0 1 0 ${f(x + r)} ${f(y)}Z`, P = a => 'M' + a.map(p => f(p[0]) + ' ' + f(p[1])).join('L') + 'Z';
  switch (s.type) {
    case 'rect': return P([[-s.w / 2, -s.h / 2], [s.w / 2, -s.h / 2], [s.w / 2, s.h / 2], [-s.w / 2, s.h / 2]]);
    case 'circle': return C(0, 0, s.r);
    case 'ring': return C(0, 0, s.r + s.w / 2) + C(0, 0, Math.max(0.001, s.r - s.w / 2));
    case 'arc': { const p = [], n = 40, at = (r, q) => { const a = (s.a0 + (s.a1 - s.a0) * q / n) * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; }; for (let q = 0; q <= n; q++) p.push(at(s.r + s.w / 2, q)); for (let q = n; q >= 0; q--) p.push(at(s.r - s.w / 2, q)); return P(p); }
    case 'sbend': { const a = [], b = [], n = 40; for (let q = 0; q <= n; q++) { const t = q / n, c = -s.dy / 2 * Math.cos(Math.PI * t), sl = s.dy * Math.PI / s.w / 2 * Math.sin(Math.PI * t), h = s.h / 2 * Math.sqrt(1 + sl * sl), x = (t - 0.5) * s.w; a.push([x, c - h]); b.unshift([x, c + h]); } return P(a.concat(b)); }
    case 'poly': return P(s.pts);
    case 'lattice': { let o = ''; const hex = s.lat === 'hex', ry = hex ? s.a * Math.sqrt(3) / 2 : s.a; for (let j = 0; j < s.ny; j++) for (let i = 0; i < s.nx; i++) if (!FD().skipped(s, i, j)) o += C((i - (s.nx - 1) / 2 + (hex && j % 2 ? 0.5 : 0)) * s.a, (j - (s.ny - 1) / 2) * ry, s.r); return o || 'M0 0'; }
  }
  return 'M0 0';
};
const colour = m => (m.mat === 'pec' ? '#444b55' : m.mat === 'custom' ? `hsl(${215 - 30 * U.clamp((m.n - 1) / 3, 0, 1)} 45% ${U.clamp(92 - 16 * (m.n - 1), 48, 94)}%)` : m.mat === 'air' ? '#ffffff' : UI().colorOf(m.mat));
const matName = m => (m.mat === 'pec' ? 'Perfect metal' : m.mat === 'custom' ? 'n = ' + U.round(+m.n, 4) + (m.k > 0 ? ' + ' + U.round(+m.k, 4) + 'i' : '') : TF().name(m.mat));

/* ---------- colours of the field ---------- */
const mixer = st => { const t = new Uint8Array(256 * 3); for (let i = 0; i < 256; i++) { const x = i / 255 * (st.length - 1), a = Math.min(st.length - 2, Math.floor(x)), f = x - a; for (let c = 0; c < 3; c++) t[i * 3 + c] = st[a][c] + (st[a + 1][c] - st[a][c]) * f; } return t; };
const DIV = mixer([[5, 48, 97], [33, 102, 172], [103, 169, 207], [209, 229, 240], [255, 255, 255], [253, 219, 199], [239, 138, 98], [178, 24, 43], [103, 0, 31]]), HOT = mixer([[0, 0, 4], [40, 11, 84], [101, 21, 110], [159, 42, 99], [212, 72, 66], [245, 125, 21], [250, 193, 39], [252, 255, 164]]);
const paint = (w, h, val, lut) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'), im = c.createImageData(w, h), p = im.data; for (let i = 0; i < w * h; i++) { const q = U.clamp(Math.round(val(i) * 255), 0, 255) * 3; p[i * 4] = lut[q]; p[i * 4 + 1] = lut[q + 1]; p[i * 4 + 2] = lut[q + 2]; p[i * 4 + 3] = 255; } c.putImageData(im, 0, 0); return cv; };
/* the picture of the chosen view (canvas in cells), or null; ph: phase or frame number */
const picture = ph => {
  if (view === 'int' && res && res.map) { const { w, h, I } = res.map; let mx = 0; for (const v of I) if (v > mx) mx = v; return paint(w, h, i => (logI ? 1 + Math.log10(I[i] / mx + 1e-12) / 4 : I[i] / mx), HOT); }
  if (view === 'wave' && res && res.map) { const { w, h, re, im } = res.map; if (!res.wmax) { let m = 0; for (let i = 0; i < w * h; i++) m = Math.max(m, re[i] * re[i] + im[i] * im[i]); res.wmax = Math.sqrt(m); } const c = Math.cos(ph || 0) / res.wmax * 0.55, s = Math.sin(ph || 0) / res.wmax * 0.55; return paint(w, h, i => 0.5 + re[i] * c + im[i] * s, DIV); }
  const f = ph != null && frames.length ? frames[U.clamp(Math.round(ph), 0, frames.length - 1)] : last; if (!f) return null; const g = 0.55 / 127 * f.m / Math.max(f.m, peak * 0.03 || 1e-30); return paint(f.w, f.h, i => 0.5 + f.q[i] * g, DIV);
};
const keep = f => { let m = 1e-30; for (const v of f.f) { const a = Math.abs(v); if (a > m) m = a; } const q = new Int8Array(f.f.length); for (let i = 0; i < q.length; i++) q[i] = Math.round(f.f[i] / m * 127); if (m > peak) peak = m; last = { w: f.w, h: f.h, q, m }; if (seen++ % stride === 0) { frames.push(last); if (frames.length > 320 || frames.length * q.length > 6e7) { frames = frames.filter((_, i) => i % 2 === 0); stride *= 2; } } };

/* ---------- the drawing board ---------- */
let K = 60, reps = 1;
const board = () => { const host = views.stage; if (!host) return; const W = Math.max(280, (host.parentElement ? host.parentElement.clientWidth - 30 : 0) || 500); reps = d.per ? U.clamp(2 * Math.round((0.55 * d.w / d.h - 1) / 2) + 1, 1, 7) : 1; K = Math.min(W / d.w, Math.max(260, Math.min(560, innerHeight * 0.58)) / (d.h * reps)); };
const draw = () => {
  const host = views.stage; if (!host) return; board(); const w = d.w * K, h = d.h * K, X = x => (x + d.w / 2) * K, Y = y => (y + d.h / 2) * K, pic = !!(last || (res && res.map)), on = (k, i) => sel && sel.k === k && (k === 'src' || k === 'probe' || sel.i === i), HI = '#ff8c00';
  const shape = (s, i) => (s.hidden ? '' : `<path data-k="shape" data-i="${i}" d="${outline(s, K)}" transform="translate(${X(s.x)} ${Y(s.y)}) rotate(${s.rot || 0})" fill-rule="evenodd" fill="${pic ? 'rgba(0,0,0,0.05)' : colour(s.m)}" stroke="${on('shape', i) ? HI : '#1f2937'}" stroke-width="${on('shape', i) ? 2 : 1}"/>`);
  const line = (k, i, x1, y1, x2, y2, c, dash) => `<line data-k="${k}" data-i="${i}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="transparent" stroke-width="12"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${on(k, i) ? HI : c}" stroke-width="2.2" ${dash ? 'stroke-dasharray="6 4"' : ''} pointer-events="none"/>`;
  let s = ''; const cell = d.shapes.map(shape).join('');
  for (let r = 0; r < reps; r++) s += `<svg x="0" y="${r * h}" width="${w}" height="${h}" ${r === (reps - 1) / 2 ? '' : 'opacity="0.6" pointer-events="none"'}>${cell}</svg>`;
  const c0 = (reps - 1) / 2 * h; s += `<g transform="translate(0 ${c0})">`; if (reps > 1) s += `<rect x="0.5" y="0" width="${w - 1}" height="${h}" fill="none" stroke="#666" stroke-dasharray="3 3" pointer-events="none"/>`;
  d.mons.forEach((m, i) => { const c = COL[i % COL.length]; if (m.kind === 'box') s += `<rect data-k="mon" data-i="${i}" x="${X(m.x - m.w / 2)}" y="${Y(m.y - m.h / 2)}" width="${m.w * K}" height="${m.h * K}" fill="none" pointer-events="stroke" stroke="${on('mon', i) ? HI : c}" stroke-width="2" stroke-dasharray="6 4"/>`; else { const v = m.kind !== 'h', L = m.l / 2; s += v ? line('mon', i, X(m.x), Y(m.y - L), X(m.x), Y(m.y + L), c, 1) : line('mon', i, X(m.x - L), Y(m.y), X(m.x + L), Y(m.y), c, 1); } });
  const q = d.src, sx = X(q.x), sy = Y(q.y || 0);
  if (q.type === 'dipole') s += `<circle data-k="src" cx="${sx}" cy="${sy}" r="6" fill="${on('src') ? HI : RCOL}" stroke="#fff"/>`;
  else { const L = q.type === 'plane' ? d.h / 2 : q.type === 'mode' ? (q.h || 2) / 2 : q.w, a = q.type === 'beam' ? (q.angle || 0) * Math.PI / 180 : 0, my = q.type === 'plane' ? h / 2 : sy, ex = sx + 26 * Math.cos(a), ey = my + 26 * Math.sin(a); s += line('src', 0, sx, my - L * K, sx, my + L * K, RCOL) + `<path d="M${sx} ${my}L${ex} ${ey}" stroke="${on('src') ? HI : RCOL}" stroke-width="2.2" pointer-events="none"/><path d="M0 0L-9 -5L-9 5Z" transform="translate(${ex + 5 * Math.cos(a)} ${ey + 5 * Math.sin(a)}) rotate(${a * 180 / Math.PI})" fill="${on('src') ? HI : RCOL}" pointer-events="none"/>`; }
  if (d.probe) s += `<g data-k="probe"><circle data-k="probe" cx="${X(d.probe.x)}" cy="${Y(d.probe.y)}" r="7" fill="rgba(255,255,255,0.5)" stroke="${on('probe') ? HI : '#111'}" stroke-width="1.8"/><path data-k="probe" d="M${X(d.probe.x) - 4} ${Y(d.probe.y)}h8M${X(d.probe.x)} ${Y(d.probe.y) - 4}v8" stroke="#111"/></g>`;
  s += '</g>'; host.style.height = h * reps + 'px'; host.style.width = w + 'px';
  views.svg.setAttribute('viewBox', `0 0 ${w} ${h * reps}`); views.svg.setAttribute('width', w); views.svg.setAttribute('height', h * reps); views.svg.innerHTML = s; views.svg.style.cursor = tool ? 'crosshair' : 'default';
  views.canvas.style.width = w + 'px'; views.canvas.style.height = h * reps + 'px'; if (!play) show();
};
let shown = 0;
const show = ph => {
  const cv = views.canvas; if (!cv) return; const w = Math.max(1, Math.round(d.w * K)), h = Math.max(1, Math.round(d.h * K)), r = Math.min(2, window.devicePixelRatio || 1); if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * reps * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * reps * r); }
  const c = cv.getContext('2d'), p = picture(ph); c.imageSmoothingEnabled = true; if (p) for (let i = 0; i < reps; i++) c.drawImage(p, 0, Math.round(i * h * r), cv.width, Math.round(h * r)); else { c.fillStyle = d.bg.mat === 'air' ? '#ffffff' : colour(d.bg); c.fillRect(0, 0, cv.width, cv.height); } shown++;
};
const scale = () => { const L = d.w / 4, p = Math.pow(10, Math.floor(Math.log10(L))); return [5, 2, 1].map(k => k * p).find(v => v <= L) || p; };
/* field with outlines and scale bar at a given width in pixels */
FS.image = (W, ph, o = {}) => {
  const k = W / d.w, n = o.reps || 1, cv = document.createElement('canvas'); cv.width = Math.round(W); cv.height = Math.max(1, Math.round(d.h * k * n)); const c = cv.getContext('2d', { willReadFrequently: true }), p = picture(ph); c.fillStyle = colour(d.bg); c.fillRect(0, 0, cv.width, cv.height); const dark = view === 'int' && p;
  for (let i = 0; i < n; i++) { if (p) c.drawImage(p, 0, i * d.h * k, W, d.h * k); c.save(); c.beginPath(); c.rect(0, i * d.h * k, W, d.h * k); c.clip(); d.shapes.forEach(s => { if (s.hidden) return; c.save(); c.translate((s.x + d.w / 2) * k, (s.y + d.h / 2 + i * d.h) * k); c.rotate((s.rot || 0) * Math.PI / 180); const q = new Path2D(outline(s, k)); if (!p) { c.fillStyle = colour(s.m); c.fill(q, 'evenodd'); } c.strokeStyle = dark ? 'rgba(255,255,255,0.75)' : 'rgba(20,28,40,0.75)'; c.lineWidth = Math.max(1, W / 700); c.stroke(q); c.restore(); }); c.restore(); }
  if (o.bar !== false) { const L = scale(), f = Math.max(11, W / 32), x = W - L * k - f * 0.8, y = cv.height - f * 0.8; c.fillStyle = dark ? '#fff' : '#111'; c.fillRect(x, y, L * k, Math.max(2, f / 5)); c.font = `${f}px Arial, Helvetica, sans-serif`; c.textAlign = 'center'; c.fillText(L >= 1 ? L + ' µm' : Math.round(L * 1000) + ' nm', x + L * k / 2, y - f * 0.35); } return cv;
};
const pointer = svg => {
  const at = e => { const b = svg.getBoundingClientRect(), y = (e.clientY - b.top) * (d.h * reps * K / b.height) - (reps - 1) / 2 * d.h * K; return [(e.clientX - b.left) * (d.w * K / b.width) / K - d.w / 2, y / K - d.h / 2]; }; let drag = null; const g = v => U.round(Math.round(v / 0.01) * 0.01, 3);
  svg.addEventListener('pointerdown', e => {
    if (e.button) return; const p = at(e), t = e.target.getAttribute && e.target.getAttribute('data-k'); if (tool) { e.preventDefault(); svg.setPointerCapture(e.pointerId); drag = { new: tool, p }; step(); const m = U.deepClone(FS.lastMat || SI); d.shapes.push(tool === 'rect' ? rect(p[0], p[1], 0.02, 0.02, m) : tool === 'circle' ? disc(p[0], p[1], 0.02, m) : { type: 'ring', x: p[0], y: p[1], r: 0.1, w: 0.3, m }); sel = { k: 'shape', i: d.shapes.length - 1 }; dirty(); draw(); return; }
    if (!t) { if (sel) { sel = null; buildLeft(); draw(); } return; } e.preventDefault(); sel = { k: t, i: +(e.target.getAttribute('data-i') || 0) }; svg.setPointerCapture(e.pointerId); const q = item(); drag = { p, x: q.x, y: q.y || 0, moved: false }; buildLeft(); draw(); });
  svg.addEventListener('pointermove', e => {
    const p = at(e); if (!drag) { hover(p); return; } const q = item(); if (!q) return;
    if (drag.new) { const [x0, y0] = drag.p; if (drag.new === 'rect') { q.x = g((x0 + p[0]) / 2); q.y = g((y0 + p[1]) / 2); q.w = Math.max(0.02, g(Math.abs(p[0] - x0))); q.h = Math.max(0.02, g(Math.abs(p[1] - y0))); } else { q.x = g(x0); q.y = g(y0); q.r = Math.max(0.02, g(Math.hypot(p[0] - x0, p[1] - y0))); if (q.type === 'ring') q.w = Math.min(q.w, q.r); } draw(); return; }
    const nx = g(drag.x + p[0] - drag.p[0]), ny = g(drag.y + p[1] - drag.p[1]); if (!drag.moved) { if (Math.hypot(p[0] - drag.p[0], p[1] - drag.p[1]) * K < 3) return; drag.moved = true; step(); dirty(); } q.x = nx; q.y = ny; draw(); });
  const end = () => { if (!drag) return; const c = drag; drag = null; if (c.new) { const q = item(); tool = ''; if ((q.type === 'rect' ? Math.max(q.w, q.h) : q.r) * K < 5) { d.shapes.pop(); undo.pop(); sel = null; } } if (c.new || c.moved) { save(); buildLeft(); draw(); results(); } };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end); svg.addEventListener('pointerleave', () => hover(null));
};
const hover = p => { if (!views.hover) return; if (!p || Math.abs(p[0]) > d.w / 2 || Math.abs(p[1]) > d.h / 2) { views.hover.textContent = '\u00a0'; return; } let m = d.bg; for (let i = d.shapes.length - 1; i >= 0; i--) if (!d.shapes[i].hidden && FD().inside(d.shapes[i], p[0], p[1])) { m = d.shapes[i].m; break; } views.hover.textContent = `x ${p[0].toFixed(2)}, y ${p[1].toFixed(2)} µm · ${matName(m)}`; };

/* ---------- running ---------- */
FS.run = () => {
  dirty(); peak = 0; stride = 1; seen = 0; view = 'movie'; logI = d.shapes.some(s => !s.hidden && TF().nk(s.m, d.lam * 1000).k > 1); draw(); const g = FD().grid(d); if (g.cells > 4e6) { err = `This grid has ${(g.cells / 1e6).toFixed(1)} million cells, more than a browser handles well. Make the cell smaller or the grid coarser.`; results(); return; }
  let pend = false; ctl = FD().start(U.deepClone(d), {
    onFrame: (f, info) => { live = info; keep(f); if (!pend) { pend = true; requestAnimationFrame(() => { pend = false; if (!root) return; if (view === 'movie' && !play) show(); status(); }); } },
    onDone: r => { res = r; err = ''; if (r.map) view = 'wave'; draw(); results(); if (r.map && !matchMedia('(prefers-reduced-motion: reduce)').matches) { playNow(); buttons(); } }, onError: t => { ctl = null; err = t; results(); } }); if (ctl) draw(); results(); U.track('fields-run');
};
const playNow = () => { stopPlay(); if (!root) return; const wave = view === 'wave' && res && res.map; if (view === 'int' || (!wave && !frames.length)) return; play = { t0: performance.now(), i: 0 }; let prev = -1; const tick = () => { if (!root || !play) return; const t = (performance.now() - play.t0) / 1000, q = wave ? t * 2 * Math.PI * 0.8 : Math.floor(t * 24) % frames.length, id = Math.floor(t * 24); if (id !== prev) { prev = id; show(wave ? q : q); if (!wave && views.scrub) views.scrub.value = q; } play.raf = requestAnimationFrame(tick); }; play.raf = requestAnimationFrame(tick); };
const status = () => {
  const h = views.status; if (!h) return; if (err) { h.innerHTML = `<span style="color:var(--warn,#b26a00)">${U.esc(err)}</span>`; return; }
  if (FS.running() && live) { const j = ctl.job, p = live.n / j.steps; h.textContent = `${ctl.paused ? 'Paused' : 'Calculating'}: ${(live.t * FD().FS).toFixed(0)} fs, step ${live.n}` + (d.cw || d.time > 0 ? ` of ${j.steps} (${Math.round(p * 100)} %)` : live.t > j.src.end ? `, ${(live.left * 100).toPrecision(2)} % of the light energy left` : ''); return; }
  if (FS.running()) { h.textContent = 'Setting up…'; return; } const g = FD().grid(d); h.textContent = res ? `Done: ${(res.info.t * FD().FS).toFixed(0)} fs in ${res.info.n} steps of ${(res.dx * 1000).toPrecision(3)} nm cells.` : `Grid: ${g.nx} × ${g.ny} cells of ${(g.dx * 1000).toPrecision(3)} nm. Press Run.`;
};
const buttons = () => {
  const h = views.buttons; if (!h) return; h.innerHTML = ''; const b = (t, f, cls, title, dis) => el('button', { class: 'btn small ' + (cls || ''), type: 'button', text: t, onclick: f, title, disabled: !!dis }), run = FS.running();
  if (run) h.append(b(ctl.paused ? 'Continue' : 'Pause', () => { ctl.paused ? ctl.go() : ctl.pause(); buttons(); status(); }), b('Stop', () => { if (ctl.paused) ctl.go(); ctl.stop(); }, '', 'Stop here and show the results so far')); else h.append(b('▶ Run', FS.run, 'primary fs-run', 'Solve Maxwell’s equations for this drawing'));
  const seg = el('div', { class: 'seg' }); [['movie', 'Movie'], ['wave', 'Wave at λ'], ['int', '|E|²']].forEach(([v, t]) => seg.append(el('button', { type: 'button', text: t, class: view === v ? 'active' : '', disabled: v !== 'movie' && !(res && res.map), title: v === 'movie' ? 'The field as the light moves through' : v === 'wave' ? 'The steady wave at the centre wavelength' : 'Time-averaged |E|² at the centre wavelength', onclick: () => { stopPlay(); view = v; draw(); buttons(); if (v === 'wave') playNow(); buttons(); } }))); h.append(seg);
  if (view === 'int' && res) { const c = el('input', { type: 'checkbox', checked: logI, onchange: () => { logI = c.checked; show(); } }); h.append(el('label', { class: 'st-f row' }, c, el('span', { text: 'log scale' }))); }
  if (!run && view !== 'int' && (view === 'wave' || frames.length)) { h.append(b(play ? 'Stop playing' : 'Play', () => { if (play) stopPlay(); else playNow(); buttons(); })); if (view === 'movie') { views.scrub = el('input', { type: 'range', min: 0, max: frames.length - 1, value: frames.length - 1, class: 'fs-scrub', 'aria-label': 'Time in the movie', oninput: () => { stopPlay(); show(+views.scrub.value); } }); h.append(views.scrub); } else views.scrub = null; h.append(b('GIF', () => gif(), 'ghost', 'Download this movie as an animated GIF')); }
};

/* ---------- results ---------- */
const chartSpec = () => { const x = res.x.map(v => v * 1000), ser = []; res.series.forEach((s, i) => ser.push({ name: s.name, x, y: s.y, color: COL[i % COL.length] })); if (res.R) ser.push({ name: 'Reflected', x, y: res.R, color: RCOL }); return ser; };
const results = () => {
  buttons(); status(); const h = views.res; if (!h) return; h.innerHTML = ''; if (!res) { h.append(el('div', { class: 'hint', text: FS.running() ? 'The spectra appear when the light has left.' : 'Run the calculation to see where the light goes.' })); return; }
  res.warn.forEach(t => h.append(el('div', { class: 'hint st-warn', text: t }))); const ser = chartSpec(), pc = v => UI().f1(v * 100, Math.abs(v) < 0.1 ? 2 : 1) + ' %', mid = res.x.reduce((b, v, i) => (Math.abs(v - d.lam) < Math.abs(res.x[b] - d.lam) ? i : b), 0);
  if (ser.length) {
    if (!d.cw) { const w = Math.max(300, h.clientWidth || 420), ys = ser.flatMap(s => s.y), top = Math.max(0.05, Math.min(1.05, Math.max(...ys) * 1.08) || 1, Math.max(...ys) > 1.05 ? Math.max(...ys) * 1.05 : 0), low = Math.min(0, ...ys); h.append(el('div', { class: 'fs-spec', html: UI().chart({ id: 'fs-spec', w, h: 240, xr: [Math.min(...ser[0].x), Math.max(...ser[0].x)], yr: [low < -0.01 ? low * 1.08 : 0, top], xlabel: 'Wavelength (nm)', ylabel: 'Fraction of the light', series: ser }).svg })); }
    const t = el('table', { class: 'st-tab' }, el('tr', {}, el('th', { text: `At ${(res.x[mid] * 1000).toFixed(1)} nm` }), el('th', { text: 'fraction' }), el('th', { text: 'dB' }))); ser.forEach(s => { const v = s.y[mid]; t.append(el('tr', {}, el('td', { html: `<span style="color:${s.color}">■</span> ${U.esc(s.name)}` }), el('td', { text: pc(v) }), el('td', { text: v > 1e-9 ? (10 * Math.log10(v)).toFixed(2) : '–' }))); }); h.append(t);
  } else h.append(el('div', { class: 'hint', text: 'Add a flux monitor to measure transmission.' }));
  if (res.neff && d.src.type === 'mode') h.append(el('div', { class: 'hint', text: `Index of the launched mode at ${UI().f1(d.lam * 1000, 1)} nm: n_eff = ${res.neff.toFixed(4)}.` }));
  if (d.src.type === 'dipole' && ser.length) h.append(el('div', { class: 'hint', text: 'Fractions of the power that the dipole itself gives off at each wavelength.' }));
  if (!d.cw && (d.probe || d.src.type === 'dipole')) {
    h.append(el('h4', { text: 'Resonances at the probe' })); if (!res.res.length) h.append(el('div', { class: 'hint', text: 'No ringing found after the pulse. Move the probe or run for longer.' }));
    else { const t = el('table', { class: 'st-tab fs-res' }, el('tr', {}, ...['Wavelength', 'Q', 'Lifetime', 'Strength'].map(x => el('th', { text: x })))); res.res.forEach(r => t.append(el('tr', {}, el('td', { text: (r.lam * 1000).toFixed(2) + ' nm' }), el('td', { text: isFinite(r.Q) && r.Q < 1e7 ? r.Q.toPrecision(3).replace(/e\+?(\d+)/, '·10^$1') : 'very high' }), el('td', { text: isFinite(r.Q) && r.Q < 1e7 ? UI().f1(r.Q / r.w * FD().FS, 0) + ' fs' : '–' }), el('td', { text: r.amp.toFixed(3) })))); h.append(t, el('div', { class: 'hint', text: 'From the field that rings on after the pulse. Q = ω × photon lifetime.' })); }
  }
};

/* ---------- controls ---------- */
const fld = (t, i, title) => el('label', { class: 'st-f', title }, el('span', { text: t }), i);
const num = (get, set, o = {}) => { const i = el('input', { type: 'number', value: U.round(get(), 5), step: o.step || 0.01, min: o.min, max: o.max, oninput: () => { const v = parseFloat(i.value); if (isFinite(v)) change(() => set(U.clamp(v, o.min != null ? o.min : -1e6, o.max != null ? o.max : 1e6)), o.key, o.what); } }); return i; };
const pick = (opts, get, set, what) => { const s = el('select', { onchange: () => change(() => set(s.value), null, what || 'list') }, opts.map(q => el('option', { value: q[0], text: q[1], disabled: !!q[2] }))); s.value = get(); return s; };
const matRow = (o, key, pec) => { const g = o[key], opts = TF().options(); if (pec) opts.push(['pec', 'Perfect metal (no loss)']); const r = [pick(opts, () => g.mat, v => { const q = v === 'custom' ? { mat: v, n: U.round(TF().nk(g, d.lam * 1000).n, 4), k: 0 } : { mat: v }; o[key] = q; if (pec) FS.lastMat = q; })]; if (g.mat === 'custom') r.push(el('span', { text: 'n' }), num(() => g.n, v => { g.n = v; }, { min: 0.1, max: 10, step: 0.01, key: key + 'n' }), el('span', { text: 'k' }), num(() => g.k || 0, v => { g.k = v; }, { min: 0, max: 20, step: 0.001, key: key + 'k' })); return el('div', { class: 'st-row2' }, ...r); };
const FIELDS = { rect: [['w', 'width'], ['h', 'height'], ['rot', 'turn °']], circle: [['r', 'radius']], ring: [['r', 'radius'], ['w', 'width']], arc: [['r', 'radius'], ['w', 'width'], ['a0', 'from °'], ['a1', 'to °']], sbend: [['w', 'length'], ['h', 'width'], ['dy', 'offset']], poly: [['rot', 'turn °']], lattice: [['a', 'period'], ['r', 'radius'], ['nx', 'columns'], ['ny', 'rows']] };
const nf = (o, k, lab, x = {}) => [el('label', { class: 'fs-nf' }, el('span', { class: 'hint', style: { margin: 0 }, text: lab }), num(() => o[k] || 0, v => { o[k] = /^n[xy]$/.test(k) ? Math.round(v) : v; }, Object.assign({ key: k, step: /°/.test(lab) ? 1 : /^n[xy]$/.test(k) ? 1 : 0.01, min: /^(w|h|r|a|l)$/.test(k) ? 0.001 : /^n[xy]$/.test(k) ? 1 : undefined, max: /^n[xy]$/.test(k) ? 60 : undefined }, x)))];
function card(k, i, q, title, body) {
  const c = el('div', { class: 'st-shape' + (sel && sel.k === k && (k !== 'shape' && k !== 'mon' || sel.i === i) ? ' sel' : ''), 'data-card': k + i }, el('div', { class: 'st-row2' }, title, el('span', { class: 'st-grow' }), k === 'shape' ? el('button', { class: 'icon-btn', type: 'button', text: '⧉', title: 'Duplicate', onclick: () => change(() => { const n = U.deepClone(q); n.x += 0.2; n.y += 0.2; d.shapes.splice(i + 1, 0, n); sel = { k: 'shape', i: i + 1 }; }, null, 'list') }) : null, k === 'src' ? null : D.iconBtn('trash', 'Remove', () => { sel = { k, i }; removeSel(); })), ...body);
  c.addEventListener('pointerdown', () => { if (!(sel && sel.k === k && sel.i === i)) { sel = { k, i }; views.left.querySelectorAll('.st-shape').forEach(x => x.classList.toggle('sel', x === c)); draw(); } }); return c;
}
function buildLeft() {
  const h = views.left; if (!h) return; h.innerHTML = ''; const nm = (get, set, o) => num(() => get() * 1000, v => set(v / 1000), Object.assign({ step: 1 }, o));
  h.append(el('div', { class: 'st-grid' }, fld('Width (µm)', num(() => d.w, v => { d.w = v; }, { min: 0.05, max: 100, step: 0.1, key: 'w' })), fld(d.per ? 'Period (µm)' : 'Height (µm)', num(() => d.h, v => { d.h = v; }, { min: 0.02, max: 100, step: d.per ? 0.01 : 0.1, key: 'h' })),
    fld('Top and bottom', pick([['0', 'Open'], ['1', 'Periodic']], () => (d.per ? '1' : '0'), v => { d.per = v === '1'; }), 'Periodic: the drawing repeats for ever up and down, as in a grating'), fld('Polarisation', pick([['Ez', 'E out of the drawing (TE, s)'], ['Hz', 'E in the drawing (TM, p)']], () => d.pol, v => { d.pol = v; }), 'Metal particles need E in the drawing to show plasmons'),
    fld('Wavelength (nm)', nm(() => d.lam, v => { d.lam = v; }, { min: 50, max: 50000, key: 'lam' })), d.cw ? null : fld('Bandwidth (nm)', nm(() => d.band, v => { d.band = v; }, { min: 1, max: 40000, key: 'band' }), 'Spectra cover this range around the wavelength; the pulse is short enough to contain it'), fld('Light', pick([['0', 'Pulse (spectra)'], ['1', 'Continuous wave']], () => (d.cw ? '1' : '0'), v => { d.cw = v === '1'; })),
    d.dx > 0 ? fld('Cell (nm)', nm(() => d.dx, v => { d.dx = v; }, { min: 0.2, max: 1000, step: 0.5, key: 'dx' })) : fld('Grid', pick([['10', 'Coarse'], ['14', 'Normal'], ['20', 'Fine'], ['30', 'Very fine']].concat(['10', '14', '20', '30'].includes(String(d.res)) ? [] : [[String(d.res), d.res + ' cells per λ']]), () => String(d.res), v => { d.res = +v; }), 'Cells per shortest wavelength in the densest material: 10, 14, 20 or 30. Halving the cell takes about eight times as long.'),
    fld('Time (fs, 0 = auto)', num(() => d.time, v => { d.time = v; }, { min: 0, max: 1e6, step: 100, key: 'time' }), 'Auto stops a pulse when the light has left. Sharp resonances need longer.')), el('div', { class: 'st-cap', text: 'Background' }), matRow(d, 'bg'));
  const q = d.src, T = pick([['mode', 'Waveguide mode'], ['beam', 'Gaussian beam'], ['plane', 'Plane wave'], ['dipole', 'Point dipole']], () => q.type, v => { q.type = v; if (v === 'beam' && !(q.w > 0)) q.w = d.h / 4; if (v === 'mode' && !(q.h > 0)) q.h = Math.min(2, d.h); if (v === 'plane') d.per = true; });
  h.append(el('h4', { text: 'Light source' }), card('src', 0, q, T, [el('div', { class: 'st-row2' }, ...nf(q, 'x', 'x'), ...(q.type === 'plane' ? [] : nf(q, 'y', 'y')), ...(q.type === 'mode' ? nf(q, 'h', 'window').concat(nf(q, 'order', 'order', { step: 1, min: 0, max: 20 })) : q.type === 'beam' ? nf(q, 'w', 'waist').concat(nf(q, 'angle', 'tilt °', { min: -70, max: 70 })) : [])), q.type === 'dipole' ? null : el('div', { class: 'hint', style: { margin: '2px 0 0' }, text: 'Sends light to the right. What comes back past it counts as reflected.' })]));
  const add = (label, o) => ({ label, action: () => change(() => { d.shapes.push(o()); sel = { k: 'shape', i: d.shapes.length - 1 }; }, null, 'list') }), m = () => U.deepClone(FS.lastMat || SI), u = Math.min(d.w, d.h) / 4;
  h.append(el('h4', { text: 'Shapes (the last one is on top)' }), el('div', { class: 'st-row2 fs-tools' }, ...[['rect', '▭ Draw rectangle'], ['circle', '○ Draw disc'], ['ring', '◎ Draw ring']].map(([t, l]) => el('button', { class: 'btn small' + (tool === t ? ' primary' : ''), type: 'button', text: l, title: 'Then drag on the drawing', onclick: () => { tool = tool === t ? '' : t; buildLeft(); draw(); } })),
    el('button', { class: 'btn small', type: 'button', text: 'More ▾', onclick: ev => { const r = ev.currentTarget.getBoundingClientRect(); D.menu([add('Bend', () => ({ type: 'arc', x: 0, y: 0, r: u * 1.5, w: 0.4, a0: -90, a1: 0, m: m() })), add('S-bend', () => ({ type: 'sbend', x: 0, y: 0, w: u * 2, h: 0.4, dy: u, m: m() })), add('Lattice of discs', () => ({ type: 'lattice', x: 0, y: 0, a: 0.6, r: 0.12, nx: 7, ny: 7, lat: 'sq', skip: '', m: m() })), add('Lens', () => ({ type: 'poly', x: 0, y: 0, pts: lensPts(u, u * 0.45), m: m() })), add('Triangle (prism)', () => ({ type: 'poly', x: 0, y: 0, pts: [[-u, u * 0.7], [u, u * 0.7], [0, -u]].map(p => p.map(v => U.round(v, 3))), m: m() })), add('Taper', () => ({ type: 'poly', x: 0, y: 0, pts: [[-u, -u / 2], [u, -0.2], [u, 0.2], [-u, u / 2]].map(p => p.map(v => U.round(v, 3))), m: m() }))], r.left, r.bottom + 4, ev.currentTarget); } })));
  d.shapes.forEach((s, i) => { const x = []; if (s.type === 'poly') { const t = el('input', { type: 'text', value: s.pts.map(p => p.join(',')).join('; '), 'aria-label': 'Corners', title: 'Corners x,y; x,y; … in µm from the centre', onchange: () => { const p = t.value.split(';').map(v => v.split(',').map(Number)).filter(v => v.length === 2 && v.every(isFinite)); if (p.length > 2) change(() => { s.pts = p; }, null, 'list'); else { t.value = s.pts.map(v => v.join(',')).join('; '); RNBX.toast('A polygon needs at least three corners.', 'error'); } } }); x.push(t); }
    if (s.type === 'lattice') { const t = el('input', { type: 'text', value: s.skip || '', placeholder: 'leave out, e.g. 4,4; 1-3,2; *,5', 'aria-label': 'Discs left out', title: 'Discs to leave out: column,row; ranges with -, all with *', onchange: () => change(() => { s.skip = t.value; }, null, 'list') }); x.push(el('div', { class: 'st-row2' }, pick([['sq', 'Square'], ['hex', 'Triangular']], () => s.lat, v => { s.lat = v; }), t)); }
    h.append(card('shape', i, s, el('b', { text: FD().SHAPES[s.type] }), [matRow(s, 'm', true), el('div', { class: 'st-row2' }, ...nf(s, 'x', 'x'), ...nf(s, 'y', 'y'), ...FIELDS[s.type].flatMap(([k, l]) => nf(s, k, l))), ...x])); });
  h.append(el('h4', { text: 'Monitors' }), el('div', { class: 'st-row2 fs-tools' }, ...[['v', '| Upright line'], ['h', '— Flat line'], ['box', '▢ Box']].map(([k, l]) => el('button', { class: 'btn small', type: 'button', text: l, onclick: () => change(() => { d.mons.push(k === 'box' ? { kind: k, name: 'Absorbed', x: 0, y: 0, w: u, h: u, flip: true } : { kind: k, name: 'Monitor ' + (d.mons.length + 1), x: k === 'v' ? U.round(d.w * 0.4, 2) : 0, y: 0, l: U.round(k === 'v' ? d.h * 0.8 : d.w * 0.5, 2) }); sel = { k: 'mon', i: d.mons.length - 1 }; }, null, 'list') })),
    d.probe ? null : el('button', { class: 'btn small', type: 'button', text: '⊕ Probe', title: 'Records the field at a point to find resonances', onclick: () => change(() => { d.probe = { x: 0, y: 0 }; sel = { k: 'probe', i: 0 }; }, null, 'list') })));
  d.mons.forEach((s, i) => { const t = el('input', { type: 'text', value: s.name, 'aria-label': 'Name', oninput: () => { step('mname'); s.name = t.value; save(); if (res && res.series[i]) { res.series[i].name = t.value; results(); } } }), f = el('input', { type: 'checkbox', checked: !!s.flip, onchange: () => change(() => { s.flip = f.checked; }, null, 'list') }); h.append(card('mon', i, s, el('span', { class: 'fs-mname' }, el('span', { style: { color: COL[i % COL.length] }, text: '■' }), t), [el('div', { class: 'st-row2' }, ...nf(s, 'x', 'x'), ...nf(s, 'y', 'y'), ...(s.kind === 'box' ? nf(s, 'w', 'width').concat(nf(s, 'h', 'height')) : nf(s, 'l', 'length'))), el('label', { class: 'st-f row' }, f, el('span', { text: s.kind === 'box' ? 'Count what stays inside (absorbed)' : s.kind === 'h' ? 'Count light going up' : 'Count light going left' }))])); });
  if (d.probe) h.append(card('probe', 0, d.probe, el('b', { text: 'Probe' }), [el('div', { class: 'st-row2' }, ...nf(d.probe, 'x', 'x'), ...nf(d.probe, 'y', 'y'))]));
}

FS.render = host => {
  root = host; if (!root) return; root.innerHTML = ''; const presetBtn = el('button', { class: 'btn small', type: 'button', text: 'Start from ▾', onclick: ev => { const r = ev.currentTarget.getBoundingClientRect(); D.menu([{ title: 'Structures' }].concat(PRESETS.map(p => ({ label: p.name, action: () => FS.setDesign(p.make(), true) }))), r.left, r.bottom + 4, ev.currentTarget); } });
  const name = el('input', { type: 'text', class: 'st-name', value: d.name || '', title: 'Name of the design', oninput: () => { step('name'); d.name = name.value; save(); } });
  root.append(el('div', { class: 'st-head' }, el('div', { class: 'st-title' }, el('b', { text: 'Layer Studio' }), el('span', { class: 'st-sub', text: target ? 'editing a picture in the figure' : 'light in photonic structures (Maxwell, 2D)' })), ST().tabs(), name, presetBtn, D.iconBtn('undo', 'Undo (Ctrl+Z)', FS.undo), D.iconBtn('redo', 'Redo (Ctrl+Y)', FS.redo),
    el('button', { class: 'btn small ghost', type: 'button', text: 'Open…', title: 'Open a saved structure', onclick: openFile }), el('button', { class: 'btn small ghost', type: 'button', text: 'Save', title: 'Save this structure as a file', onclick: () => U.download(new Blob([JSON.stringify({ rnbxFields: 1, design: d }, null, 1)], { type: 'application/json' }), U.slug(d.name || 'fields') + '.rnbxfields.json') }),
    el('button', { class: 'btn small ghost', type: 'button', text: 'CSV', title: 'Spectra and resonances as CSV', onclick: csv }), el('span', { class: 'st-grow' }), el('button', { class: 'btn primary', type: 'button', text: target ? 'Update the figure' : 'Insert into figure', onclick: insertDialog }), D.iconBtn('close', 'Close (Esc): the design is kept for next time', ST().close)));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'fs-svg'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Drawing board: structure, source and monitors');
  views = { left: el('div', { class: 'fs-left' }), stage: el('div', { class: 'fs-stage' }), canvas: el('canvas', { class: 'fs-canvas' }), svg, buttons: el('div', { class: 'st-row2 fs-buttons' }), status: el('div', { class: 'readout fs-status', role: 'status' }), hover: el('div', { class: 'hint', text: '\u00a0' }), res: el('div', {}) }; views.stage.append(views.canvas, svg); pointer(svg);
  root.append(el('div', { class: 'st-body fs-body' }, el('section', { class: 'st-col st-left' }, el('h4', { text: 'Cell and light' }), views.left), el('section', { class: 'st-col st-mid' }, views.buttons, views.stage, views.hover, views.status, el('div', { class: 'hint', html: 'Drag shapes, source and monitors; arrow keys move the selected one by 10 nm, Shift by 100 nm, Delete removes it. Open edges absorb the light. Two dimensions: everything continues for ever out of the drawing, so a real chip has its own losses out of the plane, and a slab index (effective index) is the usual stand-in for its height.' })),
    el('section', { class: 'st-col st-right' }, el('h4', { text: 'Where the light goes' }), views.res)));
  buildLeft(); draw(); results(); if (!auto) { auto = true; window.addEventListener('resize', () => { if (root) draw(); }); }
};
const openFile = () => { const i = el('input', { type: 'file', accept: '.json,application/json', onchange: async () => { const f = i.files[0]; if (!f) return; try { const q = JSON.parse(await f.text()).design; if (!q || !Array.isArray(q.shapes) || !q.src) throw 0; FS.setDesign(Object.assign(base({}), q)); } catch (e) { RNBX.toast('This file does not hold a Fields design.', 'error'); } } }); i.click(); };

/* ---------- out ---------- */
FS.csvText = () => {
  const rows = ['# ' + (d.name || 'Fields') + ' (RNBeamX, Layer Studio, Fields): FDTD, ' + (d.pol === 'Hz' ? 'E in the plane' : 'E out of the plane') + ', cell ' + (res.dx * 1000).toPrecision(4) + ' nm'], ser = chartSpec(); if (ser.length) rows.push(['Wavelength (nm)'].concat(ser.map(s => '"' + s.name.replace(/"/g, '""') + '"')).join(','), ...res.x.map((x, i) => [(x * 1000).toFixed(3), ...ser.map(s => s.y[i].toPrecision(6))].join(',')));
  if (res.res.length) rows.push('# Resonances', 'Wavelength (nm),Q,Relative strength', ...res.res.map(r => [(r.lam * 1000).toFixed(4), isFinite(r.Q) ? r.Q.toPrecision(5) : '', r.amp.toPrecision(3)].join(','))); return rows.join('\n') + '\n';
};
const csv = () => { if (!res) { RNBX.toast('Run the calculation first.'); return; } U.download(new Blob([FS.csvText()], { type: 'text/csv' }), U.slug(d.name || 'fields') + '_fdtd.csv'); };
FS.gifBlob = (W = 420) => { const wave = view === 'wave', n = wave ? 20 : Math.min(120, frames.length), out = []; W = Math.min(W, Math.round(420 * d.w / d.h)) & ~1; let H = 0; for (let i = 0; i < n; i++) { const cv = FS.image(W, wave ? 2 * Math.PI * i / n : i * (frames.length - 1) / Math.max(1, n - 1)); H = cv.height; out.push(cv.getContext('2d').getImageData(0, 0, W, H).data); } return RNBX.gif.encode(out, W, H, 5); };
const gif = () => { stopPlay(); RNBX.toast('Writing the GIF…'); setTimeout(() => { U.download(FS.gifBlob(), U.slug(d.name || 'fields') + '.gif'); buttons(); }, 30); };
FS.insert = (o = {}) => {
  const doc = S.doc, made = []; RNBX.history.checkpoint();
  UI().quiet(() => {
    if (o.pic) { const old = view; if (o.view) view = o.view; const n = d.per ? Math.max(1, Math.min(5, Math.round(0.5 * d.w / d.h))) : 1, cv = FS.image(1200, null, { reps: n }); view = old; const asp = cv.width / cv.height, p = { href: cv.toDataURL('image/png'), aspect: asp, fdtd: U.deepClone(d) };
      if (target && !o.asNew && doc.objects.includes(target)) { Object.assign(target.props, p, { h: target.props.w / asp }); made.push(target); }
      else { const pl = RNBX.arrange.addDataPanel(), w = Math.min(pl.props.w, pl.props.h * 1.25 * asp), im = RNBX.createObject('image', pl.x, pl.y); Object.assign(im.props, p, { w, h: w / asp }); doc.objects.splice(doc.objects.indexOf(pl), 1, im); made.push(im); } }
    if (o.spec && res && !d.cw && chartSpec().length) made.push(RNBX.arrange.addDataPanel({ series: chartSpec(), xlabel: 'Wavelength (nm)', ylabel: 'Fraction of the light' }));
  });
  if (made.length) RNBX.select([made[0].id]); RNBX.changed(); if (RNBX.inspector) RNBX.inspector.build(); U.track('fields-insert'); return made;
};
function insertDialog() {
  const has = res && !d.cw && chartSpec().length, o = { pic: true, spec: !!has && !target, view }, box = (k, t, hint, dis) => { const i = el('input', { type: 'checkbox', checked: o[k], disabled: dis, onchange: () => { o[k] = i.checked; } }); return el('label', { class: 'field row' }, i, el('span', { text: t }), hint ? el('span', { class: 'hint', style: { margin: 0 }, text: hint }) : null); };
  const v = el('select', { onchange: () => { o.view = v.value; } }, [['movie', last ? 'the last field of the movie' : 'the structure'], ['wave', 'the wave at the centre wavelength'], ['int', '|E|² at the centre wavelength']].map(q => el('option', { value: q[0], text: q[1], disabled: q[0] !== 'movie' && !(res && res.map) }))); if (last && res && view === 'movie') o.view = 'wave'; v.value = o.view;
  const go = n => { m.close(); FS.insert(Object.assign({}, o, { asNew: n })); ST().close(); RNBX.toast('Inserted into the figure', '', { label: 'Undo', fn: () => RNBX.history.undo() }); };
  const m = D.modal({ title: target ? 'Update the figure' : 'Insert into the figure', sub: d.name || '', body: el('div', {}, box('pic', 'Picture with outlines and scale bar'), el('label', { class: 'field' }, el('span', { text: 'It shows' }), v), box('spec', 'Spectrum as a data panel', has ? '' : '(run a pulse with monitors first)', !has), el('div', { class: 'hint', text: 'The picture keeps the structure: select it and press “Open in Layer Studio” to change it.' })),
    foot: [target ? el('button', { class: 'btn', type: 'button', text: 'Insert as new', onclick: () => go(true) }) : null, el('button', { class: 'btn primary', type: 'button', text: target ? 'Update' : 'Insert', onclick: () => go(false) })].filter(Boolean) });
}
})();
