/* Wave optics against closed forms: Gaussian beams, Fraunhofer and Fresnel diffraction, aberrations, fringes */
'use strict';
module.exports = async ({ H }) => {
  H.suite('physics · wave optics');
  const RNBX = H.loadEngine(['core/utils.js', 'engine/optics.js', 'engine/waveoptics.js']), WO = RNBX.waveoptics, lam = 633e-6, PI = Math.PI;
  const P = (ev, o = {}) => Object.assign({ lam, l0: lam, P: 1, w: 1, kap: 0, ev, key: 'a', lambda: 633, M2: 1, E: null, ph: 0, y: 0, sin: 0 }, o);
  const z = L => ({ t: 'z', L }), f = v => ({ t: 'f', f: v }), mask = (kind, q) => ({ t: 'mask', p: Object.assign({ kind, rot: 0 }, q), x0: 0, name: kind });
  const run = (ev, o, opt) => WO.pattern({ paths: [P(ev, o)], notes: [] }, Object.assign({ N: 512, n: 512 }, opt));
  const minNear = (r, a, x) => { let b = -1; r.axis.forEach((q, i) => { if (Math.abs(q - x) < 0.3 * Math.abs(x) && (b < 0 || a[i] < a[b])) b = i; }); return r.axis[b]; };
  const I0 = r => { const m = r.n / 2; return (r.I[(m - 1) * r.n + m - 1] + r.I[m * r.n + m] + r.I[(m - 1) * r.n + m] + r.I[m * r.n + m - 1]) / 4; };

  // chirp-z against a direct sum is covered by the first physical case: a masked beam that the mask does not touch must stay Gaussian
  { const open = { mDia: 9 }, w0 = 0.5, L = 900, zR = PI * w0 * w0 / lam, w = w0 * Math.hypot(1, L / zR);
    const r = run([z(1e-6), mask('circle', open), z(L)], { w: w0 }, { fov: 3.2 });
    H.near('Gaussian beam through an open mask: D4σ = 2w(z)', r.d4x, 2 * w, 0.004 * w); H.near('… peak 2P/πw²', r.peak, 2 / (PI * w * w), 0.003 / (w * w)); H.near('… power kept', r.power, 1, 1e-4);
    const q = run([z(1e-6), mask('circle', open), z(100), f(200), z(200)], { w: w0 }), g = run([z(100), f(200), z(200)], { w: w0 });
    H.near('… focused by a lens: same width as the exact Gaussian', q.fwx, g.fwx, 0.01 * g.fwx); H.near('… same peak', q.peak / g.peak, 1, 0.01); }
  // wide beam on a mask, then the focal plane of a lens = Fraunhofer pattern
  const wide = { w: 40 }, F = 500;
  { const a = 0.1, r = run([mask('slit', { mA: a }), f(F), z(F)], { w: 5 }, { fov: 30 });
    H.near('single slit: first zero at λf/a', minNear(r, r.cx, lam * F / a), lam * F / a, 0.05);
    const s = i => r.cx[r.axis.findIndex(q => q >= i)], side = Math.max(...r.cx.filter((_, i) => r.axis[i] > lam * F / a)); H.near('… first side lobe 4.72 % of the peak', side / r.peak, 0.0472, 0.0006); }
  { const a = 0.05, d = 0.25, r = run([mask('double', { mA: a, mD: d }), f(F), z(F)], { w: 5 }, { fov: 12 }), per = lam * F / d;
    const pk = r.axis.filter((x, i) => i > 0 && i < r.n - 1 && r.cx[i] > r.cx[i - 1] && r.cx[i] >= r.cx[i + 1] && x > 0.4 * per && x < 1.6 * per); H.near('double slit: fringe spacing λf/d', pk[0], per, 0.02);
    const e = Math.pow(Math.sin(PI * a / d) / (PI * a / d), 2), i1 = Math.max(...r.cx.filter((_, i) => Math.abs(r.axis[i] - per) < 0.2 * per)); H.near('… first fringe under the slit envelope sinc²(a/d)', i1 / r.peak, e, 0.01); }
  { const D = 2, r = run([mask('circle', { mDia: D }), f(F), z(F)], wide, { fov: 1.6 }), R = 1.21967 * lam * F / D;
    H.near('round hole: Airy zero at 1.22λf/D', minNear(r, r.cx, R), R, 0.004);
    let inside = 0; r.I.forEach((v, k) => { const x = -r.F + (k % r.n + 0.5) * r.px, y = r.F - (Math.floor(k / r.n) + 0.5) * r.px; if (Math.hypot(x, y) < R) inside += v; });
    H.near('… 83.8 % of the light in the central disc', inside * r.px * r.px / r.power, 0.838, 0.006);
    const Ein = 2 / (PI * 1600), Ip = Ein * Math.pow(PI * D * D / 4 / (lam * F), 2); H.near('… peak (area/λf)²', r.peak / Ip, 1, 0.01);
    // Strehl ratio of small aberrations: exp(−(2πσ)²)
    for (const [k, s] of [['spherical', 0.05], ['coma', 0.05], ['astig', 0.07]]) { const q = run([mask('zernike', { mZ: k, mW: s, mDia: D }), f(F), z(F)], wide, { fov: 1.6 }); H.near(`… ${k}, ${s} waves RMS: Strehl ratio exp(−(2πσ)²)`, q.peak / r.peak, Math.exp(-Math.pow(2 * PI * s, 2)), 0.012); } }
  // Fresnel diffraction on the axis of a round hole: 4 sin²(πN_F/2) of the incident intensity
  for (const NF of [1, 1.5, 2, 3]) { const a = 0.5, L = a * a / (lam * NF), r = run([mask('circle', { mDia: 2 * a }), z(L)], wide, { fov: 0.4 }); H.near(`round hole, Fresnel number ${NF}: on-axis 4sin²(πN/2)`, I0(r) / (2 / (PI * 1600)), 4 * Math.pow(Math.sin(PI * NF / 2), 2), 0.12); }
  { const r = run([mask('stop', { mDia: 1 }), z(600)], { w: 1.2 }, { fov: 0.3 }), c = I0(r), e = Math.pow(1.2, 2); H.check('round obstacle: a bright (Poisson) spot in the middle of the shadow', c > 0.4 * 2 / (PI * e) * Math.exp(-2 * 0.25 / e), c); }
  { const r = run([mask('knife', { mPos: 0 }), z(300)], { w: 2.5 }, { fov: 3 }), i0 = 2 / (PI * 6.25), at = x => r.cx[Math.round((x + r.F) / r.px - 0.5)]; H.near('knife edge: a quarter of the intensity at the geometric edge', at(0) / i0, 0.25, 0.02); H.near('… first fringe 1.37', Math.max(...r.cx.map((v, i) => v * Math.exp(2 * r.axis[i] ** 2 / 6.25))) / i0, 1.37, 0.03); H.near('… half the power passes', r.power, 0.5, 4e-3); }
  { const r = run([z(100), { t: 'ap', rx: 1, ry: 1, x0: 0, name: 'iris' }, z(1)], { w: 1 }); H.near('iris of radius w: 1 − e⁻² of the power', r.power, 1 - Math.exp(-2), 2e-3); }
  // 4f relay: an off-centre mask comes out upside down and, with a mirror on the way, the right way round
  { const ev = m => [Object.assign(mask('circle', { mDia: 0.4 }), { x0: 0.3 }), z(100), f(100), z(200), ...m, f(100), z(100)], c = r => r.cx.reduce((s, v, i) => s + v * r.axis[i], 0) / r.cx.reduce((s, v) => s + v, 0), r = run(ev([]), { w: 3 }, { fov: 2 }), m = run(ev([{ t: 'flip' }]), { w: 3 }, { fov: 2 });
    H.near('4f relay inverts the image', c(r), -0.3, 0.005); H.near('… a mirror turns it back', c(m), 0.3, 0.005); H.near('… edges stay sharp: FWHM 0.4 mm', r.fwx, 0.4, 0.006); }
  // vortex: dark centre, and the ring of an ideal charge-1 plate at a focus
  { const v = run([mask('vortex', { mL: 1 }), f(F), z(F)], { w: 1 }), g = run([mask('circle', { mDia: 9 }), f(F), z(F)], { w: 1 }); H.check('vortex plate: dark centre', I0(v) < 1e-3 * v.peak, I0(v) / v.peak); H.near('… all the light is still there', v.power, 1, 2e-3); H.check('… ring wider than the plain focus', v.d4x > 1.3 * g.d4x); }
  { const m = 1.2, r = run([mask('sine', { mD: 0.2, mPh: m * 180 / PI }), f(F), z(F)], { w: 1.5 }, { fov: 8 }), o = lam * F / 0.2, sum = c => { let s = 0; r.I.forEach((v, k) => { if (Math.abs(-r.F + (k % r.n + 0.5) * r.px - c) < o / 2) s += v; }); return s * r.px * r.px; };
    H.near('sinusoidal phase grating: order 0 = J₀²(1.2)', sum(0), 0.6711 ** 2, 0.004); H.near('… order 1 = J₁²(1.2)', sum(o), 0.4983 ** 2, 0.004); }
  { const r = run([mask('blazed', { mD: 0.2, mPh: 360 }), f(F), z(F)], { w: 1.5 }, { fov: 8 }), x = r.axis[r.cx.indexOf(Math.max(...r.cx))]; H.near('blazed grating, 2π: everything in the first order', x, lam * F / 0.2, 0.03); }
  { const g = 2e-3, rr = 1.5, r = run([mask('axicon', { mCone: 2 }), z(0.4 * rr / g)], { w: rr }, { fov: 1.2 }); H.near('axicon: Bessel core, first zero at 2.405/(kγ)', minNear(r, r.cx, 2.405 / (2 * PI / lam * g)), 2.405 / (2 * PI / lam * g), 0.006); }
  { const q = 300, D = 2 * Math.sqrt(40 * lam * q), on = run([mask('zone', { mF: q, mLam: lam, mDia: D }), z(q)], wide, { fov: 0.4 }), i0 = 2 / (PI * 1600); H.near('zone plate, 20 open zones: focus (2·20)² × the incident intensity', on.peak / i0, 1600, 70); }
  // two beams at an angle: fringes λ/θ; opposite phase cancels
  { const th = 2e-3, two = (ph, E) => WO.pattern({ paths: [P([z(10)], { sin: th / 2, E: E && E[0] }), P([z(10)], { sin: -th / 2, ph, E: E && E[1] })], notes: [] }, { N: 256, n: 512, fov: 2 }), r = two(0), k = r.axis.filter((x, i) => i > 0 && i < 511 && r.cx[i] < r.cx[i - 1] && r.cx[i] <= r.cx[i + 1] && x > 0);
    H.near('two beams at 2 mrad: fringe period λ/θ', k[1] - k[0], lam / th, 0.006); H.near('… peak four times one beam', r.peak, 4 * 2 / PI, 0.02); H.check('… a π phase shift puts a dark fringe in the middle', I0(two(PI)) < 1e-3 * r.peak);
    const c = v => ({ re: v, im: 0 }), x = two(0, [[c(1), c(0)], [c(0), c(1)]]); H.near('… crossed polarisations: no fringes', x.peak, 2 * 2 / PI, 0.01); }
  { const a = WO.along({ paths: [P([mask('circle', { mDia: 9 }), f(300), z(400)], { w: 1 })], notes: [] }, { N: 256, nz: 200, nx: 129 }), mid = Array.from({ length: a.nz }, (_, k) => a.I[64 * a.nz + k]), zR = PI / lam, zf = 300 / (1 + (300 / zR) ** 2); H.near('along the beam: brightest at the Gaussian waist', (mid.indexOf(Math.max(...mid)) + 0.5) * a.L / a.nz, zf, 4); H.near('… with the waist\'s peak intensity', Math.max(...mid) / (2 / (PI * Math.pow(lam * 300 / PI / Math.hypot(1, 300 / zR), 2))), 1, 0.05); }
  { const r = run([z(10), f(100), z(100), { t: 'sq' }, z(100), f(100), z(5)], { lam: lam / 2 }); const g = run([z(10), f(100), z(100), { t: 'sq' }, z(100), f(100), z(5)].concat([]), { lam: lam / 2, w: 1 }); H.near('second harmonic: beam √2 smaller after recollimation', g.d4x, 2 / Math.SQRT2, 0.01); }
  H.near('mask transmission used by the tracer: hole of radius w', WO.maskT({ kind: 'circle', rot: 0, mDia: 2 }, 1), 1 - Math.exp(-2), 2e-3);
};
