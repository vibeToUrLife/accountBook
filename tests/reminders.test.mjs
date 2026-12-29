import test from "node:test";
import assert from "node:assert/strict";
import { nextRenewalDate } from "../js/features/subscriptions.js";
import { dateIn, daysFor, dueIn, giveBack, hello, remindAll, reminder, takeTurn } from "../server/reminders.mjs";

const today = "2026-11-02";
const noon = Date.parse("2026-11-02T01:20:00Z"); // 9:20 in Malaysia
const DAY = 86400000;
const TODAY = { from: today, to: today };
const inBook = (symbol, items) => items.map((item) => ({ ...item, symbol, book: "a" }));
const sub = (name, amount, nextRenewal, extra = {}) => ({ name, amount, nextRenewal, status: "active", ...extra });
const debt = (person, amount, dueDate, extra = {}) => ({ person, amount, dueDate, direction: "i_owe", status: "outstanding", ...extra });

/** The database as an object { path: document }. Like the real one, it gives only the fields that are asked for. */
function fakeDb(docs) {
  const reads = [];
  const only = (id, doc, fields) => {
    if (!Array.isArray(fields)) throw new Error("which fields?");
    return { ...Object.fromEntries(Object.entries(doc).filter(([name]) => fields.includes(name))), id, updateTime: doc.updateTime ?? "t" };
  };
  const inList = (list) => Object.entries(docs).filter(([path]) => path.startsWith(`${list}/`) && !path.slice(list.length + 1).includes("/")).map(([path, doc]) => [path.slice(list.length + 1), doc]);
  const isAs = (doc, { exists, updateTime } = {}) => (exists === undefined || exists === !!doc) && (updateTime === undefined || (!!doc && updateTime === (doc.updateTime ?? "t")));
  return {
    docs, reads,
    get: async (path, fields) => { reads.push(path); return docs[path] ? only(path.split("/").at(-1), docs[path], fields) : null; },
    list: async (path, fields, most) => inList(path).slice(0, most).map(([id, doc]) => only(id, doc, fields)),
    between: async (parent, list, field, from, to, fields) => {
      reads.push(`${parent}/${list}`);
      return inList(`${parent}/${list}`).filter(([, d]) => typeof d[field] === "string" && d[field] >= from && d[field] <= to).map(([id, doc]) => only(id, doc, fields));
    },
    set: async (path, fields, condition) => {
      if (!isAs(docs[path], condition)) return false;
      docs[path] = { ...docs[path], ...Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, value instanceof Date ? value.toISOString() : value])) };
      return true;
    },
    remove: async (path, condition) => isAs(docs[path], condition) && delete docs[path],
  };
}
const phone = (extra = {}) => ({ uid: "a", book: "a", endpoint: "https://web.push.apple.com/1", lang: "zh", zone: "Asia/Kuala_Lumpur", days: 1, since: "2026-10-20", ...extra });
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

/** What the phone hears on these days: { "02": "title|body" }. `before(day, docs)` can change something. */
async function over(days, docs, { before = () => {}, ...options } = {}) {
  const heard = {};
  for (const day of days) {
    before(day, docs);
    const { sent } = await run(docs, { now: noon + (day - 2) * DAY, ...options });
    if (sent.length) heard[day] = sent.map(([, title, body]) => `${title}|${body}`).join();
  }
  return heard;
}

test("each thing is said in advance and on its day, once each", async () => {
  const docs = { "devices/d": phone({ days: 3 }), "users/a/subscriptions/s": sub("Netflix", 55, "2026-11-05"), "users/a/debts/x": debt("Ali", 200, "2026-11-06"), "users/a/settings/preferences": { currencySymbol: "RM" } };
  assert.deepEqual(await over([2, 3, 4, 5, 6, 7, 8, 9, 10], docs), {
    2: "3 天后（11月5日）到期|Netflix RM55.00",
    3: "3 天后（11月6日）到期|还 Ali RM200.00",
    5: "今天到期|Netflix RM55.00",
    6: "今天到期|还 Ali RM200.00",
  });
});

