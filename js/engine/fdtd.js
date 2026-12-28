/* ═══════════════════════════════════════════════════════════
   RNBeamX — engine/fdtd.js
   Maxwell's equations in two dimensions, in the time domain (FDTD, Yee grid).

   A simulation is plain data, in µm with the origin in the middle and y
   downwards: a cell w × h, a background, shapes (the later ones on top), a
   source, flux monitors and a probe. Two polarisations are independent:
     Ez   E out of the drawing (TE for waveguides and gratings: s)
     Hz   E in the drawing (p; the one that drives metals)
   Units inside: µm, c = 1, H times the vacuum impedance.

   • open sides absorb (convolutional PML, 1/2 wavelength or 12 cells, added
     outside the cell; shapes at the edge run on into it); top and bottom
     can be periodic instead
   • dielectrics: constant n and k taken at the centre wavelength, edges
     averaged inside a grid cell (Ez: mean ε; Hz: along and across the edge)
   • metals: Drude + Lorentz fitted to the measured n, k over the band
   • source: a waveguide mode, a Gaussian or plane wave that travels to the
     right only (total-field / scattered-field line), or a point dipole
   • flux by a running Fourier transform; reflection is what comes back
     behind the source (inside the window of a waveguide mode), and the
     incident power is net + reflected
   • continuous wave: everything is averaged over whole periods at the end

   fdtdCore is self-contained, so the same code runs in a Web Worker.
═══════════════════════════════════════════════════════════ */
(function () {
'use strict';
const RNBX = window.RNBX = window.RNBX || {};
const U = RNBX.util, FD = RNBX.fdtd = {};
const PI = Math.PI;
FD.FS = 3.335640952;                                   // fs per µm of light travel

/* ═════════ time stepping (runs in the page or in a worker) ═════════ */
function fdtdCore(job) {
  const { Nx, Ny, dx, dt, ez, per, np, src, mons, lams, dec } = job, R = Nx, N = Nx * (Ny + 1), dtdx = dt / dx, TAU = 2 * Math.PI;
  const F = () => new Float32Array(N), A = F(), B = F(), H = F(), Hy = ez ? F() : null, Ex = A, Ey = B, Ez = A, Hx = H, Hz = H;     // Ez set: A = Ez, H = Hx, Hy; Hz set: A = Ex, B = Ey, H = Hz
  const jm = new Int32Array(Ny), jp = new Int32Array(Ny); for (let j = 0; j < Ny; j++) { jm[j] = (j > 0 ? j - 1 : per ? Ny - 1 : Ny) * R; jp[j] = (j < Ny - 1 ? j + 1 : per ? 0 : Ny) * R; }      // row Ny stays 0
  // CPML coefficients at E nodes and half a cell further
  const prof = (n, half, on) => { const a = new Float64Array(n), b = new Float64Array(n), sm = 0.8 * 4 / (dx * job.nb), L = np; for (let i = 0; i < n; i++) { const x = i + half, d = Math.max(L - x, x - (n - 1 - L), 0) / L; if (!on || d <= 0) { a[i] = 0; b[i] = 0; continue; } const s = sm * Math.pow(Math.min(d, 1), 3), al = 0.05 * TAU / job.lam0 * (1 - Math.min(d, 1)); b[i] = Math.exp(-(s + al) * dt); a[i] = s * (b[i] - 1) / (s + al || 1); } return [a, b]; };
  // main rows sit at integer j in y (their mirror is j + 1/2), main columns at integer i in x
  const [ax, bx] = prof(Nx, 0, true), [axh, bxh] = prof(Nx, 0.5, true), [ay, by] = prof(Ny, 0, !per), [ayh, byh] = prof(Ny, 0.5, !per), [aym, bym] = prof(Ny, -0.5, !per);
  const p1 = F(), p2 = F(), p3 = F(), p4 = F(), xs = [], ys = []; for (let i = 0; i < Nx; i++) if (i <= np + 1 || i >= Nx - np - 2) xs.push(i); if (!per) for (let j = 0; j < Ny; j++) if (j <= np + 1 || j >= Ny - np - 2) ys.push(j);
  const { ca, cb, ca2, cb2 } = job, disp = (job.disp || []).map(d => Object.assign({ P: new Float64Array(d.idx.length), Q: new Float64Array(d.idx.length), dP: d.dP || null }, d));
  // source
  const sig = t => { const u = t - src.t0; if (src.cw) { const r = t / src.ramp; return (r >= 1 ? 1 : r <= 0 ? 0 : 0.5 - 0.5 * Math.cos(Math.PI * r)) * Math.sin(src.w * t); } return Math.exp(-u * u / (2 * src.tau * src.tau)) * Math.sin(src.w * u); };
  const inc = (arr, k, amp, t) => { const i = src.i; if (src.lag) for (let j = 0; j < Ny; j++) arr[j * R + i + k] += amp(j) * sig(t - src.lag[j]); else { const s = sig(t); if (s) for (let j = 0; j < Ny; j++) arr[j * R + i + k] += amp(j) * s; } };
  // running Fourier transforms
  const M = mons.map(m => ({ n: m.idx.length, idx: m.idx, back: m.back, v: m.v, sg: m.sg, er: new Float64Array(m.idx.length * lams.length), ei: new Float64Array(m.idx.length * lams.length), hr: new Float64Array(m.idx.length * lams.length), hi: new Float64Array(m.idx.length * lams.length) }));
  const map = job.mapLam ? { r: F(), i: F(), r2: ez ? null : F(), i2: ez ? null : F(), hr: ez ? null : F(), hi: ez ? null : F() } : null, probes = job.probes.map(() => []);
  let n = 0, got = 0, peak = 0, energy = 0, state = 'run';
  const poles = field => { for (const d of disp) if (d.on === field) { const { idx, a, b, c, P, Q, inv } = d, E = field === 1 ? B : A; for (let q = 0; q < idx.length; q++) { const v = a * P[q] + b * Q[q] + c * E[idx[q]]; d.dP[q] = (v - P[q]) * inv; Q[q] = P[q]; P[q] = v; } } };
  const poles2 = field => { for (const d of disp) if (d.on === field) { const E = field === 1 ? B : A, { idx, dP } = d; for (let q = 0; q < idx.length; q++) E[idx[q]] -= dP[q]; } };
  disp.forEach(d => { d.dP = new Float64Array(d.idx.length); });
  function stepEz() {
    const t = n * dt;
    for (let j = 0; j < Ny; j++) { const o = j * R, u = jp[j]; for (let i = 0; i < Nx - 1; i++) { const k = o + i, e = Ez[k]; Hx[k] -= dtdx * (Ez[u + i] - e); Hy[k] += dtdx * (Ez[k + 1] - e); } }
    for (const j of ys) { const o = j * R, u = jp[j], a = ayh[j], b = byh[j]; for (let i = 0; i < Nx - 1; i++) { const k = o + i; p1[k] = b * p1[k] + a * (Ez[u + i] - Ez[k]); Hx[k] -= dtdx * p1[k]; } }
    for (let j = 0; j < Ny; j++) { const o = j * R; for (const i of xs) { if (i >= Nx - 1) continue; const k = o + i; p2[k] = bxh[i] * p2[k] + axh[i] * (Ez[k + 1] - Ez[k]); Hy[k] += dtdx * p2[k]; } }
    if (src.line) inc(Hy, -1, j => -dtdx * src.f[j], t);
    poles(0);
    for (let j = 0; j < Ny; j++) { const o = j * R, d = jm[j]; for (let i = 1; i < Nx - 1; i++) { const k = o + i; Ez[k] = ca[k] * Ez[k] + cb[k] * (Hy[k] - Hy[k - 1] - Hx[k] + Hx[d + i]); } }
    for (const j of ys) { const o = j * R, d = jm[j], a = ay[j], b = by[j]; for (let i = 1; i < Nx - 1; i++) { const k = o + i; p3[k] = b * p3[k] + a * (Hx[k] - Hx[d + i]); Ez[k] -= cb[k] * p3[k]; } }
    for (let j = 0; j < Ny; j++) { const o = j * R; for (const i of xs) { if (i < 1 || i >= Nx - 1) continue; const k = o + i; p4[k] = bx[i] * p4[k] + ax[i] * (Hy[k] - Hy[k - 1]); Ez[k] += cb[k] * p4[k]; } }
    if (src.line) inc(Ez, 0, j => cb[j * R + src.i] * src.g[j], t + dt / 2 + src.half);
    else Ez[src.k] += cb[src.k] * sig(t + dt / 2);
    poles2(0);
  }
  function stepHz() {
    const t = n * dt;
    for (let j = 0; j < Ny; j++) { const o = j * R, u = jp[j]; for (let i = 0; i < Nx - 1; i++) { const k = o + i; Hz[k] += dtdx * (Ex[u + i] - Ex[k] - Ey[k + 1] + Ey[k]); } }
    for (const j of ys) { const o = j * R, u = jp[j], a = ay[j], b = by[j]; for (let i = 0; i < Nx - 1; i++) { const k = o + i; p1[k] = b * p1[k] + a * (Ex[u + i] - Ex[k]); Hz[k] += dtdx * p1[k]; } }
    for (let j = 0; j < Ny; j++) { const o = j * R; for (const i of xs) { if (i >= Nx - 1) continue; const k = o + i; p2[k] = bxh[i] * p2[k] + axh[i] * (Ey[k + 1] - Ey[k]); Hz[k] -= dtdx * p2[k]; } }
    if (src.line) inc(Hz, -1, j => dtdx * src.g[j], t); else Hz[src.k] += dtdx * sig(t);
    poles(0); poles(1);
    for (let j = 0; j < Ny; j++) { const o = j * R, d = jm[j]; for (let i = 0; i < Nx - 1; i++) { const k = o + i, h = Hz[k]; Ex[k] = ca[k] * Ex[k] + cb[k] * (h - Hz[d + i]); if (i) Ey[k] = ca2[k] * Ey[k] - cb2[k] * (h - Hz[k - 1]); } }
    for (const j of ys) { const o = j * R, d = jm[j], a = aym[j], b = bym[j]; for (let i = 0; i < Nx - 1; i++) { const k = o + i; p3[k] = b * p3[k] + a * (Hz[k] - Hz[d + i]); Ex[k] += cb[k] * p3[k]; } }
    for (let j = 0; j < Ny; j++) { const o = j * R; for (const i of xs) { if (i < 1 || i >= Nx - 1) continue; const k = o + i; p4[k] = bx[i] * p4[k] + ax[i] * (Hz[k] - Hz[k - 1]); Ey[k] -= cb2[k] * p4[k]; } }
    if (src.line) inc(Ey, 0, j => cb2[j * R + src.i] * src.f[j], t + dt / 2 + src.half);
    poles2(0); poles2(1);
  }
  function sample() {
    const tE = n * dt, tH = tE - dt / 2;
    for (let l = 0; l < lams.length; l++) {
      const w = TAU / lams[l], ce = Math.cos(w * tE), se = Math.sin(w * tE), ch = Math.cos(w * tH), sh = Math.sin(w * tH);
      for (const m of M) { const E = m.v ? (ez ? Ez : Ey) : (ez ? Ez : Ex), Q = m.v ? (ez ? Hy : Hz) : (ez ? Hx : Hz), o = l * m.n; for (let q = 0; q < m.n; q++) { const k = m.idx[q], e = E[k], h = 0.5 * (Q[k] + Q[m.back[q]]); m.er[o + q] += e * ce; m.ei[o + q] += e * se; m.hr[o + q] += h * ch; m.hi[o + q] += h * sh; } }
    }
    if (map) {
      const w = TAU / job.mapLam, c = Math.cos(w * tE), s = Math.sin(w * tE), T = Nx * Ny; for (let k = 0; k < T; k++) { map.r[k] += A[k] * c; map.i[k] += A[k] * s; }
      if (!ez) { const ch = Math.cos(w * tH), sh = Math.sin(w * tH); for (let k = 0; k < T; k++) { map.r2[k] += B[k] * c; map.i2[k] += B[k] * s; map.hr[k] += H[k] * ch; map.hi[k] += H[k] * sh; } }
    }
    job.probes.forEach((k, q) => probes[q].push(ez ? Ez[k] : Hz[k]));
  }
  const api = {
    /* run at most `count` steps; 'run', 'done' (light has left), 'time' (step limit) or 'bad' */
    run(count) {
      for (let q = 0; q < count && state === 'run'; q++) {
        if (ez) stepEz(); else stepHz(); n++;
        if (n > job.from && n % dec === 0) { sample(); got++; }
        if (n % 100 === 0) {
          let e = 0; const Q = ez ? Ez : Hz; for (let k = 0; k < Nx * Ny; k += 3) e += Q[k] * Q[k]; energy = e; if (e > peak) peak = e;
          if (!(e < 1e30)) state = 'bad'; else if (!src.cw && n * dt > src.end && e < peak * job.tol) state = 'done';
        }
        if (state === 'run' && n >= job.steps) state = 'time';
      }
      return state;
    },
    info: () => ({ n, got, state, left: peak > 0 ? energy / peak : 1, t: n * dt }),
    /* field to look at: Ez or Hz inside the cell, every `s`-th node */
    frame(s = 1) { const Q = ez ? Ez : Hz, x0 = np, y0 = per ? 0 : np, w = Math.floor((Nx - 2 * np) / s), h = Math.floor((Ny - 2 * y0) / s), f = new Float32Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) f[j * w + i] = Q[(y0 + j * s) * R + x0 + i * s]; return { w, h, f }; },
    flux() { return M.map(m => lams.map((_, l) => { let p = 0; const o = l * m.n; for (let q = 0; q < m.n; q++) p += m.sg[q] * (m.er[o + q] * m.hr[o + q] + m.ei[o + q] * m.hi[o + q]); return p * dx / 2; })); },
    /* at one wavelength: |E|², and the wave itself (Ez or Hz) with its phase */
    map() {
      if (!map || !got) return null; const x0 = np, y0 = per ? 0 : np, w = Nx - 2 * np, h = Ny - 2 * y0, I = new Float32Array(w * h), re = new Float32Array(w * h), im = new Float32Array(w * h), a2 = (a, b, k) => a[k] * a[k] + b[k] * b[k];
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (y0 + j) * R + x0 + i, o = j * w + i; if (ez) { I[o] = a2(map.r, map.i, k); re[o] = map.r[k]; im[o] = map.i[k]; } else { const u = jp[y0 + j] + x0 + i; I[o] = (a2(map.r, map.i, k) + a2(map.r, map.i, u) + a2(map.r2, map.i2, k) + a2(map.r2, map.i2, k + 1)) / 2; re[o] = map.hr[k]; im[o] = map.hi[k]; } }
      return { w, h, I, re, im };
    },
    probes: () => probes,
  };
  return api;
}
FD.core = fdtdCore;

