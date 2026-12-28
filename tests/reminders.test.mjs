import test from "node:test";
import assert from "node:assert/strict";
import { dateIn, dueIn, hello, remindAll, reminder, takeTurn, windowOf } from "../server/reminders.mjs";

const today = "2026-11-02";
const noon = Date.parse("2026-11-02T01:20:00Z"); // 9:20 in Malaysia
const inBook = (symbol, items) => items.map((item) => ({ ...item, symbol, book: "a" }));
const sub = (name, amount, nextRenewal, extra = {}) => ({ name, amount, nextRenewal, status: "active", ...extra });
const debt = (person, amount, dueDate, extra = {}) => ({ person, amount, dueDate, direction: "i_owe", status: "outstanding", ...extra });

/** The database as an object { path: document }. */
function fakeDb(docs) {
  const reads = [];
  const inList = (list) => Object.entries(docs).filter(([path]) => path.startsWith(`${list}/`) && !path.slice(list.length + 1).includes("/")).map(([path, doc]) => ({ id: path.slice(list.length + 1), updateTime: "t", ...doc }));
  return {
    docs, reads,
    get: async (path) => { reads.push(path); return docs[path] ? { id: path.split("/").at(-1), updateTime: "t", ...docs[path] } : null; },
    list: async (path, most) => inList(path).slice(0, most),
    between: async (parent, list, field, from, to) => { reads.push(`${parent}/${list} ${from}..${to}`); return inList(`${parent}/${list}`).filter((d) => typeof d[field] === "string" && d[field] >= from && d[field] <= to); },
    set: async (path, fields, only = {}) => {
      if (only.exists === false ? docs[path] : only.exists && !docs[path]) return false;
      docs[path] = { ...docs[path], ...fields };
      return true;
    },
    remove: async (path) => { delete docs[path]; },
  };
}
const phone = (extra = {}) => ({ uid: "a", book: "a", endpoint: "https://web.push.apple.com/1", lang: "zh", zone: "Asia/Kuala_Lumpur", days: 1, ...extra });
/** Runs it and returns { result, sent: [[device, title, body]], db }. */
async function run(docs, { now = noon, outcome = () => "sent" } = {}) {
  const db = fakeDb(docs), sent = [], reports = [];
  const send = async (to, message) => { const what = outcome(to); if (what === "sent") sent.push([to.id, message.title, message.body]); return what; };
  const result = await remindAll({ db, send, now, report: (text) => reports.push(text) });
  return { result, sent, db, reports };
}

test("the date is the one where the phone is", () => {
  const at = Date.parse("2026-11-01T17:30:00Z");
  assert.equal(dateIn("Asia/Kuala_Lumpur", at), "2026-11-02");
  assert.equal(dateIn("America/New_York", at), "2026-11-01");
  assert.equal(dateIn("no such zone", at), "2026-11-02");
  assert.equal(dateIn(undefined, Date.parse("2026-01-01T00:00:00Z")).length, 10);
});

test("each thing is said in advance and on its day, once each", async () => {
  const docs = { "devices/d": phone({ days: 3 }), "users/a/subscriptions/s": sub("Netflix", 55, "2026-11-05"), "users/a/debts/x": debt("Ali", 200, "2026-11-06"), "users/a/settings/preferences": { currencySymbol: "RM" } };
  const days = {};
  for (let i = 0; i < 9; i++) {
    const { sent } = await run(docs, { now: noon + i * 86400000 });
    if (sent.length) days[dateIn("UTC", noon + i * 86400000).slice(8)] = sent.map(([, title, body]) => `${title}|${body}`).join();
  }
  assert.deepEqual(days, {
    "02": "3 天后（11月5日）到期|Netflix RM55.00",
    "03": "3 天后（11月6日）到期|还 Ali RM200.00",
    "05": "今天到期|Netflix RM55.00",
    "06": "今天到期|还 Ali RM200.00",
  });
});

