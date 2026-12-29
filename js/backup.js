// Backup file (Settings → Export JSON) → clean records ready to write back.
//
// Everything in the file is untrusted: ids must look like Firestore ids,
// amounts must be positive numbers, dates YYYY-MM-DD, text is trimmed and
// length-capped, and anything else is dropped. Records keep their ids, so a
// restore keeps every record linked to its category, and importing the same
// file twice overwrites the same records instead of adding copies.
//
// Pure functions only (no DOM, no Firebase), so they can be unit-tested.
import { isRealDate, parsePositiveAmount, roundMoney } from "../utils.js?v=15"; // query must match app.js
import { KINDS } from "./wallets.js?v=2";

const ID_RE = /^(?!__.*__$)[A-Za-z0-9_-]{1,64}$/; // Firestore keeps __…__ for itself
const isId = (value) => typeof value === "string" && ID_RE.test(value);
const MONTH_RE = /^\d{4}-\d{2}$/;

/** Currency label shown before every amount: short plain text only. */
export function cleanCurrencySymbol(value) {
  return String(value ?? "").replace(/[<>&"'`\\]/g, "").trim().slice(0, 5);
}

function text(value, max) {
  if (typeof value === "string") return value.trim().slice(0, max);
  if (typeof value === "number" && Number.isFinite(value)) return String(value).slice(0, max);
  return "";
}

function positiveAmount(value) {
  return parsePositiveAmount(typeof value === "string" ? value.replace(/,/g, "") : value);
}

function nonNegativeAmount(value) {
  return positiveAmount(value) ?? 0;
}

const LARGEST_OPENING = 99_999_999_999.99; // what the form of a wallet takes; below zero it is owed

function openingAmount(value) {
  const n = roundMoney(value);
  return Math.abs(n) <= LARGEST_OPENING ? n : 0;
}

function isoDate(value) {
  return isRealDate(value) ? value : "";
}

function intInRange(value, min, max, fallback) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

const YEAR_10000 = 253402300800000;

// createdAt as exported (ISO string, {seconds, nanoseconds}, or ms) → Date.
function timestamp(value) {
  let ms = NaN;
  if (typeof value === "string") ms = Date.parse(value);
  else if (typeof value === "number") ms = value;
  else if (value && typeof value === "object" && Number.isFinite(Number(value.seconds))) {
    ms = Number(value.seconds) * 1000 + Math.floor((Number(value.nanoseconds) || 0) / 1e6);
  }
  return ms > 0 && ms < YEAR_10000 ? new Date(ms) : null;
}

function tags(value) {
  const seen = new Set();
  for (const raw of list(value)) {
    const tag = text(raw, 20).toLowerCase();
    if (tag) seen.add(tag);
    if (seen.size >= 8) break;
  }
  return [...seen];
}

function monthlyBudgets(value) {
  const out = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [key, amount] of Object.entries(value).slice(0, 600)) {
    if (MONTH_RE.test(key) && Number(amount) >= 0) out[key] = nonNegativeAmount(amount);
  }
  return out;
}

function contributions(value, newId) {
  const out = [];
  for (const c of list(value)) {
    if (!c || typeof c !== "object") continue;
    const amount = positiveAmount(c.amount);
    const dateISO = isoDate(c.dateISO);
    if (amount == null || !dateISO) continue;
    out.push({
      id: isId(c.id) ? c.id : newId(),
      amount,
      kind: c.kind === "withdraw" ? "withdraw" : "deposit",
      dateISO,
      note: text(c.note, 200),
      createdAtISO: timestamp(c.createdAtISO)?.toISOString() || "",
    });
  }
  return out;
}

/** What was paid back of a debt: { [id]: { amount, dateISO, createdAtISO } }. */
function payments(value, { newId, today }) {
  const out = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [id, payment] of Object.entries(value)) {
    const amount = payment && positiveAmount(payment.amount);
    if (amount == null) continue;
    out[isId(id) ? id : newId()] = { amount, dateISO: isoDate(payment.dateISO) || today, createdAtISO: timestamp(payment.createdAtISO)?.toISOString() || "" };
  }
  return out;
}

/**
 * The deposits a goal has in the file (`inFile`, from parseBackup) and not in the account
 * (`here`). Only these are added: the deposits made since the backup stay.
 */
export function missingContributions(inFile, here) {
  const what = (c) => [c.createdAtISO, c.dateISO, c.kind, c.amount].join(" ");
  const known = new Set(contributions(here, () => "").flatMap((c) => [c.id, what(c)]));
  return inFile.filter((c) => !known.has(c.id) && !known.has(what(c)));
}

