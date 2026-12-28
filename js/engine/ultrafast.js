/* ═══════════════════════════════════════════════════════════
   RNBeamX — engine/ultrafast.js
   Ultrashort pulses, as a field on a time grid.

   The tracer notes what each pulse met on its way (its "chain"): glass
   with its thickness, mirrors and compressors with a group-delay
   dispersion, filters, frequency-doubling crystals. Here the pulse of the
   laser is taken through that chain,
       A(Ω) → A(Ω) e^(−iφ(Ω)),  φ = k(ω)L from the Sellmeier data, to all orders
       E(t) → E(t)^m            in a crystal (harmonic m, undepleted)
   with the carrier and the group delay split off, so t = 0 is the arrival
   of the centre colour. Convention: E(t) = Re a(t) e^(iω₀t); a positive
   GDD delays blue against red.

   Units: fs, nm, rad/fs, fs², fs³; glass and focus in mm; P in mW, the
   repetition rate in MHz. Pure functions: trace or numbers in, numbers out.
═══════════════════════════════════════════════════════════ */
(function () {
'use strict';
const RNBX = window.RNBX = window.RNBX || {};
const U = RNBX.util, O = RNBX.optics, UF = RNBX.ultrafast = {};
const PI = Math.PI, C = 299.792458, LN2 = Math.LN2;                      // nm/fs
const NMAX = 65536;

/* ---------- FFT (radix 2, in place; sign −1: t → Ω, +1: Ω → t, unscaled) ---------- */
const fft = (re, im, sign) => {
  const N = re.length;
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= N; len <<= 1) {
    const h = len >> 1, wr = new Float64Array(h), wi = new Float64Array(h);
    for (let k = 0; k < h; k++) { const a = sign * 2 * PI * k / len; wr[k] = Math.cos(a); wi[k] = Math.sin(a); }
    for (let i = 0; i < N; i += len) for (let k = 0; k < h; k++) {
      const p = i + k, q = p + h, xr = re[q] * wr[k] - im[q] * wi[k], xi = re[q] * wi[k] + im[q] * wr[k];
      re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
    }
  }
};
UF.fft = fft;

/* ---------- glass ---------- */
const known = mat => !!(O.MATERIALS[mat] && O.MATERIALS[mat].B);
const kOf = (mat, w) => O.index(mat, 2 * PI * C / w) * w / C;             // rad/nm
/* index, group index, GVD (fs²/mm) and third order (fs³/mm) */
UF.glass = (mat, nm) => {
  if (!known(mat)) return { n: 0, ng: 0, gvd: 0, tod: 0 };
  const w = 2 * PI * C / nm, h = w * 0.004, k = [-3, -2, -1, 0, 1, 2, 3].map(i => kOf(mat, w + i * h));
  return { n: O.index(mat, nm), ng: C * (k[1] - 8 * k[2] + 8 * k[4] - k[5]) / (12 * h), gvd: 1e6 * (-k[1] + 16 * k[2] - 30 * k[3] + 16 * k[4] - k[5]) / (12 * h * h),
    tod: 1e6 * (k[0] - 8 * k[1] + 13 * k[2] - 13 * k[4] + 8 * k[5] - k[6]) / (8 * h * h * h) };
};
const gcache = new Map(), glass = (mat, nm) => { const k = mat + '|' + nm; if (!gcache.has(k)) { if (gcache.size > 400) gcache.clear(); gcache.set(k, UF.glass(mat, nm)); } return gcache.get(k); };

/* ---------- what each element of a chain adds ---------- */
UF.budget = pu => {
  let lam = pu.lam;
  return pu.ch.map(e => {
    const r = { id: e.id, k: e.k, lam, gdd: 0, tod: 0, delay: 0, L: e.L || 0, mat: e.mat || '' };
    if (e.k === 'mat') { const g = glass(e.mat, lam); r.gdd = g.gvd * e.L; r.tod = g.tod * e.L; r.delay = (g.ng - g.n) * e.L * 1e6 / C; }
    else if (e.k === 'poly') { r.gdd = e.gdd || 0; r.tod = e.tod || 0; }
    else if (e.k === 'shg') { lam /= e.m; r.m = e.m; }
    return r;
  });
};
/* second-order and third-order sum up to the first crystal */
UF.total = pu => { const out = { gdd: 0, tod: 0 }; for (const b of UF.budget(pu)) { if (b.k === 'shg') break; out.gdd += b.gdd; out.tod += b.tod; } return out; };
/* time of flight from the laser (fs), at the group velocity */
UF.arrival = a => a.opl * 1e6 / C + UF.budget(a).reduce((s, b) => s + b.delay, 0);

/* ---------- the pulse ---------- */
/* intensity envelope, or 0-phase envelope, of the laser */
const shape0 = (shape, tau) => shape === 'sech' ? t => 1 / Math.cosh(1.7627471740390859 * t / tau) : t => Math.exp(-2 * LN2 * t * t / (tau * tau));
const fcache = new Map();
/* field after the chain: { N, dt, re, im (centred, t = (i − N/2) dt), lam } or { over: true, fwhm } when it is stretched too far for the grid */
UF.field = pu => {
  const key = [pu.tau, pu.shape, pu.lam].join() + JSON.stringify(pu.ch.map(e => [e.k, e.mat, e.L, e.gdd, e.tod, e.m, e.gvm, e.f && [e.f.mode, e.f.center, e.f.width, e.f.edge]]));
  if (fcache.has(key)) return fcache.get(key);
  if (fcache.size > 60) fcache.delete(fcache.keys().next().value);
  const r = compute(pu); fcache.set(key, r); return r;
};
const compute = pu => {
  const { tau } = pu, B = UF.budget(pu), span = (pu.shape === 'sech' ? 6 : 4.5) * 4 * LN2 / tau;
  let g = 0, d = 0, G = 0, D = 0, extra = 0, lam = pu.lam;
  B.forEach((b, i) => { const e = pu.ch[i]; g += b.gdd; d += b.tod; G = Math.max(G, Math.abs(g)); D = Math.max(D, Math.abs(d)); if (e.k === 'shg') { extra += 2 * Math.abs((e.gvm || 0) * (e.L || 0)); lam /= e.m; }
    if (e.k === 'flt' && e.f.width > 0 && ['bandpass', 'notch'].includes(e.f.mode || 'bandpass')) extra += 60 / (2 * PI * C * e.f.width / (b.lam * b.lam)); });
  const dt = tau / 12, T = 20 * tau + 2.2 * (G * span + D * span * span / 4) + extra; let N = 512; while (N * dt < T && N <= NMAX) N *= 2;
  if (N > NMAX) return { over: true, lam, fwhm: RNBX.labcalc ? RNBX.labcalc.pulseWidth(tau, g) : NaN };
  const re = new Float64Array(N), im = new Float64Array(N), f = shape0(pu.shape, tau), h = N / 2, dw = 2 * PI / (N * dt);
  // stored from t = 0 on, negative times in the upper half
  for (let i = 0; i < N; i++) re[i] = f((i < h ? i : i - N) * dt);
  let spec = false, wc = 2 * PI * C / pu.lam, clip = 1, walk = 1;
  const toW = () => { if (!spec) { fft(re, im, -1); spec = true; } }, toT = () => { if (spec) { fft(re, im, 1); for (let i = 0; i < N; i++) { re[i] /= N; im[i] /= N; } spec = false; } };
  const each = fn => { for (let i = 0; i < N; i++) if (re[i] || im[i]) fn(i, (i < h ? i : i - N) * dw); };
  const sum = () => { let s = 0; for (let i = 0; i < N; i++) s += re[i] * re[i] + im[i] * im[i]; return s; };
  for (const e of pu.ch) {
    if (e.k === 'mat' && !known(e.mat)) continue;
    if (e.k === 'shg') {
      toT(); let mx = 0; for (let i = 0; i < N; i++) mx = Math.max(mx, re[i] * re[i] + im[i] * im[i]);
      for (let i = 0; i < N; i++) { let a = re[i], b = im[i]; const x = a, y = b; for (let m = 1; m < e.m; m++) { const t = a * x - b * y; b = a * y + b * x; a = t; } const n = Math.pow(mx || 1, -e.m / 2); re[i] = a * n; im[i] = b * n; }
      wc *= e.m;
      if (e.gvm && e.L) { toW(); const s0 = sum(); each((i, W) => { const x = W * e.gvm * e.L / 2, s = Math.abs(x) < 1e-9 ? 1 : Math.sin(x) / x; re[i] *= s; im[i] *= s; }); walk *= s0 > 0 ? sum() / s0 : 1; }
      continue;
    }
    toW();
    if (e.k === 'flt') {
      const s0 = sum(), T0 = O.filterT(e.f, 2 * PI * C / wc) || 1;
      each((i, W) => { const w = wc + W, a = w > 0 ? Math.sqrt(O.filterT(e.f, 2 * PI * C / w) / T0) : 0; re[i] *= a; im[i] *= a; }); clip *= s0 > 0 ? sum() / s0 : 1; continue;
    }
    let peak = 0; for (let i = 0; i < N; i++) peak = Math.max(peak, re[i] * re[i] + im[i] * im[i]);
    const gl = e.k === 'mat' ? glass(e.mat, 2 * PI * C / wc) : null, k0 = gl ? kOf(e.mat, wc) : 0;
    each((i, W) => {
      if (re[i] * re[i] + im[i] * im[i] < peak * 1e-20) { re[i] = im[i] = 0; return; }
      const w = wc + W, phi = gl ? (w > wc * 0.2 ? (kOf(e.mat, w) - k0 - gl.ng / C * W) * e.L * 1e6 : 0) : (e.gdd || 0) * W * W / 2 + (e.tod || 0) * W * W * W / 6;
      const c = Math.cos(phi), s = -Math.sin(phi), a = re[i]; re[i] = a * c - im[i] * s; im[i] = a * s + im[i] * c;
    });
  }
  toT();
  const R = new Float64Array(N), J = new Float64Array(N); for (let i = 0; i < N; i++) { R[(i + h) % N] = re[i]; J[(i + h) % N] = im[i]; }
  return { N, dt, re: R, im: J, lam: 2 * PI * C / wc, clip, walk };
};

/* full width at half maximum of sampled values: outermost half-maximum crossings */
UF.fwhm = (x, y) => {
  let m = 0, i0 = -1, i1 = -1; for (const v of y) m = Math.max(m, v); if (!(m > 0)) return 0;
  for (let i = 0; i < y.length; i++) if (y[i] >= m / 2) { if (i0 < 0) i0 = i; i1 = i; }
  const cut = (i, j) => (y[j] == null ? x[i] : x[i] + (x[j] - x[i]) * (y[i] - m / 2) / (y[i] - y[j]));
  return Math.abs(cut(i1, i1 + 1) - cut(i0, i0 - 1));
};
const spectrum = F => {
  const { N, dt } = F, re = new Float64Array(N), im = new Float64Array(N), h = N / 2;
  for (let i = 0; i < N; i++) { re[(i + h) % N] = F.re[i]; im[(i + h) % N] = F.im[i]; }
  fft(re, im, -1); const w = new Float64Array(N), R = new Float64Array(N), J = new Float64Array(N), dw = 2 * PI / (N * dt);
  for (let i = 0; i < N; i++) { const k = (i + h) % N; w[i] = (i - h) * dw; R[i] = re[k]; J[i] = im[k]; }
  return { w, re: R, im: J, dw };
};
const abs2 = (r, j) => { const o = new Float64Array(r.length); for (let i = 0; i < o.length; i++) o[i] = r[i] * r[i] + j[i] * j[i]; return o; };
/* part of an axis that holds the signal, resampled to n points */
const view = (x, y, n = 401, pad = 0.6) => {
  let m = 0, a = 0, b = y.length - 1; for (const v of y) m = Math.max(m, v);
  while (a < b && y[a] < m * 1e-3) a++; while (b > a && y[b] < m * 1e-3) b--;
  const p = Math.max(2 * (x[1] - x[0]), (x[b] - x[a]) * pad / 2), lo = Math.max(x[0], x[a] - p), hi = Math.min(x[x.length - 1], x[b] + p), dx = x[1] - x[0], X = [], Y = [];
  for (let i = 0; i < n; i++) { const v = lo + (hi - lo) * i / (n - 1), f = U.clamp((v - x[0]) / dx, 0, y.length - 1.001), k = Math.floor(f); X.push(v); Y.push(y[k] + (y[k + 1] - y[k]) * (f - k)); }
  return { x: X, y: Y };
};
const axis = F => Float64Array.from({ length: F.N }, (_, i) => (i - F.N / 2) * F.dt);

/* everything about one pulse. pu: chain entry; P (mW), rep (MHz), w (1/e² radius, mm) are optional */
UF.analyse = pu => {
  const F = UF.field(pu), rep = pu.rep > 0 ? pu.rep : 80, sf = pu.shape === 'sech' ? 0.8813735870195429 * 2 / 1.7627471740390859 : 0.5 * Math.sqrt(PI / LN2);
  if (F.over) { const E = (pu.P || 0) / rep, pk = E / (sf * F.fwhm) * 1e6; return { over: true, lam: F.lam, fwhm: F.fwhm, energy: E, peak: pk, peakI: pu.w > 0 ? 2 * pk / (PI * pu.w * pu.w * 0.01) : 0, fluence: pu.w > 0 ? 2 * E * 1e-6 / (PI * pu.w * pu.w * 0.01) : 0 }; }
  const I = abs2(F.re, F.im), t = axis(F), s = spectrum(F), S = abs2(s.re, s.im); let Ip = 0, sI = 0; for (const v of I) { Ip = Math.max(Ip, v); sI += v; }
  // spectrum against wavelength (per nm: dω/dλ = 2πc/λ²)
  const wc = 2 * PI * C / F.lam, vw = view(s.w, S, 801, 0.4), lam = [], sl = []; for (let i = vw.x.length - 1; i >= 0; i--) { const w = wc + vw.x[i]; if (w <= 0) continue; const l = 2 * PI * C / w; lam.push(l); sl.push(vw.y[i] * w * w); }
  const m = Math.max(...sl) || 1, dnu = UF.fwhm(s.w, S) / (2 * PI), fwhm = UF.fwhm(t, I);
  // shortest pulse this spectrum allows: the same colours in step
  const r = new Float64Array(F.N), j = new Float64Array(F.N); for (let i = 0; i < F.N; i++) r[(i + F.N / 2) % F.N] = Math.sqrt(S[i]);
  fft(r, j, 1); const T0 = abs2(r, j), TL = new Float64Array(F.N); for (let i = 0; i < F.N; i++) TL[(i + F.N / 2) % F.N] = T0[i];
  const E = (pu.P || 0) / rep * F.clip, teff = sI * F.dt / (Ip || 1), pk = E / teff * 1e6, vt = view(t, I);
  return { F, lam: F.lam, fwhm, limit: UF.fwhm(t, TL), nm: UF.fwhm(lam, sl), thz: dnu * 1000, tbp: dnu * fwhm, teff, clip: F.clip, walk: F.walk,
    energy: E, peak: pk, peakI: pu.w > 0 ? 2 * pk / (PI * pu.w * pu.w * 0.01) : 0, fluence: pu.w > 0 ? 2 * E * 1e-6 / (PI * pu.w * pu.w * 0.01) : 0,     // nJ, W, W/cm², mJ/cm²
    time: { x: vt.x, y: vt.y.map(v => v / Ip) }, spec: { x: lam, y: sl.map(v => v / m) } };
};

/* ---------- correlations ---------- */
/* ∫ a(t) b*(t − τ) dt for centred fields on the same grid, centred on τ = 0 */
const correlate = (ar, ai, br, bi) => {
  const N = ar.length, Ar = Float64Array.from(ar), Ai = Float64Array.from(ai), Br = Float64Array.from(br), Bi = Float64Array.from(bi); fft(Ar, Ai, -1); fft(Br, Bi, -1);
  const r = new Float64Array(N), i = new Float64Array(N); for (let k = 0; k < N; k++) { r[k] = Ar[k] * Br[k] + Ai[k] * Bi[k]; i[k] = Ai[k] * Br[k] - Ar[k] * Bi[k]; }
  fft(r, i, 1); const R = new Float64Array(N), J = new Float64Array(N), h = N / 2; for (let k = 0; k < N; k++) { R[(k + h) % N] = r[k] / N; J[(k + h) % N] = i[k] / N; } return { re: R, im: J };
};
/* two fields on one grid (the finer step, the longer window) */
const together = (A, B) => {
  const dt = Math.min(A.dt, B.dt), T = Math.max(A.N * A.dt, B.N * B.dt); let N = 512; while (N * dt < T && N < 4 * NMAX) N *= 2;
  const put = F => { if (F.N === N && F.dt === dt) return F; const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) { const x = (i - N / 2) * dt / F.dt + F.N / 2, k = Math.floor(x), f = x - k; if (k < 0 || k + 1 >= F.N) continue; re[i] = F.re[k] * (1 - f) + F.re[k + 1] * f; im[i] = F.im[k] * (1 - f) + F.im[k + 1] * f; } return { N, dt, re, im }; };
  return [put(A), put(B)];
};
/* intensity cross-correlation ∫ I₁(t) I₂(t − τ) dt */
UF.cross = (p1, p2) => {
  const a = UF.field(p1), b = UF.field(p2); if (a.over || b.over) return null;
  const [A, B] = together(a, b), z = new Float64Array(A.N), c = correlate(abs2(A.re, A.im), z, abs2(B.re, B.im), z).re, t = axis(A), v = view(t, c); let m = 0; for (const q of c) m = Math.max(m, q);
  return { fwhm: UF.fwhm(t, c), x: v.x, y: v.y.map(q => q / m), at: tau => { const f = tau / A.dt + A.N / 2, k = Math.floor(f); return k < 0 || k + 1 >= A.N ? 0 : (c[k] + (c[k + 1] - c[k]) * (f - k)) / m; } };
};
UF.autocorr = pu => UF.cross(pu, pu);
/* how much of the full fringe contrast two pulses give when one arrives dT (fs) after the other */
UF.contrast = (p1, p2, dT) => {
  const a = UF.field(p1), b = UF.field(p2); if (a.over || b.over || Math.abs(a.lam - b.lam) > 1e-6 * a.lam) return null;
  const [A, B] = together(a, b), sa = spectrum(A), sb = spectrum(B); let r = 0, j = 0, x = 0, y = 0;
  for (let i = 0; i < A.N; i++) { const pr = sa.re[i] * sb.re[i] + sa.im[i] * sb.im[i], pi = sa.im[i] * sb.re[i] - sa.re[i] * sb.im[i], c = Math.cos(sa.w[i] * dT), s = Math.sin(sa.w[i] * dT); r += pr * c - pi * s; j += pr * s + pi * c; x += sa.re[i] ** 2 + sa.im[i] ** 2; y += sb.re[i] ** 2 + sb.im[i] ** 2; }
  // beyond half the window the sampled spectrum repeats: nothing is left there
  return Math.abs(dT) > A.N * A.dt / 2 ? 0 : Math.hypot(r, j) / Math.sqrt(x * y || 1);
};
/* fringe-resolved (interferometric) second-order autocorrelation: 8 at the top, 1 far out */
UF.interferometric = pu => {
  const F = UF.field(pu); if (F.over) return null;
  const { N, dt } = F, I = abs2(F.re, F.im), z = new Float64Array(N), Er = Float64Array.from(I, (v, i) => v * F.re[i]), Ei = Float64Array.from(I, (v, i) => v * F.im[i]), Qr = Float64Array.from(I, (v, i) => F.re[i] ** 2 - F.im[i] ** 2), Qi = Float64Array.from(I, (v, i) => 2 * F.re[i] * F.im[i]);
  const G = correlate(I, z, I, z).re, A1 = correlate(Er, Ei, F.re, F.im), A2 = correlate(F.re, F.im, Er, Ei), B = correlate(Qr, Qi, Qr, Qi), n = 2 * I.reduce((s, v) => s + v * v, 0), w = 2 * PI * C / F.lam;
  const v = view(axis(F), G, 3, 0.4), T = Math.max(Math.abs(v.x[0]), Math.abs(v.x[2])), per = F.lam / C, cyc = 2 * T / per, fine = cyc <= 320, M = fine ? Math.ceil(cyc * 16) : 500, x = [], y = [], up = [], lo = [];
  for (let i = 0; i <= M; i++) {
    const t = -T + 2 * T * i / M, f = U.clamp(t / dt + N / 2, 0, N - 1.001), k = Math.floor(f), q = f - k, at = a => a[k] + (a[k + 1] - a[k]) * q, g = at(G), ar = at(A1.re) + at(A2.re), ai = at(A1.im) + at(A2.im), br = at(B.re), bi = at(B.im);
    x.push(t); up.push((n + 4 * g + 4 * Math.hypot(ar, ai) + 2 * Math.hypot(br, bi)) / n); lo.push((n + 4 * g - 4 * Math.hypot(ar, ai) + 2 * Math.hypot(br, bi)) / n);
    if (fine) y.push((n + 4 * g + 4 * (ar * Math.cos(w * t) - ai * Math.sin(w * t)) + 2 * (br * Math.cos(2 * w * t) - bi * Math.sin(2 * w * t))) / n);
  }
  return { x, y: fine ? y : null, up, lo };
};
/* second-harmonic FROG trace: rows = wavelength of the signal (short at the top), columns = delay */
UF.frog = (pu, n = 128) => {
  const F = UF.field(pu); if (F.over || F.N > 16384) return null;
  const { N, dt } = F, I = abs2(F.re, F.im), z = new Float64Array(N), G = correlate(I, z, I, z).re, v = view(axis(F), G, 3, 0.2), T = Math.max(Math.abs(v.x[0]), Math.abs(v.x[2]));
  const s = spectrum(F), Q = abs2(s.re, s.im), vw = view(s.w, Q, 3, 0.1), W = Math.min(PI / dt, 1.5 * Math.max(Math.abs(vw.x[0]), Math.abs(vw.x[2]))), dw = 2 * PI / (N * dt), out = new Float64Array(n * n);
  let m = 0; const re = new Float64Array(N), im = new Float64Array(N);
  for (let c = 0; c < n; c++) {
    const k = Math.round((-T + 2 * T * c / (n - 1)) / dt);
    for (let i = 0; i < N; i++) { const j = i - k; if (j < 0 || j >= N) { re[i] = im[i] = 0; } else { re[i] = F.re[i] * F.re[j] - F.im[i] * F.im[j]; im[i] = F.re[i] * F.im[j] + F.im[i] * F.re[j]; } }
    fft(re, im, -1);
    for (let r = 0; r < n; r++) { const f = (W - 2 * W * r / (n - 1)) / dw, a = Math.floor(f), q = f - a, p = i => { const l = ((i % N) + N) % N; return re[l] * re[l] + im[l] * im[l]; }, val = p(a) * (1 - q) + p(a + 1) * q; out[r * n + c] = val; m = Math.max(m, val); }
  }
  const wc = 4 * PI * C / F.lam; for (let i = 0; i < out.length; i++) out[i] /= m || 1;
  return { n, I: out, T, lam: [2 * PI * C / (wc + W), 2 * PI * C / (wc - W)] };
};

