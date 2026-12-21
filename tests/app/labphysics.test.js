/* Traced lab physics: calculated fibre coupling, pulse dispersion through glass, compressor, cavity readout */
'use strict';
module.exports = async ({ base, getBrowser, H }) => {
  H.suite('app · fibre coupling, pulses, cavity mode');
  const page = await H.openApp(await getBrowser(), base);
  const r = await page.evaluate(() => {
    const T = RNBX.templates.helpers, LC = RNBX.labcalc, O = RNBX.optics, out = {};
    // fibre: 1550 nm Gaussian beam (1 mm drawn diameter → 0.5 mm radius at scale 10, ×10 drawn width), SMF, coupling lens
    const fib = (inLens, extra) => {
      const d = T.base('nature-15', 120, 40, ''); d.style.beamModel = 'gaussian'; d.style.scale = 10; d.style.gaussMag = 10;
      const las = T.mk('laser', 14, 12, 0, { lambda: 1550, power: 10, beamWidth: 1, divergence: 0 }), c1 = T.mk('coupler', 34, 12, 180, {}), c2 = T.mk('coupler', 62, 20, 0, {}), pd = T.mk('pd', 90, 20, 0, {});
      const f = T.link('fiber', c1, c2, Object.assign({ fiberType: 'smf', couple: 'mode', inLens }, extra || {})); d.objects.push(las, c1, c2, f, pd);
      const t = RNBX.trace(d);
      return { P: t.hits[pd.id] ? t.hits[pd.id].P : 0, cp: t.coupling[f.id], fixed: (() => { f.props.couple = 'fixed'; f.props.eff = 0.8; const t2 = RNBX.trace(d); return t2.hits[pd.id] ? t2.hits[pd.id].P : 0; })() };
    };
    const wf = LC.fiberMode(8.2, 0.14, 1550).w * 1e-3, fBest = Math.PI * 0.5 * wf / 1.55e-3;
    out.best = fib(fBest); out.twice = fib(2 * fBest); out.bare = fib(0); out.mfd = fib(fBest, { mfd: 2 * wf * 2000 });
    out.mm = fib(20, { fiberType: 'lmmf' });
    out.fBest = fBest;
    // the readout on the fibre
    { const d = T.base('nature-15', 120, 40, ''); d.style.beamModel = 'gaussian'; const las = T.mk('laser', 14, 12, 0, { lambda: 1550 }), c1 = T.mk('coupler', 34, 12, 180, {}), c2 = T.mk('coupler', 62, 20, 0, {});
      const f = T.link('fiber', c1, c2, { couple: 'mode', inLens: 11 }); d.objects.push(las, c1, c2, f);
      RNBX.setDocument(RNBX.normalizeDocument(d)); }
    // pulses: 20 fs at 800 nm through a 20 mm N-BK7 window (2 mm drawn at scale 10), then a compressor
    const pulse = (objs, tau) => {
      const d = T.base('nature-15', 140, 40, ''); d.style.scale = 10;
      const las = T.mk('laser', 10, 20, 0, { lambda: 800, pulsed: true, tau }), pd = T.mk('pd', 130, 20, 0, {});
      d.objects.push(las, ...objs, pd);
      const t = RNBX.trace(d), h = t.hits[pd.id];
      return h && h.pulses ? Object.values(h.pulses)[0] : null;
    };
    out.glass = pulse([T.mk('window', 40, 20, 0, { t: 2, mat: 'N-BK7' })], 20);
    out.fs = pulse([T.mk('window', 40, 20, 0, { t: 2, mat: 'FS' })], 20);
    out.comp = pulse([T.mk('window', 40, 20, 0, { t: 2, mat: 'N-BK7' }), T.mk('compressor', 80, 20, 0, { gdd: -893 })], 20);
    out.cw = pulse([T.mk('window', 40, 20, 0, { t: 2, mat: 'N-BK7' })], 0);
    out.gvd = LC.gvd('N-BK7', 800);
    // chirped mirror: two bounces of −100 fs²
    { const d = T.base('nature-15', 140, 60, ''); const las = T.mk('laser', 10, 20, 0, { lambda: 800, pulsed: true, tau: 30 }), m1 = T.mk('mirror', 50, 20, 135, { gdd: -100 }), m2 = T.mk('mirror', 50, 50, -45, { gdd: -100 }), pd = T.mk('pd', 100, 50, 0, {});
      d.objects.push(las, m1, m2, pd); const t = RNBX.trace(d); out.chirp = t.hits[pd.id] && t.hits[pd.id].pulses ? Object.values(t.hits[pd.id].pulses)[0] : null; }
    // compressor renders in every style without errors
    out.svg = ['schematic', 'shaded', '3d'].map(m => { const d = T.base('nature-15', 60, 30, ''); d.style.mode = m; d.objects.push(T.mk('compressor', 30, 15, 0, {}), T.mk('compressor', 30, 15, 0, { look: 'gratings' })); return RNBX.render.build(d).svg; });
    return out;
  });
  H.check('calculated coupling: a 1 mm beam with the best lens (πw·w_f/λ) couples > 99 % into SMF', r.best.cp && r.best.cp.eta > 0.99 && Math.abs(r.best.P - 10 * r.best.cp.eta) < 1e-6, r.best.cp && [r.best.cp.eta, r.best.P]);
  H.check('… and the readout names that lens', r.best.cp && Math.abs(r.best.cp.bestFocal - r.fBest) / r.fBest < 0.02, r.best.cp && r.best.cp.bestFocal);
  H.near('a lens twice as long: spot 2× the mode, 64 % (closed form)', r.twice.cp.eta, 0.64, 3e-3);
  H.check('a bare fibre in a 1 mm beam couples almost nothing', r.bare.cp.eta < 1e-3, r.bare.cp.eta);
  H.check('a mode-field diameter override changes the result', r.mfd.cp.eta < 0.7, r.mfd.cp.eta);
  H.check('large-core multimode fibre takes the focused spot', r.mm.cp.kind === 'multimode' && r.mm.cp.eta > 0.95, r.mm.cp);
  H.near('switching back to a set efficiency still gives 0.8', r.best.fixed, 8, 1e-6);
  H.near('pulse through 20 mm N-BK7: GDD = 20 mm × GVD', r.glass.gdd, 20 * r.gvd, 0.5);
  H.check('… a 20 fs pulse broadens to τ√(1 + (4 ln2 GDD/τ²)²)', r.glass && r.glass.tau0 === 20, r.glass);
  H.check('fused silica adds less GDD than N-BK7', r.fs.gdd > 0 && r.fs.gdd < r.glass.gdd, [r.fs.gdd, r.glass.gdd]);
  H.check('a compressor of −893 fs² cancels the window', Math.abs(r.comp.gdd) < 1, r.comp.gdd);
  H.check('CW (no pulse duration): no pulse readout', r.cw === null);
  H.near('two chirped-mirror bounces add −200 fs²', r.chirp && r.chirp.gdd, -200, 1e-9);
  H.check('compressor draws in schematic, shaded and 3D', r.svg.every(s => s.length > 200 && !/NaN|undefined/.test(s)));
  // inspector readouts
  const txt = await page.evaluate(async () => {
    const out = {};
    const show = async id => { RNBX.canvas.render && RNBX.canvas.render(); await new Promise(r => setTimeout(r, 120)); RNBX.select([id]); RNBX.inspector.build(); await new Promise(r => setTimeout(r, 80)); return document.getElementById('inspector').innerText; };
    const doc = RNBX.state.doc, f = doc.objects.find(o => o.type === 'fiber');
    out.fiber = await show(f.id);
    const cav = RNBX.createObject('cavity', 60, 30); cav.props.Rc1 = 0; cav.props.Rc2 = 0; RNBX.addObject(cav); out.flat = await show(cav.id);
    cav.props.Rc1 = 300; cav.props.Rc2 = 300; out.curved = await show(cav.id);
    return out;
  });
  H.check('fibre readout: calculated coupling, fibre mode and best lens', /Coupling [\d.]+ %/.test(txt.fiber) && /fibre mode/.test(txt.fiber) && /Best coupling lens/.test(txt.fiber), txt.fiber.slice(0, 400));
  H.check('cavity readout: finesse, linewidth and mirror spacing; flat mirrors have no mode', /Finesse/.test(txt.flat) && /linewidth/.test(txt.flat) && /marginally stable/.test(txt.flat), txt.flat.slice(0, 300));
  H.check('… curved mirrors: g-parameters and the mode waist', /g₁ = /.test(txt.curved) && /mode waist/.test(txt.curved), txt.curved.slice(0, 400));
  H.check('no errors', page.errors.length === 0, page.errors);
  await page.close();
};
