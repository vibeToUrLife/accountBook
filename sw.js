const CACHE_NAME = "accountbook-v49";
const CDN_CACHE = "accountbook-cdn-v16";
// The app shell is cached as "./", never "./index.html": Vercel (cleanUrls) answers
// /index.html with a 308 to /, and a page load can't be answered with a cached
// redirect (Safari: "Response served by service worker has redirections").
const SHELL = "./";
// How long a page load waits for the network before using the cached shell. Kept
// short: the launch screen can't appear before the page does.
const NAV_TIMEOUT_MS = 800;
// Every file the app needs to start and work offline, as one set: saved together when
// a release is installed, and never replaced afterwards. So whichever release is
// installed, its page and its files belong together. Same ?v= as in index.html and the
// imports (tests/sw.test.mjs checks that nothing the app loads is missing here).
const PRECACHE = [
  SHELL,
  "./styles.css?v=30",
  "./app.js?v=40",
  "./js/boot.js?v=14",
  "./utils.js?v=15",
  "./firebase.js?v=12",
  "./firebase-config.js?v=3",
  "./js/google-signin.js?v=1",
  "./js/totals.js?v=6",
  "./js/choice.js?v=2",
  "./js/clean.js?v=3",
  "./js/wallets.js?v=2",
  "./js/follow-records.js?v=3",
  "./js/statement-file.js?v=2",
  "./js/statement.js?v=2",
  "./js/statement-check.js?v=2",
  "./js/statement-pages.js?v=2",
  "./js/statement-rows.js?v=2",
  "./js/statement-ways.js?v=2",
  "./js/statement-words.js?v=2",
  "./js/statement-records.js?v=2",
  "./js/report-pdf.js?v=1",
  "./js/i18n.js?v=15",
  "./js/i18n.zh.js?v=16",
  "./js/backup.js?v=11",
  "./js/receipt-text.js?v=2",
  "./js/assistant-parser.js?v=9",
  "./js/assistant-wallets.js?v=2",
  "./js/assistant-words.js?v=4",
  "./js/features/record-list.js?v=3",
  "./js/features/records-page.js?v=3",
  "./js/features/category-picker.js?v=3",
  "./js/features/budgets.js?v=3",
  "./js/features/statistics.js?v=3",
  "./js/features/wallets.js?v=3",
  "./js/features/import.js?v=3",
  "./js/features/overview.js?v=3",
  "./js/features/assistant.js?v=12",
  "./js/features/debts.js?v=15",
  "./js/features/draft.js?v=3",
  "./js/features/goals.js?v=16",
  "./js/features/receipts.js?v=17",
  "./js/features/recurring.js?v=15",
  "./js/features/reminders.js?v=3",
  "./js/features/sharing.js?v=3",
  "./js/features/subscriptions.js?v=16",
  "./js/features/targets.js?v=15",
  "./js/features/templates.js?v=16",
  "./js/features/upcoming.js?v=15",
  "./js/features/report.js?v=9",
  "./favicon.svg?v=3",
  "./icons/apple-touch-icon.png?v=1",
];

// CDN hosts that serve static libraries/fonts we can safely cache for offline use.
const CACHEABLE_CDN_HOSTS = [
  "cdn.jsdelivr.net",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "www.gstatic.com", // Firebase SDK ESM modules
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== CDN_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return; // never touch writes (Firestore POST/PATCH)
  const url = new URL(e.request.url);

  // Straight to the network, never cached: the server's functions (api/), and
  // /__/auth/handler, where Google sign-in comes back with its token. (Handled as a page
  // load, that would be answered with the shell when the network is slow.)
  if (url.origin === location.origin && /^\/(api|__)\//.test(url.pathname)) return;

  // Cross-origin: only cache known static CDN libraries/fonts.
  // Firebase API/Auth calls (googleapis.com, identitytoolkit, firestore) are left alone.
  if (url.origin !== location.origin) {
    if (CACHEABLE_CDN_HOSTS.includes(url.hostname)) {
      e.respondWith(
        caches.open(CDN_CACHE).then((cache) =>
          cache.match(e.request).then((cached) => {
            const fetched = fetch(e.request)
              .then((response) => {
                // Cache successful or opaque (cross-origin) responses.
                if (response && (response.ok || response.type === "opaque")) {
                  cache.put(e.request, response.clone());
                }
                return response;
              })
              .catch(() => cached);
            return cached || fetched;
          })
        )
      );
    }
    return; // other cross-origin requests pass through untouched
  }

  // Page loads (home-screen launch, reload, typed URL).
  if (e.request.mode === "navigate") {
    e.respondWith(handleNavigation(e.request));
    return;
  }

  // Files with ?v= belong to one release and never change: once cached, always the
  // cached copy. The server ignores ?v=, so fetching one again after a deploy would
  // put the next release's file under this release's name.
  const versioned = url.searchParams.has("v");

  // The rest (icons, manifest): the cached copy now, refreshed for next time.
  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached && versioned) return cached;
      const fetched = fetch(e.request).then((response) => {
        // A missing file is answered with the app's page (vercel.json); that must not
        // be kept under a script's name.
        const isPage = (response.headers.get("content-type") || "").includes("text/html");
        if (response.ok && !response.redirected && !isPage) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
        }
        return response;
      }).catch(() => cached || Response.error());
      return cached || fetched;
    })
  );
});

// Network first, so a new deploy shows up on the next launch. The network answer is
// passed back untouched: a redirect (/index.html -> /) is followed by the browser.
// Offline, when the server fails, or when the network takes longer than NAV_TIMEOUT_MS,
// the cached shell answers instead. Every app route serves index.html, so one shell
// fits them all. The page isn't saved here: a new release's page saved before its files
// are (they only come with that release's install) could not start offline.
async function handleNavigation(request) {
  const network = fetch(request);
  const usable = network.then((response) => (response.status >= 500 ? null : response), () => null);
  const timeout = new Promise((resolve) => setTimeout(resolve, NAV_TIMEOUT_MS, null));
  const response = await Promise.race([usable, timeout]);
  if (response) return response;
  const cache = await caches.open(CACHE_NAME);
  return (await cache.match(SHELL)) || network;
}

// A reminder of what is due, from api/remind.mjs. One that can't be read is shown, too: Safari
// takes back the permission of an app that gets a message and shows nothing. (From 18.4 on it
// shows them by itself.)
self.addEventListener("push", (e) => {
  let message = null;
  try { message = e.data.json().notification; } catch { /* not one of ours */ }
  const { title = "Account Book", navigate, ...options } = message ?? {};
  e.waitUntil(self.registration.showNotification(title, { icon: "./icons/icon-192.png", ...options, data: { navigate } }));
});

// Tapping a notification opens the app, or brings it to the front; a reminder says on which page.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const of = (name) => new RegExp(`[?&]${name}=([\\w-]+)`).exec(e.notification.data?.navigate)?.[1];
  const [view, book] = [of("view"), of("book")]; // which page, and of which book if one uses several
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => "focus" in w);
      if (!open) return self.clients.openWindow(view ? `./?view=${view}${book ? `&book=${book}` : ""}` : "./");
      open.postMessage({ view, book });
      return open.focus();
    })
  );
});
