// For the switch "Due reminders" in the app's Settings (js/features/reminders.js).
// GET: the key that phones know this server by. POST: a first message to a phone, to see
// that they arrive.
import { accessToken, database, serviceAccount } from "../server/firestore.mjs";
import { hello } from "../server/reminders.mjs";
import { push, vapidKeys } from "../server/webpush.mjs";

const answer = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

function setUp() {
  const account = serviceAccount(process.env.FIREBASE_SERVICE_ACCOUNT);
  return account ? { account, keys: vapidKeys(account.private_key) } : { error: process.env.FIREBASE_SERVICE_ACCOUNT ? "unreadable" : "missing" };
}

let last = { until: 0 }; // what came of asking the database: { refused, until }

/** Whether the database turns the service account away: with a wrong one a first message would arrive, and then none. */
async function isRefused(account) {
  if (Date.now() < last.until) return last.refused;
  try {
    const token = await accessToken(account);
    await database(account.project_id, () => token).list("devices", ["none"], 1);
    last = { refused: false, until: Date.now() + 60 * 60 * 1000 };
  } catch (err) {
    console.error(err);
    if (err.passes) return false; // that says nothing
    last = { refused: true, until: Date.now() + 60 * 1000 };
  }
  return last.refused;
}

export async function GET(request) {
  const { account, keys, error } = setUp();
  if (error) return answer({ error }, 503);
  // The app's own Firebase project. With an account of another one, which may have a
  // database, too, a first message would arrive, and then none.
  const project = new URL(request.url).searchParams.get("project");
  if (project && project !== account.project_id) return answer({ error: "project" }, 503);
  return (await isRefused(account)) ? answer({ error: "refused" }, 503) : answer({ key: keys.publicKey });
}

export async function POST(request) {
  const { keys, error } = setUp();
  if (!keys) return answer({ error }, 503);
  const { endpoint, p256dh, auth, lang } = (await request.json().catch(() => null)) ?? {};
  const outcome = await push({ endpoint, p256dh, auth }, hello(lang), { keys, subject: "https://accbook.vercel.app" });
  if (outcome !== "sent") console.error(`First message not sent: ${outcome}`);
  return outcome === "sent" ? answer({ sent: true }) : answer({ error: outcome }, 502);
}
