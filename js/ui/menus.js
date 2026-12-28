/* ═══════════════════════════════════════════════════════════
   RNBeamX — ui/menus.js
   Top-bar menus and tool buttons, the figure-style switch,
   the context menu and all keyboard shortcuts.
═══════════════════════════════════════════════════════════ */
(function () {
'use strict';
const RNBX = window.RNBX, U = RNBX.util, S = RNBX.state, D = RNBX.dom, el = D.el;
const M = RNBX.menus = {};
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

const toggleStyle = (key, label) => { RNBX.history.checkpoint(); S.doc.style[key] = !S.doc.style[key]; RNBX.changed(); M.syncTools(); RNBX.inspector.build(); RNBX.toast(label + (S.doc.style[key] ? ' on' : ' off')); };
const toggleUi = (key, label) => { S.ui[key] = !S.ui[key]; U.store.set('rnbx_ui', { grid: S.ui.grid, snap: S.ui.snap }); RNBX.changed(); M.syncTools(); RNBX.toast(label + (S.ui[key] ? ' on' : ' off')); };
M.setMode = mode => {
  if (S.doc.style.mode === mode) return;
  RNBX.history.checkpoint();
  S.doc.style.mode = mode;
  U.track('style-' + mode);
  RNBX.emit('styleMode', mode);
  RNBX.changed();
  M.syncTools();
  RNBX.inspector.build();
};
M.newDoc = () => {
  if (S.doc.objects.length && !confirm('Start a new, empty figure? (Undo with Ctrl+Z.)')) return;
  RNBX.history.checkpoint();
  const d = RNBX.newDocument(S.doc.page.preset !== 'custom' ? S.doc.page.preset : 'nature-2');
  RNBX.setDocument(d, true);
};
/* One-click reset: empty default figure, default view and tools.
   It is a single undo step, so nothing is ever lost. */
M.resetAll = () => {
  if (RNBX.anim && S.playing) RNBX.anim.stop();
  RNBX.history.checkpoint();
  RNBX.setDocument(RNBX.newDocument('nature-2'), true);
  Object.assign(S.ui, { grid: true, snap: true, gridSize: 2.5, tool: 'select', connectFrom: null });
  const tl = D.$('#timeline'); if (tl && !tl.hidden) RNBX.timeline.toggle();
  D.$('#app').classList.remove('lib-hidden', 'drawer-open');
  RNBX.emit('tool', 'select');
  M.syncTools(); RNBX.inspector.build();
  setTimeout(() => RNBX.canvas.fit(), 30);
  RNBX.toast('Everything reset to the start', '', { label: 'Undo', fn: () => RNBX.history.undo() });
  U.track('reset');
};
const sel = () => S.selection.length > 0;

M.items = {
  File: () => [
    { label: 'New figure', icon: 'file', action: M.newDoc },
    { label: 'Reset everything', icon: 'reset', action: M.resetAll },
    { label: 'Templates…', icon: 'grid', action: () => RNBX.dialogs.templates() },
    { label: 'Setup from text…', icon: 'file', action: () => RNBX.setupText.open() },
    { label: 'Open project…', key: mod + 'O', action: () => RNBX.project.pickFile('.json,application/json', f => RNBX.project.openFile(f)) },
    { label: 'Save project', key: mod + 'S', action: () => RNBX.project.save() },
    { label: 'Versions… (history, kept in this browser)', action: () => RNBX.versions.dialog() },
    { label: 'Copy share link', action: () => RNBX.share.copyLink() },
    '-',
    { label: 'Import image…', action: () => RNBX.project.pickFile('image/*', f => RNBX.project.importImage(f)) },
    { label: 'Import microscope images as panels…', action: () => RNBX.project.pickFile('image/*', fs => RNBX.panels.importFiles(fs), true) },
    { label: 'Import component file…', action: () => RNBX.project.pickFile('.json,application/json', f => RNBX.groups.importFile(f).catch(e => RNBX.toast(e.message, 'error'))) },
    { label: 'Add data panel (plot)…', icon: 'plus', action: () => RNBX.arrange.addDataPanel() },
    { label: 'Add data panel from RNSpectraX', action: () => { const d = RNBX.plotData.readHandoff(); if (d) { RNBX.arrange.addDataPanel(d); RNBX.toast('Spectrum from RNSpectraX added as panel'); } else RNBX.toast('Nothing received yet: in RNSpectraX open Export ▾ and press “→ RNBeamX”.'); } },
    { label: 'Export…', icon: 'download', key: mod + 'E', action: () => RNBX.dialogs.exporter() },
    '-',
    { label: 'Journal check', action: () => RNBX.dialogs.check() },
    { label: 'Caption helper', action: () => RNBX.dialogs.caption() },
  ],
  Edit: () => [
    { label: 'Undo', icon: 'undo', key: mod + 'Z', disabled: !RNBX.history.undoStack.length, action: () => RNBX.history.undo() },
    { label: 'Redo', icon: 'redo', key: mod + '⇧Z', disabled: !RNBX.history.redoStack.length, action: () => RNBX.history.redo() },
    '-',
    { label: 'Cut', key: mod + 'X', disabled: !sel(), action: () => { RNBX.project.copy(); RNBX.removeObjects(S.selection.slice()); } },
    { label: 'Copy', key: mod + 'C', disabled: !sel(), action: () => RNBX.project.copy() },
    { label: 'Paste', key: mod + 'V', action: () => RNBX.project.paste() },
    { label: 'Duplicate', icon: 'copy', key: mod + 'D', disabled: !sel(), action: () => RNBX.project.duplicate() },
    { label: 'Delete', icon: 'trash', key: 'Del', disabled: !sel(), action: () => RNBX.removeObjects(S.selection.slice()) },
    '-',
    { label: 'Select all', key: mod + 'A', action: () => RNBX.select(S.doc.objects.filter(o => !o.hidden).map(o => o.id)) },
    { label: 'Deselect', key: 'Esc', action: () => RNBX.select([]) },
  ],
  Arrange: () => [
    { label: 'Bring to front', icon: 'front', key: mod + ']', disabled: !sel(), action: () => RNBX.layers.order('front') },
    { label: 'Bring forward', disabled: !sel(), action: () => RNBX.layers.order('forward') },
    { label: 'Send backward', disabled: !sel(), action: () => RNBX.layers.order('backward') },
    { label: 'Send to back', icon: 'back', key: mod + '[', disabled: !sel(), action: () => RNBX.layers.order('back') },
    '-',
    { label: 'Rotate +15°', icon: 'rotate', key: 'R', disabled: !sel(), action: () => RNBX.inspector.rotateBy(15) },
    { label: 'Rotate −15°', key: '⇧R', disabled: !sel(), action: () => RNBX.inspector.rotateBy(-15) },
    { label: 'Flip', icon: 'flip', key: 'F', disabled: !sel(), action: () => RNBX.inspector.flip() },
    { label: 'Orient to beam', icon: 'wand', key: 'O', disabled: !sel(), action: () => RNBX.canvas.orientToBeam() },
    { label: 'Auto-arrange labels', icon: 'label', key: '⇧L', action: () => RNBX.labels.arrange() },
    { label: 'Tidy setup', icon: 'wand', key: '⇧T', action: () => RNBX.layout.tidy() },
    { label: 'Fit to a journal width…', action: () => RNBX.layout.fitDialog() },
    { label: 'Lay out figure panels…', icon: 'grid', action: () => RNBX.panels.dialog() },
    '-',
    { label: 'Group', key: mod + 'G', disabled: S.selection.length < 2, action: () => RNBX.groups.group(S.selection.slice()) },
    { label: 'Ungroup', key: mod + '⇧G', disabled: !S.selection.some(id => (RNBX.getObj(id) || {}).type === 'group'), action: () => RNBX.groups.ungroup(S.selection.slice()) },
    '-',
    { label: 'Align left', icon: 'alignL', disabled: S.selection.length < 2, action: () => RNBX.arrange.align('left') },
    { label: 'Align centres (horizontal)', icon: 'alignC', disabled: S.selection.length < 2, action: () => RNBX.arrange.align('cx') },
    { label: 'Align centres (vertical)', icon: 'alignM', disabled: S.selection.length < 2, action: () => RNBX.arrange.align('cy') },
    { label: 'Distribute horizontally', icon: 'distH', disabled: S.selection.length < 3, action: () => RNBX.arrange.distribute('x') },
    { label: 'Distribute vertically', icon: 'distV', disabled: S.selection.length < 3, action: () => RNBX.arrange.distribute('y') },
  ],
  Lab: () => [
    { label: 'Beam path report…', action: () => RNBX.labtools.open('path') },
    { label: 'Optimise the setup…', icon: 'wand', action: () => RNBX.labtools.open('opt') },
    { label: 'Wave optics (diffraction, masks, fringes)…', action: () => RNBX.labtools.open('wave') },
    { label: 'Ultrafast pulses (duration, dispersion, FROG, time zero)…', action: () => RNBX.labtools.open('pulse') },
    { label: 'Quantum optics (photon pairs, coincidences, Bell test)…', action: () => RNBX.labtools.open('quant') },
    { label: 'Tolerance analysis (Monte Carlo)…', action: () => RNBX.labtools.open('tol') },
    { label: 'Parts list (bill of materials)…', action: () => RNBX.labtools.open('bom') },
    '-',
    { label: 'Laser safety (MPE, eyewear OD, NOHD)…', action: () => RNBX.labtools.open('safety') },
    { label: 'Cavity designer (stability, mode, finesse)…', action: () => RNBX.labtools.open('cavity') },
  ],
  View: () => [
    { label: 'Fit page', icon: 'fit', key: '0', action: () => RNBX.canvas.fit() },
    { label: 'Zoom in', key: '+', action: () => RNBX.canvas.zoomBy(1.25) },
    { label: 'Zoom out', key: '−', action: () => RNBX.canvas.zoomBy(0.8) },
    '-',
    { label: (S.ui.grid ? '✓ ' : '') + 'Grid', key: 'G', action: () => toggleUi('grid', 'Grid') },
    { label: (S.ui.snap ? '✓ ' : '') + 'Snapping', action: () => toggleUi('snap', 'Snapping') },
    { label: (S.doc.style.showLabels ? '✓ ' : '') + 'Component labels', key: 'L', action: () => toggleStyle('showLabels', 'Labels') },
    { label: (S.doc.style.polarization ? '✓ ' : '') + 'Polarisation marks', key: 'P', action: () => toggleStyle('polarization', 'Polarisation marks') },
    { label: (S.doc.style.beamArrows ? '✓ ' : '') + 'Beam direction arrows', action: () => toggleStyle('beamArrows', 'Arrows') },
    { label: (S.doc.style.beamGlow ? '✓ ' : '') + 'Beam glow', action: () => toggleStyle('beamGlow', 'Glow') },
    '-',
    { label: 'Animate (one-click presets)…', key: 'A', action: () => RNBX.animateUI.open() },
    { label: 'Animation timeline', key: 'T', action: () => RNBX.timeline.toggle() },
    { label: 'Command palette…', key: mod + 'K', action: () => RNBX.command.open() },
  ],
  Help: () => [
    { label: 'Help & shortcuts', icon: 'help', key: '?', action: () => RNBX.dialogs.help() },
    { label: 'Welcome screen…', action: () => RNBX.dialogs.welcome() },
    '-',
    { label: 'Guide ↗ (illustrated)', icon: 'book', action: () => window.open(RNBX.links.guide, '_blank', 'noopener') },
    { label: 'Learn optics ↗', icon: 'book', action: () => window.open(RNBX.learn.url(), '_blank', 'noopener') },
    '-',
    { label: 'RNSpectraX ↗ (spectra)', action: () => window.open(RNBX.links.spectrax, '_blank', 'noopener') },
    { label: 'Rakesh Naik: website ↗', action: () => window.open(RNBX.links.home, '_blank', 'noopener') },
  ],
};

M.syncTools = () => {
  document.querySelectorAll('#styleSwitch button').forEach(b => b.classList.toggle('active', b.dataset.mode === S.doc.style.mode));
  const st = S.doc.style;
  const set = (id, on) => { const b = document.getElementById(id); if (b) b.classList.toggle('on', !!on); };
  set('tGrid', S.ui.grid); set('tSnap', S.ui.snap); set('tLabels', st.showLabels); set('tPol', st.polarization); set('tArrows', st.beamArrows); set('tGlow', st.beamGlow);
  const u = document.getElementById('tUndo'), r = document.getElementById('tRedo');
  if (u) u.disabled = !RNBX.history.undoStack.length;
  if (r) r.disabled = !RNBX.history.redoStack.length;
  const tu = document.getElementById('tbUndo'), tr = document.getElementById('tbRedo');
  if (tu) tu.disabled = !RNBX.history.undoStack.length;
  if (tr) tr.disabled = !RNBX.history.redoStack.length;
  const hud = D.$('#view3dHud');
  hud.hidden = st.mode !== '3d';
  if (st.mode === '3d') { D.$('#hudYaw').value = S.doc.view3d.yaw; D.$('#hudPitch').value = S.doc.view3d.pitch; }
  D.$('#btnTheme').innerHTML = D.icon(document.documentElement.getAttribute('data-theme') === 'dark' ? 'sun' : 'moon');
};

/* The top bar always fits. When the window is too narrow, items leave it in this order (least used first) and
   appear in the "More" menu instead. Up to 820 px wide, the phone layout in css/layout.css takes over. */
const LEAVE = ['#lnkSpectrax', '#lnkHome', '#lnkGuide', '#btnLearn', '#tGlow', '#tArrows', '#tPol', '.cmd-btn', '#versionPill', '#tDraw', '#tFit', '#tReset', '#tLabels', '#tSnap', '#tGrid', '#btnStudio', '#btnAnimate', '#btnHelp', '#tRedo', '#tUndo', '#btnTemplates', '.brand-name', '#styleSwitch'];
const SILENT = ['versionPill', 'brand-name'];                                 // text only: nothing to list in the menu
const silent = b => SILENT.some(s => b.id === s || b.classList.contains(s));
const nameOf = b => (b.dataset.name || b.getAttribute('aria-label') || b.textContent).trim();
M.fitBar = () => {
  const bar = document.querySelector('.topbar'), more = D.$('#btnMore'); if (!bar || !more) return;
  const all = LEAVE.map(q => bar.querySelector(q)).filter(Boolean), seps = [...bar.querySelectorAll('.tools .sep')];
  all.concat(seps).forEach(b => b.classList.remove('bar-out')); more.classList.remove('show');
  if (innerWidth <= 820) return;
  // a separator stays only between two visible buttons
  const tidy = () => { let last = null; [...bar.querySelectorAll('.tools > *')].forEach(b => { if (b.classList.contains('sep')) { b.classList.toggle('bar-out', !last || last.classList.contains('sep')); if (!b.classList.contains('bar-out')) last = b; } else if (!b.classList.contains('bar-out')) last = b; }); if (last && last.classList.contains('sep')) last.classList.add('bar-out'); };
  const over = () => bar.scrollWidth > bar.clientWidth;
  for (const b of all) { if (!over()) break; b.classList.add('bar-out'); if (!silent(b)) more.classList.add('show'); tidy(); }
};
M.hiddenItems = () => LEAVE.slice().reverse().map(q => document.querySelector('.topbar ' + q)).filter(b => b && b.classList.contains('bar-out') && !silent(b))
  .flatMap(b => b.id === 'styleSwitch' ? [...b.querySelectorAll('button')] : [b])
  .map(b => ({ label: (b.classList.contains('on') || b.classList.contains('active') ? '✓ ' : '') + nameOf(b), disabled: b.disabled, action: () => b.click() }));

M.init = () => {
  const nav = D.$('#menus');
  Object.keys(M.items).forEach(name => {
    const b = el('button', { type: 'button', text: name, 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
    b.onclick = () => { const r = b.getBoundingClientRect(); D.menu(M.items[name](), r.left, r.bottom + 4, b); };
    b.onmouseenter = () => { const open = nav.querySelector('.open'); if (open && open !== b) b.click(); };
    nav.append(b);
  });
  const tools = D.$('#topTools');
  tools.append(
    D.iconBtn('undo', 'Undo (' + mod + 'Z)', () => RNBX.history.undo(), { id: 'tUndo' }),
    D.iconBtn('redo', 'Redo (' + mod + 'Shift+Z)', () => RNBX.history.redo(), { id: 'tRedo' }),
    D.iconBtn('reset', 'Reset everything to the start (undo brings it back)', () => M.resetAll(), { id: 'tReset' }),
    el('span', { class: 'sep' }),
    D.iconBtn('grid', 'Grid (G)', () => toggleUi('grid', 'Grid'), { id: 'tGrid' }),
    D.iconBtn('magnet', 'Snap to grid, guides and beams', () => toggleUi('snap', 'Snapping'), { id: 'tSnap' }),
    D.iconBtn('label', 'Component labels (L)', () => toggleStyle('showLabels', 'Labels'), { id: 'tLabels' }),
    D.iconBtn('pol', 'Polarisation marks (P)', () => toggleStyle('polarization', 'Polarisation marks'), { id: 'tPol' }),
    D.iconBtn('arrows', 'Beam direction arrows', () => toggleStyle('beamArrows', 'Arrows'), { id: 'tArrows' }),
    D.iconBtn('glow', 'Beam glow', () => toggleStyle('beamGlow', 'Glow'), { id: 'tGlow' }),
    el('span', { class: 'sep' }),
    D.iconBtn('fit', 'Fit page (0)', () => RNBX.canvas.fit(), { id: 'tFit' }),
    el('button', { class: 'btn small ghost cmd-btn', type: 'button', text: mod + 'K', 'data-name': 'Command palette', title: 'Command palette: run any command, add any component, open any template', onclick: () => RNBX.command.open() }),
  );
  document.querySelectorAll('#styleSwitch button').forEach(b => b.onclick = () => M.setMode(b.dataset.mode));
  D.$('#btnExport').onclick = () => RNBX.dialogs.exporter();
  // narrow screens: everything that does not fit the top bar lives in one "More" menu
  const more = el('button', { class: 'icon-btn more-btn', id: 'btnMore', type: 'button', title: 'More: everything that does not fit the top bar', 'aria-label': 'More', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
    html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>' });
  const at = () => { const r = more.getBoundingClientRect(); return [Math.max(8, r.right - 260), r.bottom + 4]; };
  const sub = name => () => { const p = at(); D.menu(M.items[name](), p[0], p[1], more); };
  const click = id => () => { const b = D.$(id); if (b) b.click(); };
  M.moreItems = () => [
    { title: 'Menus' }, { label: 'File…', icon: 'file', action: sub('File') }, { label: 'Edit…', action: sub('Edit') }, { label: 'Arrange…', action: sub('Arrange') }, { label: 'Lab…', action: sub('Lab') }, { label: 'View…', action: sub('View') }, { label: 'Help…', action: sub('Help') }, '-',
    { title: 'Figure style' }, ...[['schematic', 'Schematic'], ['shaded', 'Shaded'], ['3d', '3D']].map(m => ({ label: (S.doc.style.mode === m[0] ? '● ' : '○ ') + m[1], action: () => M.setMode(m[0]) })), '-',
    { title: 'Tools' }, { label: 'Draw by hand', action: () => RNBX.draw && RNBX.draw.toggle(true) }, { label: 'Templates…', icon: 'grid', action: click('#btnTemplates') }, { label: 'Setup from text…', action: () => RNBX.setupText && RNBX.setupText.open() },
    { label: 'Animate…', icon: 'play', action: click('#btnAnimate') }, { label: 'Layer Studio…', action: click('#btnStudio') }, '-',
    { label: 'Light / dark workspace', icon: 'moon', action: click('#btnTheme') }, { label: 'Help and shortcuts', icon: 'help', action: click('#btnHelp') },
    { label: 'Guide', icon: 'book', action: () => window.open(D.$('#lnkGuide').href, '_blank', 'noopener') }, { label: 'Learn optics', icon: 'book', action: () => window.open(D.$('#btnLearn').href, '_blank', 'noopener') }];
  more.onclick = () => { const p = at(); D.menu(innerWidth > 820 ? M.hiddenItems() : M.moreItems(), p[0], p[1], more); };
  D.$('#btnExport').before(more);
  // links to the companion app and the authors' site (addresses in js/config.js)
  D.$('#lnkSpectrax').href = RNBX.links.spectrax;
  D.$('#lnkHome').href = RNBX.links.home;
  D.$('#lnkGuide').href = RNBX.links.guide;
  D.$('#btnTemplates').onclick = () => RNBX.dialogs.templates();
  D.$('#btnHelp').innerHTML = D.icon('help');
  D.$('#btnHelp').onclick = () => RNBX.dialogs.help();
  D.$('#btnTheme').onclick = () => {
    const dark = document.documentElement.getAttribute('data-theme') !== 'dark';
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    U.store.set('rnbx_theme', dark ? 'dark' : 'light');
    M.syncTools();
  };
  if ('ResizeObserver' in window) new ResizeObserver(() => M.fitBar()).observe(document.querySelector('.topbar')); else window.addEventListener('resize', M.fitBar);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(M.fitBar);
  const hudSet = (k, inp) => inp.addEventListener('input', () => { RNBX.history.checkpoint('hud' + k); S.doc.view3d[k] = +inp.value; RNBX.anim.touch([]); RNBX.changed(); RNBX.inspector.sync(); });
  hudSet('yaw', D.$('#hudYaw')); hudSet('pitch', D.$('#hudPitch'));
  RNBX.on('history', M.syncTools);
  RNBX.on('document', M.syncTools);
  RNBX.on('contextmenu', e => {
    const idEl = e.target.closest && e.target.closest('#figure [data-id]');
    if (idEl && !S.selection.includes(idEl.getAttribute('data-id'))) RNBX.select([idEl.getAttribute('data-id')]);
    const items = sel() ? M.items.Arrange().slice(0, 9).concat(['-', { label: 'Group', key: mod + 'G', disabled: S.selection.length < 2, action: () => RNBX.groups.group(S.selection.slice()) }, { label: 'Ungroup', key: mod + '⇧G', disabled: !S.selection.some(id => (RNBX.getObj(id) || {}).type === 'group'), action: () => RNBX.groups.ungroup(S.selection.slice()) }, { label: 'Duplicate', key: mod + 'D', action: () => RNBX.project.duplicate() }, { label: 'Add animation step', key: 'I', action: () => { RNBX.anim.addKey(S.selection); RNBX.timeline.show(); } }, { label: 'Delete', key: 'Del', action: () => RNBX.removeObjects(S.selection.slice()) }])
      : [{ label: 'Paste', action: () => RNBX.project.paste() }, { label: 'Fit page', action: () => RNBX.canvas.fit() }, { label: 'Templates…', action: () => RNBX.dialogs.templates() }];
    D.menu(items, e.clientX, e.clientY);
  });
  document.addEventListener('keydown', onKey);
  // touch toolbar: the essentials within thumb reach on tablets and phones
  const app = D.$('#app');
  const scrim = el('div', { class: 'drawer-scrim', onclick: () => app.classList.remove('drawer-open') });
  app.append(scrim);
  // narrow screens: slide-out drawer; wider screens: show / hide the docked library
  M.toggleDrawer = force => {
    if (innerWidth < 820) app.classList.toggle('drawer-open', force);
    else { app.classList.remove('drawer-open'); app.classList.toggle('lib-hidden', force === undefined ? undefined : !force); setTimeout(() => RNBX.canvas.fit(), 30); }
  };
  const tb = D.$('#touchBar');
  tb.append(
    D.iconBtn('grid', 'Components', () => M.toggleDrawer()),
    (() => { const b = D.iconBtn('wand', 'Draw by hand', () => RNBX.draw && RNBX.draw.toggle()); b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20c3-1 4-6 7-9s6-4 9-7"/><path d="m16 4 4 4"/></svg>'; return b; })(),
    D.iconBtn('eye', 'Show or hide the properties panel', () => { app.classList.toggle('props-hidden'); setTimeout(() => RNBX.canvas.fit(), 30); }, { id: 'tbProps' }),
    D.iconBtn('undo', 'Undo', () => RNBX.history.undo(), { id: 'tbUndo' }),
    D.iconBtn('redo', 'Redo', () => RNBX.history.redo(), { id: 'tbRedo' }),
    D.iconBtn('reset', 'Reset everything', () => M.resetAll()),
    D.iconBtn('rotate', 'Rotate 15°', () => RNBX.inspector.rotateBy(15)),
    D.iconBtn('flip', 'Flip', () => RNBX.inspector.flip()),
    D.iconBtn('copy', 'Duplicate', () => RNBX.project.duplicate()),
    D.iconBtn('trash', 'Delete', () => RNBX.removeObjects(S.selection.slice())),
    D.iconBtn('key', 'Add keyframe', () => { if (S.selection.length) { RNBX.anim.addKey(S.selection); RNBX.timeline.show(); } else RNBX.toast('Select an object first'); }),
    D.iconBtn('play', 'Play / pause', () => RNBX.anim.toggle(), { id: 'tbPlay' }));
  RNBX.on('playstate', pl => { const b = D.$('#tbPlay'); if (b) b.innerHTML = D.icon(pl ? 'pause' : 'play'); const pp = D.$('#playPill'); if (pp) pp.hidden = !pl; });
  D.$('#btnPillPause').onclick = () => RNBX.anim.pause();
  D.$('#btnPillStill').onclick = () => RNBX.anim.showStill();
  // picking a component from the drawer closes it
  RNBX.on('selection', () => { if (app.classList.contains('drawer-open')) app.classList.remove('drawer-open'); });
  M.syncTools();
};

function onKey(e) {
  const t = document.activeElement;
  const typing = t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable);
  const c = e.ctrlKey || e.metaKey;
  if (D.$('#modalRoot').children.length) return;
  if (c && !typing) {
    const k = e.key.toLowerCase();
    if (k === 'z') { e.preventDefault(); e.shiftKey ? RNBX.history.redo() : RNBX.history.undo(); return; }
    if (k === 'y') { e.preventDefault(); RNBX.history.redo(); return; }
    if (k === 'c') { RNBX.project.copy(); return; }
    if (k === 'x') { RNBX.project.copy(); RNBX.removeObjects(S.selection.slice()); return; }
    if (k === 'v') { e.preventDefault(); RNBX.project.paste(); return; }
    if (k === 'd') { e.preventDefault(); RNBX.project.duplicate(); return; }
    if (k === 'a') { e.preventDefault(); RNBX.select(S.doc.objects.filter(o => !o.hidden).map(o => o.id)); return; }
    if (k === 'g') { e.preventDefault(); e.shiftKey ? RNBX.groups.ungroup(S.selection.slice()) : RNBX.groups.group(S.selection.slice()); return; }
    if (k === ']') { e.preventDefault(); RNBX.layers.order('front'); return; }
    if (k === '[') { e.preventDefault(); RNBX.layers.order('back'); return; }
  }
  if (c) {
    const k = e.key.toLowerCase();
    if (k === 's') { e.preventDefault(); RNBX.project.save(); return; }
    if (k === 'o') { e.preventDefault(); RNBX.project.pickFile('.json,application/json', f => RNBX.project.openFile(f)); return; }
    if (k === 'e') { e.preventDefault(); RNBX.dialogs.exporter(); return; }
    return;
  }
  if (typing) return;
  const selObjs = RNBX.selected().filter(o => !o.locked);
  const nudge = (dx, dy) => {
    if (!selObjs.length) return;
    RNBX.history.checkpoint('nudge');
    selObjs.forEach(o => { o.x += dx; o.y += dy; });
    RNBX.anim.touch(selObjs.map(o => o.id));
    RNBX.changed();
  };
  const step = e.shiftKey ? 5 : 0.5;
  switch (e.key) {
    case 'Delete': case 'Backspace': if (S.selection.length) { e.preventDefault(); RNBX.removeObjects(S.selection.slice()); } break;
    case 'Escape': if (S.playing) { RNBX.anim.showStill(); break; } if (S.ui.tool !== 'select') RNBX.canvas.setTool('select'); else RNBX.select([]); RNBX.palette.build(); break;
    case 'ArrowLeft': e.preventDefault(); nudge(-step, 0); break;
    case 'ArrowRight': e.preventDefault(); nudge(step, 0); break;
    case 'ArrowUp': e.preventDefault(); nudge(0, -step); break;
    case 'ArrowDown': e.preventDefault(); nudge(0, step); break;
    case 'r': case 'R': RNBX.inspector.rotateBy((e.shiftKey ? -1 : 1) * (e.altKey ? 1 : 15)); break;
    case 'f': case 'F': RNBX.inspector.flip(); break;
    case 'o': case 'O': RNBX.canvas.orientToBeam(); break;
    case 'g': case 'G': toggleUi('grid', 'Grid'); break;
    case 'd': case 'D': if (RNBX.draw) RNBX.draw.toggle(); break;
    case 'l': case 'L': if (e.shiftKey) RNBX.labels.arrange(); else toggleStyle('showLabels', 'Labels'); break;
    case 'p': case 'P': toggleStyle('polarization', 'Polarisation marks'); break;
    case 't': case 'T': if (e.shiftKey) RNBX.layout.tidy(); else RNBX.timeline.toggle(); break;
    case 'k': case 'K': RNBX.anim.toggle(); break;
    case 'i': case 'I': if (S.selection.length) { RNBX.anim.addKey(S.selection); RNBX.timeline.show(); } break;
    case 'a': case 'A': if (!e.shiftKey) RNBX.animateUI.open(); break;
    case '1': M.setMode('schematic'); break;
    case '2': M.setMode('shaded'); break;
    case '3': M.setMode('3d'); break;
    case '0': RNBX.canvas.fit(); break;
    case '+': case '=': RNBX.canvas.zoomBy(1.25); break;
    case '-': case '_': RNBX.canvas.zoomBy(0.8); break;
    case '?': RNBX.dialogs.help(); break;
    default:
  }
}
})();