/* ---------- frequency doubling of a focused beam ----------
   Boyd–Kleinman focusing factor h at the best phase matching (no walk-off angle):
   xi = L/b (b: confocal length in the crystal), mu: focus position, 0 = middle, ±1 = faces */
const hcache = new Map();
UF.focusFactor = (xi, mu = 0) => {
  xi = U.clamp(xi, 1e-6, 1e4); const key = xi.toPrecision(5) + '|' + mu.toFixed(3); if (hcache.has(key)) return hcache.get(key);
  const a = -xi * (1 + mu), b = xi * (1 - mu), ua = Math.atan(a), ub = Math.atan(b), n = 600;
  // ∫ e^(iστ)/(1 + iτ) dτ with τ = tan u
  const H = s => { let r = 0, j = 0; for (let i = 0; i <= n; i++) { const u = ua + (ub - ua) * i / n, t = Math.tan(u), w = (i === 0 || i === n ? 1 : i % 2 ? 4 : 2), c = Math.cos(s * t), q = Math.sin(s * t); r += w * (c + t * q); j += w * (q - t * c); } const k = (ub - ua) / n / 3; return (r * r + j * j) * k * k / (4 * xi); };
  let best = 0, bs = 0; for (let i = 0; i <= 60; i++) { const s = 1.5 * i / 60, v = H(s); if (v > best) { best = v; bs = s; } }
  for (let d = 0.02; d > 1e-4; d /= 2) for (const s of [bs - d, bs + d]) { const v = H(s); if (v > best) { best = v; bs = s; } }
  if (hcache.size > 300) hcache.clear(); hcache.set(key, best); return best;
};
/* share of the pulse energy that is doubled. P mW; q: complex beam parameter (mm, air) at the middle of the crystal, or w (mm);
   c: { L (mm), deff (pm/V), n, gvm (fs/mm) } */
