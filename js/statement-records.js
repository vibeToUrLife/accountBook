// What becomes of the rows of a statement (js/statement.js): which are in the app already, which
// only moved money between the user's own wallets, and the category of the others. Pure functions.
import { addDays, dateFromISO, dateObjToISO, daysBetween, searchable } from "../utils.js?v=15";
import { HAN, categoryAbout, categoryOfGroup, knownWords, mainWord } from "./assistant-words.js?v=3";
import { asSearched, walletsIn } from "./assistant-wallets.js?v=1";
import { cardIn } from "./statement-ways.js?v=2";
import { likelyEnds } from "./wallets.js?v=2";

const cents = (amount) => Math.round(amount * 100);

// ── Already in the app ──────────────────────────────────────────────────────

/**
 * A short code for each row, the same whenever it comes again, in this file or in another one.
 * It starts with the day: 261031…
 */
export function keysOf(rows) {
  const seen = new Map();
  return rows.map(({ dateISO, type, amount, text }) => {
    const what = [dateISO, type, cents(amount), searchable(text).replace(/[^\p{L}\p{N}]/gu, "")].join("|");
    seen.set(what, (seen.get(what) ?? 0) + 1); // two coffees at the same place on the same day
    return dateISO.slice(2).replaceAll("-", "") + hash(`${what}|${seen.get(what)}`);
  });
}
const dayOf = (key) => `20${key.slice(0, 2)}-${key.slice(2, 4)}-${key.slice(4, 6)}`;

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
// Where only an amount like 10.00 says that it is the same, and the category: in the same wallet, and else.
const DAYS_HERE = 3;
const DAYS_ANYWHERE = 2;

/**
 * The record or the transfer that each row is in already, by the row's place: { tx } or
 * { transfer }. Each stands for one row.
 *
 * What came from a statement has the key of its row there, `bankKey`. So has what was typed and
 * then found in one, `matchKey`, and a transfer, one for the statement of each wallet: `fromKey`
 * and `toKey`. If no row has that key, it belongs to another statement, or this is the same one
 * in another form, as PDF and as CSV: then it is a row of the same amount and day. What is in
 * another wallet doesn't count, unless half of the file is there: it was added to the wrong one.
 *
 * What was only typed is a row of the same amount a few days around. Many things cost 10.00, so
 * then more must fit: a word, or what the row seems to be. In another wallet it was put by
 * mistake, if it is of the same day. `guessOf(row)` is what a row seems to be, as a choice in the
 * window ("c:" and a category's id, "w:" and a wallet's), or "".
 */