test("only on the day, if that was picked", async () => {
  const docs = { "devices/d": phone({ days: 0 }), "users/a/subscriptions/s": sub("Netflix", 55, "2026-11-03") };
  assert.deepEqual(await over([2, 3, 4], docs), { 3: "今天到期|Netflix 55.00" });
});

test("phones that want other days, or are in another place, hear only what is in theirs", async () => {
  const due = Object.fromEntries(["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-05"].map((day, i) => [`users/a/subscriptions/${i}`, sub(day.slice(8), 1, day)]));
  const phones = [["ahead", { days: 3 }], ["onTheDay", { days: 0, since: today }], ["behind", { days: 1, since: "2026-11-01", zone: "America/Los_Angeles" }]].map(([id, wants]) => [`devices/${id}`, phone(wants)]);
  const wanted = { ahead: "昨天：01 RM1.00\n今天：02 RM1.00\n明天：03 RM1.00\n3 天后（11月5日）：05 RM1.00", onTheDay: "02 RM1.00", behind: "今天：01 RM1.00\n明天：02 RM1.00" };
  for (const inOrder of [phones, phones.toReversed()]) {
    const { sent } = await run({ ...due, "users/a/settings/preferences": { currencySymbol: "RM" }, ...Object.fromEntries(inOrder) });
    assert.deepEqual(Object.fromEntries(sent.map(([id, , body]) => [id, body])), wanted);
  }
});

test("what is added when others were said already is said in advance, too", async () => {
  const docs = { "devices/d": phone({ days: 3 }), "users/a/debts/x": debt("Ali", 1, "2026-11-04") };
  const before = (day, docs) => { if (day === 3) docs["users/a/debts/y"] = debt("Mei", 2, "2026-11-05"); };
  assert.deepEqual(await over([2, 3, 4, 5, 6], docs, { before }), { 2: "后天到期|还 Ali 1.00", 3: "后天到期|还 Mei 2.00", 4: "今天到期|还 Ali 1.00", 5: "今天到期|还 Mei 2.00" });
});

test("another date, and it is said again", async () => {
  const docs = { "devices/d": phone(), "users/a/debts/x": debt("Ali", 1, "2026-11-03") };
  const before = (day, docs) => { if (day === 3) docs["users/a/debts/x"].dueDate = "2026-11-05"; };
  assert.deepEqual(await over([2, 3, 4, 5, 6], docs, { before }), { 2: "明天到期|还 Ali 1.00", 4: "明天到期|还 Ali 1.00", 5: "今天到期|还 Ali 1.00" });
});

test("which days a phone hears of: some ahead, and a week back, but not to before it wanted to", () => {
  assert.deepEqual(daysFor({ days: 3, since: today }, today), { from: today, to: "2026-11-05" });
  assert.deepEqual(daysFor({ days: 1, since: "2026-10-31" }, today), { from: "2026-10-31", to: "2026-11-03" });
  assert.deepEqual(daysFor({ days: 0, since: "2026-09-01" }, today), { from: "2026-10-26", to: today });
  for (const since of ["2026-11-09", "2027-01-01"]) assert.deepEqual(daysFor({ days: 0, since }, today), { from: today, to: today }, "a clock that is ahead");
  for (const odd of [undefined, "", "x", {}, null]) assert.deepEqual(daysFor({ days: odd, since: odd }, today), { from: "2026-10-26", to: "2026-11-03" });
});

test("what a phone missed is made up for, also if it has never heard anything", async () => {
  const docs = { "devices/d": phone({ since: "2026-11-01" }), "users/a/debts/long": debt("Old", 1, "2026-10-31"), "users/a/debts/x": debt("Ali", 5, "2026-11-02") };
  // The 2nd: the server didn't run. The 3rd: the push service refuses.
  assert.deepEqual(await over([3], docs, { outcome: () => "503 later" }), {});
  assert.deepEqual(await over([4, 5, 6], docs), { 4: "2 天前到期|还 Ali 5.00" });
});

