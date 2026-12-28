/* ═══════════════════════════════════════════════════════════
   RNBeamX — io/templates.js
   Ready-made setups. Each is an ordinary document: the beams
   are traced live, so every template is also a working optical
   model you can edit.

   Mirror orientation for a 90° turn from direction din to dout:
   rot = angle(din − dout)  (the body sits behind the face).
═══════════════════════════════════════════════════════════ */
(function () {
'use strict';
const RNBX = window.RNBX, U = RNBX.util, V0 = U.v, lib = RNBX.lib;
const T = RNBX.templates = { list: [] };

const ang = (din, dout) => U.round(U.v.angle([din[0] - dout[0], din[1] - dout[1]]), 3);
const R = [1, 0], L = [-1, 0], UP = [0, -1], DN = [0, 1];

function mk(type, x, y, rot, props, label, lab, extra) {
  const def = lib.get(type);
  const lp = lab || def.labelPos || [0, 7];
  const o = { id: U.uid(), type, x, y, rot: rot || 0, scale: 1, props: Object.assign(U.deepClone(def.defaults), props || {}) };
  if (!def.annotation && !def.connection) o.label = { text: label || '', dx: lp[0], dy: lp[1], show: !!label };
  return Object.assign(o, extra || {});
}
function base(preset, w, h, title, style) {
  const d = RNBX.newDocument(preset);
  d.page.width = w; d.page.height = h; d.meta.title = title;
  Object.assign(d.style, style || {});
  return d;
}
const link = (type, a, b, props) => mk(type, 0, 0, 0, Object.assign({ from: a.id, to: b.id }, props || {}));

/* ---------- Michelson interferometer ---------- */
T.list.push({
  id: 'michelson', name: 'Michelson interferometer', desc: 'He–Ne laser, cube splitter, scanning mirror, fringe camera',
  build() {
    const d = base('nature-15', 120, 74, 'Michelson interferometer');
    const laser = mk('laser', 20, 42, 0, { lambda: 632.8, L: 20, H: 5.5 }, 'He–Ne laser\n632.8 nm', [0, 7.5]);
    const bs = mk('bscube', 60, 42, 0, {}, 'BS', [-6.5, 6]);
    const m1 = mk('mirror', 60, 14, ang(UP, DN), {}, 'M1', [7, 0]);
    const m2 = mk('mirror', 96, 42, ang(R, L), {}, 'M2', [0, -9]);
    const st = mk('stage', 99, 42, 0, { L: 9, W: 13 });
    const lens = mk('lens', 60, 54, 90, { f: 70 }, 'L', [7, 0]);
    const cam = mk('camera', 60, 66, 90, { L: 9, H: 8 }, 'Camera', [10, 0]);
    const txt = mk('text', 104, 54, 0, { text: 'scan', size: 6, color: '#555555', italic: true });
    d.objects.push(st, laser, bs, m1, m2, lens, cam, txt);
    return d;
  },
});

/* ---------- Mach–Zehnder ---------- */
T.list.push({
  id: 'mzi', name: 'Mach–Zehnder interferometer', desc: 'Two balanced outputs, sample in one arm',
  build() {
    const d = base('nature-2', 183, 72, 'Mach–Zehnder interferometer', { beamArrows: true });
    const laser = mk('laser', 22, 52, 0, { lambda: 532 }, 'Laser 532 nm', [0, 7]);
    const bs1 = mk('bscube', 62, 52, 0, {}, 'BS1', [0, 7]);
    const ma = mk('mirror', 62, 20, ang(UP, R), {}, 'M1', [-7, -3]);
    const mb = mk('mirror', 130, 52, ang(R, UP), {}, 'M2', [5, 6]);
    const smp = mk('sample', 96, 20, 0, { look: 'cuvette', w: 6, h: 6, T: 1, spot: '#9ad1d4' }, 'Sample', [0, 7]);
    const bs2 = mk('bscube', 130, 20, 0, {}, 'BS2', [-7, -5]);
    const pd1 = mk('pd', 160, 20, 0, {}, 'PD1', [0, 6]);
    const pd2 = mk('pd', 130, 6, -90, {}, 'PD2', [7, 0]);
    const pnl = mk('panel', 4, 7, 0, { text: 'a' });
    d.objects.push(laser, bs1, ma, mb, smp, bs2, pd1, pd2, pnl);
    return d;
  },
});

/* ---------- Confocal Raman / SERS microscope ---------- */
T.list.push({
  id: 'raman', name: 'Confocal Raman / SERS microscope', desc: 'Epi-detection, dichroic, fibre-coupled spectrometer, zoom inset',
  build() {
    const d = base('nature-2', 183, 100, 'Confocal Raman microscope', { polarization: false });
    const laser = mk('laser', 22, 72, 0, { lambda: 532, power: 20 }, 'Laser\n532 nm', [0, 8.5]);
    const bp = mk('filter', 44, 72, 0, { mode: 'bandpass', center: 532, width: 4 }, 'BP', [0, 7]);
    const hwp = mk('hwp', 56, 72, 0, { angle: 0 }, 'λ/2', [0, 7]);
    const dm = mk('dichroic', 95, 72, ang(R, UP), { edge: 550, mode: 'longpass' }, 'DM', [8, 2]);
    const obj = mk('objective', 95, 42, -90, { fd: 3, mag: '50×' }, 'Objective\n50×, NA 0.75', [15, 0]);
    obj.label.dx3 = 16; obj.label.dy3 = 6;
    const smp = mk('sample', 95, 33.8, -90, { look: 'chip', w: 1.4, h: 12, T: 0, emit: true, emitLambda: 575, emitFrac: 0.6 }, 'SERS substrate', [-17, 0]);
    const m2 = mk('mirror', 95, 90, ang(DN, R), {}, 'M', [-6, 2]);
    const lp = mk('filter', 110, 90, 0, { mode: 'longpass', edge: 545 }, 'LP', [0, -6.5]);
    const l3 = mk('lens', 123, 90, 0, { f: 140 }, 'L', [0, -6.5]);
    const fc1 = mk('coupler', 140.5, 90, 180, {}, 'FC', [0, 5]);
    const fc2 = mk('coupler', 140, 58, 0, {}, '', null);
    const spec = mk('spectrometer', 159, 58, 0, { L: 20, H: 11 }, 'Spectrometer', [0, -8.5]);
    const pc = mk('instrument', 159, 80, 0, { text: 'PC', icon: 'computer', w: 13, h: 10 });
    const fib = link('fiber', fc1, fc2, { bend: 0.55 });
    const w1 = link('wire', spec, pc, { route: 'straight' });
    const inset = mk('inset', 95, 34, 0, { r: 3.2, dx: -42, dy: -12, R: 13 });
    const pa = mk('panel', 4, 7, 0, { text: 'a' });
    const t1 = mk('text', 100, 56, 0, { text: 'Raman signal', size: 6, color: '#8a7a00', italic: true, anchor: 'start' });
    d.objects.push(laser, bp, hwp, dm, obj, smp, m2, lp, l3, fc1, fc2, spec, pc, fib, w1, inset, pa, t1);
    return d;
  },
});

/* ---------- Pump–probe ---------- */
T.list.push({
  id: 'pumpprobe', name: 'Pump–probe with delay line', desc: 'fs laser, SHG pump, retroreflector delay (animated), lock-in',
  build() {
    const d = base('nature-2', 183, 98, 'Pump–probe spectroscopy');
    const laser = mk('laser', 20, 22, 0, { lambda: 800, pulsed: true, text: 'fs', L: 18 }, 'Ti:sapphire\n800 nm, 100 fs', [0, 8]);
    const bs = mk('bscube', 48, 22, 90, { R: 0.3 }, 'BS', [0, -6.5]);
    const shg = mk('crystal', 66, 22, 0, { eff: 0.45 }, 'BBO', [0, -6]);
    const sp = mk('filter', 79, 22, 0, { mode: 'shortpass', edge: 600 }, 'SP', [0, -6]);
    const ch = mk('chopper', 100, 22, 0, { r: 4.5 }, 'Chopper', [0, 7]);
    const m1 = mk('mirror', 150, 22, ang(R, DN), {}, 'M1', [6, -4]);
    const l1 = mk('lens', 150, 58, 90, { f: 220 }, 'L1', [7, 0]);
    const m2 = mk('mirror', 48, 52, ang(DN, R), {}, 'M2', [-7, 2]);
    const retro = mk('retro', 100, 56, 0, {}, 'RR', [3, -10.5]);
    const stage = mk('stage', 103, 56, 0, { L: 16, W: 15 });
    const m3 = mk('mirror', 72, 60, ang(L, DN), {}, 'M3', [-7, 0]);
    const m4 = mk('mirror', 72, 80, ang(DN, R), {}, 'M4', [-7, 2]);
    const l2 = mk('lens', 128, 80, 0, { f: 220 }, 'L2', [0, 7]);
    const smp = mk('sample', 150, 80, 45, { look: 'slide', T: 1, w: 1, h: 9 }, 'Sample', [8, -5]);
    const pd = mk('pd', 172, 80, 0, {}, 'PD', [0, 6]);
    const bd = mk('beamdump', 150, 93, 90, {});
    const lock = mk('instrument', 172, 45, 0, { text: 'Lock-in', icon: 'meter', w: 15, h: 9 });
    const w1 = link('wire', pd, lock, { route: 'straight' });
    const w2 = link('wire', ch, lock, { route: 'vh', dashed: true });
    const tlab = mk('text', 103, 68, 0, { text: 'delay τ', size: 6.5, italic: true, color: '#333333' });
    const tp = mk('text', 125, 16, 0, { text: 'pump 400 nm', size: 6, color: '#6236d8', italic: true });
    const tq = mk('text', 112, 86, 0, { text: 'probe 800 nm', size: 6, color: '#82001a', italic: true });
    d.objects.push(stage, laser, bs, shg, sp, ch, m1, l1, m2, retro, m3, m4, l2, smp, pd, bd, lock, w1, w2, tlab, tp, tq);
    d.animation.duration = 6;
    d.animation.tracks[retro.id] = [{ t: 0, ease: 'inout', x: 100, y: 56, rot: 0, scale: 1, opacity: 1, props: U.deepClone(retro.props) }, { t: 3, ease: 'inout', x: 116, y: 56, rot: 0, scale: 1, opacity: 1, props: U.deepClone(retro.props) }, { t: 6, ease: 'inout', x: 100, y: 56, rot: 0, scale: 1, opacity: 1, props: U.deepClone(retro.props) }];
    d.animation.tracks[stage.id] = [{ t: 0, ease: 'inout', x: 103, y: 56, rot: 0, scale: 1, opacity: 1, props: U.deepClone(stage.props) }, { t: 3, ease: 'inout', x: 119, y: 56, rot: 0, scale: 1, opacity: 1, props: U.deepClone(stage.props) }, { t: 6, ease: 'inout', x: 103, y: 56, rot: 0, scale: 1, opacity: 1, props: U.deepClone(stage.props) }];
    return d;
  },
});

/* ---------- Polarisation analysis (animated) ---------- */
T.list.push({
  id: 'polarization', name: 'Polarisation splitting (animated)', desc: 'Rotating λ/2 plate before a PBS; live polarisation marks',
  build() {
    const d = base('nature-1', 89, 58, 'Polarisation control', { polarization: true });
    const laser = mk('laser', 14, 40, 0, { lambda: 633, pol: 'H', L: 15 }, 'Laser', [0, 6]);
    const hwp = mk('hwp', 37, 40, 0, { angle: 0 }, 'λ/2 ({angle}°)', [0, 7]);
    const pbs = mk('pbs', 56, 40, 0, {}, 'PBS', [-7, 6]);
    const pd1 = mk('pd', 78, 40, 0, {}, 'PD1 (p)', [0, 6]);
    const pd2 = mk('pd', 56, 12, -90, {}, 'PD2 (s)', [10, 0]);
    d.objects.push(laser, hwp, pbs, pd1, pd2);
    d.animation.duration = 6;
    const k = a => ({ x: 37, y: 40, rot: 0, scale: 1, opacity: 1, props: Object.assign(U.deepClone(hwp.props), { angle: a }) });
    d.animation.tracks[hwp.id] = [Object.assign({ t: 0, ease: 'inout' }, k(0)), Object.assign({ t: 3, ease: 'inout' }, k(45)), Object.assign({ t: 6, ease: 'inout' }, k(0))];
    return d;
  },
});

/* ---------- Grating spectrometer ---------- */
T.list.push({
  id: 'spectro', name: 'Grating spectrometer', desc: 'White light dispersed by a 600 l/mm grating onto a camera',
  build() {
    const d = base('nature-15', 120, 72, 'Grating spectrometer');
    const lamp = mk('lamp', 16, 30, 0, { count: 7, beamWidth: 1.4 }, 'White light', [0, 7.5]);
    const slit = mk('iris', 34, 30, 0, { r: 0.9, d: 8 }, 'Slit', [0, 7]);
    const g = mk('grating', 50, 30, 0, { transmit: true, t: 0.8, G: 600, orders: '0,1', eff0: 0.12 }, 'Grating\n600 l/mm', [0, -9]);
    const th = U.deg(Math.asin(0.55 * 0.6));
    const cx = (r) => 50 + r * Math.cos(U.rad(th)), cy = (r) => 30 + r * Math.sin(U.rad(th));
    const lens = mk('lens', cx(30), cy(30), th, { f: 250, d: 12 }, 'L (f = 250 mm)', [-2, 10]);
    const cam = mk('camera', cx(60), cy(60), th, { L: 10, H: 13 }, 'Camera', [0, 10.5]);
    const bd = mk('beamdump', 86, 30, 0, {});
    const tz = mk('text', 74, 26.5, 0, { text: '0th order', size: 5.5, color: '#666666', italic: true });
    d.objects.push(lamp, slit, g, lens, cam, bd, tz);
    return d;
  },
});

/* ---------- Beam expander / spatial filter ---------- */
T.list.push({
  id: 'expander', name: 'Spatial filter & beam expander', desc: 'Keplerian telescope with a pinhole at the common focus',
  build() {
    const d = base('nature-1', 89, 42, 'Spatial filter');
    const laser = mk('laser', 12, 20, 0, { lambda: 488, L: 14, H: 5 }, 'Laser 488 nm', [0, 7]);
    const l1 = mk('lens', 30, 20, 0, { f: 50, d: 6 }, 'L1 (f = {f} mm)', [0, -6.5]);
    const ph = mk('iris', 35, 20, 0, { r: 0.25, d: 7 }, 'Pinhole', [0, 7]);
    const l2 = mk('lens', 50, 20, 0, { f: 150, d: 9 }, 'L2 (f = {f} mm)', [0, -8]);
    const scr = mk('screen', 80, 20, 0, { d: 12 }, 'Screen', [0, 9]);
    const dim = mk('arrow', 30, 31, 0, { dx: 20, dy: 0, head: 'both', headSize: 1.1, width: 0.4, color: '#555555' });
    const dt = mk('text', 40, 34.5, 0, { text: 'f_1 + f_2', size: 6, italic: true, color: '#555555' });
    d.objects.push(laser, l1, ph, l2, scr, dim, dt);
    return d;
  },
});

/* ---------- Microscope tower (vertical beam path) ---------- */
T.list.push({
  id: 'tower', name: 'Upright Raman microscope (vertical path)', desc: 'Fold mirror sends the beam up to an objective and sample above the table',
  build() {
    const d = base('nature-2', 183, 92, 'Upright Raman microscope', { mode: '3d' });
    Object.assign(d.view3d, { yaw: -32, pitch: 30, zoom: 1.05, beamHeight: 6 });
    const laser = mk('laser', 22, 58, 0, { lambda: 532, power: 20 }, 'Laser 532 nm', [0, 7]);
    const bp = mk('filter', 42, 58, 0, { mode: 'bandpass', center: 532, width: 4 }, 'BP', [0, 7]);
    const dm = mk('dichroic', 78, 58, 45, { edge: 550, mode: 'shortpass' }, 'DM', [8, -3]);
    const fold = mk('vfold', 120, 58, 180, { dir: 'up' }, 'FM', [-7, 5]);
    const obj = mk('objective', 120, 58, 0, { fd: 3, mag: '100×' }, 'Objective 100×', [14, -4], { axis: 'up', z: 16 });
    const smp = mk('sample', 120, 58, 0, { look: 'chip', w: 1.4, h: 12, T: 0, emit: true, emitLambda: 575, emitFrac: 0.6 }, 'Sample', [12, -9], { axis: 'up', z: 16 + 4.5 + 3 + 0.7 });
    const lp = mk('filter', 78, 70, 90, { mode: 'longpass', edge: 545 }, 'LP', [7, 0]);
    const spec = mk('spectrometer', 78, 82, 90, { L: 12, H: 9 }, 'Spectrometer', [18, 0]);
    const note = mk('text', 120, 80, 0, { text: 'objective and sample stacked above the fold mirror\n(z = 16–24 mm, optical axis vertical)', size: 5.5, color: '#555555', italic: true });
    d.objects.push(laser, bp, dm, fold, obj, smp, lp, spec, note);
    return d;
  },
});

/* ---------- Michelson with live fringes (interference) ---------- */
T.list.push({
  id: 'fringes', name: 'Michelson with live fringes (animated)', desc: 'Piezo-driven mirror; the fringe panel follows the computed phase',
  build() {
    const d = base('nature-15', 120, 74, 'Michelson interferometer with fringes');
    const laser = mk('laser', 18, 42, 0, { lambda: 632.8, L: 18, H: 5.5 }, 'He–Ne 632.8 nm', [0, 7]);
    const bs = mk('bscube', 55, 42, 0, {}, 'BS', [-6.5, 6]);
    const m1 = mk('mirror', 55, 14, ang(UP, DN), {}, 'M1', [7, 0]);
    const m2 = mk('mirror', 84, 42, ang(R, L), { piezo: 0 }, 'M2 (piezo)', [0, -8]);
    const cam = mk('camera', 55, 64, 90, { L: 9, H: 8 }, 'Camera', [-11, 0]);
    const fr = mk('fringes', 95, 62, 0, { detector: cam.id, size: 16, density: 4 });
    const t = mk('text', 95, 50.5, 0, { text: 'camera image', size: 6, color: '#555555', italic: true });
    d.objects.push(laser, bs, m1, m2, cam, fr, t);
    d.animation.duration = 4;
    const k = (tt, nm) => ({ t: tt, ease: 'linear', x: m2.x, y: m2.y, rot: m2.rot, scale: 1, opacity: 1, props: Object.assign(U.deepClone(m2.props), { piezo: nm }) });
    d.animation.tracks[m2.id] = [k(0, 0), k(4, 632.8)];
    return d;
  },
});

/* ---------- Gaussian beam focusing ---------- */
T.list.push({
  id: 'gaussian', name: 'Gaussian beam telescope', desc: 'True waists and Rayleigh ranges (Gaussian model), labelled foci',
  build() {
    const d = base('nature-15', 120, 46, 'Gaussian beam telescope', { beamModel: 'gaussian', waistLabels: true, gaussMag: 10 });
    const laser = mk('laser', 14, 22, 0, { lambda: 1064, beamWidth: 1.6, L: 16, M2: 1.1 }, 'Laser 1064 nm, M² = 1.1', [0, 7.5]);
    const l1 = mk('lens', 34, 22, 0, { f: 200, d: 8 }, 'L1 (f = {f} mm)', [0, 7.5]);
    const l2 = mk('lens', 64, 22, 0, { f: 100, d: 8 }, 'L2 (f = {f} mm)', [0, 7.5]);
    const prof = mk('profiler', 104, 22, 0, {}, 'Beam profiler', [0, 7.5]);
    d.objects.push(laser, l1, l2, prof);
    return d;
  },
});

/* ---------- Ring resonator (integrated photonics) ---------- */
T.list.push({
  id: 'ring', name: 'Microring resonator scan (animated)', desc: 'Tunable laser through an add–drop ring; through and drop ports',
  build() {
    const d = base('nature-15', 120, 56, 'Microring resonator');
    const laser = mk('laser', 16, 25, 0, { lambda: 1550, L: 16, power: 1 }, 'Tunable laser\n1550 nm', [0, 8]);
    const chip = mk('ringchip', 60, 25 + 0.22 * 9, 0, { w: 18, h: 9, drop: true, kappa: 0.08, loss: 0.99, lam0: 1550, fsr: 4, detune: 0 }, 'Si₃N₄ microring', [0, -8.5]);
    const pd1 = mk('pd', 94, 25, 0, {}, 'PD (through)', [0, 6]);
    const yDrop = chip.y + (-0.22 * 9 + 2 * Math.min(0.22 * 9, 18 * 0.14) + 0.7);
    const m = mk('mirror', 38, yDrop, ang(L, DN), {}, 'M', [-6, 0]);
    const pd2 = mk('pd', 38, 46, 90, {}, 'PD (drop)', [11, 0]);
    d.objects.push(laser, chip, pd1, m, pd2);
    d.animation.duration = 6;
    const k = (tt, det) => ({ t: tt, ease: 'linear', x: chip.x, y: chip.y, rot: 0, scale: 1, opacity: 1, props: Object.assign(U.deepClone(chip.props), { detune: det }) });
    d.animation.tracks[chip.id] = [k(0, -0.5), k(6, 0.5)];
    return d;
  },
});

/* ---------- Device sketch: metasurface absorber ---------- */
T.list.push({
  id: 'absorber', name: 'Device sketch · coated grating (building blocks)', desc: 'Substrate, grating ridges and three conformal coatings stacked block by block, with a layer key',
  build() {
    const d = base('nature-2', 150, 76, 'Coated grating stack', { polarization: false });
    const sub = mk('nslab', 58, 60, 0, { W: 56, D: 28, t: 6, color: '#d9ead3', name: 'Polymer', mat: 'PDMS', label: true });
    const grat = mk('nridges', 0, 0, 0, { profile: 'square', period: 8, duty: 0.5, amp: 2.4, color: '#d9ead3', name: 'Grating', mat: 'PDMS', periodNm: 800, heightNm: 100, on: sub.id });
    const m1 = mk('ncoat', 0, 0, 0, { t: 0.8, color: '#b3bac4', name: 'Metal', mat: 'Ag', nm: 100, on: grat.id });
    const di = mk('ncoat', 0, 0, 0, { t: 0.9, color: '#e8a13a', name: 'Dielectric', mat: 'Al2O3', nm: 50, sheen: false, on: m1.id });
    const m2 = mk('ncoat', 0, 0, 0, { t: 0.6, color: '#b3bac4', name: 'Metal', mat: 'Ag', nm: 20, on: di.id });
    const key = mk('layerkey', 112, 30, 0, { rows: [{ name: 'Polymer', color: '#d9ead3', tag: '' }, { name: 'Metal', color: '#b3bac4', tag: 'M₁' }, { name: 'Dielectric', color: '#e8a13a', tag: 'I' }, { name: 'Metal', color: '#b3bac4', tag: 'M₂' }] });
    const inc = mk('arrow', 20, 16, 0, { dx: 24, dy: 22, width: 1.3, headSize: 2.2, color: '#d9822b', label: 'Incident light', labelSize: 6.5 });
    const th = mk('angle', 45, 39, 0, { r: 6, a1: -90, a2: -138, label: 'θ', refLen: 14 });
    const pa = mk('panel', 4, 7, 0, { text: 'a' });
    d.objects.push(sub, grat, m1, di, m2, key, inc, th, pa);
    lib.stackRelayout(d);
    return d;
  },
});

/* ---------- Instrument sketch: FTIR beam path (ribbon beams) ---------- */
T.list.push({
  id: 'ftir', name: 'FTIR beam path (ribbon beams)', desc: 'Source → Michelson box → flat, cylindrical and parabolic mirrors → detector',
  build() {
    const d = base('nature-2', 150, 80, 'FTIR beam path', { beamStyle: 'ribbon', ribbonWidth: 3.6, beamArrows: true, polarization: false });
    const src = mk('lamp', 14, 18, 0, { lmin: 470, lmax: 500, count: 3 }, 'Source', [0, 7]);
    const mod = mk('module', 46, 18, 0, { title: 'Michelson\ninterferometer', inside: 'michelson', L: 26, H: 18, color: '#ffffff' });
    const m1 = mk('mirror', 82, 18, ang(R, DN), { d: 10 }, 'Flat mirror', [9, -4]);
    const cm = mk('cmirror', 82, 52, ang(DN, R), { d: 12, t: 1.8, f: 2000 }, 'Cylindrical mirror', [-12, 6]);
    const pm = mk('oap', 122, 52, ang(R, UP), { d: 16, f: 4000 }, 'Parabolic mirror', [4, 13]);
    const det = mk('pd', 122, 20, -90, {}, 'Detector (MCT)', [10, -2]);
    const pa = mk('panel', 4, 7, 0, { text: 'b' });
    d.objects.push(src, mod, m1, cm, pm, det, pa);
    RNBX.labels.arrange2D(d);
    return d;
  },
});

/* ---------- SPR sensor (Kretschmann) ---------- */
T.list.push({
  id: 'spr', name: 'SPR sensor (Kretschmann prism)', desc: 'Halogen lamp, polariser, inverted prism with a gold sensor chip, fibre to spectrometer, calculated SPR dip',
  build() {
    const d = base('nature-2', 160, 150, 'SPR sensor setup', { polarization: true });
    const a = -32, dir = [Math.cos(U.rad(a)), Math.sin(U.rad(a))];   // meets the chip near 52°: dip inside the lamp band
    const at = (p0, t) => [U.round(p0[0] + dir[0] * t, 2), U.round(p0[1] + dir[1] * t, 2)];
    const p0 = [16, 76];
    const lamp = mk('lamp', p0[0], p0[1], a, { lmin: 560, lmax: 900, count: 15 }, 'Lamp', [0, 8]);
    const l1 = mk('lens', ...at(p0, 14), a, { f: 400 }, 'Fibre lens', [-3, 8]);
    const ap = mk('iris', ...at(p0, 26), a, { r: 1 }, 'Aperture', [-3, 8]);
    const pol = mk('polarizer', ...at(p0, 38), a, { angle: 0 }, 'Polariser', [-3, 8]);
    const prism = mk('prism', 74, 40, 0, { s: 20, apex: 90, inverted: true, chip: true, mat: 'SF11' }, 'Prism', [0, 13]);
    const an = mk('text', 74, 31, 0, { text: 'Analyte (water)', size: 6.5, color: '#3d6f8f', anchor: 'middle', italic: true });
    d.objects.push(lamp, l1, ap, pol, prism, an);
    // the exit beam leaves the prism heading down-right: place the collection optics on it
    const tr = RNBX.trace(d), last = tr.segments.filter(s => !s.ghost && s.b[0] > 82).sort((x, y) => y.len - x.len)[0];
    const e = last ? last.a : [90, 45], ed = last ? U.v.norm(U.v.sub(last.b, last.a)) : [0.8, 0.6], er = U.round(U.deg(Math.atan2(ed[1], ed[0])), 2);
    const q = t => [U.round(e[0] + ed[0] * t, 2), U.round(e[1] + ed[1] * t, 2)];
    const obj = mk('objective', ...q(10), er, {}, 'Objective', [9, -5]);
    const fc1 = mk('coupler', ...q(22), er + 180, {}, 'Fibre', [9, -4]);
    const fc2 = mk('coupler', 112, 84, 0, {}, '', null);
    const spec = mk('spectrometer', 132, 84, 0, { L: 18, H: 9 }, 'Spectrometer', [0, -7.5]);
    const pc = mk('instrument', 138, 62, 0, { text: 'PC', icon: 'computer', w: 13, h: 10 });
    const fib = link('fiber', fc1, fc2, { bend: 0.4 });
    const usb = link('wire', spec, pc, { route: 'straight' });
    const pa = mk('panel', 4, 7, 0, { text: 'c' });
    // spectral SPR, as with a halogen lamp and spectrometer: calculate R(λ) at the
    // angle the traced beam actually meets the chip, and show it as panel d
    const tr2 = RNBX.trace(d), baseY = prism.y - prism.props.s * Math.cos(U.rad(prism.props.apex / 2)) / 3;
    const hitBase = tr2.segments.find(sg => !sg.ghost && Math.abs(sg.b[1] - baseY) < 0.05);
    const th = hitBase ? U.round(U.deg(Math.acos(Math.abs(hitBase.b[1] - hitBase.a[1]) / V0.dist(hitBase.a, hitBase.b))), 2) : 50;
    prism.props.calc = { scan: 'wl', lmin: 500, lmax: 1000, angle: th, pol: 'p', show: 'R', points: 401, unit: 'nm', amin: 40, amax: 80, lambda: 633 };
    const plot = mk('plot', 80, 123, 0, { w: 110, h: 46, link: prism.id, linkAuto: true, legend: false });
    const pe = mk('panel', 25, 97, 0, { text: 'd' });
    const note = mk('text', 82, 97.5, 0, { text: `p-polarised, θ = ${U.fmt(th, 1)}° at the chip (calculated)`, size: 6, color: '#555b66', anchor: 'middle' });
    d.objects.push(obj, fc1, fc2, spec, pc, fib, usb, pa, plot, pe, note);
    RNBX.labels.arrange2D(d);
    return d;
  },
});

/* ---------- Graphical abstract: SHG in 3D ---------- */
T.list.push({
  id: 'ga-shg', name: 'Graphical abstract · SHG in 3D', desc: 'Dark 3D table, glowing beams, orbiting camera animation',
  build() {
    const d = base('ga-els', 112.4, 44.96, 'Frequency doubling graphical abstract', { mode: '3d', beamGlow: true, fontSizePt: 6, polarization: false });
    d.page.background = 'dark';
    Object.assign(d.view3d, { yaw: -24, pitch: 30, zoom: 1.12, panY: 2.5, beamHeight: 5, tableColor: '#232733', tableFinish: 'custom' });
    const laser = mk('laser', 14, 26, 0, { lambda: 1064, pulsed: false, L: 16, H: 6, text: '' }, 'Nd:YAG 1064 nm', [0, 7]);
    const l1 = mk('lens', 36, 26, 0, { f: 150 }, 'L1', [0, 7]);
    const nc = mk('crystal', 51, 26, 0, { eff: 0.5, L: 4.5, H: 4.5 }, 'BBO', [0, 7]);
    const l2 = mk('lens', 66, 26, 0, { f: 150 }, 'L2', [0, 7]);
    const dm = mk('dichroic', 80, 26, 45, { mode: 'shortpass', edge: 800 }, 'DM', [0, 7]);
    const bd = mk('beamdump', 80, 9, -90, { s: 4 });
    const cam = mk('camera', 101, 26, 0, { L: 9, H: 8 }, 'Camera', [0, 7]);
    const title = mk('text', 4, 6, 0, { text: 'Second-harmonic generation', size: 10, bold: true, color: '#ffffff', anchor: 'start' });
    const sub = mk('text', 4, 11.2, 0, { text: 'ω + ω → 2ω   ·   1064 nm → 532 nm', size: 6.5, color: '#b9c3d6', anchor: 'start' });
    d.objects.push(laser, l1, nc, l2, dm, bd, cam, title, sub);
    d.animation.duration = 8;
    d.animation.flow = true;
    d.animation.flowSpeed = 30;
    d.animation.camera = [{ t: 0, ease: 'inout', yaw: -34, pitch: 28, zoom: 1.12, panX: 0, panY: 2.5 }, { t: 4, ease: 'inout', yaw: -10, pitch: 36, zoom: 1.2, panX: 0, panY: 2.5 }, { t: 8, ease: 'inout', yaw: -34, pitch: 28, zoom: 1.12, panX: 0, panY: 2.5 }];
    return d;
  },
});
/* ---------- Epi-fluorescence microscope ---------- */
T.list.push({
  id: 'epifluor', name: 'Epi-fluorescence microscope', desc: 'LED, filter cube, objective, tube lens and camera; the sample emits at 525 nm',
  build() {
    const d = base('nature-2', 183, 100, 'Epi-fluorescence microscope');
    const led = mk('led', 22, 58, 0, { lambda: 470, beamWidth: 1.2, divergence: 8, power: 20 }, 'LED 470 nm', [0, 6]);
    // the collector sits one focal length from the LED, so the excitation is parallel and fills the objective's back aperture
    const col = mk('lens', 36, 58, 0, { f: 163, d: 9, shape: 'planoconvex' }, 'Collector', [0, -7.5]);
    const cube = mk('filtercube', 90, 58, 0, { exc: 470, excW: 40, edge: 495, em: 525, emW: 50 }, 'Filter cube', [-12, 7]);
    const obj = mk('objective', 90, 36, -90, { fd: 3, mag: '40×' }, 'Objective 40×', [13, 0]);
    const smp = mk('sample', 90, 27.8, -90, { look: 'slide', w: 1.4, h: 12, T: 0, emit: true, emitLambda: 525, emitFrac: 0.4, spot: '#3fb26b' }, 'Labelled cells', [15, -2]);
    const tl = mk('lens', 90, 74, 90, { f: 160, d: 9, shape: 'doublet', t: 2.2 }, 'Tube lens', [12, 0]);
    const cam = mk('camera', 90, 90, 90, { L: 10, H: 10 }, 'sCMOS camera', [15, 0]);
    const t1 = mk('text', 60, 53, 0, { text: 'excitation 470 nm', size: 6, color: '#1f6fb5', italic: true });
    const t2 = mk('text', 112, 82, 0, { text: 'emission 525 nm', size: 6, color: '#2e8b3e', italic: true, anchor: 'start' });
    d.objects.push(led, col, cube, obj, smp, tl, cam, t1, t2);
    return d;
  },
});

/* ---------- Laser-scanning confocal microscope ---------- */
T.list.push({
  id: 'confocal', name: 'Laser-scanning confocal microscope', desc: 'Galvo scanner, scan and tube lenses, descanned detection through a pinhole onto a PMT (animated scan)',
  build() {
    const d = base('nature-2', 183, 108, 'Confocal microscope');
    const laser = mk('laser', 18, 74, 0, { lambda: 488, L: 16, H: 5.5, power: 5 }, 'Laser 488 nm', [0, 7]);
    const ex = mk('lenstube', 44, 74, 0, { content: 'expander', L: 18, D: 7, mag: 2.5 }, 'Expander', [0, 7]);
    const dm = mk('dichroic', 70, 74, ang(R, UP), { edge: 500, mode: 'longpass' }, 'DM', [-7, 4]);
    const gv = mk('galvo', 70, 36, ang(UP, R), { scan: 0 }, 'Galvo', [-4, -8]);
    const sl = mk('lens', 82, 36, 0, { f: 120, d: 8, shape: 'doublet', t: 2 }, 'Scan lens', [0, -7]);
    const tl = mk('lens', 112, 36, 0, { f: 180, d: 10, shape: 'doublet', t: 2.2 }, 'Tube lens', [0, -8]);
    const fm = mk('mirror', 142, 36, ang(R, UP), {}, 'M', [6, 5]);
    const obj = mk('objective', 142, 22, -90, { fd: 3, mag: '60×' }, 'Objective 60×', [14, 1]);
    const smp = mk('sample', 142, 13.8, -90, { look: 'slide', w: 1.4, h: 12, T: 0, emit: true, emitLambda: 520, emitFrac: 0.4, spot: '#3fb26b' }, 'Sample', [-12, -1]);
    const l3 = mk('lens', 70, 86, 90, { f: 80, d: 7 }, 'L', [7, 0]);
    const ph = mk('iris', 70, 94, 90, { r: 0.25, d: 7 }, 'Pinhole', [9, 0]);
    const em = mk('filter', 70, 98.5, 90, { mode: 'bandpass', center: 525, width: 40, d: 7 }, '', null);
    const pmt = mk('pmt', 70, 104, 90, {}, 'PMT', [10, 0]);
    const t1 = mk('text', 104, 50, 0, { text: 'scan', size: 6, italic: true, color: '#555555' });
    d.objects.push(laser, ex, dm, gv, sl, tl, fm, obj, smp, l3, ph, em, pmt, t1);
    d.animation.duration = 4;
    const k = (t, a) => ({ t, ease: 'inout', x: gv.x, y: gv.y, rot: gv.rot, scale: 1, opacity: 1, props: Object.assign(U.deepClone(gv.props), { scan: a }) });
    d.animation.tracks[gv.id] = [k(0, 0), k(1, 0.6), k(3, -0.6), k(4, 0)];
    return d;
  },
});

/* ---------- 4f imaging with a Fourier plane ---------- */
T.list.push({
  id: 'fourf', name: '4f imaging system (ray diagram)', desc: 'Object, two lenses and the Fourier plane, drawn with ray fans; the image is inverted',
  build() {
    const d = base('nature-15', 120, 56, '4f imaging system');
    const ob = mk('raysource', 14, 30, 0, { mode: 'arrow', h: 5, rays: 5, fan: 10, lambda: 532 }, 'Object', [0, 6]);
    const l1 = mk('lens', 38, 30, 0, { f: 240, d: 16 }, 'L1', [0, 11]);
    const fp = mk('iris', 62, 30, 0, { r: 4, d: 16 }, 'Fourier plane', [0, 11]);
    const l2 = mk('lens', 86, 30, 0, { f: 240, d: 16 }, 'L2', [0, 11]);
    const im = mk('screen', 110, 30, 0, { d: 14 }, 'Image', [0, 10]);
    const dims = [14, 38, 62, 86].map(x => mk('dimension', x, 47, 0, { dx: 24, dy: 0, label: 'f', ends: 'arrows' }));
    d.objects.push(ob, l1, fp, l2, im, ...dims);
    return d;
  },
});

/* ---------- Light-sheet microscope ---------- */
T.list.push({
  id: 'lightsheet', name: 'Light-sheet microscope', desc: 'Cylindrical lens forms the sheet; fluorescence collected at 90° by a detection objective',
  build() {
    const d = base('nature-2', 183, 92, 'Light-sheet fluorescence microscope');
    const laser = mk('laser', 18, 30, 0, { lambda: 488, L: 16, H: 5.5 }, 'Laser 488 nm', [0, 7]);
    const ex = mk('lenstube', 42, 30, 0, { content: 'expander', L: 16, D: 7, mag: 2 }, 'Expander', [0, 7]);
    const cyl = mk('lens', 62, 30, 0, { f: 150, d: 9, shape: 'cylindrical', t: 1.8 }, 'Cylindrical lens', [0, 8]);
    const io = mk('objective', 84, 30, 0, { fd: 7, mag: '10×', L: 8 }, 'Illumination obj.', [0, -7]);
    const cuv = mk('sample', 98, 30, 0, { look: 'cuvette', w: 9, h: 9, T: 1, spot: '#cfe8d2' }, '', null);
    const fl = mk('raysource', 95, 30, 90, { mode: 'point', h: 0.5, rays: 7, fan: 26, lambda: 520 }, '', null);
    const dobj = mk('objective', 95, 44.5, -90, { fd: 7, mag: '20×', L: 9 }, 'Detection objective 20×', [17, 0]);
    const tl = mk('lens', 95, 58, 90, { f: 150, d: 10, shape: 'doublet', t: 2.2 }, 'Tube lens', [10, 0]);
    const em = mk('filter', 95, 64, 90, { mode: 'longpass', edge: 500, d: 9 }, 'LP', [7, 0]);
    const cam = mk('camera', 95, 79, 90, { L: 10, H: 10 }, 'Camera', [12, 0]);
    const bd = mk('beamdump', 125, 30, 0, {}, '', null);
    const t1 = mk('text', 110, 20, 0, { text: 'light sheet in the sample', size: 6, italic: true, color: '#1f6fb5' });
    const t2 = mk('text', 120, 39, 0, { text: 'fluorescence 520 nm', size: 6, italic: true, color: '#2e8b3e', anchor: 'start' });
    d.objects.push(cuv, laser, ex, cyl, io, fl, dobj, tl, em, cam, bd, t1, t2);
    return d;
  },
});

/* ---------- Aberrations: singlet vs achromatic doublet (real glass) ---------- */
T.list.push({
  id: 'aberration', name: 'Lens aberrations: singlet vs doublet', desc: 'Real glass surfaces traced exactly: spherical and chromatic aberration of a singlet, corrected by an achromat',
  build() {
    const d = base('nature-15', 132, 66, 'Lens aberrations', { rayWidth: 0.1 });
    // the insets magnify the focus (positions from the exact trace)
    const rows = [[17, 'biconvex', 'Singlet (N-BK7)', 54.4], [49, 'doublet', 'Achromatic doublet', 54.32]];
    rows.forEach(([y, shape, name, xf]) => {
      d.objects.push(mk('raysource', 12, y, 0, { mode: 'parallel', h: 10, rays: 9, colors: 'fdc' }, '', null));
      d.objects.push(mk('lens', 30, y, 0, { f: 250, d: 12, shape, model: 'real' }, name, [0, 9.5]));
      d.objects.push(mk('inset', xf, y, 0, { r: 1.6, dx: 30, dy: 0, R: 11 }));
      d.objects.push(mk('screen', 62, y, 0, { d: 5 }, '', null));
    });
    d.objects.push(mk('text', 118, 17, 0, { text: 'blue focuses first;\nedge rays focus short', size: 5.5, italic: true, color: '#555555' }));
    d.objects.push(mk('text', 118, 49, 0, { text: 'blue and red\nshare one focus', size: 5.5, italic: true, color: '#555555' }));
    return d;
  },
});

/* ---------- wave optics ---------- */
T.list.push({
  id: 'doubleslit', name: 'Double-slit diffraction (live pattern)', desc: 'Two 40 µm slits, 200 µm apart; the camera image is calculated with wave optics and follows every change',
  build() {
    const d = base('nature-15', 130, 48, 'Double-slit diffraction');
    d.objects.push(mk('laser', 16, 24, 0, { lambda: 532, beamWidth: 1.4, L: 16 }, 'Laser 532 nm', [0, 7.5]), mk('dmask', 36, 24, 0, { mKind: 'double', mA: 40, mD: 200 }, 'Double slit', [0, 8]),
      mk('camera', 96, 24, 0, { showImage: true, imgModel: 'wave', imgSize: 22, imgSide: 'right', imgFov: 16 }, 'Camera', [0, 8]));
    return d;
  },
});
T.list.push({
  id: 'vortex', name: 'Vortex beam from an SLM (live pattern)', desc: 'A spatial light modulator writes a spiral phase; the lens focuses the beam into a ring with a dark centre',
  build() {
    const d = base('nature-15', 130, 84, 'Vortex beam from a spatial light modulator');
    d.objects.push(mk('laser', 18, 62, 0, { lambda: 633, beamWidth: 3, L: 18 }, 'He–Ne laser', [0, 7.5]), mk('slm', 52, 62, ang(R, UP), { mKind: 'vortex', mL: 1 }, 'SLM (spiral phase)', [4, 8]),
      mk('mirror', 52, 24, ang(UP, R), {}, 'M', [-5, -4]), mk('lens', 68, 24, 0, { f: 250, d: 9 }, 'L (f = {f} mm)', [0, 8]), mk('camera', 97, 24, 0, { showImage: true, imgModel: 'wave', imgSize: 22, imgSide: 'below', imgMap: 'beam' }, 'Camera', [0, -7]));
    return d;
  },
});

/* ---------- ultrafast pulses ---------- */
T.list.push({
  id: 'autocorr', name: 'Interferometric autocorrelator', desc: 'Two copies of a 30 fs pulse meet in a doubling crystal; Lab ▸ Ultrafast pulses shows the fringes, the width and the time zero of the delay arm',
  build() {
    const d = base('nature-2', 150, 92, 'Autocorrelator', { beamWidth: 0.8, beamModel: 'gaussian' }), x = 56, y = 48;
    d.objects.push(mk('laser', 20, y, 0, { lambda: 800, pulsed: true, tau: 30, power: 100, text: 'fs', L: 20, H: 8 }, '800 nm, 30 fs', [0, 8]), mk('bscube', x, y, 0, {}, 'BS', [-6, 6]),
      mk('mirror', x, 20, -90, {}, 'M1', [0, -5]), mk('stage', x + 30, y, 0, { L: 14, W: 12 }), mk('mirror', x + 28.01, y, 0, {}, 'M2 (delay)', [0, -9]),
      mk('lens', x, 60, 90, { f: 50, d: 8 }, 'L', [7, 0]), mk('crystal', x, 65, 90, { L: 3, H: 5, effMode: 'calc', thick: 0.1 }, 'BBO', [8, 1]), mk('filter', x, 73, 90, { mode: 'shortpass', edge: 600, d: 7 }, 'SP', [7, 0]), mk('pmt', x, 84, 90, {}, 'PMT', [10, 0]));
    return d;
  },
});
T.list.push({
  id: 'dispersion', name: 'Dispersion compensation', desc: 'Glass and an objective stretch a 25 fs pulse; a prism compressor makes it short again at the sample. Live pulse analysers show both',
  build() {
    const d = base('nature-2', 178, 86, 'Dispersion compensation', { beamWidth: 0.8 }), y = 52;
    d.objects.push(mk('laser', 16, y, 0, { lambda: 800, pulsed: true, tau: 25, power: 100, text: 'fs', L: 20, H: 8 }, '800 nm, 25 fs', [0, 8]), mk('compressor', 48, y, 0, { gdd: -1200 }, 'Prism compressor', [0, 7]),
      mk('bsplate', 72, y, 45, { R: 0.1 }, 'BS', [5, 5]), mk('window', 92, y, 0, { t: 1, mat: 'N-BK7' }, '10 mm glass', [0, 8]), mk('objective', 112, y, 0, { gdd: 750 }, 'Objective', [0, 8]));
    const o = d.objects, pa = mk('pulsemeter', 72, 22, -90, {}, 'before the glass', [21, 0]), pb = mk('pulsemeter', 154, y, 0, {}, 'at the sample', [0, 12.5]);
    o.push(pa, pb); return d;
  },
});

/* ---------- quantum optics: photon pairs ---------- */
const polar = (x, y, a, r) => [U.round(x + r * Math.cos(U.rad(a)), 4), U.round(y + r * Math.sin(U.rad(a)), 4)];
T.list.push({
  id: 'hom', name: 'Hong–Ou–Mandel interference', desc: 'A pair crystal, two arms and a beam splitter: with equal paths both photons leave together and the live counter drops to almost nothing',
  build() {
    const d = base('nature-2', 160, 92, 'Hong-Ou-Mandel interference', { beamWidth: 0.7 }), y = 42, t = 25, k = Math.tan(U.rad(t)), mx = 62, bx = 88, h = (mx - 36) * k;
    const bs = mk('bsplate', bx, y, 90, { d: 10 }, 'BS', [-2, 7]), a = polar(bx, y, -t, 30), b = polar(bx, y, t, 30), fa = polar(bx, y, -t, 19), fb = polar(bx, y, t, 19);
    const pd1 = mk('pd', a[0], a[1], -t, { s: 4 }, 'D1', [0, -6]), pd2 = mk('pd', b[0], b[1], t, { s: 4 }, 'D2', [0, 6.5]), cc = mk('coinc', 138, y, 0, {}, 'Coincidence\ncounter', [9.5, -10]);
    d.objects.push(mk('laser', 14, y, 0, { lambda: 405, power: 10, beamWidth: 0.7, L: 18 }, '405 nm', [0, 7]), mk('spdc', 36, y, 0, { state: 'HH', half: t, purity: 1 }, 'Pair crystal', [0, -7]),
      mk('beamdump', 58, y, 0, { s: 3.4 }), mk('mirror', mx, U.round(y - h, 4), -90, {}, 'M1', [0, -5]), mk('mirror', mx, U.round(y + h, 4), 90, {}, 'M2', [0, 6]), bs,
      mk('filter', fa[0], fa[1], -t, { center: 810, width: 10, d: 7 }), mk('filter', fb[0], fb[1], t, { center: 810, width: 10, d: 7 }, '810 nm', [0, 8]), pd1, pd2, cc,
      link('wire', pd1, cc, { route: 'hv' }), link('wire', pd2, cc, { route: 'hv' }));
    return d;
  },
});
T.list.push({
  id: 'bell', name: 'Bell test with entangled photons', desc: 'Polarisation-entangled pairs, a polariser in each arm and a live coincidence counter; Lab ▸ Quantum optics measures S above 2',
  build() {
    const d = base('nature-2', 150, 96, 'Bell test with entangled photons', { beamWidth: 0.7 }), x = 44, y = 48, t = 20, at = (s, r) => polar(x, y, s * t, r);
    const pd1 = mk('pd', ...at(-1, 62), -t, { s: 4 }, 'Alice', [0, -6]), pd2 = mk('pd', ...at(1, 62), t, { s: 4 }, 'Bob', [0, 6.5]), cc = mk('coinc', 128, y, 0, {}, 'Coincidence\ncounter', [9.5, -10]);
    d.objects.push(mk('laser', 16, y, 0, { lambda: 405, power: 5, beamWidth: 0.7, L: 20 }, '405 nm', [0, 7]), mk('spdc', x, y, 0, { state: 'phi+', half: t }, 'Pair crystal', [0, -7]), mk('beamdump', 80, y, 0, { s: 3.4 }));
    [[-1, 'a'], [1, 'b']].forEach(([s, n]) => d.objects.push(mk('polarizer', ...at(s, 34), s * t, { angle: n === 'a' ? 0 : 22.5, d: 7 }, `${n} = {angle}°`, [0, s * 8]), mk('filter', ...at(s, 47), s * t, { center: 810, width: 10, d: 7 }, n === 'a' ? '810 nm' : '', [0, s * 8])));
    d.objects.push(pd1, pd2, cc, link('wire', pd1, cc, { route: 'hv' }), link('wire', pd2, cc, { route: 'hv' }));
    return d;
  },
});
T.list.push({
  id: 'heralded', name: 'Heralded single photons', desc: 'One photon of each pair announces the other, which is split between two detectors: they never click together, so g²(0) is close to 0',
  build() {
    const d = base('nature-2', 150, 92, 'Heralded single photons', { beamWidth: 0.7 }), x = 44, y = 54, t = 20, at = (s, r) => polar(x, y, s * t, r), b = at(-1, 48);
    const hd = mk('pd', ...at(1, 56), t, { s: 4 }, 'Herald', [0, 6.5]), p1 = mk('pd', b[0] + 22, b[1], 0, { s: 4 }, 'D1', [0, 6]), p2 = mk('pd', b[0], b[1] - 18, -90, { s: 4 }, 'D2', [6, 0]), m = at(-1, 48);
    d.objects.push(mk('laser', 16, y, 0, { lambda: 405, power: 5, beamWidth: 0.7, L: 20 }, '405 nm', [0, 7]), mk('spdc', x, y, 0, { state: 'HV', half: t, purity: 1 }, 'Pair crystal', [0, -8]), mk('beamdump', 80, y, 0, { s: 3.4 }));
    const turn = polar(x, y, -t, 34);
    d.objects.push(mk('mirror', ...turn, ang([Math.cos(U.rad(-t)), Math.sin(U.rad(-t))], R), { d: 7 }, 'M', [0, -6]), mk('bscube', turn[0] + 22, turn[1], 0, {}, 'BS', [6, 5]));
    p1.x = turn[0] + 40; p1.y = turn[1]; p2.x = turn[0] + 22; p2.y = turn[1] - 16;
    const cc = mk('coinc', 126, hd.y, 0, {}, 'Coincidence counter', [0, 8]);
    d.objects.push(hd, p1, p2, cc, link('wire', hd, cc, { route: 'hv' }), link('wire', p1, cc, { route: 'hv' }));
    return d;
  },
});

/* groups for the template picker */
T.GROUPS = [
  ['Interferometers & polarisation', ['michelson', 'mzi', 'fringes', 'polarization']],
  ['Wave optics & beam shaping', ['doubleslit', 'vortex']],
  ['Quantum optics', ['hom', 'bell', 'heralded']],
  ['Microscopy & imaging', ['epifluor', 'confocal', 'lightsheet', 'raman', 'tower', 'fourf', 'aberration']],
  ['Spectroscopy & sensing', ['spectro', 'uvvis', 'darkfield', 'ftir', 'spr', 'ramanprobe', 'biosensor']],
  ['Lasers & ultrafast', ['autocorr', 'dispersion', 'pumpprobe', 'gaussian', 'expander', 'ga-shg']],
  ['Devices & photonics', ['ring', 'absorber']],
  ['Lab & chemistry', ['nanoprep', 'lockinbench', 'evaporator']],
  ['Results figures', ['results']],
  ['Diagrams & AI', ['specml']],
  ['Project planning', ['gantt', 'pertnet', 'workplan']],
];
/* ---------- fibre Raman probe (inside view, working optics) ---------- */
T.list.push({
  id: 'ramanprobe', name: 'Fibre Raman probe (inside view)', desc: 'Laser through a fibre into a probe: band-pass, dichroic, nose lens, SERS chip; Raman back via fold mirror and long-pass into a spectrometer',
  build() {
    const d = base('nature-15', 124, 100, 'Fibre-optic Raman probe');
    const laser = mk('benchlaser', 20, 14, 0, { lambda: 785, power: 50, text: '785 nm', w: 16, h: 10 }, 'Laser 785 nm', [0, 9]);
    const probe = mk('module', 58, 46, 90, { title: '', inside: 'probe', model: 'full', L: 44, H: 34, color: '#e3eaf3', snout: true, f: 9, ex: 785, em: 830, tags: true }, 'Raman probe', [-30, 24]);
    const chip = mk('sample', 58, 86.5, 90, { look: 'chip', w: 1.6, h: 14, emit: true, emitLambda: 830, emitFrac: 0.05, emitDir: 'back' }, 'SERS chip', [0, 7]);
    const spec = mk('spectrometer', 102, 14, 0, { L: 22, H: 11 }, 'Spectrometer', [0, 9]);
    d.objects.push(laser, probe, chip, spec,
      link('fiber', laser, probe, { fiberType: 'mmf', bend: 0.5, boots: true }),
      link('fiber', probe, spec, { fiberType: 'mmf', bend: 0.6, boots: true }));
    return d;
  },
});

/* ---------- labware: a nanoparticle synthesis and sample-preparation flow ---------- */
T.list.push({
  id: 'nanoprep', name: 'Gold nanoparticle synthesis → samples', desc: 'Labware example: HAuCl₄ and citrate under reflux, the red colloid, aliquots by micropipette into a cuvette and a well plate (generic values)',
  build() {
    const d = base('nature-2', 183, 82, 'Nanoparticle synthesis and samples');
    const txt = (x, y, t, o) => mk('text', x, y, 0, Object.assign({ text: t, size: 7 }, o || {}));
    const arrow = (x, y, dx, label) => mk('arrow', x, y, 0, { dx, dy: 0, style: 'block', shaft: 2.4, headSize: 4, color: '#9aa4b0', label: label || '', labelSize: 6 });
    const salt = mk('bottle', 16, 50, 0, { w: 13, h: 21, neck: 6, fill: 0.7, liquid: '#f4d35e', liqAlpha: 0.75, text: 'HAuCl_4', capColor: '#c0392b' });
    const cit = mk('bottle', 33, 52, 0, { w: 11, h: 17, neck: 5, fill: 0.7, liquid: '#e8edf2', liqAlpha: 0.6, text: 'citrate', capColor: '#2f6db5' });
    const flask = mk('roundflask', 66, 54, 0, { r: 10, neck: 4.4, neckH: 9, fill: 0.5, liquid: '#a5152c', liqAlpha: 0.85, particles: 50, partColor: '#5e0b17', bubbles: 4 });
    const cond = mk('condenser', 66, 25.5, 0, { L: 26, w: 6 });
    const vial = mk('vial', 104, 52, 0, { w: 9, h: 17, fill: 0.65, liquid: '#b3172f', particles: 40, partColor: '#5e0b17', text: 'Au NPs', capColor: '#2f6db5' });
    const pip = mk('micropipette', 128, 34, 0, { L: 32, volume: '100 µL', tipFill: 0.5, liquid: '#b3172f' });
    const cuv = mk('cuvette', 142, 58, 0, { w: 5, h: 17, fill: 0.7, liquid: '#c0263c', liqAlpha: 0.7 });
    const plate = mk('wellplate', 166, 56, 0, { rows: 4, cols: 6, w: 26, fillMode: 'gradient', color1: '#f9d5da', color2: '#9b1029', labels: false });
    d.objects.push(salt, cit, flask, cond, vial, pip, cuv, plate,
      arrow(41, 54, 11), arrow(83, 54, 10), arrow(115, 54, 6),
      txt(25, 72, '1  Precursors'), txt(66, 75, '2  Reflux, 15 min'), txt(104, 70, '3  Colloid'), txt(155, 76, '4  Aliquots for UV–vis and SERS'));
    return d;
  },
});

/* ---------- diagrams: a spectral machine-learning pipeline ---------- */
T.list.push({
  id: 'specml', name: 'Spectra → CNN → classes (flowchart)', desc: 'Diagram example: flowchart boxes joined by connectors that stay attached, a 1D CNN and a small classifier network (generic)',
  build() {
    const d = base('nature-2', 183, 92, 'Spectral classification pipeline');
    const box = (x, y, text, o) => mk('fcbox', x, y, 0, Object.assign({ text, w: 30, h: 12, fill: '#dbe9f6' }, o || {}));
    const a = box(20, 16, 'Raw spectra', { shape: 'database', fill: '#e4e7eb', w: 26, h: 15 }), b = box(20, 44, 'Baseline removal\nand normalisation'), c = box(20, 72, 'Train / test\nsplit', { shape: 'io', fill: '#e6def5' });
    const cnn = mk('cnn', 92, 40, 0, { spec: 'Input: 1x64x1, Conv: 1x60x8, Pool: 1x30x8, Conv: 1x26x16, Pool: 1x13x16, FC: 64, Output: 4', size: 26, gap: 5 });
    const net = mk('nnet', 150, 34, 0, { layers: '6, 4, 4', titles: 'Features, Hidden, Classes', colors: '#a3d9b1, #a3d9b1, #f5b7b1', r: 1.6, gap: 1.2, spacing: 11, inLabels: false, outLabels: false });
    const dec = box(150, 74, 'Accuracy\n> 95 %?', { shape: 'decision', fill: '#fdebc8', w: 28, h: 15 }), out = box(92, 80, 'Report', { shape: 'terminal', fill: '#d8f0dc', w: 22, h: 9 });
    const fl = (p, q, o) => link('flow', p, q, o);
    d.objects.push(a, b, c, cnn, net, dec, out, fl(a, b), fl(b, c), fl(c, cnn, { route: 'hv' }), fl(cnn, net), fl(net, dec), fl(dec, out, { label: 'yes' }), fl(dec, cnn, { label: 'no', route: 'curve', bend: 0.45, dashed: true }));
    return d;
  },
});

/* ---------- project planning: Gantt chart ---------- */
T.list.push({
  id: 'gantt', name: 'Project timeline (Gantt chart)', desc: 'Planning example: phases, tasks, progress, milestones, a dependency and a review-date marker on a month axis — edit the task list as plain text (generic)',
  build() {
    const d = base('nature-2', 183, 122, 'Project timeline');
    d.objects.push(mk('gantt', 90, 60, 0, { colorBy: 'section', durLabels: 'inside', deps: '4>5', now: '14', nowLabel: 'Review', labelW: 50, chartW: 112 }));
    return d;
  },
});

/* ---------- project planning: PERT / CPM network ---------- */
T.list.push({
  id: 'pertnet', name: 'Project network with critical path (PERT / CPM)', desc: 'Planning example: tasks with durations and predecessors laid out automatically; earliest / latest times, slack and the critical path are calculated and highlighted (generic)',
  build() {
    const d = base('nature-2', 250, 92, 'Project network');
    d.objects.push(mk('pert', 125, 44, 0, {}));
    return d;
  },
});

/* ---------- project planning: work plan from task cards ---------- */
T.list.push({
  id: 'workplan', name: 'Work plan with task cards and partners', desc: 'Planning example: task cards (task, duration, title, partner) placed by hand and joined with connectors that stay attached — the layout of a proposal work plan (generic)',
  build() {
    const d = base('nature-2', 250, 120, 'Work plan');
    const c = (x, y, id, dur, title, who, o) => mk('pertcard', x, y, 0, Object.assign({ id, dur, title, who, w: 40, h: 21, size: 6.5 }, o || {}));
    const start = mk('fcbox', 16, 60, 0, { shape: 'terminal', text: 'Start', fill: '#d8f0dc', w: 20, h: 9, bold: true });
    const t1 = c(52, 60, 'Task 1', '4 months', 'Planning and\nprocurement', 'Team 1, Team 2');
    const t2 = c(104, 20, 'Task 2', '6 months', 'Design and simulation', 'Team 1');
    const t3 = c(104, 60, 'Task 3', '18 months', 'Sample collection', 'Team 2');
    const t4 = c(104, 100, 'Task 4', '12 months', 'Software and data pipeline', 'Team 1');
    const t5 = c(156, 40, 'Task 5', '8 months', 'Measurements', 'Team 1, Team 2', { crit: true });
    const t6 = c(156, 92, 'Task 6', '3 months', 'Review and\nrecalibration', 'Team 1, Team 2', { bodyFill: '#fbe3d0' });
    const t7 = c(206, 60, 'Task 7', '4 months', 'Validation and report', 'Team 1, Team 2');
    const fin = mk('fcbox', 238, 60, 0, { shape: 'terminal', text: 'Finish', fill: '#f8d6d6', w: 20, h: 9, bold: true });
    const fl = (p, q, o) => link('flow', p, q, o);
    d.objects.push(start, t1, t2, t3, t4, t5, t6, t7, fin,
      fl(start, t1), fl(t1, t2, { route: 'hvh' }), fl(t1, t3), fl(t1, t4, { route: 'hvh' }), fl(t2, t5, { route: 'hvh' }), fl(t3, t5, { route: 'hvh' }),
      fl(t4, t6, { route: 'hvh' }), fl(t5, t6, { route: 'vhv', dashed: true, label: 'if needed' }), fl(t5, t7, { route: 'hvh' }), fl(t6, t7, { route: 'hvh' }), fl(t7, fin));
    return d;
  },
});

/* ---------- instruments: a lock-in measurement on the optical table ---------- */
T.list.push({
  id: 'lockinbench', name: 'Lock-in measurement (optics + instruments)', desc: 'Instruments example: a laser through a sample onto a photodiode, read by a lock-in amplifier referenced to a function generator; a power supply and a laptop showing the data (generic)',
  build() {
    const d = base('nature-2', 183, 110, 'Lock-in measurement');
    const laser = mk('laser', 18, 22, 0, { lambda: 633, power: 5 }, 'He–Ne laser', [0, 7]);
    const lens = mk('lens', 60, 22, 0, { f: 50 }, 'Lens', [0, 9]);
    const samp = mk('sample', 88, 22, 0, { look: 'cuvette', w: 4, h: 9, T: 0.6 }, 'Sample', [0, 9]);
    const pd = mk('pd', 118, 22, 0, {}, 'Photodiode', [0, 8]);
    const fgen = mk('fgen', 28, 66, 0, { readout: '1.000 kHz', wave: 'square' });
    const lock = mk('lockin', 92, 66, 0, { readout: 'R 2.41 mV  θ 12.3°' });
    const psu = mk('psu', 158, 30, 0, { volts: '15.00 V', amps: '0.120 A' });
    const lap = mk('laptop', 152, 76, 0, { screen: 'figure', w: 30, h: 21 });
    const plot = mk('plot', 40, 96, 0, { w: 46, h: 22, xlabel: 'Time (s)', ylabel: 'Signal (mV)', legend: false, series: [{ name: 'R', x: [0, 1, 2, 3, 4, 5, 6, 7, 8], y: [0.2, 0.25, 2.3, 2.4, 2.38, 2.45, 0.3, 0.22, 0.25], color: '#d62828', dash: 'solid' }] });
    const w = (a, b, o) => link('wire', a, b, Object.assign({ route: 'curve', sag: 0.4 }, o || {}));
    d.objects.push(laser, lens, samp, pd, fgen, lock, psu, lap, plot,
      w(pd, lock, { arrow: 'end' }), w(fgen, lock, { arrow: 'end' }), w(psu, pd, { arrow: 'none' }), w(lock, lap, { arrow: 'end' }));
    return d;
  },
});

/* ---------- UV–vis absorption spectrophotometer ---------- */
T.list.push({
  id: 'uvvis', name: 'UV–vis absorption spectrometer', desc: 'White light through a cuvette of gold colloid into a grating spectrometer; the colloid’s absorbance spectrum beside it (generic)',
  build() {
    const d = base('nature-2', 183, 74, 'UV–vis absorption spectroscopy');
    const lamp = mk('lamp', 16, 30, 0, { count: 5, beamWidth: 1.2 }, 'Deuterium–halogen\nlamp', [0, 8]);
    const l1 = mk('lens', 36, 30, 0, { f: 40, d: 10 }, 'L1', [0, 8]);
    const cuv = mk('sample', 54, 30, 0, { look: 'cuvette', w: 6, h: 9, T: 0.55, spot: '#c0263c' }, 'Cuvette\n(Au colloid)', [0, 9]);
    const l2 = mk('lens', 72, 30, 0, { f: 40, d: 10 }, 'L2', [0, 8]);
    const spec = mk('spectrometer', 96, 30, 0, { L: 22, H: 11 }, 'Spectrometer', [0, 9]);
    const lam = [], A = [];
    for (let l = 400; l <= 800; l += 10) { lam.push(l); A.push(+(0.06 + 0.94 * Math.exp(-Math.pow((l - 525) / 38, 2)) + 0.25 * Math.exp(-(l - 400) / 60)).toFixed(4)); }
    const plot = mk('plot', 152, 36, 0, { w: 54, h: 40, xlabel: 'Wavelength (nm)', ylabel: 'Absorbance', legend: false, series: [{ name: 'Au colloid', x: lam, y: A, color: '#b3172f', dash: 'solid' }] });
    d.objects.push(lamp, l1, cuv, l2, spec, plot, mk('panel', 4, 6, 0, { text: 'a' }), mk('panel', 122, 6, 0, { text: 'b' }),
      mk('text', 54, 52, 0, { text: 'A = −log_{10}(I / I_0)', size: 6.5, color: '#444444' }));
    return d;
  },
});

/* ---------- dark-field scattering microscope ---------- */
T.list.push({
  id: 'darkfield', name: 'Dark-field scattering microscope', desc: 'Oblique white light passes the sample and misses the objective; the light scattered by the nanoparticles is collected and sent to a spectrometer (generic)',
  build() {
    const d = base('nature-15', 120, 96, 'Dark-field scattering microscope');
    const lamp = mk('lamp', 14, 86, -40, { count: 3, beamWidth: 1 }, 'White light (oblique)', [0, 9]);
    const smp = mk('sample', 50, 56, 90, { look: 'slide', w: 1.2, h: 26, T: 1 }, 'Nanoparticles on glass', [16, 6]);
    const sc = mk('raysource', 50, 55.2, -90, { mode: 'point', rays: 7, fan: 16, colors: 'single', lambda: 600 }, '', [0, 0]);
    const obj = mk('objective', 50, 47.7, 90, {}, 'Objective', [-14, 0]);
    const m = mk('mirror', 50, 12, ang(UP, R), {}, 'M', [-7, 0]);
    const tl = mk('lens', 70, 12, 0, { f: 200, d: 10 }, 'Tube lens', [0, -8]);
    const spec = mk('spectrometer', 102, 12, 0, { L: 20, H: 10 }, 'Spectrometer', [0, 9]);
    const dump = mk('beamdump', 86, 26, -40, {}, 'Beam dump', [0, 7]);
    d.objects.push(lamp, smp, sc, obj, m, tl, spec, dump, mk('glow', 50, 55.6, 0, { r: 2.4, color: '#ffb000', strength: 0.9 }),
      mk('text', 93, 72, 0, { text: 'only light scattered by the\nparticles enters the objective', size: 5.5, italic: true, color: '#555555' }));
    return d;
  },
});

/* ---------- vacuum thermal / e-beam evaporator (schematic, not traced) ---------- */
T.list.push({
  id: 'evaporator', name: 'Vacuum evaporation system', desc: 'Lab schematic: chamber with substrate and thickness monitor, rotary and backing pumps, gas line for venting, LT/HT supply and a computer (generic)',
  build() {
    const d = base('nature-2', 183, 100, 'Vacuum evaporation system');
    const ch = mk('vacchamber', 70, 46, 0, {});
    const pump = mk('vacpump', 24, 82, 0, {});
    const gas = mk('gascyl', 150, 42, 0, {});
    const psu = mk('psu', 128, 86, 0, { volts: '1.2 V', amps: '80 A' });
    const pc = mk('desktop', 164, 84, 0, {});
    const w = (a, b, o) => link('wire', a, b, Object.assign({ route: 'curve', sag: 0.3 }, o || {}));
    const t = (x, y, s, o) => mk('text', x, y, 0, Object.assign({ text: s, size: 6.5 }, o || {}));
    d.objects.push(ch, pump, gas, psu, pc, w(pump, ch, { arrow: 'none' }), w(gas, ch, { arrow: 'end' }), w(psu, ch, { arrow: 'end' }), w(pc, psu, { arrow: 'none' }),
      t(24, 66, 'Roughing / backing pump'), t(150, 14, 'N₂ for venting'), t(128, 70, 'LT supply (boat)'), t(70, 12, 'Chamber: substrate, shutter, thickness monitor (QCM)', { size: 6 }),
      t(70, 94, 'Sequence: roughing → backing → high vacuum (diffusion / turbo) → evaporate → vent', { size: 5.8, color: '#555555', italic: true }));
    return d;
  },
});

/* ---------- a multi-panel results figure ---------- */
T.list.push({
  id: 'results', name: 'Results figure: images, energy diagram, spectrum', desc: 'Four panels at double-column width: two microscope image panels to drop your images into, a Jablonski diagram and a data plot, lettered a–d',
  build() {
    const d = base('nature-2', 183, 140, 'Results figure');
    const a = mk('micrograph', 46.75, 35, 0, { w: 89.5, letter: 'a' }), b = mk('micrograph', 136.25, 35, 0, { w: 89.5, letter: 'b' });
    const jab = mk('jablonski', 46.75, 104, 0, { w: 84, h: 62 });
    const lam = [], y1 = [], y2 = [];
    for (let l = 450; l <= 750; l += 5) { lam.push(l); y1.push(+Math.exp(-Math.pow((l - 520) / 25, 2)).toFixed(4)); y2.push(+(0.85 * Math.exp(-Math.pow((l - 575) / 32, 2))).toFixed(4)); }
    const plot = mk('plot', 136.25, 104, 0, { w: 84, h: 60, xlabel: 'Wavelength (nm)', ylabel: 'Intensity (a.u.)', series: [{ name: 'absorption', x: lam, y: y1, color: '#2f6fd6', dash: 'solid' }, { name: 'emission', x: lam, y: y2, color: '#1f9d3a', dash: 'solid' }] });
    d.objects.push(a, b, jab, plot, mk('panel', 4, 74, 0, { text: 'c' }), mk('panel', 93, 74, 0, { text: 'd' }));
    return d;
  },
});

/* ---------- SPR biosensor (graphical abstract) ---------- */
T.list.push({
  id: 'biosensor', name: 'SPR biosensor: capture layer and sensorgram', desc: 'Graphical abstract: antibodies on Protein G over a SAM on gold, antigens arriving, and the binding curve (generic)',
  build() {
    const d = base('ga-els', 183, 74, 'SPR biosensor');
    const surf = mk('biosurface', 56, 48, 0, { w: 84, chem: 'proteinG', n: 6, abH: 9, labels: true, size: 5 });
    const t = [], R = [];
    for (let s = 0; s <= 600; s += 10) { t.push(s); R.push(+(s < 120 ? 0 : s < 360 ? 160 * (1 - Math.exp(-(s - 120) / 90)) : 160 * (1 - Math.exp(-240 / 90)) * Math.exp(-(s - 360) / 900)).toFixed(2)); }
    const plot = mk('plot', 156, 38, 0, { w: 48, h: 44, xlabel: 'Time (s)', ylabel: 'Response (RU)', legend: false, series: [{ name: 'antigen', x: t, y: R, color: '#1f77b4', dash: 'solid' }] });
    const arr = mk('arrow', 120, 38, 0, { dx: 10, dy: 0, style: 'block', shaft: 2.4, headSize: 4, color: '#9aa4b0' });
    d.objects.push(surf, plot, arr, mk('text', 56, 8, 0, { text: 'Oriented capture on Protein G', size: 7, bold: true }));
    return d;
  },
});

/* shared with the Learn pages, which build small demo setups the same way */
T.helpers = { mk, base, ang, link, R, L, UP, DN };
T.groupOf = id => { const g = T.GROUPS.find(([, ids]) => ids.includes(id)); return g ? g[0] : 'More'; };
})();