UF.shg = ({ P, lam, q, w, pu, c }) => {
  const zR = q ? Math.max(1e-6, q.im) : PI * w * w / (lam * 1e-6), L = Math.max(1e-6, c.L), xi = L / (2 * c.n * zR), mu = q ? U.clamp(-q.re * c.n / (L / 2), -50, 50) : 0;
  const h = UF.focusFactor(xi, mu), l = lam * 1e-9, d = c.deff * 1e-12, g = 16 * PI * PI * d * d * L * 1e-3 * h / (8.8541878128e-12 * 299792458 * c.n * c.n * l * l * l);        // per watt
  const conv = p => { const x = Math.tanh(Math.sqrt(g * p)); return x * x; };
  if (!pu) return { eff: conv(P * 1e-3), perW: g, h, xi };
  const a = UF.analyse(pu); if (a.over) return { eff: conv((P / (pu.rep > 0 ? pu.rep : 80)) / a.fwhm * 1e6 * 0.94), perW: g, h, xi };
  const pk = UF.analyse(Object.assign({}, pu, { P })).peak, y = a.time.y; let s = 0, e = 0; y.forEach(v => { s += v; e += v * conv(pk * v); });
  const walk = UF.field(Object.assign({}, pu, { ch: pu.ch.concat([{ k: 'shg', m: 2, L, gvm: c.gvm }]) })).walk;
  return { eff: s > 0 ? e / s * (walk == null ? 1 : walk) : 0, perW: g, h, xi, peak: pk, walk };
};

