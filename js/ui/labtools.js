/* ═══════════════════════════════════════════════════════════
   RNBeamX — ui/labtools.js
   Lab tools: answers about the traced setup, beyond the figure.
   - Beam path report: element by element along the main beam
     (distance, power, Gaussian radius and wavefront, polarisation).
   - Optimiser: adjusts chosen positions, angles and settings to
     reach a goal (the search itself is engine/optimise.js).
   - Wave optics: the light pattern at a detector, its cuts, phase and
     the map along the beam (the calculation is engine/waveoptics.js).
   - Ultrafast: pulse, spectrum, correlations and FROG at any part, the
     dispersion by part, time zero (the calculation is engine/ultrafast.js).
   - Quantum: singles and coincidences of photon pairs, scans, Bell test
     (the calculation is engine/quantum.js).
   - Tolerances: Monte Carlo placement and angle errors, the spread
     of power and beam position at a detector, and which parts
     are the most sensitive.
   - Parts list (bill of materials) as CSV.
   - Laser safety: MPE, eyewear OD and NOHD for every source.
   - Cavity designer: stability, mode, FSR, finesse, with sketches.
   The analysis functions are pure (doc in, numbers out) and tested;
   the dialog only shows them.
═══════════════════════════════════════════════════════════ */
(function () {
'use strict';
const RNBX = window.RNBX, U = RNBX.util, V = U.v, lib = RNBX.lib, S = RNBX.state, D = RNBX.dom, el = D.el;
const LT = RNBX.labtools = {};
const LC = () => RNBX.labcalc;

const nameOf = o => {
  const d = lib.get(o.type) || {};
  const lab = o.label && o.label.text ? RNBX.text.fill(o.label.text, o.props).replace(/[_^{}\\]/g, '') : '';
  return lab || o.props.name || o.kindName || d.name || o.type;
};
const fmtLen = mm => !Number.isFinite(mm) ? '∞' : mm === 0 ? '0 mm' : Math.abs(mm) >= 1 ? U.fmt(mm, 3) + ' mm' : U.fmt(mm * 1000, 2) + ' µm';
const fmtP = P => P >= 1000 ? U.fmt(P / 1000, 3) + ' W' : P >= 1 ? U.fmt(P, 3) + ' mW' : P >= 1e-3 ? U.fmt(P * 1000, 3) + ' µW' : (P >= 1e-6 || !P ? U.fmt(P * 1e6, 3) + ' nW' : P >= 1e-9 ? U.fmt(P * 1e9, 3) + ' pW' : U.fmt(P * 1e12, 3) + ' fW');
const fmtHz = f => f >= 1e9 ? U.fmt(f / 1e9, 3) + ' GHz' : f >= 1e6 ? U.fmt(f / 1e6, 3) + ' MHz' : f >= 1e3 ? U.fmt(f / 1e3, 3) + ' kHz' : U.fmt(f, 3) + ' Hz';
const csvCell = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
LT.csv = rows => rows.map(r => r.map(csvCell).join(',')).join('\n') + '\n';
const isOptical = o => { const d = lib.get(o.type); return d && !o.hidden && !o.drawOnly && (d.optics || d.source) && !d.connection && !d.annotation; };
const sources = doc => doc.objects.filter(o => { const d = lib.get(o.type); return d && d.source && !o.hidden && !o.drawOnly; });

/* ---------- beam path report ----------
   Follows the strongest continuation from the source: each segment that starts
   where the last one ended. Rows are the elements the beam meets.           */
LT.beamPath = (doc, srcId, tr) => {
  tr = tr || RNBX.trace(doc);
  const sc = doc.style.scale || 10;
  const segs = tr.segments.filter(s => s.src === srcId && !s.ghost && !s.vertical);
  if (!segs.length) return { rows: [], lambda: null };
  const lam = segs.reduce((a, b) => (b.P > a.P ? b : a)).lambda;
  const mine = segs.filter(s => s.lambda === lam);
  const objs = (lib.expandIfNeeded ? lib.expandIfNeeded(doc.objects) : doc.objects).filter(o => !o.hidden && lib.get(o.type) && !lib.get(o.type).connection);
  const at = p => {
    let best = null;
    objs.forEach(o => { const b = lib.worldBox(o), m = 0.6; if (p[0] >= b[0] - m && p[0] <= b[2] + m && p[1] >= b[1] - m && p[1] <= b[3] + m) { const a = (b[2] - b[0]) * (b[3] - b[1]); if (!best || a < best.a) best = { o, a }; } });
    return best ? best.o : null;
  };
  const rows = [];
  let cur = mine.filter(s => s.s0 < 1e-9).sort((a, b) => b.P - a.P)[0];
  const seen = new Set();
  const lamMm = lam * 1e-6;
  const src = doc.objects.find(o => o.id === srcId);
  rows.push({ el: src ? nameOf(src) : 'Source', type: src ? src.type : '', z: 0, P: cur ? cur.P : 0, w: cur && cur.q0 ? RNBX.optics.qRadius(cur.q0, lamMm, cur.M2, cur.nmed) : null, R: cur && cur.q0 ? 1 / RNBX.optics.cdiv({ re: 1, im: 0 }, cur.q0).re : null, pol: cur && cur.E ? RNBX.optics.describePol(RNBX.optics.stokes({ pfields: { a: cur.E } })) : (cur ? 'unpolarised' : '') });
  while (cur && !seen.has(cur) && rows.length < 200) {
    seen.add(cur);
    const z = (cur.s0 + cur.len) * sc;
    let w = null, R = null;
    if (cur.q0) { const q = RNBX.optics.qProp(cur.q0, cur.len * sc); w = RNBX.optics.qRadius(q, lamMm, cur.M2, cur.nmed); const iq = RNBX.optics.cdiv({ re: 1, im: 0 }, q); R = Math.abs(iq.re) < 1e-12 ? Infinity : 1 / iq.re; }
    const o = cur.end === 'hit' ? at(cur.b) : null;
    // strongest continuation; on a tie (a 50:50 split) prefer the branch that does not return to the source
    const back = q => { const e = q.end === 'hit' ? at(q.b) : null; return e && e.id === srcId ? 1 : 0; };
    const next = mine.filter(s => !seen.has(s) && V.dist(s.a, cur.b) < 1e-6 && s.s0 >= cur.s0 + cur.len - 1e-6).sort((a, b) => (Math.abs(b.P - a.P) > 1e-9 * Math.max(a.P, b.P) ? b.P - a.P : back(a) - back(b)))[0];
    if (cur.kind !== 'inside' || !next) rows.push({ el: o ? nameOf(o) : cur.end === 'open' ? '(leaves the figure)' : '—', type: o ? o.type : '', id: o ? o.id : null, z, P: cur.P, w, R, inside: cur.kind === 'inside', pol: cur.E ? RNBX.optics.describePol(RNBX.optics.stokes({ pfields: { a: cur.E } })) : 'unpolarised' });
    cur = next;
  }
  // successive segments inside one element report once
  const out = rows.filter((r, i) => i === 0 || !(r.id && rows[i - 1].id === r.id && rows[i - 1].inside));
  return { rows: out, lambda: lam, gaussian: doc.style.beamModel === 'gaussian' };
};
LT.beamPathCsv = rep => LT.csv([['#', 'Element', 'Distance from source (mm)', 'Power (mW)', 'Beam radius 1/e² (mm)', 'Wavefront radius (mm)', 'Polarisation']].concat(
  rep.rows.map((r, i) => [i, r.el, U.round(r.z, 4), U.round(r.P, 6), r.w == null ? '' : U.round(r.w, 6), r.R == null ? '' : Number.isFinite(r.R) ? U.round(r.R, 3) : 'inf', r.pol])));

/* ---------- tolerance analysis ----------
   σ_pos (physical mm) and σ_ang (mrad) applied to every optical part (Gaussian,
   seeded so a run repeats). At the detector: power and where the strongest beam
   lands along the detector face (physical mm). Sensitivity: each part turned by
   +δ alone, the beam movement per mrad and the power change.                   */
LT.landing = (doc, tr, det) => {
  const h = tr.hits[det.id];
  if (!h || !(h.P > 0)) return { P: 0, y: null };
  const img = (h.img || []).slice().sort((a, b) => b.P - a.P)[0];
  const ax = U.dirToWorld(det, [0, 1]);
  const y = img ? V.dot(V.sub(img.o, [det.x, det.y]), ax) * (doc.style.scale || 10) : null;
  return { P: h.P, y };
};
const gauss = rnd => { let u = 0, v = 0; while (u === 0) u = rnd(); v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const rng = seed => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
LT.tolerance = async (doc, { detId, trials = 200, sigmaPos = 0.1, sigmaAng = 0.5, delta = 1, seed = 7, onProgress } = {}) => {
  const base = JSON.parse(JSON.stringify(doc));
  const det = base.objects.find(o => o.id === detId);
  if (!det) throw new Error('Choose a detector.');
  const sc = base.style.scale || 10;
  const nominal = LT.landing(base, RNBX.trace(base), det);
  const parts = base.objects.filter(o => isOptical(o) && o.id !== detId);
  const rnd = rng(seed), Ps = [], Ys = [];
  let missed = 0;
  for (let i = 0; i < trials; i++) {
    const d = JSON.parse(JSON.stringify(base));
    d.objects.forEach(o => { if (!parts.some(p => p.id === o.id)) return; o.x += gauss(rnd) * sigmaPos / sc; o.y += gauss(rnd) * sigmaPos / sc; o.rot = (o.rot || 0) + U.deg(gauss(rnd) * sigmaAng * 1e-3); });
    const L = LT.landing(d, RNBX.trace(d), d.objects.find(o => o.id === detId));
    Ps.push(L.P); if (L.y == null) missed++; else Ys.push(L.y);
    if (onProgress && i % 20 === 19) { onProgress((i + 1) / trials); await new Promise(r => setTimeout(r, 0)); }
  }
  const mean = a => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
  const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / Math.max(1, a.length - 1)); };
  const sorted = Ps.slice().sort((a, b) => a - b), pct = q => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))];
  // one part at a time, turned by +δ mrad
  const sens = parts.map(p => {
    const d = JSON.parse(JSON.stringify(base)), q = d.objects.find(o => o.id === p.id);
    q.rot = (q.rot || 0) + U.deg(delta * 1e-3);
    const L = LT.landing(d, RNBX.trace(d), d.objects.find(o => o.id === detId));
    return { id: p.id, name: nameOf(p), dy: L.y == null || nominal.y == null ? null : (L.y - nominal.y) / delta, dP: nominal.P > 0 ? (L.P - nominal.P) / nominal.P : 0, lost: L.P <= 0 && nominal.P > 0 };
  }).sort((a, b) => (b.lost - a.lost) || (Math.abs(b.dy || 0) - Math.abs(a.dy || 0)));
  return { nominal, trials, sigmaPos, sigmaAng, meanP: mean(Ps), sdP: sd(Ps), p5: pct(0.05), sdY: Ys.length > 1 ? sd(Ys) : 0, meanY: mean(Ys), missed, sens, parts: parts.length };
};

