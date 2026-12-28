/* ═══════════════════════════════════════════════════════════
   RNBeamX — engine/waveoptics.js
   Scalar wave optics along the traced path.

   The tracer says where a beam goes; this module says what it looks
   like when it gets there. The complex field starts as the source's
   Gaussian beam and is carried from plane to plane:
   - free space, thin and real lenses and curved mirrors between two
     masks are one paraxial ABCD matrix (lengths in glass as L/n);
   - an iris, a mask, a phase plate, an SLM pattern and the rim of a
     lens or mirror multiply the field;
   - at the detector, beams of one source and wavelength add as fields
     (angle, path length and polarisation from the tracer).

   Propagation is the paraxial (Fresnel / Collins) integral on an N × N
   grid. The field is stored as u(x,y)·exp(iπκ(x²+y²)/λ) with the
   curvature κ kept apart, so a tight focus needs no finer grid. Two
   forms are used, whichever is correctly sampled:
     Collins   u₂ = (iλB)^-½ ∫ u₁ exp[iπ(Ax₁² − 2x₁x₂)/λB] dx₁,  κ₂ = D/B
     spectrum  u₂(x₂) = A^-½ F⁻¹{F{u₁} exp(−iπλ(B/A)ν²)}(x₂/A),  κ₂ = C/A
   Both end in a chirp-z transform, so the output window is free.

   x lies in the table plane (along the drawn aperture), y is vertical.
   Lengths in mm, wavelengths in nm in the interface and mm inside.
═══════════════════════════════════════════════════════════ */
(function () {
'use strict';
const RNBX = window.RNBX = window.RNBX || {};
const WO = RNBX.waveoptics = {};
const PI = Math.PI;

/* ---------- FFT (radix 2, in place) and chirp-z ---------- */
const plans = new Map();
const plan = n => {
  if (plans.has(n)) return plans.get(n);
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n), bits = Math.round(Math.log2(n));
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * PI * i / n); sin[i] = Math.sin(2 * PI * i / n); }
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); rev[i] = r; }
  const p = { cos, sin, rev }; plans.set(n, p); return p;
};
const fft = (re, im, inv) => {
  const n = re.length, { cos, sin, rev } = plan(n);
  for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= n; size <<= 1) {
    const h = size >> 1, st = n / size;
    for (let i = 0; i < n; i += size) for (let j = 0, k = 0; j < h; j++, k += st) {
      const c = cos[k], s = inv ? sin[k] : -sin[k], a = i + j, b = a + h;
      const xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c;
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
    }
  }
};
WO.fft = fft;
/* out[m] = Σ a[n] exp(−2πiα(n−c)(m−c)), c = N/2: chirps and the transformed kernel for one N and α */
const czt = (N, al) => {
  const M = 2 * N, c = N / 2, wr = new Float64Array(N), wi = new Float64Array(N), kr = new Float64Array(M), ki = new Float64Array(M), tr = new Float64Array(M), ti = new Float64Array(M);
  for (let n = 0; n < N; n++) { const p = PI * al * (n - c) * (n - c); wr[n] = Math.cos(p); wi[n] = -Math.sin(p); }
  for (let j = -(N - 1); j < N; j++) { const p = PI * al * j * j, q = (j + M) % M; kr[q] = Math.cos(p); ki[q] = Math.sin(p); }
  fft(kr, ki);
  return (re, im) => {
    tr.fill(0); ti.fill(0);
    for (let n = 0; n < N; n++) { tr[n] = re[n] * wr[n] - im[n] * wi[n]; ti[n] = re[n] * wi[n] + im[n] * wr[n]; }
    fft(tr, ti);
    for (let k = 0; k < M; k++) { const a = tr[k], b = ti[k]; tr[k] = a * kr[k] - b * ki[k]; ti[k] = a * ki[k] + b * kr[k]; }
    fft(tr, ti, true);
    for (let m = 0; m < N; m++) { const a = tr[m] / M, b = ti[m] / M; re[m] = a * wr[m] - b * wi[m]; im[m] = a * wi[m] + b * wr[m]; }
  };
};

