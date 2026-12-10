// End-to-end checks for <SectionDial> on the Booked page, in a real browser.
//
// Run against a running site:
//   npm run build && npm start            (in one terminal)
//   BASE_URL=http://localhost:3000 npm run test:e2e
// Needs Playwright with Chromium (npm i -D playwright && npx playwright install chromium).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const W = 1440;
const H = 900;
const IDS = ["overview", "brief", "research", "takeaways", "scope", "result", "design-system", "explorations", "corporate", "results", "reflection"];

let browser;
let page;
const errors = [];

before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

/** Fresh page at the top of /booked, loading screen gone. */
async function openBooked() {
  await page?.close();
  page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route((u) => !u.hostname.match(/^(localhost|127\.0\.0\.1)$/), (r) => r.abort());
  await page.goto(`${BASE_URL}/booked`, { waitUntil: "load" });
  await page.waitForSelector("[aria-live=polite]", { state: "detached", timeout: 20000 });
  await page.waitForSelector(".section-dial");
}

const current = () => page.evaluate(() => document.querySelector(".section-dial [aria-current]")?.getAttribute("href")?.slice(1));
/** Top of a section relative to the viewport. */
const topOf = (id) => page.evaluate((id) => Math.round(document.getElementById(id).getBoundingClientRect().top), id);
const dialScale = () =>
  page.evaluate(() => new DOMMatrixReadOnly(getComputedStyle(document.querySelector(".section-dial")).transform).a);
/** The current item's wheel angle as rendered. */
const currentAngle = () =>
  page.evaluate(() => {
    const a = document.querySelector(".section-dial [aria-current]").closest("li");
    return parseFloat(a.style.getPropertyValue("--a"));
  });
const waitUntil = async (fn, ms = 3000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await page.waitForTimeout(50);
  }
  return false;
};
/** Scroll the page like a reader would (after any dial-driven scroll has finished). */
const scrollToId = async (id) => {
  await page.waitForTimeout(500);
  await page.evaluate((id) => window.scrollTo(0, document.getElementById(id).getBoundingClientRect().top + window.scrollY), id);
};

test("every dial section has an anchor on the page", async () => {
  await openBooked();
  const hrefs = await page.$$eval(".section-dial a", (as) => as.map((a) => a.getAttribute("href")));
  assert.deepEqual(hrefs, IDS.map((id) => `#${id}`));
  for (const id of IDS) assert.ok(await page.$(`#${id}`), `missing #${id}`);
});

test("replaces the scroll-to-top button on this page only", async () => {
  const hidden = await page.$eval(".scroll-to-top", (el) => getComputedStyle(el).display);
  assert.equal(hidden, "none");
  const other = await browser.newPage({ viewport: { width: W, height: H } });
  await other.goto(`${BASE_URL}/potsale`, { waitUntil: "domcontentloaded" }); // no dial there
  const shown = await other.$eval(".scroll-to-top", (el) => getComputedStyle(el).display);
  assert.notEqual(shown, "none");
  await other.close();
});

test("starts on the first section, closed, at rest", async () => {
  assert.equal(await current(), "overview");
  assert.ok(Math.abs((await dialScale()) - 0.66) < 0.01);
  assert.ok(Math.abs((await currentAngle()) - 47) < 0.5);
});

test("scroll-spy follows the page through every section", async () => {
  for (const id of IDS) {
    await scrollToId(id);
    assert.ok(await waitUntil(async () => (await current()) === id), `expected ${id}, got ${await current()}`);
  }
  // and the wheel settles with the current section at its base angle
  assert.ok(await waitUntil(async () => Math.abs((await currentAngle()) - 47) < 0.2));
});

