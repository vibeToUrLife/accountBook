// Called by Vercel once a day (`crons` in vercel.json): reminds the phones that want it of
// what is due. What it does is in server/reminders.mjs.
import { accessToken, database, serviceAccount } from "../server/firestore.mjs";
import { giveBack, remindAll, takeTurn } from "../server/reminders.mjs";
import { push, vapidKeys } from "../server/webpush.mjs";

const answer = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** With a CRON_SECRET, only Vercel can call this. Without one anybody can, but only does what Vercel would do now. */
function mayRun(request) {
  const secret = process.env.CRON_SECRET;
  if (secret) return request.headers.get("authorization") === `Bearer ${secret}`;
  const hour = new Date().getUTCHours();
  return hour === 1 || hour === 2; // the hour it is planned for, and the one after
}

let quietUntil = 0; // strangers who call again and again don't get as far as the database

export async function GET(request) {
  if (!mayRun(request)) return answer({ error: "not now" }, 403);
  const account = serviceAccount(process.env.FIREBASE_SERVICE_ACCOUNT);
  if (!account) return answer({ error: "FIREBASE_SERVICE_ACCOUNT is missing, or isn't the content of the JSON file" }, 503);
  if (Date.now() < quietUntil) return answer({ done: "already" });
  try {
    const token = await accessToken(account);
    const db = database(account.project_id, () => token);
    if (!(await takeTurn(db))) {
      quietUntil = Date.now() + 10 * 60 * 1000;
      return answer({ done: "already" });
    }
    const keys = vapidKeys(account.private_key);
    const send = (phone, message) => push(phone, message, { keys, subject: "https://accbook.vercel.app" });
    const result = await remindAll({ db, send }).catch(async (err) => {
      await giveBack(db).catch(() => {});
      throw err;
    });
    console.log("Reminders", JSON.stringify(result));
    return answer(result);
  } catch (err) {
    console.error(err);
    return answer({ error: "failed, see the function's log" }, 500);
  }
}

export { GET as POST }; // as Vercel's Schedules call, which its cron jobs become in 2027
