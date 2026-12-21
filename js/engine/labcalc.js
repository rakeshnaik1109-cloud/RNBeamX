/* ═══════════════════════════════════════════════════════════
   RNBeamX — engine/labcalc.js
   Closed-form lab physics used by the tracer, the inspector and
   Lab tools. Everything here is pure (no DOM) and runs in Node.
   - Two-mirror resonators: stability, eigenmode, FSR, finesse.
   - Fibres: mode-field radius (Marcuse) and coupling efficiency
     (Gaussian mode overlap; acceptance for multimode fibres).
   - Ultrafast pulses: group-velocity dispersion of the glasses
     in optics.js and Gaussian pulse broadening by GDD.
   - Laser safety: ocular MPE for CW exposure (ANSI Z136.1-2014,
     point source), eyewear optical density and NOHD.
   Units: mm for lengths unless named otherwise, nm for λ.
═══════════════════════════════════════════════════════════ */
(function () {
'use strict';
const RNBX = window.RNBX = window.RNBX || {};
const O = RNBX.optics;
const LC = RNBX.labcalc = {};
const C_MM_S = 299792458e3;            // speed of light, mm/s

/* ---------- two-mirror resonator ----------
   L: mirror spacing (mm); R1, R2: radii of curvature (mm, concave > 0,
   0 or ±Infinity = flat); r1, r2: power reflectances; n: index inside.
   Eigenmode from the g-parameters (Kogelnik & Li): with
   g = 1 − L/R, stable when 0 ≤ g1·g2 ≤ 1, Rayleigh range
   zR² = L² g1 g2 (1 − g1 g2) / (g1 + g2 − 2 g1 g2)², waist at
   z1 = L g2 (1 − g1) / (g1 + g2 − 2 g1 g2) from mirror 1.      */
LC.cavity = ({ L, R1, R2, lambda, r1 = 0.99, r2 = 0.99, n = 1 }) => {
  const inv = R => (!R || !Number.isFinite(R)) ? 0 : 1 / R;
  let g1 = 1 - L * inv(R1), g2 = 1 - L * inv(R2);
  const prod = g1 * g2;
  const out = { g1, g2, g1g2: prod, L, n };
  out.fsr = C_MM_S / (2 * n * L);                            // Hz
  const rr = Math.sqrt(Math.max(0, r1 * r2));
  out.finesse = rr > 0 && rr < 1 ? Math.PI * Math.sqrt(rr) / (1 - rr) : (rr >= 1 ? Infinity : 0);
  out.linewidth = out.finesse > 0 ? out.fsr / out.finesse : NaN;   // Hz (FWHM)
  out.lifetime = out.linewidth > 0 ? 1 / (2 * Math.PI * out.linewidth) : NaN;   // s, photon lifetime
  out.peakT = (1 - r1) * (1 - r2) / Math.pow(1 - rr, 2);      // on-resonance transmission (lossless mirrors)
  const EPS = 1e-9;
  out.stable = prod >= -EPS && prod <= 1 + EPS;
  out.marginal = out.stable && (Math.abs(prod) < 1e-6 || Math.abs(prod - 1) < 1e-6);
  if (!out.stable) { out.mode = null; return out; }
  // nudge exact edge cases (confocal g = 0, planar g = 1) to their analytic limits
  if (Math.abs(g1) < EPS && Math.abs(g2) < EPS) { g1 = g2 = EPS; }
  const p = g1 * g2, den = g1 + g2 - 2 * p;
  if (Math.abs(p - 1) < 1e-12 || Math.abs(den) < 1e-15) { out.mode = null; out.note = 'Plane-parallel (or equivalent) cavity: marginally stable, with no confined Gaussian mode.'; return out; }
  const zR = Math.sqrt(Math.max(0, L * L * p * (1 - p) / (den * den)));
  const z1 = L * g2 * (1 - g1) / den;                         // waist position from mirror 1
  const lamMm = lambda * 1e-6 / n;
  const w0 = Math.sqrt(lamMm * zR / Math.PI);
  const wAt = z => w0 * Math.sqrt(1 + Math.pow(z / zR, 2));
  // round-trip Gouy phase sets the transverse-mode spacing: Δν_T = FSR · arccos(±√(g1 g2)) / π
  const gouy = Math.acos(Math.sign(g1 || 1) * Math.sqrt(Math.max(0, Math.min(1, p))));
  out.mode = { w0, zR, z1, w1: wAt(z1), w2: wAt(L - z1), gouy, transverse: out.fsr * gouy / Math.PI };
  return out;
};

/* ---------- fibres ---------- */
/* fundamental-mode 1/e² radius of a step-index fibre (Marcuse 1977):
   w/a = 0.65 + 1.619 V^−3/2 + 2.879 V^−6, V = 2π a NA / λ          */
LC.fiberMode = (coreUm, NA, lambdaNm) => {
  const a = coreUm / 2, V = 2 * Math.PI * a * NA / (lambdaNm / 1000);
  const w = a * (0.65 + 1.619 * Math.pow(V, -1.5) + 2.879 * Math.pow(V, -6));
  return { V, w, mfd: 2 * w, singleMode: V < 2.405 };
};

/* power overlap of two circular Gaussian beams given by their complex q
   (O.qWaist convention, mm) in the same plane and medium:
   with A = i k / (2 q), Re A = 1/w², η = 4 Re A1 Re A2 / |A1 + A2*|²  */
LC.gaussOverlap = (q1, q2, lamMm, n = 1) => {
  const k = 2 * Math.PI * n / lamMm;
  const A = q => { const iq = O.cdiv({ re: 1, im: 0 }, q); return { re: -k * iq.im / 2, im: k * iq.re / 2 }; };
  const a = A(q1), b = A(q2);
  const s = { re: a.re + b.re, im: a.im - b.im };
  return 4 * a.re * b.re / (s.re * s.re + s.im * s.im);
};
/* misalignment factors for two beams whose waists coincide (exact there):
   lateral offset d (mm) and tilt θ (rad)                                  */
LC.offsetFactor = (w1, w2, d) => Math.exp(-2 * d * d / (w1 * w1 + w2 * w2));
LC.tiltFactor = (w1, w2, theta, lamMm, n = 1) => Math.exp(-2 * Math.pow(Math.PI * n * theta / lamMm, 2) * w1 * w1 * w2 * w2 / (w1 * w1 + w2 * w2));

/* coupling of a beam into a fibre. q: the beam at the fibre face (mm, after
   any coupling lens); fiber: { core (µm), na, sm (single mode), mfd (µm, optional) }.
   Single-mode: mode overlap with the fibre's Gaussian mode (divided by M², the
   share of power a beam of that quality can put in one mode), × tilt and offset.
   Multimode: the share of the beam inside the core (1/e² profile) times the
   share of its angular spread inside the NA.
   wIn (optional): radius of the collimated beam before the coupling lens.     */
LC.fiberCoupling = ({ q, lambda, M2 = 1, fiber, tilt = 0, offset = 0, wIn = 0 }) => {
  const lamMm = lambda * 1e-6;
  const w = O.qRadius(q, lamMm, M2), wi = O.qWaistInfo(q, lamMm, M2);
  const theta = wi.w0 > 0 ? M2 * lamMm / (Math.PI * wi.w0) : Math.PI / 2;     // far-field half-angle of the beam
  const res = { w, theta, NAbeam: Math.sin(Math.min(Math.PI / 2, theta)) };
  if (fiber.sm) {
    const fm = fiber.mfd ? { w: fiber.mfd / 2, V: NaN, singleMode: true } : LC.fiberMode(fiber.core, fiber.na, lambda);
    const wf = fm.w * 1e-3;
    const qf = O.qWaist(wf, lamMm, 1);
    // the beam as if M² = 1 with the same radius and curvature, then the one-mode share 1/M²
    const iq = O.cdiv({ re: 1, im: 0 }, q), q1 = O.cdiv({ re: 1, im: 0 }, { re: iq.re, im: -lamMm / (Math.PI * w * w) });
    const mode = LC.gaussOverlap(q1, qf, lamMm) / Math.max(1, M2);
    const tiltK = LC.tiltFactor(w, wf, tilt, lamMm), offK = LC.offsetFactor(w, wf, offset);
    Object.assign(res, { kind: 'single-mode', wFiber: wf, V: fm.V, modeOverlap: mode, tiltFactor: tiltK, offsetFactor: offK, eta: mode * tiltK * offK });
    // wIn: radius of the collimated beam before the coupling lens; the focal length that matches it to the fibre mode
    if (wIn > 0) res.bestFocal = Math.PI * wIn * wf / (M2 * lamMm);
  } else {
    const a = fiber.core * 1e-3 / 2;
    const xa = Math.max(0, a - Math.abs(offset));
    const inCore = 1 - Math.exp(-2 * xa * xa / (w * w));
    const ang = 1 - Math.exp(-2 * Math.pow(Math.asin(Math.min(1, fiber.na)) / Math.max(1e-9, theta + Math.abs(tilt)), 2));
    Object.assign(res, { kind: 'multimode', inCore, inNA: ang, eta: inCore * ang });
  }
  return res;
};

/* ---------- dispersion and pulses ----------
   GVD β₂ = λ³/(2πc²) · d²n/dλ² (fs²/mm), from the Sellmeier data in optics.js */
LC.gvd = (mat, nm) => {
  const h = 2, n = l => O.index(mat, l);
  const d2 = (n(nm + h) - 2 * n(nm) + n(nm - h)) / (h * h);  // per nm²
  const lam = nm * 1e-9, c = 299792458;
  return Math.pow(lam, 3) / (2 * Math.PI * c * c) * d2 * 1e18 * 1e27;   // s²/m → fs²/mm
};
/* group index n_g = n − λ dn/dλ */
LC.groupIndex = (mat, nm) => { const h = 1; return O.index(mat, nm) - nm * (O.index(mat, nm + h) - O.index(mat, nm - h)) / (2 * h); };
/* FWHM of a transform-limited Gaussian pulse (fs) after a GDD (fs²) */
LC.pulseWidth = (tau0, gdd) => tau0 > 0 ? tau0 * Math.sqrt(1 + Math.pow(4 * Math.LN2 * gdd / (tau0 * tau0), 2)) : 0;
/* time–bandwidth: spectral FWHM (nm) of a transform-limited Gaussian pulse */
LC.bandwidthNm = (tau0, nm) => tau0 > 0 ? 0.441 / (tau0 * 1e-15) * Math.pow(nm * 1e-9, 2) / 299792458 * 1e9 : 0;

/* ---------- laser safety ----------
   Ocular MPE for a single CW exposure of duration t (1 ms – 10 s),
   point source, ANSI Z136.1-2014 Table 5a (IEC 60825-1 gives the same
   values in J/m²). Returns the radiant exposure H (J/cm²), the average
   irradiance E = H/t (W/cm²) and the limiting aperture (mm).            */
LC.mpe = (nm, t) => {
  if (!(t >= 1e-3 && t <= 10)) return { error: 'Exposure time must be between 1 ms and 10 s (CW rules for single exposures).' };
  if (!(nm >= 315 && nm <= 1e6)) return { error: 'Below 315 nm the UV photochemical limits apply; they are not covered here.' };
  let H, rule;
  if (nm < 400) { H = 0.56 * Math.pow(t, 0.25); rule = '315–400 nm: 0.56 t^0.25 J/cm²'; }
  else if (nm < 700) { H = 1.8e-3 * Math.pow(t, 0.75); rule = '400–700 nm: 1.8 t^0.75 mJ/cm²'; }
  else if (nm < 1050) { const CA = Math.pow(10, 0.002 * (nm - 700)); H = 1.8e-3 * CA * Math.pow(t, 0.75); rule = `700–1050 nm: 1.8 C_A t^0.75 mJ/cm², C_A = ${CA.toFixed(3)}`; }
  else if (nm < 1400) { const CC = nm < 1150 ? 1 : nm < 1200 ? Math.pow(10, 0.018 * (nm - 1150)) : 8; H = 9.0e-3 * CC * Math.pow(t, 0.75); rule = `1050–1400 nm: 9.0 C_C t^0.75 mJ/cm², C_C = ${CC.toFixed(3)}`; }
  else if (nm < 1500) { H = 0.56 * Math.pow(t, 0.25); rule = '1400–1500 nm: 0.56 t^0.25 J/cm²'; }
  else if (nm < 1800) { H = 1.0; rule = '1500–1800 nm: 1.0 J/cm²'; }
  else { H = 0.56 * Math.pow(t, 0.25); rule = (nm < 2600 ? '1800–2600 nm' : '2.6 µm – 1 mm') + ': 0.56 t^0.25 J/cm²'; }
  const retinal = nm >= 400 && nm < 1400;
  const aperture = retinal ? 7 : t < 0.35 ? 1 : 1.5 * Math.pow(t, 0.375);
  return { H, E: H / t, aperture, rule, retinal };
};
/* P (mW), λ (nm), t (s), beam 1/e² diameter at the eye (mm), full-angle divergence (mrad) */
LC.laserSafety = ({ P, lambda, t, beam = 1, div = 1 }) => {
  const m = LC.mpe(lambda, t);
  if (m.error) return m;
  const W = P * 1e-3, ra = m.aperture / 20, w = Math.max(1e-6, beam / 20);          // cm
  const frac = 1 - Math.exp(-2 * ra * ra / (w * w));
  const E = W * frac / (Math.PI * ra * ra);                                             // W/cm² over the limiting aperture
  const ratio = E / m.E;
  const OD = ratio > 1 ? Math.ceil(Math.log10(ratio) * 10 - 1e-9) / 10 : 0;
  // nominal ocular hazard distance: where the spreading beam falls to the MPE
  const phi = div * 1e-3, reach = Math.sqrt(4 * W / (Math.PI * m.E)) - beam / 10;      // cm
  const NOHD = ratio <= 1 || reach <= 0 ? 0 : phi > 0 ? reach / phi / 100 : Infinity;  // m
  return Object.assign({}, m, { irradiance: E, ratio, OD, NOHD, hazardous: ratio > 1, mpe: m.E });
};
})();
