// What falls due in the books, and the phones that want to hear about it. Run once a day by
// api/remind.mjs. Whoever is in a book can store anything in it: nothing that is read here may
// throw, or it would keep the others from their reminders.
import { createHash, randomUUID } from "node:crypto";

const DAY = 24 * 60 * 60 * 1000;
const SITE = "https://accbook.vercel.app"; // where a tap on a reminder goes
const LOOK_BACK = 7; // days: what fell due while no reminders went out
const MOST = 6; // of them in one message
const MOST_BOOKS = 20; // that one account hears about
const MOST_PHONES = 10; // that one account is told on
const MOST_DUE = 100; // that a phone can keep in mind
const KEPT = 8; // days for which a phone that is out of reach is kept in mind: it may come back with another address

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
 * The due dates that a phone hears of today, { from, to }, unless it has already: `days` ahead,
 * and back to what it missed `since` it wants reminders.
 */
export function daysFor({ days, since }, today) {
  const back = addDays(today, -LOOK_BACK);
  return { from: isDate(since) && since > back ? (since < today ? since : today) : back, to: addDays(today, [0, 1, 3].includes(days) ? days : 1) };
}

/**
 * When a subscription renews within these days, if it does. It goes on every month or year,
 * also when nobody has recorded that it was paid.
 */
function renewalIn({ nextRenewal, cycle, renewalDay }, { from, to }) {
  if (!isDate(nextRenewal)) return undefined;
  const [year, month, day] = nextRenewal.split("-").map(Number);
  const wanted = Number.isInteger(renewalDay) && renewalDay > 0 && renewalDay < 32 ? renewalDay : day;
  for (const key of [from.slice(0, 7), to.slice(0, 7)]) {
    const [y, m] = key.split("-").map(Number);
    const months = (y - year) * 12 + m - month;
    if (months < 0 || months % (cycle === "year" ? 12 : 1)) continue;
    const date = months ? `${key}-${String(Math.min(wanted, new Date(Date.UTC(y, m, 0)).getUTCDate())).padStart(2, "0")}` : nextRenewal;
    if (date >= from && date <= to) return date;
  }
  return undefined;
}

/** The debts that aren't paid back yet, with what is `left` of each: see js/features/debts.js. */
const stillOwed = (debts) => debts.filter((d) => d.status !== "settled").map((d) => {
  const paid = Object.values(d.payments ?? {}).reduce((sum, payment) => sum + Math.max(0, amountOf(payment?.amount)), 0);
  return { ...d, paid, left: Math.round((amountOf(d.amount) - paid) * 100) / 100 };
}).filter(({ paid, left }) => left > 0 || !paid);

/** What falls due in a book within these days and isn't paid yet, as [{ kind, id, name, amount, date }]. */
export function dueIn({ subscriptions, debts }, days) {
  return [
    ...subscriptions.filter((s) => s.status !== "cancelled").map((s) => ({ kind: "subscription", id: s.id, name: s.name, amount: amountOf(s.amount), date: renewalIn(s, days) })),
    ...stillOwed(debts).map((d) => ({ kind: d.direction === "owed_to_me" ? "lent" : "borrowed", id: d.id, name: d.person, amount: d.left, date: d.dueDate })),
  ].filter(({ date }) => isDate(date) && date >= days.from && date <= days.to);
}

// A phone hears of everything twice, some days before (unless it wants that on the day only)
// and on the day. So `told`, in the list of phones, has the marks of what it has heard of: of
// all that can still come up, and with a "!" once it was due.
const markOf = (...what) => createHash("sha256").update(JSON.stringify(what)).digest("base64url").slice(0, 10);
const heardOf = (told) => new Set(typeof told === "string" ? told.split(" ") : []);

