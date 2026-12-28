/* ═══════════════════════════════════════════════════════════
   RNBeamX — engine/optimise.js
   Optimiser: adjusts chosen positions, angles and settings until
   the traced setup reaches a goal at a detector or a fibre.

   A goal is turned into one number (the cost, lower is better):
   - the light reaches the target: the goal itself (power fraction,
     coupling, spot, offset…), with a very small preference for a
     centred beam so that a flat optimum still has one answer;
   - no light reaches it: how far the nearest beam passes from it,
     so that the search is led towards the target.
   Optics and detectors left without light count against a solution
   (goal.all, on unless false): otherwise the cheapest "repair" of a
   misaligned setup is a beam that skips the parts in between.
   The search is a seeded differential evolution inside the ranges
   the user sets, then Nelder–Mead from the best point and from the
   start. If one adjustment alone does as well, that one is the answer. The start is always a candidate: the answer is never worse.

   Pure functions: document in, numbers out. The input document is
   never changed (OP.apply writes a solution into a document).
═══════════════════════════════════════════════════════════ */
(function () {
'use strict';
const RNBX = window.RNBX = window.RNBX || {};
const U = RNBX.util, V = U.v, OP = RNBX.optimise = {};

/* kind: what the target is; settingsOnly: moving parts could "win" by losing the beam */
OP.GOALS = [
  { id: 'power', name: 'Most power on the detector', target: 'det' },
  { id: 'align', name: 'Beam centred and square on the detector', target: 'det' },
  { id: 'centre', name: 'Beam centred on the detector', target: 'det' },
  { id: 'spot', name: 'Smallest spot on the detector', target: 'det' },
  { id: 'size', name: 'Spot of a given size', target: 'det', value: { label: 'Spot radius', unit: 'mm', def: 0.5, min: 0 } },
  { id: 'couple', name: 'Most light into a fibre', target: 'fibre' },
  { id: 'level', name: 'Power set to a value', target: 'det', value: { label: 'Power', unit: 'mW', def: 1, min: 0 } },
  { id: 'dark', name: 'Least power on the detector (extinction)', target: 'det', settingsOnly: true },
  { id: 'bright', name: 'Bright fringe (most interfering power)', target: 'det' },
  { id: 'darkfringe', name: 'Dark fringe (least interfering power)', target: 'det', settingsOnly: true },
];
OP.goal = id => OP.GOALS.find(g => g.id === id);

/* ---------- what can be adjusted ----------
   x / y: shift along the part's own axes; rot: turn; everything else is a property.
   Values are what the user reads: moves in physical mm and turns in degrees from the
   present place (0 = as drawn), properties as they are.                             */
const PROPS = {
  f: { name: 'focal length', design: true, range: v => (v ? [Math.min(v / 2, 2 * v), Math.max(v / 2, 2 * v)] : null) },
  angle: { name: 'angle', range: v => [v - 90, v + 90] },
  retardance: { name: 'retardance', design: true, range: () => [0, 360] },
  polAngle: { name: 'polarisation angle', range: v => [v - 90, v + 90] },
  R: { name: 'reflectance', design: true, range: () => [0, 1] },
  piezo: { name: 'piezo displacement', range: v => [v - 500, v + 500] },
  tilt: { name: 'fine tilt', range: v => [v - 3, v + 3] },
  scan: { name: 'scan angle', range: v => [v - 5, v + 5] },
  detune: { name: 'detuning', range: () => [-0.5, 0.5] },
  lambda: { name: 'wavelength', design: true, range: v => [v - 10, v + 10] },
  inLens: { name: 'coupling lens focal length', design: true, range: v => [1, Math.max(20, 3 * (v || 0))] },
};
const nameOf = o => {
  const d = RNBX.lib.get(o.type) || {};
  const lab = o.label && o.label.text && RNBX.text ? RNBX.text.fill(o.label.text, o.props).replace(/[_^{}\\]/g, '').replace(/\s*\n\s*/g, ' ') : '';
  return lab || o.props.name || o.kindName || d.name || o.type;
};
const holdsOptics = o => o.type === 'group' ? (o.props.children || []).some(holdsOptics) : (d => !!(d && (d.optics || d.source) && !d.annotation && !d.connection))(RNBX.lib.get(o.type));
OP.variables = doc => {
  const out = [], sc = doc.style.scale || 10;
  doc.objects.forEach(o => {
    const d = RNBX.lib.get(o.type);
    if (!d || o.hidden || o.drawOnly || o.locked) return;
    const optic = holdsOptics(o), part = nameOf(o), base = { obj: o.id, part, source: !!d.source, det: d.category === 'Detectors' };
    if (optic) {
      out.push(Object.assign({ key: 'x', name: 'move along its axis', unit: 'mm', move: true, now: 0, lo: -2 * sc, hi: 2 * sc }, base));
      out.push(Object.assign({ key: 'y', name: 'move across its axis', unit: 'mm', move: true, now: 0, lo: -0.5 * sc, hi: 0.5 * sc }, base));
      out.push(Object.assign({ key: 'rot', name: 'turn', unit: '°', move: true, now: 0, lo: -5, hi: 5 }, base));
    }
    if (!optic && o.type !== 'fiber') return;
    (d.params || []).forEach(p => {
      const k = PROPS[p.key];
      if (!k || (p.type !== 'number' && p.type !== 'range')) return;
      if (p.show && !p.show(o.props)) return;
      const v = +o.props[p.key];
      if (o.props[p.key] == null || !Number.isFinite(v)) return;
      let r = k.range(v);
      if (!r) return;
      if (p.min != null) r = [Math.max(p.min, r[0]), Math.max(p.min, r[1])];
      if (p.max != null) r = [Math.min(p.max, r[0]), Math.min(p.max, r[1])];
      if (!(r[1] > r[0])) return;
      out.push(Object.assign({ key: p.key, name: k.name, unit: p.unit || '', design: !!k.design, now: v, lo: Math.min(r[0], v), hi: Math.max(r[1], v), min: p.min, max: p.max }, base));
    });
  });
  return out.map(v => Object.assign(v, { id: v.obj + '|' + v.key }));
};
/* parts of a goal's list that make sense to adjust */
OP.allowed = (vars, goal) => (OP.goal(goal.id) || {}).settingsOnly ? vars.filter(v => !v.move && !['tilt', 'scan', 'f'].includes(v.key)) : vars;

/* write values into a document whose objects still sit at the start (start: id → {x, y, rot}) */
const startOf = (doc, vars) => { const m = {}; vars.forEach(v => { const o = doc.objects.find(q => q.id === v.obj); if (o) m[v.obj] = { o, x: o.x, y: o.y, rot: o.rot || 0 }; }); return m; };
const put = (start, vars, vals, sc) => {
  Object.values(start).forEach(s => { s.o.x = s.x; s.o.y = s.y; s.o.rot = s.rot; });
  vars.forEach((v, i) => {
    const s = start[v.obj]; if (!s) return;
    if (v.key === 'rot') s.o.rot = s.rot + vals[i];
    else if (v.key === 'x' || v.key === 'y') {
      const a = U.rad(s.rot), l = vals[i] / sc;                    // along the axes as drawn, before any turn
      s.o.x += (v.key === 'x' ? Math.cos(a) : -Math.sin(a)) * l; s.o.y += (v.key === 'x' ? Math.sin(a) : Math.cos(a)) * l;
    } else s.o.props[v.key] = vals[i];
  });
};
OP.apply = (doc, vars, vals) => put(startOf(doc, vars), vars, vals, doc.style.scale || 10);

/* ---------- reading the traced setup ---------- */
const sourcePower = tr => { const by = {}; tr.segments.forEach(s => { if (s.s0 < 1e-9 && !s.ghost && !s.emitted) by[s.src] = (by[s.src] || 0) + s.P; }); return Object.values(by).reduce((a, b) => a + b, 0); };
/* nearest pass of any beam to a point (drawn mm) */
const missOf = (tr, o) => {
  let best = Infinity;
  tr.segments.forEach(s => {
    if (s.ghost || s.vertical) return;
    const ab = V.sub(s.b, s.a), L2 = V.dot(ab, ab), t = L2 > 0 ? U.clamp(V.dot(V.sub([o.x, o.y], s.a), ab) / L2, 0, 1) : 0;
    best = Math.min(best, V.dist([o.x, o.y], V.add(s.a, V.mul(ab, t))));
  });
  return Number.isFinite(best) ? best : 1e4;
};
/* everything a goal can ask about the light at a detector or coupler (physical mm, mW, degrees) */
OP.measure = (doc, goal, tr) => {
  tr = tr || RNBX.trace(doc);
  const g = OP.goal(goal.id), sc = doc.style.scale || 10;
  const fibre = g.target === 'fibre' ? doc.objects.find(o => o.id === goal.target) : null;
  const o = doc.objects.find(q => q.id === (fibre ? fibre.props.from : goal.target));
  if (!o) return null;
  const h = tr.hits[o.id], m = { P: h ? h.P : 0, Pcoh: h ? h.Pcoh : 0, Psrc: sourcePower(tr), miss: null, pending: !!(h && h.pending) || Object.values(tr.hits).some(x => x.pending) };
  if (fibre) {
    const cp = tr.coupling[fibre.id];
    m.eta = cp ? cp.eta : 0; m.Pin = m.P; m.P = cp ? cp.Pin * cp.eta : 0;
  }
  if (goal.all !== false) m.unlit = unlit(doc, tr);
  if (!h || !(h.P > 0)) { m.miss = missOf(tr, o) * sc; return m; }
  const img = (h.img || []).filter(i => i.P > 0), W = img.reduce((s, i) => s + i.P, 0);
  if (W > 0) {
    const ax = U.dirToWorld(o, [1, 0]), ay = U.dirToWorld(o, [0, 1]);
    const ys = img.map(i => V.dot(V.sub(i.o, [o.x, o.y]), ay) * sc), an = img.map(i => U.deg(Math.atan2(V.dot(i.d, ay), V.dot(i.d, ax))));
    const mean = f => img.reduce((s, i, k) => s + i.P * f(k), 0) / W;
    m.y = mean(k => ys[k]); m.yRms = Math.sqrt(mean(k => ys[k] * ys[k])); m.angle = mean(k => an[k]); m.angleRms = Math.sqrt(mean(k => an[k] * an[k]));
    if (h.rays && h.rays.length > 1) {                              // ray bundle: RMS spot, each object point by itself
      const fans = {}; h.rays.forEach(r => (fans[r.fan || ''] = fans[r.fan || ''] || []).push(r.y * sc));
      let ss = 0, n = 0; Object.values(fans).forEach(a => { const c = a.reduce((s, v) => s + v, 0) / a.length; a.forEach(v => { ss += (v - c) * (v - c); n++; }); });
      m.spot = Math.sqrt(ss / n); m.rays = h.rays.length; m.spotKind = 'RMS ray spot';
    } else { m.spot = img.slice().sort((a, b) => b.P - a.P)[0].w; m.spotKind = 'beam radius (1/e²)'; }
  }
  return m;
};
/* a part the light is meant to meet: a detector, or an optic that does something to a beam (not a box, stage or chopper wheel) */
const meetsLight = o => {
  if (o.type === 'group') return (o.props.children || []).some(meetsLight);
  const d = RNBX.lib.get(o.type);
  if (!d || d.source || d.annotation || d.connection || !d.optics) return false;
  if (d.category === 'Detectors') return o.type !== 'beamdump' && o.type !== 'powermeter';
  let s = []; try { s = d.optics(o.props) || []; } catch (e) { /* parts that need the scene are left out */ }
  return s.some(q => q.mask || !['absorb', 'pass', 'aperture'].includes(q.kind));
};
/* optics and detectors that no beam reaches, and how near the closest of them is missed (drawn mm) */
const unlit = (doc, tr) => {
  const lit = new Set(); tr.segments.forEach(s => { if (s.obj && !s.ghost) lit.add(s.obj); });
  Object.keys(tr.hits).forEach(id => { if (tr.hits[id].P > 0) lit.add(id); });
  doc.objects.forEach(o => { if (o.type === 'fiber' && (lit.has(o.props.from) || lit.has(o.props.to))) { lit.add(o.props.from); lit.add(o.props.to); } });   // the far end of a lit fibre
  const dark = doc.objects.filter(o => { return !(lit.has(o.id) || o.hidden || o.drawOnly) && meetsLight(o); });
  return { n: dark.length, names: dark.map(nameOf), miss: dark.length ? Math.min(...dark.map(o => missOf(tr, o))) : 0 };
};
const LEVER = 100;    // mm: an angle error counts as the offset it makes over this length
/* one number, lower is better. ref: the measurement at the start (light already there must not be thrown away) */
OP.cost = (m, goal, ref) => {
  if (!m) return Infinity;
  const src = m.Psrc || 1, dark = goal.id === 'dark' || goal.id === 'darkfringe';
  const left = m.unlit && !dark && m.unlit.n ? 1e3 * m.unlit.n + (m.miss != null ? Math.min(900, m.unlit.miss) : 0) : 0;   // the pull towards dark parts ends once the target has light
  if (m.miss != null && !dark) return 1e6 + m.miss + left;
  const off = m.yRms == null ? 0 : 1e-7 * m.yRms * m.yRms;
  const keep = ref && ref.P > 0 ? 1e3 * Math.max(0, 0.98 - m.P / ref.P) : 0;       // spot and alignment goals keep the light
  const c = (() => { switch (goal.id) {
    case 'power': return 1 - m.P / src + off;
    case 'couple': return 1 - m.P / src + off;
    case 'level': return Math.abs(m.P - goal.value) / src + off;
    case 'dark': return m.P / src;
    case 'bright': return 1 - m.Pcoh / src;
    case 'darkfringe': return m.Pcoh / src;
    case 'centre': return m.yRms == null ? 1e5 : Math.hypot(m.yRms, m.angleRms > 80 ? 1e3 : 0) + keep;
    case 'align': return m.yRms == null ? 1e5 : Math.hypot(m.yRms, LEVER * U.rad(m.angleRms)) + keep;
    case 'spot': return m.spot == null ? 1e5 : m.spot + keep + off;
    case 'size': return m.spot == null ? 1e5 : Math.abs(m.spot - goal.value) + keep + off;
    default: return Infinity;
  } })();
  return c + left;
};

/* ---------- search ---------- */
const rng = seed => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const evaluator = (doc, goal, vars) => {
  const d = JSON.parse(JSON.stringify(doc)), start = startOf(d, vars), sc = d.style.scale || 10;
  const at = vals => { put(start, vars, vals, sc); return OP.measure(d, goal); };
  const ref = at(vars.map(v => v.now));
  return { at, ref, cost: vals => OP.cost(at(vals), goal, ref) };
};
/* Nelder–Mead in the unit box */
function* simplex(x0, step, maxEval) {
  const n = x0.length, clip = x => x.map(v => U.clamp(v, 0, 1));
  let P = [{ x: x0.slice(), c: yield x0 }], used = 1;
  for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] += x[i] + step <= 1 ? step : -step; const q = clip(x); P.push({ x: q, c: yield q }); used++; }
  while (used < maxEval) {
    P.sort((a, b) => a.c - b.c);
    const best = P[0], worst = P[n], size = Math.max(...P.slice(1).map(p => Math.max(...p.x.map((v, i) => Math.abs(v - best.x[i])))));
    if (size < 1e-9 || (Math.abs(worst.c - best.c) <= 1e-13 * (1 + Math.abs(best.c)) && size < 1e-5)) break;
    const cen = best.x.map((_, i) => P.slice(0, n).reduce((s, p) => s + p.x[i], 0) / n);
    const go = k => clip(cen.map((v, i) => v + k * (worst.x[i] - v)));
    let x = go(-1), c = yield x; used++;
    if (c < best.c) { const x2 = go(-2), c2 = yield x2; used++; P[n] = c2 < c ? { x: x2, c: c2 } : { x, c }; }
    else if (c < P[n - 1].c) P[n] = { x, c };
    else {
      const x2 = go(c < worst.c ? -0.5 : 0.5), c2 = yield x2; used++;
      if (c2 < Math.min(c, worst.c)) P[n] = { x: x2, c: c2 };
      else for (let i = 1; i <= n; i++) { const q = P[i].x.map((v, j) => best.x[j] + (v - best.x[j]) / 2); P[i] = { x: q, c: yield q }; used++; }
    }
  }
  P.sort((a, b) => a.c - b.c);
  return P[0];
}
/* vars: from OP.variables, with lo / hi as the user set them. Resolves to the solution. */
OP.run = async (doc, { goal, vars, seed = 11, budget, onProgress, cancelled } = {}) => {
  if (!vars || !vars.length) throw new Error('Choose at least one thing to adjust.');
  if (vars.some(v => !(v.hi > v.lo))) throw new Error('Each range needs a "to" value above its "from" value.');
  const E = evaluator(doc, goal, vars), n = vars.length;
  if (!E.ref) throw new Error('Choose a detector or fibre as the target.');
  if (E.ref.pending) throw new Error('A patterned structure in the beam is still being calculated. Try again in a moment.');
  const real = u => vars.map((v, i) => v.lo + u[i] * (v.hi - v.lo));
  const u0 = vars.map(v => U.clamp((v.now - v.lo) / (v.hi - v.lo), 0, 1));
  const total = budget || Math.min(6000, 500 + 500 * n), rnd = rng(seed);
  const cost0 = E.cost(vars.map(v => v.now));
  let evals = 1, best = { x: u0, c: cost0, v: vars.map(v => v.now) }, tick = Date.now();
  const f = u => { evals++; const v = real(u), c = E.cost(v); if (c < best.c) best = { x: u.slice(), c, v }; return c; };
  const breathe = async () => { if (Date.now() - tick < 30) return; if (onProgress) onProgress(Math.min(1, evals / total)); await new Promise(r => setTimeout(r, 0)); tick = Date.now(); if (cancelled && cancelled()) throw new Error('Stopped.'); };
  const drive = async (x, step, max) => { const g = simplex(x, step, max); let s = g.next(); while (!s.done) { s = g.next(f(s.value)); await breathe(); } return s.value; };
  // 0 · each variable alone (the simplest repair)
  const single = [];
  for (let i = 0; i < n; i++) {
    const at = t => { const v = vars.map(q => q.now); v[i] = vars[i].lo + t * (vars[i].hi - vars[i].lo); evals++; return { c: E.cost(v), v, t }; };
    let b = { c: cost0, v: vars.map(q => q.now), t: u0[i] };
    for (let k = 0; k <= 96; k++) { const q = at(k / 96); if (q.c < b.c) b = q; await breathe(); }
    const g = simplex([b.t], 1 / 96, 90); let s = g.next();
    while (!s.done) { const q = at(s.value[0]); if (q.c < b.c) b = q; s = g.next(q.c); await breathe(); }
    single.push(b);
    if (b.c < best.c) { const x = u0.slice(); x[i] = b.t; best = { x, c: b.c, v: b.v }; }
  }
  // 1 · differential evolution over the whole range (the first members: the start, then a Latin hypercube)
  const NP = Math.max(16, 10 * n), cols = vars.map(() => { const a = [...Array(NP).keys()]; for (let i = NP - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; });
  const pop = [], from = evals;
  for (let i = 0; i < NP; i++) { const x = i ? cols.map(c => (c[i] + rnd()) / NP) : u0.slice(); pop.push({ x, c: f(x) }); await breathe(); }
  while (evals - from < total * 0.6) {
    for (let i = 0; i < NP; i++) {
      const pick = () => pop[Math.floor(rnd() * NP)], a = pick(), b = pick(), t = pop[i], F = 0.4 + 0.5 * rnd(), jr = Math.floor(rnd() * n), lead = rnd() < 0.5 ? best.x : pick().x;
      const x = t.x.map((v, j) => { if (j !== jr && rnd() > 0.85) return v; let w = lead[j] + F * (a.x[j] - b.x[j]); if (w < 0) w = -w; if (w > 1) w = 2 - w; return U.clamp(w, 0, 1); });
      const c = f(x); if (c <= t.c) pop[i] = { x, c };
      await breathe();
    }
    if (Math.max(...vars.map((_, j) => Math.max(...pop.map(p => p.x[j])) - Math.min(...pop.map(p => p.x[j])))) < 1e-4) break;
  }
  // 2 · polish: from the best point (restarted, so a collapsed simplex cannot stall it) and from the start
  await drive(best.x, 0.05, 160 * n);
  await drive(u0, 0.1, 80 * n);
  await drive(best.x, 0.002, 160 * n);
  const one = single.slice().sort((a, b) => a.c - b.c)[0];
  if (one && one.c < cost0 && one.c <= best.c + 1e-4) best = { x: best.x, c: one.c, v: one.v };
  // 3 · leave alone whatever did not matter
  const vals = best.v.slice(), slack = 1e-9 + 1e-6 * Math.abs(cost0 < 1e6 ? cost0 - best.c : 0);
  vars.forEach((v, i) => { const t = vals.slice(); t[i] = v.now; if (vals[i] !== v.now && v.now >= v.lo && v.now <= v.hi && E.cost(t) <= best.c + slack) vals[i] = v.now; });
  // readable values: seven significant digits of the range
  vars.forEach((v, i) => { if (vals[i] === v.now) return; const q = Math.pow(10, Math.ceil(Math.log10(v.hi - v.lo)) - 7); vals[i] = +(Math.round(vals[i] / q) * q).toPrecision(12); });
  const after = E.at(vals), cost1 = OP.cost(after, goal, E.ref), moved = cost1 < cost0 - 1e-12 * (1 + Math.abs(cost0));
  const final = moved ? vals : vars.map(v => v.now);
  return {
    goal, before: E.ref, after: moved ? after : E.ref, cost0, cost1: moved ? cost1 : cost0, evals, improved: moved, reached: (moved ? after : E.ref).miss == null,
    vars: vars.map((v, i) => { const span = v.hi - v.lo; return Object.assign({}, v, { value: final[i], changed: final[i] !== v.now, atLimit: final[i] !== v.now && (final[i] - v.lo < 1e-4 * span || v.hi - final[i] < 1e-4 * span), room: moved || cost0 < 1e6 ? room(E, goal, vars, final, i) : null }); }),
  };
};
/* how far one value can stray from the optimum before a tenth of the power is lost (power goals only) */
function room(E, goal, vars, vals, i) {
  if (goal.id !== 'power' && goal.id !== 'couple') return null;
  const P0 = E.at(vals).P; if (!(P0 > 0)) return null;
  const side = s => {
    const span = vars[i].hi - vars[i].lo, ok = d => { const t = vals.slice(); t[i] += s * d; const m = E.at(t); return m.P >= 0.9 * P0; };
    if (ok(span)) return Infinity;
    let a = 0, b = span; for (let d = span / 4096; d < span; d *= 2) { if (!ok(d)) { b = d; break; } a = d; }
    for (let k = 0; k < 18; k++) { const c = (a + b) / 2; if (ok(c)) a = c; else b = c; }
    return a;
  };
  const r = [side(-1), side(1)];
  return Number.isFinite(Math.min(...r)) ? r : null;             // [towards lower values, towards higher]; Infinity = the whole range
}
/* ---------- suggestions: which variables help this goal? ----------
   Each is tried alone across its range (turns in finer steps: a small angle can lose the beam). Sources and detectors are left out
   (moving the detector to the beam is rarely the point); changing the design (another
   focal length or coating) counts for less than adjusting what is there.              */
OP.suggest = (doc, goal, max = 3) => {
  const vars = OP.allowed(OP.variables(doc), goal).filter(v => !v.det && (!v.source || v.key === 'polAngle'));
  const E = evaluator(doc, goal, vars);
  if (!E.ref) return [];
  const now = vars.map(v => v.now), c0 = E.cost(now);
  const scored = vars.map((v, i) => {
    let gain = 0, reach = 0;
    const N = v.key === 'rot' ? 40 : 8, ks = [0.004]; for (let k = 1; k <= N; k++) ks.push(k / N);
    ks.forEach(k => [v.lo, v.hi].forEach(end => { const t = now.slice(); t[i] = v.now + k * (end - v.now); if (t[i] === v.now) return; const c = E.cost(t); gain = Math.max(gain, c0 - c); reach = Math.max(reach, Math.min(1, Math.abs(c - c0))); }));
    return { v, s: (gain + 1e-3 * reach) * (v.design ? 0.3 : 1) };
  }).filter(q => q.s > 1e-7).sort((a, b) => b.s - a.s);
  const top = scored.length ? scored[0].s : 0, pick = [];
  scored.forEach(q => { if (pick.length < max && q.s > 1e-4 * top && !pick.some(p => p.v.obj === q.v.obj)) pick.push(q); });
  if (pick.length < 2) scored.forEach(q => { if (pick.length < Math.min(2, max) && !pick.includes(q) && q.s > 0.01 * top) pick.push(q); });
  return pick.map(q => q.v);
};
/* targets a goal can use */
OP.targets = (doc, goalId) => doc.objects.filter(o => {
  const d = RNBX.lib.get(o.type);
  if (!d || o.hidden) return false;
  return OP.goal(goalId).target === 'fibre' ? o.type === 'fiber' && o.props.couple === 'mode' : d.category === 'Detectors' || d.fiberSink;
});
OP.nameOf = nameOf;
})();
