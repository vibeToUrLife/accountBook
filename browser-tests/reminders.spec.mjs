// The switch for reminders of what is due (js/features/reminders.js) and what a phone makes of
// them (sw.js). What the server sends, and when, is tested in ../tests and ../firestore-tests.
import { appTests, view, pick, picked, docs, settle, signInAs, reopen, resume, U, ts, cat } from "./lib.mjs";

const app = appTests();
const KEY = Buffer.alloc(65, 7).toString("base64url"), OTHER_KEY = Buffer.alloc(65, 9).toString("base64url");
const RM = [U + "settings/preferences", { currencySymbol: "RM" }];
const DEBT = [U + "debts/d1", { person: "Ali", direction: "i_owe", amount: 200, dueDate: "2026-11-05", note: "", status: "outstanding", createdAt: ts("2026-10-01T00:00:00Z") }];
const NETFLIX = [U + "subscriptions/s1", { name: "Netflix", amount: 55, cycle: "monthly", nextRenewal: "2026-11-03", status: "active", createdAt: ts("2026-10-01T00:00:00Z") }];
const seed = [RM, cat("food", "Food"), DEBT, NETFLIX];

/** The server's functions: `answers.get` and `answers.post` are what it says, `asked` what the app wanted. */
function server(answers = {}) {
  const asked = [];
  const handler = async (route) => {
    const request = route.request();
    asked.push(request.method() === "POST" ? request.postDataJSON() : request.method());
    asked.for = new URL(request.url()).searchParams.get("project") ?? asked.for;
    const answer = request.method() === "POST" ? answers.post?.(asked.length) ?? { sent: true } : answers.get ?? { key: KEY };
    if (answer === "offline") return route.abort();
    await route.fulfill({ status: answer.error ? 503 : 200, json: answer });
  };
  return { asked, answers, routes: [["**/api/push*", handler]] };
}

/**
 * For `init`: a phone that can get messages; `__push` is what its browser knows of them. The
 * app looks after its address three seconds after the launch; here after a tenth of one.
 */
const phone = (state = {}) => `{
  const later = setTimeout;
  window.setTimeout = (run, ms, ...more) => later(run, ms === 3000 ? 100 : ms, ...more);
  const push = window.__push = { n: 0, address: null, permission: "default", answer: "granted", asked: [], gone: [], ...${JSON.stringify(state)} };
  const subscription = (address) => address && {
    toJSON: () => ({ endpoint: address, expirationTime: null, keys: { p256dh: "p-" + address.slice(-2), auth: "a-" + address.slice(-2) } }),
    async unsubscribe() { push.gone.push(address); if (push.address === address) push.address = null; return true; },
  };
  const reg = {
    pushManager: {
      async getSubscription() { if (push.held) await new Promise((go) => { push.held = go; }); return subscription(push.address); },
      async subscribe({ userVisibleOnly, applicationServerKey }) {
        if (push.permission !== "granted" || !userVisibleOnly) throw new DOMException("denied", "NotAllowedError");
        if (push.fails) throw new DOMException("push service error", "AbortError");
        push.key = [...applicationServerKey].slice(0, 2).join() + ":" + applicationServerKey.length;
        return subscription(push.address = "https://web.push.apple.com/s" + ++push.n);
      },
    },
    showNotification: async () => {},
  };
  window.Notification = class { static get permission() { return push.permission; } static async requestPermission() { push.asked.push(navigator.userActivation.isActive); return push.permission = push.answer; } };
  Object.defineProperty(navigator.serviceWorker, "ready", { get: () => Promise.resolve(reg) });
  navigator.serviceWorker.getRegistration = async () => reg;
}`;
const pushState = (page) => page.evaluate(() => window.__push);
const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("accountBook.reminders")));
const text = (page, selector) => page.$eval(selector, (el) => el.innerText.replace(/\s+/g, " ").trim());
const links = (page) => page.$$eval("[data-scroll-to='remindersPanel']", (els) => els.map((el) => !el.hidden).join());
const looked = (page) => settle(page, 250); // the app has looked after the address

app("not offered as long as the server isn't set up", { seed, init: phone(), routes: server({ get: { error: "missing" } }).routes }, async (page, check) => {
  await looked(page);
  await view(page, "settings");
  check("there is no such setting", await page.isHidden("#remindersPanel"));
  check("nor a link to it", (await links(page)) === "false,false,false", await links(page));
});