/* ═════════ materials ═════════ */
const nkOf = (m, um) => (m && m.mat === 'pec' ? { n: 1, k: 0 } : RNBX.thinfilm ? RNBX.thinfilm.nk(m, um * 1000) : { n: +m.n || 1, k: +m.k || 0 });
const drude = (p, w) => { // ε∞ + Drude + Lorentz, e^(−iωt) → ε″ > 0
  const d1 = w * w, g = p[2], a = -p[1] * p[1] / (d1 * d1 + g * g * w * w), re = p[0] + a * d1, im = -a * g * w, L = p[4] * p[4] - d1, G = p[5] * w, q = p[3] * p[4] * p[4] / (L * L + G * G); return [re + q * L, im + q * G]; };
const fits = new Map();
/* ε∞ ≥ 1 with a Drude and a Lorentz term, fitted to n, k between two wavelengths (µm) */
FD.fitMetal = (m, l1, l2) => {
  const key = JSON.stringify([m, l1.toFixed(3), l2.toFixed(3)]); if (fits.has(key)) return fits.get(key);
  const pts = []; for (let i = 0; i <= 12; i++) { const l = 1 / (1 / l1 + (1 / l2 - 1 / l1) * i / 12), q = nkOf(m, l); pts.push([2 * PI / l, q.n * q.n - q.k * q.k, 2 * q.n * q.k]); }
  const wm = 2 * PI / Math.sqrt(l1 * l2), dec = v => [1 + v[0] * v[0], Math.abs(v[1]), Math.abs(v[2]), v[3] * v[3], Math.abs(v[4]) + 0.2 * wm, Math.abs(v[5]) + 0.02 * wm], err = v => { const p = dec(v); let s = 0; for (const [w, a, b] of pts) { const [x, y] = drude(p, w); s += ((x - a) ** 2 + (y - b) ** 2) / (a * a + b * b + 0.1); } return s / pts.length; };
  const e0 = pts[6], wp = Math.sqrt(Math.max(1, 5 - e0[1])) * wm; let best = null;
  for (const [w0, de] of [[1.4, 1], [2.2, 1.5], [1.1, 0.5]]) {
    // Nelder–Mead
    let S = [[1.7, wp, 0.02 * wm, de, w0 * wm, 0.4 * wm]]; for (let i = 0; i < 6; i++) { const v = S[0].slice(); v[i] = v[i] * 1.25 + 0.01; S.push(v); } S = S.map(v => ({ v, e: err(v) }));
    for (let it = 0; it < 1500; it++) { S.sort((a, b) => a.e - b.e); if (S[6].e - S[0].e < 1e-12) break; const c = [0, 1, 2, 3, 4, 5].map(i => S.slice(0, 6).reduce((s, q) => s + q.v[i], 0) / 6), at = k => { const v = c.map((q, i) => q + k * (S[6].v[i] - q)); return { v, e: err(v) }; }; const r = at(-1); if (r.e < S[0].e) { const x = at(-2); S[6] = x.e < r.e ? x : r; } else if (r.e < S[5].e) S[6] = r; else { const q = at(r.e < S[6].e ? -0.5 : 0.5); if (q.e < Math.min(r.e, S[6].e)) S[6] = q; else S = S.map((s, i) => { if (!i) return s; const v = s.v.map((x, j) => (x + S[0].v[j]) / 2); return { v, e: err(v) }; }); } }
    S.sort((a, b) => a.e - b.e); if (!best || S[0].e < best.e) best = S[0];
  }
  const p = dec(best.v), out = { einf: p[0], poles: [{ w0: 0, g: p[2], s: p[1] * p[1] }, { w0: p[4], g: p[5], s: p[3] * p[4] * p[4] }].filter(q => q.s > 1e-9), err: Math.sqrt(best.e), eps: w => drude(p, w) };
  fits.set(key, out); return out;
};
const material = (m, sim) => {
  if (m && m.mat === 'pec') return { pec: true, eps: 1, s: 0 };
  const { n, k } = nkOf(m, sim.lam), re = n * n - k * k, im = 2 * n * k; if (re < 0.5 && k > 0.3) { const [a, b] = FD.band(sim), f = FD.fitMetal(m, a, b); return { metal: f, eps: f.einf, s: 0 }; }
  return { eps: Math.max(re, 0.5), s: im * 2 * PI / sim.lam };
};
FD.band = sim => { const b = U.clamp(+sim.band || 0.2 * sim.lam, 0.002 * sim.lam, 1.2 * sim.lam); return [sim.lam - b / 2, sim.lam + b / 2]; };

