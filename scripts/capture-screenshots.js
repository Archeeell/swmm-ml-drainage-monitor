/**
 * Screenshot capture script for report documentation (R-02).
 * Captures the production app in ID and EN at desktop and mobile viewports.
 * Expects the 4 Pemogan demo points to be live in Firestore.
 *
 * Usage:
 *   node scripts/capture-screenshots.js
 *
 * Requirements:
 *   npm install
 *   npx playwright install chromium
 */

const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const PRODUCTION_URL = 'https://gen-lang-client-0547563139.web.app';
const SCREENSHOTS_DIR = path.join(__dirname, '..', 'screenshots');
const DESKTOP_VIEWPORT = { width: 1280, height: 800 };
const MOBILE_VIEWPORT = { width: 375, height: 812 };
const EXPECTED_MARKERS = 4;

const EXPECTED_FILES = [
  '01-dashboard-map-id-desktop.png',
  '02-point-detail-id-desktop.png',
  '03-history-chart-id-desktop.png',
  '04-whatif-simulation-id-desktop.png',
  '05-add-point-dialog-id-desktop.png',
  '06-map-legend-id-desktop.png',
  '07-dashboard-map-en-desktop.png',
  '08-point-detail-en-desktop.png',
  '09-whatif-simulation-en-desktop.png',
  '10-add-point-dialog-en-desktop.png',
  '11-dashboard-map-id-mobile.png',
  '12-bottom-sheet-peek-id-mobile.png',
  '13-bottom-sheet-expanded-id-mobile.png',
  '14-add-point-fab-id-mobile.png',
  '15-dashboard-map-en-mobile.png',
  '16-bottom-sheet-en-mobile.png',
];

if (!fs.existsSync(SCREENSHOTS_DIR)) {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function shot(page, filename) {
  console.log(`Capturing: ${filename}`);
  return page.screenshot({
    path: path.join(SCREENSHOTS_DIR, filename),
    fullPage: false,
  });
}

async function openApp(page) {
  const metaPromise = page
    .waitForResponse((r) => r.url().includes('/api/v1/meta'), { timeout: 90000 })
    .catch(() => null);

  await page.goto(PRODUCTION_URL, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });

  await page.waitForFunction(
    (count) => document.querySelectorAll('.drainage-marker-icon').length === count,
    EXPECTED_MARKERS,
    { timeout: 60000 },
  );
  await metaPromise;
  // Let OSM tiles, Firestore readings, and the API warm-up settle.
  await delay(4000);

  const markers = await page
    .locator('.drainage-marker-icon')
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
  console.log(`Markers loaded (${markers.length}):`);
  for (const marker of markers) console.log(`  - ${marker}`);
}

async function setLanguage(page, lang) {
  const current = await page.evaluate(() => document.documentElement.lang);
  if (current === lang) return;

  const label = lang === 'en' ? /English|Inggris/i : /Indonesian|Indonesia/i;
  const button = page.getByRole('button', { name: label });
  if ((await button.count()) > 0) {
    await button.first().click();
    await page.waitForFunction(
      (target) => document.documentElement.lang === target,
      lang,
      { timeout: 10000 },
    );
    await delay(600);
    console.log(`Language switched to ${lang.toUpperCase()}`);
  } else {
    console.warn(`Language button for ${lang} not found`);
  }
}

async function selectPoint(page, nameFragment) {
  const marker = page.locator(
    `.drainage-marker-icon[aria-label*="${nameFragment}"]`,
  );
  await marker.first().click();
  // Park the pointer on empty map area so hover tooltips do not appear on
  // unrelated markers after the map pans the selected point into view.
  const viewport = page.viewportSize();
  if (viewport) {
    await page.mouse.move(
      Math.round(viewport.width * 0.55),
      Math.round(viewport.height * 0.35),
    );
  }
  await delay(1200);
}

async function blurActiveElement(page) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });
  await delay(300);
}

async function closePointDetail(page, label) {
  const closeButton = page.getByRole('button', { name: label });
  if ((await closeButton.count()) > 0) {
    await closeButton.first().click();
    await delay(600);
  }
}

