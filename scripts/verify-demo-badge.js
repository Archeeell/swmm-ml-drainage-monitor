const { chromium } = require('playwright');

const URL = 'https://gen-lang-client-0547563139.web.app';
const BADGE_RE = /Data demo|Demo data/;

function delay(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function setLanguage(page, lang) {
  const current = await page.evaluate(() => document.documentElement.lang);
  if (current === lang) return;
  const label = lang === 'en' ? /English|Inggris/i : /Indonesian|Indonesia/i;
  const button = page.getByRole('button', { name: label });
  await button.first().click();
  await page.waitForFunction((t) => document.documentElement.lang === t, lang, { timeout: 10000 });
  await delay(500);
}

async function visibleBadges(page) {
  const loc = page.getByText(BADGE_RE);
  const n = await loc.count();
  let visible = 0;
  const details = [];
  for (let i = 0; i < n; i++) {
    const el = loc.nth(i);
    if (await el.isVisible().catch(() => false)) {
      const box = await el.boundingBox();
      if (box && box.width > 0 && box.height > 0) {
        visible++;
        details.push({ text: (await el.textContent())?.trim(), box });
      }
    }
  }
  return { count: n, visible, details };
}

async function record(results, state, page) {
  const vp = page.viewportSize();
  const info = await visibleBadges(page);
  const inViewport = info.details.filter((d) => d.box.x >= 0 && d.box.y >= 0 && d.box.x + d.box.width <= vp.width && d.box.y + d.box.height <= vp.height).length;
  const markerCount = await page.locator('.drainage-marker-icon').count();
  const ok = inViewport >= 1;
  results.push({ state, viewport: `${vp.width}x${vp.height}`, lang: await page.evaluate(() => document.documentElement.lang), badges: info.visible, inViewport, markers: markerCount, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${state} | ${vp.width}x${vp.height} | ${await page.evaluate(() => document.documentElement.lang)} | badges=${info.visible} inViewport=${inViewport} markers=${markerCount}`);
}

async function openApp(page) {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => document.querySelectorAll('.drainage-marker-icon').length === 4, null, { timeout: 60000 });
  await delay(4000);
}

async function desktop(browser, lang, results) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: lang === 'id' ? 'id-ID' : 'en-US' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await openApp(page);
  await setLanguage(page, lang);
  const prefix = `desktop-${lang}`;

  await record(results, `${prefix}:dashboard`, page);

  // select point with flood/warning
  const marker = page.locator('.drainage-marker-icon').first();
  await marker.click();
  await page.locator('aside').first().waitFor({ state: 'visible' });
  await delay(1200);
  await record(results, `${prefix}:point-detail`, page);

  // scroll history within panel
  await page.evaluate(() => {
    const headings = Array.from(document.querySelectorAll('aside h2, aside h3'));
    const heading = headings.find((el) => /Riwayat luapan|Overflow history/i.test(el.textContent ?? ''));
    const section = heading?.closest('section');
    const scroller = section?.closest('aside > div');
    if (!section || !scroller) return;
    scroller.scrollTop += section.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12;
  });
  await delay(600);
  await record(results, `${prefix}:history`, page);

  // what-if
  const slider = page.locator('#rainfall-slider');
  if (await slider.count()) {
    await slider.scrollIntoViewIfNeeded();
    const predict = page.waitForResponse((r) => r.url().includes('/api/v1/predict') && r.request().method() === 'POST', { timeout: 90000 }).catch(() => null);
    await slider.fill('80');
    await predict;
    await delay(1200);
    await record(results, `${prefix}:whatif`, page);
    const reset = page.getByRole('button', { name: /Keluar dari simulasi|Exit simulation/i });
    if (await reset.count()) { await reset.first().click(); await delay(600); }
  } else {
    console.log(`FAIL | ${prefix}:whatif | slider missing`);
    results.push({ state: `${prefix}:whatif`, ok: false });
  }

  // close point detail
  const close = page.getByRole('button', { name: /Tutup detail titik|Close point detail/i });
  if (await close.count()) { await close.first().click(); await delay(500); }
  await record(results, `${prefix}:map-legend`, page);

  // add point dialog
  const addLabel = lang === 'id' ? 'Tambah titik pantau' : 'Add monitoring point';
  const addButton = page.locator(`button:has-text("${addLabel}")`);
  if (await addButton.count()) {
    await addButton.first().click();
    await page.getByRole('dialog').waitFor({ state: 'visible' });
    await delay(700);
    await record(results, `${prefix}:add-point-dialog`, page);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
  } else {
    console.log(`FAIL | ${prefix}:add-point-dialog | button missing`);
    results.push({ state: `${prefix}:add-point-dialog`, ok: false });
  }

  console.log(`console errors (${prefix}): ${errors.length}${errors.length ? ' -> ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

async function mobile(browser, lang, results) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, locale: lang === 'id' ? 'id-ID' : 'en-US' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await openApp(page);
  await setLanguage(page, lang);
  const prefix = `mobile-${lang}`;

  await record(results, `${prefix}:dashboard`, page);

  // select point
  await page.locator('.drainage-marker-icon').first().click();
  const sheet = page.locator('section[data-snap]').first();
  await sheet.waitFor({ state: 'visible' });
  await delay(900);
  await record(results, `${prefix}:bottom-sheet-half`, page);

  // peek
  const handle = sheet.locator('button').first();
  await handle.focus();
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelector('section[data-snap]')?.getAttribute('data-snap') === 'peek', null, { timeout: 5000 }).catch(() => null);
  await delay(500);
  await record(results, `${prefix}:bottom-sheet-peek`, page);

  // full
  const handle2 = sheet.locator('button').first();
  await handle2.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(() => document.querySelector('section[data-snap]')?.getAttribute('data-snap') === 'full', null, { timeout: 5000 }).catch(() => null);
  await delay(600);
  await record(results, `${prefix}:bottom-sheet-full`, page);

  // close detail
  const close = page.getByRole('button', { name: /Tutup detail titik|Close point detail/i });
  if (await close.count()) { await close.first().click(); await delay(500); }

  // add point dialog (FAB)
  const fab = page.locator('main button').filter({ has: page.locator('svg.lucide-plus') }).last();
  if (await fab.count()) {
    await fab.click();
    await page.getByRole('dialog').waitFor({ state: 'visible' });
    await delay(700);
    await record(results, `${prefix}:add-point-dialog`, page);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
  } else {
    console.log(`FAIL | ${prefix}:add-point-dialog | fab missing`);
    results.push({ state: `${prefix}:add-point-dialog`, ok: false });
  }

  console.log(`console errors (${prefix}): ${errors.length}${errors.length ? ' -> ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const results = [];
  try {
    for (const lang of ['id', 'en']) {
      await desktop(browser, lang, results);
      await mobile(browser, lang, results);
    }
  } finally {
    await browser.close();
  }
  const passed = results.filter((r) => r.ok).length;
  console.log(`\nSUMMARY: ${passed}/${results.length} states passed`);
  const failed = results.filter((r) => !r.ok);
  if (failed.length) {
    console.log('FAILED:', JSON.stringify(failed, null, 2));
    process.exit(1);
  }
})();