test("a phone that registers again after its address died hears what it missed", async () => {
  const docs = { "devices/d": phone({ since: "2026-10-01" }), "users/a/debts/x": debt("Ali", 5, today) };
  assert.deepEqual((await run(docs, { outcome: () => "gone" })).result, { phones: 1, sent: 0, gone: 1, failed: 0 });
  assert.equal(docs["devices/d"].endpoint, "");
  docs["devices/d"].endpoint = "https://web.push.apple.com/2"; // later that day
  assert.deepEqual(await over([3, 4], docs), { 3: "昨天到期|还 Ali 5.00" });
});

test("and nothing that it has heard before", async () => {
  const docs = { "devices/d": phone({ since: "2026-10-01" }), "users/a/subscriptions/s": sub("Netflix", 55, today), "users/a/debts/x": debt("Ali", 5, "2026-11-05") };
  const outcome = ({ endpoint }) => (endpoint.endsWith("/1") && docs.day === 4 ? "gone" : "sent");
  const before = (day) => {
    docs.day = day;
    if (day === 6) docs["devices/d"].endpoint = "https://web.push.apple.com/2";
  };
  assert.deepEqual(await over([2, 3, 4, 5, 6, 7], docs, { before, outcome }), { 2: "今天到期|Netflix 55.00", 6: "昨天到期|还 Ali 5.00" });
});

test("a phone that registers while its old address turns out to be dead stays", async () => {
  const docs = { "devices/d": phone({ updateTime: "t1" }), "users/a/debts/x": debt("Ali", 5, today) };
  await run(docs, { outcome: () => { docs["devices/d"] = phone({ updateTime: "t2" }); return "gone"; } });
  assert.equal(docs["devices/d"]?.updateTime, "t2");
});

test("a subscription renews every month or year, whether it is recorded as paid or not", async () => {
  const at = (now, item) => dueIn({ subscriptions: [{ id: "s", ...sub("x", 1, "2026-01-31", item) }], debts: [] }, daysFor({ days: 1 }, now)).map((i) => i.date).join();
  const month = { cycle: "month", renewalDay: 31 };
  assert.equal(at("2026-01-30", month), "2026-01-31");
  assert.equal(at("2026-02-27", month), "2026-02-28");
  assert.equal(at("2026-03-01", month), "2026-02-28", "yesterday, if nobody could say so then");
  assert.equal(at("2026-03-12", month), "");
  assert.equal(at("2026-03-30", month), "2026-03-31", "the day of the month isn't lost in February");
  assert.equal(at("2026-04-30", month), "2026-04-30");
  assert.equal(at("2027-12-31", month), "2027-12-31");
  assert.equal(at("2026-04-30", {}), "2026-04-30", "one that doesn't say how often");
  assert.equal(at("2026-02-28", { cycle: "year", renewalDay: 31 }), "");
  assert.equal(at("2028-01-30", { cycle: "year", renewalDay: 31 }), "2028-01-31");
  assert.equal(at("2028-02-28", { cycle: "year", nextRenewal: "2024-02-29" }), "2028-02-29");
  assert.equal(at("2027-02-28", { cycle: "year", nextRenewal: "2024-02-29" }), "2027-02-28");
  assert.equal(at("2025-12-31", month), "", "not before the first time");
  for (const odd of [0, 32, -1, 2.5, "31", {}, null]) assert.equal(at("2026-03-30", { cycle: odd, renewalDay: odd }), "2026-03-31");
  // As the app works them out (js/features/subscriptions.js), over three years.
  for (const cycle of ["month", "year"]) {
    const app = [];
    for (let date = "2026-01-31"; date < "2029-01-01"; date = nextRenewalDate(date, cycle, 31)) app.push(date);
    const here = new Set();
    for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2029, 0, 1); t += DAY) here.add(at(new Date(t).toISOString().slice(0, 10), { cycle, renewalDay: 31 }));
    assert.deepEqual([...here].filter((date) => date && date < "2029"), app);
  }
  const docs = { "devices/d": phone(), "users/a/subscriptions/s": sub("Netflix", 55, "2026-10-03", { cycle: "month", renewalDay: 3 }) };
  assert.deepEqual(await over([2, 3, 4, 31, 32, 33, 34], docs), { 2: "明天到期|Netflix 55.00", 3: "今天到期|Netflix 55.00", 32: "明天到期|Netflix 55.00", 33: "今天到期|Netflix 55.00" });
});