/* one axis: a function that carries a line of N samples (pitch d1) through M to pitch d2 */
const useCollins = (N, d1, M, lam) => Math.abs(M.B) * lam >= Math.abs(M.A) * N * d1 * d1;
/* the widest window (full width) that the output may have without copies of itself */
const maxWindow = (N, d1, M, lam) => useCollins(N, d1, M, lam) ? lam * Math.abs(M.B) / d1 : Math.abs(M.A) * N * d1;
const axis = (N, d1, M, lam, d2) => {
  const c = N / 2, pr = new Float64Array(N), pi = new Float64Array(N);
  if (useCollins(N, d1, M, lam)) {
    const T = czt(N, d1 * d2 / (lam * M.B)), g = d1 / Math.sqrt(lam * Math.abs(M.B)), s = M.B > 0 ? -1 : 1;      // 1/√i
    for (let n = 0; n < N; n++) { const x = (n - c) * d1, p = PI * M.A * x * x / (lam * M.B) + s * PI / 4; pr[n] = g * Math.cos(p); pi[n] = g * Math.sin(p); }
    return (re, im) => { for (let n = 0; n < N; n++) { const a = re[n], b = im[n]; re[n] = a * pr[n] - b * pi[n]; im[n] = a * pi[n] + b * pr[n]; } T(re, im); };
  }
  const df = 1 / (N * d1), T1 = czt(N, 1 / N), T2 = czt(N, -df * d2 / M.A), g = 1 / (N * Math.sqrt(Math.abs(M.A))), s = M.A > 0 ? 0 : M.B > 0 ? -PI / 2 : PI / 2, half = Math.abs(M.A) * N * d1 / 2 * (1 + 1e-9);
  for (let k = 0; k < N; k++) { const f = (k - c) * df, p = -PI * lam * M.B / M.A * f * f + s; pr[k] = g * Math.cos(p); pi[k] = g * Math.sin(p); }
  return (re, im) => {
    T1(re, im);
    for (let k = 0; k < N; k++) { const a = re[k], b = im[k]; re[k] = a * pr[k] - b * pi[k]; im[k] = a * pi[k] + b * pr[k]; }
    T2(re, im);
    for (let m = 0; m < N; m++) if (Math.abs(m - c) * d2 > half) re[m] = im[m] = 0;
  };
};
const curv = (N, d1, M, lam) => useCollins(N, d1, M, lam) ? M.D / M.B : M.C / M.A;

/* ---------- fields ----------
   { N, dx, dy, re, im, kx, ky, lam }: rows are y, columns are x */
const after = (F, M) => k => ({ A: M.A + M.B * k, B: M.B, C: M.C + M.D * k, D: M.D });    // the stored curvature joins the matrix
WO.propagate = (F, M, wx, wy) => {
  const { N, lam } = F, Mx = after(F, M)(F.kx), My = after(F, M)(F.ky);
  if (Math.abs(M.B) < 1e-12 && Math.abs(M.A - 1) < 1e-12 && wx == null) return Object.assign({}, F, { kx: Mx.C / Mx.A, ky: My.C / My.A });
  const mx = maxWindow(N, F.dx, Mx, lam), my = maxWindow(N, F.dy, My, lam);
  const dx = Math.min(wx || mx, mx) / N, dy = Math.min(wy || my, my) / N;
  const ax = axis(N, F.dx, Mx, lam, dx), ay = axis(N, F.dy, My, lam, dy), re = Float64Array.from(F.re), im = Float64Array.from(F.im);
  for (let j = 0; j < N; j++) ax(re.subarray(j * N, j * N + N), im.subarray(j * N, j * N + N));
  const cr = new Float64Array(N), ci = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) { cr[j] = re[j * N + i]; ci[j] = im[j * N + i]; }
    ay(cr, ci);
    for (let j = 0; j < N; j++) { re[j * N + i] = cr[j]; im[j * N + i] = ci[j]; }
  }
  return { N, dx, dy, re, im, kx: curv(N, F.dx, Mx, lam), ky: curv(N, F.dy, My, lam), lam };
};
WO.power = F => { let s = 0; for (let i = 0; i < F.re.length; i++) s += F.re[i] * F.re[i] + F.im[i] * F.im[i]; return s * F.dx * F.dy; };
/* half-widths, centred on the axis, that hold a fraction of the power in x and in y */
WO.extent = (F, frac = 0.998) => {
  const N = F.N, c = N / 2, px = new Float64Array(N), py = new Float64Array(N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, v = F.re[k] * F.re[k] + F.im[k] * F.im[k]; px[i] += v; py[j] += v; }
  const half = p => { const tot = p.reduce((a, b) => a + b, 0); let s = p[c]; for (let h = 1; h < c; h++) { if (s >= frac * tot) return h; s += p[c - h] + p[c + h]; } return c; };
  return { x: half(px) * F.dx, y: half(py) * F.dy };
};
/* a Gaussian beam of power P with complex parameter 1/q = 1/R − iλ/πw² */
WO.gaussian = (N, hx, hy, lam, w, kap, P = 1) => {
  const F = { N, dx: 2 * hx / N, dy: 2 * hy / N, re: new Float64Array(N * N), im: new Float64Array(N * N), kx: kap, ky: kap, lam }, a = Math.sqrt(2 * P / (PI * w * w)), c = N / 2, g = new Float64Array(N);
  for (let i = 0; i < N; i++) g[i] = Math.exp(-Math.pow((i - c) * F.dx / w, 2));
  for (let j = 0; j < N; j++) { const y = Math.exp(-Math.pow((j - c) * F.dy / w, 2)) * a; for (let i = 0; i < N; i++) F.re[j * N + i] = g[i] * y; }
  return F;
};

/* ---------- masks and phase plates ----------
   Sizes in µm as set on the part. Each kind gives its amplitude and phase at (x, y) mm from its
   centre, how far it is open (half-extent, mm) and its finest detail. px, py: the pixel, so that
   an edge falling inside a pixel lets the right share through.                                  */
