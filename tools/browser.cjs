// Offline regression tests. No server, Google tags, external frames or real form POSTs.
const { chromium, webkit } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const engine = process.argv[2] || 'chromium';
const root = path.resolve(__dirname, '..');
const site = 'https://clinic.test/';
const widths = [320, 375, 390, 430, 768, 851, 1024, 1440, 1920];
const pages = ['', 'en/'].flatMap(dir => fs.readdirSync(path.join(root, dir))
  .filter(name => name.endsWith('.html')).map(name => dir + name.replace(/^index\.html$/, '')));

async function run(browser) {
  const errors = [];
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== 'GET') errors.push('Unexpected non-GET request');
    if (request.method() !== 'GET' || url.origin !== new URL(site).origin) return route.abort();
    const file = path.resolve(root, decodeURIComponent(url.pathname.slice(1)) +
      (url.pathname.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) {
      errors.push(url.pathname);
      return route.abort();
    }
    return route.fulfill({ path: file });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  const go = file => page.goto(site + file, { waitUntil: 'domcontentloaded' });
  const visible = async selector => page.locator(selector).waitFor({ state: 'visible' });
  await go('');
  assert.equal(await page.evaluate(() => typeof window.gtag), 'undefined');
  await page.click('[data-analytics-choice="denied"]');
  assert.equal(await page.evaluate(() => typeof window.gtag), 'undefined');
  for (const file of pages) {
    await go(file);
    await visible('main');
    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 });
      const captcha = page.locator('.h-captcha');
      if (await captcha.count()) {
        assert((await captcha.boundingBox()).width >= 304, file + ' captcha @ ' + width);
      }
      const overflow = await page.evaluate(() => [...document.querySelectorAll('body *')]
        .filter(el => {
          const r = el.getBoundingClientRect();
          return r.width && (r.left < -1 || r.right > innerWidth + 1);
        }).map(el => el.className || el.tagName));
      assert.deepEqual(overflow, [], file + ' @ ' + width + ' ' + overflow);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('.menu-toggle');
    await visible('#navMenu');
    await page.locator('.menu-toggle').press('Escape');
    assert.equal(await page.isVisible('#navMenu'), false);
    for (const link of await page.locator('a[data-img]').all()) {
      await link.click();
      await visible('dialog[open]');
      await page.locator('dialog img').evaluate(img => img.decode());
      const box = await page.locator('dialog').boundingBox();
      assert(box.y >= 0 && box.y + box.height <= 845);
      await page.keyboard.press('Escape');
      await page.locator('dialog').waitFor({ state: 'hidden' });
      await page.waitForFunction(() => document.activeElement.matches('a[data-img]'));
    }
    for (const question of await page.locator('summary').all()) {
      await question.click();
      assert(await question.evaluate(el => el.parentElement.open));
      await question.click();
      assert(!await question.evaluate(el => el.parentElement.open));
    }
    if (await page.locator('#calendarIframe').count()) {
      assert.equal(await page.getAttribute('#calendarIframe', 'src'), null);
      await page.click('#terminBtn button');
      assert.equal(await page.getAttribute('#calendarIframe', 'src'), await page.getAttribute('.calendar-link', 'href'));
    }
    const lang = file.startsWith('en/') ? 'de' : 'en';
    const target = await page.locator('[data-lang=' + lang + ']').evaluate(a => a.href);
    await page.click('[data-lang=' + lang + ']');
    await page.waitForURL(target, { waitUntil: 'domcontentloaded' });
  }
  console.log(engine, pages.length * widths.length, 'layouts, navigation, languages, gallery, FAQ and calendars passed');

  await go('');
  await page.click('[data-analytics-settings]');
  await page.click('[data-analytics-choice="granted"]');
  await page.click('a[href="#termin"]');
  await page.click('#terminBtn button');
  const events = () => page.evaluate(() => window.dataLayer.filter(e => e[0] === 'event').map(e => e[1]));
  assert.deepEqual(await events(), ['page_view', 'booking_click']);
  for (const file of ['kontakt.html', 'en/contact.html']) {
    await go(file);
    const result = await page.evaluate(async () => {
      const form = document.querySelector('form');
      const status = document.querySelector('.form-status');
      const submit = () => form.dispatchEvent(new Event('submit', { cancelable: true }));
      const pause = () => new Promise(resolve => setTimeout(resolve, 10));
      let calls = 0;
      window.fetch = async () => {
        calls++;
        if (calls === 3) throw new Error('offline');
        return { ok: true, json: async () => ({ success: calls === 1 }) };
      };
      window.hcaptcha = { reset() { throw new Error('mock cleanup'); } };
      submit();
      const blocked = calls === 0 && status.classList.contains('error');
      const token = document.createElement('input');
      token.type = 'hidden';
      token.name = 'h-captcha-response';
      token.defaultValue = 'local-only';
      form.append(token);
      submit();
      submit();
      await pause();
      const sent = calls === 1 && !status.classList.contains('error');
      submit();
      await pause();
      const failed = calls === 2 && status.classList.contains('error');
      submit();
      await pause();
      document.addEventListener('click', e => e.preventDefault());
      for (const protocol of ['tel', 'mailto']) {
        const link = document.querySelector('a[href^="' + protocol + ':"]');
        link.click();
        link.click();
      }
      return [blocked, sent, failed, calls === 3 && status.classList.contains('error'),
        !form.querySelector('button[type=submit]').disabled, form.elements.company.offsetWidth === 0,
        [...form.querySelectorAll('label[for]')].filter(el => el.control).length === 5];
    });
    assert(result.every(Boolean), file + ' ' + result);
    assert.deepEqual(await events(), ['page_view', 'contact_form_success', 'phone_click', 'email_click']);
  }
  await go('');
  await page.click('[data-analytics-settings]');
  await Promise.all([page.waitForEvent('domcontentloaded'), page.click('[data-analytics-choice="denied"]')]);
  assert.equal(await page.evaluate(() => typeof window.gtag), 'undefined');
  assert.equal(await page.evaluate(() => localStorage.getItem('taitcm-analytics-consent-v1')), 'denied');
  await context.route('**/js/main.js*', route => route.abort());
  await go('faq.html');
  await visible('nav a:first-child');
  await visible('footer');
  await page.locator('summary').first().click();
  assert.equal(await page.locator('details[open]').count(), 1);
  await go('');
  await visible('.calendar-link');
  assert.deepEqual(errors, []);
  console.log('Consent, event deduplication, form responses and blocked-script fallbacks passed');
}

(async () => {
  const browser = await (engine === 'webkit' ? webkit : chromium).launch({
    channel: ['chrome', 'msedge'].includes(engine) ? engine : undefined,
    args: process.env.IN_PROCESS_GPU ? ['--disable-gpu', '--in-process-gpu'] : []
  });
  try { await run(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
