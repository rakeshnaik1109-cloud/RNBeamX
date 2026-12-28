/* ═══════════════════════════════════════════════════════════
   RNBeamX — components/optics.js
   Passive optics: mirrors, beam splitters, lenses, objectives,
   polarisation optics, filters, gratings, prisms, apertures,
   modulators and nonlinear crystals.
═══════════════════════════════════════════════════════════ */
(function () {
'use strict';
const RNBX = window.RNBX, U = RNBX.util, lib = RNBX.lib, H = lib.H, n = H.n, P = lib.P;

/* 3D helper: a round optic in a black anodised ring mount */
const roundOptic = (x0, x1, r, mat, bh, ring = true) => {
  const parts = [{ kind: 'cyl', x: [x0, x1], r: [r, r], mat }];
  if (ring) parts.push({ kind: 'cyl', x: [x1, x1 + 0.9], r: [r + 0.7, r + 0.7], mat: 'anod' });
  return parts;
};
const plateMount = (x, d, bh) => ({ kind: 'box', x: [x, x + 1.1], y: [-d / 2 - 0.9, d / 2 + 0.9], z: [bh - d / 2 - 0.9, bh + d / 2 + 0.9], mat: 'anod', kin: true });

/* ================= Mirrors & splitters ================= */
lib.register({
  type: 'mirror', name: 'Mirror', abbr: 'M', category: 'Mirrors & splitters', keywords: 'mirror dielectric silver gold steering',
  defaults: { d: 8, t: 1.3, R: 1, coating: 'silver', piezo: 0, gdd: 0 },
  params: [P.diameter(), P.thick(), { key: 'R', label: 'Reflectance', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'piezo', label: 'Piezo displacement', type: 'number', unit: 'nm', step: 10, hint: 'shifts interference phase; animate it to move fringes', animatable: true },
    { key: 'gdd', label: 'GDD per bounce (chirped mirror)', type: 'number', unit: 'fs²', min: -1e5, max: 1e5, step: 10, hint: 'group-delay dispersion added to pulses that reflect here; negative compensates glass' },
    { key: 'coating', label: 'Look', type: 'select', options: [['silver', 'Silver / dielectric'], ['gold', 'Gold'], ['dark', 'Dark substrate']] }],
  variants: [{ name: 'Gold mirror', props: { coating: 'gold' }, keywords: 'gold infrared' },
    { name: 'Chirped mirror (negative GDD)', props: { gdd: -100, coating: 'dark' }, keywords: 'chirped mirror dispersive gdd dispersion compensation ultrafast femtosecond' }],
  snap: 'mirror', mount: true, labelPos: [0, 7],
  bbox: p => [-0.2, -p.d / 2, p.t, p.d / 2],
  draw(p, S) {
    const body = p.coating === 'gold' ? S.fill('gold') : p.coating === 'dark' ? S.fill('dark') : S.fill('mirror');
    let s = H.rect(S, 0, -p.d / 2, p.t, p.d, body);
    s += H.sheen(S, 0, -p.d / 2, p.t, p.d * 0.4);
    // reflective face: a heavier front line in the line-art tradition
    s += H.line(S, 0, -p.d / 2, 0, p.d / 2, '', 2.2, p.coating === 'gold' ? '#8a6a12' : S.ink);
    if (!S.shaded) for (let y = -p.d / 2 + 1; y < p.d / 2 - 0.2; y += 1.1) s += H.line(S, p.t, y, p.t + 0.8, y - 0.8, '', 0.7);
    return s;
  },
  optics: p => [{ kind: 'mirror', a: [0, -p.d / 2], b: [0, p.d / 2], R: p.R, gdd: +p.gdd || 0 }],
  solid: (p, bh) => [{ kind: 'cyl', x: [0, p.t], r: [p.d / 2, p.d / 2], mat: p.coating === 'gold' ? 'gold' : 'mirror' }, plateMount(p.t, p.d, bh)],
});

lib.register({
  type: 'cmirror', name: 'Concave mirror', abbr: 'CM', category: 'Mirrors & splitters', keywords: 'concave curved spherical focusing mirror',
  defaults: { d: 9, t: 1.6, f: 100, R: 1 },
  params: [P.diameter(9), P.thick(1.6), { key: 'f', label: 'Focal length (R/2)', type: 'number', unit: 'mm', min: -5000, max: 5000, step: 1, hint: 'Physical mm; drawn scale set in Figure ▸ Scale' },
    { key: 'R', label: 'Reflectance', type: 'range', min: 0, max: 1, step: 0.01 }],
  variants: [{ name: 'Cylindrical mirror', abbr: 'CYM', keywords: 'cylindrical mirror line focus curved', props: { d: 12, t: 1.8, f: 150 } }],
  snap: 'mirror', mount: true, labelPos: [0, 7.5],
  bbox: p => [0, -p.d / 2, p.t + 0.6, p.d / 2],
  draw(p, S) {
    const r = p.d / 2, sag = Math.min(1.1, p.d * 0.1) * Math.sign(p.f || 1);
    let s = `<path d="M 0 ${n(-r)} Q ${n(2 * sag)} 0 0 ${n(r)} L ${n(p.t + 0.6)} ${n(r)} L ${n(p.t + 0.6)} ${n(-r)} Z" fill="${S.fill('mirror')}" ${H.stroke(S)}/>`;
    s += `<path d="M 0 ${n(-r)} Q ${n(2 * sag)} 0 0 ${n(r)}" fill="none" ${H.stroke(S, 2.2)}/>`;
    return s;
  },
  optics: p => [{ kind: 'mirror', a: [0, -p.d / 2], b: [0, p.d / 2], R: p.R, f: p.f }],
  solid: (p, bh) => [{ kind: 'cyl', x: [0, p.t + 0.6], r: [p.d / 2, p.d / 2], mat: 'mirror' }, plateMount(p.t + 0.6, p.d, bh)],
});

lib.register({
  type: 'bsplate', name: 'Beam splitter (plate)', abbr: 'BS', category: 'Mirrors & splitters', keywords: 'beam splitter plate partial reflector 50:50',
  defaults: { d: 8, t: 0.8, R: 0.5 },
  params: [P.diameter(), P.thick(0.8), { key: 'R', label: 'Reflectance R (T = 1 − R)', type: 'range', min: 0, max: 1, step: 0.01 }],
  snap: 'mirror', mount: true, labelPos: [0, 7],
  bbox: p => [-0.2, -p.d / 2, p.t, p.d / 2],
  draw(p, S) {
    let s = H.rect(S, 0, -p.d / 2, p.t, p.d, S.fill('glass'), S.shaded ? '' : 'fill-opacity="0.85"');
    s += H.line(S, 0, -p.d / 2, 0, p.d / 2, '', 1.8, '#5a6b80');
    return s;
  },
  optics: p => [{ kind: 'splitter', a: [0, -p.d / 2], b: [0, p.d / 2], R: p.R }],
  solid: (p, bh) => [{ kind: 'cyl', x: [0, p.t], r: [p.d / 2, p.d / 2], mat: 'glass' }, plateMount(p.t, p.d, bh)],
});

const cube = (type, name, abbr, kind, extra = {}) => lib.register(Object.assign({
  type, name, abbr, category: 'Mirrors & splitters',
  defaults: { s: 6, R: 0.5 },
  params: [{ key: 's', label: 'Cube size', type: 'number', unit: 'mm', min: 2, max: 40, step: 0.5 }].concat(kind === 'splitter' ? [{ key: 'R', label: 'Reflectance R', type: 'range', min: 0, max: 1, step: 0.01 }] : []),
  snap: 'cube', labelPos: [0, 6.5],
  bbox: p => [-p.s / 2, -p.s / 2, p.s / 2, p.s / 2],
  draw(p, S) {
    const h = p.s / 2;
    let s = H.rect(S, -h, -h, p.s, p.s, S.fill('glass'), S.shaded ? '' : 'fill-opacity="0.85"');
    s += H.sheen(S, -h, -h, p.s, p.s * 0.35);
    s += H.line(S, -h, h, h, -h, '', kind === 'pbs' ? 1.6 : 1.1, kind === 'pbs' ? '#3d5a80' : S.ink);
    if (kind === 'pbs' && !S.shaded) s += H.line(S, -h + 0.45, h, h, -h + 0.45, 'stroke-dasharray="0.6 0.5"', 0.6);
    return s;
  },
  optics: p => [{ kind, a: [-p.s / 2, p.s / 2], b: [p.s / 2, -p.s / 2], R: p.R }],
  solid: (p, bh) => [{ kind: 'box', x: [-p.s / 2, p.s / 2], y: [-p.s / 2, p.s / 2], z: [bh - p.s / 2, bh + p.s / 2], mat: 'glass', diag: true }],
  mount: true, postR: 0.9,
}, extra));
cube('bscube', 'Beam splitter cube', 'BS', 'splitter', { keywords: 'non polarizing beam splitter cube npbs 50:50' });
cube('pbs', 'Polarising beam splitter', 'PBS', 'pbs', { keywords: 'polarizing beam splitter cube pbs', defaults: { s: 6 } });

lib.register({
  type: 'dichroic', name: 'Dichroic mirror', abbr: 'DM', category: 'Mirrors & splitters', keywords: 'dichroic long pass short pass beamsplitter raman fluorescence',
  defaults: { d: 9, t: 0.9, edge: 550, mode: 'longpass' },
  params: [P.diameter(9), P.thick(0.9),
    { key: 'mode', label: 'Transmits', type: 'select', options: [['longpass', 'Long wavelengths (long-pass)'], ['shortpass', 'Short wavelengths (short-pass)']] },
    { key: 'edge', label: 'Edge wavelength', type: 'wavelength', unit: 'nm', min: 200, max: 3000, step: 1 }],
  snap: 'mirror', mount: true, labelPos: [0, 7.5],
  bbox: p => [-0.2, -p.d / 2, p.t, p.d / 2],
  draw(p, S) {
    const c = U.wavelengthColor(p.mode === 'longpass' ? p.edge + 40 : p.edge - 40);
    let s = H.rect(S, 0, -p.d / 2, p.t, p.d, U.lighten(c, S.shaded ? 0.35 : 0.6));
    s += H.sheen(S, 0, -p.d / 2, p.t, p.d * 0.4);
    s += H.line(S, 0, -p.d / 2, 0, p.d / 2, '', 1.8, U.darken(c, 0.2));
    return s;
  },
  optics: p => [{ kind: 'dichroic', a: [0, -p.d / 2], b: [0, p.d / 2], edge: p.edge, mode: p.mode }],
  solid: (p, bh) => [{ kind: 'cyl', x: [0, p.t], r: [p.d / 2, p.d / 2], mat: { color: U.lighten(U.wavelengthColor(p.mode === 'longpass' ? p.edge + 40 : p.edge - 40), 0.35), alpha: 0.6 } }, plateMount(p.t, p.d, bh)],
});

lib.register({
  type: 'retro', name: 'Retroreflector', abbr: 'RR', category: 'Mirrors & splitters', keywords: 'retroreflector corner cube delay line hollow roof',
  defaults: { d: 8, piezo: 0 },
  params: [P.diameter(), { key: 'piezo', label: 'Piezo displacement', type: 'number', unit: 'nm', step: 10, animatable: true }],
  snap: 'perp', mount: true, labelPos: [0, 7],
  bbox: p => [0, -p.d / 2, p.d * 0.55, p.d / 2],
  draw(p, S) {
    const r = p.d / 2;
    return `<path d="M 0 ${n(-r)} L ${n(r * 1.05)} 0 L 0 ${n(r)} L ${n(r * 0.28)} ${n(r)} L ${n(r * 1.05 + 0.3)} 0 L ${n(r * 0.28)} ${n(-r)} Z" fill="${S.fill('mirror')}" ${H.stroke(S)}/>` +
      `<path d="M 0 ${n(-r)} L ${n(r * 1.05)} 0 L 0 ${n(r)}" fill="none" ${H.stroke(S, 1.8)}/>`;
  },
  optics: p => [{ kind: 'retro', a: [0, -p.d / 2], b: [0, p.d / 2] }],
  solid: (p, bh) => [{ kind: 'poly', pts: [[0, -p.d / 2], [p.d * 0.55, 0], [0, p.d / 2]], z: [bh - p.d / 2, bh + p.d / 2], mat: 'mirror' }],
});

lib.register({
  type: 'slm', name: 'Spatial light modulator', abbr: 'SLM', category: 'Mirrors & splitters', keywords: 'slm spatial light modulator dmd phase hologram liquid crystal lcos',
  defaults: { w: 11, t: 2.6, R: 1, pattern: 'phase', transmit: false },
  params: [{ key: 'w', label: 'Panel width', type: 'number', unit: 'mm', min: 3, max: 50, step: 0.5 }, P.thick(2.6),
    { key: 'pattern', label: 'Front pattern', type: 'select', options: [['phase', 'Phase grating'], ['pixels', 'Pixel grid'], ['none', 'Plain']] },
    { key: 'transmit', label: 'Transmissive', type: 'bool' }],
  variants: [{ name: 'Digital micromirror device (DMD)', abbr: 'DMD', props: { pattern: 'pixels' }, keywords: 'dmd micromirror' },
    { name: 'Transmissive SLM', props: { transmit: true, t: 1.4 }, keywords: 'transmissive slm lcd phase mask' }],
  snap: 'mirror', labelPos: [0, 8],
  bbox: p => [-0.5, -p.w / 2, p.t, p.w / 2],
  draw(p, S) {
    if (p.transmit) {
      let t = H.rect(S, -p.t / 2, -p.w / 2, p.t, p.w, S.fill('glass'), 'rx="0.2"');
      for (let i = 0; i < 10; i++) t += `<rect x="${n(-p.t / 2 + 0.25)}" y="${n(-p.w / 2 + i * p.w / 10)}" width="${n(p.t - 0.5)}" height="${n(p.w / 10)}" fill="${U.mix('#2a3b55', '#c9d6ea', (i % 4) / 3)}" fill-opacity="0.55" stroke="none"/>`;
      return t + H.rect(S, -p.t / 2 - 0.4, -p.w / 2 - 0.6, p.t + 0.8, 0.6, S.fill('dark'));
    }
    let s = H.rect(S, 0, -p.w / 2, p.t, p.w, S.fill('dark'), 'rx="0.3"');
    s += H.sheen(S, 0, -p.w / 2, p.t, p.w * 0.4);
    const k = 10, dy = p.w / k;
    let face = '';
    for (let i = 0; i < k; i++) {
      const y = -p.w / 2 + i * dy;
      const shade = p.pattern === 'phase' ? U.mix('#2a3b55', '#c9d6ea', (i % 4) / 3) : p.pattern === 'pixels' ? (i % 2 ? '#9fb0c6' : '#5f7190') : '#8c9bb0';
      face += `<rect x="${n(-0.5)}" y="${n(y)}" width="0.5" height="${n(dy)}" fill="${shade}" stroke="none"/>`;
    }
    return s + face + H.line(S, 0, -p.w / 2, 0, p.w / 2, '', 1.2);
  },
  optics: p => [{ kind: p.transmit ? 'pass' : 'mirror', a: [0, -p.w / 2], b: [0, p.w / 2], R: p.R, mask: p.mKind && p.mKind !== 'none' ? p : null }],
  solid: (p, bh) => [{ kind: 'box', x: [0, p.t], y: [-p.w / 2, p.w / 2], z: [bh - p.w * 0.4, bh + p.w * 0.4], mat: p.transmit ? { color: '#9fb0c6', alpha: 0.55 } : 'dark' }, { kind: 'box', x: [-0.12, 0], y: [-p.w / 2 + 0.5, p.w / 2 - 0.5], z: [bh - p.w * 0.35, bh + p.w * 0.35], mat: 'mirror' }],
  mount: true,
});

/* ================= Lenses & objectives ================= */
/* "tilted" look: a round optic seen at an angle (an ellipse with a rim),
   as in perspective illustrations; the optics stay those of the part */
const LOOK = { key: 'look', label: 'Drawn as', type: 'select', options: [['edge', 'Side view'], ['tilted', 'Tilted disc (3D look)']] };
H.tiltDisc = (S, d, o = {}) => {
  const ry = d / 2, rx = Math.max(0.35, d * 0.16), id = 'rbx-td-' + (o.id || 'x') + (o.kind || '');
  const rim = o.rim || (o.kind === 'lens' ? '#9fb3c4' : '#2b2f36'), fill = o.tint || '#e9f2f8';
  let s = `<defs><radialGradient id="${id}" cx="0.45" cy="0.35" r="0.8"><stop offset="0" stop-color="${U.lighten(fill, 0.55)}"/><stop offset="0.65" stop-color="${fill}"/><stop offset="1" stop-color="${U.darken(fill, 0.35)}"/></radialGradient></defs>`;
  if (o.kind === 'lens') {
    s += `<ellipse cx="0" cy="0" rx="${n(rx)}" ry="${n(ry)}" fill="url(#${id})" stroke="${rim}" stroke-width="${n(Math.max(S.lw * 1.6, d * 0.035))}"/>`;
    s += `<ellipse cx="${n(-rx * 0.25)}" cy="0" rx="${n(rx * 0.55)}" ry="${n(ry * 0.86)}" fill="none" stroke="#ffffff" stroke-opacity="0.85" stroke-width="${n(Math.max(S.lw, d * 0.025))}"/>`;
  } else {
    s += `<ellipse cx="0" cy="0" rx="${n(rx)}" ry="${n(ry)}" fill="${rim}" stroke="${U.darken(rim, 0.4)}" stroke-width="${n(S.lw * 0.6)}"/>`;
    s += `<ellipse cx="0" cy="0" rx="${n(rx * 0.72)}" ry="${n(ry * 0.84)}" fill="url(#${id})" stroke="${U.darken(rim, 0.2)}" stroke-width="${n(S.lw * 0.4)}"/>`;
  }
  return s;
};

/* real lens: surfaces designed for the drawn focal length (see optics.lensDesign) */
const lensReal = (p, doc) => {
  if (p.model !== 'real' || (p.asph && p.shape !== 'ball')) return null;
  const sc = (doc && doc.style.scale) || 10, r = p.d / 2;
  const fd = (/concave/.test(p.shape) ? -Math.abs(p.f) : p.f) / sc;
  if (!fd && p.shape !== 'ball') return null;
  const key = [p.shape, fd, r, p.t, p.mat, p.n].join('|');
  if (lensReal.cache.key === key) return lensReal.cache.val;
  const surfs = RNBX.optics.lensDesign(p.shape === 'cylindrical' ? 'planoconvex' : p.shape, fd, r, p.t, p.mat, p.n);
  const geo = surfs.map((S, i) => {
    const matA = i === 0 ? 'air' : surfs[i - 1].mat;
    if (!S.c) return { x: S.x, R: 0, h: r, xe: S.x, matA, matB: S.mat };
    const R = 1 / S.c, h = Math.min(r, Math.abs(R) * 0.999), xe = S.x + R - Math.sign(R) * Math.sqrt(R * R - h * h);
    return { x: S.x, R, h, xe, matA, matB: S.mat };
  });
  lensReal.cache = { key, val: geo };
  return geo;
};
lensReal.cache = {};
const lensRealPath = geo => {
  // outline of each element: front surface down, rim, back surface up
  const arc = (g, down) => g.R ? `A ${n(Math.abs(g.R))} ${n(Math.abs(g.R))} 0 0 ${(g.R > 0) === down ? 0 : 1} ${n(g.xe)} ${n(down ? g.h : -g.h)}` : `L ${n(g.xe)} ${n(down ? g.h : -g.h)}`;
  const out = [];
  for (let i = 0; i < geo.length - 1; i++) {
    const A = geo[i], B = geo[i + 1], h = Math.min(A.h, B.h);
    const a = Object.assign({}, A, { h }), b = Object.assign({}, B, { h });
    if (a.R) a.xe = a.x + a.R - Math.sign(a.R) * Math.sqrt(a.R * a.R - h * h);
    if (b.R) b.xe = b.x + b.R - Math.sign(b.R) * Math.sqrt(b.R * b.R - h * h);
    out.push({ d: `M ${n(a.xe)} ${n(-h)} ${arc(a, true)} L ${n(b.xe)} ${n(h)} ${arc(b, false)} Z`, mat: A.matB });
  }
  return out;
};
lib.lensReal = lensReal;

lib.register({
  type: 'lens', name: 'Lens', abbr: 'L', category: 'Lenses & objectives', keywords: 'lens convex concave focusing collimating achromat',
  defaults: { d: 8, f: 100, shape: 'biconvex', t: 1.6, model: 'thin', mat: 'N-BK7', n: 1.5, asph: false, look: 'edge' },
  params: [P.diameter(),
    { key: 'f', label: 'Focal length', type: 'number', unit: 'mm', min: -10000, max: 10000, step: 1, hint: 'Physical mm. Drawn focus = f ÷ figure scale', show: p => !(p.model === 'real' && p.shape === 'ball') },
    { key: 'shape', label: 'Shape', type: 'select', options: [['biconvex', 'Biconvex'], ['planoconvex', 'Plano-convex'], ['biconcave', 'Biconcave'], ['planoconcave', 'Plano-concave'], ['doublet', 'Achromatic doublet'], ['cylindrical', 'Cylindrical (plano-convex)'], ['ball', 'Ball lens']] },
    { key: 'model', label: 'Optics model', type: 'select', options: [['thin', 'Ideal thin lens'], ['real', 'Real glass surfaces (aberrations, colour)']], hint: 'Real: spherical surfaces traced exactly with Snell’s law. Try it with a ray bundle.' },
    Object.assign(P.material(), { label: 'Glass', show: p => p.model === 'real' }),
    { key: 'n', label: 'Refractive index', type: 'number', min: 1, max: 4, step: 0.01, show: p => p.model === 'real' && p.mat === 'custom' },
    { key: 'asph', label: 'Aspheric (aberration-free on axis)', type: 'bool', show: p => p.model === 'real' && p.shape !== 'ball' },
    { key: 't', label: 'Drawn thickness', type: 'number', unit: 'mm', min: 0.4, max: 8, step: 0.1, show: p => p.model !== 'real' },
    Object.assign({}, LOOK, { show: p => p.model !== 'real' })],
  variants: [
    { name: 'Plano-convex lens', props: { shape: 'planoconvex' } },
    { name: 'Concave (diverging) lens', props: { shape: 'biconcave', f: -100 }, keywords: 'negative diverging' },
    { name: 'Achromatic doublet', props: { shape: 'doublet', t: 2.4 }, keywords: 'achromat doublet cemented colour corrected' },
    { name: 'Cylindrical lens', props: { shape: 'cylindrical', t: 1.8 }, keywords: 'cylindrical lens line focus anamorphic' },
    { name: 'Ball lens', props: { shape: 'ball', d: 4, f: 5 }, keywords: 'ball lens sphere fibre coupling' },
    { name: 'Aspheric lens', props: { shape: 'planoconvex', t: 2.4, f: 20, asph: true }, keywords: 'asphere aspheric collimating short focal length' },
    { name: 'Tube lens', props: { shape: 'doublet', d: 10, t: 2.6, f: 200 }, category: 'Imaging', keywords: 'tube lens microscope infinity corrected imaging' },
    { name: 'Condenser lens', props: { shape: 'planoconvex', d: 12, t: 3, f: 30 }, category: 'Imaging', keywords: 'condenser illumination kohler' },
    { name: 'Scan lens', props: { shape: 'doublet', d: 10, t: 3, f: 50 }, category: 'Imaging', keywords: 'scan lens telecentric laser scanning f-theta' },
  ],
  snap: 'perp', mount: true, labelPos: [0, 7],
  init(obj) { obj.label.text = obj.label.text; },
  bbox: (p, obj) => {
    const g = lensReal(p, RNBX.state && RNBX.state.doc);
    if (g) { const xs = g.flatMap(q => [q.x, q.xe]); return [Math.min(...xs) - 0.2, -p.d / 2, Math.max(...xs) + 0.2, p.d / 2]; }
    if (p.look === 'tilted') return [-p.d * 0.18, -p.d / 2, p.d * 0.18, p.d / 2];
    return p.shape === 'ball' ? [-p.d / 2, -p.d / 2, p.d / 2, p.d / 2] : [-p.t / 2 - 0.4, -p.d / 2, p.t / 2 + 0.4, p.d / 2];
  },
  draw(p, S, obj) {
    const r = p.d / 2, glass = `fill="${S.fill('glass')}" ${S.shaded ? '' : 'fill-opacity="0.85"'} ${H.stroke(S)}`;
    const real = lensReal(p, S.doc);
    if (!real && p.look === 'tilted') return H.tiltDisc(S, p.d, { kind: 'lens', id: obj ? obj.id : 'x' });
    if (real) return lensRealPath(real).map((e, i) => `<path d="${e.d}" ${i === 0 ? glass : `fill="${S.shaded ? '#9fc2dd' : '#cfe0ee'}" ${S.shaded ? '' : 'fill-opacity="0.9"'} ${H.stroke(S)}`}/>`).join('');
    if (p.shape === 'ball') return `<circle cx="0" cy="0" r="${n(r)}" ${glass}/>` + (S.shaded ? `<circle cx="${n(-r * 0.35)}" cy="${n(-r * 0.35)}" r="${n(r * 0.22)}" fill="#ffffff" opacity="0.7"/>` : '');
    if (p.shape === 'doublet') {
      // crown biconvex element cemented to a flint meniscus (darker)
      const h = p.t / 2, e = Math.max(0.12, p.t * 0.08), xm = h * 0.15;
      let s = `<path d="M ${n(-h + e)} ${n(-r)} L ${n(xm)} ${n(-r)} Q ${n(xm - h * 0.9)} 0 ${n(xm)} ${n(r)} L ${n(-h + e)} ${n(r)} Q ${n(-h - h * 0.95)} 0 ${n(-h + e)} ${n(-r)} Z" ${glass}/>`;
      s += `<path d="M ${n(xm)} ${n(-r)} L ${n(h)} ${n(-r)} Q ${n(h + h * 0.25)} 0 ${n(h)} ${n(r)} L ${n(xm)} ${n(r)} Q ${n(xm - h * 0.9)} 0 ${n(xm)} ${n(-r)} Z" fill="${S.shaded ? '#9fc2dd' : '#cfe0ee'}" ${S.shaded ? '' : 'fill-opacity="0.9"'} ${H.stroke(S)}/>`;
      return s;
    }
    let s = `<path d="${H.lensPath(p.shape === 'cylindrical' ? 'planoconvex' : p.shape, r, p.t)}" ${glass}/>`;
    if (p.shape === 'cylindrical') for (let y = -r * 0.7; y <= r * 0.71; y += r * 0.35) s += H.line(S, -p.t / 2 + 0.25, y, p.t * 0.15, y, 'stroke-dasharray="0.4 0.35"', 0.5);
    if (S.shaded) s += `<path d="M ${n(-p.t * 0.12)} ${n(-r * 0.7)} Q ${n(p.t * 0.25)} ${n(-r * 0.2)} ${n(-p.t * 0.05)} ${n(r * 0.35)}" fill="none" stroke="#ffffff" stroke-opacity="0.75" stroke-width="${n(S.lw * 1.4)}" stroke-linecap="round"/>`;
    return s;
  },
  optics: (p, obj, doc) => {
    const real = lensReal(p, doc);
    if (real) return real.map(g => ({ kind: 'iface', a: [g.xe, -g.h], b: [g.xe, g.h], arc: g.R ? { c: [g.x + g.R, 0], R: Math.abs(g.R), m: [g.x, 0] } : null, matA: g.matA, matB: g.matB, nc: p.n }));
    return [{ kind: 'lens', a: [0, -p.d / 2], b: [0, p.d / 2], f: /concave/.test(p.shape) ? -Math.abs(p.f) : p.f }];
  },
  solid: (p, bh) => [{ kind: 'cyl', x: [-p.t / 2, p.t / 2], r: [p.d / 2, p.d / 2], mat: 'glass', lens: ['ball', 'doublet', 'cylindrical'].includes(p.shape) ? 'biconvex' : p.shape }, { kind: 'cyl', x: [-p.t / 2 - 0.35, -p.t / 2], r: [p.d / 2 + 0.7, p.d / 2 + 0.7], mat: 'anod', ring: true }],
});

lib.register({
  type: 'objective', name: 'Microscope objective', abbr: 'OBJ', category: 'Lenses & objectives', keywords: 'objective microscope na immersion confocal focusing',
  defaults: { fd: 3, L: 9, D1: 6, D2: 3, mag: '50×', band: 'auto', f: 0, gdd: 0 },
  params: [
    { key: 'fd', label: 'Working distance (drawn)', type: 'number', unit: 'mm', min: 0.2, max: 40, step: 0.1, hint: 'Distance from the nose to the focus on the page' },
    { key: 'mag', label: 'Magnification (engraved)', type: 'text' },
    { key: 'gdd', label: 'GDD of the glass inside', type: 'number', unit: 'fs²', min: -1e5, max: 1e5, step: 50, hint: 'stretches ultrashort pulses; the maker states it, often 1000 to 3000 fs² at 800 nm' },
    { key: 'L', label: 'Barrel length', type: 'number', unit: 'mm', min: 3, max: 30, step: 0.5 },
    { key: 'D1', label: 'Back diameter', type: 'number', unit: 'mm', min: 2, max: 20, step: 0.5 },
    { key: 'D2', label: 'Nose diameter', type: 'number', unit: 'mm', min: 1, max: 20, step: 0.5 },
    { key: 'band', label: 'Colour band', type: 'select', options: [['auto', 'From magnification'], ['#d62828', 'Red (4×)'], ['#f1c40f', 'Yellow (10×)'], ['#2a9d8f', 'Green (20×)'], ['#3a86ff', 'Light blue (40–50×)'], ['#1d3557', 'Dark blue (60×)'], ['#f8f9fa', 'White (100×)']] },
  ],
  snap: 'perp', mount: true, labelPos: [0, 7],
  bbox: p => [-p.L / 2, -p.D1 / 2, p.L / 2 + 0.6, p.D1 / 2],
  draw(p, S) {
    const L = p.L, a = p.D1 / 2, b = p.D2 / 2;
    const m = parseFloat(p.mag) || 50;
    const band = p.band !== 'auto' ? p.band : m <= 5 ? '#d62828' : m <= 10 ? '#f1c40f' : m <= 20 ? '#2a9d8f' : m <= 50 ? '#3a86ff' : m <= 63 ? '#1d3557' : '#f8f9fa';
    const x0 = -L / 2, x1 = L * 0.12, x2 = L / 2;
    let s = `<path d="M ${n(x0)} ${n(-a)} L ${n(x1)} ${n(-a)} L ${n(x2)} ${n(-b)} L ${n(x2)} ${n(b)} L ${n(x1)} ${n(a)} L ${n(x0)} ${n(a)} Z" fill="${S.fill('metal')}" ${H.stroke(S)}/>`;
    s += H.sheen(S, x0, -a, L * 0.62, a * 0.8);
    s += `<rect x="${n(x0 + L * 0.3)}" y="${n(-a)}" width="${n(L * 0.12)}" height="${n(2 * a)}" fill="${band}" stroke="none"/>`;
    s += H.line(S, x0 + L * 0.3, -a, x0 + L * 0.3, a, '', 0.6) + H.line(S, x0 + L * 0.42, -a, x0 + L * 0.42, a, '', 0.6);
    s += `<path d="M ${n(x2)} ${n(-b * 0.8)} Q ${n(x2 + 0.9)} 0 ${n(x2)} ${n(b * 0.8)} Z" fill="${S.fill('glass')}" ${H.stroke(S, 0.8)}/>`;
    return s;
  },
  // in the table plane: the back aperture limits what enters, and the light converges from the back of the
  // objective (as through its lens stack) to the focus at the working distance in front of the nose.
  // An upright (vertical) objective keeps a single lens at the nose.
  optics: (p, obj, doc) => {
    const sc = doc ? doc.style.scale : 10, fd = p.fd || 3;
    if (obj && RNBX.isVertical(obj)) return [{ kind: 'lens', a: [p.L / 2, -p.D1 / 2], b: [p.L / 2, p.D1 / 2], f: fd * sc, gdd: +p.gdd || 0 }];
    const back = -p.L / 2, k = (obj && obj.scale) || 1;
    return [
      { kind: 'aperture', a: [back, -p.D1 / 2], b: [back, p.D1 / 2], r: p.D1 / 2 * 0.92 * k },
      { kind: 'lens', a: [back + 0.05, -p.D1 / 2], b: [back + 0.05, p.D1 / 2], f: ((p.L / 2 - back - 0.05) * k + fd) * sc, gdd: +p.gdd || 0 },
    ];
  },
  solid: (p, bh) => [
    { kind: 'cyl', x: [-p.L / 2, p.L * 0.12], r: [p.D1 / 2, p.D1 / 2], mat: 'metal' },
    { kind: 'cyl', x: [p.L * 0.12, p.L / 2], r: [p.D1 / 2, p.D2 / 2], mat: 'metal' },
    { kind: 'cyl', x: [-p.L / 2 + p.L * 0.3, -p.L / 2 + p.L * 0.42], r: [p.D1 / 2 + 0.03, p.D1 / 2 + 0.03], mat: { color: '#3a86ff' }, decal: true },
  ],
});

/* ================= Polarisation ================= */
const plate = (type, name, abbr, fillName, kind, defaults, params, extra = {}) => lib.register(Object.assign({
  type, name, abbr, category: 'Polarisation',
  defaults: Object.assign({ d: 8, t: 0.9, mounted: false }, defaults),
  params: [P.diameter(), P.thick(0.9)].concat(params, [{ key: 'mounted', label: 'In a rotation mount (graduated ring)', type: 'bool' }]),
  snap: 'perp', mount: true, labelPos: [0, 7],
  bbox: p => p.mounted ? [-p.t / 2 - 1.2, -p.d / 2 - 1.6, p.t / 2 + 1.2, p.d / 2 + 1.6] : [-p.t / 2, -p.d / 2, p.t / 2, p.d / 2],
  draw(p, S) {
    let s = '';
    if (p.mounted) {
      // side view of a rotation mount: a knurled ring around the optic with an index mark
      const W = p.t + 2.4, Hh = p.d + 3.2;
      s += H.rect(S, -W / 2, -Hh / 2, W, Hh, S.fill('anod'), 'rx="0.5"');
      for (let y = -Hh / 2 + 0.6; y < Hh / 2 - 0.4; y += 0.55) s += H.line(S, -W / 2, y, -W / 2 + 0.45, y, '', 0.45, S.shaded ? '#9aa3ad' : S.ink);
      s += H.line(S, W / 2 - 0.2, -Hh / 2 + 0.6, W / 2 - 0.2, -Hh / 2 + 1.6, '', 1, '#e8b33c');
    }
    s += H.rect(S, -p.t / 2, -p.d / 2, p.t, p.d, S.fill(fillName));
    s += H.sheen(S, -p.t / 2, -p.d / 2, p.t, p.d * 0.4);
    if (kind === 'polarizer') for (let y = -p.d / 2 + 0.9; y < p.d / 2 - 0.3; y += 0.9) s += H.line(S, -p.t / 2, y, p.t / 2, y, '', 0.5);
    return s;
  },
  optics: p => [Object.assign({ kind, a: [0, -p.d / 2], b: [0, p.d / 2] }, p)],
  solid: (p, bh) => roundOptic(-p.t / 2, p.t / 2, p.d / 2, fillName === 'polar' ? { color: '#5b6470', alpha: 0.75 } : fillName, bh),
}, extra));
plate('hwp', 'Half-wave plate (λ/2)', 'HWP', 'wph', 'waveplate', { angle: 22.5, retardance: 180 },
  [{ key: 'angle', label: 'Fast-axis angle', type: 'number', unit: '°', min: -180, max: 180, step: 0.5, animatable: true },
    { key: 'retardance', label: 'Retardance', type: 'number', unit: '°', min: 0, max: 360, step: 1 }], { keywords: 'half wave plate lambda/2 retarder rotate polarization' });
plate('qwp', 'Quarter-wave plate (λ/4)', 'QWP', 'wpq', 'waveplate', { angle: 45, retardance: 90 },
  [{ key: 'angle', label: 'Fast-axis angle', type: 'number', unit: '°', min: -180, max: 180, step: 0.5, animatable: true },
    { key: 'retardance', label: 'Retardance', type: 'number', unit: '°', min: 0, max: 360, step: 1 }], { keywords: 'quarter wave plate lambda/4 circular' });
plate('polarizer', 'Linear polariser', 'Pol', 'polar', 'polarizer', { angle: 0 },
  [{ key: 'angle', label: 'Transmission axis', type: 'number', unit: '°', min: -180, max: 180, step: 0.5, hint: '0° = p (in the table plane), 90° = s', animatable: true }],
  { keywords: 'polarizer polariser glan analyzer analyser' });

const boxDevice = (type, name, abbr, category, cfg) => lib.register(Object.assign({
  type, name, abbr, category,
  defaults: Object.assign({ L: 9, H: 5.5 }, cfg.defaults),
  params: [{ key: 'L', label: 'Length', type: 'number', unit: 'mm', min: 2, max: 60, step: 0.5 }, { key: 'H', label: 'Height', type: 'number', unit: 'mm', min: 2, max: 40, step: 0.5 }].concat(cfg.params || []),
  snap: 'perp', labelPos: [0, 6.5],
  bbox: p => [-p.L / 2, -p.H / 2, p.L / 2, p.H / 2],
  solid: (p, bh) => [{ kind: 'box', x: [-p.L / 2, p.L / 2], y: [-p.H / 2, p.H / 2], z: [bh - p.H / 2, bh + p.H / 2], mat: cfg.mat3d || 'dark' }],
  mount: true, postR: 1,
}, cfg, {
  defaults: Object.assign({ L: 9, H: 5.5 }, cfg.defaults),
  params: [{ key: 'L', label: 'Length', type: 'number', unit: 'mm', min: 2, max: 60, step: 0.5 }, { key: 'H', label: 'Height', type: 'number', unit: 'mm', min: 2, max: 40, step: 0.5 }].concat(cfg.params || []),
}));
lib.H.arrowGlyph = (S, x, y, len, color) => `<path d="M ${n(x - len / 2)} ${n(y)} L ${n(x + len / 2)} ${n(y)} M ${n(x + len / 2 - 0.9)} ${n(y - 0.6)} L ${n(x + len / 2)} ${n(y)} L ${n(x + len / 2 - 0.9)} ${n(y + 0.6)}" fill="none" ${H.stroke(S, 1, color)}/>`;

boxDevice('faraday', 'Faraday rotator', 'FR', 'Polarisation', {
  keywords: 'faraday rotator magneto optic',
  defaults: { angle: 45 }, params: [{ key: 'angle', label: 'Rotation', type: 'number', unit: '°', min: -180, max: 180, step: 1 }],
  draw(p, S) {
    let s = H.rect(S, -p.L / 2, -p.H / 2, p.L, p.H, S.fill('dark'), 'rx="0.6"') + H.sheen(S, -p.L / 2, -p.H / 2, p.L, p.H * 0.45, 0.6);
    return s + `<circle cx="0" cy="0" r="${n(p.H * 0.25)}" fill="none" ${H.stroke(S, 1, S.shaded ? '#e9eef5' : '#ffffff')} stroke-dasharray="${n(p.H * 0.9)} ${n(p.H * 0.4)}"/>`;
  },
  optics: p => [{ kind: 'rotator', a: [0, -p.H / 2], b: [0, p.H / 2], angle: p.angle }],
});
boxDevice('isolator', 'Optical isolator', 'ISO', 'Polarisation', {
  keywords: 'optical isolator faraday one way',
  defaults: { L: 10, H: 5 },
  draw(p, S) {
    let s = H.rect(S, -p.L / 2, -p.H / 2, p.L, p.H, S.fill('dark'), 'rx="1"') + H.sheen(S, -p.L / 2, -p.H / 2, p.L, p.H * 0.45, 1);
    return s + H.arrowGlyph(S, 0, 0, p.L * 0.55, S.shaded ? '#f2f4f7' : '#ffffff');
  },
  optics: p => [{ kind: 'rotator', a: [0, -p.H / 2], b: [0, p.H / 2], angle: 0, isolator: true, axis: [1, 0] }],
});

/* ================= Filters & dispersion ================= */
lib.register({
  type: 'filter', name: 'Optical filter', abbr: 'F', category: 'Filters & dispersion', keywords: 'filter bandpass longpass notch interference',
  defaults: { d: 8, t: 1, mode: 'bandpass', center: 532, width: 10, edge: 550, od: 1, T: 0.95, look: 'edge', tintColor: '' },
  params: [P.diameter(), P.thick(1),
    { key: 'mode', label: 'Type', type: 'select', options: [['bandpass', 'Band-pass'], ['longpass', 'Long-pass'], ['shortpass', 'Short-pass'], ['notch', 'Notch'], ['nd', 'Neutral density']] },
    { key: 'center', label: 'Centre wavelength', type: 'wavelength', unit: 'nm', min: 150, max: 5000, step: 1, show: p => p.mode === 'bandpass' || p.mode === 'notch' },
    { key: 'width', label: 'Bandwidth (FWHM)', type: 'number', unit: 'nm', min: 0.1, max: 2000, step: 0.5, show: p => p.mode === 'bandpass' || p.mode === 'notch' },
    { key: 'edge', label: 'Edge wavelength', type: 'wavelength', unit: 'nm', min: 150, max: 5000, step: 1, show: p => p.mode === 'longpass' || p.mode === 'shortpass' },
    { key: 'od', label: 'Optical density', type: 'number', min: 0, max: 8, step: 0.1, show: p => p.mode === 'nd' },
    { key: 'T', label: 'Peak transmission', type: 'range', min: 0, max: 1, step: 0.01, show: p => p.mode !== 'nd' },
    LOOK, { key: 'tintColor', label: 'Glass colour (drawing only)', type: 'color', allowEmpty: true }],
  variants: [
    { name: 'Neutral density filter', abbr: 'ND', props: { mode: 'nd', od: 1 }, keywords: 'nd attenuator neutral density' },
    { name: 'Long-pass filter', abbr: 'LP', props: { mode: 'longpass', edge: 550 }, keywords: 'long pass edge raman' },
    { name: 'Notch filter', abbr: 'NF', props: { mode: 'notch', center: 532, width: 20 }, keywords: 'notch rayleigh raman' },
  ],
  snap: 'perp', mount: true, labelPos: [0, 7],
  bbox: p => (p.look === 'tilted' ? [-p.d * 0.18, -p.d / 2, p.d * 0.18, p.d / 2] : [-p.t / 2, -p.d / 2, p.t / 2, p.d / 2]),
  tint: p => p.tintColor ? p.tintColor : p.mode === 'nd' ? '#6f747b' : U.wavelengthColor(p.mode === 'longpass' ? p.edge + 60 : p.mode === 'shortpass' ? p.edge - 60 : p.center),
  draw(p, S, obj) {
    const c = (obj && obj.optic) || lib.get('filter').tint(p);
    if (p.look === 'tilted') return H.tiltDisc(S, p.d, { kind: 'filter', tint: c, id: obj ? obj.id : 'x' });
    let s = H.rect(S, -p.t / 2, -p.d / 2, p.t, p.d, p.mode === 'nd' ? (S.shaded ? 'url(#rbx-nd)' : '#8c9198') : U.lighten(c, S.shaded ? 0.15 : 0.45));
    return s + H.sheen(S, -p.t / 2, -p.d / 2, p.t, p.d * 0.4);
  },
  optics: p => [Object.assign({ kind: 'filter', a: [0, -p.d / 2], b: [0, p.d / 2] }, p)],
  solid: (p, bh) => roundOptic(-p.t / 2, p.t / 2, p.d / 2, { color: lib.get('filter').tint(p), alpha: p.mode === 'nd' ? 0.8 : 0.6 }, bh),
});

lib.register({
  type: 'grating', name: 'Diffraction grating', abbr: 'G', category: 'Filters & dispersion', keywords: 'grating diffraction blazed reflective transmission spectrometer',
  defaults: { w: 11, t: 2.4, G: 1200, orders: '-1,0,1', eff0: 0.15, transmit: false, profile: 'manual', depth: 150, blazeNm: 500, nG: 1.5 },
  params: [{ key: 'w', label: 'Width', type: 'number', unit: 'mm', min: 3, max: 60, step: 0.5 }, P.thick(2.4),
    { key: 'G', label: 'Groove density', type: 'number', unit: 'lines/mm', min: 1, max: 5000, step: 1 },
    { key: 'orders', label: 'Orders traced', type: 'text', placeholder: '-1,0,1' },
    { key: 'profile', label: 'Order powers', type: 'select', options: [['manual', 'Set by hand (zero-order fraction)'], ['sinus', 'Sinusoidal grooves (scalar theory)'], ['binary', 'Binary grooves, 50 % duty (scalar theory)'], ['blazed', 'Blazed grooves (scalar theory)']],
      hint: 'Scalar theory gives each order its efficiency at every wavelength, so weak orders are drawn fainter. It holds when the period is several wavelengths; for fine or deep gratings use a Studio structure (RCWA).' },
    { key: 'eff0', label: 'Zero-order fraction', type: 'range', min: 0, max: 1, step: 0.01, show: p => !p.profile || p.profile === 'manual' },
    { key: 'depth', label: 'Groove depth', type: 'number', unit: 'nm', min: 0, max: 5000, step: 5, show: p => p.profile === 'sinus' || p.profile === 'binary' },
    { key: 'nG', label: 'Grating index', type: 'number', min: 1, max: 4, step: 0.01, show: p => p.transmit && (p.profile === 'sinus' || p.profile === 'binary') },
    { key: 'blazeNm', label: 'Blaze wavelength (order +1)', type: 'number', unit: 'nm', min: 100, max: 20000, step: 5, show: p => p.profile === 'blazed' },
    { key: 'transmit', label: 'Transmission grating', type: 'bool' }],
  variants: [{ name: 'Transmission grating', props: { transmit: true, t: 0.8, G: 600 }, keywords: 'transmission grating' }],
  snap: 'grating', mount: true, labelPos: [0, 8],
  bbox: p => [-0.6, -p.w / 2, p.t, p.w / 2],
  draw(p, S) {
    const k = Math.max(6, Math.round(p.w / 0.9)), dy = p.w / k;
    let teeth = `M 0 ${n(-p.w / 2)}`;
    for (let i = 0; i < k; i++) { const y = -p.w / 2 + i * dy; teeth += ` L ${n(-0.55)} ${n(y + dy * 0.75)} L 0 ${n(y + dy)}`; }
    if (p.transmit) {
      return H.rect(S, 0, -p.w / 2, p.t, p.w, S.fill('glass')) + `<path d="${teeth}" fill="none" ${H.stroke(S, 0.8)}/>`;
    }
    let s = H.rect(S, 0, -p.w / 2, p.t, p.w, S.fill('gold'));
    s += H.sheen(S, 0, -p.w / 2, p.t, p.w * 0.4);
    return s + `<path d="${teeth} Z" fill="${S.shaded ? 'url(#rbx-rainbow)' : '#c9b46a'}" ${H.stroke(S, 0.8)}/>`;
  },
  optics: p => [{ kind: 'grating', a: [0, -p.w / 2], b: [0, p.w / 2], G: p.G, orders: p.orders, eff0: p.eff0, transmit: p.transmit, profile: p.profile, depth: p.depth, blazeNm: p.blazeNm, nG: p.nG }],
  solid: (p, bh) => [{ kind: 'box', x: [0, p.t], y: [-p.w / 2, p.w / 2], z: [bh - p.w * 0.4, bh + p.w * 0.4], mat: p.transmit ? 'glass' : 'grating' }],
});

lib.register({
  type: 'prism', name: 'Dispersive prism', abbr: 'PR', category: 'Filters & dispersion', keywords: 'prism dispersive equilateral refraction',
  defaults: { s: 10, mat: 'SF11', n: 1.6, apex: 60, inverted: false, chip: false, chipT: 1.2, chipColor: '#d6a83a', chipColor2: '#e3eef3',
    metal: 'Au', metalNm: 50, adhesion: 'none', adhesionNm: 2, layer2: 'none', layer2Nm: 10, layer2N: 1.45, analyte: 'H2O', analyteN: 1.333,
    calc: { scan: 'angle', amin: 40, amax: 80, lambda: 633, lmin: 450, lmax: 900, angle: 55, pol: 'p', show: 'R', points: 401, unit: 'nm' } },
  params: [{ key: 's', label: 'Side length', type: 'number', unit: 'mm', min: 2, max: 60, step: 0.5 },
    { key: 'apex', label: 'Apex angle', type: 'number', unit: '°', min: 10, max: 120, step: 1 },
    P.material(), { key: 'n', label: 'Refractive index', type: 'number', min: 1, max: 4, step: 0.01, show: p => p.mat === 'custom' },
    { key: 'inverted', label: 'Apex down (base on top)', type: 'bool' },
    { key: 'chip', label: 'Sensor chip on the base (Kretschmann)', type: 'bool' },
    { key: 'chipT', label: 'Chip thickness (drawn)', type: 'number', unit: 'mm', min: 0.2, max: 10, step: 0.1, show: p => p.chip },
    { key: 'chipColor', label: 'Metal film', type: 'color', show: p => p.chip }, { key: 'chipColor2', label: 'Sensing layer', type: 'color', allowEmpty: true, show: p => p.chip }],
  calcParams: [
    { key: 'metal', label: 'Metal film', type: 'select', options: [['Ag', 'Silver (Ag)'], ['Au', 'Gold (Au)'], ['Al', 'Aluminium (Al)'], ['Cu', 'Copper (Cu)']] },
    { key: 'metalNm', label: 'Metal thickness', type: 'number', unit: 'nm', min: 1, max: 300, step: 1, animatable: true },
    { key: 'adhesion', label: 'Adhesion layer', type: 'select', options: [['none', 'None'], ['Cr', 'Chromium (Cr)'], ['Ti', 'Titanium (Ti)']] },
    { key: 'adhesionNm', label: 'Adhesion thickness', type: 'number', unit: 'nm', min: 0.1, max: 20, step: 0.1, show: p => p.adhesion !== 'none' },
    { key: 'layer2', label: 'Sensing layer on the metal', type: 'select', options: () => [['none', 'None']].concat(RNBX.thinfilm.options()) },
    { key: 'layer2Nm', label: 'Sensing layer thickness', type: 'number', unit: 'nm', min: 0, max: 2000, step: 1, animatable: true, show: p => p.layer2 !== 'none' },
    { key: 'layer2N', label: 'Sensing layer index', type: 'number', min: 1, max: 4, step: 0.001, show: p => p.layer2 === 'custom' },
    { key: 'analyte', label: 'Analyte', type: 'select', options: () => RNBX.thinfilm.options() },
    { key: 'analyteN', label: 'Analyte refractive index', type: 'number', min: 1, max: 2, step: 0.0005, animatable: true, show: p => p.analyte === 'custom', hint: 'keyframe it to animate a binding event' },
  ],
  calcShow: p => p.chip,
  /* glass / [adhesion] / metal / [sensing layer] / analyte, light from the glass */
  stack: p => ({
    inc: p.mat === 'custom' ? { mat: 'custom', n: p.n, k: 0 } : { mat: 'glass:' + p.mat },
    layers: [p.adhesion !== 'none' ? { m: { mat: p.adhesion }, d: +p.adhesionNm } : null, { m: { mat: p.metal }, d: +p.metalNm },
      p.layer2 !== 'none' ? { m: { mat: p.layer2, n: p.layer2N, k: 0 }, d: +p.layer2Nm } : null].filter(Boolean),
    sub: { mat: p.analyte, n: p.analyteN, k: 0 },
  }),
  calcNote: () => 'Angle of incidence inside the prism, at its base. Use p-polarisation for the plasmon dip.',
  variants: [{ name: 'SPR prism (Kretschmann)', abbr: 'SPR', keywords: 'spr surface plasmon resonance kretschmann sensor chip coupling prism attenuated total reflection atr', props: { s: 14, apex: 90, inverted: true, chip: true } }],
  labelPos: [0, 8],
  geom(p) {
    const a = U.rad(p.apex || 60) / 2, h = p.s * Math.cos(a), half = p.s * Math.sin(a), k = p.inverted ? -1 : 1;
    return [[0, -h * 2 / 3 * k], [half, h / 3 * k], [-half, h / 3 * k]];
  },
  bbox(p) {
    const g = lib.get('prism').geom(p), ys = g.map(q => q[1]), top = Math.min(...ys) - (p.chip && p.inverted ? p.chipT * 2 : 0), bot = Math.max(...ys) + (p.chip && !p.inverted ? p.chipT * 2 : 0);
    return [g[2][0], top, g[1][0], bot];
  },
  draw(p, S) {
    const g = lib.get('prism').geom(p);
    let s = `<path d="M ${g.map(q => n(q[0]) + ' ' + n(q[1])).join(' L ')} Z" fill="${S.fill('glass')}" ${S.shaded ? '' : 'fill-opacity="0.85"'} ${H.stroke(S)}/>`;
    if (S.shaded) s += `<path d="M ${n(g[0][0] - 0.3)} ${n(g[0][1] + (p.inverted ? -1.2 : 1.2))} L ${n(g[2][0] * 0.55)} ${n(g[2][1] * 0.6)}" stroke="#fff" stroke-opacity="0.8" stroke-width="${n(S.lw * 1.5)}" stroke-linecap="round"/>`;
    if (p.chip) {
      // metal film + sensing layer on the base, outside the glass
      const y0 = g[1][1], sg = p.inverted ? -1 : 1, x0 = g[2][0], w = g[1][0] - g[2][0];
      const film = Math.max(0.25, p.chipT * 0.4), layer = p.chipColor2 ? p.chipT - film : 0;
      const r = (y, h, c) => `<rect x="${n(x0)}" y="${n(sg > 0 ? y : y - h)}" width="${n(w)}" height="${n(h)}" fill="${c}" ${H.stroke(S, 0.6)}/>`;
      s += r(y0, film, p.chipColor);
      if (layer > 0) s += r(y0 + sg * film, layer, p.chipColor2);
    }
    return s;
  },
  // with a chip, the base (edge 1) reflects with the thin-film amplitudes rp, rs
  optics: p => [{ poly: lib.get('prism').geom(p), mat: p.mat, n: p.n, film: p.chip ? { edge: 1, stack: lib.get('prism').stack(p) } : null }],
  solid: (p, bh) => [{ kind: 'poly', pts: lib.get('prism').geom(p), z: [bh - p.s * 0.45, bh + p.s * 0.45], mat: 'glass' }],
});

lib.register({
  type: 'window', name: 'Window / plate', abbr: 'W', category: 'Filters & dispersion', keywords: 'window plate glass slab refraction lateral shift cover',
  defaults: { d: 8, t: 2, mat: 'N-BK7', n: 1.5 },
  params: [P.diameter(), P.thick(2), P.material(), { key: 'n', label: 'Refractive index', type: 'number', min: 1, max: 4, step: 0.01, show: p => p.mat === 'custom' }],
  snap: 'perp', mount: true, labelPos: [0, 7],
  bbox: p => [-p.t / 2, -p.d / 2, p.t / 2, p.d / 2],
  draw: (p, S) => H.rect(S, -p.t / 2, -p.d / 2, p.t, p.d, S.fill('glass'), S.shaded ? '' : 'fill-opacity="0.8"') + H.sheen(S, -p.t / 2, -p.d / 2, p.t, p.d * 0.4),
  optics: p => [{ poly: [[-p.t / 2, -p.d / 2], [p.t / 2, -p.d / 2], [p.t / 2, p.d / 2], [-p.t / 2, p.d / 2]], mat: p.mat, n: p.n }],
  solid: (p, bh) => roundOptic(-p.t / 2, p.t / 2, p.d / 2, 'glass', bh),
});

lib.register({
  type: 'iris', name: 'Iris / aperture', abbr: 'I', category: 'Filters & dispersion', keywords: 'iris aperture diaphragm pinhole slit spatial filter',
  defaults: { d: 9, r: 1.2, t: 0.6 },
  params: [P.diameter(9), { key: 'r', label: 'Opening radius (drawn)', type: 'number', unit: 'mm', min: 0.05, max: 30, step: 0.05 }, P.thick(0.6)],
  variants: [{ name: 'Pinhole', abbr: 'PH', props: { r: 0.25, d: 7 }, keywords: 'pinhole spatial filter confocal' }, { name: 'Slit', abbr: 'Slit', props: { r: 0.3, d: 8, t: 0.9 }, keywords: 'slit entrance spectrometer' }],
  snap: 'perp', mount: true, labelPos: [0, 7],
  bbox: p => [-p.t / 2, -p.d / 2, p.t / 2, p.d / 2],
  draw(p, S) {
    const r = Math.min(p.r, p.d / 2 - 0.3);
    return H.rect(S, -p.t / 2, -p.d / 2, p.t, p.d / 2 - r, S.fill('black')) + H.rect(S, -p.t / 2, r, p.t, p.d / 2 - r, S.fill('black'));
  },
  optics: p => [{ kind: 'aperture', a: [0, -p.d / 2], b: [0, p.d / 2], r: p.r }],
  solid: (p, bh) => [{ kind: 'box', x: [-p.t / 2, p.t / 2], y: [-p.d / 2, -p.r], z: [bh - p.d / 2, bh + p.d / 2], mat: 'anod' }, { kind: 'box', x: [-p.t / 2, p.t / 2], y: [p.r, p.d / 2], z: [bh - p.d / 2, bh + p.d / 2], mat: 'anod' }],
});

/* ---------- masks and phase plates (engine/waveoptics.js works out what they do) ---------- */
const MZ = [['defocus', 'Defocus'], ['astig', 'Astigmatism'], ['coma', 'Coma'], ['trefoil', 'Trefoil'], ['spherical', 'Spherical aberration']];
const uses = k => p => { const m = RNBX.waveoptics && RNBX.waveoptics.MASKS[p.mKind]; return !!(m && m.use.includes(k)); };
const maskParams = kinds => [
  { key: 'mKind', label: 'Pattern', type: 'select', options: () => kinds(), hint: 'Sizes are real ones on the beam. See the result with Lab ▸ Wave optics, or with “Show what it records” on a camera or screen.' },
  { key: 'mA', label: 'Slit width', type: 'number', unit: 'µm', min: 0.5, max: 50000, step: 5, show: uses('mA'), animatable: true },
  { key: 'mB', label: 'Height', type: 'number', unit: 'µm', min: 0.5, max: 50000, step: 5, show: uses('mB') },
  { key: 'mD', label: 'Spacing (period)', type: 'number', unit: 'µm', min: 1, max: 50000, step: 5, show: uses('mD'), animatable: true },
  { key: 'mN', label: 'Number of slits', type: 'number', min: 1, max: 200, step: 1, show: uses('mN') },
  { key: 'mDia', label: 'Diameter', type: 'number', unit: 'µm', min: 1, max: 50000, step: 10, show: uses('mDia'), animatable: true },
  { key: 'mDin', label: 'Inner diameter', type: 'number', unit: 'µm', min: 0, max: 50000, step: 10, show: uses('mDin') },
  { key: 'mPos', label: 'Edge position', type: 'number', unit: 'µm', min: -50000, max: 50000, step: 10, show: uses('mPos'), animatable: true },
  { key: 'mPh', label: 'Phase depth', type: 'number', unit: '°', min: 0, max: 3600, step: 5, show: uses('mPh'), animatable: true, hint: '360° = one wavelength' },
  { key: 'mL', label: 'Vortex charge', type: 'number', min: -20, max: 20, step: 1, show: uses('mL') },
  { key: 'mCone', label: 'Deflection towards the axis', type: 'number', unit: 'mrad', min: -100, max: 100, step: 0.5, show: uses('mCone'), hint: 'for a glass axicon: (n − 1) × base angle' },
  { key: 'mF', label: 'Focal length', type: 'number', unit: 'mm', min: 1, max: 10000, step: 5, show: uses('mF') },
  { key: 'mLam', label: 'Design wavelength', type: 'number', unit: 'nm', min: 10, max: 20000, step: 1, show: uses('mLam') },
  { key: 'mZ', label: 'Aberration', type: 'select', options: MZ, show: uses('mZ') },
  { key: 'mW', label: 'Size (RMS)', type: 'number', unit: 'waves', min: -5, max: 5, step: 0.01, show: uses('mW'), animatable: true },
  { key: 'mSeed', label: 'Random pattern no.', type: 'number', min: 1, max: 9999, step: 1, show: uses('mSeed') },
  { key: 'mRot', label: 'Turned about the beam', type: 'number', unit: '°', min: -180, max: 180, step: 1, show: p => p.mKind && p.mKind !== 'none', hint: '0° = slits side by side in the table plane', animatable: true },
];
const MASK_DEFAULTS = { mA: 100, mB: 100, mD: 300, mN: 5, mDia: 500, mDin: 300, mPos: 0, mPh: 180, mL: 1, mCone: 2, mF: 200, mLam: 532, mZ: 'spherical', mW: 0.1, mSeed: 1, mRot: 0 };
const kindsOf = f => Object.entries(RNBX.waveoptics.MASKS).filter(([, m]) => !m.hidden && f(m)).map(([k, m]) => [k, m.name]);
{ const slm = lib.get('slm'); slm.params.push(...maskParams(() => [['none', 'None (acts as a mirror or window)']].concat(kindsOf(m => !m.amp)))); Object.assign(slm.defaults, MASK_DEFAULTS, { mKind: 'none' }); }
lib.register({
  type: 'dmask', name: 'Diffraction mask / phase plate', abbr: 'DM', category: 'Filters & dispersion', keywords: 'diffraction mask slit double slit young pinhole aperture phase plate vortex spiral axicon bessel zone plate knife edge aberration zernike speckle wave optics fresnel fraunhofer airy',
  defaults: Object.assign({ d: 9, t: 0.8, mKind: 'double' }, MASK_DEFAULTS),
  params: [P.diameter(9), P.thick(0.8), ...maskParams(() => kindsOf(() => true))],
  variants: [
    { name: 'Double slit', abbr: 'DS', props: { mKind: 'double' }, keywords: 'young interference' },
    { name: 'Single slit (diffraction)', abbr: 'S', props: { mKind: 'slit' }, keywords: 'sinc fraunhofer' },
    { name: 'Round hole (diffraction)', abbr: 'PH', props: { mKind: 'circle' }, keywords: 'airy disc pinhole fresnel' },
    { name: 'Vortex phase plate', abbr: 'VPP', props: { mKind: 'vortex' }, keywords: 'orbital angular momentum oam laguerre doughnut spiral' },
    { name: 'Axicon phase plate', abbr: 'AX', props: { mKind: 'axicon' }, keywords: 'bessel beam cone' },
    { name: 'Zone plate', abbr: 'ZP', props: { mKind: 'zone', mDia: 5000 }, keywords: 'fresnel lens focus' },
    { name: 'Aberration plate', abbr: 'AB', props: { mKind: 'zernike', mDia: 5000 }, keywords: 'zernike coma spherical astigmatism strehl' }],
  snap: 'perp', mount: true, labelPos: [0, 7],
  bbox: p => [-p.t / 2, -p.d / 2, p.t / 2, p.d / 2],
  draw(p, S) {
    const m = RNBX.waveoptics.MASKS[p.mKind] || {}, h = p.d / 2, t = p.t;
    if (!m.amp || p.mKind === 'zernike') {                                      // a phase plate: glass with a stepped relief
      let s = H.rect(S, -t / 2, -h, t, p.d, S.fill('glass'), 'rx="0.15"');
      for (let i = 0; i < 6; i++) s += `<rect x="${n(t / 2)}" y="${n(-h * 0.7 + i * h * 1.4 / 6)}" width="${n(0.12 + 0.12 * (i % 3))}" height="${n(h * 1.4 / 6)}" fill="${U.mix('#2a3b55', '#c9d6ea', (i % 3) / 2)}" stroke="none"/>`;
      return s;
    }
    // an opaque plate with openings where the pattern has them (not to scale)
    const gaps = { slit: [[0, 0.5]], double: [[-0.75, 0.32], [0.75, 0.32]], pinholes: [[-0.75, 0.32], [0.75, 0.32]], circle: [[0, 0.7]], rect: [[0, 0.7]], ring: [[-0.9, 0.35], [0.9, 0.35]], stop: [[-1.9, 1.3], [1.9, 1.3]], knife: [[h / 2, h / 2]], multi: [-2, -1, 0, 1, 2].map(k => [k * 0.8, 0.2]), zone: [[0, 0.6], [-1.3, 0.25], [1.3, 0.25], [-2.1, 0.16], [2.1, 0.16]] }[p.mKind] || [[0, 0.5]];
    const cuts = gaps.map(([c, w]) => [Math.max(-h, c - w), Math.min(h, c + w)]).sort((a, b) => a[0] - b[0]);
    let s = '', y = -h;
    cuts.concat([[h, h]]).forEach(([a, b]) => { if (a - y > 0.02) s += H.rect(S, -t / 2, y, t, a - y, S.fill('black')); y = b; });
    return s;
  },
  optics: p => [{ kind: 'pass', a: [0, -p.d / 2], b: [0, p.d / 2], mask: p }],
  solid: (p, bh) => [{ kind: 'cyl', x: [-p.t / 2, p.t / 2], r: [p.d / 2, p.d / 2], mat: (RNBX.waveoptics.MASKS[p.mKind] || {}).amp && p.mKind !== 'zernike' ? 'anod' : 'glass' }],
});

/* ================= Modulators & nonlinear ================= */
boxDevice('aom', 'Acousto-optic modulator', 'AOM', 'Modulators & nonlinear', {
  keywords: 'aom acousto optic modulator deflector frequency shifter bragg',
  defaults: { L: 9, H: 5.5, angle: 4, eff: 0.8, order: 1, drive: 'angle', rf: 80, vel: 4200 },
  params: [{ key: 'drive', label: 'Set by', type: 'select', options: [['angle', 'Deflection angle'], ['rf', 'RF frequency (Bragg: θ = λf / v)']] },
    { key: 'angle', label: 'Deflection angle', type: 'number', unit: '°', min: 0.1, max: 30, step: 0.1, show: p => p.drive !== 'rf' },
    { key: 'rf', label: 'RF frequency', type: 'number', unit: 'MHz', min: 1, max: 2000, step: 1, animatable: true, show: p => p.drive === 'rf', hint: 'the first order is also shifted by this frequency' },
    { key: 'vel', label: 'Acoustic velocity', type: 'number', unit: 'm/s', min: 500, max: 12000, step: 10, show: p => p.drive === 'rf', hint: 'TeO₂ ≈ 4200, fused silica ≈ 5960, quartz ≈ 5720' },
    { key: 'order', label: 'Diffraction order', type: 'select', options: [[1, '+1'], [-1, '−1']] },
    { key: 'eff', label: 'First-order efficiency', type: 'range', min: 0, max: 1, step: 0.01 }],
  mat3d: 'glass',
  draw(p, S) {
    let s = H.rect(S, -p.L / 2, -p.H / 2, p.L, p.H, S.fill('glass'), S.shaded ? '' : 'fill-opacity="0.85"');
    s += H.rect(S, -p.L / 2, p.H / 2, p.L, 1, S.fill('gold'));
    for (let i = 1; i < 6; i++) s += H.line(S, -p.L / 2 + i * p.L / 6, -p.H / 2 + 0.6, -p.L / 2 + i * p.L / 6, p.H / 2 - 0.4, 'stroke-dasharray="0.5 0.45"', 0.5, '#5b7fa6');
    return s;
  },
  optics: p => [{ kind: 'aom', a: [0, -p.H / 2], b: [0, p.H / 2], angle: p.angle, eff: p.eff, order: Number(p.order), rf: p.drive === 'rf' ? p.rf : 0, vel: p.vel }],
  solid: (p, bh) => [{ kind: 'box', x: [-p.L / 2, p.L / 2], y: [-p.H / 2, p.H / 2], z: [bh - p.H / 2, bh + p.H / 2], mat: 'glass' }, { kind: 'box', x: [-p.L / 2, p.L / 2], y: [-p.H / 2, p.H / 2], z: [bh + p.H / 2, bh + p.H / 2 + 0.8], mat: 'gold' }],
});
boxDevice('eom', 'Electro-optic modulator', 'EOM', 'Modulators & nonlinear', {
  keywords: 'eom electro optic modulator pockels cell phase',
  defaults: { L: 11, H: 5, retardance: 90, angle: 45 },
  params: [{ key: 'retardance', label: 'Induced retardance', type: 'number', unit: '°', min: 0, max: 360, step: 1, animatable: true },
    { key: 'angle', label: 'Crystal axis', type: 'number', unit: '°', min: -180, max: 180, step: 1 }],
  draw(p, S) {
    let s = H.rect(S, -p.L / 2, -p.H / 2, p.L, p.H, S.fill('crystal'));
    s += H.rect(S, -p.L / 2 + 1, -p.H / 2 - 0.7, p.L - 2, 0.7, S.fill('gold')) + H.rect(S, -p.L / 2 + 1, p.H / 2, p.L - 2, 0.7, S.fill('gold'));
    return s;
  },
  mat3d: 'crystal',
  variants: [{ name: 'Pockels cell', abbr: 'PC', props: { L: 8, H: 6, retardance: 180 }, keywords: 'pockels cell q switch pulse picker half wave voltage' }],
  optics: p => [{ kind: 'waveplate', a: [0, -p.H / 2], b: [0, p.H / 2], angle: p.angle, retardance: p.retardance }],
});
boxDevice('crystal', 'Nonlinear crystal', 'BBO', 'Modulators & nonlinear', {
  keywords: 'nonlinear crystal shg bbo lbo ktp ppln harmonic generation frequency doubling',
  defaults: { L: 5, H: 5, eff: 0.3, harmonic: 2, effMode: 'set', thick: 1, deff: 2, nc: 1.66, gvm: 194 },
  params: [{ key: 'harmonic', label: 'Harmonic order', type: 'select', options: [[2, 'Second (SHG, λ/2)'], [3, 'Third (THG, λ/3)']] },
    { key: 'effMode', label: 'Efficiency', type: 'select', options: [['set', 'Set by hand'], ['calc', 'Calculated from pulse and focus']], show: p => +p.harmonic === 2, hint: 'phase matched, second harmonic only; the preset numbers are for BBO at 800 nm' },
    { key: 'eff', label: 'Conversion efficiency', type: 'range', min: 0, max: 1, step: 0.01, show: p => p.effMode !== 'calc' || +p.harmonic !== 2 },
    { key: 'thick', label: 'Crystal thickness (real)', type: 'number', unit: 'mm', min: 0.001, max: 100, step: 0.1, show: p => p.effMode === 'calc' && +p.harmonic === 2 },
    { key: 'deff', label: 'Nonlinear coefficient d_eff', type: 'number', unit: 'pm/V', min: 0.001, max: 200, step: 0.1, show: p => p.effMode === 'calc' && +p.harmonic === 2 },
    { key: 'nc', label: 'Refractive index', type: 'number', min: 1, max: 5, step: 0.01, show: p => p.effMode === 'calc' && +p.harmonic === 2 },
    { key: 'gvm', label: 'Group delay between the colours', type: 'number', unit: 'fs/mm', min: -5000, max: 5000, step: 1, show: p => p.effMode === 'calc' && +p.harmonic === 2, hint: 'BBO, 800 → 400 nm: 194 fs/mm' }],
  variants: [{ name: 'PPLN crystal', abbr: 'PPLN', props: { L: 12, H: 3 }, keywords: 'ppln periodically poled' }],
  mat3d: 'crystal',
  draw(p, S) {
    let s = H.rect(S, -p.L / 2, -p.H / 2, p.L, p.H, S.fill('crystal'));
    for (let x = -p.L / 2 + 0.9; x < p.L / 2; x += 0.9) s += H.line(S, x, -p.H / 2, x - 0.6, p.H / 2, '', 0.35, '#b56f93');
    return s + H.sheen(S, -p.L / 2, -p.H / 2, p.L, p.H * 0.4);
  },
  optics: p => [{ kind: 'shg', a: [0, -p.H / 2], b: [0, p.H / 2], eff: p.eff, harmonic: Number(p.harmonic), calc: p.effMode === 'calc' ? { L: +p.thick || 1, deff: +p.deff || 0, n: +p.nc || 1.66, gvm: +p.gvm || 0 } : null }],
});
boxDevice('spdc', 'Photon-pair crystal (SPDC)', 'SPDC', 'Modulators & nonlinear', {
  keywords: 'spdc parametric down conversion photon pair entangled entanglement bell quantum optics signal idler heralded single photon bbo ppktp hong ou mandel',
  defaults: { L: 5, H: 5, state: 'phi+', purity: 0.97, lamS: 0, half: 15, rate: 20000, bw: 3, delay: 0, pumpLc: 1 },
  params: [
    { key: 'state', label: 'Polarisation state', type: 'select', options: () => RNBX.quantum.STATES.map(s => [s[0], s[1]]), hint: 'Signal photon first, then idler. Each photon in its own frame: H in the table plane, V out of it.' },
    { key: 'purity', label: 'Purity (rest is white noise)', type: 'range', min: 0, max: 1, step: 0.01, animatable: true },
    { key: 'lamS', label: 'Signal wavelength (0 = twice the pump)', type: 'number', unit: 'nm', min: 0, max: 12000, step: 1, hint: 'the idler follows from 1/λp = 1/λs + 1/λi' },
    { key: 'half', label: 'Half-angle between the photons (as drawn)', type: 'number', unit: '°', min: 0, max: 80, step: 0.5, hint: '0 = both along the pump' },
    { key: 'rate', label: 'Pairs collected per second and mW of pump', type: 'number', min: 0, max: 1e9, step: 1000 },
    { key: 'bw', label: 'Bandwidth after the filters (FWHM)', type: 'number', unit: 'nm', min: 0.001, max: 300, step: 0.1 },
    { key: 'delay', label: 'Extra path of the signal photon', type: 'number', unit: 'µm', min: -1e6, max: 1e6, step: 1, animatable: true },
    { key: 'pumpLc', label: 'Coherence length of the pump', type: 'number', unit: 'm', min: 0.000001, max: 100000, step: 0.1 }],
  mat3d: 'crystal',
  draw(p, S) {
    let s = H.rect(S, -p.L / 2, -p.H / 2, p.L, p.H, S.fill('crystal')) + H.sheen(S, -p.L / 2, -p.H / 2, p.L, p.H * 0.4);
    const r = Math.min(p.L, p.H), x0 = -r * 0.22, x1 = r * 0.3, y = r * 0.24, k = `fill="none" ${H.stroke(S, 0.8, '#8e3b66')}`;
    return s + `<path d="M ${n(-r * 0.42)} 0 H ${n(x0)} M ${n(x0)} 0 L ${n(x1)} ${n(-y)} M ${n(x0)} 0 L ${n(x1)} ${n(y)}" ${k}/><circle cx="${n(x1)}" cy="${n(-y)}" r="${n(r * 0.05)}" fill="#8e3b66"/><circle cx="${n(x1)}" cy="${n(y)}" r="${n(r * 0.05)}" fill="#8e3b66"/>`;
  },
  optics: p => [{ kind: 'spdc', a: [0, -p.H / 2], b: [0, p.H / 2], lamS: p.lamS, half: p.half, rate: p.rate, bw: p.bw, delay: p.delay, pumpLc: p.pumpLc, pol: +p.purity === 1 ? ({ HH: [0, 0], VV: [1, 1], HV: [0, 1] })[p.state] : null }],
});
boxDevice('opo', 'Optical parametric oscillator', 'OPO', 'Modulators & nonlinear', {
  keywords: 'opo optical parametric oscillator amplifier opa signal idler tunable mid infrared nonlinear',
  defaults: { L: 16, H: 7, signal: 1550, eff: 0.4 },
  params: [{ key: 'signal', label: 'Signal wavelength', type: 'wavelength', unit: 'nm', min: 200, max: 12000, step: 1, animatable: true, hint: 'the idler follows from 1/λp = 1/λs + 1/λi' },
    { key: 'eff', label: 'Conversion (pump depletion)', type: 'range', min: 0, max: 1, step: 0.01 }],
  variants: [{ name: 'Optical parametric amplifier (OPA)', abbr: 'OPA', props: { L: 14, H: 6, signal: 1300 }, keywords: 'opa amplifier' }],
  mat3d: 'dark',
  draw(p, S) {
    let s = H.rect(S, -p.L / 2, -p.H / 2, p.L, p.H, S.fill('dark'), 'rx="0.7"') + H.sheen(S, -p.L / 2, -p.H / 2, p.L, p.H * 0.45, 0.7);
    s += H.rect(S, -p.L * 0.18, -p.H * 0.22, p.L * 0.36, p.H * 0.44, S.fill('crystal'));
    for (const x of [-p.L * 0.38, p.L * 0.38]) s += H.rect(S, x - 0.3, -p.H * 0.32, 0.6, p.H * 0.64, S.fill('mirror'));
    return s;
  },
  // photon energy is shared: the pump splits into signal and idler (power shared in proportion to photon energy)
  optics: p => [{ kind: 'convert', a: [0, -p.H / 2], b: [0, p.H / 2], outs: lp => { const ls = p.signal, li = 1 / (1 / lp - 1 / ls); if (!(ls > lp) || !(li > 0)) return []; return [{ lambda: ls, frac: p.eff * lp / ls }, { lambda: U.round(li, 2), frac: p.eff * lp / li }]; } }],
});
boxDevice('scfiber', 'Supercontinuum fibre', 'SC', 'Modulators & nonlinear', {
  keywords: 'supercontinuum photonic crystal fibre fiber pcf white light generation broadband',
  defaults: { L: 14, H: 5, lmin: 450, lmax: 1600, count: 8, eff: 0.5 },
  params: [{ key: 'lmin', label: 'Shortest wavelength', type: 'wavelength', unit: 'nm', min: 200, max: 5000, step: 5 }, { key: 'lmax', label: 'Longest wavelength', type: 'wavelength', unit: 'nm', min: 250, max: 6000, step: 5 },
    { key: 'count', label: 'Wavelengths drawn', type: 'number', min: 2, max: 16, step: 1 }, { key: 'eff', label: 'Converted fraction', type: 'range', min: 0, max: 1, step: 0.01 }],
  mat3d: 'metal',
  draw(p, S) {
    let s = H.rect(S, -p.L / 2, -p.H / 2, p.L, p.H, S.fill('metal'), 'rx="0.6"') + H.sheen(S, -p.L / 2, -p.H / 2, p.L, p.H * 0.45, 0.6);
    let d = `M ${n(-p.L * 0.4)} 0`;
    for (let k = 0; k < 6; k++) d += ` C ${n(-p.L * 0.4 + p.L * 0.8 * (k + 0.3) / 6)} ${n(-p.H * 0.28)} ${n(-p.L * 0.4 + p.L * 0.8 * (k + 0.7) / 6)} ${n(p.H * 0.28)} ${n(-p.L * 0.4 + p.L * 0.8 * (k + 1) / 6)} 0`;
    return s + `<path d="${d}" fill="none" stroke="#f2b33d" stroke-width="${n(S.lw * 1.6)}"/>`;
  },
  optics: p => [{ kind: 'convert', a: [0, -p.H / 2], b: [0, p.H / 2], outs: () => { const N = Math.max(2, Math.round(p.count)); return Array.from({ length: N }, (_, i) => ({ lambda: U.round(p.lmin + (p.lmax - p.lmin) * i / (N - 1), 1), frac: p.eff / N })); } }],
});

lib.register({
  type: 'chopper', name: 'Optical chopper', abbr: 'CH', category: 'Modulators & nonlinear', keywords: 'chopper lock in modulation wheel',
  defaults: { r: 5 }, params: [{ key: 'r', label: 'Wheel radius', type: 'number', unit: 'mm', min: 2, max: 30, step: 0.5 }],
  labelPos: [0, 8],
  bbox: p => [-0.6, -p.r * 2, 0.6, 0.6],
  draw(p, S) {
    // edge-on wheel above the beam with a motor body
    let s = H.rect(S, -0.35, -p.r * 2, 0.7, p.r * 2 + 0.3, S.fill('black'));
    s += H.rect(S, 0.35, -p.r - 1.2, 2.2, 2.4, S.fill('dark'), 'rx="0.4"');
    return s;
  },
  optics: () => [],
  solid: (p, bh) => [{ kind: 'cyl', x: [-0.25, 0.25], r: [p.r, p.r], mat: 'anod', cz: bh + p.r * 0.75 }, { kind: 'box', x: [0.25, 2.6], y: [-1.2, 1.2], z: [bh + p.r * 0.75 - 1.2, bh + p.r * 0.75 + 1.2], mat: 'dark' }],
});
})();
