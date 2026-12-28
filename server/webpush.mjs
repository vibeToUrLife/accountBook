// Web Push without a library: a message that only the phone it is for can read (RFC 8291,
// in the format of RFC 8188), signed so that the push service knows who sends it (VAPID,
// RFC 8292). tests/webpush.test.mjs has the example of RFC 8291.
import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";

const base64url = (data) => Buffer.from(data).toString("base64url");
const hkdf = (key, salt, info, length) => Buffer.from(hkdfSync("sha256", key, salt, info, length));

/**
 * The keys that phones know this server by: { publicKey, privateKey }. They are made from the
 * secret the server has anyway, so there is no second one to set up. Another secret gives
 * other keys; phones then register again (js/features/reminders.js).
 */
export function vapidKeys(secret) {
  for (let i = 1; ; i++) {
    const d = hkdf(secret, "", `Account Book, web push ${i}`, 32);
    const pair = createECDH("prime256v1");
    try {
      pair.setPrivateKey(d);
    } catch {
      continue; // too large for the curve, as one in four billion is
    }
    const point = pair.getPublicKey(); // 4, x, y
    const jwk = { kty: "EC", crv: "P-256", d: base64url(d), x: base64url(point.subarray(1, 33)), y: base64url(point.subarray(33)) };
    return { publicKey: base64url(point), privateKey: createPrivateKey({ key: jwk, format: "jwk" }) };
  }
}

const HOUR = 60 * 60 * 1000;
const signed = new Map(); // by push service: Apple wants the same one to be used for an hour at least

/** Who sends, for the `Authorization` header. `subject`: where to reach them, a web address. */
export function vapidHeader(endpoint, { publicKey, privateKey }, subject, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const id = [aud, publicKey, subject].join(" ");
  const last = signed.get(id);
  if (last && Math.abs(now - last.at) < 2 * HOUR) return last.header;
  const claims = { aud, exp: Math.floor((now + 12 * HOUR) / 1000), sub: subject };
  const token = [{ typ: "JWT", alg: "ES256" }, claims].map((part) => base64url(JSON.stringify(part))).join(".");
  const signature = sign("sha256", Buffer.from(token), { key: privateKey, dsaEncoding: "ieee-p1363" });
  const header = `vapid t=${token}.${base64url(signature)}, k=${publicKey}`;
  signed.set(id, { header, at: now });
  return header;
}

/** `text` (up to 3,993 bytes) for the phone with these keys. `salt` and `privateKey` are only given by the tests. */
export function encrypt(text, { p256dh, auth }, { salt = randomBytes(16), privateKey } = {}) {
  const theirs = Buffer.from(p256dh, "base64url");
  const pair = createECDH("prime256v1");
  if (privateKey) pair.setPrivateKey(privateKey);
  else pair.generateKeys();
  const ours = pair.getPublicKey();
  const shared = hkdf(pair.computeSecret(theirs), Buffer.from(auth, "base64url"), Buffer.concat([Buffer.from("WebPush: info\0"), theirs, ours]), 32);
  const cipher = createCipheriv("aes-128-gcm", hkdf(shared, salt, "Content-Encoding: aes128gcm\0", 16), hkdf(shared, salt, "Content-Encoding: nonce\0", 12));
  // The salt, the size of a part (4,096), and the key it takes to read it. There is one part, which ends with a 2.
  return Buffer.concat([salt, Buffer.from([0, 0, 16, 0, ours.length]), ours, cipher.update(text), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
}

const SERVICES = ["push.apple.com", "fcm.googleapis.com", "jmt17.google.com", "push.services.mozilla.com", "notify.windows.com"]; // jmt17: Chrome's test versions

/** Whether an address is one of the push services that browsers use: nothing is sent anywhere else. */
export function isPushService(endpoint) {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname, port, username } = new URL(endpoint);
  return protocol === "https:" && !port && !username && SERVICES.some((name) => hostname === name || hostname.endsWith(`.${name}`));
}

/**
 * Sends `message` ({ title, body, navigate, … }) to a phone: { endpoint, p256dh, auth }.
 * Returns "sent", "gone" (that phone no longer wants any) or what went wrong.
 */
export async function push(phone, message, { keys, subject, fetch = globalThis.fetch }) {
  if (!isPushService(phone.endpoint)) return "not a push service";
  // The form that Safari shows by itself (Declarative Web Push); elsewhere sw.js does it.
  const text = JSON.stringify({ web_push: 8030, notification: message });
  try {
    const response = await fetch(phone.endpoint, {
      method: "POST",
      headers: {
        Authorization: vapidHeader(phone.endpoint, keys, subject),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(24 * 60 * 60), // for a phone that is off: each thing is only said once
        Urgency: "high",
      },
      body: encrypt(text, phone),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (response.ok) return "sent";
    if (response.status === 404 || response.status === 410) return "gone";
    return `${response.status} ${(await response.text()).slice(0, 200)}`;
  } catch (err) {
    return String(err?.message || err);
  }
}