/* ═════════ shapes ═════════ */
FD.SHAPES = { rect: 'Rectangle', circle: 'Disc', ring: 'Ring', arc: 'Bend (ring section)', sbend: 'S-bend', poly: 'Polygon', lattice: 'Lattice of discs' };
const D2R = PI / 180;
/* is the point (µm) inside the shape? */
FD.inside = (s, x, y) => {
  let u = x - s.x, v = y - s.y; if (s.rot) { const c = Math.cos(s.rot * D2R), q = Math.sin(s.rot * D2R), t = u * c + v * q; v = -u * q + v * c; u = t; }
  switch (s.type) {
    case 'rect': return Math.abs(u) <= s.w / 2 && Math.abs(v) <= s.h / 2;
    case 'circle': return u * u + v * v <= s.r * s.r;
    case 'ring': { const r = Math.hypot(u, v); return Math.abs(r - s.r) <= s.w / 2; }
    case 'arc': { const r = Math.hypot(u, v); if (Math.abs(r - s.r) > s.w / 2) return false; const a = ((Math.atan2(v, u) / D2R - s.a0) % 360 + 360) % 360; return a <= s.a1 - s.a0; }
    case 'sbend': { if (Math.abs(u) > s.w / 2) return false; const t = u / s.w + 0.5, sl = s.dy * PI / s.w / 2 * Math.sin(PI * t); return Math.abs(v - s.dy / 2 * -Math.cos(PI * t)) <= s.h / 2 * Math.sqrt(1 + sl * sl); }
    case 'poly': { let c = false; const P = s.pts; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > v) !== (P[j][1] > v) && u < (P[j][0] - P[i][0]) * (v - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; }
    case 'lattice': {
      const hex = s.lat === 'hex', ry = hex ? s.a * Math.sqrt(3) / 2 : s.a, j0 = v / ry + (s.ny - 1) / 2;
      for (let j = Math.floor(j0); j <= Math.floor(j0) + 1; j++) { if (j < 0 || j >= s.ny) continue; const off = hex && j % 2 ? 0.5 : 0, i0 = u / s.a + (s.nx - 1) / 2 - off; for (let i = Math.floor(i0); i <= Math.floor(i0) + 1; i++) { if (i < 0 || i >= s.nx || (s.skip && s.skip.has ? s.skip.has(i + ',' + j) : FD.skipped(s, i, j))) continue; const p = (i - i0) * s.a, q = (j - j0) * ry; if (p * p + q * q <= s.r * s.r) return true; } }
      return false; }
  }
  return false;
};
/* removed discs of a lattice: "i,j; i,j" with 1-based numbers, * for a whole row or column, a-b for a range */
FD.skipped = (s, i, j) => { if (!s.skip) return false; const hit = (t, v) => { t = t.trim(); if (t === '*') return true; const [a, b] = t.split('-').map(Number); return b ? v >= a && v <= b : v === a; }; return String(s.skip).split(';').some(q => { const [a, b] = q.split(','); return a && b && hit(a, i + 1) && hit(b, j + 1); }); };
const prepared = sim => sim.shapes.filter(s => !s.hidden).map(s => { if (s.type !== 'lattice' || !s.skip) return s; const set = new Set(); for (let j = 0; j < s.ny; j++) for (let i = 0; i < s.nx; i++) if (FD.skipped(s, i, j)) set.add(i + ',' + j); return Object.assign({}, s, { skip: set }); });