test("what is paid, settled, cancelled or has no date is left out", () => {
  const items = dueIn({
    subscriptions: [sub("a", 1, today), sub("b", 1, today, { status: "cancelled" }), sub("c", 1, undefined), sub("d", 1, "soon")],
    debts: [debt("e", 1, "2026-11-01"), debt("f", 1, today, { status: "settled" }), debt("g", 1, "")],
  }, { from: "2026-10-26", to: "2026-11-05" });
  assert.deepEqual(items.map((i) => i.name), ["a", "e"]);
});

test("a debt that is paid back bit by bit: what is left, and nothing once that is nothing", async () => {
  const docs = {
    "devices/d": phone(), "users/a/debts/x": debt("Ali", 200, today, { payments: { p1: { amount: 50, dateISO: "2026-10-05" }, p2: { amount: 49.9 } } }),
    "users/a/debts/y": debt("Mei", 80, today, { payments: { p1: { amount: 80 } } }),
    "users/a/debts/z": debt("Tom", 0.8, today, { payments: { p1: { amount: 0.7 }, p2: { amount: 0.1 } } }), // 0.7 + 0.1 is 0.7999999999999999
  };
  assert.deepEqual((await run(docs)).sent.map(([, , body]) => body), ["还 Ali 100.10"]);
  const odd = { toString: 1, valueOf: 1 };
  const strange = [odd, null, "abc", 7, [null, 3], { p: null }, { p: { amount: odd } }, { p: { amount: -5 } }].map((payments) => debt("Ali", 5, today, { payments }));
  assert.deepEqual(dueIn({ subscriptions: [], debts: strange }, TODAY).map((i) => i.amount), strange.map(() => 5));
});

test("the message: one day in the title, several in the text", () => {
  const items = dueIn({ subscriptions: [sub("Unifi", 139, today), sub("Netflix", 54.9, "2026-11-03")], debts: [debt("Ali", 200, "2026-11-04", { direction: "owed_to_me" }), debt("Mei", 30.5, "2026-11-01")] }, { from: "2026-10-26", to: "2026-11-05" })
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const zh = reminder(inBook("RM", items), { lang: "zh", today });
  assert.equal(zh.title, "4 笔快到期");
  assert.equal(zh.body, "昨天：还 Mei RM30.50\n今天：Unifi RM139.00\n明天：Netflix RM54.90\n后天：Ali 该还你 RM200.00");
  assert.equal(zh.navigate, "https://accbook.vercel.app/?view=dashboard");
  const en = reminder(inBook("$", items), { lang: "en", today });
  assert.equal(en.title, "4 things are due soon");
  assert.equal(en.body, "Yesterday: Pay Mei $30.50\nToday: Unifi $139.00\nTomorrow: Netflix $54.90\nIn 2 days (4 Nov): Ali owes you $200.00");
  const one = (date, lang = "en") => reminder(inBook("RM", dueIn({ subscriptions: [sub("Netflix", 55, date)], debts: [] }, { from: date, to: date })), { lang, today });
  assert.deepEqual([one(today), one("2026-11-03"), one("2026-11-05"), one("2026-11-01"), one("2026-10-30")].map((m) => m.title), ["Due today", "Due tomorrow", "Due in 3 days (5 Nov)", "Was due yesterday", "Was due 3 days ago"]);
  assert.equal(one(today).body, "Netflix RM55.00");
  assert.equal(one(today).navigate, "https://accbook.vercel.app/?view=subscriptions");
  assert.equal(one("2026-10-30", "zh").title, "3 天前到期");
  const late = inBook("RM", dueIn({ subscriptions: [sub("a", 1, today)], debts: [debt("b", 1, "2026-11-01")] }, { from: "2026-10-26", to: today }));
  assert.deepEqual(["zh", "en"].map((lang) => reminder(late, { lang, today }).title), ["2 笔已到期", "2 things are due"], "not soon: now");
});

