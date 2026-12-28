// What falls due in the books, and the phones that want to hear about it. Run once a day by
// api/remind.mjs. Whoever is in a book can store anything in it: nothing that is read here may
// throw, or it would keep the others from their reminders.
const DAY = 24 * 60 * 60 * 1000;
const SITE = "https://accbook.vercel.app"; // where a tap on a reminder goes
const LOOK_BACK = 7; // days: what fell due while no reminders went out
const MOST = 6; // of them in one message
const MOST_BOOKS = 20; // that one account hears about

const addDays = (dateISO, days) => new Date(Date.parse(dateISO) + days * DAY).toISOString().slice(0, 10);
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
const amountOf = (value) => {
  const n = ["number", "string"].includes(typeof value) ? Number(value) : 0;
  return Number.isFinite(n) ? n : 0;
};
const isDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/** The date at this moment where the phone is. */
export function dateIn(zone, now) {
  const options = { year: "numeric", month: "2-digit", day: "2-digit" };
  let format;
  try {
    format = new Intl.DateTimeFormat("en-US", { ...options, timeZone: zone });
  } catch {
    format = new Intl.DateTimeFormat("en-US", { ...options, timeZone: "Asia/Kuala_Lumpur" });
  }
  const part = Object.fromEntries(format.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${part.year}-${part.month}-${part.day}`;
}

/**
 * The due dates a phone hears of today: { from, to }, and those after today only `after`.
 * Everything is said twice: `days` before (unless that is 0) and on the day itself. `told` is
 * the day it last heard something. Usually that was before whatever is due now; if the server
 * missed days since, what fell due then is made up for.
 */
export function windowOf({ days, told }, today) {
  if (!isDate(told)) return { from: today, to: addDays(today, days), after: today };
  const [missed, lookBack, heard] = [addDays(told, 1), addDays(today, -LOOK_BACK), addDays(told, days)];
  return { from: missed > lookBack ? missed : lookBack, to: addDays(today, days), after: heard > today ? heard : today };
}

/** What is due in a book and not paid yet, as [{ kind, name, amount, date }], the earliest first. */
export function dueIn({ subscriptions, debts }) {
  return [
    ...subscriptions.filter((s) => s.status !== "cancelled").map((s) => ({ kind: "subscription", name: s.name, amount: amountOf(s.amount), date: s.nextRenewal })),
    ...debts.filter((d) => d.status !== "settled").map((d) => ({ kind: d.direction === "owed_to_me" ? "lent" : "borrowed", name: d.person, amount: amountOf(d.amount), date: d.dueDate })),
  ].filter((item) => isDate(item.date)).sort(byDate);
}

const TEXTS = {
  zh: {
    day: (n, date) => (n === 0 ? "今天" : n === 1 ? "明天" : n === 2 ? "后天" : n === -1 ? "昨天" : n < 0 ? `${-n} 天前` : `${n} 天后（${date}）`),
    dueOn: (day) => `${day}到期`,
    several: (n) => `${n} 笔快到期`,
    line: (day, what) => `${day}：${what}`,
    borrowed: (name, amount) => `还 ${name} ${amount}`,
    lent: (name, amount) => `${name} 该还你 ${amount}`,
    more: (n) => `还有 ${n} 笔`,
    locale: "zh-CN",
    hello: { title: "提醒已打开", body: "订阅或借贷快到期时，会这样通知你。" },
  },
  en: {
    day: (n, date) => (n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : n < 0 ? `${-n} days ago` : `In ${n} days (${date})`),
    dueOn: (day) => `${day === "Yesterday" || day.endsWith("ago") ? "Was due" : "Due"} ${day[0].toLowerCase()}${day.slice(1)}`,
    several: (n) => `${n} things are due soon`,
    line: (day, what) => `${day}: ${what}`,
    borrowed: (name, amount) => `Pay ${name} ${amount}`,
    lent: (name, amount) => `${name} owes you ${amount}`,
    more: (n) => `and ${n} more`,
    locale: "en-GB",
    hello: { title: "Reminders are on", body: "This is how you hear about a subscription or a debt that is due." },
  },
};
const textsIn = (lang) => TEXTS[lang] ?? TEXTS.en;
/** `tag`: a message takes the place of one with the same that is still on the screen. */
const message = (lang, { title, body }, tag, view, book) => ({
  title, body, lang: lang === "zh" ? "zh-CN" : "en", dir: "ltr", tag,
  navigate: `${SITE}/?view=${view}${book ? `&book=${encodeURIComponent(book)}` : ""}`,
});

/** The message that reminders are switched on, to see that they arrive. */
export const hello = (lang) => message(lang, textsIn(lang).hello, "hello", "settings");

/**
 * The message about these items of dueIn(), of which there is one at least, each with the
 * currency `symbol` of its book. `book`: the one to open, for somebody who has several.
 */
export function reminder(items, { lang, today, book }) {
  const texts = textsIn(lang);
  const short = (name) => (typeof name === "string" && name.trim() ? name.trim().slice(0, 40) : "?");
  const what = ({ kind, name, amount, symbol = "" }) => {
    const money = `${symbol}${(Math.round(amount * 100) / 100).toFixed(2)}`;
    return kind === "subscription" ? `${short(name)} ${money}` : texts[kind](short(name), money);
  };
  const day = ({ date }) => texts.day(daysBetween(today, date), new Date(date).toLocaleDateString(texts.locale, { month: "short", day: "numeric", timeZone: "UTC" }));
  const sameDay = items.every(({ date }) => date === items[0].date);
  const lines = items.slice(0, MOST).map((item) => (sameDay ? what(item) : texts.line(day(item), what(item))));
  if (items.length > MOST) lines.push(texts.more(items.length - MOST));
  const kinds = new Set(items.map(({ kind }) => (kind === "subscription" ? "subscriptions" : "debts")));
  return message(lang, { title: sameDay ? texts.dueOn(day(items[0])) : texts.several(items.length), body: lines.join("\n") }, "due", kinds.size > 1 ? "dashboard" : [...kinds][0], book);
}

/**
 * Tells every phone what is due in the books of the account that is signed in on it. `db`: see
 * firestore.mjs; `send(phone, message)` is push() of webpush.mjs. Returns how many phones
 * there are and what became of the messages.
 */
export async function remindAll({ db, send, now = Date.now(), report = console.error }) {
  const phones = await db.list("devices");
  const result = { phones: phones.length, sent: 0, gone: 0, failed: 0 };
  const isId = (id) => typeof id === "string" && id !== "" && !id.includes("/");
  const waiting = phones.filter(({ uid }) => isId(uid)).map((phone) => {
    const today = dateIn(phone.zone, now);
    const told = isDate(phone.told) ? phone.told : ""; // the only other field that the rules leave unchecked
    return { phone, today, told, ...windowOf({ days: phone.days ?? 0, told }, today) };
  }).filter(({ told, today }) => told < today);
  // Each is read once, whoever is waiting for it. All look at the same days.
  const [from, to] = [waiting.map((w) => w.from).sort()[0], waiting.map((w) => w.to).sort().at(-1)];
  const once = (read) => {
    const known = new Map();
    return (id) => known.get(id) ?? known.set(id, read(id)).get(id);
  };

  /** One's own book, and those of others that one is in: somebody who was taken out hears nothing any more. */
  const booksOf = once(async (uid) => {
    const others = (await db.list(`users/${uid}/books`, MOST_BOOKS)).map(({ id }) => id).filter((id) => id !== uid);
    const members = await Promise.all(others.map((book) => db.get(`users/${book}/members/${uid}`)));
    return [uid, ...others.filter((_, i) => members[i])];
  });

  const dueInBook = once(async (book) => {
    const [subscriptions, debts] = await Promise.all([
      db.between(`users/${book}`, "subscriptions", "nextRenewal", from, to),
      db.between(`users/${book}`, "debts", "dueDate", from, to),
    ]);
    const items = dueIn({ subscriptions, debts });
    if (!items.length) return [];
    const settings = await db.get(`users/${book}/settings/preferences`);
    const symbol = typeof settings?.currencySymbol === "string" ? settings.currencySymbol.slice(0, 5) : "";
    return items.map((item) => ({ ...item, book, symbol }));
  });

  async function tell({ phone, today, from, to, after }) {
    const books = await booksOf(phone.uid);
    const due = (await Promise.all(books.map(dueInBook))).flat()
      .filter(({ date }) => (date > today ? date > after && date <= to : date >= from)).sort(byDate);
    if (!due.length) return;
    const [{ book }] = due;
    const outcome = await send(phone, reminder(due, { lang: phone.lang, today, book: books.length > 1 && due.every((item) => item.book === book) ? book : undefined }));
    if (outcome === "sent") {
      result.sent++;
      await db.set(`devices/${phone.id}`, { told: today }, { exists: true });
    } else if (outcome === "gone") {
      result.gone++;
      await db.remove(`devices/${phone.id}`);
    } else {
      throw new Error(outcome);
    }
  }

  // Several at a time; one that fails doesn't keep the others from their reminders.
  const next = waiting.values();
  await Promise.all(Array.from({ length: 10 }, async () => {
    for (const wants of next) {
      try {
        await tell(wants);
      } catch (err) {
        result.failed++;
        report(`Reminder not sent: ${err.message}`);
      }
    }
  }));
  return result;
}

const RUN = "server/reminders"; // when they last went out; no user can read or write it

/** Whether it is time for them, and nobody else is at it: Vercel may call twice, and so can a stranger. */
export async function takeTurn(db, now = Date.now()) {
  const last = await db.get(RUN);
  if (last && now - Date.parse(last.startedAt) < DAY * 0.8) return false;
  return db.set(RUN, { startedAt: new Date(now) }, last ? { updateTime: last.updateTime } : { exists: false });
}