for (const [error, says] of [["unreadable", /FIREBASE_SERVICE_ACCOUNT/], ["refused", /Cloud Datastore User/], ["project", /accountbook-6e296/]]) {
  const { asked, routes } = server({ get: { error } });
  app(`a server that isn't set up right is reported in the settings: ${error}`, { seed, init: phone(), routes }, async (page, check) => {
    await looked(page);
    check("the server knows which project it is for", asked.for === "accountbook-6e296", asked.for);
    await view(page, "settings");
    check("it says what is wrong", says.test(await text(page, "#remindersStatus")), await text(page, "#remindersStatus"));
    check("and there is nothing to tap", await page.isHidden("#remindersBtn") && await page.isHidden("#remindersTestBtn"));
  });
}

{
  const { asked, routes } = server();
  app("switching them on, changing them, and switching them off", { seed, init: phone(), routes }, async (page, check) => {
    await looked(page);
    check("asked once whether it is set up", asked.join() === "GET", asked.join());
    await view(page, "subscriptions");
    await page.click('.view-section[data-view="subscriptions"] [data-scroll-to="remindersPanel"]');
    await settle(page, 700);
    const box = await page.locator("#remindersPanel").boundingBox();
    check("the link leads to the setting", box && box.y > 40 && box.y + box.height < 852, JSON.stringify(box));
    check("which is off", (await text(page, "#remindersBtn")) === "Turn on reminders" && await page.isHidden("#remindersTestBtn"));

    await pick(page, "#reminderDays", "3");
    await page.click("#remindersBtn");
    await settle(page);
    const state = await pushState(page);
    check("the permission is asked for while the tap is handled", state.asked.join() === "true", JSON.stringify(state.asked));
    check("with the server's key", state.key === "7,7:65", state.key);
    const devices = Object.entries(await docs(page, "devices/"));
    const [id, device] = devices[0] ?? [];
    check("the server knows the phone", devices.length === 1 && /^[0-9a-f]{32}$/.test(id), JSON.stringify(devices));
    const { updatedAt, ...rest } = device;
    check("where, and what about", JSON.stringify(rest) === JSON.stringify({ uid: "u1", book: "u1", endpoint: "https://web.push.apple.com/s1", p256dh: "p-s1", auth: "a-s1", lang: "en", zone: "Asia/Kuala_Lumpur", days: 3, since: "2026-10-31" }), JSON.stringify(rest));
    check("a first message is sent there", JSON.stringify(asked.at(-1)) === JSON.stringify({ endpoint: "https://web.push.apple.com/s1", p256dh: "p-s1", auth: "a-s1", lang: "en" }), JSON.stringify(asked));
    check("and the setting says so", /^Sent\./.test(await text(page, "#remindersStatus")) && (await text(page, "#remindersBtn")) === "Turn off");
    check("the links to it are gone", (await links(page)) === "false,false,false");

    await page.evaluate((id) => window.__otherDevice(`devices/${id}`, { told: "abc!" }), id); // the server was here
    await pick(page, "#reminderDays", "0");
    check("another choice counts at once", (await docs(page, "devices/"))[id].days === 0);
    check("then it says when they come", (await text(page, "#remindersStatus")) === "On. They come between 9:00 AM and 10:00 AM.", await text(page, "#remindersStatus"));
    await page.click("#langToggleBtn");
    const now = (await docs(page, "devices/"))[id];
    check("another language, too", now.lang === "zh" && now.told === "abc!", JSON.stringify(now));
    check("and here", (await text(page, "#remindersStatus")) === "已开启，每天 9:00–10:00 之间通知。", await text(page, "#remindersStatus"));
    const writes = await page.evaluate(() => window.__writes.length);
    await pick(page, "#reminderDays", "0");
    check("nothing new, nothing written", (await page.evaluate(() => window.__writes.length)) === writes);

    await page.click("#remindersTestBtn"); await settle(page, 200);
    check("a test, whenever one likes", asked.at(-1).lang === "zh" && (await text(page, "#remindersStatus")).startsWith("已发出"), JSON.stringify(asked.at(-1)));

    await page.click("#remindersBtn"); await settle(page, 200);
    check("off: the server has forgotten the phone", !Object.keys(await docs(page, "devices/")).length);
    check("and the phone its address", (await pushState(page)).address === null && (await kept(page)) === null);
    check("the setting is as before", (await text(page, "#remindersBtn")) === "开启提醒" && (await text(page, "#remindersStatus")) === "" && (await picked(page, "#reminderDays")) === "0");
    check("and offered again", (await links(page)) === "true,true,true");
  });
}