const TEXTS = {
  zh: {
    day: (n, date) => (n === 0 ? "今天" : n === 1 ? "明天" : n === 2 ? "后天" : n === -1 ? "昨天" : n < 0 ? `${-n} 天前` : `${n} 天后（${date}）`),
    dueOn: (day) => `${day}到期`,
    several: (n) => `${n} 笔快到期`,
    severalDue: (n) => `${n} 笔已到期`,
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
    severalDue: (n) => `${n} things are due`,
    line: (day, what) => `${day}: ${what}`,
    borrowed: (name, amount) => `Pay ${name} ${amount}`,
    lent: (name, amount) => `${name} owes you ${amount}`,
    more: (n) => `and ${n} more`,
    locale: "en-GB",
    hello: { title: "Reminders are on", body: "This is how you hear about a subscription or a debt that is due." },
  },
};
const textsIn = (lang) => (lang === "zh" ? TEXTS.zh : TEXTS.en);
/** `tag`: a message takes the place of one with the same that is still on the screen, without a sound. */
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
  const short = (name) => (typeof name === "string" && name.trim() ? [...name.trim().slice(0, 100)].slice(0, 40).join("") : "?");
  const what = ({ kind, name, amount, symbol = "" }) => {
    const money = `${symbol}${(Math.round(amount * 100) / 100).toFixed(2)}`;
    return kind === "subscription" ? `${short(name)} ${money}` : texts[kind](short(name), money);
  };
  const day = ({ date }) => texts.day(daysBetween(today, date), new Date(date).toLocaleDateString(texts.locale, { month: "short", day: "numeric", timeZone: "UTC" }));
  const sameDay = items.every(({ date }) => date === items[0].date);
  const lines = items.slice(0, MOST).map((item) => (sameDay ? what(item) : texts.line(day(item), what(item))));
  if (items.length > MOST) lines.push(texts.more(items.length - MOST));
  const title = sameDay ? texts.dueOn(day(items[0])) : texts[items.some(({ date }) => date > today) ? "several" : "severalDue"](items.length);
  const kinds = new Set(items.map(({ kind }) => (kind === "subscription" ? "subscriptions" : "debts")));
  return message(lang, { title, body: lines.join("\n") }, `due ${today}`, kinds.size > 1 ? "dashboard" : [...kinds][0], book);
}

/**
 * Tells every phone what is due in the books of the account that is signed in on it. `db`: see
 * firestore.mjs; `send(phone, message)` is push() of webpush.mjs. Returns how many phones
 * there are and what became of the messages.
 */