/* ---------- from the drawing ---------- */
const def = o => RNBX.lib.get(o.type) || {};
UF.nameOf = o => { const t = o.label && o.label.text && RNBX.text ? RNBX.text.fill(o.label.text, o.props).replace(/[_^{}\\]/g, '').replace(/\s*\n\s*/g, ' ') : ''; return t || def(o).name || o.type; };
/* pulses that reach a part, first come first; the same colour by the same way only once */
UF.arrivals = (tr, id) => {
  const seen = {}; (tr.pulsesAt[id] || []).forEach(a => { const k = a.key; if (!seen[k] || a.P > seen[k].P) seen[k] = a; });
  return Object.values(seen).map(a => Object.assign({}, a, { t: UF.arrival(a) })).sort((a, b) => a.t - b.t);
};
UF.places = (doc, tr) => doc.objects.filter(o => !o.hidden && tr.pulsesAt[o.id] && tr.pulsesAt[o.id].length);

/* parts in the chain whose dispersion can be set, and the setting that gives the highest peak at this point */
UF.tunable = (doc, pu) => { const ids = []; for (const e of pu.ch) { if (e.k === 'shg') break; const o = e.id && doc.objects.find(q => q.id === e.id); if (e.k === 'poly' && o && 'gdd' in o.props && !ids.includes(e.id)) ids.push(e.id); } return ids; };
UF.compress = (doc, pu, id) => {
  const n = pu.ch.filter(e => e.id === id && e.k === 'poly').length, o = doc.objects.find(q => q.id === id); if (!n || !o) return null;
  const now = +o.props.gdd || 0, peak = g => { const a = UF.analyse(Object.assign({}, pu, { P: 1, ch: pu.ch.map(e => (e.id === id && e.k === 'poly' ? Object.assign({}, e, { gdd: g }) : e)) })); return a.over ? 0 : a.peak; };
  let c = now - UF.total(pu).gdd / n, w = 0.5 * pu.tau * pu.tau / n; const r = (Math.sqrt(5) - 1) / 2; let a = c - w, b = c + w, x = b - r * (b - a), y = a + r * (b - a), fx = peak(x), fy = peak(y);
  for (let i = 0; i < 24; i++) { if (fx > fy) { b = y; y = x; fy = fx; x = b - r * (b - a); fx = peak(x); } else { a = x; x = y; fx = fy; y = a + r * (b - a); fy = peak(y); } }
  const m = (a + b) / 2; c = peak(m) > peak(c) * (1 + 1e-6) ? m : c; return { gdd: Math.abs(c) > 100 ? Math.round(c) : U.round(c, 2), now, passes: n };
};

