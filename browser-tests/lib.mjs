// Shared helpers for the spec files: a static file server for the repository,
// and a phone-sized page with Firebase swapped for the in-memory stand-in in
// ./stubs (seeded per test). It opens in Chromium, or in what BROWSER names:
// webkit is the iPhone's engine.
import { test, before, after } from "node:test";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import * as playwright from "playwright";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const STUBS = fileURLToPath(new URL("./stubs/", import.meta.url));
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon",
};

/** Serve the repository like the live site (plain files, "/" → index.html, "/x" → x.html as Vercel's cleanUrls does). */
export function startServer() {
  const server = http.createServer(async (req, res) => {
    const { pathname, searchParams } = new URL(req.url, "http://localhost");
    let file = path.join(ROOT, pathname === "/" ? "index.html" : decodeURIComponent(pathname));
    if (!file.startsWith(ROOT)) return res.writeHead(403).end();
    try {
      const body = await readFile(file).catch(async (e) => {
        if (path.extname(file)) throw e;
        file += ".html";
        return readFile(file);
      });
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
      // "/?arrive=slow": the page comes in two pieces, the rest 600 ms after the launch
      // screen, the way a page can arrive over a slow phone network.
      if (pathname === "/" && searchParams.get("arrive") === "slow") {
        const html = body.toString(), cut = html.indexOf("</div>", html.indexOf('<div id="splash"')) + 6;
        res.write(html.slice(0, cut));
        return setTimeout(() => res.end(html.slice(cut)), 600);
      }
      res.end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, base: `http://127.0.0.1:${server.address().port}/` }));
  });
}

export const U = "users/u1/";
export const ts = (iso) => ({ __ts: Date.parse(iso) });
export const cat = (id, name, extra = {}) => [U + "categories/" + id, { name, budget: 0, budgetPeriod: "month", createdAt: ts("2026-08-01T00:00:00Z"), ...extra }];
// 1×1 PNG
export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

/**
 * Open the app signed in as users/u1 on a 393×852 phone in UTC+8 (or `zone`) at a fixed
 * time (`now`; null: with the real clock). `seed` = [[path, data]] documents; `stale` = what listeners see for a
 * collection (an out-of-date cache); `local` = what the device has stored; `keep`: that
 * and what the app wrote are still there when the page is loaded again, instead of the
 * beginning once more; `init` runs before the app (e.g. to start offline); `block` aborts
 * matching URLs (e.g. "/app.js"); `keyboard`: how much of a phone's screen its keyboard covers.
 */
export async function openApp(browser, base, {
  seed = [], stale = null, now = "2026-10-31T10:00:00+08:00", lang = "en", theme = "light",
  local = {}, keep = false, block = [], init = null, width = 393, zone = "Asia/Kuala_Lumpur", waitSignedIn = true, path: at = "", routes = [], keyboard = width < 980 ? 336 : 0,
} = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height: 852 }, timezoneId: zone, serviceWorkers: "block",
    isMobile: width < 980, hasTouch: width < 980,
  });
  if (now) await ctx.clock.setFixedTime(new Date(now));
  const requests = [];
  await ctx.route("**/*", (route) => {
    const url = new URL(route.request().url());
    requests.push(url.href);
    if (block.some((b) => url.href.includes(b))) return route.abort();
    if (url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/")) {
      return route.fulfill({
        status: 200, contentType: "application/javascript", headers: { "Access-Control-Allow-Origin": "*" },
        body: readFileSync(path.join(STUBS, path.basename(url.pathname)), "utf8"),
      });
    }
    if (url.hostname === "127.0.0.1" || url.protocol === "blob:") return route.continue(); // WebKit asks for those, too
    return route.abort(); // fonts and CDNs: tests run without the network
  });
  // Extra [pattern, handler] routes, which take precedence over the one above.
  for (const [pattern, handler] of routes) await ctx.route(pattern, handler);
  await ctx.addInitScript(({ seed, stale, lang, theme, local, keep }) => {
    window.__SEED = seed;
    window.__KEEP = keep;
    // As in Chromium here, and in the iPhone's home-screen app: messages could be allowed, but aren't.
    window.Notification ??= class { static permission = "denied"; static async requestPermission() { return "denied"; } };
    window.PushManager ??= class {};
    if (stale) window.__STALE = stale;
    try {
      localStorage.setItem("accountBook.lang", lang);
      localStorage.setItem("accountBook.theme", theme);
      localStorage.setItem("accountBook.helpTipDismissed", "1");
      if (keep && sessionStorage.getItem("__again")) return;
      sessionStorage.setItem("__again", "1");
      for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
    } catch {}
  }, { seed, stale, lang, theme, local, keep });
  if (keyboard) await ctx.addInitScript(iPhoneKeyboard, keyboard);
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(base + at, { waitUntil: "domcontentloaded" });
  if (waitSignedIn) await signedIn(page);
  return { ctx, page, errors, requests };
}

/**
 * In the page: a keyboard as an iPhone's. It comes a little after a field is entered, covers the
 * lower `height` pixels of the screen, so that nothing behind it can be tapped, and goes with the
 * field. Only visualViewport tells the page; what isn't fixed to the screen can be pushed up as far.
 */