test("a message stays short, whatever the names are", () => {
  const items = inBook("RM", dueIn({ subscriptions: Array.from({ length: 9 }, (_, i) => sub(i ? `${i}${"长".repeat(500)}` : { odd: true }, "12.345", today)), debts: [] }, TODAY));
  const { body } = reminder(items, { lang: "zh", today });
  assert.equal(body.split("\n").length, 7);
  assert.match(body, /^\? RM12\.35\n1长+ RM12\.35\n/);
  assert.match(body, /还有 3 笔$/);
  assert.doesNotMatch(reminder(items.slice(0, 6), { lang: "zh", today }).body, /还有/, "with six, none is left out");
  assert.ok(Buffer.byteLength(JSON.stringify(reminder(items, { lang: "zh", today, book: "x".repeat(128) }))) < 2000);
  assert.deepEqual([hello("zh").title, hello("zh").lang, hello("en").lang], ["提醒已打开", "zh-CN", "en"]);
  assert.notEqual(hello("zh").tag, reminder(items, { lang: "zh", today }).tag, "a test doesn't take the place of a reminder");
  for (const lang of ["xx", "constructor", "__proto__", undefined, {}, 5]) assert.equal(hello(lang).title, "Reminders are on");
  const smiles = reminder(inBook("RM", dueIn({ subscriptions: [sub(`a${"😀".repeat(60)}`, 1, today)], debts: [] }, TODAY)), { lang: "en", today });
  assert.equal(smiles.body, `a${"😀".repeat(39)} RM1.00`, "no half of a sign");
});

test("a second run on the same day says nothing again", async () => {
  const docs = { "devices/d": phone(), "users/a/subscriptions/s": sub("Netflix", 55, today) };
  assert.equal((await run(docs)).sent.length, 1);
  assert.deepEqual((await run(docs)).result, { phones: 1, sent: 0, gone: 0, failed: 0 });
});

test("the message of another day doesn't take the place of one that is still on the screen", () => {
  const [one] = dueIn({ subscriptions: [sub("Netflix", 55, today)], debts: [] }, TODAY);
  const tags = [today, "2026-11-03"].map((today) => reminder([one], { lang: "en", today }).tag);
  assert.equal(new Set([...tags, hello("en").tag]).size, 3);
});

test("what a phone has heard of stays short, however much is due", async () => {
  const docs = { "devices/d": phone() };
  for (let i = 0; i < 300; i++) docs[`users/a/debts/${i}`] = debt(`p${i}`, 1, today);
  assert.equal((await run(docs)).sent[0][1], "今天到期");
  assert.ok(docs["devices/d"].told.length <= 1200, String(docs["devices/d"].told.length));
});

test("one account is told on ten phones at most, the ones it used last", async () => {
  const docs = { "users/a/debts/x": debt("Ali", 5, today), "users/b/debts/x": debt("Mei", 5, today), "devices/b": phone({ uid: "b" }) };
  for (let i = 10; i < 40; i++) docs[`devices/d${i}`] = phone({ updateTime: `2026-10-01T00:00:${i}Z` });
  const { sent, result } = await run(docs);
  assert.deepEqual([result.phones, result.sent], [31, 11]);
  assert.deepEqual(sent.map(([id]) => id).sort(), ["b", ...Array.from({ length: 10 }, (_, i) => `d${i + 30}`)]);
});