// The clock starts at 02:00 UTC on 31 October: the reminders of that morning have just gone out.
const TODAY = Date.parse("2026-10-31T02:00:00Z");
const ON = { uid: "u1", id: "dev1", key: KEY, checkedAt: TODAY, sent: { book: "u1", endpoint: "https://web.push.apple.com/s1", p256dh: "p-s1", auth: "a-s1", lang: "en", zone: "Asia/Kuala_Lumpur", days: 1, since: "2026-10-20" } };
const DEVICE = ["devices/dev1", { uid: "u1", ...ON.sent, updatedAt: ts("2026-10-20T00:00:00Z"), told: "abc!" }];
const YESTERDAY = Date.parse("2026-10-30T01:00:00Z");
const local = (mine = {}, key = KEY, at = Date.parse("2026-10-31T01:00:00Z")) => ({ "accountBook.reminders": JSON.stringify({ ...ON, ...mine }), "accountBook.pushServer": JSON.stringify({ key, at }) });
const on = { permission: "granted", address: "https://web.push.apple.com/s1", n: 1 };
const relaunch = (name, { state = {}, mine, key, at, answers, docs: more = [DEVICE], ...options }, steps) => {
  const { asked, routes } = server(answers);
  app(name, { seed: [...seed, ...more], init: phone({ ...on, ...state }), local: local(mine, key, at), routes, ...options }, async (page, check, opened) => {
    await looked(page);
    await steps(page, check, { asked, ...opened });
  });
};

relaunch("the next launch: nothing to do, nothing asked", {}, async (page, check, { asked }) => {
  check("not even the server", asked.length === 0, asked.join());
  check("nothing is written", !(await page.evaluate(() => window.__writes)).some(([, path]) => path.startsWith("devices/")));
  await view(page, "settings");
  check("they are on", (await text(page, "#remindersStatus")).startsWith("On.") && (await picked(page, "#reminderDays")) === "1");
});

relaunch("the browser gave the phone another address: the server hears of it", { state: { address: "https://web.push.apple.com/zz" } }, async (page, check) => {
  const all = await docs(page, "devices/");
  check("the same phone, elsewhere", Object.keys(all).join() === "dev1" && all.dev1.endpoint.endsWith("/zz") && all.dev1.auth === "a-zz", JSON.stringify(all));
  check("what it was told is still known", all.dev1.told === "abc!");
});

relaunch("the browser lost the address: it gets another one", { state: { address: null } }, async (page, check) => {
  check("without being asked anything", (await pushState(page)).asked.length === 0);
  check("and the server has it", (await docs(page, "devices/")).dev1.endpoint.endsWith("/s2"));
});

relaunch("the server has another key: the phone gets an address for that one", { at: YESTERDAY - 1, answers: { get: { key: OTHER_KEY } } }, async (page, check, { asked }) => {
  const state = await pushState(page);
  check("the server is asked once a day", asked.join() === "GET", asked.join());
  check("the old address is given up", state.gone.join().endsWith("/s1") && state.key === "9,9:65", JSON.stringify(state));
  check("the new one is known", (await docs(page, "devices/")).dev1.endpoint.endsWith("/s2") && (await kept(page)).key === OTHER_KEY);
});

relaunch("the server gave the phone up: it gets another address", { mine: { checkedAt: YESTERDAY - 1 }, docs: [] }, async (page, check) => {
  const all = await docs(page, "devices/");
  check("and is back in the list", all.dev1?.endpoint.endsWith("/s2") && all.dev1.uid === "u1" && all.dev1.days === 1, JSON.stringify(all));
  check("with the day since when it wants to hear of things: what it missed is made up for", all.dev1.since === "2026-10-20");
  check("which isn't looked at again today", (await kept(page)).checkedAt === Date.parse("2026-10-31T02:00:00Z"), JSON.stringify(await kept(page)));
});