/* parts that can set the time between two pulses, and the shift that makes them meet */
UF.delayParts = doc => doc.objects.filter(o => ['retro', 'mirror'].includes(o.type) && !o.hidden && !o.drawOnly);
UF.timeZero = (doc, place, ka, kb, id) => {
  const d = JSON.parse(JSON.stringify(doc)), o = d.objects.find(q => q.id === id); if (!o) return null;
  const x0 = o.x, y0 = o.y, dir = U.dirToWorld(o, [1, 0]), sc = doc.style.scale || 10;
  const gap = s => { o.x = x0 + dir[0] * s; o.y = y0 + dir[1] * s; const l = UF.arrivals(RNBX.trace(d), place), a = l.find(q => q.key === ka), b = l.find(q => q.key === kb); return a && b ? b.t - a.t : null; };
  const g0 = gap(0); if (g0 == null) return null; let s = 0, g = g0; const e = 0.01, g1 = gap(e); if (g1 == null || Math.abs(g1 - g0) < 1) return { error: 'moves' }; let k = (g1 - g0) / e;
  for (let i = 0; i < 12 && Math.abs(g) > 0.01; i++) { const s2 = s - g / k, h = gap(s2); if (h == null) return { error: 'lost', shift: s2 * sc }; if (Math.abs(s2 - s) > 1e-9) k = (h - g) / (s2 - s) || k; s = s2; g = h; }
  return Math.abs(g) > 0.5 ? { error: 'lost', shift: s * sc } : { x: x0 + dir[0] * s, y: y0 + dir[1] * s, shift: s * sc, gap: g0, left: g };
};

