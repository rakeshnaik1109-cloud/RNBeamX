/* The top bar at every width, the welcome screen, and text that stays inside its button */
'use strict';
module.exports = async ({ base, getBrowser, H }) => {
  H.suite('app · top bar and welcome screen');
  const browser = await getBrowser(), page = await H.openApp(browser, base);
  const bad = [], more = {};
  for (const wide of [false, true]) {
  // the second round has much wider letters, as with another system font
  if (wide) await page.addStyleTag({ content: '.topbar, .topbar * { letter-spacing: 0.09em !important; }' });
  for (const w of [2000, 1700, 1536, 1440, 1366, 1280, 1180, 1100, 1024, 960, 900, 850, 821, 820, 700, 390, 340]) {
    await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(60); await page.evaluate(() => RNBX.menus.fitBar());
    const r = await page.evaluate(() => {
      const bar = document.querySelector('.topbar'), vis = [...bar.querySelectorAll('button, a')].filter(b => b.offsetParent !== null && getComputedStyle(b).visibility !== 'hidden').map(b => b.getBoundingClientRect()).sort((a, b) => a.left - b.left);
      const btn = document.querySelector('#btnMore'), shown = btn.offsetParent !== null;
      return { over: bar.scrollWidth - bar.clientWidth, page: document.documentElement.scrollWidth - innerWidth, out: vis.filter(b => b.left < 0 || b.right > innerWidth + 0.5).length, lap: vis.some((b, i) => i && b.left < vis[i - 1].right - 1), exp: document.querySelector('#btnExport').offsetParent !== null,
        hidden: bar.querySelectorAll('.bar-out:not(.sep):not(#versionPill):not(.brand-name):not(#styleSwitch)').length + (bar.querySelector('#styleSwitch.bar-out') ? 3 : 0), shown, items: innerWidth > 820 ? RNBX.menus.hiddenItems().length : null };
    });
    if (!wide) more[w] = r; if (r.over > 0 || r.page > 0 || r.out || r.lap || !r.exp || (r.items != null && (r.items !== r.hidden || r.shown !== r.hidden > 0))) bad.push([w, wide, r]);
  }
  }
  H.check('17 widths from 2000 to 340 px, in a normal and a wide font: nothing cut off or overlapping, and the More menu lists exactly what is missing', bad.length === 0, bad);
  H.check('a wide window shows everything', more[2000].hidden === 0 && !more[2000].shown, more[2000]);
  await page.setViewportSize({ width: 900, height: 800 }); await page.waitForTimeout(80);
  await page.evaluate(() => document.head.lastElementChild.remove()); await page.evaluate(() => RNBX.menus.fitBar());
  const act = await page.evaluate(() => { const g = RNBX.state.ui.grid; document.querySelector('#btnMore').click(); const b = [...document.querySelectorAll('.menu button')].find(x => /Grid/.test(x.textContent)); const t = b && b.textContent; if (b) b.click(); return { t, was: g, now: RNBX.state.ui.grid }; });
  H.check('an item works from the More menu and shows its state', /✓/.test(act.t || '') && act.was && !act.now, act);
  await page.setViewportSize({ width: 1440, height: 860 }); await page.waitForTimeout(80);
  const txt = await page.evaluate(() => { const o = []; document.querySelectorAll('.panel .btn').forEach(b => { if (b.offsetParent && b.scrollWidth > b.clientWidth + 1) o.push(b.textContent); }); const t = [...document.querySelectorAll('.tile')].filter(x => { const k = document.createRange(), r = x.getBoundingClientRect(); k.selectNodeContents(x.querySelector('span')); return [...k.getClientRects()].some(s => s.left < r.left || s.right > r.right); }).length; return { o, t, help: RNBX.menus.items.Help().filter(x => x.label).length }; });
  H.check('button and library text stays inside its box', txt.o.length === 0 && txt.t === 0, txt);
  H.check('Help menu has help, welcome, guide, Learn and the links', txt.help === 6);
  H.check('no welcome screen for a returning visitor', await page.evaluate(() => !document.querySelector('.modal-back')));
  H.check('no errors', page.errors.length === 0, page.errors);
  await page.close();

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const wp = await H.openApp(browser, base, { context: ctx, welcome: true });
  const w1 = await wp.evaluate(() => { const m = document.querySelector('.modal'); return { title: m && m.querySelector('h3').textContent, cards: m ? m.querySelectorAll('.tpl .tp svg').length : 0, wide: m ? m.scrollWidth <= m.clientWidth : false }; });
  H.check('first visit: the welcome screen opens with six drawn examples', w1.title === 'Welcome to RNBeamX' && w1.cards === 6 && w1.wide, w1);
  await wp.setViewportSize({ width: 390, height: 844 }); await wp.waitForTimeout(100);
  H.check('… on a phone every button in it is on screen', await wp.evaluate(() => [...document.querySelectorAll('.modal-foot .btn')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })));
  await wp.setViewportSize({ width: 1280, height: 800 });
  await wp.click('.modal .tpl'); await wp.waitForTimeout(200);
  H.check('… an example opens in one click', await wp.evaluate(() => !document.querySelector('.modal-back') && RNBX.state.doc.objects.length > 3));
  await wp.evaluate(() => { localStorage.removeItem('rnbx_autosave_v1'); RNBX.setDocument(RNBX.newDocument()); RNBX.project.autosaveNow(); }); await wp.reload(); await wp.waitForTimeout(400);
  H.check('… and it does not come back by itself', await wp.evaluate(() => !document.querySelector('.modal-back')));
  await wp.evaluate(() => localStorage.clear()); await wp.goto(base + '/index.html?template=michelson'); await wp.waitForTimeout(400);
  H.check('a link to a template opens the figure, not the welcome screen', await wp.evaluate(() => !document.querySelector('.modal-back') && RNBX.state.doc.objects.length > 3));
  await wp.goto(base + '/learn.html#dmask'); await wp.waitForTimeout(500);
  const lw = await wp.evaluate(() => { const i = document.querySelector('#learnRoot svg image'); return { wo: !!RNBX.waveoptics, field: /mm field/.test(document.querySelector('#learnRoot').textContent), img: !!i }; });
  H.check('learn.html: the diffraction demo shows its wave-optics pattern', lw.wo && lw.field && lw.img, lw);
  H.check('no errors on first visit', wp.errors.length === 0, wp.errors);
  await ctx.close();
};
