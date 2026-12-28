// For the switch "Due reminders" in the app's Settings (js/features/reminders.js).
// GET: the key that phones know this server by. POST: a first message to a phone, to see
// that they arrive.
import { serviceAccount } from "../server/firestore.mjs";
import { hello } from "../server/reminders.mjs";
import { push, vapidKeys } from "../server/webpush.mjs";

const answer = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

function setUp() {
  const account = serviceAccount(process.env.FIREBASE_SERVICE_ACCOUNT);
  return account ? { keys: vapidKeys(account.private_key) } : { error: process.env.FIREBASE_SERVICE_ACCOUNT ? "unreadable" : "missing" };
}

export function GET() {
  const { keys, error } = setUp();
  return keys ? answer({ key: keys.publicKey }) : answer({ error }, 503);
}

export async function POST(request) {
  const { keys, error } = setUp();
  if (!keys) return answer({ error }, 503);
  const { endpoint, p256dh, auth, lang } = (await request.json().catch(() => null)) ?? {};
  const outcome = await push({ endpoint, p256dh, auth }, hello(lang), { keys, subject: "https://accbook.vercel.app" });
  if (outcome !== "sent") console.error(`First message not sent: ${outcome}`);
  return outcome === "sent" ? answer({ sent: true }) : answer({ error: outcome }, 502);
}