test("a phone that is gone is forgotten; one that couldn't be reached hears of it the next day", async () => {
  const docs = { "devices/gone": phone(), "devices/off": phone(), "devices/fine": phone({ lang: "en" }), "users/a/subscriptions/s": sub("Netflix", 55, today) };
  const first = await run(docs, { outcome: ({ id }) => ({ gone: "gone", off: "503 later" })[id] ?? "sent" });
  assert.deepEqual(first.result, { phones: 3, sent: 1, gone: 1, failed: 1 });
  assert.deepEqual(first.sent, [["fine", "Due today", "Netflix 55.00"]]);
  assert.deepEqual(first.reports, ["Reminder not sent: 503 later"]);
  assert.equal(docs["devices/off"].told, undefined);
  const { sent, result } = await run(docs, { now: noon + 86400000 });
  assert.deepEqual([sent, result.phones], [[["off", "昨天到期", "Netflix 55.00"]], 2]);
  docs["devices/gone"].updateTime = new Date(noon).toISOString(); // it has no address since then
  await run(docs, { now: noon + 7 * 86400000 });
  assert.equal(docs["devices/gone"].endpoint, "", "for a week it may come back");
  await run(docs, { now: noon + 9 * 86400000 });
  assert.deepEqual(Object.keys(docs).filter((path) => path.startsWith("devices/")), ["devices/off", "devices/fine"]);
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

test("nor from those of the other books they use; and what was said of it isn't said again", async () => {
  const docs = {
    "devices/b": phone({ uid: "b", days: 3 }), "users/a/members/b": {}, "users/b/books/a": {},
    "users/a/debts/x": debt("Ali", 5, "2026-11-05"), "users/b/debts/y": debt("Mei", 7, "2026-11-06"),
  };
  assert.deepEqual((await run(docs)).sent.map(([, , body]) => body), ["还 Ali 5.00"]);
  const db = fakeDb(docs), between = db.between, said = [];
  db.between = async (parent, ...rest) => { if (parent === "users/a") throw new Error("too long"); return between(parent, ...rest); };
  const result = await remindAll({ db, send: async (_, { body }) => { said.push(body); return "sent"; }, now: noon + DAY, report: () => {} });
  assert.deepEqual([said, result], [["还 Mei 7.00"], { phones: 1, sent: 1, gone: 0, failed: 1 }]);
  assert.deepEqual((await run(docs, { now: noon + DAY })).sent, []);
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
  const at = (text) => takeTurn(db, Date.parse(text));
  assert.equal(await at("2026-11-02T01:20:00Z"), true);
  assert.equal(await at("2026-11-02T01:58:00Z"), false);
  assert.equal(await at("2026-11-02T23:59:00Z"), false);
  assert.equal(await at("2026-11-03T01:00:00Z"), true);
  const busy = fakeDb({});
  busy.set = async (path) => { busy.docs[path] = { startedAt: new Date(noon).toISOString(), by: "somebody else" }; return false; }; // a moment earlier
  assert.equal(await takeTurn(busy, noon), false);
});

test("started by hand in the afternoon, they still go out the next morning", async () => {
  const db = fakeDb({});
  assert.equal(await takeTurn(db, Date.parse("2026-11-02T14:00:00Z")), true);
  assert.equal(await takeTurn(db, Date.parse("2026-11-03T01:10:00Z")), true);
});

test("the turn is this one's own if only the answer to that was lost", async () => {
  const db = fakeDb({}), { set } = db;
  db.set = async (...args) => { await set(...args); return set(...args); }; // sent again: now it isn't as it was
  assert.equal(await takeTurn(db, noon), true);
  assert.equal(await takeTurn(db, noon), false);
});

test("a turn that came to nothing can be given back", async () => {
  const db = fakeDb({});
  await takeTurn(db, noon);
  await giveBack(db);
  assert.equal(await takeTurn(db, noon + 60000), true);
});