test("grows when the cursor comes near the corner, shrinks when it leaves", async () => {
  await page.mouse.move(W / 2, H / 2);
  assert.ok(await waitUntil(async () => Math.abs((await dialScale()) - 0.66) < 0.01), `should be closed away from the corner (${await dialScale()})`);
  // approach the corner: opens before the cursor reaches the closed plate (r ≈ 198px)
  await page.mouse.move(W - 160, H - 160, { steps: 6 }); // ~226px from the corner
  assert.ok(await waitUntil(async () => (await dialScale()) > 0.99), "did not open near the corner");
  const shadow = () => page.$eval(".section-dial__plate", (el) => getComputedStyle(el).boxShadow);
  assert.ok(await waitUntil(async () => /rgba\(0, 0, 0, 0\.55\)/.test(await shadow())), `drop shadow missing when open: ${await shadow()}`);
  await page.mouse.move(W / 3, H / 3, { steps: 6 });
  assert.ok(await waitUntil(async () => (await dialScale()) < 0.67), "did not close");
});

test("wheel over the plate flips one section per notch and the page follows quickly", async () => {
  await scrollToId("research");
  await waitUntil(async () => (await current()) === "research");
  await page.mouse.move(W - 120, H - 120, { steps: 4 });
  await page.waitForTimeout(500);
  const t0 = Date.now();
  await page.mouse.wheel(0, 100);
  assert.ok(await waitUntil(async () => (await current()) === "takeaways", 1000), "did not flip to next");
  assert.ok(await waitUntil(async () => Math.abs(await topOf("takeaways")) <= 2, 1500), "page did not reach the section");
  assert.ok(Date.now() - t0 < 1200, "page scroll too slow");
  assert.equal(await page.evaluate(() => location.hash), "#takeaways");
  await page.mouse.wheel(0, -100);
  assert.ok(await waitUntil(async () => (await current()) === "research", 1000), "did not flip back");
  assert.ok(await waitUntil(async () => Math.abs(await topOf("research")) <= 2, 1500));
});

test("quick scrolling flips several sections and lands exactly on the last one", async () => {
  assert.equal(await current(), "research");
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(40);
  }
  assert.ok(await waitUntil(async () => (await current()) === "design-system", 1500), `got ${await current()}`);
  assert.ok(await waitUntil(async () => Math.abs(await topOf("design-system")) <= 2, 2000), "page not on design-system");
  // the wheel settles with no leftover lean
  assert.ok(await waitUntil(async () => Math.abs((await currentAngle()) - 47) < 0.2, 1500));
});

test("small trackpad-style scrolls accumulate before flipping", async () => {
  const before = await current();
  await page.mouse.wheel(0, 20);
  await page.waitForTimeout(60);
  await page.mouse.wheel(0, 20);
  await page.waitForTimeout(250);
  assert.equal(await current(), before, "flipped too early");
  // and the leaning wheel springs back to rest
  assert.ok(await waitUntil(async () => Math.abs((await currentAngle()) - 47) < 0.2, 1500), "did not settle back");
});

test("stops at the ends instead of winding past them", async () => {
  await scrollToId("reflection");
  await waitUntil(async () => (await current()) === "reflection");
  await page.mouse.move(W - 120, H - 120);
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 100);
  await page.waitForTimeout(500);
  assert.equal(await current(), "reflection");
  await page.mouse.wheel(0, -100);
  assert.ok(await waitUntil(async () => (await current()) === "results", 1000), "end wound up: needed extra scrolls to come back");
  assert.ok(await waitUntil(async () => Math.abs(await topOf("results")) <= 2, 1500));
});

test("scrolling the page yourself interrupts the dial's page scroll", async () => {
  await scrollToId("brief");
  await waitUntil(async () => (await current()) === "brief");
  await page.mouse.move(W - 120, H - 120);
  await page.waitForTimeout(300);
  await page.click('.section-dial a[href="#research"]'); // dial starts scrolling the page
  await page.waitForTimeout(80);
  await page.mouse.move(W / 2, H / 2);
  await page.mouse.wheel(0, -400); // visitor scrolls up mid-animation
  await page.waitForTimeout(600);
  const top = await topOf("research");
  assert.ok(top > 50, `dial overrode the visitor's scroll (research top ${top})`);
});

