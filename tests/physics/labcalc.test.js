/* Lab physics: resonators, fibre coupling, pulse dispersion, laser safety */
'use strict';
module.exports = async ({ H }) => {
  H.suite('physics · cavities, fibres, pulses, laser safety');
  const RNBX = H.loadEngine(['core/utils.js', 'engine/optics.js', 'engine/labcalc.js']), LC = RNBX.labcalc, O = RNBX.optics;

  /* resonators */
  const lam = 1064, lamMm = lam * 1e-6;
  const half = LC.cavity({ L: 100, R1: Infinity, R2: 200, lambda: lam });
  H.check('half-symmetric cavity (flat + R = 2L): g1 = 1, g2 = 0.5, stable', half.stable && Math.abs(half.g1 - 1) < 1e-12 && Math.abs(half.g2 - 0.5) < 1e-12, [half.g1, half.g2]);
  H.near('… Rayleigh range √(L(R − L)) = 100 mm', half.mode.zR, 100, 1e-9);
  H.near('… waist on the flat mirror (z1 = 0)', half.mode.z1, 0, 1e-12);
  H.near('… waist radius √(λ zR / π)', half.mode.w0, Math.sqrt(lamMm * 100 / Math.PI), 1e-12);
  const conf = LC.cavity({ L: 50, R1: 50, R2: 50, lambda: lam });
  H.near('symmetric confocal cavity: waist √(λL/2π) at the centre', conf.mode.w0, Math.sqrt(lamMm * 50 / (2 * Math.PI)), 1e-7);
  H.near('… mirror spot √2 × the waist', conf.mode.w1 / conf.mode.w0, Math.SQRT2, 1e-6);
  H.near('… transverse modes half an FSR apart (Gouy π/2)', conf.mode.transverse / conf.fsr, 0.5, 1e-6);
  const unst = LC.cavity({ L: 120, R1: 50, R2: 50, lambda: lam });
  H.check('L > 2R: unstable, no mode', !unst.stable && !unst.mode, unst.g1g2);
  const plane = LC.cavity({ L: 10, R1: 0, R2: 0, lambda: lam });
  H.check('plane-parallel: marginal, no confined mode', plane.marginal && !plane.mode);
  H.near('FSR of a 150 mm cavity: c/2L = 999.31 MHz', half.fsr / 1e6 * 100 / 150, 999.308, 1e-3);
  const fin = LC.cavity({ L: 100, R1: 0, R2: 0, r1: 0.99, r2: 0.99, lambda: lam });
  H.near('finesse for R = 0.99 mirrors: π√R/(1 − R) = 312.6', fin.finesse, Math.PI * Math.sqrt(0.99) / 0.01, 1e-9);
  H.near('… linewidth FSR / F', fin.linewidth, fin.fsr / fin.finesse, 1e-6);
  H.near('equal mirrors transmit fully on resonance', fin.peakT, 1, 1e-12);

  /* fibres */
  const at = LC.fiberMode(2 * 4.1, 2.405 * 1.31 / (2 * Math.PI * 4.1), 1310);
  H.near('Marcuse mode radius at V = 2.405: w/a = 1.0990', at.w / 4.1, 0.65 + 1.619 / Math.pow(2.405, 1.5) + 2.879 / Math.pow(2.405, 6), 1e-9);
  H.check('… single-mode just below V = 2.405, multimode above', LC.fiberMode(8.2, 0.14, 1550).singleMode && !LC.fiberMode(8.2, 0.14, 633).singleMode, [LC.fiberMode(8.2, 0.14, 1550).V, LC.fiberMode(8.2, 0.14, 633).V]);
  const w1 = 0.003, w2 = 0.005, l = 1.55e-3;
  H.near('overlap of two waists in one plane: (2w1w2/(w1² + w2²))²', LC.gaussOverlap(O.qWaist(w1, l), O.qWaist(w2, l), l), Math.pow(2 * w1 * w2 / (w1 * w1 + w2 * w2), 2), 1e-12);
  const z = 0.04, ref = 4 / (Math.pow(w1 / w2 + w2 / w1, 2) + Math.pow(l * z / (Math.PI * w1 * w2), 2));
  H.near('waists a distance z apart: 4/((w1/w2 + w2/w1)² + (λz/πw1w2)²)', LC.gaussOverlap(O.qProp(O.qWaist(w1, l), z), O.qWaist(w2, l), l), ref, 1e-12);
  H.near('identical beams overlap fully', LC.gaussOverlap(O.qProp(O.qWaist(w1, l), 0.3), O.qProp(O.qWaist(w1, l), 0.3), l), 1, 1e-12);
  H.near('tilt between equal waists: exp(−(πθw/λ)²)', LC.tiltFactor(w1, w1, 0.01, l), Math.exp(-Math.pow(Math.PI * 0.01 * w1 / l, 2)), 1e-12);
  // a collimated 1 mm beam focused by the best lens into SMF couples ~100 %; by a lens twice as long, (2·2/(1+4))² = 64 %
  const fib = { sm: true, core: 8.2, na: 0.14 }, wf = LC.fiberMode(8.2, 0.14, 1550).w * 1e-3, win = 0.5, fBest = Math.PI * win * wf / l;
  const qf = f => O.qProp(O.qLens(O.qWaist(win, l), f), f);
  const best = LC.fiberCoupling({ q: qf(fBest), lambda: 1550, fiber: fib, wIn: win });
  H.check('collimated beam + best focal length πw·w_f/λ: coupling > 99.9 %', best.eta > 0.999 && Math.abs(best.bestFocal - fBest) / fBest < 0.01, best.eta);
  const twice = LC.fiberCoupling({ q: qf(2 * fBest), lambda: 1550, fiber: fib });
  H.near('… a lens twice as long (spot 2× the mode): 64 %', twice.eta, 0.64, 2e-3);
  const mm = LC.fiberCoupling({ q: qf(20), lambda: 633, fiber: { sm: false, core: 105, na: 0.22 } });
  H.check('large-core multimode fibre takes nearly all of a small, slow spot', mm.eta > 0.99, mm);
  const mmBig = LC.fiberCoupling({ q: O.qWaist(0.5, 633e-6), lambda: 633, fiber: { sm: false, core: 105, na: 0.22 } });
  H.near('… an unfocused 1 mm beam: only the core area share 1 − exp(−2a²/w²)', mmBig.eta, 1 - Math.exp(-2 * Math.pow(0.0525 / 0.5, 2)), 1e-4);

  /* dispersion */
  H.near('GVD of N-BK7 at 800 nm: 44.65 fs²/mm', LC.gvd('N-BK7', 800), 44.65, 0.3);
  H.near('GVD of fused silica at 800 nm: 36.16 fs²/mm', LC.gvd('FS', 800), 36.16, 0.3);
  H.check('fused silica: zero GVD near 1.27 µm (normal below, anomalous above)', LC.gvd('FS', 1200) > 0 && LC.gvd('FS', 1350) < 0, [LC.gvd('FS', 1200), LC.gvd('FS', 1350)]);
  H.near('group index of N-BK7 at 800 nm: 1.5267', LC.groupIndex('N-BK7', 800), 1.5267, 5e-4);
  H.near('a 10 fs pulse after 10 mm N-BK7 (447 fs²): 124 fs', LC.pulseWidth(10, 446.5), 10 * Math.sqrt(1 + Math.pow(4 * Math.LN2 * 446.5 / 100, 2)), 1e-9);
  H.near('… GDD broadening is symmetric in sign', LC.pulseWidth(30, -500), LC.pulseWidth(30, 500), 1e-12);
  H.near('transform limit: 100 fs at 800 nm spans 9.4 nm', LC.bandwidthNm(100, 800), 9.41, 0.02);

  /* laser safety */
  const hene = LC.mpe(632.8, 0.25);
  H.near('visible MPE, 0.25 s blink: 2.55 mW/cm²', hene.E * 1e3, 2.546, 0.002);
  H.near('1064 nm, 10 s: 5.06 mW/cm²', LC.mpe(1064, 10).E * 1e3, 9 * Math.pow(10, 0.75) / 10, 1e-6);
  H.near('1550 nm, 10 s: 1 J/cm² → 100 mW/cm²', LC.mpe(1550, 10).E * 1e3, 100, 1e-9);
  H.near('C_A doubles the 700 nm value at 850 nm (10^0.3)', LC.mpe(850, 1).E / LC.mpe(699.9, 1).E, Math.pow(10, 0.3), 1e-3);
  H.check('limiting aperture: 7 mm in the retinal hazard band, 1 mm at 1550 nm for 0.25 s', hene.aperture === 7 && LC.mpe(1550, 0.25).aperture === 1);
  H.check('outside the covered range: a clear error', !!LC.mpe(266, 1).error && !!LC.mpe(532, 100).error);
  const s5 = LC.laserSafety({ P: 5, lambda: 632.8, t: 0.25, beam: 1, div: 1 });
  const E5 = 5e-3 * (1 - Math.exp(-2 * 0.35 * 0.35 / 0.0025)) / (Math.PI * 0.35 * 0.35);
  H.near('5 mW He–Ne, 1 mm beam: irradiance over the 7 mm pupil', s5.irradiance, E5, 1e-9);
  H.near('… eyewear OD = log10(E/MPE) rounded up: 0.8', s5.OD, 0.8, 1e-9);
  H.near('… NOHD = (√(4P/πMPE) − a)/φ', s5.NOHD, (Math.sqrt(4 * 5e-3 / (Math.PI * hene.E)) - 0.1) / 1e-3 / 100, 1e-9);
  const weak = LC.laserSafety({ P: 0.1, lambda: 532, t: 0.25, beam: 1, div: 1 });
  H.check('0.1 mW green: below the MPE, OD 0, no hazard distance', !weak.hazardous && weak.OD === 0 && weak.NOHD === 0, weak);
  H.check('collimated hazardous beam: NOHD unbounded', LC.laserSafety({ P: 50, lambda: 532, t: 0.25, beam: 1, div: 0 }).NOHD === Infinity);
};
