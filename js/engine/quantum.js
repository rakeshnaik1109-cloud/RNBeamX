/* ═══════════════════════════════════════════════════════════
   RNBeamX — engine/quantum.js
   Quantum optics with photon pairs (SPDC).

   A pair crystal sends out a signal and an idler photon in the
   polarisation state |ψ⟩ = Σ ψ_ab |a⟩|b⟩ (a, b = H, V). The tracer
   carries each photon through the drawn setup, once as H and once as V,
   and gives for every path to a detector its Jones vector, phase and
   optical path length. With them, the amplitude for "one photon at D1,
   one at D2" is the sum of two ways to do it,
     signal → D1, idler → D2   and   idler → D1, signal → D2,
   which interfere when nothing could tell them apart: that gives the
   Hong–Ou–Mandel dip, Bell correlations and Franson fringes alike.

   Spectrum: the pump is narrow, so ω_s + ν and ω_i − ν are paired; |f(ν)|²
   is a Gaussian of rms σ. Two ways with arrival-time differences t, t'
   overlap by exp(−σ²(t − t')²/2), and with the frequencies exchanged
   (detuning δ = ω_i − ω_s) by exp(−δ²/8σ²) more. A mode overlap at each
   detector counts beams that do not lie on top of each other.

   One pair at a time; two pairs in one time window appear as accidental
   coincidences, S1·S2·τ. Pure functions: document in, numbers out.
═══════════════════════════════════════════════════════════ */
(function () {
'use strict';
const RNBX = window.RNBX = window.RNBX || {};
const U = RNBX.util, V = U.v, Q = RNBX.quantum = {};
const PI = Math.PI, C_MM = 299792458e3, C_NM = 299792458e9, HC = 1.98644586e-16;          // mm/s, nm/s, J·nm (h·c)

/* ---------- states ---------- */
const h = Math.SQRT1_2;
Q.STATES = [
  ['phi+', '|Φ⁺⟩ = (HH + VV)/√2', [[h, 0], [0, h]]], ['phi-', '|Φ⁻⟩ = (HH − VV)/√2', [[h, 0], [0, -h]]],
  ['psi+', '|Ψ⁺⟩ = (HV + VH)/√2', [[0, h], [h, 0]]], ['psi-', '|Ψ⁻⟩ = (HV − VH)/√2', [[0, h], [-h, 0]]],
  ['HH', 'HH (type I, not entangled)', [[1, 0], [0, 0]]], ['VV', 'VV (type I, not entangled)', [[0, 0], [0, 1]]], ['HV', 'HV (type II, not entangled)', [[0, 1], [0, 0]]],
];
Q.isProduct = id => ['HH', 'VV', 'HV'].includes(id);
/* a mixture of pure states [{w, psi}]: the chosen state with weight `purity`, the rest white noise (Werner state) */
Q.state = (id, purity = 1) => {
  const s = Q.STATES.find(q => q[0] === id) || Q.STATES[0], p = U.clamp(purity, 0, 1), out = p > 0 ? [{ w: p, psi: s[2] }] : [];
  if (p < 1) [[0, 0], [0, 1], [1, 0], [1, 1]].forEach(([a, b]) => { const m = [[0, 0], [0, 0]]; m[a][b] = 1; out.push({ w: (1 - p) / 4, psi: m }); });
  return out;
};

/* rms spectral width of one photon (rad/s) from its bandwidth (FWHM, nm) */
Q.sigma = (bwNm, lamNm) => 2 * PI * C_NM * Math.max(1e-9, bwNm) / (lamNm * lamNm) / (2 * Math.sqrt(2 * Math.LN2));
/* the path difference (mm) at which a two-photon dip has recovered to 1 − 1/e of its depth */
Q.dipWidth = sig => C_MM / (Math.SQRT2 * sig);

/* ---------- from the drawing ----------
   Paths of both photons of one crystal to every detector: [{who, pol, det, L, ph, e, env, o, d, w, lam}] */
Q.paths = (doc, id) => {
  const quiet = Object.assign({}, doc, { style: Object.assign({}, doc.style, { ghosts: 'off' }) }), out = []; let info = null;
  for (const pol of [0, 1]) {
    const tr = RNBX.trace(quiet, { probe: pol });
    info = tr.pairs[id] || info;
    Object.keys(tr.hits).forEach(det => (tr.hits[det].img || []).forEach(b => {
      if (!b.pair || b.pair.id !== id) return;
      const p = { who: b.pair.who, pol, det, L: b.opl, ph: b.ph, o: b.o, d: b.d, w: b.w, lam: b.lambda };
      if (b.E) out.push(Object.assign(p, { e: b.E, env: b.dep ? b.dep + ':' + pol : '' }));
      else { const a = { re: Math.sqrt(b.P / 2), im: 0 }, z = { re: 0, im: 0 }; out.push(Object.assign({}, p, { e: [a, z], env: b.dep + ':' + pol + 'x' }), Object.assign({}, p, { e: [z, a], env: b.dep + ':' + pol + 'y' })); }
    }));
  }
  return info ? { info, list: out, scale: doc.style.scale || 10, mixed: out.some(p => p.env) } : null;
};

/* amplitude overlap of two beams that reach the same detector: offset (mm) and angle between them */
const modeOverlap = (a, b, sc) => {
  if (a === b) return 1;
  const w = Math.sqrt((a.w * a.w + b.w * b.w) / 2) || 1e-3, dx = V.dot(V.sub(a.o, b.o), V.perp(a.d)) * sc, th = Math.asin(U.clamp(V.cross(a.d, b.d), -1, 1)), back = V.dot(a.d, b.d) < 0;
  return back ? 0 : Math.exp(-dx * dx / (2 * w * w) - Math.pow(PI * w * th / (a.lam * 1e-6), 2) / 2);
};
const dotc = (a, b) => ({ re: a[0].re * b[0].re + a[0].im * b[0].im + a[1].re * b[1].re + a[1].im * b[1].im, im: a[0].im * b[0].re - a[0].re * b[0].im + a[1].im * b[1].re - a[1].re * b[1].im });      // Σ a·b*

const physics = P => { const { lamS, lamI, bw, pumpLc } = P.info; return { sig: Q.sigma(bw, lamS), del: 2 * PI * C_NM * (1 / lamI - 1 / lamS), Lp: Math.max(1e-6, pumpLc * 1000), sc: P.scale }; };

/* probability that one pair gives a photon at d1 and one at d2 (at the same detector: both there).
   win (s): coincidence window around the electronic delay that catches the most pairs. */
Q.joint = (P, state, d1, d2, win = Infinity) => {
  const f = physics(P), at = (who, det) => P.list.filter(p => p.who === who && p.det === det), T = [];
  at('s', d1).forEach(a => at('i', d2).forEach(b => T.push({ x: a, y: b, s: a, i: b, m: 0, t: (a.L - b.L) / C_MM })));
  at('i', d1).forEach(a => at('s', d2).forEach(b => T.push({ x: a, y: b, s: b, i: a, m: f.del, t: (a.L - b.L) / C_MM })));
  if (!T.length) return 0;
  T.forEach(k => { k.p = V2(k.x.e) * V2(k.y.e); k.ph = k.x.ph + k.y.ph - k.m * k.t; k.S = (k.x.L + k.y.L) / 2; });
  let use = T;
  if (win < Infinity) {
    let t0 = 0, best = -1; T.forEach(k => { const s = T.reduce((a, q) => a + (Math.abs(q.t - k.t) <= win / 2 ? q.p : 0), 0); if (s > best) { best = s; t0 = k.t; } });
    use = T.filter(k => Math.abs(k.t - t0) <= win / 2);
  }
  let tot = 0;
  for (let i = 0; i < use.length; i++) for (let j = 0; j <= i; j++) {
    const k = use[i], l = use[j];
    if (k.x.env !== l.x.env || k.y.env !== l.y.env) continue;
    let w = 0; for (const c of state) w += c.w * c.psi[k.s.pol][k.i.pol] * c.psi[l.s.pol][l.i.pol];
    if (!w) continue;
    const dt = k.t - l.t, dm = k.m - l.m, dS = (k.S - l.S) / f.Lp;
    const g = i === j ? 1 : Math.exp(-dm * dm / (8 * f.sig * f.sig) - f.sig * f.sig * dt * dt / 2 - dS * dS) * modeOverlap(k.x, l.x, f.sc) * modeOverlap(k.y, l.y, f.sc);
    if (g < 1e-12) continue;
    const a = dotc(k.x.e, l.x.e), b = dotc(k.y.e, l.y.e), re = a.re * b.re - a.im * b.im, im = a.re * b.im + a.im * b.re, ph = k.ph - l.ph + (k.m + l.m) / 2 * dt;
    tot += (i === j ? 1 : 2) * w * g * (re * Math.cos(ph) - im * Math.sin(ph));
  }
  return Math.max(0, tot) * (d1 === d2 ? 0.5 : 1);
};
const V2 = e => e[0].re * e[0].re + e[0].im * e[0].im + e[1].re * e[1].re + e[1].im * e[1].im;

/* mean number of signal ('s') or idler ('i') photons of one pair that reach a detector */
Q.single = (P, state, who, det) => {
  const f = physics(P), T = P.list.filter(p => p.who === who && p.det === det); let tot = 0;
  for (let i = 0; i < T.length; i++) for (let j = 0; j <= i; j++) {
    const k = T[i], l = T[j]; if (k.env !== l.env) continue;
    let w = 0; for (const c of state) for (const o of [0, 1]) w += c.w * (who === 's' ? c.psi[k.pol][o] * c.psi[l.pol][o] : c.psi[o][k.pol] * c.psi[o][l.pol]);
    if (!w) continue;
    const dt = (k.L - l.L) / C_MM, dS = (k.L - l.L) / 2 / f.Lp, g = i === j ? 1 : Math.exp(-f.sig * f.sig * dt * dt / 2 - dS * dS) * modeOverlap(k, l, f.sc), a = dotc(k.e, l.e);
    tot += (i === j ? 1 : 2) * w * g * (a.re * Math.cos(k.ph - l.ph) - a.im * Math.sin(k.ph - l.ph));
  }
  return Math.max(0, tot);
};

/* ---------- counting ---------- */
Q.DEFAULTS = { eta: 0.6, dark: 100, window: 1 };                         // detector efficiency, dark counts per second, window in ns
const isDet = o => { const d = RNBX.lib.get(o.type); return d && !o.hidden && d.category === 'Detectors' && o.type !== 'beamdump'; };
Q.crystals = doc => doc.objects.filter(o => o.type === 'spdc' && !o.hidden && !o.drawOnly);
Q.detectors = (doc, P) => doc.objects.filter(o => isDet(o) && (!P || P.list.some(p => p.det === o.id)));
Q.nameOf = o => { const d = RNBX.lib.get(o.type) || {}, t = o.label && o.label.text && RNBX.text ? RNBX.text.fill(o.label.text, o.props).replace(/[_^{}\\]/g, '').replace(/\s*\n\s*/g, ' ') : ''; return t || d.name || o.type; };

/* the crystal, its state and its pair rate in this document */
Q.setup = (doc, id) => {
  const xs = Q.crystals(doc), x = xs.find(o => o.id === id) || xs[0]; if (!x) return null;
  const P = Q.paths(doc, x.id); if (!P) return { crystal: x, P: null };
  return { crystal: x, P, state: Q.state(x.props.state, x.props.purity), rate: P.info.rate, dets: Q.detectors(doc, P) };
};
/* singles, coincidences and accidentals at two detectors (counts per second) */
Q.counts = (su, d1, d2, opt = {}) => {
  const o = Object.assign({}, Q.DEFAULTS, opt), win = o.window * 1e-9, { P, state, rate } = su;
  const S = d => o.eta * rate * (Q.single(P, state, 's', d) + Q.single(P, state, 'i', d)) + +o.dark;
  const p = Q.joint(P, state, d1, d2, win), S1 = S(d1), S2 = S(d2), C = o.eta * o.eta * rate * p, A = S1 * S2 * win;
  return { p, S1, S2, C, A, N: C + A, car: A > 0 ? C / A : Infinity };
};
/* the two detectors with the most pairs between them */
Q.bestPair = su => { let best = null; su.dets.forEach((a, i) => su.dets.slice(i + 1).forEach(b => { const p = Q.joint(su.P, su.state, a.id, b.id); if (!best || p > best.p + 1e-12) best = { p, a: a.id, b: b.id }; })); return best; };
/* heralded autocorrelation g²(0) = N_HAB N_H / (N_HA N_HB): one pair cannot give three clicks, so triples are accidental */
Q.heralded = (su, hd, opt = {}) => {
  const o = Object.assign({}, Q.DEFAULTS, opt), win = o.window * 1e-9, r = su.dets.filter(d => d.id !== hd).map(d => ({ id: d.id, c: Q.counts(su, hd, d.id, opt) })).filter(d => d.c.p > 1e-6).sort((a, b) => b.c.p - a.c.p).slice(0, 2);
  if (r.length < 2) return null;
  const [a, b] = r, ab = Q.counts(su, a.id, b.id, opt), tri = a.c.C * b.c.S2 * win + b.c.C * a.c.S2 * win + ab.C * a.c.S1 * win + a.c.S1 * a.c.S2 * b.c.S2 * win * win;
  return { a: a.id, b: b.id, g2: tri * a.c.S1 / (a.c.N * b.c.N), herald: a.c.S1 };
};

/* ---------- scans ---------- */
Q.scanVars = doc => {
  const out = [];
  Q.crystals(doc).forEach(o => { const w = Q.dipWidth(Q.sigma(o.props.bw, o.props.lamS > 0 ? o.props.lamS : 810)) * 1000; out.push({ obj: o.id, part: Q.nameOf(o), key: 'delay', name: 'extra path of the signal photon', unit: 'µm', now: +o.props.delay || 0, lo: -U.round(4 * w, 0), hi: U.round(4 * w, 0) }); });
  (RNBX.optimise ? RNBX.optimise.variables(doc) : []).filter(v => ['angle', 'piezo', 'retardance', 'R'].includes(v.key) && !v.source).forEach(v => out.push(Object.assign({}, v, v.key === 'angle' ? { lo: 0, hi: 180 } : {})));
  return out.map(v => Object.assign(v, { id: v.obj + '|' + v.key }));
};
Q.scan = async (doc, { crystal, d1, d2, v, lo, hi, n = 81, opt, cancelled }) => {
  const d = JSON.parse(JSON.stringify(doc)), o = d.objects.find(q => q.id === v.obj), out = { x: [], S1: [], S2: [], C: [], N: [], p: [] };
  for (let i = 0; i < n; i++) {
    const x = lo + (hi - lo) * i / (n - 1); o.props[v.key] = x;
    const su = Q.setup(d, crystal), c = su && su.P ? Q.counts(su, d1, d2, opt) : { S1: 0, S2: 0, C: 0, N: 0, p: 0 };
    out.x.push(x); ['S1', 'S2', 'C', 'N', 'p'].forEach(k => out[k].push(c[k]));
    if (i % 12 === 11) { await new Promise(r => setTimeout(r, 0)); if (cancelled && cancelled()) return null; }
  }
  const mx = Math.max(...out.N), mn = Math.min(...out.N);
  return Object.assign(out, { vis: mx > 0 ? (mx - mn) / (mx + mn) : 0, dip: mx > 0 ? 1 - mn / mx : 0 });
};

/* ---------- Bell test (CHSH) and key distribution ----------
   Analysers: a polariser, or a half-wave plate (turning it by θ turns the measured direction by 2θ). The orthogonal
   outcome is counted with the analyser turned by 90°, so two detectors are enough. */
Q.analysers = doc => doc.objects.filter(o => ['polarizer', 'hwp'].includes(o.type) && !o.hidden && !o.drawOnly);
const H2 = x => x <= 0 || x >= 1 ? 0 : -x * Math.log2(x) - (1 - x) * Math.log2(1 - x);
Q.chsh = (doc, { crystal, d1, d2, A, B, opt = {}, time = 1, angles = [0, 45, 22.5, 67.5] }) => {
  const d = JSON.parse(JSON.stringify(doc)), oa = d.objects.find(o => o.id === A), ob = d.objects.find(o => o.id === B); if (!oa || !ob || oa === ob) return null;
  const set = (o, x) => { o.props.angle = o.type === 'hwp' ? x / 2 : x; }, memo = {};
  const N = (a, b) => { const k = [((a % 180) + 180) % 180, ((b % 180) + 180) % 180].join('|'); if (memo[k] == null) { set(oa, a); set(ob, b); const su = Q.setup(d, crystal); memo[k] = su && su.P ? Q.counts(su, d1, d2, opt).N : 0; } return memo[k]; };
  const E = (a, b) => { const n = [N(a, b), N(a + 90, b + 90), N(a + 90, b), N(a, b + 90)], s = n[0] + n[1] + n[2] + n[3]; const e = s > 0 ? (n[0] + n[1] - n[2] - n[3]) / s : 0; return { e, v: s > 0 ? (1 - e * e) / (s * time) : 1, n: s }; };
  // which correlation carries the minus sign, and the sense in which B turns, depend on the state and on the mirrors: take the best
  let best = null;
  for (const g of [1, -1]) {
    const [a, a2, b, b2] = [angles[0], angles[1], g * angles[2], g * angles[3]], e = [E(a, b), E(a, b2), E(a2, b), E(a2, b2)], sum = e.reduce((s, q) => s + q.e, 0);
    e.forEach((q, i) => { const S = Math.abs(sum - 2 * q.e); if (!best || S > best.S + 1e-9) best = { S, sd: Math.sqrt(e.reduce((s, x) => s + x.v, 0)), E: e.map(x => x.e), minus: i, angles: [a, a2, b, b2] }; });
  }
  const z = E(0, 0), x = E(45, 45), qz = (1 - Math.abs(z.e)) / 2, qx = (1 - Math.abs(x.e)) / 2;
  return Object.assign(best, { sigmas: best.sd > 0 ? (best.S - 2) / best.sd : 0, vHV: Math.abs(z.e), vDA: Math.abs(x.e), qber: [qz, qx], key: Math.max(0, 1 - H2(qz) - H2(qx)) });
};

/* ---------- live counter in the figure ---------- */
Q.counterInputs = (doc, o, su) => {
  const ok = id => id && doc.objects.some(q => q.id === id && isDet(q)), cab = doc.objects.filter(q => q.type === 'wire' && (q.props.from === o.id || q.props.to === o.id)).map(q => (q.props.from === o.id ? q.props.to : q.props.from)).filter(ok);
  const two = [o.props.d1, o.props.d2].map((id, i) => (ok(id) ? id : cab[i])); if (two[0] && two[1] && two[0] !== two[1]) return two;
  const b = su && su.P ? Q.bestPair(su) : null; return b ? [b.a, b.b] : null;
};
const num = x => x < 1e-3 ? '0 ' : x >= 1e6 ? (x / 1e6).toPrecision(3) + ' M' : x >= 1e4 ? (x / 1e3).toPrecision(3) + ' k' : x >= 100 ? Math.round(x) + ' ' : +x.toPrecision(2) + ' ';
Q.rateText = x => (num(x) + '/s').replace(/(\d) \/s$/, '$1/s');
Q.readout = (doc, o) => {
  const su = Q.setup(doc); if (!su || !su.P) return 'no pairs';
  const two = Q.counterInputs(doc, o, su); if (!two) return 'no pairs';
  return (o.props.show === 'p' ? 'P = ' + Q.joint(su.P, su.state, two[0], two[1], o.props.window * 1e-9).toFixed(3) : 'CC ' + Q.rateText(Q.counts(su, two[0], two[1], o.props).N));
};
})();