test("dragging around the corner turns the wheel and the page follows", async () => {
  await scrollToId("brief");
  await waitUntil(async () => (await current()) === "brief");
  await waitUntil(async () => Math.abs((await currentAngle()) - 47) < 0.2); // wheel at rest
  const cx = W;
  const cy = H;
  const r = 180;
  const at = (deg) => [cx - r * Math.cos((deg * Math.PI) / 180), cy - r * Math.sin((deg * Math.PI) / 180)];
  await page.mouse.move(...at(30), { steps: 3 });
  await page.waitForTimeout(400);
  await page.mouse.down();
  // turn the plate up by ~2 sections (2 × 21°)
  for (let a = 30; a <= 30 + 42; a += 3) await page.mouse.move(...at(a));
  assert.ok(await waitUntil(async () => (await current()) === "takeaways", 1000), `while dragging got ${await current()}`);
  await page.waitForTimeout(300); // hold still so there is no flick
  await page.mouse.up();
  assert.ok(await waitUntil(async () => (await current()) === "takeaways", 800));
  assert.ok(await waitUntil(async () => Math.abs(await topOf("takeaways")) <= 2, 1500), "page did not follow the drag");
  assert.ok(await waitUntil(async () => Math.abs((await currentAngle()) - 47) < 0.2, 1500), "did not snap to rest");
});

test("a quick flick carries the wheel further than a slow drag", async () => {
  await scrollToId("brief");
  await waitUntil(async () => (await current()) === "brief");
  await waitUntil(async () => Math.abs((await currentAngle()) - 47) < 0.2);
  const at = (deg) => [W - 180 * Math.cos((deg * Math.PI) / 180), H - 180 * Math.sin((deg * Math.PI) / 180)];
  await page.mouse.move(...at(30));
  await page.waitForTimeout(300);
  await page.mouse.down();
  // fast: ~1.3 sections of turn in a few quick moves, released while moving
  for (const a of [36, 44, 52, 58]) await page.mouse.move(...at(a));
  await page.mouse.up();
  assert.ok(await waitUntil(async () => ["takeaways", "scope"].includes(await current()), 1500), `flick landed on ${await current()}`);
});

test("a drag does not also trigger a link click", async () => {
  // drag that starts on the faded previous label and moves down one section
  const prev = await page.$eval(".section-dial [aria-current]", (a) => a.closest("li").previousElementSibling.querySelector("a").getAttribute("href"));
  const box = await page.$eval(`.section-dial a[href="${prev}"] .section-dial__label`, (el) => {
    const b = el.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  await page.mouse.move(box.x, box.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(box.x - i * 8, box.y + i * 12);
  await page.waitForTimeout(300);
  await page.mouse.up();
  await page.waitForTimeout(600);
  assert.notEqual(`#${await current()}`, prev, "drag was treated as a click on the label");
});

test("clicking a faded neighbour jumps to it", async () => {
  await scrollToId("scope");
  await waitUntil(async () => (await current()) === "scope");
  await page.mouse.move(W - 120, H - 120, { steps: 4 });
  await page.waitForTimeout(600);
  await page.click('.section-dial a[href="#result"]');
  assert.ok(await waitUntil(async () => (await current()) === "result", 1000));
  assert.ok(await waitUntil(async () => Math.abs(await topOf("result")) <= 2, 1500));
  // after a click, moving the cursor away still closes the plate
  await page.mouse.move(W / 3, H / 3, { steps: 6 });
  assert.ok(await waitUntil(async () => (await dialScale()) < 0.67), "stayed open after clicking a name");
});

test("keyboard: Tab opens the plate; arrows move between sections, Home/End jump to the ends", async () => {
  await page.focus(".section-dial a[aria-current]");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab"); // keyboard focus (focus-visible) back on the dial
  assert.ok(await waitUntil(async () => (await dialScale()) > 0.99), "keyboard focus did not open the plate");
  await page.keyboard.press("Home");
  assert.ok(await waitUntil(async () => (await current()) === "overview", 1500));
  await page.keyboard.press("ArrowDown");
  assert.ok(await waitUntil(async () => (await current()) === "brief", 1000));
  await page.keyboard.press("ArrowRight");
  assert.ok(await waitUntil(async () => (await current()) === "research", 1000));
  await page.keyboard.press("ArrowUp");
  assert.ok(await waitUntil(async () => (await current()) === "brief", 1000));
  await page.keyboard.press("End");
  assert.ok(await waitUntil(async () => (await current()) === "reflection", 1500));
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("href")), "#reflection", "focus should follow the current section");
  assert.ok(await waitUntil(async () => Math.abs(await topOf("reflection")) <= 2 || (await page.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 2)), 1500), "page did not follow the keyboard");
});