async function scrollToHistorySection(page) {
  await page.evaluate(() => {
    const headings = Array.from(
      document.querySelectorAll('aside h2, aside h3'),
    );
    const heading = headings.find((el) =>
      /Riwayat luapan/i.test(el.textContent ?? ''),
    );
    const section = heading?.closest('section');
    const scroller = section?.closest('aside > div');
    if (!section || !scroller) return;
    const sectionRect = section.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    scroller.scrollTop += sectionRect.top - scrollerRect.top - 12;
  });
  await delay(1000);
}

async function panMapUp(page, pixels) {
  const viewport = page.viewportSize();
  if (!viewport) return;
  const x = Math.round(viewport.width / 2);
  const startY = Math.round(viewport.height * 0.62);
  await page.mouse.move(x, startY);
  await page.mouse.down();
  await page.mouse.move(x, startY - pixels, { steps: 12 });
  await page.mouse.up();
  await delay(3000);
}

async function runWhatIf(page, sliderValue, resetLabel) {
  const slider = page.locator('#rainfall-slider');
  await slider.waitFor({ state: 'visible', timeout: 20000 });
  await slider.scrollIntoViewIfNeeded();
  await delay(300);

  const predictPromise = page
    .waitForResponse(
      (r) => r.url().includes('/api/v1/predict') && r.request().method() === 'POST',
      { timeout: 90000 },
    )
    .catch(() => null);

  await slider.fill(String(sliderValue));
  await predictPromise;
  await delay(1800);

  const resetButton = page.getByRole('button', { name: resetLabel });
  if ((await resetButton.count()) > 0) {
    return resetButton.first();
  }
  return null;
}

async function captureDesktop(browser) {
  console.log('\n=== Desktop (1280x800) ===');
  const context = await browser.newContext({
    viewport: DESKTOP_VIEWPORT,
    locale: 'id-ID',
  });
  const page = await context.newPage();

  await openApp(page);
  await setLanguage(page, 'id');

  // 01. Dashboard with map (ID)
  await shot(page, '01-dashboard-map-id-desktop.png');

  // 02. Point detail side panel (ID) — use the flood-status Pemogan point
  await selectPoint(page, 'Jl. Bypass Ngurah Rai - Pemogan');
  await page.locator('aside').first().waitFor({ state: 'visible' });
  await delay(1200);
  await shot(page, '02-point-detail-id-desktop.png');

  // 03. History chart (ID)
  await scrollToHistorySection(page);
  await delay(800);
  await shot(page, '03-history-chart-id-desktop.png');

  // 04. What-if simulation (ID)
  const resetId = await runWhatIf(page, 80, 'Keluar dari simulasi');
  await blurActiveElement(page);
  // The simulation banner shrinks the map; nudge the view up so the
  // southernmost Pemogan marker stays on screen.
  await panMapUp(page, 120);
  await page.locator('#rainfall-slider').scrollIntoViewIfNeeded();
  await delay(800);
  await shot(page, '04-whatif-simulation-id-desktop.png');
  if (resetId) {
    await resetId.click();
    await delay(800);
  }

  // 05. Add point dialog (ID)
  const addButtonId = page.locator('button:has-text("Tambah titik pantau")');
  if ((await addButtonId.count()) > 0) {
    await addButtonId.first().click();
    await page.getByRole('dialog').waitFor({ state: 'visible' });
    await delay(900);
    await shot(page, '05-add-point-dialog-id-desktop.png');
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await delay(400);
  } else {
    console.warn('ID add point button not found');
  }

  // 06. Map legend (ID) — close panel so the full map + legend is visible
  await closePointDetail(page, 'Tutup detail titik');
  await delay(600);
  await shot(page, '06-map-legend-id-desktop.png');

  // --- English (EN) ---
  await setLanguage(page, 'en');

  // 07. Dashboard with map (EN)
  await shot(page, '07-dashboard-map-en-desktop.png');

  // 08. Point detail with junction breakdown (EN)
  await selectPoint(page, 'Jl. Gelogor Carik');
  await page.locator('aside').first().waitFor({ state: 'visible' });
  await delay(1200);
  const junctionHeading = page
    .locator('aside')
    .getByRole('heading', { name: /Junction breakdown/i });
  if ((await junctionHeading.count()) > 0) {
    await junctionHeading.first().scrollIntoViewIfNeeded();
    await delay(800);
  }
  await shot(page, '08-point-detail-en-desktop.png');

  // 09. What-if simulation (EN)
  const resetEn = await runWhatIf(page, 80, 'Exit simulation');
  await blurActiveElement(page);
  await panMapUp(page, 120);
  await page.locator('#rainfall-slider').scrollIntoViewIfNeeded();
  await delay(800);
  await shot(page, '09-whatif-simulation-en-desktop.png');
  if (resetEn) {
    await resetEn.click();
    await delay(800);
  }

  // 10. Add point dialog (EN)
  const addButtonEn = page.locator('button:has-text("Add monitoring point")');
  if ((await addButtonEn.count()) > 0) {
    await addButtonEn.first().click();
    await page.getByRole('dialog').waitFor({ state: 'visible' });
    await delay(900);
    await shot(page, '10-add-point-dialog-en-desktop.png');
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await delay(400);
  } else {
    console.warn('EN add point button not found');
  }

  await context.close();
}