/**
 * Parse a backup into { categories, transactions, savingsGoals, targets,
 * recurringRules, debts, subscriptions, templates, wallets, transfers } — arrays of
 * { id, data, createdAt } where createdAt is a Date or null — plus
 * `currencySymbol` (string or null) and `skipped` (records left out).
 * Returns null when the file isn't a backup at all.
 * `newId()` makes an id for a record whose own id isn't usable.
 *
 * In a shared book a record says who added it (`by`, `byName`), unless that was the book's
 * owner. So the owner's have to say it when they go into somebody else's book. `into` is the
 * id of the book they go to; `me` ({ id, name }) is taken for the owner if the file doesn't
 * say whose book it is from.
 */
export function parseBackup(raw, { today, newId, into, me }) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.categories) || !Array.isArray(raw.transactions)) {
    return null;
  }
  let skipped = 0;
  const idOf = (value) => (isId(value) ? value : newId());

  // Ids in the file → ids written (the same unless unusable), so records point at the right
  // category and wallet after the restore.
  const categoryIds = new Map();
  const walletIds = new Map();
  const refIn = (ids) => (value) => {
    if (value == null || value === "") return "";
    if (ids.has(String(value))) return ids.get(String(value));
    return isId(value) ? value : "";
  };
  const categoryRef = refIn(categoryIds);
  const walletRef = refIn(walletIds);
  const record = (r, data) => ({ id: idOf(r.id), data, createdAt: timestamp(r.createdAt) });
  const owner = isId(raw.book?.id) ? raw.book : me;
  const addedBy = ({ by, byName }) => {
    const who = isId(by) ? { id: by, name: byName } : owner;
    return !who || who.id === into ? {} : { by: who.id, byName: text(who.name, 40) };
  };
  // From before there were wallets: nothing about them is said.
  const inWallet = (r) => (r.walletId == null ? {} : { walletId: walletRef(r.walletId) });
  // Which row of a bank's statement it was: keysOf() in js/statement-records.js.
  const isKey = (key) => typeof key === "string" && /^\d{6}[a-z0-9]{1,11}$/.test(key);
  const rowKeys = (r, ...names) => Object.fromEntries(names.filter((name) => isKey(r[name])).map((name) => [name, r[name]]));

  const wallets = [];
  for (const w of list(raw.wallets)) {
    const name = w && text(w.name, 50);
    if (!name) { skipped++; continue; }
    const rec = record(w, {
      name,
      kind: KINDS.includes(w.kind) ? w.kind : "cash",
      opening: openingAmount(w.opening),
      since: isoDate(w.since),
      ...(Array.isArray(w.counted) && { counted: w.counted.filter(isId) }),
    });
    if (w.id != null) walletIds.set(String(w.id), rec.id);
    wallets.push(rec);
  }

  const transfers = [];
  for (const x of list(raw.transfers)) {
    const amount = x && positiveAmount(x.amount);
    const [fromId, toId] = x ? [walletRef(x.fromId), walletRef(x.toId)] : [];
    if (amount == null || !fromId || !toId || fromId === toId) { skipped++; continue; }
    transfers.push(record(x, {
      fromId,
      fromName: text(x.fromName, 50),
      toId,
      toName: text(x.toName, 50),
      amount,
      note: text(x.note, 500),
      dateISO: isoDate(x.dateISO) || today,
      ...rowKeys(x, "fromKey", "toKey"),
    }));
  }

  const categories = [];
  for (const c of list(raw.categories)) {
    const name = c && text(c.name, 50);
    if (!name) { skipped++; continue; }
    const rec = record(c, {
      name,
      budget: nonNegativeAmount(c.budget),
      budgetPeriod: ["month", "year", "lifetime"].includes(c.budgetPeriod) ? c.budgetPeriod : "month",
      monthlyBudgets: monthlyBudgets(c.monthlyBudgets),
    });
    if (c.id != null) categoryIds.set(String(c.id), rec.id);
    categories.push(rec);
  }

  const transactions = [];
  for (const t of list(raw.transactions)) {
    const amount = t && positiveAmount(t.amount);
    const categoryId = t && categoryRef(t.categoryId);
    if (amount == null || !categoryId) { skipped++; continue; }
    const note = text(t.note, 500);
    const rec = record(t, {
      categoryId,
      categoryName: text(t.categoryName, 50),
      type: t.type === "revenue" ? "revenue" : "expense",
      amount,
      note,
      noteLower: note.toLowerCase(),
      tags: tags(t.tags),
      dateISO: isoDate(t.dateISO) || today,
      ...inWallet(t),
      ...rowKeys(t, "bankKey", "matchKey"),
      ...addedBy(t),
    });
    if (isId(t.recurringRuleId)) rec.data.recurringRuleId = t.recurringRuleId;
    transactions.push(rec);
  }

  const savingsGoals = [];
  for (const g of list(raw.savingsGoals)) {
    const name = g && text(g.name, 80);
    if (!name) { skipped++; continue; }
    savingsGoals.push(record(g, {
      name,
      target: nonNegativeAmount(g.target),
      deadline: isoDate(g.deadline),
      contributions: contributions(g.contributions, newId),
    }));
  }

  const targets = [];
  for (const t of list(raw.targets)) {
    const label = t && text(t.text, 200);
    if (!label) { skipped++; continue; }
    targets.push(record(t, { text: label, age: intInRange(t.age, 0, 150, 0), done: t.done === true }));
  }

  const recurringRules = [];
  for (const r of list(raw.recurringRules)) {
    const amount = r && positiveAmount(r.amount);
    const categoryId = r && categoryRef(r.categoryId);
    if (amount == null || !categoryId) { skipped++; continue; }
    const rec = record(r, {
      categoryId,
      categoryName: text(r.categoryName, 50),
      type: r.type === "revenue" ? "revenue" : "expense",
      amount,
      note: text(r.note, 500),
      dayOfMonth: intInRange(r.dayOfMonth, 1, 31, 1),
      ...inWallet(r),
    });
    if (isoDate(r.startISO)) rec.data.startISO = r.startISO;
    if (typeof r.lastPostedMonth === "string" && MONTH_RE.test(r.lastPostedMonth)) rec.data.lastPostedMonth = r.lastPostedMonth;
    recurringRules.push(rec);
  }

  const debts = [];
  for (const d of list(raw.debts)) {
    const person = d && text(d.person, 100);
    const amount = d && positiveAmount(d.amount);
    if (!person || amount == null) { skipped++; continue; }
    const paidBack = payments(d.payments, { newId, today });
    debts.push(record(d, {
      person,
      direction: d.direction === "i_owe" ? "i_owe" : "owed_to_me",
      amount,
      note: text(d.note, 500),
      dateISO: isoDate(d.dateISO) || today,
      dueDate: isoDate(d.dueDate),
      status: d.status === "settled" ? "settled" : "outstanding",
      ...(Object.keys(paidBack).length ? { payments: paidBack } : {}),
    }));
  }

  const subscriptions = [];
  for (const s of list(raw.subscriptions)) {
    const name = s && text(s.name, 80);
    const amount = s && positiveAmount(s.amount);
    if (!name || amount == null) { skipped++; continue; }
    const nextRenewal = isoDate(s.nextRenewal) || today;
    const rec = record(s, {
      name,
      categoryId: categoryRef(s.categoryId),
      categoryName: text(s.categoryName, 50),
      amount,
      cycle: s.cycle === "year" ? "year" : "month",
      nextRenewal,
      renewalDay: intInRange(s.renewalDay, 1, 31, Number(nextRenewal.slice(8, 10))),
      status: s.status === "cancelled" ? "cancelled" : "active",
      ...inWallet(s),
    });
    if (isoDate(s.lastPaidISO)) rec.data.lastPaidISO = s.lastPaidISO;
    subscriptions.push(rec);
  }

  const templates = [];
  for (const tpl of list(raw.templates)) {
    const categoryId = tpl && categoryRef(tpl.categoryId);
    if (!categoryId) { skipped++; continue; }
    const note = text(tpl.note, 500);
    templates.push(record(tpl, {
      label: text(tpl.label, 40) || note.slice(0, 40) || text(tpl.categoryName, 40),
      categoryId,
      categoryName: text(tpl.categoryName, 50),
      type: tpl.type === "revenue" ? "revenue" : "expense",
      amount: nonNegativeAmount(tpl.amount),
      note,
      ...inWallet(tpl),
    }));
  }

  const symbol = raw.settings && raw.settings.currencySymbol != null ? cleanCurrencySymbol(raw.settings.currencySymbol) : null;

  return {
    categories, transactions, savingsGoals, targets, recurringRules, debts, subscriptions, templates, wallets, transfers,
    currencySymbol: symbol,
    skipped,
  };
}

/** A record as stored in the backup file: Firestore timestamps become ISO strings. */
export function exportRecord(record) {
  const out = {};
  for (const [key, value] of Object.entries(record)) {
    out[key] = value && typeof value.toDate === "function" ? value.toDate().toISOString() : value;
  }
  return out;
}