const edge = (d, px) => { const t = d / px + 0.5; return t < 0 ? 0 : t > 1 ? 1 : t; };                    // d > 0: inside by d
const band = (x, a, px) => Math.min(1, Math.max(0, (Math.min(x + px / 2, a / 2) - Math.max(x - px / 2, -a / 2)) / px));
const disc = (r, R, px) => edge(R - r, px);
const hash = (i, j, s) => { let h = (i * 374761393 + j * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/* Zernike polynomials, normalised to unit RMS over the pupil (Noll) */
WO.ZERNIKE = {
  defocus: (r, t) => Math.sqrt(3) * (2 * r * r - 1),
  astig: (r, t) => Math.sqrt(6) * r * r * Math.cos(2 * t),
  coma: (r, t) => Math.sqrt(8) * (3 * r * r * r - 2 * r) * Math.cos(t),
  trefoil: (r, t) => Math.sqrt(8) * r * r * r * Math.cos(3 * t),
  spherical: (r, t) => Math.sqrt(5) * (6 * r * r * r * r - 6 * r * r + 1),
};
const MK = WO.MASKS = {
  slit: { name: 'Single slit', amp: true, use: ['mA'], ext: p => [p.mA / 2, Infinity], t: (p, x, y, px) => [band(x, p.mA, px), 0] },
  double: { name: 'Double slit', amp: true, use: ['mA', 'mD'], ext: p => [(p.mD + p.mA) / 2, Infinity], t: (p, x, y, px) => [band(Math.abs(x) - p.mD / 2, p.mA, px), 0] },
  multi: { name: 'Several slits (amplitude grating)', amp: true, use: ['mA', 'mD', 'mN'], ext: p => [((p.mN - 1) * p.mD + p.mA) / 2, Infinity],
    t: (p, x, y, px) => { const n = Math.max(1, Math.round(p.mN)), u = x / p.mD + (n - 1) / 2, k = Math.min(n - 1, Math.max(0, Math.round(u))); return [band((u - k) * p.mD, p.mA, px), 0]; } },
  circle: { name: 'Round hole', amp: true, use: ['mDia'], ext: p => [p.mDia / 2, p.mDia / 2], t: (p, x, y, px, py) => [disc(Math.hypot(x, y), p.mDia / 2, (px + py) / 2), 0] },
  rect: { name: 'Rectangular hole', amp: true, use: ['mA', 'mB'], ext: p => [p.mA / 2, p.mB / 2], t: (p, x, y, px, py) => [band(x, p.mA, px) * band(y, p.mB, py), 0] },
  pinholes: { name: 'Two round holes', amp: true, use: ['mDia', 'mD'], ext: p => [(p.mD + p.mDia) / 2, p.mDia / 2], t: (p, x, y, px, py) => [disc(Math.hypot(Math.abs(x) - p.mD / 2, y), p.mDia / 2, (px + py) / 2), 0] },
  ring: { name: 'Ring (annulus)', amp: true, use: ['mDia', 'mDin'], ext: p => [p.mDia / 2, p.mDia / 2], t: (p, x, y, px, py) => { const r = Math.hypot(x, y), q = (px + py) / 2; return [Math.max(0, disc(r, p.mDia / 2, q) - disc(r, p.mDin / 2, q)), 0]; } },
  stop: { name: 'Round obstacle', amp: true, use: ['mDia'], fine: p => p.mDia / 2, t: (p, x, y, px, py) => [1 - disc(Math.hypot(x, y), p.mDia / 2, (px + py) / 2), 0] },
  knife: { name: 'Knife edge', amp: true, use: ['mPos'], t: (p, x, y, px) => [edge(x - p.mPos, px), 0] },
  zone: { name: 'Zone plate', amp: true, use: ['mF', 'mLam', 'mDia'], ext: p => [p.mDia / 2, p.mDia / 2], fine: p => p.mLam * p.mF / p.mDia,
    t: (p, x, y, px, py) => { const r = Math.hypot(x, y), q = r * r / (p.mLam * p.mF); return [disc(r, p.mDia / 2, (px + py) / 2) * (Math.floor(q) % 2 ? 0 : 1), 0]; } },
  vortex: { name: 'Spiral phase (vortex)', use: ['mL'], t: (p, x, y) => [1, p.mL * Math.atan2(y, x)] },
  axicon: { name: 'Axicon (cone angle)', use: ['mCone'], fine: (p, lam) => lam / Math.max(1e-9, p.mCone * 1e-3), t: (p, x, y, px, py, lam) => [1, -2 * PI * p.mCone * 1e-3 * Math.hypot(x, y) / lam] },
  step: { name: 'Phase step', use: ['mPh', 'mPos'], t: (p, x, y) => [1, x > p.mPos ? p.mPh * PI / 180 : 0] },
  sine: { name: 'Sinusoidal phase grating', use: ['mD', 'mPh'], fine: p => p.mD / 2, t: (p, x) => [1, p.mPh * PI / 180 * Math.sin(2 * PI * x / p.mD)] },
  blazed: { name: 'Blazed phase grating', use: ['mD', 'mPh'], fine: p => p.mD / 2, t: (p, x) => [1, p.mPh * PI / 180 * (x / p.mD - Math.floor(x / p.mD))] },
  fork: { name: 'Fork grating (vortex in the first order)', use: ['mD', 'mL', 'mPh'], fine: p => p.mD / 2, t: (p, x, y) => { const q = x / p.mD + p.mL * Math.atan2(y, x) / (2 * PI); return [1, p.mPh * PI / 180 * (q - Math.floor(q))]; } },
  zernike: { name: 'Lens aberration (Zernike)', use: ['mZ', 'mW', 'mDia'], ext: p => [p.mDia / 2, p.mDia / 2], amp: true, t: (p, x, y, px, py) => { const r = Math.hypot(x, y) / (p.mDia / 2); return [disc(r * p.mDia / 2, p.mDia / 2, (px + py) / 2), 2 * PI * p.mW * (WO.ZERNIKE[p.mZ] || WO.ZERNIKE.spherical)(Math.min(1, r), Math.atan2(y, x))]; } },
  rough: { name: 'Rough phase screen (speckle)', use: ['mD', 'mPh', 'mSeed'], fine: p => p.mD / 2, t: (p, x, y) => {       // smooth value noise, rms phase mPh
    const u = x / p.mD, v = y / p.mD, i = Math.floor(u), j = Math.floor(v), s = t => t * t * (3 - 2 * t), a = s(u - i), b = s(v - j), q = (m, n) => hash(i + m, j + n, p.mSeed || 1) - 0.5;
    return [1, p.mPh * PI / 180 * 4.665 * ((q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b)]; } },
};
const LENGTHS = ['mA', 'mB', 'mD', 'mDia', 'mDin', 'mPos'];
/* the part's µm (and nm, degrees) → mm for the functions above */
WO.maskSpec = props => {
  const p = { kind: props.mKind, rot: +props.mRot || 0 };
  const m = MK[p.kind]; if (!m) return null;
  m.use.forEach(k => { p[k] = k === 'mZ' ? props[k] : +props[k] || 0; });
  LENGTHS.forEach(k => { if (p[k] != null) p[k] *= 1e-3; });
  if (p.mLam != null) p.mLam *= 1e-6;
  return p;
};
const maskExt = p => { const m = MK[p.kind], e = m.ext ? m.ext(p) : [Infinity, Infinity], a = Math.abs(Math.cos(p.rot * PI / 180)), b = Math.abs(Math.sin(p.rot * PI / 180)), g = (u, v, s, t) => (s > 1e-9 ? u * s : 0) + (t > 1e-9 ? v * t : 0); return [g(e[0], e[1], a, b), g(e[0], e[1], b, a)]; };
const applyMask = (F, p, x0, sx) => {
  const m = MK[p.kind], N = F.N, c = N / 2, cr = Math.cos(p.rot * PI / 180), sr = Math.sin(p.rot * PI / 180), re = new Float64Array(N * N), im = new Float64Array(N * N); let pw = 0;
  // pixel size along the mask's own axes
  const px = Math.abs(cr) * F.dx + Math.abs(sr) * F.dy, py = Math.abs(sr) * F.dx + Math.abs(cr) * F.dy;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const X = sx * (i - c) * F.dx - x0, Y = (j - c) * F.dy, k = j * N + i, t = m.t(p, X * cr + Y * sr, Y * cr - X * sr, px, py, F.lam);
    if (!t[0]) continue;
    const a = t[0] * Math.cos(t[1]), b = t[0] * Math.sin(t[1]);
    re[k] = F.re[k] * a - F.im[k] * b; im[k] = F.re[k] * b + F.im[k] * a;
    pw += t[0] * (F.re[k] * F.re[k] + F.im[k] * F.im[k]);
  }
  return Object.assign({}, F, { re, im, passed: pw * F.dx * F.dy });          // passed: an edge pixel counts with its open share
};
/* share of a Gaussian beam's power (radius w, centre offset x0, mm) that a mask lets through */
const tcache = new Map();
WO.maskT = (p, w, x0 = 0, lam = 5e-4) => {
  if (!p || !MK[p.kind].amp) return 1;
  const key = JSON.stringify([p, +w.toPrecision(6), +x0.toPrecision(6)]);
  if (tcache.has(key)) return tcache.get(key);
  const e = maskExt(p), N = 256, h = 3 * w, hx = Math.min(h, e[0] + Math.abs(x0) + 1e-9), hy = Math.min(h, e[1]), F = applyMask(WO.gaussian(N, hx * 1.02, hy * 1.02, lam, w, 0), p, x0, 1), T = Math.min(1, F.passed);
  if (tcache.size > 400) tcache.clear();
  tcache.set(key, T); return T;
};

/* ---------- the traced path as a list of steps ---------- */
const mul = (a, b) => ({ A: a.A * b.A + a.B * b.C, B: a.A * b.B + a.B * b.D, C: a.C * b.A + a.D * b.C, D: a.C * b.B + a.D * b.D });
const I1 = { A: 1, B: 0, C: 0, D: 1 };
const free = L => ({ A: 1, B: L, C: 0, D: 1 }), lens = f => ({ A: 1, B: 0, C: -1 / f, D: 1 });
WO.paths = (doc, tr, detId) => {
  const sc = doc.style.scale || 10, gm = doc.style.gaussMag || 10, tv = sc / gm, U = RNBX.util, V = U.v, O = RNBX.optics;
  const det = doc.objects.find(o => o.id === detId); if (!det) return { paths: [] };
  const all = tr.segments.filter(s => s.obj === detId && s.end === 'hit' && s.kind !== 'inside');
  const rays = all.filter(s => s.ray).length, ends = all.filter(s => !s.ray && !s.ghost && s.P > 0).sort((a, b) => b.P - a.P), keep = ends.slice(0, 16), notes = [];
  if (ends.length > keep.length) notes.push(`Only the ${keep.length} strongest of ${ends.length} beams are used.`);
  const paths = keep.map(end => {
    const chain = []; for (let s = end; s; s = s.parent == null ? null : tr.segments[s.parent]) { chain.unshift(s); if (s.restart) break; }
    const st = chain[0], ev = []; let eff = 1;
    chain.forEach((s, i) => {
      const nx = chain[i + 1];
      ev.push({ t: 'z', L: s.len * sc / (s.nm || 1) });
      if (!nx) return;
      const op = nx.op || {};
      if (s.sf) ev.push({ t: 'ap', rx: s.sf.half * s.sf.cos * tv, ry: s.sf.half * tv, x0: s.sf.off * tv, name: s.sf.name, rim: true });
      if (op.r) ev.push({ t: 'ap', rx: op.r * tv, ry: op.r * tv, x0: op.off * tv, name: op.name });
      if (op.mask) ev.push({ t: 'mask', p: op.mask, x0: op.off * tv, name: op.name });
      if (op.f) ev.push({ t: 'f', f: op.f });
      if (op.z) ev.push({ t: 'z', L: op.z });
      if (op.sq) ev.push({ t: 'sq' });
      if (op.mir) ev.push({ t: 'flip' });
      if (!op.r && s.P > 0) eff *= nx.P / s.P / (op.T || 1);
    });
    const lam = end.lambda * 1e-6, l0 = st.lambda * 1e-6;
    let w, kap = 0;
    if (st.q0) { w = O.qRadius(st.q0, l0, 1); const iq = O.cdiv({ re: 1, im: 0 }, st.q0); kap = iq.re; if ((st.M2 || 1) > 1) { w = O.qRadius(st.q0, l0, st.M2); } }
    else w = Math.max(1e-4, Math.abs(st.w0 || 0.35) * tv);
    const u = [-end.v[1], end.v[0]];
    return { lam, l0, P: st.P * eff, w, kap, ev, key: end.src + '|' + U.round(end.lambda, 4), color: end.color || null, lambda: end.lambda, M2: st.M2 || 1, d: end.v, o: end.b, E: end.E || null, ph: 2 * PI * (end.opl0 + end.len * sc * (end.nm || 1)) / lam + (end.phx || 0), u };
  });
  if (paths.length) {                                               // the sensor plane: across the mean arrival direction, centred on the light
    let W = 0, c = [0, 0], dm = [0, 0]; paths.forEach(p => { W += p.P; c = V.add(c, V.mul(p.o, p.P)); dm = V.add(dm, V.mul(p.d, p.P)); });
    c = V.mul(c, 1 / W); dm = V.norm(dm); const t = [-dm[1], dm[0]];
    paths.forEach(p => { p.y = V.dot(V.sub(p.o, c), t) * sc; p.sin = V.dot(p.d, t); delete p.o; delete p.d; delete p.u; });
    if (paths.some(p => p.M2 > 1)) notes.push('A beam with M² above 1 is treated as a clean Gaussian of the same starting radius, so its real focus is larger.');
  }
  if (rays) notes.push('Ray bundles are geometrical and are left out.');
  return { paths, notes };
};

/* ---------- one path: carry the field to the detector ----------
   While nothing has cut the beam it stays an exact Gaussian (q); the grid starts at the first mask. */
const cdiv = (a, b) => { const d = b.re * b.re + b.im * b.im; return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d }; };
const invq = (w, kap, lam) => cdiv({ re: 1, im: 0 }, { re: kap, im: lam / (PI * w * w) });                  // q in the exp(+iπx²/λq) sense
const abcdq = (q, M) => cdiv({ re: M.A * q.re + M.B, im: M.A * q.im }, { re: M.C * q.re + M.D, im: M.C * q.im });
const qw = (q, lam) => { const i = cdiv({ re: 1, im: 0 }, q); return { w: Math.sqrt(lam / (PI * i.im)), kap: i.re }; };
/* the field at the next plane from the state { F | q, P, M, ph }, on half-windows hx, hy (null: whatever holds the light) */
const land = (st, N, hx, hy) => {
  if (!st.F) {
    const g = qw(abcdq(st.q, st.M), st.lam), den = { re: st.M.A * st.q.re + st.M.B, im: st.M.A * st.q.im }, amp = cdiv(den, st.q);    // u₂(0)/u₁(0) = 1/(A + B/q): carries the Gouy phase
    const F = WO.gaussian(N, Math.min(hx || Infinity, 4.2 * g.w), Math.min(hy || Infinity, 4.2 * g.w), st.lam, g.w, g.kap, st.P);
    const a = Math.atan2(-amp.im, amp.re), c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < F.re.length; i++) { F.im[i] = F.re[i] * s; F.re[i] *= c; }
    return F;
  }
  if (hx && hy) return WO.propagate(st.F, st.M, 2 * hx, 2 * hy);
  const F = WO.propagate(st.F, st.M, hx ? 2 * hx : null, hy ? 2 * hy : null), e = WO.extent(F), W = F.N * F.dx / 2, H = F.N * F.dy / 2;
  const nx = Math.min(W, 1.6 * e.x + 4 * F.dx), ny = Math.min(H, 1.6 * e.y + 4 * F.dy);
  return nx > 0.6 * W && ny > 0.6 * H ? F : WO.propagate(st.F, st.M, 2 * nx, 2 * ny);
};
WO.carry = (p, N) => {
  let st = { q: invq(p.w, p.kap, p.l0), F: null, P: p.P, M: I1, lam: p.l0 }, sx = 1, cut = [], sinceZ = 0, last = null;
  const stops = p.ev.map((e, i) => i);
  for (const i of stops) {
    const e = p.ev[i];
    if (e.t === 'z') { if (!last) last = { st: Object.assign({}, st), L: 0 }; last.L += e.L; st.M = mul(free(e.L), st.M); continue; }
    if (e.t === 'flip') { sx = -sx; continue; }
    if (e.t === 'f') { st.M = mul(lens(e.f), st.M); last = null; continue; }
    if (e.t === 'sq') {                                                  // second harmonic: the field squared, half the wavelength
      if (!st.F) { const g = qw(abcdq(st.q, st.M), st.lam); st = { q: invq(g.w / Math.SQRT2, g.kap, st.lam / 2), F: null, P: st.P, M: I1, lam: st.lam / 2 }; }
      else { const F = land(st, N), P0 = WO.power(F); for (let k = 0; k < F.re.length; k++) { const a = F.re[k], b = F.im[k]; F.re[k] = a * a - b * b; F.im[k] = 2 * a * b; } const g = Math.sqrt(P0 / (WO.power(F) || 1)); F.re.forEach((v, k) => { F.re[k] = v * g; F.im[k] *= g; }); F.lam = st.lam / 2; st = { F, P: P0, M: I1, lam: st.lam / 2 }; }
      last = null; continue;
    }
    // something that cuts or shapes the field
    const isAp = e.t === 'ap', g = st.F ? null : qw(abcdq(st.q, st.M), st.lam), x0 = e.x0;
    if (isAp && g && Math.min(e.rx - Math.abs(x0), e.ry) > 3.2 * g.w) continue;                             // the rim is far outside the beam
    const ext = isAp ? [e.rx, e.ry] : maskExt(e.p), roomFor = (v, o) => Number.isFinite(v) ? 3 * v + o : null;
    const F0 = land(st, N, roomFor(ext[0], Math.abs(x0)), roomFor(ext[1], 0));
    if (isAp && e.rim && st.F) { const f = WO.extent(F0, 0.9999); if (Math.min(e.rx - Math.abs(x0), e.ry) > f.x && e.ry > f.y) { continue; } }
    const F = isAp ? applyMask(F0, { kind: 'oval', rot: 0, rx: e.rx, ry: e.ry }, x0, sx) : applyMask(F0, e.p, x0, sx);
    if (!isAp) { const m = MK[e.p.kind], fine = m.fine ? m.fine(e.p, st.lam) : Infinity; if (fine < 2 * Math.max(F.dx, F.dy)) cut.push({ name: e.name, coarse: true, share: 1 }); }
    const P1 = F.passed; cut.push({ name: e.name, share: st.P > 0 ? P1 / st.P : 0, rim: !!e.rim });
    st = { F, P: P1, M: I1, lam: st.lam }; last = null;
    if (!(P1 > 0)) break;
  }
  return { st, sx, cut, last };
};
MK.oval = { hidden: true, amp: true, use: [], ext: p => [p.rx, p.ry], t: (p, x, y, px, py) => { const r = Math.hypot(x / p.rx, y / p.ry), R = Math.hypot(x, y) || 1; return [r < 1e-9 ? 1 : edge(R / r - R, (px + py) / 2), 0]; } };