/* ═════════ slab modes of a column ═════════
   Ez: φ″ + k²εφ = β²φ.  Hz: ε(φ′/ε)′ + k²εφ = β²φ. eps at the rows, epsH between row j − 1 and j */
FD.mode = (eps, epsH, dy, lam, order = 0, ez = true) => {
  const n = eps.length, k2 = Math.pow(2 * PI / lam, 2), d = new Float64Array(n), e = new Float64Array(n), m = new Float64Array(n), h2 = 1 / (dy * dy);
  for (let j = 0; j < n; j++) { const a = ez ? 1 : 1 / epsH[j], b = ez ? 1 : 1 / epsH[Math.min(n - 1, j + 1)]; d[j] = -(a + b) * h2 + k2 * (ez ? eps[j] : 1); e[j] = a * h2; m[j] = ez ? 1 : 1 / eps[j]; }       // e[j] couples j − 1 and j
  const above = mu => { let c = 0, q = d[0] - mu * m[0]; if (q > 0) c++; for (let j = 1; j < n; j++) { q = d[j] - mu * m[j] - e[j] * e[j] / (q || 1e-300); if (q > 0) c++; } return c; };
  let lo = k2 * Math.max(eps[0], eps[n - 1]), hi = k2 * Math.max(...eps); if (above(lo) <= order) return null; for (let i = 0; i < 80; i++) { const q = (lo + hi) / 2; if (above(q) > order) lo = q; else hi = q; }
  const mu = (lo + hi) / 2 * (1 + 1e-13); let v = new Float64Array(n).map((_, j) => Math.exp(-Math.pow((j - n / 2) / n * 4, 2)) * (1 + 0.3 * Math.sin(j * 0.7)));
  for (let it = 0; it < 4; it++) { // inverse iteration (Thomas)
    const c = new Float64Array(n), r = new Float64Array(n); let b = d[0] - mu * m[0]; c[0] = (n > 1 ? e[1] : 0) / b; r[0] = v[0] * m[0] / b; for (let j = 1; j < n; j++) { b = d[j] - mu * m[j] - e[j] * c[j - 1]; c[j] = (j < n - 1 ? e[j + 1] : 0) / (b || 1e-300); r[j] = (v[j] * m[j] - e[j] * r[j - 1]) / (b || 1e-300); }
    for (let j = n - 2; j >= 0; j--) r[j] -= c[j] * r[j + 1]; const mx = r.reduce((a, q) => Math.max(a, Math.abs(q)), 0); v = r.map(q => q / mx);
  }
  let i0 = 0; for (let j = 0; j < n; j++) if (Math.abs(v[j]) > Math.abs(v[i0])) i0 = j; const s = Math.sign(v[i0]); return { neff: Math.sqrt(mu / k2), f: Array.from(v, q => q * s) };
};

