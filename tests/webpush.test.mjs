import test from "node:test";
import assert from "node:assert/strict";
import { createECDH, createDecipheriv, createPublicKey, generateKeyPairSync, hkdfSync, verify } from "node:crypto";
import { encrypt, isPushService, push, vapidHeader, vapidKeys } from "../server/webpush.mjs";

// The example in RFC 8291, section 5 and appendix A.
const RFC = {
  text: "When I grow up, I want to be a watermelon",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  sender: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  receiver: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  phone: {
    p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    auth: "BTBZMqHH6r4Tts7J_aSIgg",
  },
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};
const bytes = (text) => Buffer.from(text, "base64url");

/** What the phone makes of a message, with its private key. */
export function decrypt(body, privateKey, auth) {
  const [salt, theirs, sealed] = [body.subarray(0, 16), body.subarray(21, 21 + body[20]), body.subarray(21 + body[20])];
  const pair = createECDH("prime256v1");
  pair.setPrivateKey(privateKey);
  const key = Buffer.from(hkdfSync("sha256", pair.computeSecret(theirs), auth, Buffer.concat([Buffer.from("WebPush: info\0"), pair.getPublicKey(), theirs]), 32));
  const part = (name, length) => Buffer.from(hkdfSync("sha256", key, salt, `Content-Encoding: ${name}\0`, length));
  const decipher = createDecipheriv("aes-128-gcm", part("aes128gcm", 16), part("nonce", 12));
  decipher.setAuthTag(sealed.subarray(-16));
  const text = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
  assert.equal(text.at(-1), 2, "ends as the last part does");
  return text.subarray(0, -1).toString();
}

test("a message is encrypted as in the example of RFC 8291", () => {
  const body = encrypt(RFC.text, RFC.phone, { salt: bytes(RFC.salt), privateKey: bytes(RFC.sender) });
  assert.equal(body.toString("base64url"), RFC.body);
  assert.equal(decrypt(body, bytes(RFC.receiver), bytes(RFC.phone.auth)), RFC.text);
});

test("two messages never look alike, and Chinese arrives whole", () => {
  const [one, two] = [1, 2].map(() => encrypt("明天到期：Netflix", RFC.phone));
  assert.notDeepEqual(one, two);
  assert.equal(decrypt(two, bytes(RFC.receiver), bytes(RFC.phone.auth)), "明天到期：Netflix");
});

const { privateKey: secret } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });

test("the keys come from the secret: always the same ones, and others from another", () => {
  const [one, again, other] = [vapidKeys(secret), vapidKeys(secret), vapidKeys(`${secret} `)];
  assert.equal(one.publicKey, again.publicKey);
  assert.notEqual(one.publicKey, other.publicKey);
  assert.equal(bytes(one.publicKey).length, 65);
  assert.equal(bytes(one.publicKey)[0], 4);
  // If they were others from one version to the next, no phone would hear anything until its app is opened.
  assert.equal(vapidKeys("a secret").publicKey, "BHvJp-_HnrrgUDEc3hOQqhLlaBbBp_FtMrdRjjw6qwlzFdp0loj3bsQf3NupdR3IaRuVaQgvIMxQ_UnfvRArr9A");
});

test("the header says who sends, to whom and until when, signed with the key the phone knows", () => {
  const keys = vapidKeys(secret);
  const now = Date.UTC(2026, 9, 31, 1);
  const header = vapidHeader("https://web.push.apple.com/QGx/abc", keys, "https://example.com", now);
  const [, token, key] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(header);
  assert.equal(key, keys.publicKey);
  const [head, claims, signature] = token.split(".");
  assert.deepEqual(JSON.parse(bytes(head)), { typ: "JWT", alg: "ES256" });
  assert.deepEqual(JSON.parse(bytes(claims)), { aud: "https://web.push.apple.com", exp: now / 1000 + 12 * 60 * 60, sub: "https://example.com" });
  const point = bytes(key);
  const publicKey = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") } });
  assert.ok(verify("sha256", Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, bytes(signature)));
  // Apple wants a token to be used for an hour at least; it may be good for a day at most.
  assert.equal(vapidHeader("https://web.push.apple.com/other", keys, "https://example.com", now + 90 * 60 * 1000), header);
  assert.notEqual(vapidHeader("https://web.push.apple.com/other", keys, "https://example.com", now + 23 * 60 * 60 * 1000), header);
  assert.notEqual(vapidHeader("https://fcm.googleapis.com/fcm/send/x", keys, "https://example.com", now), header);
});

test("messages only go to the push services of browsers", () => {
  for (const url of ["https://web.push.apple.com/QGx", "https://api.push.apple.com/3", "https://fcm.googleapis.com/fcm/send/abc:def", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-sg2p.notify.windows.com/w/?token=x", "https://jmt17.google.com/fcm/send/abc:def"]) assert.ok(isPushService(url), url);
  for (const url of ["", "x", undefined, "http://web.push.apple.com/", "https://web.push.apple.com:8443/", "https://user@web.push.apple.com/", "https://evilpush.apple.com/", "https://push.apple.com.example.com/", "https://firestore.googleapis.com/v1", "https://google.com/fcm/send/x", "https://evil.google.com/", "https://169.254.169.254/"]) assert.ok(!isPushService(url), String(url));
});

test("sending: what is sent, and what the answer means", async () => {
  const phone = { endpoint: "https://web.push.apple.com/QGx", ...RFC.phone };
  const sent = [];
  const answering = (status, text = "") => async (url, options) => { sent.push({ url, ...options }); return new Response(status === 204 ? null : text, { status }); };
  const options = { keys: vapidKeys(secret), subject: "https://example.com" };
  assert.equal(await push(phone, { title: "明天到期", body: "Netflix" }, { ...options, fetch: answering(201) }), "sent");
  const [{ url, method, headers, body }] = sent;
  assert.equal(url, phone.endpoint);
  assert.equal(method, "POST");
  assert.equal(headers["Content-Encoding"], "aes128gcm");
  assert.equal(headers.TTL, "86400", "a phone that is off until the next message can still get it: it is only sent once");
  assert.deepEqual(JSON.parse(decrypt(body, bytes(RFC.receiver), bytes(RFC.phone.auth))), { web_push: 8030, notification: { title: "明天到期", body: "Netflix" } });
  for (const status of [404, 410]) assert.equal(await push(phone, {}, { ...options, fetch: answering(status) }), "gone");
  assert.equal(await push(phone, {}, { ...options, fetch: answering(403, '{"reason":"BadJwtToken"}') }), '403 {"reason":"BadJwtToken"}');
  assert.equal(await push(phone, {}, { ...options, fetch: async () => { throw new Error("no connection"); } }), "no connection");
  const before = sent.length;
  assert.match(await push({ ...phone, p256dh: "xx" }, {}, { ...options, fetch: answering(201) }), /./);
  assert.equal(await push({ ...phone, endpoint: "https://example.com/" }, {}, { ...options, fetch: answering(201) }), "not a push service");
  assert.equal(sent.length, before, "neither of them went out");
});
