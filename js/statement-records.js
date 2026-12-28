// What becomes of the rows of a statement (js/statement.js): which are in the app already, which
// only moved money between the user's own wallets, and the category of the others. Pure functions.
import { addDays, dateFromISO, dateObjToISO, daysBetween, searchable } from "../utils.js?v=14";
import { HAN, categoryAbout, categoryOfGroup, knownWords, mainWord } from "./assistant-words.js?v=3";
import { walletsIn } from "./assistant-wallets.js?v=1";
import { likelyEnds } from "./wallets.js?v=1";

const cents = (amount) => Math.round(amount * 100);

// ── Already in the app ──────────────────────────────────────────────────────

/** A short code for each row, the same whenever it comes again, in this file or in another one. */
export function keysOf(rows) {
  const seen = new Map();
  return rows.map(({ dateISO, type, amount, text }) => {
    const what = [dateISO, type, cents(amount), searchable(text).replace(/[^\p{L}\p{N}]/gu, "")].join("|");
    seen.set(what, (seen.get(what) ?? 0) + 1); // two coffees at the same place on the same day
    return hash(`${what}|${seen.get(what)}`);
  });
}

/** 53 bits, enough to tell a lifetime of transactions apart (cyrb53, public domain). */
function hash(text) {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

const DAYS = 4; // a bank may book it days later, and people write down later

/**
 * The record or the transfer that each row is in already, by the row's place: { tx } or
 * { transfer }. That is the one it was added as before (`keys`, see keysOf), else one of the
 * same amount a few days around. A record in another wallet than the statement's was put there
 * by mistake, if it is of the same day (or of the next one, with an amount like 12.35: many
 * things cost 10.00). Each stands for one row.
 */
export function alreadyThere(rows, { keys, transactions, transfers, walletId }) {
  const found = new Map();
  if (!rows.length) return found;
  const elsewhere = (item) => !!(item.walletId && walletId && item.walletId !== walletId);
  const [from, to] = [[rows[0], -DAYS], [rows[rows.length - 1], DAYS]].map(([row, days]) => dateObjToISO(addDays(dateFromISO(row.dateISO), days)));
  const byKey = new Map();
  const alike = new Map(); // type and amount → those that a row of the same may be
  const add = (type, item, is) => {
    if (item.bankKey) byKey.set(item.bankKey, is);
    if (!type || item.dateISO < from || item.dateISO > to) return;
    const key = `${type}|${cents(item.amount)}`;
    if (!alike.has(key)) alike.set(key, []);
    alike.get(key).push({ item, is });
  };
  for (const tx of transactions) add(tx.type, tx, { tx });
  for (const transfer of transfers) add(!walletId ? null : transfer.fromId === walletId ? "expense" : transfer.toId === walletId ? "revenue" : null, transfer, { transfer });

  const taken = new Set();
  rows.forEach((row, i) => {
    const is = byKey.get(keys[i]);
    if (!is) return;
    found.set(i, is);
    taken.add(is.tx ?? is.transfer);
  });
  const pairs = rows.flatMap((row, i) => (found.has(i) ? [] : (alike.get(`${row.type}|${cents(row.amount)}`) ?? []).flatMap(({ item, is }) => {
    const days = Math.abs(daysBetween(row.dateISO, item.dateISO));
    if (days > (!elsewhere(item) ? DAYS : cents(row.amount) % 100 ? 1 : 0)) return [];
    const words = wordsOf(row.said);
    const named = wordsOf(item.note).some((word) => words.includes(word));
    return [{ i, item, is, off: days * 4 + (elsewhere(item) ? 20 : item.walletId || is.transfer ? 0 : 1) + (named ? 0 : 1) }];
  })));
  for (const { i, item, is } of pairs.sort((a, b) => a.off - b.off)) {
    if (found.has(i) || taken.has(item)) continue;
    found.set(i, is);
    taken.add(item);
  }
  return found;
}

/** The rows that moved money from one account in the file to another one in it, by their place. */
export function movedWithin(rows) {
  const within = new Set();
  const waiting = new Map(); // what a row needs to pair up → the rows that do
  rows.forEach(({ dateISO, type, amount, account }, i) => {
    const key = `${dateISO}|${cents(amount)}|`;
    const others = waiting.get(key + (type === "expense" ? "revenue" : "expense")) ?? [];
    const at = others.findIndex((j) => rows[j].account !== account);
    if (at >= 0) within.add(i).add(others.splice(at, 1)[0]);
    else waiting.set(key + type, [...(waiting.get(key + type) ?? []), i]);
  });
  return within;
}

// ── What it was for ─────────────────────────────────────────────────────────

// Words that stand in all kinds of payments.
const COMMON = new Set("payment pay paid purchase transfer trsf trf tfr from to fr debit credit card sale sales duitnow qr ibg ibk giro instant online fpx pos mydebit visa mastercard sdn bhd berhad my mys malaysia kuala lumpur the and via at ref no fund funds acct account via pte ltd inc com www http https".split(" "));

/** The words of a text that tell one shop from another. */
export const wordsOf = (text) => searchable(text).replaceAll("'", "").split(/[^\p{L}\p{N}]+/u).filter((word) => (word.length > 1 || HAN.test(word)) && !COMMON.has(word) && !/^\d+$/.test(word));

/**
 * What the records so far say about shops: a function from the words of a row to the category of
 * the record most like it, { categoryId, length, sure }, or null. `transactions` has the last
 * added first; `length` is that of the words in common.
 */
export function learnFrom(transactions, categories) {
  const has = new Set(categories.map((c) => c.id));
  const byWord = new Map(); // first word of a note → [{ words, categoryId }]
  const seen = new Set();
  for (const { note, categoryId } of transactions) {
    const words = note && has.has(categoryId) ? wordsOf(note) : [];
    const key = words.join(" ");
    if (!words.length || seen.has(key) || (words[0].length < 3 && !HAN.test(words[0]))) continue;
    seen.add(key);
    if (!byWord.has(words[0])) byWord.set(words[0], []);
    byWord.get(words[0]).push({ words, categoryId });
  }
  return (row) => {
    let best = null;
    row.forEach((word, i) => {
      for (const { words, categoryId } of byWord.get(word) ?? []) {
        let same = 1;
        while (same < words.length && words[same] === row[i + same]) same++;
        const whole = same === words.length; // "KFC" is in "KFC SUNWAY"; "KFC KLANG" isn't, but it starts alike
        if (!whole && i > 0) continue;
        const score = same * 2 + (whole ? 1 : 0);
        if (!best || score > best.score) best = { categoryId, score, length: words.slice(0, same).join(" ").length, sure: whole || same > 1 };
      }
    });
    return best;
  };
}

const CAME_BACK = /refund|reversal|rebate|cash ?back|退/i;

/** The category of a row: its id, or null when nothing tells. `learned` comes from learnFrom(). */
export function categoryFor({ said, type, category }, { categories, learned }) {
  const named = category && categories.find((c) => searchable(c.name) === searchable(category));
  if (named) return named.id;
  const text = searchable(said);
  const known = knownWords(text);
  const income = known.filter((w) => w.group === "income");
  if (type === "revenue" && !CAME_BACK.test(text)) {
    return learned(wordsOf(said))?.categoryId ?? (income.length ? categoryOfGroup(categories, "income")?.id : null) ?? null;
  }
  const spent = known.filter((w) => w.group !== "income");
  const before = learned(wordsOf(said));
  // "GRAB FOOD" says more than the "grab" of an earlier note does.
  if (before?.sure && !(mainWord(spent)?.length > before.length)) return before.categoryId;
  const about = categoryAbout(spent, categories) ?? (category ? categoryAbout(knownWords(searchable(category)), categories) : null);
  return about?.id ?? before?.categoryId ?? null;
}

const CASH = /\batm\b(?!.*(?:fee|charge))|cash (?:withdrawal|w\/?d|wdl)|withdrawal (?:from )?(?:atm|cash)|pengeluaran (?:tunai|atm|wang)|\bwdl\b|提现|取现|取款/;
const CASH_IN = /cash deposit|\bcdm\b|deposit tunai|tunai deposit|存现/;
const CARD_PAID = /(?:credit card|kad kredit|\bcc|visa|master ?card|amex|\bcard) ?(?:re)?(?:payment|pymt|pmt|bill)|(?:payment|bayaran|pymt)(?: (?:to|for|of))?(?: (?:credit|kad))? ?(?:card|kredit)|信用卡.{0,3}还款|还款/;
const TOP_UP = /reload|top ?-?up|tambah nilai|cash ?in|充值|加值/;
const OWN_POCKET = /go ?\+|gopocket|money packet/; // inside the e-wallet

/**
 * The other one of the user's wallets, when a row only moved money there or from there: its id,
 * or null. Money taken out at an ATM is in the pocket, a paid card bill was spent before.
 */
export function otherWallet({ said, type }, { walletId, wallets, transfers }) {
  const own = wallets.find((w) => w.id === walletId);
  if (!own) return null;
  const text = searchable(said);
  const others = wallets.filter((w) => w.id !== walletId);
  const only = (kind) => {
    const list = others.filter((w) => w.kind === kind);
    if (list.length < 2) return list[0]?.id ?? null;
    return walletsIn(text, list.map((w) => ({ ...w, name: searchable(w.name) }))).sort((a, b) => b.level - a.level)[0]?.id ?? null;
  };
  const usual = () => likelyEnds({ to: walletId }, wallets, transfers).from ?? null; // where its money comes from

  if (type === "expense") {
    if (own.kind !== "cash" && CASH.test(text)) return only("cash");
    if (own.kind !== "card" && CARD_PAID.test(text)) return only("card");
    const named = walletsIn(text, others.filter((w) => w.kind === "ewallet").map((w) => ({ ...w, name: searchable(w.name) }))).find((hit) => hit.level === 3);
    return named && (TOP_UP.test(text) || /wallet|pay\b|\btng|touch/.test(text)) ? named.id : null;
  }
  if (CAME_BACK.test(text) || OWN_POCKET.test(text)) return null;
  if (own.kind === "card") return /payment|pymt|bayaran|thank you|还款/.test(text) ? usual() : null;
  if (own.kind === "ewallet") return TOP_UP.test(text) ? usual() : null;
  return CASH_IN.test(text) ? only("cash") : null;
}

/** The wallet a statement is most likely of: one that it names, else one of its kind, else the one used `last`. */
export function walletOfStatement({ head }, { wallets, last }) {
  const text = searchable(head);
  const named = walletsIn(text, wallets.map((w) => ({ ...w, name: searchable(w.name) }))).sort((a, b) => b.level - a.level || a.start - b.start)[0];
  if (named?.level === 3) return named.id;
  const kind = /credit card|kad kredit|信用卡/.test(text) ? "card" : /e-?wallet|电子钱包/.test(text) ? "ewallet" : null;
  const ofKind = kind && wallets.find((w) => w.kind === kind);
  return ofKind?.id ?? (named?.level === 2 ? named.id : null) ?? wallets.find((w) => w.id === last)?.id ?? wallets.find((w) => w.kind === "bank")?.id ?? wallets[0]?.id ?? "";
}
