// The server part of the reminders (../server) against the emulator, which answers Firestore's
// REST interface like the real one. Its texts and dates are tested in ../tests/reminders.test.mjs.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createDecipheriv, createECDH, generateKeyPairSync, hkdfSync, randomBytes } from "node:crypto";
import { GET } from "../api/remind.mjs";
import { database } from "../server/firestore.mjs";
import { remindAll, takeTurn } from "../server/reminders.mjs";

const PROJECT = "demo-reminders"; // not the one that rules.spec.mjs empties between its tests
const HOST = `http://${process.env.FIRESTORE_EMULATOR_HOST}`;
const db = database(PROJECT, () => "owner", { host: HOST }); // "owner": past the rules, as a service account is
const now = Date.parse("2026-11-02T01:20:00Z");

const typed = (value) => {
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  return typeof value === "object" ? { mapValue: { fields: allTyped(value) } } : { stringValue: value };
};
const allTyped = (data) => Object.fromEntries(Object.entries(data).map(([name, value]) => [name, typed(value)]));
/** Puts documents in place: { path: fields }. */
async function seed(docs) {
  const root = `projects/${PROJECT}/databases/(default)/documents`;
  const writes = Object.entries(docs).map(([path, fields]) => ({ update: { name: `${root}/${path}`, fields: allTyped(fields) } }));
  for (let i = 0; i < writes.length; i += 400) {
    const answer = await fetch(`${HOST}/v1/${root}:commit`, { method: "POST", headers: { Authorization: "Bearer owner" }, body: JSON.stringify({ writes: writes.slice(i, i + 400) }) });
    assert.ok(answer.ok, await answer.text());
  }
}
before(() => fetch(`${HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" }));

test("documents: read, list, change under a condition, delete", async () => {
  const all = ["name", "amount", "half", "told"];
  assert.equal(await db.get("things/none", all), null);
  await seed({ "things/one": { name: "Netflix", amount: 55, half: 12.5, other: "x" } });
  const one = await db.get("things/one", all);
  assert.deepEqual({ ...one, updateTime: "" }, { id: "one", updateTime: "", name: "Netflix", amount: 55, half: 12.5 }, "only what was asked for");
  assert.deepEqual(Object.keys(await db.get("things/one", ["none"])).sort(), ["id", "updateTime"], "that it is there");
  assert.equal(await db.set("things/one", { told: "2026-11-02" }, { exists: true }), true);
  const { told, name } = await db.get("things/one", all);
  assert.deepEqual([told, name], ["2026-11-02", "Netflix"]);
  assert.equal(await db.set("things/one", { told: "x" }, { updateTime: one.updateTime }), false, "changed since");
  assert.equal(await db.set("things/one", { told: "x" }, { exists: false }), false);
  assert.equal(await db.set("things/two", { told: "x" }, { exists: true }), false, "it is not made anew");
  assert.equal(await db.remove("things/one", { updateTime: one.updateTime }), false, "changed since");
  assert.equal(await db.remove("things/one", { updateTime: (await db.get("things/one", all)).updateTime }), true);
  assert.equal(await db.get("things/one", all), null);
  await assert.rejects(database(PROJECT, () => "owner", { host: `${HOST}/nowhere` }).list("things", all), /Firestore/);
});

test("a long list is read to its end", async () => {
  await seed(Object.fromEntries(Array.from({ length: 640 }, (_, i) => [`long/d${i}`, { n: i }])));
  assert.equal(new Set((await db.list("long", ["n"])).map(({ n }) => n)).size, 640);
  assert.deepEqual((await db.list("long", ["n"], 20)).length, 20, "or only its beginning");
});

test("a document's id is its own, whatever is stored as one", async () => {
  await seed({ "odd/real": { id: "other", updateTime: "x" } });
  const [{ id, updateTime }] = await db.list("odd", ["id", "updateTime"]);
  assert.equal(id, "real");
  assert.notEqual(updateTime, "x");
});

test("only what is due between two days is read", async () => {
  await seed(Object.fromEntries(["", "2026-10-31", "2026-11-01", "2026-11-03", "2026-11-04"].map((dueDate, i) => [`users/a/debts/${i}`, { person: `p${i}`, dueDate, note: "long" }])));
  const between = (book) => db.between(`users/${book}`, "debts", "dueDate", "2026-11-01", "2026-11-03", ["person", "dueDate"]);
  assert.deepEqual((await between("a")).map(({ updateTime, ...debt }) => debt), [{ id: "3", person: "p3", dueDate: "2026-11-03" }, { id: "2", person: "p2", dueDate: "2026-11-01" }]);
  assert.deepEqual(await between("nobody"), []);
  await seed(Object.fromEntries(Array.from({ length: 130 }, (_, i) => [`users/many/debts/${i}`, { dueDate: i < 100 ? "2026-11-02" : "2026-11-01" }])));
  const many = await between("many");
  assert.deepEqual([many.length, many.every(({ dueDate }) => dueDate === "2026-11-02")], [100, true], "the latest, if there are very many");
});

test("a day's reminders, from the phones in the database to the note that they were told", async () => {
  const phone = (uid, book, extra = {}) => ({ uid, book, endpoint: "https://web.push.apple.com/x", p256dh: "k", auth: "s", lang: "zh", zone: "Asia/Kuala_Lumpur", days: 1, since: "2026-11-01", ...extra });
  await seed({
    "devices/ann": phone("ann", "ann"), "devices/ben": phone("ben", "ben"), "devices/old": phone("ann", "ann"),
    "users/ann/members/ben": { name: "Ben" }, "users/ben/books/ann": { name: "Ann" }, "users/ann/settings/preferences": { currencySymbol: "RM" },
    "users/ann/subscriptions/s": { name: "Netflix", amount: 54.9, nextRenewal: "2026-09-03", cycle: "month", renewalDay: 3, status: "active" },
    "users/ann/debts/d": { person: "Ali", amount: 200, dueDate: "2026-11-02", direction: "i_owe", status: "outstanding", payments: { p1: { amount: 50 }, p2: { amount: 0.5 } } },
    "users/ann/debts/e": { person: "Tom", amount: 30, dueDate: "2026-11-02", direction: "i_owe", status: "outstanding", payments: { p1: { amount: 30 } } },
  });
  const sent = {};
  const send = async ({ id }, { title, body }) => { sent[id] = `${title}|${body}`; return id === "old" ? "gone" : "sent"; };
  assert.deepEqual(await remindAll({ db, send, now }), { phones: 3, sent: 2, gone: 1, failed: 0 });
  assert.equal(sent.ben, "2 笔快到期|今天：还 Ali RM149.50\n明天：Netflix RM54.90");
  const phones = await db.list("devices", ["endpoint", "told"]);
  assert.deepEqual(phones.map(({ id, endpoint }) => [id, !!endpoint]), [["ann", true], ["ben", true], ["old", false]]);
  for (const { told } of phones.slice(0, 2)) assert.match(told, /^[\w-]{10}! [\w-]{10}$/, "of one on its day, of the other in advance");
  assert.deepEqual(await remindAll({ db, send, now }), { phones: 2, sent: 0, gone: 0, failed: 0 });
  assert.deepEqual(await remindAll({ db, send, now: now + 24 * 3600000 }), { phones: 2, sent: 2, gone: 0, failed: 0 });
  assert.equal(sent.ann, "今天到期|Netflix RM54.90");
  await remindAll({ db, send, now: Date.now() + 9 * 24 * 3600000 });
  assert.deepEqual((await db.list("devices", ["uid"])).map(({ id }) => id), ["ann", "ben"], "one that doesn't come back is forgotten after a week");
});

test("what somebody has filled their list of phones or their book with keeps nobody else from their reminders", async () => {
  const phone = (uid, extra = {}) => ({ uid, book: uid, endpoint: "https://web.push.apple.com/x", p256dh: "k", auth: "s", lang: "en", zone: "UTC", days: 1, since: "2026-11-01", ...extra });
  const long = "好".repeat(300000);
  await seed({ "devices/ann": phone("ann2"), "devices/ben": phone("ben2"), "users/ann2/debts/d": { person: "Ali", amount: 5, dueDate: "2026-11-02" } });
  for (let i = 0; i < 12; i++) await seed({ [`users/eve/debts/${i}`]: { person: long, amount: 1, dueDate: "2026-11-02" }, [`devices/x${i}`]: phone("eve", { endpoint: `https://${"é".repeat(990)}`, name: long }) });
  await seed({ "users/ben2/books/eve": { name: long }, "users/eve/members/ben2": { name: long }, "users/ben2/debts/d": { person: "Mei", amount: 7, dueDate: "2026-11-02" } });
  const sent = {};
  const result = await remindAll({ db, send: async ({ id }, { body }) => { sent[id] = body; return "sent"; }, now, report: () => {} });
  assert.deepEqual([sent.ann, sent.ben, result.failed], ["Pay Ali 5.00", "Pay Mei 7.00", 1], JSON.stringify(result));
});

