// The wallets in a chat message: what a record was paid with ("kopi 3.50 tng"), money moved
// from one to another ("转 50 到 TNG") and which one a question is about. Pure functions for
// js/assistant-parser.js, which hands over the text and the names in small letters.
import { HAN, findWord } from "./assistant-words.js?v=3";

// What people call the one wallet they have of a kind. The `weak` words mean other things
// too ("birthday card 10"), so they need a "by" or a 用 beside them.
const KIND_WORDS = {
  cash: { strong: ["cash", "tunai", "现金", "现钱"], weak: [] },
  bank: { strong: ["bank account", "debit card", "银行户口", "银行卡"], weak: ["bank", "debit", "银行", "户口"] },
  card: { strong: ["credit card", "信用卡", "刷卡"], weak: ["card", "cc", "卡"] },
  ewallet: { strong: ["e wallet", "电子钱包"], weak: [] },
};
const TNG = ["tng", "touch n go", "touch 'n go", "touch and go", "touch & go", "t&g"];
const WEAK = new Set(Object.values(KIND_WORDS).flatMap((k) => k.weak));
// These say nothing in part of a name: "Public Bank Savings" is Public, but not Bank.
const GENERIC = new Set("my our the bank card account acc savings saving current credit debit wallet cash money main personal joint islamic 银行 信用卡 户口 账户 帐户 储蓄 现金 钱包 电子钱包 我的".split(" "));

/** The words that mean one wallet, the longest first: [{ word, id, kind, level }]. `level` 3: its name; 2: part of it, or its kind; 1: a weak word. */
function namesOf(wallets) {
  const found = new Map();
  const add = (word, { id, kind }, level) => {
    const other = found.get(word);
    if (!other || level > other.level) found.set(word, { word, id, kind, level });
    else if (level === other.level && level < 3 && other.id !== id) other.id = null; // could be either
  };
  for (const wallet of wallets) {
    const name = wallet.name.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").replace(/\s+/g, " ");
    if (name.length > 1 && /\p{L}/u.test(name)) add(name, wallet, WEAK.has(name) ? 1 : 3);
    if (TNG.some((word) => findWord(name, word))) for (const word of TNG) add(word, wallet, 3);
    for (const [part] of name.matchAll(/[\u3400-\u9fff]+|[^\u3400-\u9fff\s/&|()（）,，·-]+/g)) {
      if (part !== name && part.length > (HAN.test(part) ? 1 : 2) && /\p{L}/u.test(part) && !GENERIC.has(part)) add(part, wallet, 2);
    }
    const words = KIND_WORDS[wallet.kind];
    if (!words || wallets.some((w) => w !== wallet && w.kind === wallet.kind)) continue;
    for (const word of words.strong) add(word, wallet, 2);
    for (const word of words.weak) add(word, wallet, 1);
  }
  return [...found.values()].filter((n) => n.id !== null).sort((a, b) => b.word.length - a.word.length);
}

