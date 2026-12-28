import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { createECDH, createPublicKey, generateKeyPairSync, randomBytes, verify } from "node:crypto";
import { GET, POST } from "../api/push.mjs";
import * as remind from "../api/remind.mjs";
import { accessToken, database, retries, serviceAccount } from "../server/firestore.mjs";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
const ACCOUNT = JSON.stringify({ type: "service_account", project_id: "p", client_email: "robot@p.iam.gserviceaccount.com", private_key: privateKey });

retries.pause = 0;
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.FIREBASE_SERVICE_ACCOUNT;
  delete process.env.CRON_SECRET;
});
const quietly = async (run) => { const { error } = console; console.error = () => {}; try { return await run(); } finally { console.error = error; } };

test("the key of the service account is read from the JSON file's text", () => {
  assert.equal(serviceAccount(ACCOUNT).project_id, "p");
  for (const text of [undefined, "", "x", "null", "{}", ACCOUNT.slice(0, -9)]) assert.equal(serviceAccount(text), null, String(text));
});

test("signing in to Google: a token request signed with that key", async () => {
  let asked;
  const fetch = async (url, options) => { asked = { url, form: options.body }; return Response.json({ access_token: "t", expires_in: 3599 }); };
  assert.equal(await accessToken(serviceAccount(ACCOUNT), fetch, Date.UTC(2026, 10, 2)), "t");
  assert.equal(asked.url, "https://oauth2.googleapis.com/token");
  assert.equal(asked.form.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
  const [head, claims, signature] = asked.form.get("assertion").split(".");
  assert.deepEqual(JSON.parse(Buffer.from(claims, "base64url")), {
    iss: "robot@p.iam.gserviceaccount.com", scope: "https://www.googleapis.com/auth/datastore", aud: asked.url, iat: Date.UTC(2026, 10, 2) / 1000, exp: Date.UTC(2026, 10, 2, 1) / 1000,
  });
  assert.ok(verify("sha256", Buffer.from(`${head}.${claims}`), createPublicKey(publicKey), Buffer.from(signature, "base64url")));
  await assert.rejects(accessToken(serviceAccount(ACCOUNT), async () => Response.json({ error: "invalid_grant", error_description: "Invalid JWT Signature." }, { status: 400 })), /Invalid JWT Signature/);
});

/** Google's sign-in and its database: `answers` gives the database's, one after the other; the last one stays. */
function google(...answers) {
  const asked = [];
  globalThis.fetch = async (url, options = {}) => {
    asked.push(String(url));
    if (String(url).startsWith("https://oauth2.")) return Response.json({ access_token: "t" });
    const answer = answers.length > 1 ? answers.shift() : answers[0];
    if (answer instanceof Error) throw answer;
    return typeof answer === "number" ? Response.json({ error: { status: `E${answer}`, message: "no" } }, { status: answer }) : typeof answer === "string" ? new Response(answer, { status: answer.startsWith("<") ? 403 : 200 }) : Response.json(answer);
  };
  return asked;
}
const databases = (asked) => asked.filter((url) => url.startsWith("https://firestore.")).length;

test("the app gets the key for its reminders, or hears what is missing", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 10, 2) });
  const ask = async (project) => {
    const response = await quietly(() => GET(new Request(`https://example.com/api/push${project ? `?project=${project}` : ""}`)));
    assert.equal(response.headers.get("cache-control"), "no-store");
    const { key, ...rest } = await response.json();
    return [response.status, key ? Buffer.from(key, "base64url").length : rest];
  };
  assert.deepEqual(await ask(), [503, { error: "missing" }]);
  process.env.FIREBASE_SERVICE_ACCOUNT = "{ half of it";
  assert.deepEqual(await ask(), [503, { error: "unreadable" }]);
  process.env.FIREBASE_SERVICE_ACCOUNT = ACCOUNT;

  const refusing = google(403);
  assert.deepEqual(await ask("other"), [503, { error: "project" }], "an account of another project");
  assert.equal(refusing.length, 0);
  assert.deepEqual(await ask("p"), [503, { error: "refused" }], "one without the role");
  assert.deepEqual(await ask("p"), [503, { error: "refused" }]);
  assert.equal(databases(refusing), 1, "not looked at for each phone");
  t.mock.timers.tick(61 * 1000);
  const busy = google(503);
  assert.deepEqual(await ask("p"), [200, 65], "that it can't answer now says nothing");
  assert.equal(databases(busy), 3);
  const well = google({});
  assert.deepEqual([await ask("p"), await ask()], [[200, 65], [200, 65]]);
  assert.equal(databases(well), 1);
  assert.match(well.at(-1), /\/documents\/devices\?mask\.fieldPaths=none&pageSize=1$/, "one phone, and nothing of it");
  t.mock.timers.tick(61 * 60 * 1000);
  google(403);
  assert.deepEqual(await ask("p"), [503, { error: "refused" }], "an hour later it is looked at again");
});

test("the database: what passes is asked again, what is refused isn't", async () => {
  const read = (...answers) => { const asked = google(...answers); return database("p", () => "t").list("things", ["name"]).then((all) => [all.length, asked.length], (err) => [err.message, asked.length]); };
  const one = { documents: [{ name: "projects/p/databases/(default)/documents/things/x", fields: {}, updateTime: "t" }] };
  assert.deepEqual(await read(one), [1, 1]);
  for (const passing of [500, 503, 504, 429, new Error("no connection"), '{"documents": [{"na']) assert.deepEqual(await read(passing, passing, one), [1, 3], String(passing));
  assert.deepEqual(await read(503), ["Firestore: E503 no", 3]);
  assert.deepEqual(await read(403, one), ["Firestore: E403 no", 1]);
  assert.deepEqual(await read("<html>", one), ["Firestore: 403", 1]);
  assert.deepEqual(await read('{"documents": [{"na'), ["Firestore: the answer broke off", 3], "not taken for an empty list");
  assert.deepEqual(await read({ ...one, more: "x".repeat(2_000_000) }, one), ["Firestore: the answer is too long", 1]);
});