async function captureMobile(browser) {
  console.log('\n=== Mobile (375x812) ===');
  const context = await browser.newContext({
    viewport: MOBILE_VIEWPORT,
    locale: 'id-ID',
  });
  const page = await context.newPage();

  await openApp(page);
  await setLanguage(page, 'id');

  // 11. Dashboard with map and FAB (ID) — pan south so all 4 Pemogan
  // markers sit above the peek sheet instead of behind it.
  await panMapUp(page, 260);
  await shot(page, '11-dashboard-map-id-mobile.png');

  // 12. Bottom sheet peek (ID)
  await selectPoint(page, 'Jl. Gelogor Carik');
  const sheet = page.locator('section[data-snap]').first();
  await sheet.waitFor({ state: 'visible' });
  const handle = sheet.locator('button').first();
  await handle.focus();
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(
    () => document.querySelector('section[data-snap]')?.getAttribute('data-snap') === 'peek',
    null,
    { timeout: 5000 },
  );
  await delay(600);
  await shot(page, '12-bottom-sheet-peek-id-mobile.png');

  // 13. Bottom sheet expanded / full (ID)
  await handle.focus();
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(
    () => document.querySelector('section[data-snap]')?.getAttribute('data-snap') === 'half',
    null,
    { timeout: 5000 },
  );
  await handle.focus();
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(
    () => document.querySelector('section[data-snap]')?.getAttribute('data-snap') === 'full',
    null,
    { timeout: 5000 },
  );
  await delay(600);
  await shot(page, '13-bottom-sheet-expanded-id-mobile.png');

  // 14. Add point FAB (ID) — close detail so the map + FAB are visible
  await closePointDetail(page, 'Tutup detail titik');
  await delay(600);
  await shot(page, '14-add-point-fab-id-mobile.png');

  // --- English (EN) ---
  await setLanguage(page, 'en');

  // 15. Dashboard mobile (EN)
  await shot(page, '15-dashboard-map-en-mobile.png');

  // 16. Bottom sheet point detail (EN)
  await selectPoint(page, 'Jl. Raya Pemogan');
  await sheet.waitFor({ state: 'visible' });
  await blurActiveElement(page);
  await delay(1200);
  await shot(page, '16-bottom-sheet-en-mobile.png');

  await context.close();
}

async function captureScreenshots() {
  console.log('Starting R-02 screenshot capture...');
  console.log(`Production URL: ${PRODUCTION_URL}`);
  console.log(`Output directory: ${SCREENSHOTS_DIR}`);

  const browser = await chromium.launch({ headless: true });
  try {
    await captureDesktop(browser);
    await captureMobile(browser);

    const missing = EXPECTED_FILES.filter((file) => {
      const fullPath = path.join(SCREENSHOTS_DIR, file);
      return !fs.existsSync(fullPath) || fs.statSync(fullPath).size < 1024;
    });
    if (missing.length > 0) {
      throw new Error(`Missing or empty screenshots: ${missing.join(', ')}`);
    }
    console.log(`\n✅ ${EXPECTED_FILES.length}/${EXPECTED_FILES.length} screenshots captured.`);
  } finally {
    await browser.close();
  }
}

captureScreenshots()
  .then(() => {
    console.log('All screenshots captured successfully.');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\nScreenshot capture failed:', error);
    process.exit(1);
  });
