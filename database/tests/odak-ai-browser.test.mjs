// Veritabanı gerektirmez: statik site ve /app/ yerel önizleme sunucusundan açılır.
// Çalıştırma: ODAK_CHROME=/usr/bin/brave-browser node --test database/tests/odak-ai-browser.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { localServer } from '../../backend/local.mjs';
import { preview } from '../../backend/preview.mjs';

const pages = ['index', 'hakkimizda', 'kesfet', 'galeri', 'rezervasyon', 'iletisim', 'gizlilik'];
const shots = process.env.ODAK_SHOTS;
let server, browser, origin;

test.before(async () => {
  let handle;
  server = localServer((...args) => handle(...args));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  origin = 'http://127.0.0.1:' + server.address().port;
  handle = preview(() => new Response(null, { status: 404 }), origin);
  browser = await chromium.launch({ executablePath: process.env.ODAK_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  if (shots) await mkdir(shots, { recursive: true });
});
test.after(async () => { await browser?.close(); await new Promise((done) => server.close(done)); });

async function open(path, width, height = 800, options = {}) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', ...options });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(origin + path, { waitUntil: 'load' });
  return { context, page, errors };
}

// Düğmenin altında kalan tıklanabilir öğeler ve altbilgi yazıları.
const covered = (page) => page.evaluate(() => {
  const box = document.querySelector('.odak-ai-giris');
  if (getComputedStyle(box).opacity === '0') return [];
  const a = box.querySelector('.odak-ai-dugme').getBoundingClientRect();
  if (a.right > document.documentElement.clientWidth + 1) return ['düğme ekran dışında'];
  return [...document.querySelectorAll('a[href], button, input, select, textarea, summary, .footer-alt p')].filter((e) => {
    const r = e.getBoundingClientRect();
    return !box.contains(e) && r.width && r.height && r.height < 120 && r.right > a.left && r.left < a.right && r.bottom > a.top && r.top < a.bottom;
  }).map((e) => e.outerHTML.slice(0, 80));
});

for (const width of [320, 390, 1280]) {
  test(`7 sayfada ODAK AI düğmesi ve hızlı kart · ${width}px`, async () => {
    for (const name of pages) {
      const { context, page, errors } = await open(`/${name}.html`, width);
      const button = page.locator('.odak-ai-dugme');
      assert.equal(await button.count(), 1, name);
      assert.match(await button.textContent(), /ODAK AI · Uygulama/);
      const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const before = await overflow();
      await page.waitForTimeout(700);
      assert.equal(await page.locator('.odak-ai-giris').evaluate((e) => getComputedStyle(e).opacity), '1', name + ' ilk ekranda görünür');
      // Sayfa boyunca: düğme görünürken hiçbir kontrolün üstünde durmamalı.
      const total = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < total; y += 400) {
        await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y);
        await page.waitForTimeout(260);
        assert.deepEqual(await covered(page), [], `${name} ${width}px y=${y}`);
      }
      await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      await page.waitForTimeout(400);
      assert.deepEqual(await covered(page), [], name + ' altbilgi');

      await button.focus();
      await page.keyboard.press('Enter');
      assert.equal(await button.getAttribute('aria-expanded'), 'true');
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('href')), 'app/');
      assert.equal(await page.locator('.odak-ai-kur').getAttribute('href'), 'app/?yukle=1');
      const card = await page.locator('.odak-ai-kart').boundingBox();
      assert.ok(card.x >= 0 && card.y >= 0 && card.x + card.width <= width, name + ' kart ekranda');
      assert.equal(await overflow(), before, name + ' yatay taşma');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.odak-ai-kart').isHidden(), true);
      assert.equal(await page.evaluate(() => document.activeElement.className), 'odak-ai-dugme');
      assert.deepEqual(errors, [], name);
      await context.close();
    }
  });
}

