import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { createECDH, createPublicKey, generateKeyPairSync, randomBytes, verify } from "node:crypto";
import { GET, POST } from "../api/push.mjs";
import * as remind from "../api/remind.mjs";
import { accessToken, serviceAccount } from "../server/firestore.mjs";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
const ACCOUNT = JSON.stringify({ type: "service_account", project_id: "p", client_email: "robot@p.iam.gserviceaccount.com", private_key: privateKey });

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

test("the app gets the key for its reminders, or hears that the server isn't set up", async () => {
  assert.deepEqual([GET().status, await GET().json()], [503, { error: "missing" }]);
  process.env.FIREBASE_SERVICE_ACCOUNT = "{ half of it";
  assert.deepEqual([GET().status, await GET().json()], [503, { error: "unreadable" }]);
  process.env.FIREBASE_SERVICE_ACCOUNT = ACCOUNT;
  const { key } = await GET().json();
  assert.equal(Buffer.from(key, "base64url").length, 65);
  assert.equal(GET().headers.get("cache-control"), "no-store");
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
  assert.deepEqual([(await call()).status, asked], [500, 1], "it runs, as far as it can");
  delete process.env.FIREBASE_SERVICE_ACCOUNT;
  assert.equal((await call()).status, 503);
  process.env.CRON_SECRET = "s3cret";
  assert.equal((await call()).status, 403, "with a secret, the hour doesn't matter");
  assert.equal((await call({ authorization: "Bearer wrong" })).status, 403);
  t.mock.timers.setTime(Date.UTC(2026, 10, 2, 16));
  assert.equal((await call({ authorization: "Bearer s3cret" })).status, 503);
  assert.equal(remind.POST, remind.GET);
});