test("only on the day, if that was picked", async () => {
  const docs = { "devices/d": phone({ days: 0 }), "users/a/subscriptions/s": sub("Netflix", 55, "2026-11-03") };
  assert.deepEqual((await run(docs)).sent, []);
  assert.deepEqual((await run(docs, { now: noon + 86400000 })).sent, [["d", "今天到期", "Netflix 55.00"]]);
});

test("a phone that is new hears of everything ahead, and of nothing that is long past", () => {
  assert.deepEqual(windowOf({ days: 3 }, today), { from: today, to: "2026-11-05", after: today });
});

test("a day on which the server didn't run is made up for, a week back at most", () => {
  assert.deepEqual(windowOf({ days: 1, told: "2026-10-31" }, today), { from: "2026-11-01", to: "2026-11-03", after: today });
  assert.deepEqual(windowOf({ days: 1, told: "2026-09-01" }, today), { from: "2026-10-26", to: "2026-11-03", after: today });
  assert.deepEqual(windowOf({ days: 3, told: "2026-11-01" }, today), { from: today, to: "2026-11-05", after: "2026-11-04" });
});

test("what is paid, settled, cancelled or has no date is left out", () => {
  const items = dueIn({
    subscriptions: [sub("a", 1, today), sub("b", 1, today, { status: "cancelled" }), sub("c", 1, undefined), sub("d", 1, "soon")],
    debts: [debt("e", 1, "2026-11-01"), debt("f", 1, today, { status: "settled" }), debt("g", 1, "")],
  });
  assert.deepEqual(items.map((i) => i.name), ["e", "a"]);
});

test("the message: one day in the title, several in the text", () => {
  const items = dueIn({ subscriptions: [sub("Unifi", 139, today), sub("Netflix", 54.9, "2026-11-03")], debts: [debt("Ali", 200, "2026-11-04", { direction: "owed_to_me" }), debt("Mei", 30.5, "2026-11-01")] });
  const zh = reminder(inBook("RM", items), { lang: "zh", today });
  assert.equal(zh.title, "4 笔快到期");
  assert.equal(zh.body, "昨天：还 Mei RM30.50\n今天：Unifi RM139.00\n明天：Netflix RM54.90\n后天：Ali 该还你 RM200.00");
  assert.equal(zh.navigate, "https://accbook.vercel.app/?view=dashboard");
  const en = reminder(inBook("$", items), { lang: "en", today });
  assert.equal(en.title, "4 things are due soon");
  assert.equal(en.body, "Yesterday: Pay Mei $30.50\nToday: Unifi $139.00\nTomorrow: Netflix $54.90\nIn 2 days (4 Nov): Ali owes you $200.00");
  const one = (date, lang = "en") => reminder(inBook("RM", dueIn({ subscriptions: [sub("Netflix", 55, date)], debts: [] })), { lang, today });
  assert.deepEqual([one(today), one("2026-11-03"), one("2026-11-05"), one("2026-11-01"), one("2026-10-30")].map((m) => m.title), ["Due today", "Due tomorrow", "Due in 3 days (5 Nov)", "Was due yesterday", "Was due 3 days ago"]);
  assert.equal(one(today).body, "Netflix RM55.00");
  assert.equal(one(today).navigate, "https://accbook.vercel.app/?view=subscriptions");
  assert.equal(one("2026-10-30", "zh").title, "3 天前到期");
});

test("a message stays short, whatever the names are", () => {
  const items = inBook("RM", dueIn({ subscriptions: Array.from({ length: 9 }, (_, i) => sub(i ? `${i}${"长".repeat(500)}` : { odd: true }, "12.345", today)), debts: [] }));
  const { body } = reminder(items, { lang: "zh", today });
  assert.equal(body.split("\n").length, 7);
  assert.match(body, /^\? RM12\.35\n1长+ RM12\.35\n/);
  assert.match(body, /还有 3 笔$/);
  assert.ok(Buffer.byteLength(JSON.stringify(reminder(items, { lang: "zh", today, book: "x".repeat(128) }))) < 2000);
  assert.equal(hello("zh").title, "提醒已打开");
  assert.notEqual(hello("zh").tag, reminder(items, { lang: "zh", today }).tag, "a test doesn't take the place of a reminder");
  assert.equal(hello("xx").title, "Reminders are on");
});