relaunch("the server couldn't reach it any more: what it was told isn't lost with the address", { mine: { checkedAt: YESTERDAY - 1 }, docs: [[DEVICE[0], { ...DEVICE[1], endpoint: "" }]] }, async (page, check) => {
  const { dev1 } = await docs(page, "devices/");
  check("another address, all else as it was", dev1.endpoint.endsWith("/s2") && dev1.told === "abc!" && dev1.since === "2026-10-20", JSON.stringify(dev1));
});

// On an iPhone the app is rarely started anew: it comes back from the background.
/** The app comes back `hours` later. */
async function comeBack(page, hours) {
  await page.clock.setFixedTime(new Date(TODAY + hours * 3600000));
  await resume(page);
  await settle(page, 200);
}

relaunch("the app comes back after a morning on which the server gave the phone up", {}, async (page, check, { asked }) => {
  await page.evaluate(() => window.__otherDevice("devices/dev1", null));
  await comeBack(page, 20);
  check("the same day it isn't looked at", !Object.keys(await docs(page, "devices/")).length && (await pushState(page)).gone.length === 0);
  await comeBack(page, 25);
  const { dev1 } = await docs(page, "devices/");
  check("the next day it gets another address", dev1?.endpoint.endsWith("/s2") && dev1.since === "2026-10-20", JSON.stringify(dev1));
  check("and the server is asked for its key once a day", asked.join() === "GET", asked.join());
});

relaunch("the app comes back, and the browser has another address for the phone", {}, async (page, check) => {
  await page.evaluate(() => { window.__push.address = "https://web.push.apple.com/zz"; });
  await resume(page); await settle(page, 200);
  check("not looked at each time the app is opened", (await docs(page, "devices/")).dev1.endpoint.endsWith("/s1"));
  await comeBack(page, 0.1);
  check("but a little later: the server hears of it", (await docs(page, "devices/")).dev1.endpoint.endsWith("/zz"));
});

{
  const answers = { get: "offline" };
  const { routes } = server(answers);
  app("no connection at launch: they are offered as soon as the app comes back with one", { seed, init: phone(), routes }, async (page, check) => {
    await looked(page);
    await view(page, "settings");
    check("not yet", await page.isHidden("#remindersPanel"));
    answers.get = { key: KEY };
    await comeBack(page, 0.1);
    check("now", await page.isVisible("#remindersPanel") && (await text(page, "#remindersBtn")) === "Turn on reminders");
  });
}

