/* Ultrashort pulses in the app: chains from the traced setup, crystal, time zero, analyser, Lab tab */
'use strict';
module.exports = async ({ base, getBrowser, H }) => {
  H.suite('app · ultrafast pulses');
  const page = await H.openApp(await getBrowser(), base);
  const r = await page.evaluate(async () => {
    const UF = RNBX.ultrafast, T = RNBX.templates.helpers, mk = T.mk, out = {}, wait = ms => new Promise(r => setTimeout(r, ms)), tpl = id => RNBX.normalizeDocument(RNBX.templates.list.find(t => t.id === id).build()), by = (d, t) => d.objects.filter(o => o.type === t);
    const line = (objs, las, style) => { const d = T.base('nature-2', 180, 40, '', style), pd = mk('pd', 165, 20, 0, {}); d.objects.push(mk('laser', 12, 20, 0, Object.assign({ lambda: 800, pulsed: true, tau: 30, power: 80 }, las)), ...objs, pd); const tr = RNBX.trace(d); return { d, tr, pd, a: UF.arrivals(tr, pd.id), hit: tr.hits[pd.id] }; };
    const an = x => UF.analyse(x.a[0]);
    { const x = line([mk('window', 50, 20, 0, { t: 1, mat: 'N-BK7' }), mk('objective', 100, 20, 0, { gdd: 500 })]); out.glass = [x.a.length, UF.total(x.a[0]).gdd, Object.values(x.hit.pulses)[0].gdd, an(x).fwhm, UF.arrival(x.a[0]) - x.a[0].opl * 1e6 / 299.792458, UF.glass('N-BK7', 800).gvd]; }
    { const f = p => an(line([mk('window', 50, 20, 0, { t: 2, mat: 'SF11' }), mk('compressor', 90, 20, 0, p)])).fwhm; const x = line([mk('window', 50, 20, 0, { t: 2, mat: 'SF11' }), mk('compressor', 90, 20, 0, { gdd: 0 })]), c = by(x.d, 'compressor')[0], z = UF.compress(x.d, x.a[0], c.id); out.comp = [z.gdd, f({ gdd: 0 }), f({ gdd: z.gdd }), f({ gdd: z.gdd, tod: -UF.total(x.a[0]).tod }), -UF.total(x.a[0]).gdd]; }
    { const x = line([mk('filter', 60, 20, 0, { center: 800, width: 8, T: 0.9 })]); out.filt = [an(x).fwhm, an(x).energy, x.hit.P]; }
    { const x = line([mk('filter', 60, 20, 0, { mode: 'nd', od: 1 })], { chirp: 900, pulseShape: 'sech' }); out.src = [UF.total(x.a[0]).gdd, an(x).fwhm, x.a[0].shape]; }
    // doubling: set by hand stays as it was; calculated follows pulse and focus
    { const cr = p => mk('crystal', 90, 20, 0, p), g = { beamModel: 'gaussian' }, e = (p, l, pre = []) => { const x = line([...pre, mk('lens', 80, 20, 0, { f: 100, d: 10 }), cr(Object.assign({ effMode: 'calc', thick: 0.5 }, p))], l, g), D = x.tr.doubling[by(x.d, 'crystal')[0].id]; return [D.eff, x.a, D]; }; const x = line([cr({ eff: 0.3 })]); out.set = [x.hit.lambdas[400] / 80, UF.analyse(x.a.find(q => q.lambda === 400)).fwhm]; const b = e({}, {}); out.calc = [b[0], e({}, { power: 40 })[0], e({}, { tau: 120 })[0], e({ thick: 5 }, {})[2].walk, b[2].walk, e({}, {}, [mk('window', 50, 20, 0, { t: 3, mat: 'SF11' })])[0], b[2].xi, b[2].h]; out.sum = (() => { const x = b[1]; return x.reduce((s, q) => s + q.P, 0); })(); }
    // fibre: its silica stretches the pulse; light that is made anew carries no pulse
    { const d = T.base('nature-2', 170, 60, ''), f1 = mk('coupler', 60, 20, 180), f2 = mk('coupler', 90, 40, 0), pd = mk('pd', 130, 40, 0); d.objects.push(mk('laser', 14, 20, 0, { lambda: 800, pulsed: true, tau: 100 }), f1, f2, T.link('fiber', f1, f2, { fiberType: 'pm', length: 100 }), pd); const a = UF.arrivals(RNBX.trace(d), pd.id)[0]; out.fibre = [UF.total(a).gdd, 1000 * UF.glass('FS', 800).gvd, UF.analyse(a).fwhm]; }
    { const x = line([mk('opo', 80, 20, 0, { signal: 1300 })]); out.opo = x.a.map(q => q.lambda); }
    // optical path = drawn length, mirrors included; moving a Michelson mirror by λ/4 swaps bright and dark
    { const d = T.base('nature-2', 120, 100, ''), pd = mk('pd', 60, 80, 90, {}); d.objects.push(mk('laser', 10, 20, 0, { lambda: 800 }), mk('mirror', 60, 20, 135, {}), pd); const t = RNBX.trace(d); out.opl = [t.hits[pd.id].img[0].opl, t.segments.reduce((s, q) => s + q.len * 10, 0)]; }
    { const f = dx => { const d = T.base('nature-2', 120, 100, ''), pd = mk('pd', 60, 80, 90, {}); d.objects.push(mk('laser', 10, 48, 0, { lambda: 800, power: 1 }), mk('bscube', 60, 48, 0, {}), mk('mirror', 60, 20, -90, {}), mk('mirror', 88 + dx * 1e-5 * 8, 48, 0, {}), pd); return RNBX.trace(d).hits[pd.id].Pcoh; }; out.mich = [f(0), f(0.25), f(0.5), f(0.125)]; }
    // time zero in a Michelson, by the mirror; two pulses kept apart by their route
    { const d = tpl('autocorr'), c = by(d, 'crystal')[0], [m1, m2] = by(d, 'mirror'), l = UF.arrivals(RNBX.trace(d), c.id), z = UF.timeZero(d, c.id, l[0].key, l[1].key, m2.id); out.zero = [l.length, l[1].t - l[0].t, z.shift, z.left, m2.x]; m2.x = z.x; const n = UF.arrivals(RNBX.trace(d), c.id); out.zero2 = [n.length, Math.abs(n[1].t - n[0].t)]; out.bad = UF.timeZero(d, c.id, l[0].key, l[1].key, by(d, 'laser')[0].id); }
    { const d = tpl('pumpprobe'), l = UF.arrivals(RNBX.trace(d), by(d, 'sample')[0].id); out.pp = l.map(q => [q.lambda, UF.analyse(q).fwhm]); }
    // figure: screens of the analyser, all five views
    { const d = tpl('dispersion'), p = by(d, 'pulsemeter')[1], tx = () => (RNBX.render.build(d).svg.match(/<text[^>]*monospace[^>]*>([^<]*)</g) || []).map(s => s.replace(/.*>([^<]*)</, '$1')); out.screen = {}; ['pulse', 'spectrum', 'ac', 'iac', 'frog'].forEach(s => { p.props.show = s; const svg = RNBX.render.build(d).svg; out.screen[s] = [tx().pop(), /NaN|undefined/.test(svg), (svg.match(/data:image\/png/g) || []).length]; }); by(d, 'laser')[0].props.tau = 0; out.none = tx().pop(); }
    // Lab tab
    RNBX.setDocument(tpl('dispersion')); await wait(120); const D = RNBX.state.doc, cp = by(D, 'compressor')[0]; cp.props.gdd = 0; const m = RNBX.labtools.open('pulse'), b = t => [...m.root.querySelectorAll('button')].find(q => q.textContent.startsWith(t)), txt = () => m.root.querySelector('.lt-body').innerText; await wait(50); out.ui0 = txt(); b('Shortest pulse').click(); out.ui1 = txt(); out.gdd = by(RNBX.state.doc, 'compressor')[0].props.gdd;
    const ms = m.root.querySelector('[aria-label="Measurement"]'); out.meas = ['iac', 'frog', 'ac'].map(v => { ms.value = v; ms.onchange(); return [m.root.querySelectorAll('.lt-svg').length, m.root.querySelectorAll('.lt-wave').length]; }); const n0 = RNBX.state.doc.objects.length; b('Put the measurement').click(); await wait(80); out.put = RNBX.state.doc.objects.slice(n0).map(o => o.type); RNBX.history.undo();
    RNBX.setDocument(tpl('autocorr')); await wait(120); { const e = RNBX.labtools.open('pulse'), t = () => e.root.querySelector('.lt-body').innerText; out.two0 = t(); [...e.root.querySelectorAll('button')].find(q => q.textContent === 'Set time zero').click(); out.two1 = t(); e.close(); }
    RNBX.setDocument(T.base('nature-15', 60, 30, '')); { const e = RNBX.labtools.open('pulse'); out.empty = e.root.innerText; e.close(); }
    { RNBX.setDocument(tpl('autocorr')); await wait(100); const o = by(RNBX.state.doc, 'pmt')[0]; RNBX.select([o.id]); await wait(80); out.insp = document.querySelector('#inspector, .inspector') ? document.body.innerText.includes('Pulse') : false; }
    { const d = tpl('dispersion'); by(d, 'pulsemeter')[1].props.show = 'frog'; const l = by(d, 'laser')[0]; let t = performance.now(); for (let i = 0; i < 10; i++) { l.props.tau = 25 + i; UF.screen(RNBX.trace(d), by(d, 'pulsemeter')[1]); } out.ms = (performance.now() - t) / 10; }
    return out;
  });
  const rel = (n, a, b, t) => H.near(n, a / b, 1, t), PW = (t, g) => t * Math.sqrt(1 + (4 * Math.LN2 * g / t / t) ** 2);
  H.check('10 mm of glass and an objective add up, the same way as before', r.glass[0] === 1 && Math.abs(r.glass[1] - 10 * r.glass[5] - 500) < 1 && Math.abs(r.glass[1] - r.glass[2]) < 1, r.glass);
  rel('… width at the detector', r.glass[3], PW(30, r.glass[1]), 5e-3); H.check('… and the glass delays the pulse beyond its optical path (group index)', r.glass[4] > 500 && r.glass[4] < 560, r.glass[4]);
  H.check('best compressor: near the opposite GDD, shorter than before; with the third order too the pulse is back at 30 fs', Math.abs(r.comp[0] / r.comp[4] - 1) < 0.05 && r.comp[1] > 5 * r.comp[2] && Math.abs(r.comp[3] - 30) < 1.5, r.comp);
  H.check('an 8 nm filter makes 30 fs longer and takes energy beyond its own loss', r.filt[0] > 200 && r.filt[1] < 0.5 * r.filt[2] / 80, r.filt);
  H.check('chirp and sech² shape at the laser; a grey filter changes nothing', r.src[0] === 900 && r.src[1] > 60 && r.src[2] === 'sech', r.src);
  H.check('crystal set by hand: 30 % as before, now 1/√2 of the pulse length', Math.abs(r.set[0] - 0.3) < 1e-9 && Math.abs(r.set[1] * Math.SQRT2 / 30 - 1) < 0.01, r.set);
  H.check('calculated crystal: less with half the power, a longer pulse or a chirped one', r.calc[1] < r.calc[0] && r.calc[2] < 0.7 * r.calc[0] && r.calc[5] < 0.3 * r.calc[0] && r.calc[0] > 0 && r.calc[0] < 1, r.calc);
  H.check('… thicker crystal: more group-delay mismatch; power is conserved', r.calc[3] < 0.3 * r.calc[4] && Math.abs(r.sum - 80) < 1e-6, [r.calc, r.sum]);
  rel('1 m of fibre adds its silica', r.fibre[0], r.fibre[1], 1e-3); rel('… 100 fs become 1 ps', r.fibre[2], PW(100, r.fibre[0]), 5e-3);
  H.check('new light from an OPO carries no pulse length', r.opo.length === 1 && r.opo[0] === 800, r.opo);
  H.near('optical path through a mirror = drawn length × scale', r.opl[0], r.opl[1], 1e-6);
  H.check('Michelson: a mirror moved by λ/4 turns bright into dark, by λ/2 back', Math.abs(r.mich[0] - r.mich[2]) < 1e-3 && Math.abs(r.mich[0] + r.mich[1] - 1) < 1e-3 && Math.abs(r.mich[0] - r.mich[1]) > 0.99 && Math.abs(r.mich[3] - 0.5) < 1e-2, r.mich);
  H.check('two arms, two pulses, 667 fs apart; the mirror moves 0.1 mm', r.zero[0] === 2 && Math.abs(Math.abs(r.zero[1]) - 667.13) < 0.1 && Math.abs(Math.abs(r.zero[2]) - 0.1) < 1e-4 && Math.abs(r.zero[3]) < 0.5, r.zero);
  H.check('… then both arrive together; a part outside the arms is refused', r.zero2[0] === 2 && r.zero2[1] < 0.5 && r.bad && r.bad.error === 'moves', [r.zero2, r.bad]);
  H.check('pump–probe: 400 nm and 800 nm both reach the sample, the pump shorter', r.pp.length === 2 && r.pp.some(q => q[0] === 400 && Math.abs(q[1] - 70.7) < 1) && r.pp.some(q => q[0] === 800 && Math.abs(q[1] - 100) < 1), r.pp);
  H.check('analyser in the figure: all five screens', /^25(\.\d)? fs$/.test(r.screen.pulse[0]) && / nm$/.test(r.screen.spectrum[0]) && /^35\.\d fs$/.test(r.screen.ac[0]) && r.screen.iac[0] === '8 : 1' && r.screen.frog[2] >= 1 && Object.values(r.screen).every(s => !s[1]), r.screen);
  H.check('… says so when no pulse arrives', r.none === 'no pulse', r.none);
  H.check('Lab tab: duration, dispersion by part, then one click to the shortest pulse', /What changed the pulse/.test(r.ui0) && /N-BK7/.test(r.ui0) && r.gdd < -1100 && r.gdd > -1300 && /25(\.\d)? fs, from 25 fs/.test(r.ui1), [r.gdd, r.ui1.slice(0, 200)]);
  H.check('… three measurements, and a plot for the figure', r.meas[0][0] === 3 && r.meas[1][1] === 1 && r.meas[2][0] === 3 && r.put.includes('plot'), [r.meas, r.put]);
  H.check('… time zero from the dialog', /667 fs/.test(r.two0) && /arrive together/.test(r.two1) && /M2/.test(r.two1.slice(r.two1.indexOf('Moved'))), r.two1.slice(-300));
  H.check('… explains what is missing in an empty figure', /pulsed laser/.test(r.empty), r.empty.slice(0, 300)); H.check('inspector tells the pulse', r.insp);
  H.check('a live FROG screen stays quick', r.ms < 150, r.ms); H.check('no errors', page.errors.length === 0, page.errors);
  await page.close();
};
