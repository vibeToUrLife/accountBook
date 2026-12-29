// What comes from the database, as the pages expect it. In a shared book everybody who was let
// in can store what they like, and firestore.rules checks no more than the main fields of a
// record. So a field that is something else than it should be, such as a list where a name
// belongs, is taken for an empty one here; the item itself stays, to be put right or deleted.
// Text is still only text: it is escaped where it goes into the page.
import { isRealDate } from "../utils.js?v=15";
import { KINDS } from "./wallets.js?v=2";

const LONGEST = 1000; // characters of a text, more than the app lets anybody type
const LARGEST = 1e12; // a number likewise; adding up larger ones would come to Infinity

const text = (value) => (typeof value === "string" ? value.slice(0, LONGEST) : typeof value === "number" ? String(value) : "");
const number = (value) => {
  const n = typeof value === "string" ? Number(value) : value;
  return Number.isFinite(n) && Math.abs(n) <= LARGEST ? n : 0;
};
const date = (value) => (isRealDate(value) ? value : "");
const month = (value) => (isRealDate(`${text(value)}-01`) ? value : "");
/** A day of the month; 0 for anything else. */
const day = (value) => {
  const n = number(value);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : 0;
};
const yes = (value) => value === true;
/** One of these; the first, if it is none of them. */
const oneOf = (...values) => (value) => (values.includes(value) ? value : values[0]);
/** A time of the server's, or null while it hasn't set it yet. */
const time = (value) => (value !== null && typeof value === "object" && typeof value.toMillis !== "function" ? 0 : value);
const ids = (value) => (Array.isArray(value) ? value.filter((id) => typeof id === "string") : []);
const tags = (value) => (Array.isArray(value) ? value.filter((tag) => typeof tag === "string").slice(0, 20).map((tag) => tag.slice(0, 40)) : []);

/** The amounts per month of a category: { "2026-10": 500 }. */
const amounts = (value) => (value && typeof value === "object"
  ? Object.fromEntries(Object.entries(value).filter(([key]) => month(key)).map(([key, amount]) => [key, number(amount)]))
  : {});

/** The deposits of a savings goal. Each stays as it is stored, which removing it needs, or is left out. */
const deposits = (value) => (Array.isArray(value) ? value.filter((entry) => entry && typeof entry === "object"
  && ["number", "string"].includes(typeof entry.amount) && Math.abs(Number(entry.amount)) <= LARGEST
  && ["id", "kind", "dateISO", "note", "createdAtISO"].every((field) => entry[field] == null || typeof entry[field] === "string")) : []);

/** What was paid back of a debt, by the id of each payment. One without an amount is left out. */
const payments = (value) => (value && typeof value === "object" && !Array.isArray(value)
  ? Object.fromEntries(Object.entries(value).filter(([id, payment]) => /^[\w-]{1,64}$/.test(id) && number(payment?.amount) > 0)
    .map(([id, payment]) => [id, { ...payment, amount: number(payment.amount), dateISO: date(payment.dateISO), createdAtISO: text(payment.createdAtISO) }]))
  : {});

/** A field that not every item has: without it, that stays so. */
const maybe = (kind) => (value) => (value === undefined ? undefined : kind(value));

const TIMES = { createdAt: time, updatedAt: time };
const PAYMENT = { categoryId: text, categoryName: maybe(text), amount: number, walletId: maybe(text) };
const FIELDS = {
  categories: { name: text, budget: number, budgetPeriod: oneOf("month", "year", "lifetime"), monthlyBudgets: maybe(amounts) },
  transactions: {
    ...PAYMENT, type: oneOf("revenue", "expense"), note: text, tags, dateISO: date,
    receiptCount: maybe(number), recurringRuleId: maybe(text), bankKey: maybe(text), matchKey: maybe(text), by: maybe(text), byName: maybe(text),
  },
  recurring: { ...PAYMENT, type: oneOf("expense", "revenue"), note: text, dayOfMonth: number, startISO: maybe(date), lastPostedMonth: maybe(month) },
  templates: { ...PAYMENT, type: oneOf("expense", "revenue"), label: text, note: text },
  subscriptions: {
    ...PAYMENT, name: text, cycle: oneOf("month", "year"), nextRenewal: date, renewalDay: maybe(day),
    lastPaidISO: maybe(date), status: oneOf("active", "cancelled"), cancelledAt: time,
  },
  debts: { person: text, direction: oneOf("i_owe", "owed_to_me"), amount: number, note: text, dateISO: date, dueDate: date, status: oneOf("outstanding", "settled"), settledAt: time, payments: maybe(payments) },
  savingsGoals: { name: text, target: number, deadline: date, contributions: deposits },
  targets: { text, age: number, done: yes },
  wallets: { name: text, kind: oneOf(...KINDS), opening: number, since: date, counted: maybe(ids) },
  transfers: { fromId: text, fromName: text, toId: text, toName: text, amount: number, note: text, dateISO: date, fromKey: maybe(text), toKey: maybe(text) },
  members: { name: text, code: text, joinedAt: time },
  books: { name: text, joinedAt: time },
};
const KINDS_OF = Object.fromEntries(Object.entries(FIELDS).map(([list, fields]) => [list, Object.entries({ ...fields, ...TIMES })]));

/** An item of a list, from its id and its data: { id, ...data }. Fields the app doesn't know stay as they are. */
export function cleaned(list, id, data) {
  const item = { ...data, id };
  for (const [field, kind] of KINDS_OF[list]) {
    const value = kind(item[field]);
    if (value !== undefined || field in item) item[field] = value;
  }
  return item;
}

/** A photo as the address of an <img>; "" for anything else that was stored as one. */
export const photoUrl = (value) => (typeof value === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]*$/.test(value) ? value : "");