export async function remindAll({ db, send, now = Date.now(), report = console.error }) {
  const known = await db.list("devices", ["uid", "endpoint", "p256dh", "auth", "lang", "zone", "days", "since", "told"]);
  const phones = known.filter(({ endpoint }) => endpoint);
  const result = { phones: phones.length, sent: 0, gone: 0, failed: 0 };
  const isId = (id) => typeof id === "string" && id !== "" && !id.includes("/");
  const ofAccount = {};
  const waiting = phones.filter(({ uid }) => isId(uid))
    .sort((a, b) => (a.updateTime < b.updateTime ? 1 : -1)) // the latest first
    .filter(({ uid }) => (ofAccount[`u ${uid}`] = (ofAccount[`u ${uid}`] ?? 0) + 1) <= MOST_PHONES)
    .map((phone) => {
      const today = dateIn(phone.zone, now);
      return { phone, today, ...daysFor(phone, today) };
    });
  // Each is read once, whoever is waiting for it. All look at the same days.
  const [from, to] = [waiting.map((w) => w.from).sort()[0], waiting.map((w) => w.to).sort().at(-1)];
  const once = (read) => {
    const known = new Map();
    return (id) => known.get(id) ?? known.set(id, read(id)).get(id);
  };

  /** One's own book, and those of others that one is in: somebody who was taken out hears nothing any more. */
  const booksOf = once(async (uid) => {
    const others = (await db.list(`users/${uid}/books`, ["none"], MOST_BOOKS)).map(({ id }) => id).filter((id) => id !== uid);
    const members = await Promise.all(others.map((book) => db.get(`users/${book}/members/${uid}`, ["none"])));
    return [uid, ...others.filter((_, i) => members[i])];
  });

  const readBook = async (book) => {
    const [subscriptions, debts] = await Promise.all([
      db.between(`users/${book}`, "subscriptions", "nextRenewal", "1900-01-01", to, ["name", "amount", "status", "nextRenewal", "cycle", "renewalDay"]),
      db.between(`users/${book}`, "debts", "dueDate", from, to, ["person", "amount", "status", "direction", "dueDate", "payments"]),
    ]);
    const items = dueIn({ subscriptions, debts }, { from, to });
    if (!items.length) return [];
    const settings = await db.get(`users/${book}/settings/preferences`, ["currencySymbol"]);
    const symbol = typeof settings?.currencySymbol === "string" ? settings.currencySymbol.slice(0, 5) : "";
    return items.map((item) => ({ ...item, book, symbol, mark: markOf(book, item.kind, item.id, item.date) }));
  };
  const failed = (err) => {
    result.failed++;
    report(`Reminder not sent: ${err.message}`);
  };
  const unread = new Set();
  /** One that can't be read, which its members can bring about, doesn't keep them from what is due in their others. */
  const dueInBook = once((book) => readBook(book).catch((err) => {
    unread.add(book);
    failed(err);
    return [];
  }));

  async function tell({ phone, today, from, to }) {
    const books = await booksOf(phone.uid);
    const heard = heardOf(phone.told);
    const due = (await Promise.all(books.map(dueInBook))).flat().filter(({ date }) => date >= from && date <= to).sort(byDate).slice(0, MOST_DUE);
    const news = due.filter(({ date, mark }) => !heard.has(`${mark}!`) && (date <= today || !heard.has(mark)));
    if (!news.length) return;
    const [{ book }] = news;
    const outcome = await send(phone, reminder(news, { lang: phone.lang, today, book: books.length > 1 && news.every((item) => item.book === book) ? book : undefined }));
    if (outcome === "sent") {
      result.sent++;
      const marks = due.map(({ date, mark }) => (date <= today ? `${mark}!` : mark));
      if (books.some((id) => unread.has(id))) marks.push(...[...heard].slice(0, MOST_DUE)); // among them those of that book
      await db.set(`devices/${phone.id}`, { told: marks.join(" ") }, { exists: true });
    } else if (outcome === "gone") {
      result.gone++;
      await db.set(`devices/${phone.id}`, { endpoint: "" }, { updateTime: phone.updateTime }); // unless it has just registered anew
    } else {
      throw new Error(outcome);
    }
  }

  const lost = known.filter(({ endpoint, updateTime }) => !endpoint && now - Date.parse(updateTime) > KEPT * DAY);
  await Promise.all(lost.map(({ id, updateTime }) => db.remove(`devices/${id}`, { updateTime }).catch(failed)));

  // Several at a time; one that fails doesn't keep the others from their reminders.
  const next = waiting.values();
  await Promise.all(Array.from({ length: 10 }, async () => {
    for (const wants of next) {
      try {
        await tell(wants);
      } catch (err) {
        failed(err);
      }
    }
  }));
  return result;
}

const RUN = "server/reminders"; // when they last went out; no user can read or write it

/** Whether it is time for them, and nobody else is at it: once a day (UTC), but Vercel may call twice, and so can a stranger. */
export async function takeTurn(db, now = Date.now()) {
  const last = await db.get(RUN, ["startedAt"]);
  if (String(last?.startedAt).slice(0, 10) === new Date(now).toISOString().slice(0, 10)) return false;
  const by = randomUUID();
  const taken = await db.set(RUN, { startedAt: new Date(now), by }, last ? { updateTime: last.updateTime } : { exists: false });
  return taken || (await db.get(RUN, ["by"]))?.by === by; // sent twice, as the first answer was lost
}

/** It couldn't be done: the next call may try again. */
export const giveBack = (db) => db.set(RUN, { startedAt: new Date(0) }, { exists: true });