/* ---------- live pulse analyser in the figure ---------- */
UF.fmtT = fs => !Number.isFinite(fs) ? '–' : Math.abs(fs) < 0.005 ? '0 fs' : Math.abs(fs) >= 1e6 ? +(fs / 1e6).toPrecision(3) + ' ns' : Math.abs(fs) >= 1000 ? +(fs / 1000).toPrecision(3) + ' ps' : +fs.toPrecision(3) + ' fs';
UF.screen = (tr, o) => {
  const l = UF.arrivals(tr, o.id).sort((a, b) => b.P - a.P)[0]; if (!l) return { text: 'no pulse' };
  const a = UF.analyse(l), show = o.props.show; if (a.over) return { text: UF.fmtT(a.fwhm) };
  if (show === 'spectrum') return { x: a.spec.x, y: a.spec.y, text: +a.nm.toPrecision(3) + ' nm' };
  if (show === 'ac') { const c = UF.autocorr(l); return { x: c.x, y: c.y, text: UF.fmtT(c.fwhm) }; }
  if (show === 'iac') { const c = UF.interferometric(l); return { x: c.x, y: (c.y || c.up).map(v => v / 8), y2: c.y ? null : c.lo.map(v => v / 8), text: '8 : 1' }; }
  if (show === 'frog') { const f = UF.frog(l, 96); return f ? { frog: f, text: '±' + UF.fmtT(f.T) } : { text: 'too long' }; }
  return { x: a.time.x, y: a.time.y, text: UF.fmtT(a.fwhm) };
};
})();