/* ---------- parts list ---------- */
const KEY_PARAMS = ['lambda', 'power', 'f', 'efl', 'd', 'D', 't', 'R', 'mat', 'angle', 'cutoff', 'edge', 'center', 'lines', 'fiberType', 'length', 'gdd', 'NA', 'mag'];
LT.partsList = doc => {
  const rows = new Map();
  (lib.expandIfNeeded ? lib.expandIfNeeded(doc.objects) : doc.objects).forEach(o => {
    const d = lib.get(o.type);
    if (!d || o.hidden || d.annotation || o.type === 'group') return;
    if (d.connection && o.type !== 'fiber') return;
    if (!d.optics && !d.source && o.type !== 'fiber' && !/Detectors|Mechanics|optomech|Sources/i.test(d.category || '')) return;
    const spec = KEY_PARAMS.filter(k => o.props[k] != null && o.props[k] !== '' && !(k === 'gdd' && !o.props[k]) && (d.params || []).some(p => p.key === k)).map(k => {
      const p = d.params.find(q => q.key === k);
      let v = o.props[k];
      if (p.type === 'select' && p.options) { const opts = typeof p.options === 'function' ? p.options(o.props) : p.options; const hit = (opts || []).find(x => Array.isArray(x) && x[0] === v); if (hit) v = hit[1]; }
      return `${p.label.replace(/\s*\(.*?\)/g, '')} ${v}${p.unit ? ' ' + p.unit : ''}`;
    }).join('; ');
    const key = (o.kindName || d.name) + '|' + spec;
    const r = rows.get(key) || { name: o.kindName || d.name, category: d.category || '', spec, qty: 0, labels: [] };
    r.qty++;
    const lab = o.label && o.label.show !== false && o.label.text ? nameOf(o) : '';
    if (lab && !r.labels.includes(lab)) r.labels.push(lab);
    rows.set(key, r);
  });
  return [...rows.values()].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
};
LT.partsCsv = list => LT.csv([['Qty', 'Part', 'Category', 'Specification', 'Labels in the figure']].concat(list.map(r => [r.qty, r.name, r.category, r.spec, r.labels.join(' ')])));

/* ---------- laser safety ---------- */
LT.sourceSafetyDefaults = (doc, o) => {
  const p = o.props, sc = doc.style.scale || 10, gm = doc.style.gaussMag || 10;
  const lam = p.lambda || (p.lmin && p.lmax ? (p.lmin + p.lmax) / 2 : 532);
  const beam = Math.max(0.05, (p.beamWidth || 0.7) * sc / gm);                         // physical 1/e² diameter (mm)
  const diff = 2 * (p.M2 || 1) * lam * 1e-6 / (Math.PI * beam / 2) * 1e3;              // full-angle diffraction divergence (mrad)
  const set = Math.abs(p.divergence || 0) * 2 * Math.PI / 180 * 1e3;
  return { P: p.power == null ? 1 : p.power, lambda: lam, beam, div: Math.max(diff, set), t: lam >= 400 && lam < 700 ? 0.25 : 10, pulsed: !!p.pulsed };
};

/* ---------- cavity sketches ---------- */
LT.cavitySvg = c => {
  if (!c.mode) return '';
  const W = 300, Hh = 90, L = c.L, wMax = Math.max(c.mode.w1, c.mode.w2, c.mode.w0) * 1.15, x = z => 20 + z / L * (W - 40), y = w => Hh / 2 - w / wMax * (Hh / 2 - 8);
  let top = '', bot = '';
  for (let i = 0; i <= 80; i++) { const z = i / 80 * L, w = c.mode.w0 * Math.sqrt(1 + Math.pow((z - c.mode.z1) / c.mode.zR, 2)); top += (i ? ' L ' : 'M ') + x(z).toFixed(1) + ' ' + y(w).toFixed(1); bot += (i ? ' L ' : 'M ') + x(z).toFixed(1) + ' ' + (Hh - y(w)).toFixed(1); }
  const mir = (xx, R, side) => { const r = Hh / 2 - 4, s = !R ? 0 : Math.max(-6, Math.min(6, 600 / R)) * side; return `<path d="M ${xx} 4 Q ${xx + s} ${Hh / 2} ${xx} ${Hh - 4}" fill="none" stroke="currentColor" stroke-width="2.4"/>`; };
  return `<svg viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}" class="lt-svg" role="img" aria-label="Cavity mode envelope"><line x1="20" y1="${Hh / 2}" x2="${W - 20}" y2="${Hh / 2}" stroke="#9aa1ab" stroke-width="0.6" stroke-dasharray="3 3"/><path d="${top}" fill="none" stroke="#d62728" stroke-width="1.4"/><path d="${bot}" fill="none" stroke="#d62728" stroke-width="1.4"/><line x1="${x(c.mode.z1)}" y1="${y(c.mode.w0) - 4}" x2="${x(c.mode.z1)}" y2="${Hh - y(c.mode.w0) + 4}" stroke="#d62728" stroke-width="0.6"/>${mir(20, c.R1, 1)}${mir(W - 20, c.R2, -1)}</svg>`;
};
LT.stabilitySvg = c => {
  const Wd = 150, s = 30, cx = Wd / 2, cy = Wd / 2, X = g => cx + g * s, Y = g => cy - g * s;
  let path = '';
  [[0.34, 2.2], [-2.2, -0.34]].forEach(([a, b]) => { let d = ''; for (let i = 0; i <= 40; i++) { const g1 = a + (b - a) * i / 40, g2 = 1 / g1; if (Math.abs(g2) > 2.3) continue; d += (d ? ' L ' : 'M ') + X(g1).toFixed(1) + ' ' + Y(g2).toFixed(1); } path += `<path d="${d}" fill="none" stroke="#5b8def" stroke-width="1.2"/>`; });
  const g1 = Math.max(-2.3, Math.min(2.3, c.g1)), g2 = Math.max(-2.3, Math.min(2.3, c.g2));
  return `<svg viewBox="0 0 ${Wd} ${Wd}" width="${Wd}" height="${Wd}" class="lt-svg" role="img" aria-label="Stability diagram"><rect x="${X(0)}" y="${Y(1)}" width="${s}" height="${s}" fill="#5b8def" opacity="0.12"/><rect x="${X(-1)}" y="${Y(0)}" width="${s}" height="${s}" fill="#5b8def" opacity="0.12"/><line x1="4" y1="${cy}" x2="${Wd - 4}" y2="${cy}" stroke="#9aa1ab" stroke-width="0.6"/><line x1="${cx}" y1="4" x2="${cx}" y2="${Wd - 4}" stroke="#9aa1ab" stroke-width="0.6"/>${path}<text x="${Wd - 6}" y="${cy - 4}" font-size="9" text-anchor="end" fill="currentColor">g₁</text><text x="${cx + 4}" y="12" font-size="9" fill="currentColor">g₂</text><circle cx="${X(g1)}" cy="${Y(g2)}" r="4" fill="${c.stable ? '#2ca02c' : '#d62728'}"/></svg>`;
};

/* ================= dialog ================= */
const TABS = [['path', 'Beam path'], ['opt', 'Optimiser'], ['wave', 'Wave optics'], ['pulse', 'Ultrafast'], ['quant', 'Quantum'], ['tol', 'Tolerances'], ['bom', 'Parts list'], ['safety', 'Laser safety'], ['cavity', 'Cavity designer']];
const table = (head, rows) => el('table', { class: 'lt-tab' }, el('tr', {}, head.map(h => el('th', { text: h }))), rows.map(r => el('tr', {}, r.map(c => el('td', typeof c === 'string' || typeof c === 'number' ? { text: String(c) } : {}, typeof c === 'object' && c ? c : null)))));
const numField = (label, value, attrs, unit) => { const inp = el('input', Object.assign({ type: 'number', value, step: 'any' }, attrs || {})); return { inp, row: el('div', { class: 'field' }, el('label', {}, label + (unit ? ` (${unit})` : '')), inp) }; };
const btn = (text, onclick, primary) => el('button', { class: 'btn' + (primary ? ' primary' : ''), type: 'button', text, onclick });
const note = text => el('div', { class: 'note', text });