test("of several calls at the same time, one does the work", async () => {
  const turns = await Promise.all([1, 2, 3, 4].map(() => takeTurn(db, now)));
  assert.equal(turns.filter(Boolean).length, 1);
  assert.equal(await takeTurn(db, now + 3600000), false);
  const next = await Promise.all([1, 2, 3].map(() => takeTurn(db, now + 24 * 3600000)));
  assert.equal(next.filter(Boolean).length, 1);
});

/** What a phone makes of the body of a push message (RFC 8291). */
function read(body, pair, auth) {
  const [salt, theirs, sealed] = [body.subarray(0, 16), body.subarray(21, 86), body.subarray(86)];
  const shared = Buffer.from(hkdfSync("sha256", pair.computeSecret(theirs), auth, Buffer.concat([Buffer.from("WebPush: info\0"), pair.getPublicKey(), theirs]), 32));
  const part = (name, length) => Buffer.from(hkdfSync("sha256", shared, salt, `Content-Encoding: ${name}\0`, length));
  const decipher = createDecipheriv("aes-128-gcm", part("aes128gcm", 16), part("nonce", 12));
  decipher.setAuthTag(sealed.subarray(-16));
  return JSON.parse(Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]).subarray(0, -1));
}

test("the function as Vercel calls it: from the secret to the message on the phone", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: "demo-function", client_email: "robot@demo.iam.gserviceaccount.com", private_key: privateKey });
  process.env.CRON_SECRET = "s3cret";
  const pair = createECDH("prime256v1"), auth = randomBytes(16);
  const p256dh = pair.generateKeys("base64url");
  const today = new Date().toISOString().slice(0, 10); // the phone is in Greenwich
  const own = database("demo-function", () => "owner", { host: HOST });
  await fetch(`${HOST}/emulator/v1/projects/demo-function/databases/(default)/documents`, { method: "DELETE" });
  await own.set("devices/d", { uid: "a", book: "a", endpoint: "https://web.push.apple.com/abc", p256dh, auth: auth.toString("base64url"), lang: "en", zone: "UTC", since: today });
  await own.set("users/a/subscriptions/s", { name: "Netflix", amount: "55", nextRenewal: today, status: "active" });
  const realFetch = globalThis.fetch, arrived = [], asked = [];
  globalThis.fetch = async (url, options) => {
    const { origin, href } = new URL(url);
    asked.push(origin);
    if (origin === "https://oauth2.googleapis.com") return Response.json({ access_token: "owner" });
    if (origin === "https://firestore.googleapis.com") return realFetch(href.replace(origin, HOST), options);
    if (origin === "https://web.push.apple.com") { arrived.push(read(options.body, pair, auth)); return new Response(null, { status: 201 }); }
    throw new Error(`asked for ${href}`);
  };
  try {
    const call = () => GET(new Request("https://example.com/api/remind", { headers: { authorization: "Bearer s3cret" } }));
    assert.deepEqual(await (await call()).json(), { phones: 1, sent: 1, gone: 0, failed: 0 });
    assert.deepEqual(await (await call()).json(), { done: "already" });
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(arrived.length, 1);
  assert.equal(arrived[0].web_push, 8030);
  assert.deepEqual([arrived[0].notification.title, arrived[0].notification.body], ["Due today", "Netflix 55.00"]);
  assert.match((await own.get("devices/d", ["told"])).told, /^[\w-]{10}!$/);
});