test("signing in is tried again, too, but not with a key that isn't valid", async () => {
  const answering = (...answers) => { let asked = 0; return [async () => { const answer = answers[Math.min(asked++, answers.length - 1)]; if (answer instanceof Error) throw answer; return answer.clone(); }, () => asked]; };
  const [slow, askedSlow] = answering(new Error("no connection"), Response.json({}, { status: 503 }), Response.json({ access_token: "t" }));
  assert.deepEqual([await accessToken(serviceAccount(ACCOUNT), slow), askedSlow()], ["t", 3]);
  const [wrong, askedWrong] = answering(Response.json({ error: "invalid_grant" }, { status: 400 }));
  await assert.rejects(accessToken(serviceAccount(ACCOUNT), wrong), /invalid_grant/);
  assert.equal(askedWrong(), 1);
});

test("the first message to a phone: sent, or why not", async () => {
  const pair = createECDH("prime256v1");
  const phone = { endpoint: "https://fcm.googleapis.com/fcm/send/x", p256dh: pair.generateKeys("base64url"), auth: randomBytes(16).toString("base64url"), lang: "zh" };
  const ask = (body) => quietly(() => POST(new Request("https://example.com/api/push", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) })));
  assert.equal((await ask(phone)).status, 503);
  process.env.FIREBASE_SERVICE_ACCOUNT = ACCOUNT;
  const sent = [];
  globalThis.fetch = async (url) => { sent.push(url); return new Response("", { status: sent.length > 1 ? 410 : 201 }); };
  assert.deepEqual(await (await ask(phone)).json(), { sent: true });
  assert.deepEqual([(await ask(phone)).status, sent.length], [502, 2]);
  for (const wrong of ["", "null", "{}", { ...phone, endpoint: "https://example.com/" }, { ...phone, p256dh: 5 }]) assert.equal((await ask(wrong)).status, 502, JSON.stringify(wrong));
  assert.equal(sent.length, 2, "nothing went anywhere else");
});

test("the daily run: only at its hour, or with the secret, and only once the server is set up", async (t) => {
  let asked = 0;
  globalThis.fetch = async () => { asked++; throw new Error("no connection"); };
  const call = (headers = {}) => quietly(() => remind.GET(new Request("https://example.com/api/remind", { headers })));
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 10, 2, 16, 1) });
  process.env.FIREBASE_SERVICE_ACCOUNT = ACCOUNT;
  assert.equal((await call()).status, 403);
  t.mock.timers.setTime(Date.UTC(2026, 10, 2, 1, 59));
  assert.deepEqual([(await call()).status, asked], [500, 3], "it runs, as far as it can");
  delete process.env.FIREBASE_SERVICE_ACCOUNT;
  assert.equal((await call()).status, 503);
  process.env.CRON_SECRET = "s3cret";
  assert.equal((await call()).status, 403, "with a secret, the hour doesn't matter");
  assert.equal((await call({ authorization: "Bearer wrong" })).status, 403);
  t.mock.timers.setTime(Date.UTC(2026, 10, 2, 16));
  assert.equal((await call({ authorization: "Bearer s3cret" })).status, 503);
  assert.equal(remind.POST, remind.GET);
});

test("the daily run: strangers who call again don't get to the database; a run that failed can be repeated", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 10, 3, 1, 5) });
  process.env.FIREBASE_SERVICE_ACCOUNT = ACCOUNT;
  let startedAt = "2026-11-02T01:05:00Z", failing = true, asked = 0;
  globalThis.fetch = async (url, { body } = {}) => {
    asked++;
    if (url.startsWith("https://oauth2.")) return Response.json({ access_token: "t" });
    if (url.includes("/server/reminders")) return Response.json({ name: "x/server/reminders", fields: { startedAt: { timestampValue: startedAt } }, updateTime: "t" });
    if (url.endsWith(":commit")) { startedAt = JSON.parse(body).writes[0].update.fields.startedAt.timestampValue; return Response.json({}); }
    return failing ? Response.json({ error: { status: "UNAVAILABLE" } }, { status: 503 }) : Response.json({});
  };
  const call = async () => { const { log } = console; console.log = () => {}; try { return await (await quietly(() => remind.GET(new Request("https://example.com/api/remind")))).json(); } finally { console.log = log; } };
  assert.match((await call()).error, /^failed/);
  assert.equal(startedAt, "1970-01-01T00:00:00.000Z", "given back");
  failing = false;
  assert.deepEqual(await call(), { phones: 0, sent: 0, gone: 0, failed: 0 });
  assert.deepEqual(await call(), { done: "already" });
  asked = 0;
  for (let i = 0; i < 5; i++) assert.deepEqual(await call(), { done: "already" });
  assert.equal(asked, 0);
  t.mock.timers.setTime(Date.UTC(2026, 10, 4, 1, 5));
  assert.deepEqual(await call(), { phones: 0, sent: 0, gone: 0, failed: 0 }, "the next day");
});