test("a second run on the same day says nothing again", async () => {
  const docs = { "devices/d": phone(), "users/a/subscriptions/s": sub("Netflix", 55, today) };
  assert.equal((await run(docs)).sent.length, 1);
  assert.equal(docs["devices/d"].told, today);
  const again = await run(docs);
  assert.deepEqual(again.result, { phones: 1, sent: 0, gone: 0, failed: 0 });
  assert.deepEqual(again.db.reads, [], "and nothing is read for it");
});

test("a phone that is gone is forgotten; one that couldn't be reached hears of it the next day", async () => {
  const docs = { "devices/gone": phone(), "devices/off": phone(), "devices/fine": phone({ lang: "en" }), "users/a/subscriptions/s": sub("Netflix", 55, today) };
  const first = await run(docs, { outcome: ({ id }) => ({ gone: "gone", off: "503 later" })[id] ?? "sent" });
  assert.deepEqual(first.result, { phones: 3, sent: 1, gone: 1, failed: 1 });
  assert.deepEqual(first.sent, [["fine", "Due today", "Netflix 55.00"]]);
  assert.deepEqual(first.reports, ["Reminder not sent: 503 later"]);
  assert.equal(docs["devices/gone"], undefined);
  assert.equal(docs["devices/off"].told, undefined);
  docs["devices/off"].told = "2026-10-31"; // it had heard something before
  assert.deepEqual((await run(docs, { now: noon + 86400000 })).sent, [["off", "昨天到期", "Netflix 55.00"]]);
});

test("a shared book: everybody in it is told, besides what is due in their own; nobody who was taken out", async () => {
  const docs = {
    "devices/a": phone(), "devices/b": phone({ uid: "b", book: "b" }), "devices/c": phone({ uid: "c", book: "c" }),
    "users/a/members/b": { name: "Bob" }, "users/b/books/a": { name: "Ann" }, "users/c/books/a": { name: "Ann" }, "users/c/books/c": { name: "me" },
    "users/a/debts/x": debt("Ali", 5, today), "users/a/settings/preferences": { currencySymbol: "RM" },
    "users/b/debts/z": debt("Tom", 9, "2026-11-03"), "users/b/settings/preferences": { currencySymbol: "S$" }, "users/c/debts/y": debt("Mei", 7, today),
  };
  const { sent, db } = await run(docs);
  assert.deepEqual(sent.map(([id, , body]) => [id, body]).sort(), [["a", "还 Ali RM5.00"], ["b", "今天：还 Ali RM5.00\n明天：还 Tom S$9.00"], ["c", "还 Mei 7.00"]]);
  assert.equal(new Set(db.reads).size, db.reads.length, "each book is read once");
});

test("a tap opens the book that a reminder is about, for who has several", async () => {
  const docs = { "devices/b": phone({ uid: "b", book: "b" }), "users/a/members/b": { name: "Bob" }, "users/b/books/a": { name: "Ann" }, "users/a/debts/x": debt("Ali", 5, today) };
  const opened = async () => { const to = []; await remindAll({ db: fakeDb(structuredClone(docs)), send: async (_, { navigate }) => { to.push(navigate); return "sent"; }, now: noon }); return to; };
  assert.deepEqual(await opened(), ["https://accbook.vercel.app/?view=debts&book=a"]);
  docs["users/b/debts/z"] = debt("Tom", 9, today);
  assert.deepEqual(await opened(), ["https://accbook.vercel.app/?view=debts"], "in two of them: the app as it was left");
  delete docs["users/a/debts/x"];
  assert.deepEqual(await opened(), ["https://accbook.vercel.app/?view=debts&book=b"]);
  delete docs["users/a/members/b"];
  assert.deepEqual(await opened(), ["https://accbook.vercel.app/?view=debts"]);
});