for (const [error, says] of [["missing", /can't send any at the moment/], ["refused", /Cloud Datastore User/], ["unreadable", /has to be the whole content/]]) {
  relaunch(`they are on, but the server can't send any: ${error}`, { at: YESTERDAY - 1, answers: { get: { error } } }, async (page, check) => {
    await view(page, "settings");
    check("it doesn't say that they come", says.test(await text(page, "#remindersStatus")), await text(page, "#remindersStatus"));
    check("they can be switched off", await page.isVisible("#remindersBtn") && (await text(page, "#remindersBtn")) === "Turn off");
    check("the phone keeps its address for when it works again", (await pushState(page)).gone.length === 0 && (await docs(page, "devices/")).dev1.endpoint.endsWith("/s1"));
  });
}

relaunch("blocked in the phone's settings after a test", {}, async (page, check) => {
  await view(page, "settings");
  await page.click("#remindersTestBtn"); await settle(page, 200);
  check("the test was sent", /^Sent\./.test(await text(page, "#remindersStatus")));
  await page.evaluate(() => { window.__push.permission = "denied"; });
  await resume(page);
  check("that is said, not that something was sent", /^Permission denied\./.test(await text(page, "#remindersStatus")), await text(page, "#remindersStatus"));
  await page.evaluate(() => { window.__push.permission = "granted"; });
  await resume(page);
  check("and allowed again, they are on", (await text(page, "#remindersStatus")).startsWith("On."), await text(page, "#remindersStatus"));
});

relaunch("switched off while the app is looking after the address", { state: { held: true }, mine: { checkedAt: YESTERDAY - 1 } }, async (page, check) => {
  await view(page, "settings");
  await page.waitForFunction(() => typeof window.__push.held === "function"); // it is at it
  await page.click("#remindersBtn");
  check("the tap counts", (await text(page, "#remindersStatus")) === "One moment…" && await page.isDisabled("#remindersBtn"));
  await page.evaluate(() => { const go = window.__push.held; window.__push.held = null; go(); });
  await settle(page, 300);
  check("they are off", (await text(page, "#remindersBtn")) === "Turn on reminders" && (await kept(page)) === null && (await pushState(page)).address === null);
  check("and stay off", !Object.keys(await docs(page, "devices/")).length, JSON.stringify(await docs(page, "devices/")));
});

relaunch("offline, everything stays as it is", { mine: { checkedAt: YESTERDAY - 1 }, at: YESTERDAY - 1, answers: { get: "offline" } }, async (page, check) => {
  await view(page, "settings");
  check("they are on", (await text(page, "#remindersStatus")).startsWith("On."));
  check("the address is kept", (await pushState(page)).gone.length === 0 && (await kept(page)).id === "dev1");
});

relaunch("signing out: the phone hears nothing of the account any more", {}, async (page, check) => {
  await page.evaluate(() => { const push = window.__push; window.addEventListener("pagehide", () => sessionStorage.setItem("left", JSON.stringify({ gone: push.gone, writes: window.__writes.filter(([, path]) => path.startsWith("devices/")) }))); });
  await page.evaluate(() => document.getElementById("menuSignOutBtn").click());
  await page.waitForFunction(() => document.getElementById("authCard")?.hidden === false && sessionStorage.getItem("left"));
  const left = JSON.parse(await page.evaluate(() => sessionStorage.getItem("left")));
  check("its address is given up", left.gone.join() === "https://web.push.apple.com/s1", JSON.stringify(left));
  check("and the server is told", JSON.stringify(left.writes) === '[["delete","devices/dev1"]]', JSON.stringify(left));
});

relaunch("signed out elsewhere, or another account: the address is given up", {}, async (page, check) => {
  await page.evaluate(([mine, server]) => { localStorage.setItem("accountBook.reminders", mine); localStorage.setItem("accountBook.pushServer", server); }, Object.values(local()));
  await signInAs(page, { uid: "bob", email: "bob@example.com" });
  await settle(page, 300);
  check("at once", (await pushState(page)).gone.join() === "https://web.push.apple.com/s1", JSON.stringify(await pushState(page)));
  await view(page, "settings");
  check("for the other one they are off", (await text(page, "#remindersBtn")) === "Turn on reminders" && (await text(page, "#remindersStatus")) === "");
  await signInAs(page, null);
  await settle(page, 300);
  check("with nobody signed in, too", (await pushState(page)).gone.length === 1);
});

relaunch("switched off in the phone's settings, and on again", { state: { permission: "denied" } }, async (page, check) => {
  await view(page, "settings");
  check("it says where", /^Permission denied\./.test(await text(page, "#remindersStatus")), await text(page, "#remindersStatus"));
  check("and nothing is offered", await page.isHidden("#remindersBtn") && await page.isHidden("#remindersTestBtn"));
  await page.evaluate(() => { window.__push.permission = "granted"; document.dispatchEvent(new Event("visibilitychange")); });
  check("allowed again, they go on", (await text(page, "#remindersStatus")).startsWith("On."));
});

{
  const { asked, routes } = server({ post: (n) => (n === 2 ? { error: "gone" } : { sent: true }) });
  app("a test that finds the address dead gets another one", { seed: [...seed, DEVICE], init: phone(on), local: local(), routes }, async (page, check) => {
    await view(page, "settings");
    asked.push("a first one"); // so that the next is number two
    await page.click("#remindersTestBtn"); await settle(page);
    check("and is sent there", asked.length === 3 && asked[1].endpoint.endsWith("/s1") && asked[2].endpoint.endsWith("/s2"), JSON.stringify(asked));
    check("the server knows it", (await docs(page, "devices/")).dev1.endpoint.endsWith("/s2"));
    check("and it is reported as sent", /^Sent\./.test(await text(page, "#remindersStatus")));
  });
}

const trying = (name, { state, answers, says, off = true, before }) => {
  const { routes } = server(answers);
  app(name, { seed, init: phone(state), routes }, async (page, check) => {
    await looked(page);
    await view(page, "settings");
    if (before) await before(page);
    await page.click("#remindersBtn"); await settle(page);
    check("it says so", says.test(await text(page, "#remindersStatus")), await text(page, "#remindersStatus"));
    check(off ? "and they stay off" : "but they are on", !!(await kept(page)) === !off && Object.keys(await docs(page, "devices/")).length === (off ? 0 : 1));
    check("the buttons work again", await page.isHidden("#remindersBtn") || await page.isEnabled("#remindersBtn"));
  });
};
trying("refused by the user", { state: { answer: "denied" }, says: /^Permission denied\./ });
trying("the question was closed without an answer", { state: { answer: "default" }, says: /^$/ });
trying("the browser has no service for messages", { state: { fails: true }, says: /^That didn't work\./ });
trying("no connection", { says: /^That didn't work\./, before: (page) => page.route("**/api/push*", (route) => route.abort()) });
trying("the first message can't be sent", { answers: { post: () => ({ error: "503" }) }, says: /^The message couldn't be sent\./, off: false });

const IPHONE = `${phone()} Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1" }); delete window.PushManager;`;
app("an iPhone's browser: they need the app on the home screen", { seed, init: IPHONE, routes: server().routes }, async (page, check) => {
  await looked(page);
  check("the way there is shown", (await links(page)) === "true,true,true", await links(page));
  await view(page, "settings");
  check("it says so", /home screen/.test(await text(page, "#remindersStatus")), await text(page, "#remindersStatus"));
  check("and there is nothing to tap", await page.isHidden("#remindersBtn") && await page.isHidden("#reminderDays"));
});
app("an iPhone that is too old for them", { seed, init: `${IPHONE} Object.defineProperty(navigator, "standalone", { get: () => true });`, routes: server().routes }, async (page, check) => {
  await looked(page);
  await view(page, "settings");
  check("it says so", /iOS 16\.4/.test(await text(page, "#remindersStatus")), await text(page, "#remindersStatus"));
  check("and there is no way there", (await links(page)) === "false,false,false");
});

app("without anything due, there is no link", { seed: [RM, cat("food", "Food"), [DEBT[0], { ...DEBT[1], dueDate: "" }], [NETFLIX[0], { ...NETFLIX[1], status: "cancelled" }]], init: phone(), routes: server().routes }, async (page, check) => {
  await looked(page);
  check("yet", (await links(page)) === "false,false,false");
  await page.evaluate((debt) => window.__otherDevice("users/u1/debts/d2", debt), DEBT[1]); await settle(page, 200);
  check("then there is", (await links(page)) === "true,true,true");
});

{
  const { asked, routes } = server();
  app("the launch comes first: the server is asked a little later", { seed, routes }, async (page, check) => {
    check("not at once", asked.length === 0);
    await settle(page, 3300);
    check("but then", asked.length === 1);
  });
}

app("opened by a reminder: on its page", { seed, path: "?view=debts" }, async (page, check) => {
  const shown = () => page.evaluate(() => document.body.dataset.view);
  check("the debts", (await shown()) === "debts" && await page.isVisible("#debtsContainer"));
  check("the address is as always", new URL(page.url()).search === "", page.url());
  await reopen(page);
  check("the next launch starts with Add Record", (await shown()) === "record");
  const message = (data) => page.evaluate((data) => { navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data })); return document.body.dataset.view; }, data);
  check("tapped while the app is open", (await message({ view: "subscriptions" })) === "subscriptions");
  for (const odd of [null, "x", {}, { view: "nowhere" }, { view: "\"]" }, { view: 5 }]) check(`nothing for ${JSON.stringify(odd)}`, (await message(odd)) === "subscriptions");
  await view(page, "budget"); await page.click("#addCategoryBtn");
  await page.fill("#categoryName", "Half a nam");
  check("a window that is open stays", (await message({ view: "debts" })) === "budget" && (await page.inputValue("#categoryName")) === "Half a nam");
});
app("opened with an address nobody made", { seed, path: "?view=%22%5D%3Cb%3E" }, async (page, check) => {
  check("it starts as always", (await page.evaluate(() => document.body.dataset.view)) === "record");
});