test("the wheel animates smoothly: no jumps, no overshoot", async () => {
  await scrollToId("brief");
  assert.ok(await waitUntil(async () => (await current()) === "brief"), `scroll-spy stuck on ${await current()}`);
  // a long jump repaints lots of large images; wait until the wheel is at rest
  assert.ok(await waitUntil(async () => Math.abs((await currentAngle()) - 47) < 0.05, 4000), "wheel never came to rest");
  // sample the angle of the 'research' item every frame while flipping to it
  const samples = await page.evaluate(async () => {
    const li = document.querySelector('.section-dial a[href="#research"]').closest("li");
    const out = [];
    document.querySelector('.section-dial a[href="#research"]').click();
    const t0 = performance.now();
    while (performance.now() - t0 < 700) {
      await new Promise(requestAnimationFrame);
      out.push(parseFloat(li.style.getPropertyValue("--a")));
    }
    return out;
  });
  // research starts one step below (47 - 21 = 26°) and must rise to 47° monotonically
  assert.ok(samples[0] < 47);
  for (let i = 1; i < samples.length; i++) {
    assert.ok(samples[i] >= samples[i - 1] - 1e-6, `went backwards at frame ${i}`);
    assert.ok(samples[i] <= 47 + 1e-6, `overshot at frame ${i}: ${samples[i]}`);
    assert.ok(samples[i] - samples[i - 1] < 12, `jumped ${samples[i] - samples[i - 1]}° in one frame`);
  }
  assert.ok(Math.abs(samples.at(-1) - 47) < 0.3, `did not settle: ${samples.at(-1)}`);
});

test("one wheel notch flips one section on a 150%-scaled display too", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
  const m = await ctx.newPage();
  await m.route((u) => !u.hostname.match(/^(localhost|127\.0\.0\.1)$/), (r) => r.abort());
  await m.goto(`${BASE_URL}/booked`, { waitUntil: "load" });
  await m.waitForSelector("[aria-live=polite]", { state: "detached", timeout: 20000 });
  await m.mouse.move(1280 - 65, 720 - 65);
  await m.waitForTimeout(500);
  const cur = () => m.evaluate(() => document.querySelector(".section-dial [aria-current]")?.getAttribute("href"));
  await m.mouse.wheel(0, 100); // reported to the page as ~66.7px
  await m.waitForTimeout(800);
  assert.equal(await cur(), "#brief");
  await m.mouse.wheel(0, 100);
  await m.waitForTimeout(800);
  assert.equal(await cur(), "#research");
  await ctx.close();
});

test("phones: the dial is hidden and the back-to-top button is back", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const m = await ctx.newPage();
  await m.route((u) => !u.hostname.match(/^(localhost|127\.0\.0\.1)$/), (r) => r.abort());
  for (const path of ["/booked", "/opentext", "/agent", "/tipping"]) {
    await m.goto(`${BASE_URL}${path}`, { waitUntil: "load" });
    assert.equal(await m.locator(".section-dial").count(), 1, path);
    assert.ok(!(await m.locator(".section-dial").isVisible()), `dial visible on a phone at ${path}`);
    await m.evaluate(() => window.scrollTo(0, 3000));
    await m.waitForTimeout(400);
    assert.ok(await m.locator(".scroll-to-top").isVisible(), `no back-to-top button at ${path}`);
  }
  await ctx.close();
});