export function alreadyThere(rows, { keys, transactions, transfers, wallets, walletId, guessOf = () => "" }) {
  const found = new Map();
  if (!rows.length) return found;
  const [first, end] = [rows[0].dateISO, rows[rows.length - 1].dateISO];
  const [from, to] = [[first, -DAYS], [end, DAYS]].map(([day, days]) => dateObjToISO(addDays(dateFromISO(day), days)));
  const inFile = new Set(keys);
  const known = new Set(wallets.map((w) => w.id));
  const byKey = new Map();
  const alike = new Map(); // type and amount → those that a row of the same may be
  const put = (map, key, one) => (map.has(key) ? map.get(key).push(one) : map.set(key, [one]));
  const add = (type, item, is, key, wallet) => {
    const one = { item, is, key, wallet: known.has(wallet) ? wallet : "" };
    if (key && inFile.has(key)) return put(byKey, key, one);
    const day = key ? dayOf(key) : item.dateISO;
    if (day >= (key ? first : from) && day <= (key ? end : to)) put(alike, `${type}|${cents(item.amount)}`, one);
  };
  for (const tx of transactions) add(tx.type, tx, { tx }, tx.bankKey ?? tx.matchKey, tx.walletId);
  for (const transfer of transfers) {
    add("expense", transfer, { transfer }, transfer.fromKey, transfer.fromId);
    add("revenue", transfer, { transfer }, transfer.toKey, transfer.toId);
  }
  const here = ({ wallet }) => !!walletId && wallet === walletId;
  const elsewhere = ({ wallet }) => !!walletId && !!wallet && wallet !== walletId;

  const taken = new Set();
  const take = (i, { item, is }) => {
    found.set(i, is);
    taken.add(item);
  };
  const others = keys.flatMap((key) => [...new Set((byKey.get(key) ?? []).filter(elsewhere).map(({ wallet }) => wallet))]);
  const wrongOne = (wallet) => others.filter((other) => other === wallet).length * 2 >= rows.length;
  const mistaken = new Set([...new Set(others)].filter(wrongOne));
  keys.forEach((key, i) => {
    const list = (byKey.get(key) ?? []).filter((one) => !taken.has(one.item) && (!elsewhere(one) || mistaken.has(one.wallet)));
    const one = list.find(here) ?? list.find((other) => !elsewhere(other)) ?? list[0];
    if (one) take(i, one);
  });

  const pairs = rows.flatMap((row, i) => (found.has(i) ? [] : (alike.get(`${row.type}|${cents(row.amount)}`) ?? []).flatMap((one) => {
    const { item, is, key } = one;
    const days = Math.abs(daysBetween(row.dateISO, key ? dayOf(key) : item.dateISO));
    if (days > DAYS || (is.transfer && (!walletId || elsewhere(one)))) return []; // one whose wallet was deleted may be of this
    const words = wordsOf(row.said);
    const named = wordsOf(item.note).some((word) => words.includes(word));
    const odd = cents(row.amount) % 100 !== 0;
    const guess = guessOf(row);
    const like = guess ? (is.tx ? guess === `c:${item.categoryId}` : [`w:${item.fromId}`, `w:${item.toId}`].includes(guess)) : null;
    const within = !!is.transfer || (item.dateISO >= first && item.dateISO <= end); // else it may be of a day that isn't in the file
    const isIt = key ? days < 2 && !elsewhere(one) && (here(one) || named)
      : elsewhere(one) ? !days && (named || odd || like)
        : named || !days || (odd ? within || days < 3 : within && like !== false && days <= (here(one) ? DAYS_HERE : DAYS_ANYWHERE));
    // Of several rows, the one that seems to be the same: petrol for 50.00 isn't what went to the
    // e-wallet, unless there is no other of that amount.
    const other = named ? 0 : like ? 0.3 : like == null ? 1 : is.transfer || guess.startsWith("w:") ? 18 : 6;
    return isIt ? [{ i, one, off: days * 4 + (elsewhere(one) ? 20 : here(one) ? 0 : 1) + other }] : [];
  })));
  for (const { i, one } of pairs.sort((a, b) => a.off - b.off)) if (!found.has(i) && !taken.has(one.item)) take(i, one);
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
const COMMON = new Set("payment pymt pmt pay paid purchase transfer trsf trf tfr from to fr debit credit card sale sales duitnow qr ibg ibk ibft giro interbank instant inst rpp inward outward online mobile fpx pos mydebit visa mastercard bank banking sdn bhd berhad my mys malaysia kuala lumpur the and via at ref no fund funds acct account pte ltd inc com www http https".split(" "));

/** The words of a text that tell one shop from another. */
export const wordsOf = (text) => searchable(text).replaceAll("'", "").split(/[^\p{L}\p{N}]+/u).filter((word) => (word.length > 1 || HAN.test(word)) && !COMMON.has(word) && !/^\d+$/.test(word));

/**
 * What the records so far say about shops: a function from the words of a row to the category of
 * the record most like it, { categoryId, length, sure }, or null. `transactions` has the last
 * added first; `length` is that of the words in common. `person`: the row went to somebody. "TAN
 * AH KOW" isn't "TAN AH SENG", as two shops that start alike are.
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
  return (row, { person = false } = {}) => {
    let best = null;
    row.forEach((word, i) => {
      for (const { words, categoryId } of byWord.get(word) ?? []) {
        let same = 1;
        while (same < words.length && words[same] === row[i + same]) same++;
        const whole = same === words.length; // "KFC" is in "KFC SUNWAY"; "KFC KLANG" isn't, but it starts alike
        if (!whole && (i > 0 || (person && same < 3))) continue;
        const score = same * 2 + (whole ? 1 : 0);
        if (!best || score > best.score) best = { categoryId, score, length: words.slice(0, same).join(" ").length, sure: whole || same > 1 };
      }
    });
    return best;
  };
}

const CAME_BACK = /refund|reversal|rebate|cash ?back|退/i;
// Money sent to a person, whose name may be a word for something: Tan Mee Ling, Teh Ah Kow.
const SENT = /\btransfer|\btr(?:ans)?s?f\b|\btfr\b|\bibg\b|\bibft\b|\bgiro\b|duitnow to\b|转[账帐]/;
const AT_SHOP = /\bqr\b|\bpos\b|\bfpx\b|mydebit|\bsale\b|merchant/;
const NAMES_TOO = /\b(?:teh|mee|pau|bun|tea|rice|fish|book|bus|cab|gas|tv|bar|giant|guardian)\b/g;

/** The category of a row: its id, or null when nothing tells. `learned` comes from learnFrom(). */
export function categoryFor({ said, type, category }, { categories, learned }) {
  const named = category && categories.find((c) => searchable(c.name) === searchable(category));
  if (named) return named.id;
  let text = searchable(said);
  const person = SENT.test(text) && !AT_SHOP.test(text);
  if (person) text = text.replace(NAMES_TOO, " ");
  const known = knownWords(text);
  const income = known.filter((w) => w.group === "income");
  const before = learned(wordsOf(said), { person });
  if (type === "revenue" && !CAME_BACK.test(text)) {
    return before?.categoryId ?? (income.length ? categoryOfGroup(categories, "income")?.id : null) ?? null;
  }
  const spent = known.filter((w) => w.group !== "income");
  // "GRAB FOOD" says more than the "grab" of an earlier note does.
  if (before?.sure && !(mainWord(spent)?.length > before.length)) return before.categoryId;
  const about = categoryAbout(spent, categories) ?? (category ? categoryAbout(knownWords(searchable(category)), categories) : null);
  return about?.id ?? before?.categoryId ?? null;
}

const CASH = /cash (?:withdrawal|w\/?d|wdl)|withdrawal (?:from )?(?:atm|cash)|\batm\b.{0,20}\b(?:withdrawal|w\/?d|wdl|cash|tunai)\b|pengeluaran (?:tunai|atm|wang)|\bwdl\b|提现|取现|取款/;
// "ATM SS2" is cash, too. But much else is paid there.
const AT_ATM = /\batm\b(?!.*(?:fee|charge|caj|transfer|trf|ibft|bill|pay|bayar|reload|top ?-?up|card|kad))/;
const CASH_IN = /cash deposit|\bcdm\b|deposit tunai|tunai deposit|存现/;
const CARD_PAID = /(?:credit card|kad kredit|\bcc) ?(?:re)?(?:payment|pymt|pmt|bill)|(?:payment|bayaran|pymt|pmt)(?: (?:to|for|of))? (?:credit card|kad kredit|cc)\b|\b(?:card|visa|master ?card|amex) bill\b|信用卡.{0,3}还款|还款/;
// "Card payment" may be one with the card, at a shop. So nothing else may be said.
const CARD_ONLY = /\b(?:card|visa|master ?card|amex) ?(?:re)?(?:payment|pymt|pmt)\b|\b(?:payment|pymt|pmt) (?:to |for )?(?:card|visa|master ?card|amex)\b/;
const DEBIT_CARD = /debit card|kad debit|mydebit/;
const BANK = /^(?:maybank|maybank2u|m2u|mbb|cimb|clicks|rhb|hlb|hong|leong|pbb|public|ambank|uob|ocbc|hsbc|affin|alliance|bsn|citi|citibank|standard|chartered|scb|aeon|platinum|gold|signature|infinite|classic|world|islamic|bill|amex|master|x+\d*)$/;
const TOP_UP = /reload|top ?-?up|tambah nilai|cash ?in|充值|加值/;
const OWN_POCKET = /go ?\+|gopocket|money packet/; // inside the e-wallet

/** The wallets named in `text`, the surest first: [{ id, level }]. What fits several names none. */
const namedIn = (text, wallets) => walletsIn(text, asSearched(wallets, searchable))
  .filter((n) => n.wallets.length === 1)
  .sort((a, b) => b.level - a.level || a.start - b.start)
  .map((n) => ({ id: n.wallets[0].id, level: n.level }));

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
    return namedIn(text, list)[0]?.id ?? null;
  };
  const usual = () => likelyEnds({ to: [walletId] }, wallets, transfers).from ?? null; // where its money comes from

  if (type === "expense") {
    if (own.kind !== "cash" && (CASH.test(text) || AT_ATM.test(text))) return only("cash");
    const card = CARD_PAID.test(text) || (CARD_ONLY.test(text) && wordsOf(text).every((word) => BANK.test(word)));
    if (own.kind !== "card" && card && !DEBIT_CARD.test(text)) return only("card");
    const named = namedIn(text, others.filter((w) => w.kind === "ewallet")).find((hit) => hit.level === 3);
    return named && (TOP_UP.test(text) || /wallet|pay\b|\btng|touch/.test(text)) ? named.id : null;
  }
  if (CAME_BACK.test(text) || OWN_POCKET.test(text)) return null;
  if (own.kind === "card") return /payment|pymt|bayaran|thank you|还款/.test(text) ? usual() : null;
  if (own.kind === "ewallet") return TOP_UP.test(text) ? usual() : null;
  return CASH_IN.test(text) ? only("cash") : null;
}