/* ═════════ from the description to the grid ═════════ */
FD.nmax = sim => Math.max(1, ...[sim.bg].concat(sim.shapes.filter(s => !s.hidden).map(s => s.m)).map(m => { const q = nkOf(m, sim.lam); return q.k > q.n ? 1 : q.n; }));
FD.grid = sim => {
  const metal = sim.shapes.some(s => { const q = nkOf(s.m, sim.lam); return !s.hidden && s.m.mat !== 'pec' && q.k > q.n; }), l = FD.band(sim)[0], dx = sim.dx > 0 ? +sim.dx : metal ? Math.min(sim.lam / 100, l / FD.nmax(sim) / (sim.res || 16)) : l / FD.nmax(sim) / (sim.res || 16);
  const nx = Math.max(16, Math.round(sim.w / dx)), d = sim.w / nx, ny = Math.max(sim.per ? 1 : 16, Math.round(sim.h / d)), np = Math.max(12, Math.min(40, Math.round(0.5 * sim.lam / d))); return { dx: d, nx, ny, np, Nx: nx + 2 * np, Ny: sim.per ? ny : ny + 2 * np, cells: (nx + 2 * np) * (sim.per ? ny : ny + 2 * np) };
};
FD.compile = sim => {
  const { dx, nx, ny, np, Nx, Ny } = FD.grid(sim), ez = sim.pol !== 'Hz', per = !!sim.per, y0 = per ? 0 : np, dt = 0.98 * dx / Math.SQRT2, N = Nx * (Ny + 1), sh = prepared(sim), warn = [];
  const mats = [material(sim.bg, sim)].concat(sh.map(s => material(s.m, sim))), W = sim.w / 2, HH = ny * dx / 2, cx = x => U.clamp(x, -W + 1e-9, W - 1e-9), cy = y => (per ? ((y + HH) % (2 * HH) + 2 * HH) % (2 * HH) - HH : U.clamp(y, -HH + 1e-9, HH - 1e-9));
  const at = (x, y) => { x = cx(x); y = cy(y); for (let i = sh.length - 1; i >= 0; i--) if (FD.inside(sh[i], x, y)) return i + 1; return 0; };
  const X = i => (i - np) * dx - W, Y = j => (j - y0 + 0.5) * dx - HH;
  // one set of E nodes: cell averages, metal cells
  const node = (ox, oy, comp) => {
    const ca = new Float32Array(N), cb = new Float32Array(N), eps = new Float32Array(N), cells = {};
    for (let j = 0; j < Ny; j++) for (let i = 0; i < Nx; i++) {
      const k = j * Nx + i, x = X(i) + ox * dx, y = Y(j) + oy * dx, h = dx * 0.49, c = at(x, y); let M = mats[c], e = M.eps, s = M.s;
      const q = [at(x - h, y - h), at(x + h, y - h), at(x - h, y + h), at(x + h, y + h)];
      if (!M.pec && !M.metal && q.some(v => v !== c)) {
        let se = 0, si = 0, ss = 0, gx = 0, gy = 0, n = 0; for (let b = 0; b < 6; b++) for (let a = 0; a < 6; a++) { const u = (a - 2.5) / 6, v = (b - 2.5) / 6, m = mats[at(x + u * dx, y + v * dx)]; if (m.metal || m.pec) continue; se += m.eps; si += 1 / m.eps; ss += m.s; gx += u * m.eps; gy += v * m.eps; n++; }
        se /= n; si /= n; s = ss / n; if (comp == null || !(gx * gx + gy * gy > 0)) e = se; else { const p = (comp === 0 ? gx * gx : gy * gy) / (gx * gx + gy * gy); e = 1 / (p * si + (1 - p) / se); }
      }
      eps[k] = e; if (M.pec) continue; const a = s * dt / (2 * e); ca[k] = (1 - a) / (1 + a); cb[k] = dt / (e * dx) / (1 + a); if (M.metal) (cells[c] = cells[c] || []).push(k);
    }
    return { ca, cb, eps, cells };
  };
  const a = ez ? node(0, 0, null) : node(0.5, -0.5, 0), b = ez ? null : node(0, 0, 1), disp = [];
  [a, b].forEach((q, on) => q && Object.keys(q.cells).forEach(c => { const f = mats[c].metal, idx = Int32Array.from(q.cells[c]); f.poles.forEach(p => { const g = p.g * dt / 2, d = 1 + g; disp.push({ on, idx, a: (2 - p.w0 * p.w0 * dt * dt) / d, b: -(1 - g) / d, c: p.s * dt * dt / d, inv: 1 / f.einf }); }); if (f.err > 0.05) warn.push(`${RNBX.thinfilm.name(sh[c - 1].m.mat)}: the fitted ε is off by about ${Math.round(f.err * 100)} % in this band. A narrower band fits better.`); }));
  // source
  const [l1, l2] = FD.band(sim), w0 = PI * (1 / l1 + 1 / l2), dw = PI * (1 / l1 - 1 / l2) * 2, S = sim.src || { type: 'dipole', x: 0, y: 0 }, w = sim.cw ? 2 * PI / sim.lam : w0, tau = 1 / (dw * 0.55), src = { w, tau, t0: 4.5 * tau, end: 9 * tau, cw: !!sim.cw, ramp: 8 * sim.lam };
  const col = x => U.clamp(Math.round((x + W) / dx) + np, np + 4, Nx - np - 5), row = y => U.clamp(Math.round((y + HH) / dx - 0.5) + y0, y0, y0 + ny - 1); let neff = null;
  const E = ez ? a : b;                                  // ε at the rows of the source column
  if (S.type === 'dipole') { src.k = row(S.y) * Nx + col(S.x); src.line = false; }
  else {
    const i = col(S.x), eps = Array.from({ length: Ny }, (_, j) => E.eps[j * Nx + i]); src.line = true; src.i = i; let f;
    if (S.type === 'mode') {
      const hh = Math.max(4, Math.round((S.h || 2) / dx / 2)), c = row(S.y || 0), j1 = Math.max(0, c - hh), j2 = Math.min(Ny - 1, c + hh), e = eps.slice(j1, j2 + 1), eh = e.map((q, j) => (ez || !j ? q : a.eps[(j1 + j) * Nx + i])), m = FD.mode(e, eh, dx, sim.lam, S.order || 0, ez);
      if (!m) return { error: S.order ? `This waveguide does not carry a mode of order ${S.order} at ${U.fmt(sim.lam, 3)} µm.` : 'There is no guided mode at the source. Put the source on a waveguide whose index is higher than its surroundings, or make its window wider.' };
      neff = m.neff; src.rows = [j1, j2]; f = new Array(Ny).fill(0); m.f.forEach((q, j) => { f[j1 + j] = q; });
    } else { neff = Math.sqrt(eps[row(S.y || 0)]); const ww = +S.w || 0; f = eps.map((_, j) => (S.type === 'plane' ? 1 : Math.exp(-Math.pow((Y(j) - (S.y || 0)) / ww, 2)))); if (S.type === 'beam' && S.angle && !per) { const s = Math.sin(S.angle * D2R); src.lag = Float64Array.from({ length: Ny }, (_, j) => neff * s * (Y(j) - (S.y || 0))); } }
    const ct = S.type === 'beam' && S.angle && !per ? Math.cos(S.angle * D2R) : 1;
    src.f = Float64Array.from(f); src.g = Float64Array.from(f, (q, j) => q * neff * ct / (ez ? 1 : eps[j])); src.half = dx * neff * ct / 2;       // f: Ez or Hz; g: its partner
  }
  // flux monitors: vertical or horizontal lines, boxes (outward)
  const L = [], line = (v, c, p1, p2, sg, into, shut) => { const lo = v ? row(Math.min(p1, p2)) : col(Math.min(p1, p2)), hi = v ? row(Math.max(p1, p2)) : col(Math.max(p1, p2)), q = v ? col(c) : row(c); for (let i = lo; i <= (shut && !ez ? hi - 1 : hi); i++) { const k = v ? i * Nx + q : q * Nx + i, up = q > 0 ? q - 1 : per ? Ny - 1 : 0; into.idx.push(k); into.back.push(v ? k - 1 : up * Nx + i); into.sg.push(shut && ez && (i === lo || i === hi) ? sg / 2 : sg); } };      // shut: sides of a box meet at the corners without counting them twice
  const mk = (v, name) => { const m = { v, name, idx: [], back: [], sg: [] }; L.push(m); return m; }, full = (i, name, [a, b] = [0, Ny - 1]) => { const m = mk(true, name); for (let j = a; j <= b; j++) { m.idx.push(j * Nx + i); m.back.push(j * Nx + i - 1); m.sg.push(ez ? -1 : 1); } }, sv = ez ? -1 : 1, sh_ = ez ? 1 : -1;
  const box = (name, x, y, bw, bh) => { const v = mk(true, name + '|v'), h = mk(false, name + '|h'); line(true, x - bw / 2, y - bh / 2, y + bh / 2, -sv, v, true); line(true, x + bw / 2, y - bh / 2, y + bh / 2, sv, v, true); line(false, y - bh / 2, x - bw / 2, x + bw / 2, -sh_, h, true); line(false, y + bh / 2, x - bw / 2, x + bw / 2, sh_, h, true); };
  if (src.line) { full(src.i + 2, '#in', src.rows); full(src.i - 2, '#back', src.rows); } else { const r = 4 * dx; box('#src', X(src.k % Nx), Y(Math.floor(src.k / Nx)), 2 * r, 2 * r); }
  (sim.mons || []).forEach((m, q) => { if (m.kind === 'box') box('m' + q, m.x, m.y, m.w, m.h); else line(m.kind !== 'h', m.kind !== 'h' ? m.x : m.y, (m.kind !== 'h' ? m.y : m.x) - m.l / 2, (m.kind !== 'h' ? m.y : m.x) + m.l / 2, m.kind !== 'h' ? sv : sh_, mk(m.kind !== 'h', 'm' + q)); });
  const nl = sim.cw ? 1 : U.clamp(sim.points || 101, 2, 401), lams = Array.from({ length: nl }, (_, i) => (nl === 1 ? sim.lam : 1 / (1 / l1 + (1 / l2 - 1 / l1) * i / (nl - 1)))), dec = Math.max(1, Math.floor(l1 / 8 / dt)), auto = Math.round((40 * (sim.w + sim.h) * FD.nmax(sim) + src.end) / dt);
  const steps = sim.time > 0 ? Math.round(sim.time / FD.FS / dt) : sim.cw ? Math.round((6 * (sim.w + sim.h) * FD.nmax(sim) + src.ramp) / dt) : auto, pr = sim.probe ? [row(sim.probe.y) * Nx + col(sim.probe.x)] : src.line ? [] : [src.k];
  return { Nx, Ny, dx, dt, ez, per, np, src, lams, dec, steps, tol: sim.tol || 1e-6, nb: Math.sqrt(mats[0].eps), lam0: sim.lam, mapLam: sim.mapLam || sim.lam, from: sim.cw ? steps - Math.round(Math.max(2, Math.floor(steps * dt * 0.25 / sim.lam)) * sim.lam / dt) : 0, probes: pr, ca: a.ca, cb: a.cb, ca2: b && b.ca, cb2: b && b.cb, disp, mons: L.map(m => ({ v: m.v, idx: Int32Array.from(m.idx), back: Int32Array.from(m.back), sg: Float64Array.from(m.sg) })), names: L.map(m => m.name), neff, warn, nx, ny };
};

