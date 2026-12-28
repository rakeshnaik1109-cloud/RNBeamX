/* Wave optics in the app: the traced path becomes the right steps, live images, the Lab tab, templates */
'use strict';
module.exports = async ({ base, getBrowser, H }) => {
  H.suite('app · wave optics');
  const page = await H.openApp(await getBrowser(), base);
  const r = await page.evaluate(async () => {
    const T = RNBX.templates.helpers, WO = RNBX.waveoptics, out = {}, wait = ms => new Promise(r => setTimeout(r, ms));
    const doc = (w = 160, h = 60) => { const d = T.base('nature-15', w, h, ''); d.style.scale = 10; d.style.gaussMag = 10; return d; };
    const pat = (d, det, o) => WO.pattern(WO.paths(d, RNBX.trace(d), det.id), Object.assign({ N: 256, n: 256 }, o));
    const peaks = q => q.axis.filter((x, i) => i > 0 && i < q.n - 1 && q.cx[i] > q.cx[i - 1] && q.cx[i] >= q.cx[i + 1] && q.cx[i] > 0.2 * q.peak);
    // double slit, camera 600 mm behind (60 drawn): fringes λL/d
    { const d = doc(), las = T.mk('laser', 16, 30, 0, { lambda: 532, beamWidth: 2, power: 10 }), m = T.mk('dmask', 40, 30, 0, { mKind: 'double', mA: 40, mD: 200 }), sc = T.mk('screen', 100, 30, 0, {}); d.objects.push(las, m, sc);
      const tr = RNBX.trace(d), L = tr.segments.find(s => s.obj === sc.id).len * 10, q = pat(d, sc, { n: 512 }), p = peaks(q); out.ds = { per: (p[p.length - 1] - p[0]) / (p.length - 1), exp: 532e-6 * L / 0.2, traced: tr.hits[sc.id].P, wave: q.power, sent: q.sent };
      m.props.mRot = 90; const v = pat(d, sc, { n: 512 }); out.ds.turned = [q.d4x > 1.5 * q.d4y, v.d4y > 1.5 * v.d4x]; }
    // lens, Gaussian model: wave optics without masks gives the tracer's own beam radius; also through a real glass lens
    out.gauss = ['thin', 'real'].map(model => { const d = doc(); d.style.beamModel = 'gaussian'; const las = T.mk('laser', 14, 30, 0, { lambda: 1064, beamWidth: 1.5, M2: 1 }), l = T.mk('lens', 50, 30, 0, { f: 300, model, shape: 'biconvex', d: 8 }), pr = T.mk('profiler', 95, 30, 0, {}); d.objects.push(las, l, pr); const h = RNBX.trace(d).hits[pr.id], q = pat(d, pr); return [h.w, q.fwx / Math.sqrt(2 * Math.log(2)), q.power]; });
    // clipping: an iris of the beam's radius passes 1 − e⁻²; a lens rim cuts a beam that is too wide
    { const d = doc(), las = T.mk('laser', 14, 30, 0, { beamWidth: 4, power: 10 }), ir = T.mk('iris', 40, 30, 0, { r: 2, d: 12 }), sc = T.mk('screen', 60, 30, 0, {}); d.objects.push(las, ir, sc); out.iris = pat(d, sc).power / 10;
      const e = doc(), l2 = T.mk('laser', 14, 30, 0, { beamWidth: 8, power: 10 }), le = T.mk('lens', 40, 30, 0, { f: 500, d: 8 }), s2 = T.mk('screen', 60, 30, 0, {}); e.objects.push(l2, le, s2); const q = pat(e, s2); out.rim = [q.power / 10, q.cuts.map(c => c.name)]; }
    // an off-centre slit: seen where it is, also after a mirror turns the view round
    { const d = doc(180, 100), las = T.mk('laser', 14, 20, 0, { beamWidth: 4 }), m = T.mk('dmask', 40, 20.8, 0, { mKind: 'slit', mA: 400, d: 12 }), sc = T.mk('screen', 50, 20, 0, {}); d.objects.push(las, m, sc); const cen = q => q.cx.reduce((s, v, i) => s + v * q.axis[i], 0) / q.cx.reduce((s, v) => s + v, 0), a = cen(pat(d, sc));
      sc.x = 60; sc.y = 32; sc.rot = 90; d.objects.push(T.mk('mirror', 60, 20, T.ang([1, 0], [0, 1]), {})); out.off = [a, cen(pat(d, sc))]; }
    // SLM and plate do the same; charge-1 vortex: dark centre and full power
    { const d = RNBX.normalizeDocument(RNBX.templates.list.find(t => t.id === 'vortex').build()), cam = d.objects.find(o => o.type === 'camera'), q = pat(d, cam), m = q.n / 2; out.vortex = [q.I[m * q.n + m] / q.peak, q.power / q.sent, RNBX.trace(d).hits[cam.id].P];
      d.objects.find(o => o.type === 'slm').props.mKind = 'none'; const g = pat(d, cam); out.plain = g.I[m * g.n + m] / g.peak; }
    // Michelson: the two arms add up as fields; Pcoh and the wave result agree for equal curvature
    { const d = RNBX.normalizeDocument(RNBX.templates.list.find(t => t.id === 'michelson').build()), cam = d.objects.find(o => o.type === 'camera'), mir = d.objects.find(o => o.type === 'mirror'); d.objects = d.objects.filter(o => o.type !== 'lens');
      const res = []; for (let k = 0; k < 8; k++) { mir.props.piezo = k * 632.8 / 16; const h = RNBX.trace(d).hits[cam.id], q = pat(d, cam, { fov: 1 }); res.push([h.Pcoh, q.I[(q.n / 2) * q.n + q.n / 2]]); } const mx = Math.max(...res.map(a => a[1])), px = Math.max(...res.map(a => a[0])); out.mich = { n: pat(d, cam).beams, res: res.map(a => [a[0] / px, a[1] / mx]) }; }
    // two wavelengths stay apart; ray bundles say so; every template with a detector runs
    out.tpl = []; for (const t of RNBX.templates.list) { const d = RNBX.normalizeDocument(t.build()), tr = RNBX.trace(d); for (const o of d.objects.filter(o => (RNBX.lib.get(o.type) || {}).category === 'Detectors').slice(0, 2)) { const pl = WO.paths(d, tr, o.id), q = WO.pattern(pl, { N: 128, n: 64 }); out.tpl.push([t.id, pl.paths.length, q ? q.I.every(Number.isFinite) && q.power <= pl.paths.reduce((s, p) => s + p.P, 0) * 1.001 : pl.paths.length === 0]); } }
    // masks: each kind draws in every style, has finite output and never makes light
    out.kinds = Object.keys(WO.MASKS).filter(k => !WO.MASKS[k].hidden).map(k => { const d = doc(), las = T.mk('laser', 14, 30, 0, { beamWidth: 1.5, power: 10 }), m = T.mk('dmask', 40, 30, 0, { mKind: k }), sc = T.mk('screen', 90, 30, 0, {}); d.objects.push(las, m, sc); const q = pat(d, sc, { N: 128, n: 64 }), h = RNBX.trace(d).hits[sc.id]; const svg = ['schematic', 'shaded', '3d'].every(s => { d.style.mode = s; return !/NaN|undefined/.test(RNBX.render.build(d).svg); }); return [k, q.I.every(Number.isFinite), q.power / 10, h ? h.P / 10 : 0, svg]; });
    // live image on a camera: drawn, cached, and changes with the mask
    { RNBX.setDocument(RNBX.normalizeDocument(RNBX.templates.list.find(t => t.id === 'doubleslit').build())); await wait(150); const D = RNBX.state.doc, cam = D.objects.find(o => o.type === 'camera'), m = D.objects.find(o => o.type === 'dmask'), tr = RNBX.trace(D), t0 = performance.now(), a = RNBX.sensor.wave(D, tr, cam), t1 = performance.now(), b = RNBX.sensor.wave(D, tr, cam), t2 = performance.now(); m.props.mD = 300; const c = RNBX.sensor.wave(D, RNBX.trace(D), cam);
      out.live = { png: /^data:image\/png/.test(a.url), same: a === b, ms: [t1 - t0, t2 - t1], differs: c.url !== a.url, svg: RNBX.render.build(D).svg.includes(c.url.slice(0, 200)) }; m.props.mD = 200; }
    // the Lab tab
    { const m = RNBX.labtools.open('wave'), b = t => [...m.root.querySelectorAll('.modal-foot button')].find(x => x.textContent.startsWith(t)); await new Promise(r => { const t0 = Date.now(), iv = setInterval(() => { if (m.root.querySelector('.lt-wave') || Date.now() - t0 > 15000) { clearInterval(iv); r(); } }, 40); });
      out.ui = { text: m.root.querySelector('.lt-body').innerText, along: !!m.root.querySelector('.lt-along'), charts: m.root.querySelectorAll('.lt-svg').length }; const n0 = RNBX.state.doc.objects.length; b('Put it').click(); await wait(80); const im = RNBX.state.doc.objects[RNBX.state.doc.objects.length - 1]; out.ui.put = [RNBX.state.doc.objects.length - n0, im.type, /^data:image\/png/.test(im.props.href)]; RNBX.history.undo(); out.ui.undone = RNBX.state.doc.objects.length === n0; }
    RNBX.setDocument(T.base('nature-15', 60, 30, '')); { const m = RNBX.labtools.open('wave'); out.empty = m.root.innerText; m.close(); }
    out.menu = RNBX.menus.items.Lab().some(x => /Wave optics/.test(x.label || ''));
    return out;
  });
  H.near('double slit on the traced path: fringe spacing λL/d', r.ds.per, r.ds.exp, 0.03 * r.ds.exp);
  H.near('… the tracer\'s power after the mask is the wave result', r.ds.traced, r.ds.wave, 0.01 * r.ds.wave);
  H.check('… turning the mask by 90° turns the pattern', r.ds.turned[0] && r.ds.turned[1], r.ds.turned);
  r.gauss.forEach((g, i) => H.near(`${i ? 'real glass' : 'thin'} lens: beam radius equals the tracer's Gaussian beam`, g[1], g[0], 0.01 * g[0]));
  H.near('iris of the beam radius passes 1 − e⁻²', r.iris, 1 - Math.exp(-2), 4e-3);
  H.check('a beam as wide as the lens is clipped by its rim (1 − e⁻²)', Math.abs(r.rim[0] - 0.8647) < 5e-3 && r.rim[1].includes('lens rim'), r.rim);
  H.check('an off-centre slit appears off-centre, mirrored after a mirror', Math.abs(Math.abs(r.off[0]) - 0.8) < 0.08 && Math.abs(r.off[0] + r.off[1]) < 0.08, r.off);
  H.check('SLM vortex: dark centre, no light lost; without the pattern the centre is bright', r.vortex[0] < 0.02 && Math.abs(r.vortex[1] - 1) < 5e-3 && r.plain > 0.95, [r.vortex, r.plain]);
  H.check('Michelson: two beams, and the centre follows the tracer\'s coherent power as the piezo moves', r.mich.n === 2 && r.mich.res.every(a => Math.abs(a[0] - a[1]) < 0.12), r.mich);
  H.check('all templates: finite, and no more light than was sent', r.tpl.length > 20 && r.tpl.every(t => t[2]), r.tpl.filter(t => !t[2]).concat([[r.tpl.length]]));
  H.check('every mask kind: finite, passes at most all the light, draws in all styles', r.kinds.length >= 17 && r.kinds.every(k => k[1] && k[2] <= 1.001 && k[4]), r.kinds.filter(k => !(k[1] && k[2] <= 1.001 && k[4])).concat([[r.kinds.length]]));
  H.check('… and the tracer\'s transmitted power agrees', r.kinds.every(k => Math.abs(k[2] - k[3]) < 0.03), r.kinds.filter(k => Math.abs(k[2] - k[3]) >= 0.03));
  H.check('live camera image: drawn in the figure, cached, follows the mask', r.live.png && r.live.same && r.live.differs && r.live.svg && r.live.ms[1] < 20, r.live);
  H.check('Lab tab: pattern, cuts, map along the beam and numbers', r.ui.along && r.ui.charts === 1 && /Full width at half maximum/.test(r.ui.text) && /Passes the mask/.test(r.ui.text), r.ui.text.slice(-500));
  H.check('… Put it in the figure adds one picture, undone in one step', r.ui.put[0] === 1 && r.ui.put[1] === 'image' && r.ui.put[2] && r.ui.undone, r.ui.put);
  H.check('… an empty figure explains what is needed; the menu has the tool', /Add a laser and a detector/.test(r.empty) && r.menu);
  H.check('no errors', page.errors.length === 0, page.errors);
  await page.close();
};