test('mobil menü açıkken düğme gizlenir; gece modu ve kontrast', async () => {
  const { context, page } = await open('/index.html', 390);
  await page.locator('.menu-toggle').click();
  assert.equal(await page.locator('.odak-ai-giris').isHidden(), true);
  await page.keyboard.press('Escape');
  const ratio = (selector) => page.evaluate((s) => {
    const style = getComputedStyle(document.querySelector(s));
    const lum = (c) => c.match(/\d+/g).slice(0, 3).map((v) => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
      .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
    const [a, b] = [lum(style.color), lum(style.backgroundColor)].sort((x, y) => y - x);
    return (a + .05) / (b + .05);
  }, selector);
  await page.locator('.odak-ai-dugme').click();
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    for (const selector of ['.odak-ai-dugme', '.odak-ai-kart', '.odak-ai-ana']) assert.ok(await ratio(selector) >= 4.5, theme + ' ' + selector);
    if (shots) await page.screenshot({ path: `${shots}/site-390-${theme}.png` });
  }
  await context.close();
});

test('kurulum: ipucu, beforeinstallprompt düğmesi ve ?yukle=1', async () => {
  const { context, page, errors } = await open('/app/?yukle=1', 1280);
  const banner = page.locator('#installBanner');
  await banner.waitFor();
  assert.match(await banner.textContent(), /Tarayıcı menüsünden/);
  assert.equal(await page.locator('#installTop').isHidden(), true);
  // Tarayıcının olayı taklit edilir; gerçek kurulum penceresi otomasyonda açılamaz.
  const offer = () => page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = async () => { window.prompted = (window.prompted || 0) + 1; };
    event.userChoice = Promise.resolve({ outcome: 'dismissed' });
    dispatchEvent(event);
  });
  await offer();
  assert.equal(await page.locator('#installTop').isVisible(), true);
  if (shots) await page.screenshot({ path: shots + '/app-yukle-1280.png' });
  await page.locator('#installTop').click();
  assert.equal(await page.evaluate(() => window.prompted), 1);
  await offer();
  await banner.locator('.install-go').click();
  assert.equal(await page.evaluate(() => window.prompted), 2);
  await banner.locator('.install-x').click();
  assert.equal(await banner.isHidden(), true);
  await page.getByRole('button', { name: /Sunum Hesabıyla Gir/ }).first().click();
  await offer();
  const home = page.locator('main [data-install] .install-go');
  assert.equal(await home.isVisible(), true);
  await page.evaluate(() => go('settings'));
  assert.equal(await page.locator('main [data-install] .install-go').isVisible(), true);
  assert.deepEqual(errors, []);
  await context.close();
});

test('kurulu pencere: geniş düzen, gizli kurulum düğmesi, 3 palet gece/gündüz', async () => {
  // --app= kurulu pencereyle aynı display-mode: standalone değerini verir.
  const profile = await mkdtemp(join(tmpdir(), 'odak-pwa-'));
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.ODAK_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args: [`--app=${origin}/app/?yukle=1`], viewport: { width: 1280, height: 800 }, serviceWorkers: 'block',
  });
  const page = context.pages()[0] || await context.waitForEvent('page');
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForLoadState('load');
  assert.equal(await page.evaluate(() => matchMedia('(display-mode: standalone)').matches), true);
  assert.equal(await page.locator('#installBanner').isHidden(), true);
  assert.equal(await page.locator('.desktop-links').isHidden(), true);
  await page.getByRole('button', { name: /Sunum Hesabıyla Gir/ }).first().click();
  assert.equal(await page.locator('main [data-install]').isHidden(), true);
  const shell = await page.locator('#shell').boundingBox();
  assert.equal(Math.round(shell.width), 720);
  for (const palette of ['imza', 'botanik', 'kutuphane']) {
    for (const mode of [0, 1]) {
      for (const screen of ['home', 'cafe', 'locker']) {
        await page.evaluate(([p, m, s]) => { db.palette = p; db.theme = m; theme(); go(s); }, [palette, mode, screen]);
        const wide = await page.evaluate(() => [...document.querySelectorAll('#shell, main')].some((e) => e.scrollWidth > e.clientWidth + 1));
        assert.equal(wide, false, `${palette} ${mode} ${screen}`);
        if (shots && palette === 'imza') { await page.waitForTimeout(350); await page.screenshot({ path: `${shots}/app-standalone-${screen}-${mode}.png` }); }
      }
    }
  }
  await page.setViewportSize({ width: 390, height: 800 });
  assert.equal(Math.round((await page.locator('#shell').boundingBox()).width), 390);
  assert.deepEqual(errors, []);
  await context.close();
  await rm(profile, { recursive: true, force: true });
});
