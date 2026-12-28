// The service worker (sw.js): what it answers itself, and that the app keeps working
// offline across releases. The browser parts it needs (Cache API, fetch, install and
// activate events) are small stand-ins here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ORIGIN = "https://accbook.vercel.app";
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (file) => readFileSync(path.join(ROOT, file), "utf8");
const SW = read("sw.js");
const PRECACHE = [...SW.match(/const PRECACHE = \[([\s\S]*?)\n\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const FILES = ["./", ...PRECACHE]; // (SHELL in PRECACHE is a name, not a string)

const keyOf = (request) => new URL(typeof request === "string" ? request : request.url, ORIGIN + "/").href;

/** A site that, like Vercel, ignores the query and answers unknown paths with the page. */
function makeSite() {
  const site = { release: "A", offline: false, status: 200, delays: {}, missing: [] };
  site.fetch = async (request) => {
    const { pathname } = new URL(keyOf(request));
    await new Promise((r) => setTimeout(r, site.delays[pathname] || 0));
    if (site.offline) throw new TypeError("Load failed");
    const isPage = pathname === "/" || site.missing.includes(pathname);
    return new Response(`${site.release}:${isPage ? "/" : pathname}`, {
      status: site.status,
      headers: { "content-type": isPage ? "text/html; charset=utf-8" : "text/javascript" },
    });
  };
  return site;
}

/** The Cache API, shared by every worker of a test like the browser's. */
function makeCaches(site) {
  const stores = new Map();
  const open = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    const put = async (request, response) => void store.set(keyOf(request), response);
    return {
      put,
      match: async (request) => store.get(keyOf(request))?.clone(),
      addAll: async (urls) => {
        const responses = await Promise.all(urls.map((u) => site.fetch(u)));
        for (const [i, r] of responses.entries()) {
          if (!r.ok) throw new TypeError("Request failed");
          await put(urls[i], r);
        }
      },
    };
  };
  return {
    stores,
    open: async (name) => open(name),
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (request) => {
      for (const name of stores.keys()) {
        const hit = await open(name).match(request);
        if (hit) return hit;
      }
    },
  };
}

/**
 * Runs sw.js; `release` renames its cache, as the next release does. `windows` are the app's
 * that are open; `done` has the notifications shown and the windows opened.
 */
function startWorker(site, caches, { release = "", windows = [] } = {}) {
  const handlers = {}, done = [];
  const source = SW.replace(/(const CACHE_NAME = ")([^"]+)"/, (m, pre, name) => `${pre}${name}${release}"`);
  vm.runInNewContext(source, {
    self: {
      addEventListener: (type, fn) => (handlers[type] = fn), skipWaiting() {},
      clients: { claim() {}, matchAll: async () => windows, openWindow: async (url) => void done.push(`open ${url}`) },
      registration: { showNotification: async (title, options) => void done.push({ title, ...options }) },
    },
    location: new URL(ORIGIN + "/sw.js"),
    caches, fetch: site.fetch, URL, Promise, Response,
    setTimeout: (fn, ms, ...args) => setTimeout(fn, ms / 20, ...args), // 800 ms → 40 ms
  });
  const run = async (type, event = {}) => {
    let work;
    handlers[type]({ ...event, waitUntil: (p) => (work = p) });
    await work;
  };
  return {
    done,
    push: (text) => run("push", { data: text === undefined ? null : { json: () => JSON.parse(text) } }),
    /** Taps a notification that carries this. */
    tap: (data) => run("notificationclick", { notification: { data, close() {} } }),
    install: () => run("install"),
    activate: () => run("activate"),
    handler: handlers.fetch,
    /** The text the page gets for this request. */
    get: async (url, mode = "no-cors") => {
      let answer = null;
      handlers.fetch({ request: { method: "GET", url: keyOf(url), mode }, respondWith: (p) => (answer = p) });
      const response = await answer;
      if (response.type === "error") throw new TypeError("Load failed"); // as fetch() does
      return response.text();
    },
  };
}

/** Whether the service worker answers this request itself. */
function answers(handler, url, mode = "no-cors") {
  let answered = false;
  handler({ request: { method: "GET", url: ORIGIN + url, mode }, respondWith: (p) => { answered = true; Promise.resolve(p).catch(() => {}); } });
  return answered;
}

const settle = () => new Promise((r) => setTimeout(r, 120));
/** Every file of a release, as the installed app gets them; "A:/app.js" and so on. */
const load = (worker) => Promise.all(FILES.map((f) => worker.get(f, f === "./" ? "navigate" : "no-cors")));
const release = (name) => FILES.map((f) => `${name}:${new URL(keyOf(f)).pathname}`);

test("the sign-in return page and other /__/ paths go straight to the network", () => {
  // Answered as a page load, /__/auth/handler (where Google sign-in comes back with its
  // token) would be replaced by the app's page when the network is slow.
  const { handler } = startWorker(makeSite(), makeCaches(makeSite()));
  assert.equal(answers(handler, "/__/auth/handler?apiKey=x&authType=signInViaRedirect", "navigate"), false);
  assert.equal(answers(handler, "/__/auth/iframe?apiKey=x", "navigate"), false);
  assert.equal(answers(handler, "/__/auth/handler.js"), false);
  assert.equal(answers(handler, "/__/firebase/init.json"), false);
});

test("the server's functions are always asked themselves", () => {
  const { handler } = startWorker(makeSite(), makeCaches(makeSite()));
  assert.equal(answers(handler, "/api/push"), false);
  assert.equal(answers(handler, "/apirate.js"), true);
});

test("a reminder from the server is shown; so is one that can't be read", async () => {
  const worker = startWorker(makeSite(), makeCaches(makeSite()));
  await worker.push(JSON.stringify({ web_push: 8030, notification: { title: "今天到期", body: "Netflix RM55.00", tag: "due", navigate: "https://accbook.vercel.app/?view=subscriptions" } }));
  for (const odd of [undefined, "", "hello", "{}", "null", '{"notification":null}']) await worker.push(odd).catch((err) => assert.fail(`${odd}: ${err}`));
  assert.equal(worker.done.length, 7);
  const { title, body, tag, icon, data } = worker.done[0];
  assert.deepEqual([title, body, tag, icon, data.navigate], ["今天到期", "Netflix RM55.00", "due", "./icons/icon-192.png", "https://accbook.vercel.app/?view=subscriptions"]);
  assert.ok(worker.done.slice(1).every((n) => n.title === "Account Book"));
});

test("a tap on a notification opens the app, or brings it to the front, on the right page", async () => {
  const windows = [];
  const worker = startWorker(makeSite(), makeCaches(makeSite()), { windows });
  await worker.tap({ navigate: "https://accbook.vercel.app/?view=debts" });
  await worker.tap(null); // a budget alert
  assert.deepEqual(worker.done, ["open ./?view=debts", "open ./"]);
  await worker.tap({ navigate: "https://accbook.vercel.app/?view=debts&book=aB3_-x" });
  assert.equal(worker.done.pop(), "open ./?view=debts&book=aB3_-x");
  windows.push({ focus: async () => worker.done.push("focus"), postMessage: ({ view, book }) => worker.done.push(book ? `${view} of ${book}` : view) });
  worker.done.length = 0;
  await worker.tap({ navigate: "https://accbook.vercel.app/?view=debts" });
  await worker.tap(undefined);
  await worker.tap({ navigate: "https://accbook.vercel.app/?view=debts&book=ann" });
  assert.deepEqual(worker.done, ["debts", "focus", undefined, "focus", "debts of ann", "focus"]);
});

test("the app's own pages and files are still served by the service worker", () => {
  const { handler } = startWorker(makeSite(), makeCaches(makeSite()));
  assert.equal(answers(handler, "/", "navigate"), true);
  assert.equal(answers(handler, "/app.js?v=18"), true);
});

test("an update cut short still leaves an app that starts offline", async () => {
  const site = makeSite(), caches = makeCaches(site);
  const worker = startWorker(site, caches);
  await worker.install();
  await worker.activate();
  assert.deepEqual(await load(worker), release("A"));

  // Release B is deployed. The app opens on a slow connection: the saved page comes up,
  // the new one arrives later. The signal goes before B's files are all here.
  site.release = "B";
  site.delays["/"] = 75;
  assert.equal(await worker.get("./", "navigate"), "A:/");
  await load(worker);
  await settle();
  site.offline = true;
  assert.deepEqual(await load(worker), release("A"), "offline, the page and its files are all release A");
});

test("a finished update starts offline too, all from the new release", async () => {
  const site = makeSite(), caches = makeCaches(site);
  const before = startWorker(site, caches);
  await before.install();
  await before.activate();
  site.release = "B";
  assert.equal(await before.get("./", "navigate"), "B:/", "online, the new page shows on the next launch");
  const after = startWorker(site, caches, { release: "-next" });
  await after.install();
  await after.activate();
  assert.equal((await caches.keys()).length, 1, "the old release's files are removed");
  site.offline = true;
  assert.deepEqual(await load(after), release("B"));
});

test("a page load falls back to the saved page when the server fails", async () => {
  const site = makeSite(), caches = makeCaches(site);
  const worker = startWorker(site, caches);
  await worker.install();
  Object.assign(site, { release: "B", status: 503 });
  assert.equal(await worker.get("./", "navigate"), "A:/");
});

test("the app's page is never saved under a script's name; icons are refreshed", async () => {
  const site = makeSite(), caches = makeCaches(site);
  const worker = startWorker(site, caches);
  site.missing.push("/js/gone.js");
  await worker.get("./js/gone.js?v=1");
  await worker.get("./icons/icon-192.png");
  await settle();
  site.release = "B";
  assert.equal(await worker.get("./icons/icon-192.png"), "A:/icons/icon-192.png");
  await settle();
  site.offline = true;
  assert.equal(await worker.get("./icons/icon-192.png"), "B:/icons/icon-192.png");
  await assert.rejects(worker.get("./js/gone.js?v=1"));
});

test("PRECACHE has every file the app loads, with the same ?v=", () => {
  const loaded = new Set();
  const visit = (file, text) => {
    const refs = [
      ...text.matchAll(/(?:from\s+|import\(\s*|import\s+|CHART_JS_URL = )"(\.{1,2}\/[^"]+)"/g),
      ...(file === "index.html" ? text.matchAll(/(?:src|href)="(\.\/[^"]+\?v=[^"]+)"/g) : []),
    ].map((m) => m[1]);
    for (const ref of refs) {
      const url = new URL(ref, `${ORIGIN}/${file}`);
      const name = "." + url.pathname + url.search;
      if (loaded.has(name)) continue;
      loaded.add(name);
      if (url.pathname.endsWith(".js")) visit(url.pathname.slice(1), read(url.pathname.slice(1)));
    }
  };
  visit("index.html", read("index.html"));
  assert.ok(loaded.size > 15, `found ${loaded.size} files`);
  assert.deepEqual([...loaded].sort(), PRECACHE.slice().sort());
  for (const file of PRECACHE) assert.ok(existsSync(path.join(ROOT, file.replace(/\?.*/, ""))), `${file} exists`);
  const paths = PRECACHE.map((f) => f.replace(/\?.*/, ""));
  assert.equal(new Set(paths).size, paths.length, "each file once, so everything imports the same copy of it");
});