test("a book that can't be read doesn't keep the others from their reminders", async () => {
  const docs = { "devices/a": phone(), "devices/b": phone({ uid: "b", book: "b" }), "users/a/debts/x": debt("Ali", 5, today), "users/b/debts/y": debt("Mei", 7, today) };
  const db = fakeDb(docs), between = db.between, sent = [], reports = [];
  db.between = async (parent, ...rest) => { if (parent === "users/a") throw new Error("Firestore: UNAVAILABLE"); return between(parent, ...rest); };
  const result = await remindAll({ db, send: async ({ id }) => { sent.push(id); return "sent"; }, now: noon, report: (text) => reports.push(text) });
  assert.deepEqual([sent, result.failed, reports], [["b"], 1, ["Reminder not sent: Firestore: UNAVAILABLE"]]);
});

test("whatever somebody has stored, all others get their reminders, and they themselves too", async () => {
  const odd = { toString: 1, valueOf: 1 };
  const docs = {
    "devices/a": phone(), "devices/b": phone({ uid: "b", told: odd }), "devices/c": phone({ uid: "c", told: "zzz", zone: odd }), "devices/none": phone({ uid: odd }),
    "users/a/members/b": { name: odd }, "users/b/books/a": { name: odd },
    "users/a/debts/x": { person: odd, amount: odd, dueDate: today, direction: odd, status: odd }, "users/a/debts/y": { dueDate: today, amount: "Infinity" }, "users/a/debts/z": { dueDate: odd },
    "users/a/subscriptions/s": { name: ["x"], amount: ["5"], nextRenewal: today, status: odd }, "users/a/settings/preferences": { currencySymbol: odd },
    "users/b/debts/z": debt("Tom", 9, "2026-11-03"), "users/c/debts/z": debt("Ann", 7, today),
  };
  const { sent, result, reports } = await run(docs);
  assert.deepEqual([result, reports], [{ phones: 4, sent: 3, gone: 0, failed: 0 }, []]);
  assert.deepEqual(sent.map(([id, , body]) => [id, body]).sort(), [
    ["a", "? 0.00\n还 ? 0.00\n还 ? 0.00"],
    ["b", "今天：? 0.00\n今天：还 ? 0.00\n今天：还 ? 0.00\n明天：还 Tom 9.00"],
    ["c", "还 Ann 7.00"],
  ]);
});

test("many phones, a few of them at a time", async () => {
  const docs = {};
  for (let i = 0; i < 95; i++) { docs[`devices/d${i}`] = phone({ uid: `u${i}`, book: `u${i}` }); docs[`users/u${i}/debts/x`] = debt(`p${i}`, 5, today); }
  const db = fakeDb(docs);
  let [now, most] = [0, 0];
  const send = async () => { most = Math.max(most, ++now); await new Promise((resolve) => setTimeout(resolve, 1)); now--; return "sent"; };
  assert.deepEqual(await remindAll({ db, send, now: noon }), { phones: 95, sent: 95, gone: 0, failed: 0 });
  assert.equal(most, 10);
});

test("they go out once a day, however often they are asked for", async () => {
  const db = fakeDb({});
  assert.equal(await takeTurn(db, noon), true);
  db.docs["server/reminders"].startedAt = new Date(noon).toISOString();
  assert.equal(await takeTurn(db, noon + 40 * 60000), false);
  assert.equal(await takeTurn(db, noon + 23.1 * 3600000), true);
  const busy = fakeDb({});
  busy.set = async () => false; // somebody else was a moment earlier
  assert.equal(await takeTurn(busy, noon), false);
});
