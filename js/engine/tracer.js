/* ═══════════════════════════════════════════════════════════
   RNBeamX — engine/tracer.js
   Beam tracer.

   Every source emits one or more rays. Each ray carries:
     wavelength, power, Jones vector (null = unpolarised),
     signed half-width w and slope dw (geometric envelope),
     complex q parameter (Gaussian mode), optical path length and
     extra phase (for interference), height z above the beam plane,
     and vz ≠ 0 while it travels vertically.

   Horizontal rays are traced in the table plane against the
   objects at their height. Fold mirrors and periscopes turn rays
   vertical; vertical rays meet objects whose optical axis is
   vertical (stacked lenses, objectives, samples, detectors…).

   Output: straight segments for the renderers, plus the power
   (incoherent and coherent) that reaches every absorbing element.
═══════════════════════════════════════════════════════════ */
(function () {
'use strict';
const RNBX = window.RNBX = window.RNBX || {};
const U = RNBX.util, V = U.v, O = RNBX.optics, C = U.C;

const MAX_SEGMENTS = 5000;
const MAX_DEPTH = 120;
const EPS = 1e-6;
const ZMAX = 80;                       // how far a free vertical beam is drawn

RNBX.isVertical = obj => obj && (obj.axis === 'up' || obj.axis === 'down');

/* ---------- Studio structures: thin-film and RCWA responses ----------
   A patterned structure (Layer Studio ▸ Pattern, 'ucell') answers a beam with its
   diffraction orders, each with the RCWA efficiency for p and s light. Results are
   cached per structure, wavelength and angle so dragging stays responsive. */
const geoCache = new Map(), rcwaCache = new Map(), rcwaPending = new Set(), rcwaNear = new Map();
let redrawQueued = false;
const cacheSet = (m, k, v) => { if (m.size > 600) m.clear(); m.set(k, v); return v; };
/* group-velocity dispersion (fs²/mm) of a glass at a wavelength, cached */
const gvdCache = new Map();
const gvdOf = (mat, nm) => { const k = mat + '|' + nm; return gvdCache.has(k) ? gvdCache.get(k) : cacheSet(gvdCache, k, RNBX.labcalc && O.MATERIALS[mat] && O.MATERIALS[mat].B ? RNBX.labcalc.gvd(mat, nm) : 0); };
function gratingOrders(obj, def, fromTop, u, lam) {
  const RC = RNBX.rcwa, TF = RNBX.thinfilm, props = obj.props, pat = props.pattern;
  if (!RC || !TF || !pat) return null;
  const patS = Object.assign({}, pat, { side: fromTop ? 'top' : 'bottom' }), c = props.calc || {};
  const gk = JSON.stringify([patS, c.orders, c.slices, c.orders2]);
  let geo = geoCache.get(gk);
  if (!geo) { try { geo = def.grating(Object.assign({}, props, { pattern: patS })); } catch (e) { geo = null; } cacheSet(geoCache, gk, geo); }
  if (!geo) return null;
  const nAmb = TF.nk({ mat: pat.ambient || 'air', n: pat.ambientN, k: 0 }, lam).n, nSub = TF.nk(pat.substrate || { mat: 'air' }, lam).n;
  const nInc = fromTop ? nAmb : nSub, sInc = nAmb * u / nInc;
  if (!(Math.abs(sInc) < 0.9999)) return null;
  const step = geo.dim === 2 ? 0.25 : 0.02, th = Math.round(U.deg(Math.asin(sInc)) / step) * step;
  const key = gk + '|' + lam + '|' + th;
  let r = rcwaCache.get(key);
  if (r === undefined && geo.dim === 2 && RC.call) {
    // 2D cells take seconds per angle: solve in a background worker and redraw when done;
    // meanwhile use the nearest angle already solved at this wavelength (if any)
    if (!rcwaPending.has(key)) {
      rcwaPending.add(key);
      const pb = RC.problemAt2(geo, lam), jp = RC.call('solve2', [pb, lam, th, 0, 'p']), js = RC.call('solve2', [pb, lam, th, 0, 's']);
      Promise.all([jp.promise, js.promise]).then(([p, s]) => {
        cacheSet(rcwaCache, key, p && s ? { p, s } : null); rcwaPending.delete(key);
        const nk = gk + '|' + lam; (rcwaNear.get(nk) || cacheSet(rcwaNear, nk, [])).push(th);
        if (RNBX.emit && !redrawQueued) { redrawQueued = true; requestAnimationFrame(() => { redrawQueued = false; RNBX.emit('render'); }); }   // redraw only: no autosave, no history
      }).catch(() => { cacheSet(rcwaCache, key, null); rcwaPending.delete(key); });
    }
    const near = (rcwaNear.get(gk + '|' + lam) || []).slice().sort((a, b) => Math.abs(a - th) - Math.abs(b - th))[0];
    r = near != null ? rcwaCache.get(gk + '|' + lam + '|' + near) : null;
    if (!r) return { pending: true };
  }
  if (!r) {
    const one = pol => { try { return geo.dim === 2 ? RC.core.solve2(RC.problemAt2(geo, lam), lam, th, 0, pol) : RC.core.solve(RC.problemAt(geo, lam), lam, th, pol); } catch (e) { return null; } };
    const p = one('p'), s = one('s');
    r = cacheSet(rcwaCache, key, p && s ? { p, s } : null);
  }
  if (!r) return null;
  // in-plane orders (2D cells: n = 0); each with its p and s efficiency
  const orders = (list, which) => { const m = new Map(); list.forEach(o => { if (o.n == null || o.n === 0) m.set(o.m, o.eff); }); return m; };
  const Rp = orders(r.p.Rn), Rs = orders(r.s.Rn), Tp = orders(r.p.Tn), Ts = orders(r.s.Tn);
  const ms = list => [...new Set([...list[0].keys(), ...list[1].keys()])];
  const sum = (res, side) => res[side].reduce((a, o) => a + o.eff, 0);
  return { nAmb, period: geo.dim === 2 ? geo.px : geo.period, R: ms([Rp, Rs]).map(m => ({ m, p: Rp.get(m) || 0, s: Rs.get(m) || 0 })), T: ms([Tp, Ts]).map(m => ({ m, p: Tp.get(m) || 0, s: Ts.get(m) || 0 })),
    A: { p: Math.max(0, 1 - sum(r.p, 'Rn') - sum(r.p, 'Tn')), s: Math.max(0, 1 - sum(r.s, 'Rn') - sum(r.s, 'Tn')) },
    planeR: { p: [...Rp.values()].reduce((a, v) => a + v, 0), s: [...Rs.values()].reduce((a, v) => a + v, 0) }, planeT: { p: [...Tp.values()].reduce((a, v) => a + v, 0), s: [...Ts.values()].reduce((a, v) => a + v, 0) },
    totR: { p: sum(r.p, 'Rn'), s: sum(r.s, 'Rn') }, totT: { p: sum(r.p, 'Tn'), s: sum(r.s, 'Tn') } };
}

/* half-size of an object, used for the height tolerance of horizontal hits */
function halfSize(obj) {
  const def = RNBX.lib.get(obj.type);
  if (!def || !def.bbox) return 3;
  try { const b = def.bbox(obj.props, obj); return Math.max(1.2, Math.abs(b[1]), Math.abs(b[3])) * (obj.scale || 1); } catch (e) { return 3; }
}

/* ---------- build world-space surfaces ---------- */
function buildScene(doc) {
  const surfaces = [], vertical = [], sources = [], fibers = {};
  const scale = doc.style.scale || 10;
  // parts inside groups take part in world coordinates
  for (const obj of (RNBX.lib.expandIfNeeded ? RNBX.lib.expandIfNeeded(doc.objects) : doc.objects)) {
    if (obj.hidden || obj.drawOnly) continue;   // "Ignore light": drawn, but not part of the physics
    const def = RNBX.lib.get(obj.type);
    if (!def) continue;
    if (obj.type === 'fiber' && obj.props.from && obj.props.to) fibers[obj.props.from] = obj;
    const z = obj.z || 0, hz = halfSize(obj);
    if (def.optics) {
      const list = def.optics(obj.props, obj, doc) || [];
      if (RNBX.isVertical(obj)) {
        // lying flat: the first optical surface defines its behaviour
        const s0 = list.find(s => !s.poly) || (list.length ? { kind: 'pass', a: [0, -3], b: [0, 3] } : null);
        if (s0) {
          const r = Math.max(0.8, V.dist(s0.a, s0.b) / 2 * (obj.scale || 1));
          const port = obj.axis === 'up' ? 1 : -1;
          // the surface sits where it is along the component's own axis (e.g. an objective's nose)
          const zc = z + (s0.a[0] + s0.b[0]) / 2 * (obj.scale || 1) * port;
          vertical.push(Object.assign({}, s0, { obj, r, zc, c: [obj.x, obj.y], scale, port }));
        }
      } else {
        list.forEach((s, k) => {
          if (s.poly && !s.rings) {
            const pts = s.poly.map(p => U.toWorld(obj, p));
            const key = obj.id + ':' + k;
            const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
            for (let i = 0; i < pts.length; i++) {
              const a = pts[i], b = pts[(i + 1) % pts.length];
              const t = V.norm(V.sub(b, a));
              let n = V.perp(t);
              const mid = V.mul(V.add(a, b), 0.5);
              if (V.dot(n, V.sub(mid, [cx, cy])) < 0) n = V.mul(n, -1);   // outward
              surfaces.push({ obj, kind: 'refract', a, b, t, n, c: mid, poly: key, mat: s.mat, nCustom: s.n, scale, z, hz, film: s.film && s.film.edge === i ? s.film.stack : null });
            }
          } else if (s.rings) {
            // a glass body of any shape (Part Builder): outer outlines and holes share one
            // "inside"; normals point out of the glass, whatever the outline's shape;
            // faces can carry their own behaviour (a mirror coating, a blackened face)
            const key = obj.id + ':' + k, rings = s.rings.map(r => r.map(p => U.toWorld(obj, p)));
            const inGlass = q => { let c = false; rings.forEach(r => { for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > q[1]) !== (r[j][1] > q[1]) && q[0] < (r[j][0] - r[i][0]) * (q[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; }); return c; };
            rings.forEach((pts, ri) => {
              for (let i = 0; i < pts.length; i++) {
                const a = pts[i], b = pts[(i + 1) % pts.length], L = V.dist(a, b);
                if (L < 1e-9) continue;
                const t = V.norm(V.sub(b, a)), mid = V.mul(V.add(a, b), 0.5);
                let n = V.perp(t);
                if (inGlass(V.add(mid, V.mul(n, Math.min(1e-3, L * 0.05))))) n = V.mul(n, -1);
                const ek = s.edgeKinds && s.edgeKinds[ri] && s.edgeKinds[ri][i], nn = s.normals && s.normals[ri] && s.normals[ri][i];
                const sm = nn && nn[0] && nn[1] ? { nA: U.dirToWorld(obj, nn[0]), nB: U.dirToWorld(obj, nn[1]) } : {};
                if (ek) surfaces.push(Object.assign({}, ek, sm, { obj, a, b, t, n, c: mid, scale, z, hz, within: key }));
                else surfaces.push(Object.assign({ obj, kind: 'refract', a, b, t, n, c: mid, poly: key, mat: s.mat, nCustom: s.n, scale, z, hz }, sm));
              }
            });
          } else {
            const a = U.toWorld(obj, s.a), b = U.toWorld(obj, s.b);
            const t = V.norm(V.sub(b, a));
            const sf = Object.assign({}, s, { obj, a, b, t, n: V.perp(t), c: V.mul(V.add(a, b), 0.5), scale, z, hz });
            if (s.nA && s.nB) { sf.nA = U.dirToWorld(obj, s.nA); sf.nB = U.dirToWorld(obj, s.nB); }
            if (s.withinIdx != null) sf.within = obj.id + ':' + s.withinIdx;   // a surface inside a glass body of the same part
            // spherical surface of a real lens: exact circle, limited to the arc between a and b
            if (s.arc) Object.assign(sf, { arcC: U.toWorld(obj, s.arc.c), arcR: s.arc.R * (obj.scale || 1), arcM: U.toWorld(obj, s.arc.m) });
            if (s.kind === 'iface') sf.ax = V.norm(U.dirToWorld(obj, [1, 0]));
            surfaces.push(sf);
            // fold mirrors also act on vertical beams arriving at their height
            if (s.kind === 'vfold') vertical.push(Object.assign({}, s, { obj, r: Math.max(1, V.dist(s.a, s.b) / 2 * (obj.scale || 1)), zc: z, c: [obj.x, obj.y], scale, port: s.port }));
          }
        });
      }
    }
    if (def.source && !RNBX.isVertical(obj)) {
      (def.source(obj.props, obj, doc) || []).forEach(r => {
        sources.push(Object.assign({}, r, {
          o: U.toWorld(obj, r.o), d: V.norm(U.dirToWorld(obj, r.d)), src: obj.id, z,
          w: (r.w || 0) * (obj.scale || 1), dw: r.dw || 0, ignore: obj.id, srcType: obj.type, srcProps: obj.props,
        }));
      });
    }
  }
  // sources whose output goes through a fibre (benchtop lasers): the light leaves at the far fibre end
  sources.forEach(s => {
    const def = RNBX.lib.get(s.srcType), link = fibers[s.src];
    if (!def || !def.fiberOut || !link || (s.srcProps && s.srcProps.output === 'free')) return;
    const target = (RNBX.lib.expandIfNeeded ? RNBX.lib.expandIfNeeded(doc.objects) : doc.objects).find(o => o.id === link.props.to);
    const tdef = target && RNBX.lib.get(target.type);
    if (!tdef || !tdef.port) return;
    const port = tdef.port(target.props), eff = U.clamp(link.props.eff == null ? 0.8 : link.props.eff, 0, 1), ft = RNBX.lib.fiberType(link.props);
    Object.assign(s, { o: U.toWorld(target, port.o), d: V.norm(U.dirToWorld(target, port.d)), z: target.z || 0, ignore: tdef.portInside ? null : target.id,
      w: (port.w != null ? port.w : (target.props.beamWidth || 0.7) / 2) * (target.scale || 1) * ft.wk, dw: Math.tan(U.rad(port.div != null ? port.div : target.props.divergence || 0)) * ft.wk, viaFiber: link.id, Pin: s.P, P: s.P * eff,
      M2: Math.max(s.M2 || 1, ft.m2), E: s.E && ft.pm ? O.scaleJ(s.E, Math.sqrt(eff)) : null });
  });
  return { surfaces, vertical, sources, fibers, scale };
}

/* paraxial thin-lens deflection of the central ray */
function lensDeflect(d, s, hit, f) {
  let n = s.n;
  if (V.dot(d, n) < 0) n = V.mul(n, -1);
  const h = V.dot(V.sub(hit, s.c), s.t);
  const dn = V.dot(d, n), dt = V.dot(d, s.t);
  if (Math.abs(dn) < 1e-9) return d;
  const u = dt / dn - h / f;
  return V.norm(V.add(n, V.mul(s.t, u)));
}

/* nearest hit of a ray with the arc of a spherical surface */
function rayArc(o, d, s) {
  const oc = V.sub(o, s.arcC), b = V.dot(d, oc), cc = V.dot(oc, oc) - s.arcR * s.arcR, disc = b * b - cc;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc), ab = V.sub(s.b, s.a), side = V.cross(ab, V.sub(s.arcM, s.a));
  for (const t of [-b - sq, -b + sq]) {
    if (t <= EPS) continue;
    const p = V.add(o, V.mul(d, t));
    if (V.cross(ab, V.sub(p, s.a)) * side >= 0) return { t };
  }
  return null;
}

function exitBox(o, d, box) {
  let t0 = -Infinity, t1 = Infinity;
  for (let i = 0; i < 2; i++) {
    const lo = box[i], hi = box[i + 2];
    if (Math.abs(d[i]) < 1e-12) { if (o[i] < lo || o[i] > hi) return 0; continue; }
    let ta = (lo - o[i]) / d[i], tb = (hi - o[i]) / d[i];
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
  }
  return t1 > Math.max(t0, 0) ? t1 : 0;
}

const phaseOf = ray => 2 * Math.PI * ray.opl / (ray.lambda * 1e-6) + (ray.phx || 0);

const RIM = { lens: 'lens rim', iface: 'lens rim', mirror: 'mirror edge', dichroic: 'mirror edge' };        // round parts whose edge can clip the beam
/* opt.probe (0 or 1): pair crystals send out both photons fully H or V polarised with unit power, for engine/quantum.js */
RNBX.trace = function trace(doc, opt = {}) {
  const { surfaces, vertical, sources, fibers, scale } = buildScene(doc);
  const W = doc.page.width, H = doc.page.height, M = 4;
  const box = [-M, -M, W + M, H + M];
  const bh = (doc.view3d && doc.view3d.beamHeight) || 6;
  const gauss = doc.style.beamModel === 'gaussian';
  const gMag = doc.style.gaussMag || 10;            // drawn width exaggeration
  const ghosts = doc.style.ghosts && doc.style.ghosts !== 'off' ? doc.style.ghosts : null;
  const segments = [], hits = {}, fiberLight = {}, coupling = {}, pairs = {}, pulsesAt = {}, doubling = {};
  let depol = 0;
  sources.forEach(s => { if (s.viaFiber) { const fl = fiberLight[s.viaFiber] = fiberLight[s.viaFiber] || {}; fl[s.lambda] = (fl[s.lambda] || 0) + (s.Pin || s.P); } });

  const startQ = (r, lamNm, M2) => O.qWaist(Math.max(1e-4, Math.abs(r.w || 0.35) * scale / gMag), lamNm * 1e-6, M2 || 1);
  const queue = sources.map(r => Object.assign({ s: 0, depth: 0, last: -1, inside: null, P0: r.P, z: 0, vz: 0, opl: 0, phx: 0, nmed: 1 }, r,
    { q: gauss ? startQ(r, r.lambda, r.M2) : null, M2: r.M2 || 1 }, r.tau > 0 ? { gdd: r.chirp || 0, pl0: { tau: r.tau, shape: r.shape || 'gauss', rep: r.rep || 80, lam: r.lambda }, pch: r.chirp ? [{ k: 'poly', gdd: r.chirp, tod: 0, id: r.src }] : [], rt: r.src } : {}));
  let guard = 0;
  // pulses carry what they met on the way (pch), for engine/ultrafast.js; rt is their route, to tell two pulses of one colour apart
  const chain = (ray, e) => (ray.pch ? { pch: ray.pch.concat([e]) } : {});
  const arrive = (id, ray, o, opl, w, q) => { (pulsesAt[id] = pulsesAt[id] || []).push(Object.assign({}, ray.pl0, { ch: ray.pch, P: ray.P, lambda: ray.lambda, opl, src: ray.src, o, d: ray.d, key: U.round(ray.lambda, 3) + '|' + ray.rt, color: ray.color,
    w: q ? O.qRadius(q, ray.lambda * 1e-6, ray.M2 || 1) : Math.abs(w || 0) * scale / gMag })); };

  // tS: direction of the surface a ray starts on (set through `base`), so its drawn beam is cut along that surface
  // op: what the element did to the beam's shape, for the wave-optics calculation (f: focal length in mm, r / mask: aperture or
  // mask with its offset from the beam, mir: mirror image, z: a path inside it in mm, sq: frequency doubled); restart: a new beam
  // dep: marks light whose polarisation was scrambled on the way (an ordinary fibre)
  const child = (ray, patch) => { const c = Object.assign({}, ray, { depth: ray.depth + 1, tS: null, op: null, restart: false }, patch); if (ray.E && !c.E) c.dep = (ray.dep || '') + '#' + (++depol); return c; };
  // does the beam cross a polarisation element against the element's own forward direction (its local +x)?
  const backThrough = (s, d, vert) => !vert && s.obj && V.dot(d, U.dirToWorld(s.obj, [1, 0])) < 0;
  const record = (obj, ray) => {
    const h = hits[obj.id] = hits[obj.id] || { P: 0, lambdas: {}, fields: {}, parts: {} };
    h.P += ray.P;
    h.lambdas[ray.lambda] = (h.lambdas[ray.lambda] || 0) + ray.P;
    if (ray.tau > 0) {
      const pk = ray.src + '|' + U.round(ray.lambda, 4), pl = (h.pulses = h.pulses || {});
      if (!pl[pk] || ray.P > pl[pk].P) pl[pk] = { P: ray.P, lambda: ray.lambda, tau0: ray.tau, gdd: ray.gdd || 0, src: ray.src };
    }
    // where and how each beam lands (for "Show what it records"): position, direction, 1/e² radius in physical mm, phase, polarisation
    if (ray.o && Array.isArray(ray.d) && (h.img = h.img || []).length < 200)
      h.img.push({ o: ray.o, d: ray.d, P: ray.P, lambda: ray.lambda, src: ray.src, ph: phaseOf(ray), E: ray.E || null, color: ray.color, pair: ray.pair || null, opl: ray.opl, dep: ray.dep || '',
        w: ray.q ? O.qRadius(ray.q, ray.lambda * 1e-6, ray.M2 || 1) : Math.abs(ray.w || 0) * scale / gMag });
    // coherent bookkeeping: light from the same source and wavelength interferes
    const key = ray.src + '|' + U.round(ray.lambda, 4);
    const ph = C.expi(phaseOf(ray));
    const Ej = ray.E ? ray.E : [C.c(Math.sqrt(ray.P)), C.c(0)];
    const f = [C.mul(Ej[0], ph), C.mul(Ej[1], ph)];
    const acc = h.fields[key] = h.fields[key] || [C.c(0), C.c(0)];
    acc[0] = C.add(acc[0], f[0]); acc[1] = C.add(acc[1], f[1]);
    (h.parts[key] = h.parts[key] || []).push({ f, P: ray.P, lambda: ray.lambda });
    // polarisation state: polarised light adds coherently per source and wavelength, unpolarised light apart
    if (ray.E) { const pf = (h.pfields = h.pfields || {})[key] = (h.pfields || {})[key] || [C.c(0), C.c(0)]; pf[0] = C.add(pf[0], f[0]); pf[1] = C.add(pf[1], f[1]); }
    else h.unpol = (h.unpol || 0) + ray.P;
    if (gauss && ray.q) h.w = O.qRadius(ray.q, ray.lambda * 1e-6, ray.M2, ray.nmed);
    // ray bundles: where each ray lands across the detector (for the spot readout)
    if (ray.ray && ray.o) { const yd = U.dirToWorld(obj, [0, 1]); (h.rays = h.rays || []).push({ y: V.dot(V.sub(ray.o, [obj.x, obj.y]), yd), lambda: ray.lambda, u: ray.pu, fan: ray.fan }); }
  };

  /* light meeting a Studio structure: incident, reflected, transmitted, absorbed and lost
     (trapped in the slab or diffracted out of the drawing plane), per wavelength */
  const recordStack = (obj, lam, b, at, w) => {
    const h = hits[obj.id] = hits[obj.id] || { P: 0, lambdas: {}, fields: {}, parts: {} };
    h.P += b.in; h.lambdas[lam] = (h.lambdas[lam] || 0) + b.in;
    const st = (h.stack = h.stack || {})[lam] = (h.stack || {})[lam] || { in: 0, R: 0, T: 0, A: 0, lost: 0, orders: {} };
    st.in += b.in; st.R += b.R; st.T += b.T; st.A += b.A; st.lost += b.lost || 0;
    (b.orders || []).forEach(o => { const k = o.side + (o.m > 0 ? '+' : '') + o.m; st.orders[k] = (st.orders[k] || 0) + o.P; });
    // where the light lands, for the spot drawn on the surface
    if (at) (h.spots = h.spots || []).push({ x: at[0], y: at[1], w: w || 0.5, P: b.in, lambda: lam, rel: b.P0 ? b.in / b.P0 : 1 });
  };

  /* Fresnel ghost: a weak reflection at a glass surface */
  const ghostOf = (ray, base, dRefl, cosi, n2, vertical) => {
    if (!ghosts || ray.P < ray.P0 * 2e-3) return null;
    let Rs, Rp, rs, rp;
    if (ghosts === 'ar') { Rs = Rp = 0.0025; rs = -0.05; rp = 0.05; }
    else { const fr = O.fresnel(cosi, 1, n2 || 1.5); Rs = fr.Rs; Rp = fr.Rp; rs = fr.rs; rp = fr.rp; }
    let E = null, P;
    if (ray.E) { E = [C.scale(ray.E[0], rp), C.scale(ray.E[1], rs)]; P = O.powerJ(E); }
    else P = ray.P * (Rs + Rp) / 2;
    if (P < ray.P0 * 1e-4) return null;
    const g = child(ray, Object.assign({}, base, { P, E, ghost: true, phx: (ray.phx || 0) + Math.PI }));
    if (vertical) g.vz = -ray.vz; else g.d = dRefl;
    return { g, Rs, Rp };
  };
  const afterGhost = (ray, gh) => {
    if (!gh) return {};
    if (ray.E) { const E = [C.scale(ray.E[0], Math.sqrt(1 - gh.Rp)), C.scale(ray.E[1], Math.sqrt(1 - gh.Rs))]; return { E, P: O.powerJ(E) }; }
    return { P: ray.P * (1 - (gh.Rs + gh.Rp) / 2) };
  };

  /* Shared interaction for horizontal (H) and vertical (Vt) rays.
     refl(): patch for a reflected ray; straight: transmitted. */
  const interact = (ray, s, hit, base, out, ctx) => {
    const vert = ctx.vertical;
    const d = ray.d;
    if (s.nA && s.nB && !vert) {
      // a facet of a smooth curved surface: normal interpolated between its ends
      const u = U.clamp(V.dot(V.sub(hit, s.a), s.t) / (V.dist(s.a, s.b) || 1), 0, 1);
      let nn = V.norm(V.add(V.mul(s.nA, 1 - u), V.mul(s.nB, u)));
      if (V.dot(nn, s.n) < 0) nn = V.mul(nn, -1);
      s = Object.assign({}, s, { n: nn });
    }
    const refl = () => vert ? { vz: -ray.vz } : { d: V.reflect(d, s.n), op: { mir: true } };
    const offset = () => vert ? 0 : V.dot(V.sub(s.c, hit), V.perp(d));                 // the element's centre, across the arriving beam
    // a mask (diffraction part or SLM pattern): the share of the beam's power that it lets through
    const wmask = s.mask && RNBX.waveoptics ? RNBX.waveoptics.maskSpec(s.mask) : null;
    const maskOf = () => { const wr = base.q ? O.qRadius(base.q, ray.lambda * 1e-6, ray.M2 || 1) : Math.max(1e-4, Math.abs(base.w) * scale / gMag), off = offset(); return { mask: wmask, off, T: RNBX.waveoptics.maskT(wmask, wr, off * scale / gMag, ray.lambda * 1e-6), name: 'mask' }; };
    const cosi = vert ? 1 : Math.abs(V.dot(d, s.n));
    const w = base.w;
    // the beam as it arrives at this surface (q, path length) — not as it left the last one
    const qa = base.q;
    const rayAt = Object.assign({}, ray, { q: qa, opl: base.opl, w, o: hit });
    if (ray.tau > 0 && ray.pch && !ray.ghost) { if (!ray.inside && !ray.glass && (pulsesAt[s.obj.id] || []).length < 40) arrive(s.obj.id, ray, hit, base.opl, w, qa); ray.rt += '>' + s.obj.id; }
    const lensQ = f => (qa ? { q: O.qLens(qa, f * scale) } : {});
    switch (s.kind) {
      case 'mirror': {
        const R = s.R == null ? 1 : s.R;
        let patch = refl(), dw = ray.dw, q = {}, Tm = 1;
        if (s.f || wmask) patch.op = Object.assign({ mir: !vert }, s.f ? { f: +s.f } : {}, wmask ? maskOf() : {});
        if (wmask) Tm = patch.op.T;
        if (s.f) { const f = s.f / scale; if (!vert) patch.d = lensDeflect(patch.d, s, hit, f); dw = dw - w / f; q = lensQ(f); }
        const piezo = (s.obj.props.piezo || 0) * 2e-6;   // nm → mm, double pass
        out.push(child(ray, Object.assign({}, base, patch, q, { dw, P: ray.P * R * Tm, E: O.mirrorJ(O.scaleJ(ray.E, Math.sqrt(R * Tm))), opl: base.opl + piezo, phx: ray.phx + Math.PI }, s.gdd ? Object.assign({ gdd: (ray.gdd || 0) + s.gdd }, chain(ray, { k: 'poly', gdd: s.gdd, tod: 0, id: s.obj.id })) : {})));
        break;
      }
      case 'splitter': {
        const R = U.clamp(s.R == null ? 0.5 : s.R, 0, 1);
        if (R > 0) out.push(child(ray, Object.assign({}, base, refl(), { P: ray.P * R, E: O.mirrorJ(O.scaleJ(ray.E, Math.sqrt(R))), phx: ray.phx + Math.PI / 2 })));
        if (R < 1) out.push(child(ray, Object.assign({}, base, { P: ray.P * (1 - R), E: O.scaleJ(ray.E, Math.sqrt(1 - R)) })));
        break;
      }
      case 'pbs': {
        let Et, Er;
        if (!ray.E) { const a = Math.sqrt(ray.P / 2); Et = [C.c(a), C.c(0)]; Er = [C.c(0), C.c(a)]; }
        else { Et = [ray.E[0], C.c(0)]; Er = [C.c(0), C.scale(ray.E[1], -1)]; }
        const Pt = O.powerJ(Et), Pr = O.powerJ(Er);
        if (Pt > 0) out.push(child(ray, Object.assign({}, base, { P: Pt, E: Et })));
        if (Pr > 0) out.push(child(ray, Object.assign({}, base, refl(), { P: Pr, E: Er, phx: ray.phx + Math.PI / 2 })));
        break;
      }
      case 'dichroic': {
        const pass = s.mode === 'shortpass' ? ray.lambda <= s.edge : ray.lambda >= s.edge;
        if (pass) out.push(child(ray, Object.assign({}, base)));
        else out.push(child(ray, Object.assign({}, base, refl(), { E: O.mirrorJ(ray.E), phx: ray.phx + Math.PI })));
        break;
      }
      case 'filter': {
        const T = O.filterT(s, ray.lambda);
        const gh = T > 0 ? ghostOf(ray, base, vert ? null : V.reflect(d, s.n), cosi, 1.5, vert) : null;
        if (gh) out.push(gh.g);
        const a = afterGhost(ray, gh), P0 = a.P == null ? ray.P : a.P, E0 = a.E || ray.E;
        if (T > 0) out.push(child(ray, Object.assign({}, base, { P: P0 * T, E: O.scaleJ(E0, Math.sqrt(T)) }, s.mode === 'nd' ? {} : chain(ray, { k: 'flt', f: { mode: s.mode, center: s.center, width: s.width, edge: s.edge, T: s.T }, id: s.obj.id }))));
        else record(s.obj, rayAt);
        break;
      }
      case 'lens': {
        const f = (s.f || 100) / scale;
        const gh = ghostOf(ray, base, vert ? null : V.reflect(d, s.n), cosi, 1.5, vert);
        if (gh) out.push(gh.g);
        out.push(child(ray, Object.assign({}, base, afterGhost(ray, gh), vert ? {} : { d: lensDeflect(d, s, hit, f) }, lensQ(f), { dw: ray.dw - w / f, op: { f: f * scale } }, s.gdd ? Object.assign({ gdd: (ray.gdd || 0) + s.gdd }, chain(ray, { k: 'poly', gdd: s.gdd, tod: 0, id: s.obj.id })) : {})));
        break;
      }
      case 'waveplate': {
        // the beam's (p, s) frame keeps its handedness, so a beam crossing the plate backwards sees its axis at −θ
        const E = ray.E ? O.applyM(O.waveplate(backThrough(s, d, vert) ? -(s.angle || 0) : (s.angle || 0), U.rad(s.retardance == null ? 180 : s.retardance)), ray.E) : null;
        const gh = ghostOf(ray, base, vert ? null : V.reflect(d, s.n), cosi, 1.5, vert);
        if (gh) out.push(gh.g);
        const a = afterGhost(Object.assign({}, ray, { E }), gh);
        out.push(child(ray, Object.assign({}, base, { E }, a)));
        break;
      }
      case 'polarizer': {
        let E;
        const pa = backThrough(s, d, vert) ? -(s.angle || 0) : (s.angle || 0);
        if (!ray.E) E = O.scaleJ(O.jones('lin', pa), Math.sqrt(ray.P / 2));
        else E = O.applyM(O.polarizer(pa), ray.E);
        const P = O.powerJ(E);
        if (P > 0) out.push(child(ray, Object.assign({}, base, { E, P })));
        break;
      }
      case 'rotator': {
        const axis = s.axis ? U.dirToWorld(s.obj, s.axis) : s.n;
        if (s.isolator && (vert ? ray.vz < 0 : V.dot(d, axis) < 0)) { record(s.obj, rayAt); break; }
        // Faraday rotation is fixed by the magnetic field, not the beam: seen from a beam going back
        // through it, the rotation is reversed (which is what makes the double pass add up to 2θ)
        const ra = s.angle == null ? 45 : s.angle;
        const E = ray.E ? O.applyM(O.rotator(backThrough(s, d, vert) ? -ra : ra), ray.E) : null;
        out.push(child(ray, Object.assign({}, base, { E })));
        break;
      }
      case 'grating': {
        if (vert) { out.push(child(ray, Object.assign({}, base, s.transmit ? {} : Object.assign(refl(), { E: O.mirrorJ(ray.E) })))); break; }
        const G = s.G || 600, kt0 = V.dot(d, s.t), sn = Math.sign(V.dot(d, s.n)) || 1;
        const orders = String(s.orders || '-1,0,1').split(',').map(x => parseInt(x, 10)).filter(x => isFinite(x));
        const valid = [];
        orders.forEach(m => { const kt = kt0 + m * ray.lambda * 1e-6 * G; if (Math.abs(kt) <= 1) valid.push({ m, kt }); });
        const nz = valid.filter(v => v.m !== 0).length;
        const e0 = valid.some(v => v.m === 0) ? U.clamp(s.eff0 == null ? 0.2 : s.eff0, 0, 1) : 0;
        const scalar = s.profile && s.profile !== 'manual', cosi = Math.abs(V.dot(d, s.n));
        valid.forEach(v => {
          // scalar theory: each order its own efficiency (orders not traced or not propagating carry the rest away)
          const frac = scalar ? U.clamp(O.gratingEff(s, v.m, ray.lambda, cosi), 0, 1) : v.m === 0 ? e0 : (nz ? (1 - e0) / nz : 0);
          if (frac <= 0) return;
          const kn = Math.sqrt(1 - v.kt * v.kt) * (s.transmit ? sn : -sn);
          const nd = V.norm(V.add(V.mul(s.t, v.kt), V.mul(s.n, kn)));
          out.push(child(ray, Object.assign({}, base, { d: nd, P: ray.P * frac, E: s.transmit ? O.scaleJ(ray.E, Math.sqrt(frac)) : O.mirrorJ(O.scaleJ(ray.E, Math.sqrt(frac))) })));
        });
        break;
      }
      case 'refract': {
        const n = O.index(s.mat, ray.lambda, s.nCustom || 1.5);
        const entering = !ray.inside;
        const facing = entering ? s.n : V.mul(s.n, -1);
        const n1 = entering ? 1 : n, n2 = entering ? n : 1;
        const td = O.refract(d, facing, n1 / n2);
        const qn = qa ? { q: { re: qa.re * n2 / n1, im: qa.im * n2 / n1 } } : {};
        if (s.film && RNBX.thinfilm) {
          // coated face (SPR chip): light from inside reflects with the film's rp, rs; from outside it is blocked
          if (entering) { record(s.obj, rayAt); break; }
          const th = U.deg(Math.acos(Math.min(1, Math.abs(V.dot(d, s.n))))), TF = RNBX.thinfilm;
          const sP = TF.solve(s.film, ray.lambda, th, 'p'), sS = TF.solve(s.film, ray.lambda, th, 's');
          let E = null, P;
          if (ray.E) { E = [C.mul(ray.E[0], { re: -sP.r[0], im: -sP.r[1] }), C.mul(ray.E[1], { re: sS.r[0], im: sS.r[1] })]; P = O.powerJ(E); }   // admittance r_p → Fresnel r_p
          else P = ray.P * (sP.R + sS.R) / 2;
          if (P > ray.P0 * 1e-6) out.push(child(ray, Object.assign({}, base, { d: V.reflect(d, s.n), inside: ray.inside, P, E })));
          break;
        }
        if (!td) { const fc = O.fresnelC(Math.abs(V.dot(d, facing)), n1, n2); out.push(child(ray, Object.assign({}, base, { d: V.reflect(d, s.n), op: { mir: true }, inside: ray.inside, E: ray.E ? [C.mul(ray.E[0], fc.rp), C.mul(ray.E[1], fc.rs)] : null }))); break; }
        let tPatch = {};
        if (ghosts) {
          const fr = O.fresnel(Math.abs(V.dot(d, facing)), n1, n2);
          const R = ghosts === 'ar' ? { Rs: 0.0025, Rp: 0.0025, rs: -0.05 * Math.sign(n2 - n1), rp: 0.05 * Math.sign(n2 - n1) } : fr;
          let E = null, P;
          if (ray.E) { E = [C.scale(ray.E[0], R.rp), C.scale(ray.E[1], R.rs)]; P = O.powerJ(E); }
          else P = ray.P * (R.Rs + R.Rp) / 2;
          if (P > ray.P0 * 1e-4) out.push(child(ray, Object.assign({}, base, { d: V.reflect(d, s.n), inside: ray.inside, P, E, ghost: true, phx: ray.phx + (entering ? Math.PI : 0) })));
          if (ray.E) { const Et = [C.scale(ray.E[0], Math.sqrt(1 - R.Rp)), C.scale(ray.E[1], Math.sqrt(1 - R.Rs))]; tPatch = { E: Et, P: O.powerJ(Et) }; }
          else tPatch = { P: ray.P * (1 - (R.Rs + R.Rp) / 2) };
        }
        out.push(child(ray, Object.assign({}, base, qn, tPatch, { d: td, inside: entering ? s.poly : null, nmed: n2, gmat: entering ? s.mat : null })));
        break;
      }
      case 'iface': {
        // interface between two media of a real lens (flat or spherical), traced exactly with Snell's law
        if (vert) { out.push(child(ray, Object.assign({}, base))); break; }
        const nrm0 = s.arcC ? V.norm(V.sub(hit, s.arcC)) : s.n;
        const fwd = V.dot(d, s.ax) >= 0;
        const nA = s.matA === 'air' ? 1 : O.index(s.matA, ray.lambda, s.nc || 1.5), nB = s.matB === 'air' ? 1 : O.index(s.matB, ray.lambda, s.nc || 1.5);
        const n1 = fwd ? nA : nB, n2 = fwd ? nB : nA;
        const facing = V.dot(d, nrm0) < 0 ? nrm0 : V.mul(nrm0, -1);
        const td = O.refract(d, facing, n1 / n2);
        if (!td) { const fc = O.fresnelC(Math.abs(V.dot(d, facing)), n1, n2); out.push(child(ray, Object.assign({}, base, { d: V.reflect(d, nrm0), E: ray.E ? [C.mul(ray.E[0], fc.rp), C.mul(ray.E[1], fc.rs)] : null }))); break; }
        // paraxial envelope and Gaussian q: surface power (n2 − n1)·c, c > 0 when the centre lies ahead
        const c = s.arcC ? (V.dot(V.sub(s.arcC, hit), d) > 0 ? 1 : -1) / s.arcR : 0, Pw = (n2 - n1) * c;
        const dw = (n1 * ray.dw - w * Pw) / n2;
        let qp = {};
        if (qa) { const Cq = -Pw / scale / n2, Dq = n1 / n2; qp = { q: O.cdiv(qa, { re: Cq * qa.re + Dq, im: Cq * qa.im }) }; }
        out.push(child(ray, Object.assign({}, base, qp, { d: td, dw, op: Pw ? { f: scale / Pw } : null, nmed: n2, glass: n2 > 1.0001, gmat: (fwd ? s.matB : s.matA) === 'air' ? null : (fwd ? s.matB : s.matA) })));
        break;
      }
      case 'aom': {
        const eff = U.clamp(s.eff == null ? 0.8 : s.eff, 0, 1);
        if (eff < 1) out.push(child(ray, Object.assign({}, base, { P: ray.P * (1 - eff) })));
        // driven at an RF frequency the Bragg deflection follows θ = λ·f / v (so it depends on the wavelength)
        const ang = s.rf ? U.deg(ray.lambda * 1e-9 * s.rf * 1e6 / (s.vel || 4200)) : (s.angle || 3);
        if (eff > 0) out.push(child(ray, Object.assign({}, base, vert ? {} : { d: V.rot(d, (s.order || 1) * ang) }, { P: ray.P * eff, fshift: (ray.fshift || 0) + (s.rf || 0) * (s.order || 1) })));
        break;
      }
      case 'shg': {
        const m = s.harmonic || 2, phys = s.calc && m === 2 && RNBX.ultrafast && !ray.ghost, cw = Math.max(1e-4, Math.abs(w) * scale / gMag);
        const sh = phys ? RNBX.ultrafast.shg({ P: ray.P, lam: ray.lambda, q: qa, w: cw, c: s.calc, pu: ray.tau > 0 && ray.pch ? Object.assign({}, ray.pl0, { ch: ray.pch }) : null }) : null;
        if (sh && (!doubling[s.obj.id] || ray.P > doubling[s.obj.id].P)) doubling[s.obj.id] = Object.assign(sh, { P: ray.P });
        const eta = sh ? U.clamp(sh.eff, 0, 1) : U.clamp(s.eff == null ? 0.3 : s.eff, 0, 1);
        if (eta < 1) out.push(child(ray, Object.assign({}, base, { P: ray.P * (1 - eta), E: O.scaleJ(ray.E, Math.sqrt(1 - eta)) })));
        if (eta > 0) {
          const E = ray.E ? O.scaleJ([C.scale(ray.E[1], -1), ray.E[0]], Math.sqrt(eta)) : null;
          const L2 = ray.lambda / (s.harmonic || 2);
          out.push(child(ray, Object.assign({}, base, { P: ray.P * eta, E, lambda: L2, color: null, ...(ray.tau > 0 ? Object.assign({ tau: ray.tau / Math.sqrt(m), gdd: (ray.gdd || 0) / m }, chain(ray, { k: 'shg', m, L: sh ? s.calc.L : 0, gvm: sh ? s.calc.gvm : 0, id: s.obj.id })) : {}), op: (s.harmonic || 2) === 2 ? { sq: true } : null, restart: (s.harmonic || 2) !== 2, q: qa ? O.qWaist(Math.max(1e-4, (O.qRadius(qa, ray.lambda * 1e-6, ray.M2) || 0.3) / Math.SQRT2), L2 * 1e-6, ray.M2) : null })));
        }
        break;
      }
      case 'spdc': {
        // photon pairs: the pump passes, and the first pump beam to arrive makes signal and idler (1/λp = 1/λs + 1/λi)
        out.push(child(ray, Object.assign({}, base)));
        const lp = ray.lambda, ls = s.lamS > 0 ? s.lamS : 2 * lp, li = 1 / (1 / lp - 1 / ls), probe = opt.probe != null;
        if (vert || ray.pair || ray.ghost || pairs[s.obj.id] || !(ls > lp) || !(li > 0)) break;
        const rate = Math.max(0, s.rate || 0) * ray.P, dly = (s.delay || 0) * 1e-3;                      // pairs per second; µm → mm
        pairs[s.obj.id] = { rate, pump: ray.P, lamP: lp, lamS: ls, lamI: li, bw: s.bw, pumpLc: s.pumpLc };
        if (!(rate > 0)) break;
        [['s', ls, -1, dly], ['i', li, 1, 0]].forEach(([who, lam, side, extra], k) => {
          const P = probe ? 1 : rate * 1.98644586e-16 / lam * 1e3, a = Math.sqrt(P);                       // mW
          const pol = probe ? opt.probe : s.pol ? s.pol[k] : null, E = pol == null ? null : pol ? [C.c(0), C.c(a)] : [C.c(a), C.c(0)];
          out.push(child(ray, Object.assign({}, base, { d: V.rot(d, side * (s.half || 0)), P, P0: probe ? 0.01 : P, E, lambda: lam, color: null, pulsed: false, tau: 0, ghost: false, restart: true, src: s.obj.id + ':' + who, pair: { id: s.obj.id, who },
            opl: base.opl + extra, q: qa ? O.qWaist(Math.max(1e-4, O.qRadius(qa, lp * 1e-6, ray.M2) || 0.3), lam * 1e-6, 1) : null, M2: 1 })));
          out[out.length - 1].dep = '';
        });
        break;
      }
      case 'sample': {
        const T = U.clamp(s.T == null ? 1 : s.T, 0, 1);
        if (T > 0) out.push(child(ray, Object.assign({}, base, { P: ray.P * T, E: O.scaleJ(ray.E, Math.sqrt(T)) })));
        else record(s.obj, rayAt);
        if (s.emit && !ray.emitted) {
          const em = { lambda: s.emitLambda || 560, P: ray.P * (s.emitFrac == null ? 0.5 : s.emitFrac), E: null, emitted: true, tau: 0, restart: true, color: s.emitColor || null, pulsed: ray.pulsed, phx: 0 };
          const qBack = qa ? { q: { re: -qa.re, im: qa.im } } : {};
          if (s.emitDir !== 'forward') out.push(child(ray, Object.assign({}, base, em, qBack, vert ? { vz: -ray.vz } : { d: V.mul(d, -1) }, { dw: -ray.dw, last: -1, ignore: s.obj.id })));
          if (s.emitDir === 'forward' || s.emitDir === 'both') out.push(child(ray, Object.assign({}, base, em)));
        }
        break;
      }
      case 'convert': {
        // nonlinear conversion (OPO, supercontinuum…): part of the input leaves at new wavelengths, the rest passes
        const outs = (s.outs ? s.outs(ray.lambda) : []).filter(o => o.frac > 0 && o.lambda > 0);
        const used = Math.min(1, outs.reduce((a, o) => a + o.frac, 0));
        if (used < 1) out.push(child(ray, Object.assign({}, base, { P: ray.P * (1 - used), E: O.scaleJ(ray.E, Math.sqrt(1 - used)) })));
        outs.forEach(o => out.push(child(ray, Object.assign({}, base, { P: ray.P * o.frac, E: null, restart: true, lambda: o.lambda, color: null, pulsed: ray.pulsed, tau: 0, q: qa ? O.qWaist(Math.max(1e-4, O.qRadius(qa, ray.lambda * 1e-6, ray.M2) || 0.3), o.lambda * 1e-6, ray.M2) : null }))));
        break;
      }
      case 'circulator': {
        // fibre circulator: port 1 → port 2 straight through; light coming back into port 2 leaves at port 3
        const ax = V.norm(U.dirToWorld(s.obj, [1, 0]));
        if (vert) { record(s.obj, rayAt); break; }
        const along = V.dot(d, ax);
        if (along > 0.5) { out.push(child(ray, Object.assign({}, base, { P: ray.P * (s.T == null ? 0.9 : s.T) }))); break; }
        if (along < -0.5) {
          const o3 = U.toWorld(s.obj, s.port3), d3 = V.norm(U.dirToWorld(s.obj, [0, 1]));
          out.push(child(ray, Object.assign({}, base, { o: o3, d: d3, P: ray.P * (s.T == null ? 0.9 : s.T), ignore: s.obj.id, last: -1 })));
          break;
        }
        record(s.obj, rayAt);
        break;
      }
      case 'retro': {
        if (vert) { out.push(child(ray, Object.assign({}, base, { vz: -ray.vz, phx: ray.phx + Math.PI }))); break; }
        const h = V.dot(V.sub(hit, s.c), s.t);
        const pOut = V.sub(s.c, V.mul(s.t, h));
        const L = Math.abs(2 * h);
        segments.push(seg(Object.assign({}, ray, { w: w, dw: 0 }), hit, pOut, L, 'inside', 'hit', base.s, base.opl));
        const piezo = (s.obj.props.piezo || 0) * 2e-6;
        out.push(child(ray, Object.assign({}, base, { o: pOut, d: V.mul(d, -1), s: base.s + L, opl: base.opl + L * scale + piezo, op: { z: L * scale }, phx: ray.phx + Math.PI, last: ctx.index })));
        break;
      }
      case 'aperture': {
        const h = vert ? V.dist(hit, s.c) : Math.abs(V.dot(V.sub(hit, s.c), s.t));
        const r = (s.r || 1);
        if (h > r) { record(s.obj, rayAt); break; }
        const nw = Math.abs(w) > r ? Math.sign(w) * r : w;
        const P = Math.abs(w) > r ? ray.P * Math.pow(r / Math.abs(w), 2) : ray.P;
        out.push(child(ray, Object.assign({}, base, { w: nw, P, op: { r, off: offset(), name: 'aperture' } })));
        break;
      }
      case 'fiberIn': {
        record(s.obj, rayAt);
        const link = fibers[s.obj.id];
        const target = link && RNBX.getObjIn(doc, link.props.to);
        if (!target || ray.depth > MAX_DEPTH - 4) break;
        const tdef = RNBX.lib.get(target.type);
        const port = tdef && tdef.port ? tdef.port(target.props) : { o: [4, 0], d: [1, 0] };
        const fl = fiberLight[link.id] = fiberLight[link.id] || {};
        let eff = U.clamp(link.props.eff == null ? 0.8 : link.props.eff, 0, 1);
        if (link.props.couple === 'mode' && RNBX.labcalc) {
          // calculated coupling: the arriving beam (its q in the Gaussian model, else a collimated beam of the
          // drawn radius) through the coupling lens onto the fibre face, overlapped with the fibre's mode
          const lamMm = ray.lambda * 1e-6, M2 = ray.M2 || 1, f = Math.max(0, +link.props.inLens || 0);
          const wDraw = Math.max(1e-4, Math.abs(w) * scale / gMag);
          const q0 = qa || O.qWaist(wDraw, lamMm, M2), wIn = O.qRadius(q0, lamMm, M2);
          const qF = f > 0 ? O.qProp(O.qLens(q0, f), f) : q0;
          const ang = Math.acos(U.clamp(Math.abs(V.dot(d, s.n)), 0, 1));     // angle to the coupler's axis
          const ftp = RNBX.lib.fiberType(link.props);
          const fib = { sm: !!ftp.sm, core: ftp.coreUm || 9, na: ftp.na || 0.14, mfd: +link.props.mfd || 0 };
          // behind a lens a tilted beam lands off-centre (f·θ); on a bare fibre it arrives tilted
          const cp = RNBX.labcalc.fiberCoupling({ q: qF, lambda: ray.lambda, M2, fiber: fib, tilt: f > 0 ? 0 : ang, offset: f > 0 ? f * Math.tan(ang) : 0, wIn: f > 0 ? wIn : 0 });
          eff = U.clamp(cp.eta, 0, 1);
          const prev = coupling[link.id];
          if (!prev || ray.P > prev.Pin) coupling[link.id] = Object.assign(cp, { Pin: ray.P, lambda: ray.lambda, wIn, angle: ang, lens: f, fiberName: ftp.name });
        }
        fl[ray.lambda] = (fl[ray.lambda] || 0) + ray.P;
        // pulses: the fused silica of the fibre
        const fL = (link.props.length || 40) * scale, fgl = ray.tau > 0 ? Object.assign({ gdd: (ray.gdd || 0) + gvdOf('FS', ray.lambda) * fL }, chain(ray, { k: 'mat', mat: 'FS', L: fL, id: link.id })) : {};
        if (tdef && tdef.fiberSink) { record(target, Object.assign({}, ray, { P: ray.P * eff }, fgl)); if (ray.tau > 0 && ray.pch) arrive(target.id, Object.assign({}, ray, { P: ray.P * eff }, fgl), null, base.opl + fL * 1.45, w, null); break; }
        // the fibre type sets the output: PM keeps the polarisation, multimode gives a bigger, worse beam
        const ft = RNBX.lib.fiberType(link.props), keepPol = !!ft.pm;
        const wOut = (port.w != null ? port.w : (target.props.beamWidth || doc.style.beamWidth) / 2) * (target.scale || 1) * ft.wk;
        out.push(child(ray, {
          ...fgl,
          o: U.toWorld(target, port.o), d: V.norm(U.dirToWorld(target, port.d)), last: -1, ignore: tdef && tdef.portInside ? null : target.id, z: target.z || 0, vz: 0,
          s: base.s + (link.props.length || 40), opl: base.opl + (link.props.length || 40) * scale * 1.45,
          P: ray.P * eff, E: keepPol ? O.scaleJ(ray.E, Math.sqrt(eff)) : null,
          w: wOut, dw: Math.tan(U.rad(port.div != null ? port.div : target.props.divergence || 0)) * ft.wk, inside: null, nmed: 1,
          q: gauss ? startQ({ w: wOut }, ray.lambda, ft.m2) : null, M2: ft.m2, restart: true,
        }));
        break;
      }
      case 'vfold': {
        // 45° fold mirror between the table plane and the vertical
        const hdir = U.dirToWorld(s.obj, [1, 0]);
        const R = s.mode === 'dichroic' ? ((s.foldMode === 'shortpass' ? ray.lambda <= s.edge : ray.lambda >= s.edge) ? 0 : 1) : s.mode === 'splitter' ? U.clamp(s.R == null ? 0.5 : s.R, 0, 1) : 1;
        const fromPort = vert ? ray.vz === -s.port : V.dot(d, hdir) < 0;
        if (!fromPort && R >= 1) { record(s.obj, rayAt); break; }
        if (R < 1) out.push(child(ray, Object.assign({}, base, { P: ray.P * (1 - R), E: O.scaleJ(ray.E, Math.sqrt(1 - R)) })));
        if (R > 0 && fromPort) {
          const turn = vert ? { vz: 0, d: hdir, o: s.c, z: s.zc } : { vz: s.port, o: [s.obj.x, s.obj.y] };
          out.push(child(ray, Object.assign({}, base, turn, { P: ray.P * R, E: O.scaleJ(ray.E, Math.sqrt(R)), phx: ray.phx + Math.PI, ignore: vert ? s.obj.id : null, vlast: vert ? null : s.obj.id })));
        }
        break;
      }
      case 'periscope': {
        // two stacked 45° mirrors: change height, then leave in the set direction
        const inDir = U.dirToWorld(s.obj, [1, 0]);
        if (V.dot(d, inDir) <= 0 || vert) { record(s.obj, rayAt); break; }
        const c = [s.obj.x, s.obj.y], z1 = (s.obj.z || 0) + (s.obj.props.rise || 10);
        const L1 = V.dist(hit, c), Lz = Math.abs(z1 - ray.z);
        segments.push(seg(ray, hit, c, L1, 'inside', 'hit', base.s, base.opl));
        segments.push(seg(Object.assign({}, ray, { w: w + ray.dw * L1 }), c, c, Lz, 'vertical', 'hit', base.s + L1, base.opl + L1 * scale, ray.z, z1));
        const outAng = { straight: 0, left: -90, right: 90, back: 180 }[s.obj.props.turn || 'straight'] || 0;
        const dOut = U.dirToWorld(s.obj, V.fromAngle(outAng));
        const Ltot = L1 + Lz;
        out.push(child(ray, {
          o: c, d: dOut, z: z1, vz: 0, s: base.s + Ltot, opl: base.opl + Ltot * scale, w: w + ray.dw * Ltot, last: -1, ignore: s.obj.id,
          q: qa ? O.qProp(qa, Ltot * scale) : null, op: { z: Ltot * scale }, phx: ray.phx + 2 * Math.PI, inside: null,
        }));
        break;
      }
      case 'cavity': case 'ring': {
        // Fabry–Pérot cavity or ring resonator on a chip: the light that is
        // transmitted (or through-port) leaves the far side of the element
        const o = s.obj, pp = o.props;
        const phi = 2 * Math.PI * ((pp.detune || 0) + (ray.lambda - (pp.lam0 || ray.lambda)) / Math.max(1e-9, pp.fsr || 1));
        let T, Rr = 0, Tdrop = 0;
        if (s.kind === 'cavity') {
          const R1 = U.clamp(pp.R1, 0, 0.99999), R2 = U.clamp(pp.R2, 0, 0.99999), g = Math.sqrt(R1 * R2);
          T = (1 - R1) * (1 - R2) / (Math.pow(1 - g, 2) + 4 * g * Math.pow(Math.sin(phi / 2), 2));
          Rr = Math.max(0, 1 - T);
        } else if (pp.ring === false) { T = U.clamp(pp.T == null ? 0.9 : pp.T, 0, 1); }
        else {
          const r = Math.sqrt(1 - U.clamp(pp.kappa == null ? 0.1 : pp.kappa, 0, 1)), a = U.clamp(pp.loss == null ? 0.98 : pp.loss, 0, 1), c = Math.cos(phi);
          const den = 1 - 2 * r * r * a * c + Math.pow(r, 4) * a * a;
          if (pp.drop) { T = (r * r * a * a - 2 * r * r * a * c + r * r) / den; Tdrop = Math.pow(1 - r * r, 2) * a / den; }
          else { T = (a * a - 2 * r * a * c + r * r) / (1 - 2 * a * r * c + r * r * a * a); }
        }
        const ax = U.dirToWorld(o, [1, 0]), fwd = vert ? 1 : Math.sign(V.dot(d, ax)) || 1;
        const span = (s.span || 0) * (o.scale || 1);
        if (T > 1e-6) {
          if (vert) out.push(child(ray, Object.assign({}, base, { P: ray.P * T, E: O.scaleJ(ray.E, Math.sqrt(T)) })));
          else {
            const exit = V.add(hit, V.mul(ax, fwd * span));
            segments.push(seg(Object.assign({}, ray, { w: w, dw: 0, q: null }), hit, exit, span, 'inside', 'hit', base.s, base.opl));
            out.push(child(ray, Object.assign({}, base, { o: exit, s: base.s + span, opl: base.opl + span * scale * 1.5, P: ray.P * T, E: O.scaleJ(ray.E, Math.sqrt(T)), ignore: o.id, last: -1 })));
          }
        }
        if (Rr > 1e-6) out.push(child(ray, Object.assign({}, base, refl(), { P: ray.P * Rr, E: O.mirrorJ(O.scaleJ(ray.E, Math.sqrt(Rr))) })));
        if (Tdrop > 1e-6 && !vert && s.dropPort) {
          const dp = U.toWorld(o, s.dropPort.o), dd = U.dirToWorld(o, s.dropPort.d);
          out.push(child(ray, { o: dp, d: V.norm(dd), s: base.s + span, opl: base.opl + span * scale * 1.5, P: ray.P * Tdrop, E: O.scaleJ(ray.E, Math.sqrt(Tdrop)), w: w, ignore: o.id, last: -1, inside: null, q: base.q }));
        }
        if (T + Rr + Tdrop < 0.999) { const lost = Object.assign({}, rayAt, { P: ray.P * (1 - T - Rr - Tdrop) }); if (lost.P > 0) record(o, lost); }
        break;
      }
      case 'film': {
        // a Studio structure: a multilayer stack (thin-film rp, rs, Tp, Ts) or a patterned one
        // (RCWA diffraction orders); whatever is neither reflected nor transmitted is absorbed.
        // The face the beam leaves through after crossing the structure lets it pass.
        const def = RNBX.lib.get(s.obj.type), TF = RNBX.thinfilm;
        if (vert || !TF || !def || !(def.stack || def.grating)) { out.push(child(ray, Object.assign({}, base))); break; }
        const up = V.norm(U.dirToWorld(s.obj, [0, -1])), down = V.dot(d, up) < 0;
        if ((s.face === 'top') !== down) { out.push(child(ray, Object.assign({}, base))); break; }
        const lam = ray.lambda, cut = ray.P0 * 1e-6;
        const pw = (ep, es) => ray.E ? C.abs2(ray.E[0]) * ep + C.abs2(ray.E[1]) * es : ray.P * (ep + es) / 2;
        const scaled = (ep, es) => ray.E ? [C.scale(ray.E[0], Math.sqrt(ep)), C.scale(ray.E[1], Math.sqrt(es))] : null;
        const tg = V.norm(U.dirToWorld(s.obj, [1, 0])), back = down ? up : V.mul(up, -1), fwd = V.mul(back, -1);
        const G = def.grating ? gratingOrders(s.obj, def, down, V.dot(d, tg), lam) : null;
        if (G && G.pending) { (hits[s.obj.id] = hits[s.obj.id] || { P: 0, lambdas: {}, fields: {}, parts: {} }).pending = true; break; }   // still being calculated
        if (G) {
          // grating equation: the in-plane wavevector of order m is n sin θ − m λ / Λ (k₀ units);
          // every beam leaves into the surrounding medium, so its angle follows from n_amb
          const book = { in: pw(1, 1), R: 0, T: 0, A: pw(G.A.p, G.A.s), lost: 0, orders: [] };
          const emit = (o, side) => {
            const P = pw(o.p, o.s); if (!(P > cut)) return;
            const kt = G.nAmb * V.dot(d, tg) - o.m * lam / G.period, st = kt / G.nAmb;
            if (Math.abs(st) >= 1) { book.lost += P; return; }   // trapped in the slab (guided)
            const nrm = side === 'R' ? back : fwd, dir = V.norm(V.add(V.mul(tg, st), V.mul(nrm, Math.sqrt(1 - st * st))));
            book[side] += P; book.orders.push({ side, m: o.m, P });
            out.push(child(ray, Object.assign({}, base, { d: dir, P, E: side === 'R' ? O.mirrorJ(scaled(o.p, o.s)) : scaled(o.p, o.s) })));
          };
          G.R.forEach(o => emit(o, 'R')); G.T.forEach(o => emit(o, 'T'));
          // 2D cells: orders leaving the drawing plane
          book.lost += pw(G.totR.p - G.planeR.p + G.totT.p - G.planeT.p, G.totR.s - G.planeR.s + G.totT.s - G.planeT.s);
          book.P0 = ray.P0; recordStack(s.obj, lam, book, hit, Math.abs(w || 0));
          break;
        }
        const st = def.stack ? def.stack(Object.assign({}, s.obj.props, { side: down ? 'top' : 'bottom' })) : null;
        if (!st) { out.push(child(ray, Object.assign({}, base))); break; }
        const th = U.deg(Math.acos(Math.min(1, Math.abs(V.dot(d, up))))), solve = TF.solveThick || TF.solve;
        const sP = solve(st, lam, th, 'p'), sS = solve(st, lam, th, 's');
        let Er = null, Pr, Et = null, Pt;
        if (ray.E) {
          Er = [C.mul(ray.E[0], { re: -sP.r[0], im: -sP.r[1] }), C.mul(ray.E[1], { re: sS.r[0], im: sS.r[1] })]; Pr = O.powerJ(Er);   // admittance r_p → Fresnel r_p
          Et = [C.scale(ray.E[0], Math.sqrt(sP.T)), C.scale(ray.E[1], Math.sqrt(sS.T))]; Pt = O.powerJ(Et);
        } else { Pr = ray.P * (sP.R + sS.R) / 2; Pt = ray.P * (sP.T + sS.T) / 2; }
        if (Pr > cut) out.push(child(ray, Object.assign({}, base, { d: V.reflect(d, up), P: Pr, E: Er })));
        if (Pt > cut) out.push(child(ray, Object.assign({}, base, { P: Pt, E: Et })));
        recordStack(s.obj, lam, { in: ray.P, R: Pr, T: Pt, A: Math.max(0, pw(sP.A, sS.A)), lost: 0, orders: [], P0: ray.P0 }, hit, Math.abs(w || 0));
        break;
      }
      case 'pass':
        if (wmask) { const m = maskOf(); out.push(child(ray, Object.assign({}, base, { P: ray.P * m.T, E: O.scaleJ(ray.E, Math.sqrt(m.T)), op: m }))); break; }
        out.push(child(ray, Object.assign({}, base, s.gdd != null ? Object.assign({ gdd: (ray.gdd || 0) + (s.gdd || 0) }, chain(ray, { k: 'poly', gdd: s.gdd || 0, tod: s.tod || 0, id: s.obj.id })) : {})));
        break;
      case 'absorb':
      default:
        record(s.obj, rayAt);
    }
  };

  function seg(ray, a, b, len, kind, end, s0, opl0, za, zb) {
    return {
      a, b, len, s0: s0 == null ? ray.s : s0, opl0: opl0 == null ? ray.opl : opl0, lambda: ray.lambda, P: ray.P, P0: ray.P0,
      E: ray.E, w0: ray.w, dw: ray.dw, q0: ray.q || null, M2: ray.M2 || 1, nmed: ray.nmed || 1,
      src: ray.src, color: ray.color, pulsed: ray.pulsed, emitted: !!ray.emitted, ghost: !!ray.ghost, ray: !!ray.ray, pu: ray.pu, fan: ray.fan,
      v: ray.d, phx: ray.phx || 0, op: ray.op || null, restart: !!ray.restart, parent: ray.seg == null ? null : ray.seg,
      kind, end, za: za == null ? (ray.z || 0) : za, zb: zb == null ? (ray.z || 0) : zb, vertical: kind === 'vertical',
    };
  }

  while (queue.length && segments.length < MAX_SEGMENTS && guard++ < MAX_SEGMENTS * 3) {
    const ray = queue.shift();
    if (!(ray.P0 > 0) || ray.P < ray.P0 * 1e-4 || ray.depth > MAX_DEPTH) continue;   // a source switched off (power 0) emits nothing

    if (ray.vz) {
      /* ---------- vertical travel ---------- */
      let best = null;
      for (const v of vertical) {
        if (ray.ignore && v.obj.id === ray.ignore) continue;
        const dz = (v.zc - ray.z) * ray.vz;
        if (dz <= 1e-6 || V.dist(ray.o, v.c) > v.r + 0.3) continue;
        if (!best || dz < best.dz) best = { v, dz };
      }
      const zEnd = best ? best.v.zc : ray.vz > 0 ? ray.z + ZMAX : -bh;
      const L = Math.abs(zEnd - ray.z);
      segments.push(seg(ray, ray.o, ray.o, L, 'vertical', best ? 'hit' : ray.vz > 0 ? 'open' : 'hit', null, null, ray.z, zEnd));
      ray.seg = segments.length - 1;
      if (best) segments[ray.seg].obj = best.v.obj._group || best.v.obj.id;
      if (!best) continue;
      const w = ray.w + ray.dw * L;
      const base = { o: ray.o, z: zEnd, s: ray.s + L, opl: ray.opl + L * scale * (ray.nmed || 1), w, ignore: best.v.obj.id, last: -1, q: ray.q ? O.qProp(ray.q, L * scale) : null };
      const out = [];
      interact(ray, best.v, ray.o, base, out, { vertical: true });
      // a ray that keeps going vertically must not meet the same element again
      out.forEach(r => { if (r.vz) r.ignore = best.v.obj.id; queue.push(r); });
      continue;
    }

    /* ---------- horizontal travel ---------- */
    let best = null, bi = -1;
    for (let i = 0; i < surfaces.length; i++) {
      if (i === ray.last) continue;
      const s = surfaces[i];
      if (ray.inside) { if (s.poly !== ray.inside && s.within !== ray.inside) continue; }   // inside glass: its faces, and surfaces inside it
      if (ray.ignore && ray.ignore === s.obj.id) continue;
      if (ray.vlast && ray.vlast === s.obj.id) continue;
      if (Math.abs((ray.z || 0) - s.z) > s.hz) continue;          // passes above / below
      const h = s.arcC ? rayArc(ray.o, ray.d, s) : U.raySeg(ray.o, ray.d, s.a, s.b);
      if (h && h.t > EPS && (!best || h.t < best.t)) { best = h; bi = i; }
    }
    const len = best ? best.t : exitBox(ray.o, ray.d, box);
    if (len <= 0) continue;
    const end = V.add(ray.o, V.mul(ray.d, len));
    // the surface direction at both ends, so the drawing can cut the beam exactly along mirrors and faces
    const tEnd = best ? (surfaces[bi].arcC ? V.perp(V.norm(V.sub(end, surfaces[bi].arcC))) : surfaces[bi].t) : null;
    const sg = seg(ray, ray.o, end, len, ray.inside ? 'inside' : 'beam', best ? 'hit' : 'open');
    sg.tA = ray.tS || null; sg.tB = tEnd; sg.nm = ray.inside || ray.glass ? (ray.nmed || 1) : 1;
    if (best) {
      const f = surfaces[bi]; sg.obj = f.obj._group || f.obj.id;
      if (RIM[f.kind]) sg.sf = { half: V.dist(f.a, f.b) / 2, cos: Math.abs(V.dot(ray.d, V.norm(V.perp(V.sub(f.b, f.a))))), off: V.dot(V.sub(V.mul(V.add(f.a, f.b), 0.5), end), V.perp(ray.d)), name: RIM[f.kind] };
    }
    segments.push(sg); ray.seg = segments.length - 1;
    if (!best) continue;

    const s = surfaces[bi];
    const w = ray.w + ray.dw * len;
    const nm = ray.inside || ray.glass ? (ray.nmed || 1) : 1;
    const base = { o: end, last: bi, s: ray.s + len, opl: ray.opl + len * scale * nm, w, ignore: null, vlast: null, q: ray.q ? O.qProp(ray.q, len * scale) : null, tS: tEnd };
    if (ray.tau && ray.gmat && nm > 1) { base.gdd = (ray.gdd || 0) + gvdOf(ray.gmat, ray.lambda) * len * scale; Object.assign(base, chain(ray, { k: 'mat', mat: ray.gmat, L: len * scale, id: s.obj.id })); }   // pulses: material dispersion in glass
    const out = [];
    interact(ray, s, end, base, out, { vertical: false, index: bi });
    for (const r of out) queue.push(r);
  }

  /* ---------- coherent detector readout ---------- */
  Object.keys(hits).forEach(id => {
    const h = hits[id];
    let Pc = 0, best = null;
    Object.keys(h.fields).forEach(k => {
      const F = h.fields[k];
      Pc += C.abs2(F[0]) + C.abs2(F[1]);
      const parts = h.parts[k];
      if (parts.length >= 2) {
        const sorted = parts.slice().sort((a, b) => b.P - a.P);
        const a = sorted[0], b = sorted[1];
        const inner = C.add(C.mul(b.f[0], C.conj(a.f[0])), C.mul(b.f[1], C.conj(a.f[1])));
        const I1 = C.abs2(a.f[0]) + C.abs2(a.f[1]), I2 = C.abs2(b.f[0]) + C.abs2(b.f[1]);
        const overlap = Math.sqrt(C.abs2(inner)) / Math.max(1e-30, Math.sqrt(I1 * I2));   // polarisation overlap
        const cand = { I1, I2, dphi: Math.atan2(inner.im, inner.re), vis: 2 * Math.sqrt(I1 * I2) * overlap / (I1 + I2), lambda: a.lambda, overlap };
        if (!best || I1 + I2 > best.I1 + best.I2) best = cand;
      }
    });
    h.Pcoh = Pc;
    h.interf = best;
    delete h.parts;
  });
  return { segments, hits, fiberLight, coupling, pairs, pulsesAt, doubling, truncated: segments.length >= MAX_SEGMENTS };
};

RNBX.getObjIn = (doc, id) => doc.objects.find(o => o.id === id);
})();
