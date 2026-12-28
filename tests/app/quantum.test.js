/* Photon pairs in the app: the traced setup gives the textbook numbers; counter, Lab tab, templates */
'use strict';
module.exports = async ({ base, getBrowser, H }) => {
  H.suite('app · quantum optics');
  const page = await H.openApp(await getBrowser(), base);
  const r = await page.evaluate(async () => {
    const Q = RNBX.quantum, T = RNBX.templates.helpers, out = {}, wait = ms => new Promise(r => setTimeout(r, ms)), tpl = id => RNBX.normalizeDocument(RNBX.templates.list.find(t => t.id === id).build());
    const by = (d, type) => d.objects.filter(o => o.type === type), P = (d, a, b, w) => { const su = Q.setup(d); return Q.joint(su.P, su.state, a.id, b.id, w); };
    const ideal = { eta: 1, dark: 0, window: 0.001 };
    // Hong–Ou–Mandel through the drawn mirrors, splitter and filters (T = 0.95 each)
    { const d = tpl('hom'), [a, b] = by(d, 'pd'), x = by(d, 'spdc')[0], w = Q.dipWidth(Q.sigma(3, 810)) * 1000, at = v => { x.props.delay = v; return P(d, a, b) / 0.9025; }; out.hom = [at(0), at(w), at(2000)]; x.props.delay = 0; out.homR = Q.readout(d, by(d, 'coinc')[0]);
      const b0 = b.x; out.miss = (() => { const m = by(d, 'mirror')[0]; m.y -= 0.6; const v = P(d, a, b) / 0.9025; m.y += 0.6; return v; })();
      out.bellStates = Q.STATES.slice(0, 4).map(s => { x.props.state = s[0]; return P(d, a, b) / 0.9025; }); x.props.state = 'HH'; x.props.purity = 1;
      const v = Q.scanVars(d).find(q => q.key === 'delay'); const s = await Q.scan(d, { crystal: x.id, d1: a.id, d2: b.id, v, lo: v.lo, hi: v.hi, n: 41 }); out.scan = [s.dip, s.x[s.N.indexOf(Math.min(...s.N))], x.props.delay]; }
    // Bell test: S = 2√2 × purity; product state stays below 2; polariser angles restored
    { const d = tpl('bell'), [a, b] = by(d, 'pd'), [pa, pb] = by(d, 'polarizer'), x = by(d, 'spdc')[0], o = { d1: a.id, d2: b.id, A: pa.id, B: pb.id, opt: ideal }; out.S = Q.STATES.slice(0, 4).map(s => { x.props.state = s[0]; x.props.purity = 0.9; return Q.chsh(d, o).S; });
      x.props.purity = 1; x.props.state = 'HH'; out.SHH = Q.chsh(d, o).S; x.props.state = 'phi+'; const k = Q.chsh(d, o); out.key = [k.key, k.qber[0]]; x.props.purity = 0.7; out.keyBad = Q.chsh(d, o).key; out.ang = [pa.props.angle, pb.props.angle];
      x.props.purity = 1; const law = [[0, 22.5], [30, 75], [10, 100]].map(([p, q]) => { pa.props.angle = p; pb.props.angle = q; return P(d, a, b) / 0.9025 - 0.5 * Math.cos((p - q) * Math.PI / 180) ** 2; }); out.law = Math.max(...law.map(Math.abs)); }
    // half-wave plate and polarising splitter as the analyser
    { const d = T.base('nature-2', 170, 90, ''), y = 45, mk = T.mk, x = mk('spdc', 40, y, 0, { state: 'HV', half: 0, purity: 1 }), h = mk('hwp', 60, y, 0, { angle: 0 }), a = mk('pd', 110, y, 0, {}), b = mk('pd', 80, y - 25, -90, {}), dm = mk('dichroic', 50, y, 45, { edge: 600, mode: 'longpass' }); d.objects.push(mk('laser', 15, y, 0, { lambda: 405, power: 1 }), x, dm, h, mk('pbs', 80, y, 0, {}), a, b);
      out.col = [P(d, a, b), P(d, a, a)]; h.props.angle = 22.5; out.col45 = [P(d, a, b), P(d, a, a), P(d, b, b)]; }
    // heralded photons, and the photon statistics of the figure's counter
    { const d = tpl('heralded'), [hd, a, b] = by(d, 'pd'), su = Q.setup(d), g = Q.heralded(su, hd.id, { dark: 0 }); out.g2 = [g.g2, Q.joint(su.P, su.state, hd.id, a.id), Q.joint(su.P, su.state, hd.id, b.id), Q.joint(su.P, su.state, a.id, b.id)]; }
    // pump off, wrong wavelength, fibre that scrambles, energy conservation
    { const d = tpl('bell'), l = by(d, 'laser')[0], x = by(d, 'spdc')[0], cc = by(d, 'coinc')[0]; const tr = RNBX.trace(d), h = tr.hits[by(d, 'pd')[0].id]; out.nm = Object.keys(h.lambdas).map(Number); x.props.lamS = 780; out.li = RNBX.trace(d).pairs[x.id].lamI; x.props.lamS = 300; out.bad = Q.readout(d, cc); x.props.lamS = 0; l.props.power = 0; out.off = Q.readout(d, cc); }
    { const d = T.base('nature-2', 170, 90, ''), mk = T.mk, y = 45, x = mk('spdc', 35, y, 0, { state: 'phi+', half: 25, purity: 1 }), dirs = [-25, 25].map(a => [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180), a]), f1 = mk('coupler', 35 + dirs[0][0] * 25, y + dirs[0][1] * 25, dirs[0][2] + 180), f2 = mk('coupler', 90, 20, 0), a = mk('pd', 130, 20, 0), b = mk('pd', 35 + dirs[1][0] * 45, y + dirs[1][1] * 45, 25), fb = T.link('fiber', f1, f2, { fiberType: 'smf', eff: 1 }), pa = mk('polarizer', 110, 20, 0, { angle: 45 }), pb = mk('polarizer', 35 + dirs[1][0] * 30, y + dirs[1][1] * 30, 25, { angle: 45 });
      d.objects.push(mk('laser', 14, y, 0, { lambda: 405, power: 1 }), x, f1, f2, fb, a, b, pa, pb); const v = () => { pb.props.angle = 45; const p = P(d, a, b); pb.props.angle = -45; const q = P(d, a, b); return [p, q]; }; const s1 = v(), mixed = Q.setup(d).P.mixed; fb.props.fiberType = 'pm'; out.fib = [s1, mixed, v(), Q.setup(d).P.mixed]; }
    // the app: live number in the figure, Lab tab, scan, Bell test, counter
    RNBX.setDocument(tpl('hom')); await wait(120); const D = RNBX.state.doc, svg = () => RNBX.render.build(D).svg, cnt = s => (s.match(/CC [\d.]+(?: [kM])?\/s/) || [''])[0]; const c0 = cnt(svg()); by(D, 'spdc')[0].props.delay = 500; const c1 = cnt(svg()); by(D, 'spdc')[0].props.delay = 0; out.live = [c0, c1];
    RNBX.setDocument(tpl('bell')); await wait(120); const m = RNBX.labtools.open('quant'), b = t => [...m.root.querySelectorAll('button')].find(q => q.textContent.startsWith(t)); await wait(50);
    b('Scan').click(); for (let i = 0; i < 100 && !m.root.querySelector('.lt-svg'); i++) await wait(50); b('Run the Bell').click(); await wait(50);
    out.ui = { text: m.root.querySelector('.lt-body').innerText, svg: m.root.querySelectorAll('.lt-svg').length }; const n0 = RNBX.state.doc.objects.length; b('Put a live').click(); await wait(60); const o = RNBX.state.doc.objects; out.put = [o.length - n0, o[o.length - 1].type, !!o[o.length - 1].props.d1]; RNBX.history.undo();
    RNBX.setDocument(T.base('nature-15', 60, 30, '')); { const e = RNBX.labtools.open('quant'); out.empty = e.root.innerText; e.close(); }
    out.ms = (() => { const d = tpl('hom'), t = performance.now(); for (let i = 0; i < 20; i++) Q.readout(d, by(d, 'coinc')[0]); return (performance.now() - t) / 20; })();
    return out;
  });
  H.check('Hong–Ou–Mandel in the drawn setup: 0 at equal paths, 1 − 1/e of ½ at the dip width, ½ far away', r.hom[0] < 1e-6 && Math.abs(r.hom[1] - 0.316) < 1e-3 && Math.abs(r.hom[2] - 0.5) < 1e-6, r.hom);
  H.check('… a displaced mirror makes the photons miss each other: the dip is lost', r.miss > 0.45, r.miss);
  H.check('… one Bell state antibunches, three bunch', r.bellStates.filter(v => v < 1e-6).length === 3 && r.bellStates.filter(v => Math.abs(v - 1) < 1e-6).length === 1, r.bellStates);
  H.check('… the scan finds the dip at zero and leaves the figure as it was', r.scan[0] > 0.98 && Math.abs(r.scan[1]) < 1e-6 && r.scan[2] === 0, r.scan);
  H.check('Bell test: S = 2√2 × purity for all four Bell states', r.S.every(s => Math.abs(s - 0.9 * 2 * Math.SQRT2) < 1e-3), r.S);
  H.check('… an unentangled pair stays within 2', r.SHH <= 2 + 1e-9, r.SHH);
  H.check('… key: 1 bit for the pure state, none at 15 % errors', Math.abs(r.key[0] - 1) < 0.01 && r.key[1] < 1e-3 && r.keyBad === 0 && r.ang[0] === 0 && r.ang[1] === 22.5, [r.key, r.keyBad, r.ang]);
  H.near('… coincidences follow ½cos²(a − b) of the polarisers', r.law, 0, 1e-6);
  H.check('collinear HV pairs on a polarising splitter: always split; after a half-wave plate at 22.5° never', Math.abs(r.col[0] - 1) < 1e-6 && r.col[1] < 1e-9 && r.col45[0] < 1e-9 && Math.abs(r.col45[1] + r.col45[2] - 1) < 1e-6, [r.col, r.col45]);
  H.check('heralded photon on a splitter: ½ and ½, never both, g²(0) far below 0.5', Math.abs(r.g2[1] - 0.5) < 1e-6 && Math.abs(r.g2[2] - 0.5) < 1e-6 && r.g2[3] < 1e-9 && r.g2[0] < 0.01, r.g2);
  H.check('energy: 405 nm gives 810 + 810 nm, or 780 + 842.4 nm; impossible wavelengths or no pump give no pairs', r.nm.length === 1 && Math.abs(r.nm[0] - 810) < 1e-6 && Math.abs(r.li - 842.4) < 0.01 && r.bad === 'no pairs' && r.off === 'no pairs', [r.nm, r.li, r.bad, r.off]);
  H.check('an ordinary fibre destroys the correlation at 45°, a PM fibre keeps it', Math.abs(r.fib[0][0] - r.fib[0][1]) < 1e-6 && r.fib[1] && r.fib[2][0] > 0.49 && r.fib[2][1] < 1e-6 && !r.fib[3], r.fib);
  H.check('the counter in the figure is live', /^CC/.test(r.live[0]) && /k/.test(r.live[1]) && r.live[0] !== r.live[1], r.live);
  H.check('Lab tab: counts, scan chart and Bell result above 2', r.ui.svg === 1 && /Coincidences/.test(r.ui.text) && /S = 2\.7\d+/.test(r.ui.text) && /above the classical limit/.test(r.ui.text), r.ui.text.slice(-700));
  H.check('… puts a counter in the figure; explains what is missing in an empty one', r.put[0] === 1 && r.put[1] === 'coinc' && r.put[2] && /Photon-pair crystal/.test(r.empty), r.put);
  H.check('a live counter costs little', r.ms < 30, r.ms);
  H.check('no errors', page.errors.length === 0, page.errors);
  await page.close();
};