/* ---------- the pattern at a detector ----------
   { I (mW/mm², n × n, rows from the top), F (half field, mm), px, power, peak, … } */
const cub = (t, w) => { w[0] = -t * (t - 1) * (t - 2) / 6; w[1] = (t + 1) * (t - 1) * (t - 2) / 2; w[2] = -(t + 1) * t * (t - 2) / 2; w[3] = (t + 1) * t * (t - 1) / 6; };
const wa = new Float64Array(4), wb = new Float64Array(4), sv = [0, 0];
const sample = (F, x, y) => {                                              // complex, cubic (Lagrange) between grid points
  const N = F.N, u = x / F.dx + N / 2, v = y / F.dy + N / 2, i = Math.floor(u), j = Math.floor(v);
  if (i < 1 || j < 1 || i >= N - 2 || j >= N - 2) return null;
  cub(u - i, wa); cub(v - j, wb);
  let r = 0, m = 0;
  for (let q = 0; q < 4; q++) { const k = (j + q - 1) * N + i - 1; r += wb[q] * (wa[0] * F.re[k] + wa[1] * F.re[k + 1] + wa[2] * F.re[k + 2] + wa[3] * F.re[k + 3]); m += wb[q] * (wa[0] * F.im[k] + wa[1] * F.im[k + 1] + wa[2] * F.im[k + 2] + wa[3] * F.im[k + 3]); }
  sv[0] = r; sv[1] = m; return sv;
};
WO.pattern = (plan, opt = {}) => {
  const N = opt.N || 256, n = opt.n || 256, paths = plan.paths;
  if (!paths.length) return null;
  const runs = paths.map(p => { const c = WO.carry(p, N); return { p, c, F0: c.st.P > 0 ? land(c.st, N) : null }; }).filter(r => r.F0);
  if (!runs.length) return { dark: true, cuts: paths.flatMap(p => WO.carry(p, 64).cut), n, F: 1, power: 0, I: new Float64Array(n * n), px: 2 / n, notes: plan.notes };
  let H = 0;
  runs.forEach(r => { const a = WO.extent(r.F0, 0.97), b = WO.extent(r.F0, 0.9), m = k => Math.min(1.6 * a[k], 2.2 * b[k]); H = Math.max(H, Math.abs(r.p.y) + m('x'), m('y')); });      // faint far side lobes do not set the view
  if (opt.fov > 0) H = opt.fov / 2;
  const px = 2 * H / n;
  // now on a grid that fits the view
  runs.forEach(r => { const h = H + Math.abs(r.p.y) + 4 * px; r.F = land(r.c.st, N, h, h); });
  // beams of one source and wavelength add as fields, unless their fringes are finer than a pixel
  const groups = [];
  runs.sort((a, b) => b.c.st.P - a.c.st.P).forEach(r => {
    const g = groups.find(q => q[0].p.key === r.p.key && Math.abs(q[0].p.sin - r.p.sin) * px < 0.5 * r.p.lam && (!q[0].p.E) === (!r.p.E));
    if (g) g.push(r); else groups.push([r]);
  });
  const washed = groups.some((g, i) => groups.slice(0, i).some(q => q[0].p.key === g[0].p.key));
  const I = new Float64Array(n * n), phase = new Float64Array(n * n), byLam = new Map();
  groups.forEach((g, gi) => {
    const ref = g[0].p.ph, part = byLam.get(g[0].p.lambda) || new Float64Array(n * n); byLam.set(g[0].p.lambda, part);
    g.forEach(r => { const E = r.p.E; if (!E) r.e2 = [1, 0, 0, 0]; else { const a = Math.sqrt(E[0].re ** 2 + E[0].im ** 2 + E[1].re ** 2 + E[1].im ** 2) || 1; r.e2 = [E[0].re / a, E[0].im / a, E[1].re / a, E[1].im / a]; } });
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const X = -H + (i + 0.5) * px, Y = H - (j + 0.5) * px; let ar = 0, ai = 0, br = 0, bi = 0;
      for (const r of g) {
        const x = X - r.p.y, s = sample(r.F, r.c.sx * x, Y); if (!s) continue;
        const ph = PI * (r.F.kx * x * x + r.F.ky * Y * Y) / r.p.lam + 2 * PI * r.p.sin * x / r.p.lam + (r.p.ph - ref), c = Math.cos(ph), q = Math.sin(ph), re = s[0] * c - s[1] * q, im = s[0] * q + s[1] * c, e = r.e2;
        ar += re * e[0] - im * e[1]; ai += re * e[1] + im * e[0]; br += re * e[2] - im * e[3]; bi += re * e[3] + im * e[2];
      }
      const k = j * n + i, v = ar * ar + ai * ai + br * br + bi * bi; I[k] += v; part[k] += v;
      if (!gi) phase[k] = Math.hypot(ar, ai) >= Math.hypot(br, bi) ? Math.atan2(ai, ar) : Math.atan2(bi, br);
    }
  });
  const out = { I, phase, n, F: H, px, notes: (plan.notes || []).slice(), beams: runs.length, colours: [...byLam].map(([lambda, a]) => ({ lambda, I: a, color: runs.find(r => r.p.lambda === lambda).p.color })), cuts: runs[0].c.cut, sent: paths.reduce((s, p) => s + p.P, 0), power: runs.reduce((s, r) => s + r.c.st.P, 0) };
  if (washed) out.notes.push('Some beams cross at such an angle that their fringes are finer than a pixel: they are added without fringes. Use a smaller field of view to see them.');
  if (runs.some(r => r.c.cut.some(c => c.coarse))) out.notes.push('The mask has detail finer than the grid can hold. Raise the grid, or shrink the beam on the mask.');
  out.cuts = out.cuts.filter(c => !c.coarse);
  let pk = 0, at = 0, tot = 0, mx = 0, my = 0; I.forEach((v, k) => { if (v > pk) { pk = v; at = k; } tot += v; mx += v * (-H + (k % n + 0.5) * px); my += v * (H - (Math.floor(k / n) + 0.5) * px); });
  let sx = 0, sy = 0; mx /= tot || 1; my /= tot || 1; I.forEach((v, k) => { sx += v * (-H + (k % n + 0.5) * px - mx) ** 2; sy += v * (H - (Math.floor(k / n) + 0.5) * px - my) ** 2; });
  Object.assign(out, { peak: pk, at, seen: tot * px * px, d4x: 4 * Math.sqrt(sx / (tot || 1)), d4y: 4 * Math.sqrt(sy / (tot || 1)) });
  // cuts through the centre of the pattern (a ring shows its dark middle), or through the brightest pixel if the centre lines miss the light
  const mid = v => Math.max(0, Math.min(n - 1, Math.round((v + H) / px - 0.5)));
  let row = n - 1 - mid(my), col = mid(mx), top = 0; for (let i = 0; i < n; i++) top = Math.max(top, I[row * n + i], I[i * n + col]);
  if (top < 0.5 * pk) { row = Math.floor(at / n); col = at % n; }
  out.cx = Array.from({ length: n }, (_, i) => I[row * n + i]); out.cy = Array.from({ length: n }, (_, j) => I[(n - 1 - j) * n + col]); out.axis = Array.from({ length: n }, (_, i) => -H + (i + 0.5) * px);
  const fw = a => { const tp = Math.max(...a), h = tp / 2, m = a.indexOf(tp); let l = m, r = m; while (l > 0 && a[l - 1] >= h) l--; while (r < n - 1 && a[r + 1] >= h) r++; const L = l > 0 ? l - (a[l] - h) / (a[l] - a[l - 1]) : l, R = r < n - 1 ? r + (a[r] - h) / (a[r] - a[r + 1]) : r; return (R - L) * px; };
  out.fwx = fw(out.cx); out.fwy = fw(out.cy);
  return out;
};