/* ═════════ results ═════════ */
FD.report = (sim, job, d) => {
  const flux = d.flux;
  const get = n => { const i = job.names.indexOf(n); return i < 0 ? null : flux[i]; }, sum = n => { const v = get(n + '|v'), h = get(n + '|h'); return v ? v.map((q, i) => q + h[i]) : get(n); };
  const inn = get('#in'), bk = get('#back'), P0 = inn ? inn.map((q, i) => q - bk[i]) : sum('#src'), out = { x: job.lams, P0, series: [] };
  if (job.from && !d.info.got) return Object.assign(out, { P0: null });
  if (inn) out.R = bk.map((q, i) => -q / P0[i]);
  (sim.mons || []).forEach((m, i) => { const f = sum('m' + i); out.series.push({ name: m.name || 'Monitor ' + (i + 1), kind: m.kind, y: f.map((q, l) => (q / P0[l]) * (m.flip ? -1 : 1)) }); }); return out;
};
/* resonances in a ring-down: f in 1/µm (1/λ), Q from the decay between two windows */
FD.resonances = (sig, step, t0, l1, l2) => {
  const s = sig.slice(Math.ceil(t0 / step)), n = s.length; if (n < 200) return [];
  const amp = (w, a, L, sharp) => { let r = 0, i = 0; for (let k = 0; k < L; k++) { const c = 2 * PI * k / (L - 1), g = sharp ? 0.35875 - 0.48829 * Math.cos(c) + 0.14128 * Math.cos(2 * c) - 0.01168 * Math.cos(3 * c) : 0.5 - 0.5 * Math.cos(c), t = (a + k) * step, v = s[a + k] * g; r += v * Math.cos(w * t); i += v * Math.sin(w * t); } return [r, i]; };
  const lo = 2 * PI / l2, hi = 2 * PI / l1, M = Math.min(3000, Math.max(300, Math.ceil((hi - lo) * n * step / PI * 1.5))), T = Math.min(n, 60000), sp = []; for (let q = 0; q <= M; q++) { const [r, i] = amp(lo + (hi - lo) * q / M, 0, T, true); sp.push(Math.hypot(r, i)); } const mx = Math.max(...sp), out = [];
  for (let q = 1; q < M; q++) {
    if (!(sp[q] > sp[q - 1] && sp[q] >= sp[q + 1] && sp[q] > mx * 0.004)) continue; let w = lo + (hi - lo) * q / M, best = null;
    for (let L = Math.floor(n / 2); L * step > 6 * 2 * PI / w; L = Math.floor(L / 2)) {
      let v = w, g = 0, ok = true; for (let it = 0; it < 4; it++) { const a = amp(v, 0, L), b = amp(v, L, L), A = Math.hypot(...a), B = Math.hypot(...b); if (!(B > A * 5e-3) || B > A * 1.02) { ok = false; break; } const ph = Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0]), d = (((ph + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI) / (L * step); if (Math.abs(d) > 0.05 * v) { ok = false; break; } v -= d; g = Math.log(A / B) / (L * step); }
      if (ok) { best = { w: v, g }; break; }
    }
    if (best && best.w > lo && best.w < hi && !out.some(o => Math.abs(o.w - best.w) < 1e-3 * best.w)) out.push({ w: best.w, lam: 2 * PI / best.w, Q: best.g > 0 ? best.w / (2 * best.g) : Infinity, amp: sp[q] / mx });
  }
  return out.sort((a, b) => b.amp - a.amp).slice(0, 12);
};
const finish = (sim, job, d) => { const r = FD.report(sim, job, d); r.info = d.info; r.map = d.map; r.neff = job.neff; r.warn = job.warn.slice(); r.dx = job.dx; const [l1, l2] = FD.band(sim); r.res = !sim.cw && d.probes.length ? FD.resonances(d.probes[0], job.dt * job.dec, job.src.end, l1, l2) : []; r.probe = d.probes[0] || null; r.step = job.dt * job.dec;
  if (d.info.state === 'bad') r.warn.push('The calculation became unstable. Use a finer grid.'); else if (d.info.state === 'time' && !sim.cw && d.info.left > 1e-3) r.warn.push(`Light was still inside when the time ran out (${(d.info.left * 100).toPrecision(2)} % of the peak energy). Sharp resonances come out too wide: give it more time.`); return r; };
