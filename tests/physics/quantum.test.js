/* Photon pairs against closed forms: states, Hong–Ou–Mandel, Franson, Bell, counting */
'use strict';
module.exports = async ({ H }) => {
  H.suite('physics · quantum optics');
  const RNBX = H.loadEngine(['core/utils.js', 'engine/optics.js', 'engine/quantum.js']), Q = RNBX.quantum, c = v => ({ re: v, im: 0 }), S2 = Math.SQRT1_2, mm = 299792458e3;
  const info = { lamS: 810, lamI: 810, bw: 3, pumpLc: 1, rate: 1e5 };
  // a path: photon, polarisation in, detector, length (mm), Jones vector out, extra phase
  const p = (who, pol, det, L, e, ph = 0, lam = 810, x) => Object.assign({ who, pol, det, L, ph: 2 * Math.PI * L / (lam * 1e-6) + ph, e: [typeof e[0] === 'number' ? c(e[0]) : e[0], typeof e[1] === 'number' ? c(e[1]) : e[1]], env: '', o: [0, 0], d: [1, 0], w: 0.5, lam }, x);
  // two arms onto a beam splitter: transmitted √T, reflected i√R with V turned over (as the tracer does)
  const hom = (dL, { R = 0.5, lamI = 810, lamS = 810, bw = 3, x } = {}) => { const list = [], t = Math.sqrt(1 - R), r = Math.sqrt(R); [0, 1].forEach(pol => { const v = k => (pol ? [0, k] : [k, 0]), m = pol ? -r : r; list.push(p('s', pol, 'A', 100 + dL, v(t), 0, lamS), p('s', pol, 'B', 100 + dL, v(m), Math.PI / 2, lamS), p('i', pol, 'B', 100, v(t), 0, lamI, x), p('i', pol, 'A', 100, v(m), Math.PI / 2, lamI, x)); }); return { info: Object.assign({}, info, { lamS, lamI, bw }), list, scale: 10 }; };
  const HH = Q.state('HH'), sg = Q.sigma(3, 810);
  H.near('Hong–Ou–Mandel: no coincidences at zero delay', Q.joint(hom(0), HH, 'A', 'B'), 0, 1e-9);
  H.near('… both photons leave together, half the time on each side', Q.joint(hom(0), HH, 'A', 'A'), 0.5, 1e-9);
  H.near('… half the pairs split when the delay is long', Q.joint(hom(2), HH, 'A', 'B'), 0.5, 1e-9);
  for (const d of [0.02, 0.05, 0.09]) H.near(`… the dip is ½(1 − exp(−2σ²τ²)) at ${d * 1000} µm`, Q.joint(hom(d), HH, 'A', 'B'), 0.5 * (1 - Math.exp(-2 * (sg * d / mm) ** 2)), 1e-6);
  H.near('… and has recovered to 1 − 1/e at dipWidth', Q.joint(hom(Q.dipWidth(sg)), HH, 'A', 'B') / 0.5, 1 - Math.exp(-1), 1e-6);
  H.near('… splitter R = 0.3: minimum (T − R)²', Q.joint(hom(0, { R: 0.3 }), HH, 'A', 'B'), 0.16, 1e-9);
  H.near('photon number is kept: P(A,B) + P(A,A) + P(B,B) = 1 at any delay', ['AB', 'AA', 'BB'].reduce((s, q) => s + Q.joint(hom(0.04, { R: 0.35 }), HH, q[0], q[1]), 0), 1, 1e-9);
  { const lS = 800, lI = 1 / (1 / 405 - 1 / 800), del = 2 * Math.PI * 299792458e9 * (1 / lI - 1 / lS), o = { lamS: lS, lamI: lI, bw: 30 }, s3 = Q.sigma(30, 800);
    // independent check: ½∫dν |f(ν)e^{i(ωs+ν)τ} − f(ν−δ)e^{i(ωs+δ−ν)τ}|² /2, summed on a grid. The two ways only share the frequency
    // halfway between the colours, where the detuning phase cancels: a shallower dip, no beat
    const num = d => { const tau = d / mm, f = v => Math.exp(-v * v / (4 * s3 * s3)); let s = 0, n = 0; for (let k = -4000; k <= 4000; k++) { const v = k * s3 / 250 + del / 2, a = f(v), b = f(v - del), ph = (2 * v - del) * tau; s += a * a + b * b - 2 * a * b * Math.cos(ph); n += a * a + b * b; } return 0.5 * s / n; };
    for (const d of [0, 0.006, 0.013]) H.near(`different colours: a shallower dip, no beat (${d * 1000} µm, against numerical integration)`, Q.joint(hom(d, o), HH, 'A', 'B'), num(d), 1e-5); }
  H.near('beams that miss each other do not interfere', Q.joint(hom(0, { x: { o: [0, 1] } }), HH, 'A', 'B'), 0.5, 1e-6);
  // of the four Bell states exactly one leaves by different ports (antisymmetric under exchange, counted with the mirror turn of the splitter)
  const an = ['phi+', 'phi-', 'psi+', 'psi-'].map(s => Q.joint(hom(0), Q.state(s), 'A', 'B')); H.check('Bell states on a splitter: three bunch, one antibunches', an.filter(v => v < 1e-9).length === 3 && an.filter(v => Math.abs(v - 1) < 1e-9).length === 1 && an[2] > 0.99, an);
  // analysers: Bell correlations
  const pol = (th, ph) => { const C = Math.cos(th), S = Math.sin(th), list = []; [['s', 'A', th], ['i', 'B', ph]].forEach(([w, d, a]) => { const k = [Math.cos(a), Math.sin(a)]; [0, 1].forEach(q => list.push(p(w, q, d, 100, [k[0] * k[q], k[1] * k[q]]))); }); return { info, list, scale: 10 }; };
  const a1 = 0.4, b1 = 1.1; H.near('Φ⁺: ½cos²(a − b)', Q.joint(pol(a1, b1), Q.state('phi+'), 'A', 'B'), 0.5 * Math.cos(a1 - b1) ** 2, 1e-9);
  H.near('Φ⁻: ½cos²(a + b)', Q.joint(pol(a1, b1), Q.state('phi-'), 'A', 'B'), 0.5 * Math.cos(a1 + b1) ** 2, 1e-9);
  H.near('Ψ⁻: ½sin²(a − b)', Q.joint(pol(a1, b1), Q.state('psi-'), 'A', 'B'), 0.5 * Math.sin(a1 - b1) ** 2, 1e-9);
  H.near('Ψ⁺: ½sin²(a + b)', Q.joint(pol(a1, b1), Q.state('psi+'), 'A', 'B'), 0.5 * Math.sin(a1 + b1) ** 2, 1e-9);
  H.near('… one photon alone is unpolarised', Q.single(pol(a1, b1), Q.state('phi+'), 's', 'A'), 0.5, 1e-9);
  H.near('white noise only: ¼ at any angles', Q.joint(pol(a1, b1), Q.state('phi+', 0), 'A', 'B'), 0.25, 1e-9);
  // Franson: two unbalanced interferometers, path difference far beyond the photon's own coherence
  const fr = (f1, f2, dL) => { const list = []; [['s', 'A', f1], ['i', 'B', f2]].forEach(([w, d, f]) => [0, 1].forEach(q => { const v = q ? [0, 0.5] : [0.5, 0]; list.push(p(w, q, d, 100, v), p(w, q, d, 100 + dL, v, f)); })); return { info: Object.assign({}, info, { pumpLc: 100 }), list, scale: 10 }; };
  { const L = 405e-6 * Math.round(100 / 405e-6), f = x => Q.joint(fr(x, 0.3, L), HH, 'A', 'B', 0.2e-9), v = [f(-0.3), f(-0.3 + Math.PI)], wide = [0, 1, 2, 3].map(k => Q.joint(fr(k * Math.PI / 2, 0, L), HH, 'A', 'B'));
    H.near('Franson, short window: full visibility', (v[0] - v[1]) / (v[0] + v[1]), 1, 2e-3); H.near('… ¼·(1/2)(1 + cos) of the pairs: 1/4 at the top', v[0], 0.25, 1e-3);
    H.near('… window longer than the delay: 50 %', (Math.max(...wide) - Math.min(...wide)) / (Math.max(...wide) + Math.min(...wide)), 0.5, 2e-3); H.near('… no fringe in the single counts', Q.single(fr(0, 0, L), HH, 's', 'A') / Q.single(fr(2, 0, L), HH, 's', 'A'), 1, 1e-6); }
  // counting
  const su = { P: pol(0, 0), state: Q.state('phi+'), rate: 1e5, dets: [{ id: 'A' }, { id: 'B' }] }, k = Q.counts(su, 'A', 'B', { eta: 0.5, dark: 200, window: 2 });
  H.near('singles: ηR/2 + dark counts', k.S1, 25200, 1e-6); H.near('coincidences: η²R/2', k.C, 12500, 1e-6); H.near('accidentals: S₁S₂τ', k.A, 25200 * 25200 * 2e-9, 1e-9);
  H.near('3 nm at 810 nm: σ = 1.0 × … (FWHM 1.37 THz)', sg * 2.35482 / (2 * Math.PI) / 1e12, 1.3708, 1e-3);
};
