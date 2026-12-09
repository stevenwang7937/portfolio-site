// End-to-end checks for the loading screen (src/components/preloader.tsx).
// Run with the section dial tests: BASE_URL=http://localhost:3000 npm run test:e2e
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";

let browser;
before(async () => (browser = await chromium.launch()));
after(async () => browser?.close());

/** Watch the loading screen: largest opacity it reached while `action` ran plus `ms`. */
async function maxLoaderOpacity(page, action, ms = 1500) {
  await page.evaluate(() => {
    window.__loaderMax = 0;
    const tick = () => {
      const inner = document.querySelector("[aria-live=polite] > div");
      const outer = document.querySelector("[aria-live=polite]");
      if (inner && outer) {
        const o = parseFloat(getComputedStyle(inner).opacity) * parseFloat(getComputedStyle(outer).opacity);
        window.__loaderMax = Math.max(window.__loaderMax, o);
      }
      window.__loaderRaf = requestAnimationFrame(tick);
    };
    tick();
  });
  await action();
  await page.waitForTimeout(ms);
  return page.evaluate(() => {
    cancelAnimationFrame(window.__loaderRaf);
    return window.__loaderMax;
  });
}

test("first visit with a slow connection shows the loading screen, then it goes", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.route((u) => !u.hostname.match(/^(localhost|127\.0\.0\.1)$/), (r) => r.abort());
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 40, downloadThroughput: 30e6 / 8, uploadThroughput: 5e6 / 8 });
  await page.goto(`${BASE_URL}/`, { waitUntil: "commit" });
  await page.waitForFunction(() => {
    const inner = document.querySelector("[aria-live=polite] > div");
    return inner && parseFloat(getComputedStyle(inner).opacity) > 0.9;
  }, null, { timeout: 5000 });
  await page.waitForSelector("[aria-live=polite]", { state: "detached", timeout: 15000 });
  await ctx.close();
});

test("going back to a page already loaded skips the loading screen", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.route((u) => !u.hostname.match(/^(localhost|127\.0\.0\.1)$/), (r) => r.abort());
  await page.goto(`${BASE_URL}/`, { waitUntil: "load" });
  await page.waitForSelector("[aria-live=polite]", { state: "detached", timeout: 15000 });

  // home → project (client-side navigation)
  await page.locator('a[href="/booked"]').first().evaluate((a) => a.click());
  await page.waitForURL("**/booked");
  await page.waitForSelector("[aria-live=polite]", { state: "detached", timeout: 15000 });

  // project → back to home: nothing new to load, so no loading screen at all
  const backMax = await maxLoaderOpacity(page, () => page.goBack());
  assert.ok(page.url().endsWith("/"), page.url());
  assert.ok(backMax < 0.05, `loading screen showed going back (opacity ${backMax})`);

  // and forward to the project again
  const fwdMax = await maxLoaderOpacity(page, () => page.goForward());
  assert.ok(page.url().endsWith("/booked"), page.url());
  assert.ok(fwdMax < 0.05, `loading screen showed going forward again (opacity ${fwdMax})`);
  await ctx.close();
});

test("a fresh page whose image is already in the browser cache never flashes the loader", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.route((u) => !u.hostname.match(/^(localhost|127\.0\.0\.1)$/), (r) => r.abort());
  await page.goto(`${BASE_URL}/booked`, { waitUntil: "load" });
  await page.waitForSelector("[aria-live=polite]", { state: "detached", timeout: 15000 });
  // warm the browser cache with the home hero, but this visit hasn't shown "/" yet
  await page.evaluate(() => new Promise((r) => { const i = new Image(); i.onload = i.onerror = r; i.src = "/images/home_hero_bg.png"; }));
  const max = await maxLoaderOpacity(page, () => page.locator('a[href="/"], a[href="/#work"]').first().evaluate((a) => a.click()));
  assert.ok(max < 0.05, `loader flashed for a cached page (opacity ${max})`);
  await ctx.close();
});