const OF_BANK = /savings|simpanan|\bsaver\b|current account|akaun semasa|储蓄|活期/;
const OF_EWALLET = /e-?wallet|电子钱包/;

/**
 * The wallet a statement is most likely of, by what stands above its transactions: one that it
 * names, else one of its kind, else the one used `last`. "" when it seems to be none of them. If
 * there are more accounts in a file, only a name tells the `others` apart.
 */
export function walletOfStatement({ head, others = false }, { wallets: all, last }) {
  const text = searchable(head);
  const wallets = all.filter((w) => w.kind !== "cash"); // nobody writes a statement of that
  const named = (list) => (list.length ? namedIn(text, list)[0] : null) ?? null;
  const oneOf = (list) => (others ? null : list.find((w) => w.id === last) ?? list[0]);
  const card = cardIn(head);
  const kind = card ? "card" : OF_BANK.test(text) ? "bank" : OF_EWALLET.test(text) ? "ewallet" : null;
  const ofKind = wallets.filter((w) => w.kind === kind);
  // That of a card names its bank, whose wallet is another one.
  if (card === 2) return named(ofKind)?.id ?? oneOf(ofKind)?.id ?? "";
  const best = named(wallets);
  if (best?.level === 3) return best.id;
  const known = named(ofKind) ?? oneOf(ofKind) ?? best;
  if (known || others) return known?.id ?? "";
  return (all.find((w) => w.id === last) ?? wallets.find((w) => w.kind === "bank") ?? wallets[0])?.id ?? "";
}