function iPhoneKeyboard(height) {
  const seen = Object.assign(new EventTarget(), { offsetTop: 0, scale: 1 });
  const keys = document.createElement("div");
  keys.style.cssText = "position: fixed; inset: auto 0 0; z-index: 2147483647; background: #888c";
  for (const type of ["touchstart", "pointerdown", "mousedown"]) keys.addEventListener(type, (e) => { e.preventDefault(); e.stopPropagation(); }, { passive: false });
  Object.defineProperty(seen, "height", { get: () => innerHeight - keys.offsetHeight });
  Object.defineProperty(window, "visualViewport", { value: seen, configurable: true });
  let timer;
  const change = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const el = document.activeElement;
      const covers = /^(text|search|number|email|password|textarea)$/.test(el?.type) && !el.readOnly && el.checkVisibility() ? height : 0;
      if (covers === keys.offsetHeight) return;
      document.documentElement.append(keys);
      keys.style.height = document.body.style.paddingBottom = covers ? `${covers}px` : "";
      seen.dispatchEvent(new Event("resize"));
    }, 120);
  };
  for (const type of ["focusin", "focusout", "click"]) document.addEventListener(type, change, true); // a click may close the window with the field
}

export async function signedIn(page) {
  await page.waitForFunction(() => /Signed in|已登录/.test(document.getElementById("authStatus").textContent), null, { timeout: 10000 });
  await page.waitForTimeout(400);
}

/** The phone closed the app in the background, and it is opened again. (The stand-in's data is back to the seed.) */
export async function reopen(page) {
  await page.reload({ waitUntil: "domcontentloaded" });
  await signedIn(page);
}

/** For `init`: decoding a photo takes half a second, as on a phone. */
export const SLOW_PHOTOS = `{ const set = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src").set;
  Object.defineProperty(HTMLImageElement.prototype, "src", { configurable: true, get() { return this.getAttribute("src"); }, set(v) { if (String(v).startsWith("blob:")) setTimeout(() => set.call(this, v), 500); else set.call(this, v); } }); }`;

/** Signs `user` in, or out (null). A page that shows an account starts over for it. */
export async function signInAs(page, user) {
  const inUse = await page.evaluate(() => !document.getElementById("appContent").hidden);
  const loaded = inUse && page.waitForEvent("load", { timeout: 5000 });
  await page.evaluate((u) => { setTimeout(() => window.__signIn(u)); }, user);
  await loaded;
  if (user) return signedIn(page);
  await page.waitForFunction(() => !document.getElementById("authCard").hidden);
}

/** Documents directly under a collection path, as plain JSON. */
export const docs = (page, prefix) => page.evaluate((prefix) => Object.fromEntries(
  [...window.__store].filter(([k]) => k.startsWith(prefix) && !k.slice(prefix.length).includes("/"))
    .map(([k, v]) => [k.slice(prefix.length), JSON.parse(JSON.stringify(v))])), prefix);
export const storeKeys = (page) => page.evaluate(() => [...window.__store.keys()]);
export const settle = (page, ms = 400) => page.waitForTimeout(ms);
export const view = (page, name) => page.evaluate((n) => document.querySelector(`.sidebar-item[data-view="${n}"]`).click(), name);

/** Goes to a page and opens its form to add something, as its button does. */
export async function addForm(page, name) {
  await view(page, name);
  if (name === "budget") return page.click("#addCategoryBtn");
  const button = page.locator(`.view-section[data-view="${name}"] .add-form:not([open]) > summary`);
  if (await button.count()) await button.click();
}

/** Taps one of the buttons of `box` (js/choice.js), such as a category or "Revenue". */
export const pick = (page, box, value) => page.check(`${box} input[value="${value}"]`);
/** What is picked there, or the value of any other field. */
export const picked = (page, field) => page.$eval(field, (el) => el.value);

/** Taps a record in the list on the screen: its form slides up. */
export async function openRecord(page, id) {
  await page.click(`.rec[data-action="open-record"][data-id="${id}"]:visible`);
  await settle(page, 350);
}
/** Deletes a record of the list on the screen, with a yes to the question. */
export async function deleteRecord(page, id) {
  await openRecord(page, id);
  await page.click("#editTxDeleteBtn"); await page.click("#confirmYesBtn");
  await settle(page, 200);
}
/** From the Budget page: opens a category's records, and from there the form to change it. */
export async function editCategory(page, id) {
  await page.click(`.budget-row[data-category-id="${id}"]`); await page.click("#editCategoryBtn");
}
export const resume = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

/** Collect named checks and report every failure at the end of a test. */
export function checks() {
  const failed = [];
  const check = (name, ok, detail = "") => { if (!ok) failed.push(detail ? `${name} — ${detail}` : name); };
  check.done = () => assert.deepEqual(failed, [], `failed checks:\n  ${failed.join("\n  ")}`);
  return check;
}

/**
 * For a spec file: starts the server and the browser, and returns app(name, options,
 * steps). That is a test with the app open (see openApp) that runs its steps, then
 * reports the checks that failed. It always closes the page. app.open(options) only
 * opens the app, for tests that need several at once.
 */
export function appTests() {
  let browser, server, base;
  before(async () => {
    ({ server, base } = await startServer());
    browser = await launch();
  });
  after(async () => {
    await browser?.close();
    server?.close();
  });
  const open = (options) => openApp(browser, base, options);
  const app = (name, options, steps) => test(name, async () => {
    const check = checks();
    const opened = await open(options);
    try {
      await steps(opened.page, check, opened);
      check("no page errors", opened.errors.length === 0, opened.errors.join(" | "));
    } finally {
      await opened.ctx.close();
    }
    check.done();
  });
  return Object.assign(app, { open });
}

export const launch = () => playwright[process.env.BROWSER || "chromium"].launch();
