/* Lab tools: beam path report, tolerance analysis, parts list, laser safety, cavity designer */
'use strict';
module.exports = async ({ base, getBrowser, H }) => {
  H.suite('app · lab tools');
  const page = await H.openApp(await getBrowser(), base);
  const r = await page.evaluate(async () => {
    const T = RNBX.templates.helpers, LT = RNBX.labtools, O = RNBX.optics, out = {};
    // beam path: laser → lens f = 100 mm (10 drawn) → screen, Gaussian model at scale 10
    { const d = T.base('nature-15', 120, 40, ''); d.style.beamModel = 'gaussian'; d.style.scale = 10; d.style.gaussMag = 10;
      const las = T.mk('laser', 10, 20, 0, { lambda: 633, power: 5, beamWidth: 2, divergence: 0 }), l = T.mk('lens', 40, 20, 0, { f: 100, model: 'thin', d: 8 }), bs = T.mk('bsplate', 60, 20, 45, { R: 0.3 }), sc = T.mk('screen', 50 + 10 + 10, 20, 0, {});
      d.objects.push(las, l, bs, sc);
      const rep = LT.beamPath(d, las.id);
      out.path = { n: rep.rows.length, els: rep.rows.map(x => x.type), z: rep.rows.map(x => x.z), P: rep.rows.map(x => x.P), w: rep.rows.map(x => x.w), lam: rep.lambda, csv: LT.beamPathCsv(rep).split('\n')[0] };
      // the lens focuses a 1 mm radius collimated beam: radius at 300 mm from the source is the focus w0 = λf/(πw)
      out.focusW = 633e-6 * 100 / (Math.PI * 1); }
    // tolerances: laser → 2 mirrors → photodiode; sensitivity of a far mirror (lever arm) larger than a near one
    { const d = T.base('nature-15', 160, 80, ''); d.style.scale = 10;
      const las = T.mk('laser', 10, 20, 0, { lambda: 532 }), m1 = T.mk('mirror', 40, 20, 135, {}), m2 = T.mk('mirror', 40, 60, -45, {}), pd = T.mk('camera', 150, 60, 0, {});
      d.objects.push(las, m1, m2, pd);
      const t0 = Date.now();
      const tol = await LT.tolerance(d, { detId: pd.id, trials: 60, sigmaPos: 0.1, sigmaAng: 0.2 });
      const again = await LT.tolerance(d, { detId: pd.id, trials: 60, sigmaPos: 0.1, sigmaAng: 0.2 });
      const zero = await LT.tolerance(d, { detId: pd.id, trials: 20, sigmaPos: 0, sigmaAng: 0 });
      out.tol = { nominal: tol.nominal.P, meanP: tol.meanP, sdY: tol.sdY, again: again.sdY, zeroSd: zero.sdY, zeroP: zero.sdP, sens: tol.sens.map(s => [s.name, s.dy]), ms: Date.now() - t0, parts: tol.parts };
      // a mirror turned by δ deflects the beam by 2δ: over the 1100 mm (110 drawn) from m2 to the camera, 2.2 mm per mrad
      const s2 = tol.sens.find(s => s.id === m2.id); out.tol.m2 = s2 && s2.dy;
      const hit = RNBX.trace(d).hits[pd.id].img[0].o; out.tol.m2exp = 2 * (hit[0] - m2.x) * 10 / 1000; }
    // parts list of the Michelson template
    { const tpl = RNBX.templates.list.find(t => /michelson/i.test(t.id)); const d = RNBX.normalizeDocument(tpl.build());
      const list = LT.partsList(d); out.bom = { rows: list.length, qty: list.reduce((s, x) => s + x.qty, 0), names: list.map(x => x.name), csv: LT.partsCsv(list).split('\n')[0], mirrors: list.filter(x => /mirror/i.test(x.name)).reduce((s, x) => s + x.qty, 0) }; }
    // laser safety defaults from a source
    { const d = T.base('nature-15', 60, 30, ''); d.style.scale = 10; d.style.gaussMag = 10; const las = T.mk('laser', 10, 15, 0, { lambda: 1064, power: 500, beamWidth: 0.2, M2: 1 });
      const s = LT.sourceSafetyDefaults(d, las); out.safety = s; out.safetyR = RNBX.labcalc.laserSafety(s); }
    // dialog: every tab opens, with content
    const tpl = RNBX.templates.list.find(t => /michelson/i.test(t.id));
    RNBX.setDocument(RNBX.normalizeDocument(tpl.build()));
    await new Promise(r => setTimeout(r, 200));
    out.tabs = {};
    for (const t of ['path', 'tol', 'bom', 'safety', 'cavity']) {
      const m = LT.open(t); await new Promise(r => setTimeout(r, 60));
      out.tabs[t] = { text: m.root.innerText.slice(0, 600), tables: m.root.querySelectorAll('.lt-tab').length, svgs: m.root.querySelectorAll('.lt-svg').length, buttons: [...m.root.querySelectorAll('.modal-foot button')].map(b => b.textContent) };
      if (t === 'tol') { [...m.root.querySelectorAll('.modal-foot button')].find(b => b.textContent === 'Run').click(); await new Promise(r => { const iv = setInterval(() => { if (m.root.querySelector('.lt-tab')) { clearInterval(iv); r(); } }, 50); setTimeout(() => { clearInterval(iv); r(); }, 15000); }); out.tabs.tolRun = m.root.innerText.slice(0, 900); }
      if (t === 'cavity') { const inp = m.root.querySelectorAll('input'); inp[0].value = 500; inp[0].dispatchEvent(new Event('input')); out.tabs.unstable = m.root.querySelector('.readout').innerText; }
      m.close();
    }
    // command palette and menu know the tools
    out.menu = RNBX.menus.items.Lab().filter(x => x.label).map(x => x.label);
    return out;
  });
  H.check('beam path: source, lens, splitter and screen in order, with distances along the beam', r.path.n >= 4 && r.path.els[1] === 'lens' && r.path.els.includes('bsplate') && Math.abs(r.path.z[2] - r.path.z[1] - 200) < 1 && Math.abs(r.path.z[3] - r.path.z[1] - 300) < 1, r.path);
  H.check('… power drops at the splitter (70 % transmitted)', Math.abs(r.path.P[r.path.P.length - 1] / r.path.P[0] - 0.7) < 1e-6, r.path.P);
  H.check('… Gaussian radius through f = 100 mm: 1 mm, back to 1 mm at 2f, 2 mm at 3f (w ≈ w_in·(z − f)/f)', Math.abs(r.path.w[0] - 1) < 1e-6 && Math.abs(r.path.w[2] - 1) < 2e-3 && Math.abs(r.path.w[3] - 2) < 2e-3, r.path.w);
  H.check('… CSV with a header row', /^#,Element,Distance/.test(r.path.csv), r.path.csv);
  H.check('tolerances: nominal power reaches the camera, errors spread the beam', r.tol.nominal > 0 && r.tol.sdY > 0, r.tol);
  H.check('… seeded: the same run gives the same answer', r.tol.sdY === r.tol.again, [r.tol.sdY, r.tol.again]);
  H.check('… no errors, no spread', r.tol.zeroSd < 1e-9 && r.tol.zeroP < 1e-12, [r.tol.zeroSd, r.tol.zeroP]);
  H.near('… a mirror turned 1 mrad moves the beam 2 mrad × its distance to the camera', Math.abs(r.tol.m2), r.tol.m2exp, 0.02 * r.tol.m2exp);
  H.check('… runs quickly (3 × up to 60 trials)', r.tol.ms < 20000, r.tol.ms);
  H.check('parts list: grouped lines with quantities and a CSV header', r.bom.rows > 2 && r.bom.qty >= r.bom.rows && r.bom.mirrors >= 2 && /^Qty,Part,Category/.test(r.bom.csv), r.bom);
  H.check('laser safety defaults: physical beam and diffraction divergence; 500 mW at 1064 nm is hazardous', r.safety.beam === 0.2 && r.safety.div > 6 && r.safety.t === 10 && r.safetyR.hazardous && r.safetyR.OD > 2, [r.safety, r.safetyR.OD]);
  H.check('dialog: the beam path tab shows a table', r.tabs.path.tables === 1 && r.tabs.path.buttons.includes('Download CSV'), r.tabs.path);
  H.check('… the tolerance tab runs and lists sensitive parts', /Beam position spread/.test(r.tabs.tolRun) && /Most sensitive parts/.test(r.tabs.tolRun), r.tabs.tolRun);
  H.check('… the parts list tab', r.tabs.bom.tables === 1 && r.tabs.bom.buttons.includes('Download CSV'), r.tabs.bom.buttons);
  H.check('… laser safety cards for the template\'s laser', /MPE/.test(r.tabs.safety.text), r.tabs.safety.text.slice(0, 300));
  H.check('… the cavity designer draws the mode and the stability diagram; too long a cavity is unstable', r.tabs.cavity.svgs === 2 && /unstable/.test(r.tabs.unstable), r.tabs.unstable);
  H.check('Lab menu lists the seven tools', r.menu.length === 7, r.menu);
  const pal = await page.evaluate(async () => { RNBX.command.open(); await new Promise(r => setTimeout(r, 50)); const inp = document.querySelector('.modal input'); inp.value = 'laser safety'; inp.dispatchEvent(new Event('input')); await new Promise(r => setTimeout(r, 50)); const t = document.querySelector('.modal').innerText; document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return t; });
  H.check('command palette finds “laser safety”', /Laser safety/.test(pal), pal.slice(0, 200));
  H.check('no errors', page.errors.length === 0, page.errors);
  await page.close();
};