const pane = {};
pane.path = box => {
  const doc = S.doc, srcs = sources(doc);
  if (!srcs.length) { box.append(note('Add a light source first: the report follows its beam element by element.')); return; }
  const sel = el('select', {}, srcs.map(o => el('option', { value: o.id, text: nameOf(o) })));
  const out = el('div', {});
  let rep = null;
  const run = () => {
    rep = LT.beamPath(S.doc, sel.value);
    out.innerHTML = '';
    if (!rep.rows.length) { out.append(note('This source emits no traced beam.')); return; }
    out.append(note(`Main beam at ${U.fmt(rep.lambda, 1)} nm, following the strongest branch at every split. Distances are physical (figure scale 1 : ${S.doc.style.scale || 10}).` + (rep.gaussian ? '' : ' Switch the beam model to Gaussian (Figure style) for beam radii and wavefront curvature.')));
    out.append(table(['#', 'Element', 'Distance', 'Power', 'Radius (1/e²)', 'Wavefront R', 'Polarisation'], rep.rows.map((r, i) => [i, r.el, fmtLen(r.z), fmtP(r.P), r.w == null ? '—' : fmtLen(r.w), r.R == null ? '—' : fmtLen(r.R), r.pol])));
  };
  sel.onchange = run;
  box.append(el('div', { class: 'field' }, el('label', {}, 'Source'), sel), out);
  run();
  return [btn('Download CSV', () => rep && U.download(new Blob([LT.beamPathCsv(rep)], { type: 'text/csv' }), 'beam_path.csv'))];
};
/* optimiser: goal → what may change (suggested, editable) → before and after → apply as one undo step */
const num = (v, u) => u === 'mm' ? fmtLen(v) : U.fmt(v, 4) + (u ? (u === '°' ? '' : ' ') + u : '');
const roomText = v => { if (!v.room) return 'whole range'; const [a, b] = v.room, f = x => Number.isFinite(x) ? num(x, v.unit) : 'any'; return Math.abs(a - b) <= 0.05 * Math.max(a, b) ? '± ' + f(Math.min(a, b)) : `−${f(a)} / +${f(b)}`; };
const picture = doc => { try { return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(RNBX.render.build(doc).svg); } catch (e) { return ''; } };
pane.opt = box => {
  const OP = RNBX.optimise, doc = S.doc;
  const goals = OP.GOALS.filter(g => OP.targets(doc, g.id).length);
  if (!goals.length || !sources(doc).length) { box.append(note('Add a light source and a detector (camera, photodiode, screen, spectrometer…) first: the optimiser works towards the light at a detector or in a fibre.')); return; }
  const picked = S.selection.map(RNBX.getObj).filter(Boolean);
  const gSel = el('select', { 'aria-label': 'Goal' }, goals.map(g => el('option', { value: g.id, text: g.name })));
  const tSel = el('select', { 'aria-label': 'Target' }), val = numField('Value', 1, { min: 0 });
  const list = el('div', {}), add = el('select', { 'aria-label': 'Add something to adjust' }), out = el('div', { 'aria-live': 'polite' });
  const all = el('input', { type: 'checkbox', checked: 'checked' });
  let vars = [], running = false, stop = false, last = null;
  const goal = () => ({ id: gSel.value, target: tSel.value, value: +val.inp.value, all: all.checked });
  const clear = () => { last = null; out.innerHTML = ''; use.disabled = true; };
  const drawVars = () => {
    list.innerHTML = '';
    if (!vars.length) list.append(note('Nothing chosen yet. Add what may be adjusted below.'));
    else list.append(table(['Adjust', 'Now', 'From', 'To', ''], vars.map(v => {
      const f = k => el('input', { type: 'number', step: 'any', value: U.round(v[k], 4), class: 'lt-num', 'aria-label': `${v.part}, ${v.name}: ${k === 'lo' ? 'from' : 'to'}`, oninput: e => { v[k] = +e.target.value; clear(); } });
      return [`${v.part}: ${v.name}${v.unit ? ` (${v.unit})` : ''}`, v.move ? 'as drawn' : num(v.now, v.unit), f('lo'), f('hi'), D.iconBtn('close', `Do not adjust ${v.part}: ${v.name}`, () => { vars = vars.filter(q => q !== v); drawVars(); clear(); })];
    })));
    const more = OP.allowed(OP.variables(doc), goal()).filter(v => !vars.some(q => q.id === v.id)), by = new Map();
    more.forEach(v => { if (!by.has(v.obj)) by.set(v.obj, []); by.get(v.obj).push(v); });
    add.innerHTML = ''; add.append(el('option', { value: '', text: 'Add something to adjust…' }));
    by.forEach(vs => add.append(el('optgroup', { label: vs[0].part }, vs.map(v => el('option', { value: v.id, text: `${vs[0].part}: ${v.name}` })))));
  };
  const suggest = () => { vars = OP.suggest(doc, goal()); drawVars(); clear(); if (!vars.length) list.append(note('No single adjustment changes this result. Add parts by hand, or check that the light can reach the target.')); };
  const setGoal = () => {
    const g = OP.goal(gSel.value), ts = OP.targets(doc, g.id), was = tSel.value, tr = RNBX.canvas.trace || RNBX.trace(doc);
    tSel.innerHTML = ''; ts.forEach(o => tSel.append(el('option', { value: o.id, text: OP.nameOf(o) + (g.target === 'det' && !tr.hits[o.id] ? ' (no light now)' : '') })));
    const pre = ts.find(o => o.id === was) || ts.find(o => picked.includes(o)) || ts.find(o => tr.hits[o.id] && o.type !== 'beamdump') || ts[0]; tSel.value = pre.id;
    val.row.style.display = g.value ? '' : 'none';
    if (g.value) { val.row.querySelector('label').textContent = `${g.value.label} (${g.value.unit})`; const m = OP.measure(doc, goal(), tr); val.inp.value = g.id === 'level' && m && m.Psrc ? U.round(m.Psrc / 4, 3) : g.value.def; }
    suggest();
  };
  gSel.onchange = setGoal; tSel.onchange = suggest; all.onchange = suggest; val.inp.oninput = clear;
  add.onchange = () => { const v = OP.variables(doc).find(q => q.id === add.value); if (v) { vars.push(v); drawVars(); clear(); } };
  const rows = (g, a, b) => {
    const r = [], line = (t, f, k) => { if ((a[k] != null || b[k] != null)) r.push([t, a[k] == null ? '—' : f(a[k]), b[k] == null ? '—' : f(b[k])]); };
    const pc = m => m.Psrc > 0 ? ` (${U.fmt(m.P / m.Psrc * 100, 2)} % of the source)` : '';
    if (g.id === 'couple') { line('Coupling efficiency', v => U.fmt(v * 100, 2) + ' %', 'eta'); r.push(['Power in the fibre', fmtP(a.P) + pc(a), fmtP(b.P) + pc(b)]); }
    else r.push(['Power', fmtP(a.P) + pc(a), fmtP(b.P) + pc(b)]);
    if (g.id === 'bright' || g.id === 'darkfringe') line('Power with interference', fmtP, 'Pcoh');
    if (a.unlit && (a.unlit.n || b.unlit.n)) { const f = u => u.n ? u.names.slice(0, 4).join(', ') + (u.n > 4 ? ` and ${u.n - 4} more` : '') : 'none'; r.push(['Parts without light', f(a.unlit), f(b.unlit)]); }
    line('Beam passes the target at', v => fmtLen(v), 'miss');
    line('Offset from the centre', v => fmtLen(v), 'yRms');
    if (g.id === 'align') line('Angle of incidence', v => U.fmt(v, 4) + '°', 'angleRms');
    if (b.spotKind) line('Spot: ' + b.spotKind, fmtLen, 'spot');
    return r;
  };
  const go = btn('Optimise', async () => {
    if (running) { stop = true; return; }
    running = true; stop = false; clear(); go.textContent = 'Stop';
    const prog = note('Searching…'); out.append(prog);
    try {
      const g = goal(), r = await OP.run(doc, { goal: g, vars, cancelled: () => stop || !document.contains(box), onProgress: f => { prog.textContent = `Searching… ${Math.round(f * 100)} %`; } });
      out.innerHTML = '';
      if (!r.improved) out.append(note(r.reached ? 'The setup is already at the best point within these ranges. Nothing to change.' : 'No light could be brought to the target within these ranges. Widen them, or add the part that steers the beam.'));
      else {
        last = r; use.disabled = false;
        if (!r.reached) out.append(note('The beam came closer but still misses the target. Widen the ranges, or add another mirror to adjust.'));
      }
      out.append(table(['', 'Before', 'After'], rows(g, r.before, r.after)));
      if (r.improved) {
        const hasRoom = r.vars.some(v => v.room != null);
        out.append(table(['Adjusted', 'New value'].concat(hasRoom ? ['Room for error'] : []), r.vars.map(v => [`${v.part}: ${v.name}`, (!v.changed ? 'left as it is' : v.move ? (v.value > 0 ? 'by +' : 'by ') + num(v.value, v.unit) : `${num(v.now, v.unit)} → ${num(v.value, v.unit)}`) + (v.atLimit ? ' · at the end of its range: widen it' : '')].concat(hasRoom ? [roomText(v)] : []))));
        if (hasRoom) out.append(note('Room for error: how far that one value can stray before 10 % of the power is lost.'));
        const after = JSON.parse(JSON.stringify(doc)); OP.apply(after, r.vars, r.vars.map(v => v.value));
        out.append(el('div', { class: 'lt-pair' }, [['Before', doc], ['After', after]].map(([t, d]) => el('figure', {}, el('img', { src: picture(d), alt: `The figure ${t.toLowerCase()} optimising` }), el('figcaption', { text: t })))));
      }
      out.append(note(`${r.evals} setups traced. The search is seeded, so the same settings give the same answer.`));
      out.scrollIntoView({ block: 'nearest' });
    } catch (e) { out.innerHTML = ''; out.append(note(e.message)); }
    running = false; go.textContent = 'Optimise';
  }, true);
  const use = btn('Apply to the figure', () => {
    if (!last) return;
    RNBX.history.checkpoint(); OP.apply(S.doc, last.vars, last.vars.map(v => v.value));
    RNBX.changed(); RNBX.inspector.build(); U.track('optimise-apply');
    use.closest('.modal').querySelector('.modal-head .icon-btn').click();
    RNBX.toast('Optimised setup applied', '', { label: 'Undo', fn: () => RNBX.history.undo() });
  });
  use.disabled = true;
  box.append(el('div', { class: 'lt-grid' }, el('div', { class: 'field' }, el('label', {}, 'Goal'), gSel), el('div', { class: 'field' }, el('label', {}, 'Target'), tSel), val.row),
    el('label', { class: 'lt-check' }, all, ' Keep every optic and detector in the beam (no shortcuts past parts)'),
    el('h4', { text: 'What may be adjusted' }), list, el('div', { class: 'lt-add' }, add, btn('Suggest again', suggest)), out);
  if (doc.objects.some(o => o.type === 'fiber') && !goals.some(g => g.id === 'couple')) box.append(note('To optimise light into a fibre, set the fibre\'s Coupling to "Calculated from the beam" first.'));
  setGoal();
  return [go, use];
};
/* wave optics: the pattern at a detector, with diffraction, clipping, masks and interference */
const chart = (x, ys, unit, label) => {
  const W = 420, H = 170, l = 8, b = 30, t = 8, w = W - 2 * l, h = H - b - t, x0 = x[0], x1 = x[x.length - 1], mx = Math.max(...ys.flatMap(y => y.v), 1e-30), step = niceStep((x1 - x0) / 5);
  const X = v => l + (v - x0) / (x1 - x0) * w, Y = v => t + h - v / mx * h, path = v => v.map((q, i) => (i ? 'L' : 'M') + X(x[i]).toFixed(1) + ' ' + Y(q).toFixed(1)).join(' ');
  let s = `<svg viewBox="0 0 ${W} ${H}" class="lt-svg" role="img" aria-label="Cuts through the centre of the pattern"><line x1="${l}" x2="${W - l}" y1="${t + h}" y2="${t + h}" stroke="currentColor" stroke-width="0.8"/>`;
  for (let k = Math.ceil(x0 / step); k * step <= x1; k++) s += `<line x1="${X(k * step)}" x2="${X(k * step)}" y1="${t + h}" y2="${t + h + 4}" stroke="currentColor" stroke-width="0.8"/><text x="${X(k * step)}" y="${t + h + 15}" font-size="10" text-anchor="middle" fill="currentColor">${U.fmt(k * step, 4)}</text>`;
  s += `<text x="${W / 2}" y="${H - 2}" font-size="10" text-anchor="middle" fill="currentColor">${label || `Position (${unit})`}</text>`;
  ys.slice().reverse().forEach(y => { s += `<path d="${path(y.v)}" fill="none" stroke="${y.c}" stroke-width="1.6"${y.dash ? ' stroke-dasharray="4 3"' : ''}/>`; });
  return s + '</svg>';
};
const niceStep = v => { const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
const lenUnit = mm => mm < 0.2 ? ['µm', 1000] : ['mm', 1];
const canvasUrl = (w, h, fill) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'), im = c.createImageData(w, h); fill(im); c.putImageData(im, 0, 0); return cv.toDataURL('image/png'); };
const HUE = t => [0, 1, 2].map(k => { const h = (t * 6 + [5, 3, 1][k]) % 6; return 255 * (1 - Math.max(0, Math.min(h, 4 - h, 1))); });
LT.wavePicture = (r, view, map, colour) => view === 'phase'
  ? canvasUrl(r.n, r.n, im => { for (let i = 0; i < r.n * r.n; i++) { const c = HUE((r.phase[i] / (2 * Math.PI) + 1) % 1), a = Math.min(1, Math.sqrt(r.I[i] / (r.peak || 1)) * 2); c.forEach((v, k) => { im.data[i * 4 + k] = v * a; }); im.data[i * 4 + 3] = 255; } })
  : RNBX.sensor.waveUrl(r, { map, log: view === 'log', colour });
pane.wave = box => {
  const WO = RNBX.waveoptics, doc = S.doc, dets = doc.objects.filter(o => { const d = lib.get(o.type); return d && !o.hidden && d.category === 'Detectors'; });
  if (!dets.length || !sources(doc).length) { box.append(note('Add a laser and a detector (camera, screen, profiler…) first: the light pattern is worked out at the detector. Masks, phase plates and zone plates are in the library under Filters & dispersion.')); return; }
  const tr = RNBX.trace(doc), sel = el('select', { 'aria-label': 'Detector' }, dets.map(o => el('option', { value: o.id, text: nameOf(o) + (tr.hits[o.id] ? '' : ' (no light now)') })));
  const first = S.selection.map(RNBX.getObj).find(o => dets.includes(o)) || dets.find(o => tr.hits[o.id] && o.type !== 'beamdump'); if (first) sel.value = first.id;
  const pick = (name, opts) => el('select', { 'aria-label': name }, opts.map(([v, t]) => el('option', { value: v, text: t })));
  const view = pick('Picture', [['lin', 'Intensity'], ['log', 'Intensity, log scale (40 dB)'], ['phase', 'Phase']]), map = pick('Colours', [['beam', 'Beam colour'], ['viridis', 'Viridis'], ['gray', 'Greyscale']]), grid = pick('Grid', [['256', '256 × 256 (fast)'], ['512', '512 × 512'], ['1024', '1024 × 1024 (slow)']]);
  const fov = numField('Field of view, 0 = automatic', 0, { min: 0 }, 'mm'), out = el('div', { 'aria-live': 'polite' }), colour = c => lib.colorOf(doc, c.lambda, c.color);
  const field = (t, c) => el('div', { class: 'field' }, el('label', {}, t), c);
  let r = null, al = null, timer = null;
  const paint = () => {
    out.innerHTML = '';
    if (!r) { out.append(note(tr.hits[sel.value] ? 'Only ray bundles or light from inside a part reach this detector. Wave optics needs a laser beam.' : 'No beam reaches this detector. Line it up first: the optimiser can do it for you.')); return; }
    if (r.dark) { out.append(note('Everything is blocked on the way: ' + (r.cuts.map(c => c.name).join(', ') || 'no light is left') + '.')); return; }
    const [u, k] = lenUnit(r.F), sig = v => String(+v.toPrecision(4)), L = v => sig(v * k) + ' ' + u, col = colour(r.colours[0]);
    const fig = el('figure', {}, el('img', { src: LT.wavePicture(r, view.value, map.value, colour), class: 'lt-wave', alt: 'Calculated light pattern at the detector' }), el('figcaption', { text: `${L(2 * r.F)} × ${L(2 * r.F)}, seen along the beam` }));
    const cuts = el('div', {}, el('div', { html: chart(r.axis.map(v => v * k), [{ v: r.cx, c: '#d1242f' }, { v: r.cy, c: '#5b8def', dash: true }], u) }),
      el('div', { class: 'lt-key' }, el('span', { html: '<i style="background:#d1242f"></i>in the table plane' }), el('span', { html: '<i style="background:#5b8def"></i>vertical' })),
      table(['', 'In the plane', 'Vertical'], [['Full width at half maximum', L(r.fwx), L(r.fwy)], ['Beam width D4σ (inside the picture)', L(r.d4x), L(r.d4y)]]));
    out.append(el('div', { class: 'lt-pair' }, fig, cuts));
    const rows = [['Power at the detector', r.beams > 1 ? `${fmtP(r.power)} if the beams did not interfere; ${fmtP(r.seen)} in this picture` : fmtP(r.power)], ['Peak irradiance', sig(r.peak * 0.1) + ' W/cm²'], ['Beams added', String(r.beams)]];
    r.cuts.filter(c => c.share < 0.99995).forEach(c => rows.push([`Passes the ${c.name}`, U.fmt(c.share * 100, 3) + ' %']));
    out.append(table(['', 'Value'], rows));
    if (al) {
      const png = canvasUrl(al.nz, al.nx, im => { let m = 0; al.I.forEach(v => { m = Math.max(m, v); }); RNBX.sensor.paint(im, al.nz, al.nx, i => Math.sqrt(al.I[i] / (m || 1)), map.value, col); });
      out.append(el('h4', { text: 'Along the beam, from the last lens, mask or aperture to the detector' }), el('img', { src: png, class: 'lt-along', alt: 'Light in the table plane along the beam' }), el('div', { class: 'lt-ends' }, el('span', { text: 'last element' }), el('span', { text: `${fmtLen(al.L)} long, ${fmtLen(2 * al.H)} high (not to scale; brightness is the square root of the intensity)` }), el('span', { text: 'detector' })));
    }
    r.notes.forEach(t => out.append(note(t)));
  };
  const run = () => {
    out.innerHTML = ''; out.append(note('Calculating…'));
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!document.contains(box)) return;
      try { const N = +grid.value, plan = WO.paths(doc, RNBX.trace(doc), sel.value); r = WO.pattern(plan, { N, n: Math.min(512, N), fov: +fov.inp.value || 0 }); al = r && !r.dark ? WO.along(plan, { N: 256, nz: 260, nx: 130 }) : null; } catch (e) { r = null; out.innerHTML = ''; out.append(note(e.message)); return; }
      paint(); live.disabled = !('showImage' in RNBX.getObj(sel.value).props); put.disabled = csv.disabled = !r || !!r.dark;
    }, 40);
  };
  const put = btn('Put it in the figure', () => {
    if (!r || r.dark) return;
    const det = RNBX.getObj(sel.value), im = RNBX.createObject('image', 0, 0), s = Math.max(16, Math.min(36, S.doc.page.height * 0.35)), bb = lib.worldBox(det);
    Object.assign(im.props, { href: LT.wavePicture(r, view.value, map.value, colour), w: s, h: s, aspect: 1 });
    im.x = U.clamp(bb[2] + 3 + s / 2, s / 2, S.doc.page.width - s / 2); im.y = U.clamp((bb[1] + bb[3]) / 2, s / 2, S.doc.page.height - s / 2);
    RNBX.addObject(im); done('Pattern added as a picture. It does not follow later changes.');
  }, true);
  const live = btn('Keep a live image beside the detector', () => {
    const det = RNBX.getObj(sel.value); RNBX.history.checkpoint(); Object.assign(det.props, { showImage: true, imgModel: 'wave', imgFov: +fov.inp.value || 0, imgMap: map.value });
    RNBX.changed(); RNBX.select([det.id]); done('The detector now shows its wave-optics image and updates as you edit.');
  });
  const csv = btn('Download cuts (CSV)', () => r && U.download(new Blob([LT.csv([['Position (mm)', 'In the table plane (mW/mm²)', 'Vertical (mW/mm²)']].concat(r.axis.map((x, i) => [U.round(x, 6), +r.cx[i].toPrecision(6), +r.cy[i].toPrecision(6)])))], { type: 'text/csv' }), 'light_pattern.csv'));
  const done = msg => { put.closest('.modal').querySelector('.modal-head .icon-btn').click(); RNBX.toast(msg, '', { label: 'Undo', fn: () => RNBX.history.undo() }); };
  sel.onchange = grid.onchange = run; fov.inp.onchange = run; view.onchange = map.onchange = paint;
  box.append(el('div', { class: 'lt-grid' }, field('Detector', sel), field('Picture', view), field('Colours', map), field('Grid', grid), fov.row), out);
  run();
  return [put, live, csv];
};
/* ultrafast pulses: what arrives at a part, where its length comes from, what a pulse measurement would show, two pulses in time */
pane.pulse = box => {
  const UF = RNBX.ultrafast, T = UF.fmtT, sig = v => String(+(+v).toPrecision(3)), si = (v, u) => { const k = v >= 1e9 ? [1e9, 'G'] : v >= 1e6 ? [1e6, 'M'] : v >= 1e3 ? [1e3, 'k'] : [1, '']; return `${sig(v / k[0])} ${k[1]}${u}`; }, field = (t, c) => el('div', { class: 'field' }, el('label', {}, t), c);
  const doc0 = S.doc, tr0 = RNBX.trace(doc0), places = UF.places(doc0, tr0);
  if (!places.length) { box.append(note(doc0.objects.some(o => o.type === 'laser' && o.props.pulsed) ? 'No pulse reaches a part yet. Point the pulsed laser at something, and check that its pulse duration is not 0.' : 'Add a pulsed laser (library: Sources ▸ Pulsed / ultrafast laser) and give it a pulse duration. Templates to start from: Autocorrelator, Dispersion compensation, Pump–probe.')); return; }
  const isEnd = o => ['pulsemeter', 'sample'].includes(o.type), n2 = o => UF.arrivals(tr0, o.id).length > 1;
  const sel = el('select', { 'aria-label': 'Look at the pulse at' }, places.map(o => el('option', { value: o.id, text: nameOf(o) }))), start = places.find(o => S.selection.includes(o.id)) || places.find(o => ['crystal', 'sample'].includes(o.type) && n2(o)) || places.slice().reverse().find(isEnd) || places.slice().reverse().find(o => (lib.get(o.type) || {}).category === 'Detectors' && o.type !== 'beamdump') || places[places.length - 1]; sel.value = start.id;
  const pul = el('select', { 'aria-label': 'Pulse' }), meas = el('select', { 'aria-label': 'Measurement' }, [['ac', 'Autocorrelation (intensity)'], ['iac', 'Interferometric autocorrelation'], ['frog', 'FROG trace (second harmonic)']].map(([v, t]) => el('option', { value: v, text: t })));
  const out = el('div', { 'aria-live': 'polite' }), mOut = el('div'), two = el('div', { 'aria-live': 'polite' }); let arr = [], a = null, r = null, m = null;
  const cur = () => arr.find(q => q.key === pul.value) || arr[0], line = (x, y, c, u, l) => el('div', { html: chart(x, [{ v: y, c }], u, l) }), tax = x => (Math.max(...x.map(Math.abs)) > 5000 ? [x.map(v => v / 1000), 'ps'] : [x, 'fs']);
  const measure = () => {
    mOut.innerHTML = ''; m = null; if (!r || r.over) return;
    if (meas.value === 'frog') {
      const f = UF.frog(a, 128); if (!f) { mOut.append(note('This pulse is stretched too far for a FROG trace.')); return; } const url = canvasUrl(128, 128, im => RNBX.sensor.paint(im, 128, 128, i => f.I[i], 'viridis', '#ffffff'));
      mOut.append(el('div', { class: 'lt-pair' }, el('figure', {}, el('img', { src: url, class: 'lt-wave', alt: 'FROG trace: delay across, wavelength of the doubled light upwards' }), el('figcaption', { text: `Delay −${T(f.T)} to +${T(f.T)} across; ${U.fmt(f.lam[0], 1)} nm (top) to ${U.fmt(f.lam[1], 1)} nm (bottom)` })))); m = { url }; return;
    }
    if (meas.value === 'iac') {
      const q = UF.interferometric(a), [x, u] = tax(q.x); mOut.append(el('div', { html: chart(x, q.y ? [{ v: q.y, c: '#d1242f' }] : [{ v: q.up, c: '#d1242f' }, { v: q.lo, c: '#5b8def' }], u, `Delay (${u})`) }), note(q.y ? 'Peak 8, background 1. Fringes that fade before the pulse ends are the sign of a chirp.' : 'Too many fringes to draw: these are the upper and lower envelopes. Peak 8, background 1.')); m = { x: q.x, ys: q.y ? [['Signal', q.y]] : [['Upper envelope', q.up], ['Lower envelope', q.lo]], xl: 'Delay (fs)', yl: 'Signal (background = 1)', name: 'Interferometric autocorrelation' }; return;
    }
    const q = UF.autocorr(a), [x, u] = tax(q.x); mOut.append(line(x, q.y, '#d1242f', u, `Delay (${u})`), note(`Width ${T(q.fwhm)}. Divided by 1.414 (assuming a Gaussian) that reads ${T(q.fwhm / Math.SQRT2)}, by 1.543 (sech²) ${T(q.fwhm / 1.543)}; the pulse is ${T(r.fwhm)}.`)); m = { x: q.x, ys: [['Autocorrelation', q.y]], xl: 'Delay (fs)', yl: 'Signal', name: 'Autocorrelation' };
  };
  const pair = () => {
    two.innerHTML = ''; if (arr.length < 2) return;
    const nm = (q, i) => `Pulse ${i + 1}, ${U.fmt(q.lambda, 1)} nm`, one = el('select', { 'aria-label': 'First pulse' }, arr.map((q, i) => el('option', { value: q.key, text: nm(q, i) }))), other = one.cloneNode(true); other.setAttribute('aria-label', 'Second pulse'); one.value = arr[0].key; other.value = arr[1].key;
    const parts = UF.delayParts(S.doc), mv = el('select', { 'aria-label': 'Part that sets the delay' }, parts.map(o => el('option', { value: o.id, text: nameOf(o) }))), res = el('div'), msg = el('div'); { const rr = parts.find(o => o.type === 'retro' && arr.some(q => q.key.includes(o.id)) && !arr.every(q => q.key.includes(o.id))) || parts.find(o => o.type === 'retro') || parts.find(o => S.doc.objects.some(s => s.type === 'stage' && Math.hypot(s.x - o.x, s.y - o.y) < 6)); if (rr) mv.value = rr.id; }
    const show = () => {
      res.innerHTML = ''; const p = arr.find(q => q.key === one.value), q = arr.find(z => z.key === other.value); if (!p || !q || p === q) { res.append(note('Choose two different pulses.')); return; }
      const dt = q.t - p.t, c = UF.cross(p, q), ct = UF.contrast(p, q, dt), rows = [['Second pulse arrives', `${T(Math.abs(dt))} ${dt >= 0 ? 'after' : 'before'} the first (${fmtLen(Math.abs(dt) * 299.792458e-6)} of path)`]];
      if (c) rows.push(['Overlap now (1 = pulses on top of each other)', c.at(-dt).toFixed(3)], ['Cross-correlation width (time resolution)', T(c.fwhm)]); if (ct != null) rows.push(['Fringe contrast left at this delay', U.fmt(ct * 100, 1) + ' %']);
      const near = Math.hypot((p.o || [0])[0] - (q.o || [0])[0], ((p.o || [0, 0])[1] || 0) - ((q.o || [0, 0])[1] || 0)); res.append(table(['', 'Value'], rows)); if (near > 0.3) res.append(note('The two beams meet the part at different places. Overlap in space matters as much as in time.'));
      if (c) { const [x, u] = tax(c.x); res.append(line(x, c.y, '#d1242f', u, `Delay between the pulses (${u})`)); }
    };
    const zero = btn('Set time zero', () => {
      msg.innerHTML = ''; const z = UF.timeZero(S.doc, sel.value, one.value, other.value, mv.value);
      if (!z || z.error) { msg.append(note(z && z.error === 'lost' ? `Moving this part would need ${fmtLen(Math.abs(z.shift))} of travel, and a beam misses on the way. Make the arms more equal first, or move another part.` : 'Moving this part does not change the time between these two pulses. Choose a retroreflector or mirror that only one of them meets.')); return; }
      const o = RNBX.getObj(mv.value); RNBX.history.checkpoint(); o.x = z.x; o.y = z.y; RNBX.changed(); load(); two.append(note(`Moved ${nameOf(o)} by ${fmtLen(Math.abs(z.shift))} (${U.fmt(Math.abs(z.shift) / (S.doc.style.scale || 10), 4)} mm in the drawing). The pulses now arrive together. Ctrl+Z undoes it.`));
    });
    one.onchange = other.onchange = show; two.append(el('h4', { text: 'Two pulses at this part' }), el('div', { class: 'lt-grid' }, field('First', one), field('Second', other), ...(parts.length ? [field('Move', mv)] : [])), ...(parts.length ? [el('div', { class: 'lt-foot' }, zero)] : []), msg, res); show();
  };
  const paint = () => {
    out.innerHTML = ''; a = cur(); if (!a) { out.append(note('No pulse reaches this part.')); r = null; measure(); return; } r = UF.analyse(a); const tot = UF.total(a);
    const rows = [['Duration (FWHM)', `${T(r.fwhm)}, from ${T(a.tau)} at the laser`]];
    if (!r.over) rows.push(['Shortest this spectrum allows', T(r.limit)], ['Bandwidth (FWHM)', `${sig(r.nm)} nm, ${sig(r.thz)} THz`], ['Time–bandwidth product', r.tbp.toFixed(3) + (a.shape === 'sech' ? ' (sech² at best 0.315)' : ' (Gaussian at best 0.441)')]);
    rows.push(['Pulse energy', r.energy >= 1000 ? sig(r.energy / 1000) + ' µJ' : r.energy >= 0.1 ? sig(r.energy) + ' nJ' : sig(r.energy * 1000) + ' pJ'], ['Peak power', si(r.peak, 'W')], [`Peak intensity (beam radius ${fmtLen(a.w)})`, si(r.peakI, 'W/cm²')], ['Peak fluence', r.fluence < 0.1 ? sig(r.fluence * 1000) + ' µJ/cm²' : sig(r.fluence) + ' mJ/cm²'], ['Time of flight from the laser', T(a.t)]);
    out.append(table([`${U.fmt(r.lam, 1)} nm`, 'Value'], rows));
    if (S.doc.style.beamModel !== 'gaussian') out.append(note('Intensity uses the drawn beam width. Switch the beams to the Gaussian model (Figure settings) for real focus sizes.'));
    if (r.over) out.append(note('This pulse is stretched thousands of times. Its width comes from the formula for a Gaussian pulse; the plots are left out.'));
    else { const [x, u] = tax(r.time.x); out.append(el('div', { class: 'lt-pair' }, line(x, r.time.y, '#d1242f', u, `Time (${u}), early on the left`), line(r.spec.x, r.spec.y, '#5b8def', 'nm', 'Wavelength (nm)'))); if (r.clip < 0.98) out.append(note(`A filter on the way is narrower than the spectrum and removes ${U.fmt((1 - r.clip) * 100, 1)} % of the energy. That also limits how short the pulse can be.`)); }
    const by = []; UF.budget(a).forEach(b => { const w = b.id ? S.doc.objects.find(o => o.id === b.id) : null, e = by.find(q => q.id === b.id && q.k === b.k && q.lam === b.lam); if (e) { e.gdd += b.gdd; e.tod += b.tod; e.L += b.L; e.n++; } else by.push(Object.assign({ name: w ? nameOf(w) : '–', n: 1 }, b)); });
    if (by.length) out.append(el('h4', { text: 'What changed the pulse' }), table(['Part', 'What', 'GDD', 'Third order'], by.map(b => [b.name + (b.n > 1 && b.k === 'poly' ? ` × ${b.n}` : ''), b.k === 'mat' ? `${fmtLen(b.L)} of ${(RNBX.optics.MATERIALS[b.mat] || {}).name || b.mat}` : b.k === 'shg' ? `harmonic ${b.m}: ${U.fmt(b.lam, 1)} → ${U.fmt(b.lam / b.m, 1)} nm` : b.k === 'flt' ? 'cuts the spectrum' : 'set dispersion', b.k === 'shg' || b.k === 'flt' ? '' : U.fmt(b.gdd, 1) + ' fs²', b.k === 'shg' || b.k === 'flt' ? '' : U.fmt(b.tod, 1) + ' fs³']).concat([['Sum' + (by.some(b => b.k === 'shg') ? ' before the crystal' : ''), '', U.fmt(tot.gdd, 1) + ' fs²', U.fmt(tot.tod, 1) + ' fs³']])));
    const tun = UF.tunable(S.doc, a), foot = el('div', { class: 'lt-foot' });
    tun.forEach(id => { const o = RNBX.getObj(id); foot.append(btn(`Shortest pulse with ${nameOf(o)}`, () => { const c = UF.compress(S.doc, a, id); if (!c) return; RNBX.history.checkpoint(); RNBX.getObj(id).props.gdd = c.gdd; RNBX.changed(); load(); out.append(note(`${nameOf(o)} set to ${c.gdd} fs²${c.passes > 1 ? ` per bounce (${c.passes} bounces)` : ''}, from ${c.now}. Ctrl+Z undoes it.`)); })); });
    if (tun.length) out.append(foot); else if (tot.gdd > 50 && r.fwhm > 1.05 * r.limit) out.append(note(`A Pulse compressor (library: Modulators & nonlinear) set to about ${U.fmt(-tot.gdd, 0)} fs² would make this pulse short again.`));
    measure();
  };
  const load = () => { const t = RNBX.trace(S.doc), keep = pul.value; arr = UF.arrivals(t, sel.value); pul.innerHTML = ''; arr.forEach((q, i) => pul.append(el('option', { value: q.key, text: `${i + 1}: ${U.fmt(q.lambda, 1)} nm, ${fmtP(q.P)}` }))); if (arr.some(q => q.key === keep)) pul.value = keep; pField.style.display = arr.length > 1 ? '' : 'none'; paint(); pair(); };
  const pField = field('Pulse', pul); sel.onchange = load; pul.onchange = paint; meas.onchange = measure;
  box.append(el('div', { class: 'lt-grid' }, field('Look at the pulse at', sel), pField), out, el('h4', { text: 'What a pulse measurement would show' }), el('div', { class: 'lt-grid' }, field('Measurement', meas)), mOut, two); load();
  const put = btn('Put the measurement in the figure', () => {
    if (!m) return; box.closest('.modal').querySelector('.modal-head .icon-btn').click();
    if (m.url) { RNBX.history.checkpoint(); const im = RNBX.createObject('image', 0, 0), s = Math.min(36, S.doc.page.height * 0.4); Object.assign(im.props, { href: m.url, w: s, h: s, aspect: 1 }); im.x = S.doc.page.width - s / 2 - 2; im.y = s / 2 + 2; RNBX.addObject(im); }
    else RNBX.arrange.addDataPanel({ series: m.ys.map(([n, y], i) => ({ name: n, x: m.x, y, color: ['#d1242f', '#5b8def'][i] })), xlabel: m.xl, ylabel: m.yl });
    RNBX.toast('Added. It does not follow later changes; the Pulse analyser part does.', '', { label: 'Undo', fn: () => RNBX.history.undo() });
  }), csv = btn('Download pulse (CSV)', () => { if (!r || r.over) return; const rows = [['Time (fs)', 'Intensity', '', 'Wavelength (nm)', 'Spectrum']], n = Math.max(r.time.x.length, r.spec.x.length), g = (x, d) => (x == null ? '' : U.round(x, d)); for (let i = 0; i < n; i++) rows.push([g(r.time.x[i], 3), g(r.time.y[i], 6), '', g(r.spec.x[i], 4), g(r.spec.y[i], 6)]); U.download(new Blob([LT.csv(rows)], { type: 'text/csv' }), 'pulse.csv'); });
  return [put, csv];
};
/* quantum optics: photon pairs at two detectors, a scan of one setting, a Bell test */
pane.quant = box => {
  const Q = RNBX.quantum, doc = S.doc, xs = Q.crystals(doc);
  if (!xs.length) { box.append(note('Add a “Photon-pair crystal (SPDC)” (library: Modulators & nonlinear) in a laser beam, and two detectors for the pairs. Or open a template from the Quantum optics group: Hong–Ou–Mandel, Bell test, heralded photons.')); return; }
  const counter = doc.objects.find(o => o.type === 'coinc' && !o.hidden), def = counter ? counter.props : Q.DEFAULTS;
  let su = Q.setup(doc, xs[0].id);
  const sel = (name, os, v) => { const s = el('select', { 'aria-label': name }, os.map(o => el('option', { value: o.id, text: Q.nameOf(o) }))); if (v) s.value = v; return s; }, field = (t, c) => el('div', { class: 'field' }, el('label', {}, t), c);
  const cry = sel('Pair source', xs, xs[0].id), all = Q.detectors(doc);
  if (!su.P) { box.append(note('No pump light reaches the pair crystal, or its wavelengths do not fit the pump (the signal wavelength must be longer than the pump).')); return; }
  if (all.length < 2) { box.append(note('Add two detectors for the photon pairs.')); return; }
  const start = (counter && Q.counterInputs(doc, counter, su)) || (b => (b ? [b.a, b.b] : [all[0].id, all[1].id]))(Q.bestPair(su));
  const da = sel('Detector A', all, start[0]), db = sel('Detector B', all, start[1]);
  const eta = numField('Detector efficiency (0 to 1)', def.eta, { min: 0, max: 1, step: 0.05 }), dark = numField('Dark counts per detector', def.dark, { min: 0 }, '/s'), win = numField('Coincidence window', def.window, { min: 0 }, 'ns');
  const val = (f, d) => { const v = parseFloat(f.inp.value); return Number.isFinite(v) && v >= 0 ? v : d; }, opt = () => ({ eta: Math.min(1, val(eta, 0.6)), dark: val(dark, 0), window: val(win, 1) });
  const live = () => document.contains(box), per = x => Q.rateText(x), nm = id => Q.nameOf(RNBX.getObj(id));
  const top = el('div', { 'aria-live': 'polite' });
  const now = () => {
    top.innerHTML = ''; su = Q.setup(S.doc, cry.value);
    if (!su.P) { top.append(note('No pump light reaches this crystal.')); return; }
    if (da.value === db.value) { top.append(note('Choose two different detectors.')); return; }
    const o = opt(), c = Q.counts(su, da.value, db.value, o), I = su.P.info, wd = Q.dipWidth(Q.sigma(I.bw, I.lamS));
    const rows = [['Pairs collected', per(I.rate) + ` at ${U.fmt(I.pump, 3)} mW of pump`], ['Wavelengths', `${U.fmt(I.lamP, 1)} nm → ${U.fmt(I.lamS, 1)} + ${U.fmt(I.lamI, 1)} nm`], [`Single counts at ${nm(da.value)}`, per(c.S1)], [`Single counts at ${nm(db.value)}`, per(c.S2)],
      ['Coincidences', per(c.N)], ['… of these accidental', per(c.A)], ['Coincidence probability per pair', c.p.toFixed(4) + ' (perfect detectors)'], ['Two-photon coherence (half-width of a Hong–Ou–Mandel dip, 1/e)', U.fmt(wd * 1000, 1) + ' µm of path']];
    const hs = [da.value, db.value].map(h => [h, Q.heralded(su, h, o)]).filter(h => h[1]).sort((a, b) => b[1].herald - a[1].herald)[0];
    if (hs) rows.push([`Heralded g²(0): ${nm(hs[0])} heralds, ${nm(hs[1].a)} and ${nm(hs[1].b)} count`, hs[1].g2.toPrecision(3) + (hs[1].g2 < 0.5 ? ' (below 0.5: single photons)' : '')]);
    top.append(table(['', 'Value'], rows));
    if (c.S1 > 5e6 || c.S2 > 5e6) top.append(note('Real single-photon detectors saturate at a few million counts per second. Lower the pump power or the pair rate.'));
    if (su.P.mixed) top.append(note('A photon passes an ordinary fibre, which scrambles its polarisation. Choose polarisation-maintaining fibre to keep the entanglement.'));
  };
  // scan
  const vars = Q.scanVars(doc), vs = el('select', { 'aria-label': 'Setting to scan' }, vars.map(v => el('option', { value: v.id, text: `${v.part}: ${v.name}` }))), lo = numField('From', 0), hi = numField('To', 0), sOut = el('div', { 'aria-live': 'polite' });
  const cur = () => vars.find(v => v.id === vs.value), range = () => { const v = cur(); if (!v) return; lo.inp.value = U.fmt(v.lo, 2); hi.inp.value = U.fmt(v.hi, 2); sOut.innerHTML = ''; };
  let last = null, run = 0;
  const scan = btn('Scan', async () => {
    const v = cur(), a = parseFloat(lo.inp.value), b = parseFloat(hi.inp.value); if (!v || !(Math.abs(b - a) > 0) || da.value === db.value) return;
    const id = ++run; sOut.innerHTML = ''; sOut.append(note('Calculating…')); scan.disabled = true;
    const r = await Q.scan(S.doc, { crystal: cry.value, d1: da.value, d2: db.value, v, lo: Math.min(a, b), hi: Math.max(a, b), n: 121, opt: opt(), cancelled: () => !live() || id !== run }); scan.disabled = false; if (!r) return;
    last = { r, v }; sOut.innerHTML = '';
    sOut.append(el('div', { html: chart(r.x, [{ v: r.N, c: '#d1242f' }], v.unit, U.esc(`${v.name[0].toUpperCase()}${v.name.slice(1)}${v.unit ? ` (${v.unit})` : ''}`)) }), el('div', { class: 'lt-key' }, el('span', { html: `<i style="background:#d1242f"></i>coincidences, up to ${per(Math.max(...r.N))}` })),
      table(['Highest', 'Lowest', 'Fringe visibility (max − min)/(max + min)', 'Depth 1 − min/max'], [[per(Math.max(...r.N)), per(Math.min(...r.N)), (r.vis * 100).toFixed(1) + ' %', (r.dip * 100).toFixed(1) + ' %']]));
    csv.disabled = false;
  }, true);
  vs.onchange = range;
  // Bell test
  const an = Q.analysers(doc), aa = sel('Analyser A', an), ab = sel('Analyser B', an, (an[1] || {}).id), T = numField('Counting time per setting', 1, { min: 0.001 }, 's'), bOut = el('div', { 'aria-live': 'polite' });
  const bell = btn('Run the Bell test', () => {
    bOut.innerHTML = ''; const r = Q.chsh(S.doc, { crystal: cry.value, d1: da.value, d2: db.value, A: aa.value, B: ab.value, opt: opt(), time: Math.max(1e-3, val(T, 1)) });
    if (!r) { bOut.append(note('Choose two different analysers, one in each arm.')); return; }
    const sg = r.sd < 1e-3 ? r.sd.toExponential(1) : r.sd.toFixed(3), lab = ['E(a, b)', 'E(a, b′)', 'E(a′, b)', 'E(a′, b′)'];
    bOut.append(el('p', { class: 'lt-big', html: `S = <b>${r.S.toFixed(3)}</b> ± ${sg}: ` + (r.S > 2 ? `above the classical limit of 2${r.sigmas >= 1 ? ` by ${r.sigmas >= 1000 ? 'more than 1000' : Math.floor(r.sigmas)} standard deviations` : ''}` : 'within the classical limit of 2') + ` (quantum limit 2√2 = 2.828)` }),
      table(['Correlation', ...lab], [['Value', ...r.E.map(e => e.toFixed(3))]]), table(['', 'Value'], [['Angles a, a′, b, b′', r.angles.map(a => a + '°').join(', ')], ['Sign', `S adds the four, with a minus at ${lab[r.minus]}`], ['Correlation visibility, H/V and ±45°', `${(r.vHV * 100).toFixed(1)} % and ${(r.vDA * 100).toFixed(1)} %`],
        ['Error rate as a key link (BBM92)', `${(r.qber[0] * 100).toFixed(1)} % and ${(r.qber[1] * 100).toFixed(1)} %`], ['Secret bits per matched pair, ideal limit', r.key > 0 ? r.key.toFixed(3) : '0 (too many errors)']]));
  }, true);
  const put = btn('Put a live counter in the figure', () => {
    const a = da.value, b = db.value, o = opt(), oc = RNBX.createObject('coinc', 0, 0), B = S.doc.objects.filter(q => [a, b].includes(q.id)).map(q => lib.worldBox(q)); Object.assign(oc.props, { d1: a, d2: b }, o);
    oc.x = U.clamp(Math.max(...B.map(q => q[2])) + 4 + oc.props.w / 2, oc.props.w / 2, S.doc.page.width - oc.props.w / 2); oc.y = U.clamp((Math.min(...B.map(q => q[1])) + Math.max(...B.map(q => q[3]))) / 2, oc.props.h / 2, S.doc.page.height - oc.props.h / 2);
    RNBX.addObject(oc); box.closest('.modal').querySelector('.modal-head .icon-btn').click(); RNBX.toast('Counter added. It follows every change.', '', { label: 'Undo', fn: () => RNBX.history.undo() });
  });
  const csv = btn('Download scan (CSV)', () => last && U.download(new Blob([LT.csv([[`${last.v.part}: ${last.v.name} (${last.v.unit})`, 'Singles A (1/s)', 'Singles B (1/s)', 'Coincidences (1/s)', 'Probability per pair']].concat(last.r.x.map((x, i) => [U.round(x, 5), U.round(last.r.S1[i], 2), U.round(last.r.S2[i], 2), U.round(last.r.N[i], 3), U.round(last.r.p[i], 6)])))], { type: 'text/csv' }), 'coincidence_scan.csv'));
  csv.disabled = true;
  [cry, da, db].forEach(s => { s.onchange = now; }); [eta, dark, win].forEach(f => { f.inp.onchange = now; });
  box.append(el('div', { class: 'lt-grid' }, ...(xs.length > 1 ? [field('Pair source', cry)] : []), field('Detector A', da), field('Detector B', db), eta.row, dark.row, win.row), top);
  { const v = vars.find(q => q.key === 'angle' && q.obj === (an[1] || {}).id); if (v) vs.value = v.id; }        // with an analyser in each arm, its angle is the scan to look at
  if (vars.length) { box.append(el('h4', { text: 'Scan one setting' }), el('div', { class: 'lt-grid' }, field('Setting', vs), lo.row, hi.row), el('div', { class: 'lt-foot' }, scan), sOut); range(); }
  box.append(el('h4', { text: 'Bell test (CHSH) and key distribution' }));
  if (an.length >= 2) box.append(el('div', { class: 'lt-grid' }, field('Analyser A', aa), field('Analyser B', ab), T.row), el('div', { class: 'lt-foot' }, bell), bOut); else box.append(note('Needs a polariser (or a half-wave plate in front of a polarising splitter) in each arm.'));
  now();
  return [put, csv];
};
pane.tol = box => {
  const doc = S.doc, dets = doc.objects.filter(o => { const d = lib.get(o.type); return d && !o.hidden && (d.category === 'Detectors' || d.fiberSink); });
  if (!dets.length) { box.append(note('Add a detector (camera, photodiode, screen, spectrometer…): tolerances are judged by the light it receives.')); return; }
  const tr = RNBX.canvas.trace || RNBX.trace(doc);
  const sel = el('select', {}, dets.map(o => el('option', { value: o.id, text: nameOf(o) + (tr.hits[o.id] ? '' : ' (no light now)') })));
  const lit = dets.find(o => tr.hits[o.id]); if (lit) sel.value = lit.id;
  const pos = numField('Placement error σ', 0.1, { min: 0, step: 0.01 }, 'mm'), ang = numField('Angle error σ', 0.5, { min: 0, step: 0.1 }, 'mrad'), n = numField('Trials', 200, { min: 10, max: 2000, step: 10 });
  const out = el('div', {});
  const go = btn('Run', async () => {
    go.disabled = true; out.innerHTML = ''; const prog = el('div', { class: 'note', text: 'Running…' }); out.append(prog);
    try {
      const r = await LT.tolerance(S.doc, { detId: sel.value, trials: Math.round(+n.inp.value || 200), sigmaPos: +pos.inp.value || 0, sigmaAng: +ang.inp.value || 0, onProgress: f => { prog.textContent = `Running… ${Math.round(f * 100)} %`; } });
      out.innerHTML = '';
      const pc = v => U.fmt(v * 100, 1) + ' %';
      out.append(table(['', 'Value'], [
        ['Nominal power', fmtP(r.nominal.P)],
        ['Mean power (± σ)', `${fmtP(r.meanP)} ± ${fmtP(r.sdP)}` + (r.nominal.P > 0 ? ` (${pc(r.meanP / r.nominal.P)} of nominal)` : '')],
        ['Worst 5 % of setups below', fmtP(r.p5)],
        ['Beam position spread on the detector (σ)', fmtLen(r.sdY)],
        ['Trials where the beam missed', `${r.missed} of ${r.trials}`],
      ]));
      const top = r.sens.filter(s => s.lost || Math.abs(s.dy || 0) > 1e-6 || Math.abs(s.dP) > 1e-4).slice(0, 8);
      if (top.length) { out.append(el('h4', { text: 'Most sensitive parts (each turned by 1 mrad alone)' })); out.append(table(['Part', 'Beam moves', 'Power change'], top.map(s => [s.name, s.lost ? 'beam lost' : s.dy == null ? '—' : fmtLen(Math.abs(s.dy)) + ' per mrad', s.lost ? '−100 %' : pc(s.dP)]))); }
      out.append(note(`${r.parts} optical parts perturbed by Gaussian errors (seeded, so a run repeats). Angles turn parts in the table plane; heights are not varied.`));
    } catch (e) { out.innerHTML = ''; out.append(note(e.message)); }
    go.disabled = false;
  }, true);
  box.append(el('div', { class: 'field' }, el('label', {}, 'Detector'), sel), pos.row, ang.row, n.row, out);
  return [go];
};
pane.bom = box => {
  const list = LT.partsList(S.doc);
  if (!list.length) { box.append(note('No optical parts in the figure yet.')); return; }
  box.append(note(`${list.reduce((s, r) => s + r.qty, 0)} parts in ${list.length} lines, grouped by type and specification.`));
  box.append(table(['Qty', 'Part', 'Specification', 'Labels'], list.map(r => [r.qty, r.name, r.spec || '—', r.labels.join(', ') || '—'])));
  return [btn('Copy as text', () => { const t = list.map(r => `${r.qty} × ${r.name}${r.spec ? ' (' + r.spec + ')' : ''}`).join('\n'); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => RNBX.toast('Parts list copied'), () => RNBX.toast('Copying is blocked here; use Download CSV', 'error')); }),
    btn('Download CSV', () => U.download(new Blob([LT.partsCsv(list)], { type: 'text/csv' }), 'parts_list.csv'), true)];
};
pane.safety = box => {
  const doc = S.doc, srcs = sources(doc).filter(o => o.props.power != null);
  box.append(note('Ocular MPE for a single CW exposure (ANSI Z136.1-2014, Table 5a, point source; IEC 60825-1 gives the same values). A planning aid, not a replacement for your laser safety officer or the laser\'s classification label. Pulsed lasers need the repetitive-pulse rules, which are not applied here: their average power is treated as CW.'));
  const rows = el('div', {});
  const addRow = (title, init) => {
    const f = { P: numField('Power', init.P, { min: 0 }, 'mW'), lambda: numField('Wavelength', init.lambda, { min: 315, max: 1e6 }, 'nm'), beam: numField('Beam diameter 1/e²', U.round(init.beam, 3), { min: 0.01 }, 'mm'), div: numField('Divergence, full angle', U.round(init.div, 3), { min: 0 }, 'mrad'), t: numField('Exposure', init.t, { min: 0.001, max: 10 }, 's') };
    const res = el('div', { class: 'readout' });
    const calc = () => {
      const r = LC().laserSafety({ P: +f.P.inp.value, lambda: +f.lambda.inp.value, t: +f.t.inp.value, beam: +f.beam.inp.value, div: +f.div.inp.value });
      if (r.error) { res.textContent = r.error; return; }
      res.innerHTML = `MPE <b>${U.fmt(r.mpe * 1e3, 4)} mW/cm²</b> (${U.esc(r.rule)}, ${U.fmt(r.aperture, 2)} mm aperture) · eye exposure ${U.fmt(r.irradiance * 1e3, 4)} mW/cm² = ${U.fmt(r.ratio, 3)} × MPE`
        + (r.hazardous ? `<br><b>Hazardous to the eye.</b> Eyewear optical density ≥ <b>OD ${U.fmt(r.OD, 1)}</b> at ${U.fmt(+f.lambda.inp.value, 1)} nm · NOHD ${Number.isFinite(r.NOHD) ? '<b>' + U.fmt(r.NOHD, 2) + ' m</b>' : '<b>unbounded</b> (no divergence)'}` : '<br>Below the MPE for this exposure: no eyewear OD needed for this time (look at it longer and the limit falls).')
        + (init.pulsed ? '<br><i>Pulsed source: check the single-pulse and repetitive-pulse limits too.</i>' : '');
    };
    Object.values(f).forEach(x => { x.inp.oninput = calc; });
    rows.append(el('div', { class: 'lt-card' }, el('h4', { text: title }), el('div', { class: 'lt-grid' }, Object.values(f).map(x => x.row)), res));
    calc();
  };
  srcs.forEach(o => addRow(nameOf(o), LT.sourceSafetyDefaults(doc, o)));
  if (!srcs.length) addRow('A laser', { P: 5, lambda: 633, beam: 1, div: 1, t: 0.25 });
  box.append(rows);
  return [btn('Add another laser', () => addRow('Another laser', { P: 5, lambda: 1064, beam: 2, div: 1, t: 10 }))];
};
pane.cavity = box => {
  const sel = S.selection.map(RNBX.getObj).find(o => o && o.type === 'cavity');
  const lam0 = sel ? sel.props.lam0 : 1064;
  const f = { L: numField('Mirror spacing L', sel ? U.round(lam0 * lam0 / (2 * sel.props.fsr) * 1e-6, 4) : 100, { min: 0.001 }, 'mm'), R1: numField('Mirror 1 radius (0 = flat)', sel ? sel.props.Rc1 || 0 : 0, {}, 'mm'), R2: numField('Mirror 2 radius (0 = flat)', sel ? sel.props.Rc2 || 0 : 200, {}, 'mm'),
    r1: numField('Mirror 1 reflectance', sel ? sel.props.R1 : 0.99, { min: 0, max: 0.999999, step: 0.001 }), r2: numField('Mirror 2 reflectance', sel ? sel.props.R2 : 0.99, { min: 0, max: 0.999999, step: 0.001 }), lambda: numField('Wavelength', lam0, { min: 150 }, 'nm'), n: numField('Index inside', 1, { min: 1, step: 0.01 }) };
  const res = el('div', { class: 'readout' }), pics = el('div', { class: 'lt-pics' });
  const calc = () => {
    const c = LC().cavity({ L: +f.L.inp.value, R1: +f.R1.inp.value, R2: +f.R2.inp.value, r1: +f.r1.inp.value, r2: +f.r2.inp.value, lambda: +f.lambda.inp.value, n: +f.n.inp.value || 1 });
    c.R1 = +f.R1.inp.value; c.R2 = +f.R2.inp.value;
    let h = `g₁ = ${U.fmt(c.g1, 4)}, g₂ = ${U.fmt(c.g2, 4)}, g₁g₂ = ${U.fmt(c.g1g2, 4)} · <b>${!c.stable ? 'unstable' : c.marginal ? 'on the stability edge' : 'stable'}</b>`;
    h += `<br>FSR <b>${fmtHz(c.fsr)}</b> · finesse <b>${U.fmt(c.finesse, 4)}</b> · linewidth ${fmtHz(c.linewidth)} · photon lifetime ${U.fmt(c.lifetime * 1e9, 4)} ns · peak transmission ${U.fmt(c.peakT * 100, 3)} %`;
    if (c.mode) h += `<br>Mode waist <b>${fmtLen(c.mode.w0)}</b> at ${fmtLen(c.mode.z1)} from mirror 1 · Rayleigh range ${fmtLen(c.mode.zR)} · spot on mirror 1 ${fmtLen(c.mode.w1)}, mirror 2 ${fmtLen(c.mode.w2)} · transverse modes every ${fmtHz(c.mode.transverse)}`;
    else if (c.stable) h += '<br>' + (c.note || 'No confined Gaussian mode.');
    res.innerHTML = h;
    pics.innerHTML = LT.cavitySvg(c) + LT.stabilitySvg(c);
  };
  Object.values(f).forEach(x => { x.inp.oninput = calc; });
  box.append(note(sel ? 'Started from the selected Fabry–Pérot cavity (spacing from its FSR).' : 'Two-mirror resonator: concave radii are positive. The point on the stability diagram must sit in a shaded region.'), el('div', { class: 'lt-grid' }, Object.values(f).map(x => x.row)), res, pics);
  calc();
  if (sel) return [btn('Apply radii to the selected cavity', () => { RNBX.history.checkpoint('cavity-radii'); sel.props.Rc1 = +f.R1.inp.value; sel.props.Rc2 = +f.R2.inp.value; RNBX.changed(); RNBX.inspector.build(); RNBX.toast('Mirror radii set on the cavity'); }, true)];
};

LT.open = (tab = 'path') => {
  const body = el('div', { class: 'lt-body' }), foot = el('div', { class: 'lt-foot' });
  const tabs = el('div', { class: 'seg lt-tabs', role: 'tablist' });
  const show = t => {
    tabs.querySelectorAll('button').forEach(b => { b.classList.toggle('active', b.dataset.tab === t); b.setAttribute('aria-selected', b.dataset.tab === t ? 'true' : 'false'); });
    body.innerHTML = ''; foot.innerHTML = '';
    const extra = pane[t](body) || [];
    foot.append(...extra);
    U.track('labtools-' + t);
  };
  TABS.forEach(([t, name]) => tabs.append(el('button', { type: 'button', role: 'tab', 'data-tab': t, text: name, onclick: () => show(t) })));
  const m = D.modal({ title: 'Lab tools', sub: 'Numbers from the traced setup: beam path, optimiser, wave optics, ultrafast, quantum, tolerances, parts, laser safety, cavities', wide: true, body: [tabs, body], foot: [foot, btn('Close', () => m.close())] });
  m.root.classList.add('lt-modal');
  show(TABS.some(x => x[0] === tab) ? tab : 'path');
  return m;
};
})();