/* ---------- along the beam ----------
   |E|² in the table plane from the last lens or mask to the detector (strongest beam) */
WO.along = (plan, opt = {}) => {
  if (!plan.paths.length) return null;
  const N = opt.N || 256, nz = opt.nz || 160, nx = opt.nx || 128, p = plan.paths[0], c = WO.carry(p, N);
  if (!c.last || !(c.last.L > 0) || !(c.st.P > 0)) return null;
  const st = c.last.st, L = c.last.L, lam = st.lam, at = z => Object.assign({}, st, { M: mul(free(z), st.M) });
  const e = [0, 0.5, 1].map(k => WO.extent(land(at(Math.max(1e-6, k * L)), N), 0.97)), H = opt.half || 1.3 * Math.min(Math.max(...e.map(q => q.x)), 4 * Math.max(e[0].x, e[2].x)), I = new Float64Array(nz * nx);
  let Fy = null;                                                            // spectrum over y, once
  for (let k = 0; k < nz; k++) {
    const s = at(Math.max(1e-6, (k + 0.5) / nz * L));
    if (!s.F) { const g = qw(abcdq(s.q, s.M), lam), a = 2 * s.P / (PI * g.w * g.w); for (let i = 0; i < nx; i++) { const x = -H + (i + 0.5) * 2 * H / nx; I[i * nz + k] = a * Math.exp(-2 * x * x / (g.w * g.w)); } continue; }
    const F = s.F, Mx = after(F, s.M)(F.kx), My = after(F, s.M)(F.ky), re = new Float64Array(N), im = new Float64Array(N), c0 = N / 2;
    if (useCollins(N, F.dy, My, lam)) {
      const g = F.dy / Math.sqrt(lam * Math.abs(My.B));
      for (let j = 0; j < N; j++) { const y = (j - c0) * F.dy, ph = PI * My.A * y * y / (lam * My.B), a = g * Math.cos(ph), b = g * Math.sin(ph); for (let i = 0; i < N; i++) { const q = j * N + i; re[i] += F.re[q] * a - F.im[q] * b; im[i] += F.re[q] * b + F.im[q] * a; } }
    } else {
      if (!Fy) { const T = czt(N, 1 / N), a = new Float64Array(N), b = new Float64Array(N); Fy = { re: new Float64Array(N * N), im: new Float64Array(N * N) }; for (let i = 0; i < N; i++) { for (let j = 0; j < N; j++) { a[j] = F.re[j * N + i]; b[j] = F.im[j * N + i]; } T(a, b); for (let j = 0; j < N; j++) { Fy.re[j * N + i] = a[j]; Fy.im[j * N + i] = b[j]; } } }
      const g = 1 / (N * Math.sqrt(Math.abs(My.A))), df = 1 / (N * F.dy);
      for (let j = 0; j < N; j++) { const f = (j - c0) * df, ph = -PI * lam * My.B / My.A * f * f, a = g * Math.cos(ph), b = g * Math.sin(ph); for (let i = 0; i < N; i++) { const q = j * N + i; re[i] += Fy.re[q] * a - Fy.im[q] * b; im[i] += Fy.re[q] * b + Fy.im[q] * a; } }
    }
    const d2 = Math.min(2 * H, maxWindow(N, F.dx, Mx, lam)) / N; axis(N, F.dx, Mx, lam, d2)(re, im);
    for (let i = 0; i < nx; i++) { const x = c.sx * (-H + (i + 0.5) * 2 * H / nx), u = x / d2 + c0, a = Math.floor(u); if (a < 0 || a >= N - 1) continue; const f = u - a, v = q => re[q] * re[q] + im[q] * im[q]; I[i * nz + k] = v(a) * (1 - f) + v(a + 1) * f; }
  }
  return { I, nz, nx, L, H };
};
})();