test("touch (tablet): tap opens the plate, tapping elsewhere closes it", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 1366 }, hasTouch: true, isMobile: true });
  const m = await ctx.newPage();
  await m.route((u) => !u.hostname.match(/^(localhost|127\.0\.0\.1)$/), (r) => r.abort());
  await m.goto(`${BASE_URL}/booked`, { waitUntil: "load" });
  await m.waitForSelector("[aria-live=polite]", { state: "detached", timeout: 20000 });
  const scale = () => m.evaluate(() => new DOMMatrixReadOnly(getComputedStyle(document.querySelector(".section-dial")).transform).a);
  assert.ok((await scale()) < 0.7);
  await m.touchscreen.tap(1024 - 30, 1366 - 30);
  await m.waitForTimeout(600);
  assert.ok((await scale()) > 0.99, "tap did not open");
  await m.touchscreen.tap(100, 200);
  await m.waitForTimeout(600);
  assert.ok((await scale()) < 0.7, "tap elsewhere did not close");
  await ctx.close();
});

// The same dial on the other case studies (Potsale has none).
for (const path of ["/opentext", "/agent", "/tipping"]) {
  test(`${path}: anchors exist, scroll-spy follows every section, wheel flips`, async () => {
    await page?.close();
    page = await browser.newPage({ viewport: { width: W, height: H } });
    page.on("pageerror", (e) => errors.push(`${path}: ${e}`));
    await page.route((u) => !u.hostname.match(/^(localhost|127\.0\.0\.1)$/), (r) => r.abort());
    await page.goto(`${BASE_URL}${path}`, { waitUntil: "load" });
    await page.waitForSelector("[aria-live=polite]", { state: "detached", timeout: 20000 });
    const ids = await page.$$eval(".section-dial a", (as) => as.map((a) => a.getAttribute("href").slice(1)));
    assert.ok(ids.length >= 5, `only ${ids.length} sections`);
    assert.equal(new Set(ids).size, ids.length, "duplicate anchors");
    for (const id of ids) assert.ok(await page.$(`#${id}`), `missing #${id}`);
    assert.equal(await page.$eval(".scroll-to-top", (el) => getComputedStyle(el).display), "none");
    // sections are in page order and each becomes current when scrolled to
    const tops = await page.evaluate((ids) => ids.map((id) => document.getElementById(id).getBoundingClientRect().top + scrollY), ids);
    for (let i = 1; i < tops.length; i++) assert.ok(tops[i] > tops[i - 1], `#${ids[i]} is above #${ids[i - 1]}`);
    for (const id of ids) {
      await scrollToId(id);
      assert.ok(await waitUntil(async () => (await current()) === id), `${path}: expected ${id}, got ${await current()}`);
    }
    // wheel over the plate flips back one section and the page follows
    await page.mouse.move(W - 120, H - 120, { steps: 4 });
    await page.waitForTimeout(500);
    await page.mouse.wheel(0, -100);
    const prev = ids.at(-2);
    assert.ok(await waitUntil(async () => (await current()) === prev, 1000), `${path}: wheel did not flip to ${prev}`);
    assert.ok(await waitUntil(async () => Math.abs(await topOf(prev)) <= 2, 1500), `${path}: page did not follow`);
  });
}

test("potsale keeps the scroll-to-top button and has no dial", async () => {
  await page.goto(`${BASE_URL}/potsale`, { waitUntil: "domcontentloaded" });
  assert.equal(await page.$(".section-dial"), null);
  assert.notEqual(await page.$eval(".scroll-to-top", (el) => getComputedStyle(el).display), "none");
});

test("no page errors", () => {
  assert.deepEqual(errors, []);
});
