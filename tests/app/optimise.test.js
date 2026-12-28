/* Optimiser: every answer is checked against a closed form (Gaussian optics, Malus, mode matching, geometry) */
'use strict';
module.exports = async ({ base, getBrowser, H }) => {
  H.suite('app · optimiser');
  const page = await H.openApp(await getBrowser(), base);
  const r = await page.evaluate(async () => {
    const T = RNBX.templates.helpers, OP = RNBX.optimise, out = {};
    const V = (d, o, key, lo, hi) => { const v = OP.variables(d).find(q => q.obj === o.id && q.key === key); if (!v) throw new Error('no variable ' + o.type + ' ' + key); return lo == null ? v : Object.assign(v, { lo, hi }); };
    const pick = q => ({ before: q.before, after: q.after, vals: q.vars.map(v => v.value), room: q.vars.map(v => v.room), changed: q.vars.map(v => v.changed), limit: q.vars.map(v => v.atLimit), evals: q.evals, improved: q.improved, reached: q.reached, c0: q.cost0, c1: q.cost1 });
    const doc = (w = 160, h = 60) => { const d = T.base('nature-15', w, h, ''); d.style.scale = 10; d.style.gaussMag = 10; return d; };
    // 1 · Gaussian focus: waist 0.5 mm at 1064 nm, 200 mm before an f = 400 mm lens; slide the profiler to the waist
    { const d = doc(); d.style.beamModel = 'gaussian';
      const las = T.mk('laser', 10, 30, 0, { lambda: 1064, beamWidth: 1, divergence: 0, M2: 1 }), l = T.mk('lens', 50, 30, 0, { f: 400, model: 'thin' }), pr = T.mk('profiler', 100, 30, 0, {}); d.objects.push(las, l, pr);
      const s = RNBX.trace(d).segments, d1 = s[0].len * 10, json = JSON.stringify(d);
      const q = await OP.run(d, { goal: { id: 'spot', target: pr.id }, vars: [V(d, pr, 'x', -300, 400)] });
      const zR = Math.PI * 0.25 / 1064e-6, f = 400, k = (d1 - f) * (d1 - f) + zR * zR;
      out.focus = Object.assign(pick(q), { z: s[1].len * 10 + q.vars[0].value, zExp: f + f * f * (d1 - f) / k, wExp: 0.5 * f / Math.sqrt(k), untouched: JSON.stringify(d) === json }); }
    // 2 · Malus: half-wave plate and polariser as an attenuator; set to 3 of 10 mW, and to extinction
    { const d = doc(); const las = T.mk('laser', 10, 30, 0, { lambda: 633, power: 10, pol: 'lin', polAngle: 0 }), h = T.mk('hwp', 50, 30, 0, { angle: 0 }), p = T.mk('polarizer', 80, 30, 0, { angle: 0 }), pd = T.mk('pd', 120, 30, 0, {}); d.objects.push(las, h, p, pd);
      const v = () => [V(d, h, 'angle', 0, 45)];
      out.level = pick(await OP.run(d, { goal: { id: 'level', target: pd.id, value: 3 }, vars: v() })); out.levelExp = Math.acos(Math.sqrt(0.3)) / 2 * 180 / Math.PI;
      out.dark = pick(await OP.run(d, { goal: { id: 'dark', target: pd.id }, vars: v() }));
      out.darkAllowed = OP.allowed(OP.variables(d), { id: 'dark' }).filter(q => q.move).length;
      out.darkSug = OP.suggest(d, { id: 'dark', target: pd.id }).map(q => q.key); }
    // 3 · fibre: the coupling lens that matches the beam to the mode, f = πw·w_f/λ; and a coupler turned by 0.2°
    { const d = doc(); d.style.beamModel = 'gaussian';
      const las = T.mk('laser', 14, 12, 0, { lambda: 1550, power: 10, beamWidth: 1, divergence: 0 }), c1 = T.mk('coupler', 34, 12, 180, {}), c2 = T.mk('coupler', 62, 20, 0, {}), fb = T.link('fiber', c1, c2, { fiberType: 'smf', couple: 'mode', inLens: 1.5 }); d.objects.push(las, c1, c2, fb);
      const wf = RNBX.labcalc.fiberMode(8.2, 0.14, 1550).w * 1e-3; out.fExp = Math.PI * 0.5 * wf / 1.55e-3;
      out.fibre = pick(await OP.run(d, { goal: { id: 'couple', target: fb.id }, vars: [V(d, fb, 'inLens', 1, 60)] }));
      fb.props.inLens = out.fExp; c1.rot += 0.2;
      out.tilt = pick(await OP.run(d, { goal: { id: 'couple', target: fb.id }, vars: [V(d, c1, 'rot', -1, 1)] }));
      // offset factor exp(−(fθ)²/w²) at equal spots: 10 % loss at θ = w·√(−ln 0.9)/f
      out.roomExp = wf * Math.sqrt(-Math.log(0.9)) / out.fExp * 180 / Math.PI;
      out.targets = [OP.targets(d, 'couple').length, (fb.props.couple = 'fixed', OP.targets(d, 'couple').length)]; }
    // 4 · walking a beam: a laser that is off in place and angle, two mirrors, a camera the beam misses at first
    { const d = doc(180, 100); const las = T.mk('laser', 15, 20, 1.1, {}), m1 = T.mk('mirror', 60, 21, 134, {}), m2 = T.mk('mirror', 60, 70, -43, {}), cam = T.mk('camera', 165, 70, 0, { L: 6, H: 6 }); d.objects.push(las, m1, m2, cam);
      const json = JSON.stringify(d), vs = () => [V(d, m1, 'rot', -3, 3), V(d, m2, 'rot', -3, 3)];
      const q = await OP.run(d, { goal: { id: 'align', target: cam.id }, vars: vs() }), q2 = await OP.run(d, { goal: { id: 'align', target: cam.id }, vars: vs() });
      out.walk = pick(q); out.same = JSON.stringify(q.vars.map(v => v.value)) === JSON.stringify(q2.vars.map(v => v.value)); out.walkClean = json === JSON.stringify(d);
      OP.apply(d, q.vars, q.vars.map(v => v.value)); const t = RNBX.trace(d), i = t.hits[cam.id].img[0]; out.applied = { y: (i.o[1] - cam.y) * 10, a: Math.atan2(i.d[1], i.d[0]) };
      // from the optimum: nothing better, nothing moved
      const z = await OP.run(d, { goal: { id: 'align', target: cam.id }, vars: vs().map(v => Object.assign(v, { now: 0 })) }); out.again = [z.cost0, z.cost1]; }
    // 5 · one mirror 2.5° off: suggested parts recover the light; a part off the path is left alone; too small a range says so
    { const d = doc(180, 100); const las = T.mk('laser', 15, 20, 0, {}), m1 = T.mk('mirror', 60, 20, 137.5, {}), pd = T.mk('pd', 60, 85, 90, {}), idle = T.mk('mirror', 150, 90, 0, {}); d.objects.push(las, m1, pd, idle);
      const g = { id: 'power', target: pd.id }; out.sug = OP.suggest(d, g).map(v => [v.obj === m1.id, v.key]);
      out.find = pick(await OP.run(d, { goal: g, vars: OP.suggest(d, g) }));
      out.idle = pick(await OP.run(d, { goal: g, vars: [V(d, m1, 'rot', -5, 5), V(d, idle, 'rot', -5, 5)] }));
      out.short = pick(await OP.run(d, { goal: g, vars: [V(d, m1, 'rot', -0.2, 0.2)] }));
      out.err = await OP.run(d, { goal: g, vars: [] }).then(() => '', e => e.message); }
    // 5b · pump–probe with mirror M2 4° off: turn that mirror back, do not send the beam past the delay line
    { const d = RNBX.normalizeDocument(RNBX.templates.list.find(t => t.id === 'pumpprobe').build()), pd = d.objects.find(o => o.type === 'pd'), ms = d.objects.filter(o => o.type === 'mirror');
      const m = ms.find(q => { q.rot += 4; const lost = !RNBX.trace(d).hits[pd.id]; if (!lost) q.rot -= 4; return lost; });
      const g = { id: 'power', target: pd.id }, vs = OP.suggest(d, g), bs = d.objects.find(o => /^bs/.test(o.type)), wide = [V(d, bs, 'rot'), V(d, m, 'rot'), V(d, ms.find(q => q !== m), 'x')];
      const a = await OP.run(d, { goal: g, vars: vs }), b = await OP.run(d, { goal: g, vars: wide });
      out.path = { first: vs[0] && vs[0].obj === m.id && vs[0].key, a: a.vars.filter(v => v.changed).map(v => [v.obj === m.id, v.key, v.value]), b: b.vars.filter(v => v.changed).map(v => [v.obj === m.id, v.key, v.value]), dark: [a.before.unlit.n, a.after.unlit.n, b.after.unlit.n], P: [a.after.P, b.after.P] }; }
    // 6 · fringes: a Michelson's piezo to a dark and a bright fringe (λ/4 apart)
    { const d = RNBX.normalizeDocument(RNBX.templates.list.find(t => t.id === 'michelson').build()); const cam = d.objects.find(o => o.type === 'camera'), m = d.objects.filter(o => o.type === 'mirror')[0], lam = d.objects.find(o => o.type === 'laser').props.lambda;
      const v = () => [V(d, m, 'piezo', 0, lam / 2)];
      const a = await OP.run(d, { goal: { id: 'darkfringe', target: cam.id }, vars: v() }), b = await OP.run(d, { goal: { id: 'bright', target: cam.id }, vars: v() });
      out.fr = { dark: a.after.Pcoh, bright: b.after.Pcoh, P: a.after.P, step: Math.abs(a.vars[0].value - b.vars[0].value) / lam }; }
    // 7 · ray bundle through a real lens: the best screen is nearer than the paraxial focus and beats it
    { const d = RNBX.normalizeDocument(RNBX.templates.list.find(t => t.id === 'aberration').build()), sc = d.objects.find(o => o.type === 'screen'); const q = await OP.run(d, { goal: { id: 'spot', target: sc.id }, vars: [V(d, sc, 'x')] }); out.rays = pick(q); let best = Infinity; const x0 = sc.x, y0 = sc.y, a = (sc.rot || 0) * Math.PI / 180; for (let k = -200; k <= 200; k++) { sc.x = x0 + Math.cos(a) * k / 100; sc.y = y0 + Math.sin(a) * k / 100; const m = OP.measure(d, { id: 'spot', target: sc.id }); if (m.miss == null) best = Math.min(best, m.spot); } out.scan = best; }
    // every template: suggestions and a short run never fail and never make things worse
    out.tpl = [];
    for (const t of RNBX.templates.list) { const d = RNBX.normalizeDocument(t.build()); for (const o of OP.targets(d, 'power').slice(0, 1)) for (const id of ['power', 'align', 'spot']) { const g = { id, target: o.id }, vs = OP.suggest(d, g); if (vs.length) { const q = await OP.run(d, { goal: g, vars: vs, budget: 200 }); out.tpl.push([t.id, id, q.cost1 <= q.cost0, q.evals]); } } }
    // the dialog on a misaligned setup: suggest, run, apply, undo
    { const d = doc(180, 100); d.objects.push(T.mk('laser', 15, 20, 0, {}, 'Laser'), T.mk('mirror', 60, 20, 137.5, {}, 'M1'), T.mk('pd', 60, 85, 90, {}, 'PD')); RNBX.setDocument(RNBX.normalizeDocument(d)); await new Promise(r => setTimeout(r, 150));
      const m = RNBX.labtools.open('opt'), b = t => [...m.root.querySelectorAll('button')].find(x => x.textContent === t); out.ui = { goals: m.root.querySelectorAll('select')[0].options.length, text: m.root.innerText, off: b('Apply to the figure').disabled };
      b('Optimise').click(); await new Promise(r => { const t0 = Date.now(), iv = setInterval(() => { if (!b('Apply to the figure').disabled || Date.now() - t0 > 20000) { clearInterval(iv); r(); } }, 40); }); await new Promise(r => setTimeout(r, 60));
      out.ui.done = m.root.innerText; out.ui.imgs = m.root.querySelectorAll('.lt-pair img').length;
      const rot = RNBX.state.doc.objects[1].rot; b('Apply to the figure').click(); await new Promise(r => setTimeout(r, 100)); const pd = RNBX.state.doc.objects[2];
      out.ui.P = (RNBX.trace(RNBX.state.doc).hits[pd.id] || {}).P; out.ui.closed = !document.contains(m.root); out.ui.moved = RNBX.state.doc.objects[1].rot !== rot; RNBX.history.undo(); out.ui.undone = RNBX.state.doc.objects[1].rot === rot; }
    RNBX.setDocument(T.base('nature-15', 60, 30, '')); { const m = RNBX.labtools.open('opt'); out.empty = m.root.innerText; m.close(); }
    return out;
  });
  H.near('Gaussian focus: the waist distance behind the lens (closed form)', r.focus.z, r.focus.zExp, 0.05);
  H.near('… and the waist radius', r.focus.after.spot, r.focus.wExp, 1e-5);
  H.check('… the document given is not changed', r.focus.untouched && r.walkClean);
  H.near('attenuator: half-wave plate angle for 30 % (Malus)', r.level.vals[0], r.levelExp, 1e-3);
  H.near('… 3 mW on the detector', r.level.after.P, 3, 1e-4);
  H.near('extinction: half-wave plate at 45°', r.dark.vals[0], 45, 0.6);
  H.check('… leaves no light, and moving parts are not offered for extinction', r.dark.after.P < 1e-2 && r.darkAllowed === 0 && r.darkSug.includes('angle'), [r.dark.after.P, r.darkAllowed, r.darkSug]);
  H.near('fibre: coupling lens f = πw·w_f/λ', r.fibre.vals[0], r.fExp, 0.01 * r.fExp);
  H.check('… couples > 99 %', r.fibre.after.eta > 0.99 && r.fibre.before.eta < 0.7, [r.fibre.before.eta, r.fibre.after.eta]);
  H.near('… a coupler turned by 0.2° is turned back', r.tilt.vals[0], -0.2, 1e-3);
  H.near('… room for error: 10 % loss angle (closed form)', r.tilt.room[0][0], r.roomExp, 0.05 * r.roomExp);
  H.check('… only fibres with calculated coupling are targets', r.targets[0] === 1 && r.targets[1] === 0, r.targets);
  H.check('two-mirror walk: beam missed the camera, ends centred and square', r.walk.before.miss > 0 && r.walk.after.yRms < 1e-3 && r.walk.after.angleRms < 1e-4, [r.walk.before.miss, r.walk.after.yRms, r.walk.after.angleRms, r.walk.evals]);
  H.check('… also when the values are applied to the figure', Math.abs(r.applied.y) < 1e-3 && Math.abs(r.applied.a) < 1e-5, r.applied);
  H.check('… the same run gives the same answer; from the optimum it does not get worse', r.same && r.again[1] <= r.again[0], r.again);
  H.check('a lost beam: the steering mirror is suggested and the light is found again', r.sug.length > 0 && r.sug.some(s => s[0] && s[1] === 'rot') && r.find.before.P === 0 && r.find.after.P > 0 && r.find.reached, [r.sug, r.find.after.P]);
  H.check('… a part that does not matter is left alone', r.idle.changed[0] && !r.idle.changed[1], r.idle.vals);
  H.near('… the mirror is turned back by 2.5°', r.idle.vals[0], -2.5, 0.02);
  H.check('… too small a range: closer, not reached, and flagged at its limit', r.short.improved && !r.short.reached && r.short.limit[0], r.short);
  H.check('… no variables is a clear message', /at least one/.test(r.err), r.err);
  H.check('pump–probe, mirror 4° off: that mirror is suggested first and is the only thing turned back', r.path.first === 'rot' && [r.path.a, r.path.b].every(q => q.length === 1 && q[0][0] && q[0][1] === 'rot' && Math.abs(q[0][2] + 4) < 0.6), r.path);
  H.check('… the beam takes the whole path again, not a shortcut past the delay line', r.path.dark[0] > 0 && r.path.dark[1] === 0 && r.path.dark[2] === 0 && r.path.P[0] > 0, r.path.dark);
  H.check('Michelson: dark fringe 0, bright fringe all the light, λ/4 of mirror travel apart', r.fr.dark < 1e-4 * r.fr.bright && Math.abs(r.fr.step - 0.25) < 2e-3, r.fr);
  H.check('ray bundle: best focus matches a brute-force scan', r.rays.after.spot <= r.scan * 1.0001 && r.rays.after.spot < r.rays.before.spot, [r.rays.before.spot, r.rays.after.spot, r.scan]);
  H.check('all templates: suggestions run and never make the goal worse', r.tpl.length > 20 && r.tpl.every(t => t[2]), r.tpl.filter(t => !t[2]).concat([[r.tpl.length]]));
  H.check('dialog: goals, suggested adjustments, Apply waits for a result', r.ui.goals >= 8 && /M1: turn/.test(r.ui.text) && r.ui.off, [r.ui.goals, r.ui.text.slice(0, 300)]);
  H.check('… shows before and after with pictures', /Before/.test(r.ui.done) && /After/.test(r.ui.done) && r.ui.imgs === 2, r.ui.done.slice(-500));
  H.check('… Apply puts light on the detector, closes, and undoes in one step', r.ui.P > 0 && r.ui.closed && r.ui.moved && r.ui.undone, [r.ui.P, r.ui.closed, r.ui.moved, r.ui.undone]);
  H.check('… an empty figure explains what is needed', /Add a light source and a detector/.test(r.empty));
  H.check('no errors', page.errors.length === 0, page.errors);
  await page.close();
};