/** Where wallets are named in `s`, in order: [{ start, end, word, id, kind, level }]. */
export function walletsIn(s, wallets) {
  const found = [];
  let left = s;
  for (const name of namesOf(wallets)) {
    for (let hit; (hit = findWord(left, name.word));) {
      found.push({ ...name, start: hit.at, end: hit.at + hit.length });
      left = left.slice(0, hit.at) + " ".repeat(hit.length) + left.slice(hit.at + hit.length);
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

// ── What it was paid with ───────────────────────────────────────────────────

const PAID_BY = /(?:(^|[^a-z])(?:(?:all|both|paid|pay)\s+)*(?:by|with|via|using|used?|from|thru|through|on|in|into|to|all|both)(?:\s+(?:my|the))?|(?:都是?|全部?)?(?:用了?|刷了?|从|以|拿|到|进|入|存)|都是?|全部?)\s*$/;
const PAID = /^\s*(?:付[款了]?|支付|刷[的了]?|扣[款掉的]?|出钱|里面?)/;

/** The range of a wallet's name with the words that say it was paid with; null without any. */
export function paidWith(s, { word, start, end }) {
  const before = PAID_BY.exec(s.slice(0, start));
  const after = PAID.exec(s.slice(end));
  if (!before && !after && word !== "刷卡") return null;
  return { start: before ? before.index + (before[1]?.length ?? 0) : start, end: end + (after?.[0].length ?? 0) };
}

/** "maybank loan 500", "TNG 充值 50": the name says what it was for, not what it was paid with. */
export const isAboutWallet = (s, { end }) =>
  /^\s*(?:(?:car |home |house |personal )?(?:loan|mortgage|bill|statement|fees?|charges?|interest|annual|reload|top|deposit|transfer)(?![a-z])|[车房]?贷|账单|帐单|年费|利息|手续费|还款|充值|加值|转账)/.test(s.slice(end));

// ── Money moved from one to another ─────────────────────────────────────────

const WITHDRAW = /withdr[ae]w|cash(?:ed)? out|(?:^|[^a-z])atm(?![a-z])|[取提领]/;
const DEPOSIT = /deposit|存/;
const TOP_UP = /reload|top(?:ped)?[\s-]?up|充|加值/;
const PAY_OFF = /(?:^|[^a-z])(?:pay|paid|paying|payment|settled?|clear(?:ed)?|bill)(?![a-z])|[还付缴清]|账单|帐单/;
const MOVE = /transfer|(?:^|[^a-z])mov(?:ed?|ing)(?![a-z])|转|->|→/;
const INTO = /(?:(?:^|[^a-z])(?:in)?to(?:\s+(?:my|the))?|->|→|[到去进入给])\s*$/;
const OUT_OF = /(?:(?:^|[^a-z])(?:from|with|by|via|using|use)(?:\s+(?:my|the))?|[从由自用])\s*$/;
// Every word that such a message may have. With any other it is about something else:
// "transfer 50 to Ali", "lunch 50 paid credit card".
const MOVING = /(?:transfer(?:red|ring)?|mov(?:ed?|ing)|top(?:ped|ping)?[\s-]?up|reload(?:ed|ing)?|withdr(?:awal|aw|ew)|cash(?:ed)?|out|atm|deposit(?:ed)?|pay(?:ment|ing)?|paid|settled?|clear(?:ed)?|bill|off|from|into|to|with|by|via|using|use|for|my|the|some|money|i|me|just|and|in|at|on|took|take|rm)(?![a-z])|转账|转帐|充值|加值|提款|提现|取款|取现|领钱|存款|还款|账单|帐单|欠款|里面?|出来|[转充提取领存还缴付清从自由到去进入出给用我把刚了的钱来]/g;

/**
 * Between which wallets money was moved, if that is all the message is about: { from, to },
 * one of them undefined if it isn't said; else null. `named` are the wallets in `s`, and
 * `rest` is `s` without them, the amount and the dates.
 */
export function movedBetween(s, named, rest, wallets) {
  if (/[\p{L}\p{N}]/u.test(rest.replace(MOVING, " "))) return null;
  const first = (kind) => wallets.find((w) => w.kind === kind)?.id;
  const isInto = (n) => INTO.test(s.slice(0, n.start));
  const isOutOf = (n) => OUT_OF.test(s.slice(0, n.start));
  const [a, b] = named;

  if (named.length === 2 && a.id !== b.id) {
    const there = { from: a.id, to: b.id };
    const back = { from: b.id, to: a.id };
    if (isOutOf(b) || (isInto(a) && !isInto(b))) return back;
    if (isOutOf(a) || isInto(b)) return there;
    const kindIs = (kind) => (a.kind === kind) !== (b.kind === kind) && (a.kind === kind ? back : there); // where that one gets it
    return (WITHDRAW.test(s) && kindIs("cash")) || (TOP_UP.test(s) && kindIs("ewallet")) || (PAY_OFF.test(s) && kindIs("card")) || there;
  }
  if (named.length === 1) {
    if (WITHDRAW.test(s)) return a.kind === "cash" ? { to: a.id } : first("cash") ? { from: a.id, to: first("cash") } : null;
    if (DEPOSIT.test(s)) return a.kind === "cash" ? { from: a.id, to: first("bank") } : { from: first("cash"), to: a.id };
    if (TOP_UP.test(s)) return isOutOf(a) ? (first("ewallet") ? { from: a.id, to: first("ewallet") } : null) : { to: a.id };
    if (a.kind === "card" && PAY_OFF.test(s) && !isOutOf(a)) return { to: a.id };
    return MOVE.test(s) && isInto(a) ? { to: a.id } : null;
  }
  return !named.length && WITHDRAW.test(s) && first("cash") && first("bank") ? { from: first("bank"), to: first("cash") } : null;
}

// ── How much is left ────────────────────────────────────────────────────────

const LEFT = /剩|余额|结余|还有|有多少|欠|(?:^|[^a-z])(?:left|remain(?:s|ing)?|balance|owed?|have|has|got)(?![a-z])/;
const LEFT_IN_ALL = /剩|余额|结余|有多少钱|(?:^|[^a-z])(?:left|remain(?:s|ing)?|balance)(?![a-z])|(?:do|have) i (?:have|got)(?![a-z])|钱包|(?:^|[^a-z])wallets?(?![a-z])/;
const SPENT = /花|支出|开销|开支|消费|用|付|买|刷|(?:^|[^a-z])(?:spen[dt]|spending|expenses?|pay|paid|buy|bought|used?|cost)(?![a-z])/;

/** Whether a question is about what is in wallets, and not about what was spent. `rest`: without their names; `nothingElse`: it names no time and nothing to add up. */
export function asksWhatIsLeft(rest, { named, nothingElse }) {
  if (SPENT.test(rest)) return false;
  return named ? LEFT.test(rest) || nothingElse : nothingElse && LEFT_IN_ALL.test(rest);
}