/* all at once, in this thread */
FD.runSync = sim => { const job = FD.compile(sim); if (job.error) return job; const c = fdtdCore(job); while (c.run(2000) === 'run'); return finish(sim, job, { flux: c.flux(), info: c.info(), map: c.map(), probes: c.probes() }); };

/* ═════════ in the background ═════════ */
const workerSrc = () => `const core = ${fdtdCore.toString()}; let c = null, on = false, skip = 1, every = 4, slowT = 0;
const step = () => { const t = performance.now(), slow = c.info().t < slowT; let s = c.run(every); while (!slow && s === 'run' && performance.now() - t < 45) s = c.run(every); return [s, slow ? Math.max(0, 16 - (performance.now() - t)) : 0]; };
const all = x => Object.assign({ done: true, flux: c.flux(), info: c.info(), map: c.map(), probes: c.probes() }, x);
const loop = () => { if (!on || !c) return; const [s, wait] = step(), f = c.frame(skip); postMessage({ frame: f, info: c.info() }, [f.f.buffer]); if (s !== 'run') { on = false; postMessage(all()); } else setTimeout(loop, wait); };
onmessage = e => { const m = e.data; if (m.job) { c = core(m.job); skip = m.skip; every = m.every; slowT = m.slowT; on = true; loop(); } else if (m.pause) on = false; else if (m.go) { if (!on) { on = true; loop(); } } else if (m.stop) { on = false; postMessage(all({ stopped: true })); } };`;
let url = null;
/* { onFrame(frame, info, job), onDone(result), onError(text) } → { pause, go, stop, kill, job } */
FD.start = (sim, cb) => {
  let job; try { job = FD.compile(sim); } catch (e) { cb.onError(String(e.message || e)); return null; } if (job.error) { cb.onError(job.error); return null; }
  const skip = Math.max(1, Math.ceil(Math.max(job.nx, job.ny) / 600)), every = Math.max(1, Math.round(sim.lam / 8 / job.dt)), slowT = sim.cw ? 1e9 : job.src.end + 1.6 * (sim.w + sim.h) * FD.nmax(sim), ctl = { job, over: false, paused: false }, end = d => { ctl.over = true; cb.onDone(finish(sim, job, d)); };
  let w = null; try { url = url || URL.createObjectURL(new Blob([workerSrc()], { type: 'text/javascript' })); w = new Worker(url); } catch (e) { w = null; }
  if (w) {
    w.onmessage = e => { const d = e.data; if (ctl.dead) return; if (d.frame) cb.onFrame(d.frame, d.info, job); if (d.done) { w.terminate(); end(d); } }; w.onerror = e => { ctl.over = true; w.terminate(); if (!ctl.dead) cb.onError('The calculation stopped: ' + (e.message || 'unknown error')); };
    w.postMessage({ job, skip, every, slowT }); Object.assign(ctl, { pause() { ctl.paused = true; w.postMessage({ pause: 1 }); }, go() { ctl.paused = false; w.postMessage({ go: 1 }); }, stop() { w.postMessage({ stop: 1 }); }, kill() { ctl.dead = ctl.over = true; w.terminate(); } }); return ctl;
  }
  const c = fdtdCore(job), all = () => ({ flux: c.flux(), info: c.info(), map: c.map(), probes: c.probes() }), loop = () => { if (ctl.dead || ctl.paused || ctl.over) return; const t = performance.now(); let s = 'run'; do s = c.run(every); while (s === 'run' && performance.now() - t < 40 && c.info().t > slowT); cb.onFrame(c.frame(skip), c.info(), job); if (s !== 'run') end(all()); else setTimeout(loop, 0); };
  Object.assign(ctl, { pause() { ctl.paused = true; }, go() { ctl.paused = false; loop(); }, stop() { if (!ctl.over) end(all()); }, kill() { ctl.dead = ctl.over = true; } }); setTimeout(loop, 0); return ctl;
};
})();
