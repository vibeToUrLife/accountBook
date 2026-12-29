// The wallets in a chat message: what a record was paid with ("kopi 3.50 tng"), money moved
// from one to another ("转 50 到 TNG") and which one a question is about. Pure functions for
// js/assistant-parser.js, which hands over the text and the names in small letters.
import { HAN, findWord, knownWords } from "./assistant-words.js?v=4";

const blank = (text) => " ".repeat(text.length);
const word = (words) => `(?:^|[^a-z])(?:${words})(?![a-z])`;

// ── Their names ─────────────────────────────────────────────────────────────

// What people call the wallets of a kind. The `weak` words mean other things too ("birthday
// card 10"), so they need a "by" or a 用 beside them.
const KIND_WORDS = {
  cash: { strong: ["cash", "tunai", "现金", "现钱"], weak: [] },
  bank: { strong: ["bank account", "debit card", "银行户口", "银行卡"], weak: ["bank", "debit", "银行", "户口"] },
  card: { strong: ["credit card", "信用卡", "刷卡"], weak: ["card", "cc", "卡"] },
  ewallet: { strong: ["e wallet", "电子钱包"], weak: [] },
};
const TNG = ["tng", "touch n go", "touch 'n go", "touch and go", "touch & go", "t&g"];
const WEAK = new Set(Object.values(KIND_WORDS).flatMap((k) => k.weak));
const isKind = (word) => WEAK.has(word) || Object.values(KIND_WORDS).some((k) => k.strong.includes(word));
// These say nothing in part of a name: "Public Bank Savings" is Public, but not Bank.
const GENERIC = new Set("my our the an of for and or with from to in on at by is it new old big small main extra spare bank card account acc acct credit debit wallet ewallet cash money fund funds pay go touch app online personal islamic daily monthly emergency kid kids baby office company business shop jan feb mar apr may jun jul aug sep oct nov dec 银行 信用卡 户口 账户 帐户 现金 钱包 电子钱包 我的 家用 公司".split(" "));
// These do, if there is only one wallet with them: "from savings to current".
const KIND_OF_ACCOUNT = new Set(["savings", "saving", "current", "joint", "储蓄", "往来"]);

/** The wallets as walletsIn() takes them. `searched` turns a name into what is searched for: small letters. */
export const asSearched = (wallets, searched) => wallets.map(({ id, kind, name }) => {
  const spaced = String(name || "").replace(/(\p{Ll})(\p{Lu}\p{Ll})/gu, "$1 $2"); // "GrabPay" is written "grab pay", too
  return { id, kind, name: searched(String(name || "")), spaced: searched(spaced) };
});

/** Whether a name is what people buy, or where: with "Grab Pay" there, "grab 15" is still a ride. */
const isThing = (name) => knownWords(name).some((w) => w.level > 1 && w.length === name.length);

/**
 * The words that mean a wallet, the longest first: [{ word, level, wallets }]. `level` 3: its
 * name; 2: part of it, or its kind; 1: a weak word. What fits several has all of them.
 */
function namesOf(wallets) {
  const found = new Map();
  const add = (word, wallet, level) => {
    const other = found.get(word);
    if (!other || level > other.level) found.set(word, { word, level, wallets: [wallet] });
    else if (level === other.level && !other.wallets.includes(wallet)) other.wallets.push(wallet);
  };
  for (const wallet of wallets) {
    const [name, spaced] = [wallet.name, wallet.spaced].map((n) => n.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").replace(/\s+/g, " "));
    const isTng = TNG.some((word) => findWord(name, word));
    if (name.length > 1 && /\p{L}/u.test(name)) add(spaced, wallet, WEAK.has(name) ? 1 : isThing(name) && !isTng ? 2 : 3);
    if (isTng) for (const word of TNG) add(word, wallet, 3);
    for (const [part] of name.matchAll(/[\u3400-\u9fff]+|[^\u3400-\u9fff\s/&|()（）,，·-]+/g)) {
      const short = part.replace(/(.{2})(?:银行|信用卡|户口|[账帐]户|钱包)$/, "$1"); // 丰隆银行 is called 丰隆
      if (short === name || short.length <= (HAN.test(short) ? 1 : 2) || !/\p{L}/u.test(short) || isThing(short)) continue;
      if (KIND_OF_ACCOUNT.has(short)) add(short, wallet, 1);
      else if (!GENERIC.has(short)) add(short, wallet, 2);
    }
    for (const word of KIND_WORDS[wallet.kind]?.strong ?? []) add(word, wallet, 2);
    for (const word of KIND_WORDS[wallet.kind]?.weak ?? []) add(word, wallet, 1);
  }
  return [...found.values()].sort((a, b) => b.word.length - a.word.length);
}

// "tng ewallet", "maybank户口", "maybank savings account", "tng qr": says no more than the name before it.
const TAIL = /^(?:\s*(?:(?:e[\s-]?wallet|wallet|savings?|current|account|acct?|a\/c|card|bank|app|(?:duitnow\s)?qr(?:\s(?:pay|code))?)(?![a-z])|电子钱包|钱包|[账帐]户|户口|银行|卡(?![路通])))+/;
// "mum's tng", "他的tng" isn't the user's own; "it's cash" is.
const SOMEBODYS = /(?:^|[^a-z])(?:(?!(?:it|that|what|here|there|today|yesterday|let)'s)[a-z]+'s|his|her|their|your)\s+$|(?:[妈爸爹娘哥姐弟妹嫂婆爷奶叔姨舅姑伯友他她你们人家]|老[公板])的\s*$/;

/** Where wallets are named in `s`, in order: [{ start, end, word, level, wallets }]. `wallets`: which it can be, most often one. */
export function walletsIn(s, wallets) {
  const found = [];
  let left = s;
  for (const name of namesOf(wallets)) {
    for (let hit; (hit = findWord(left, name.word));) {
      const [start, end] = [hit.at, hit.at + hit.length];
      left = left.slice(0, start) + " ".repeat(hit.length) + left.slice(end);
      if (!SOMEBODYS.test(s.slice(0, start))) found.push({ ...name, start, end });
    }
  }
  const all = [];
  for (const n of found.sort((a, b) => a.start - b.start)) {
    const before = all[all.length - 1];
    if (before && !s.slice(before.end, n.start).trim()) { // "visa card" is one, "tng card" too: the card of TNG
      const both = before.wallets.filter((w) => n.wallets.includes(w));
      if (both.length || (n.level === 1 && before.level > 1)) {
        Object.assign(before, { end: n.end, level: Math.max(before.level, n.level), wallets: both.length ? both : before.wallets });
        continue;
      }
    }
    all.push(n);
  }
  for (const n of all) if (n.level > 1) n.end += TAIL.exec(s.slice(n.end))?.[0].length ?? 0;
  return all;
}

// Banks, e-wallets and cards by what people call them, whether they are among their wallets or not.
const BANKS = ["maybank|马来亚银行", "cimb|联昌", "public bank|pbb|大众银行", "rhb|兴业银行", "hong leong|hlb|丰隆", "ambank|大马银行", "uob|大华银行", "ocbc|华侨银行", "hsbc|汇丰", "standard chartered|渣打", "bank islam", "bank rakyat", "bank muamalat", "bsn", "affin", "alliance bank", "agrobank", "citibank", "gxbank|gx bank", "aeon bank"];
const EWALLETS = [TNG.join("|"), "grabpay|grab pay", "boost", "bigpay|big pay", "shopeepay|shopee pay", "setel", "alipay|支付宝", "wechat pay|微信"];
const CARDS = ["visa", "mastercard|master card", "amex|american express"];
const PROVIDERS = [["bank", BANKS], ["ewallet", EWALLETS], ["card", CARDS]].flatMap(([kind, list]) => list.map((names) => ({ kind, names: names.split("|") })));

/** Whether a word is the name of a bank, a card or an e-wallet, and not just part of what a wallet is called. */
export const isBrand = (word) => PROVIDERS.some(({ names }) => names.includes(word));

const overlap = (a, b) => a.start < b.end && b.start < a.end;
const isProvider = ({ names }, wallet) => names.some((name) => findWord(wallet.name, name) || findWord(wallet.spaced, name) || (name === "grab pay" && findWord(wallet.name, "grab")));

/**
 * The wallets in `s` that go by another name than the user's own do, or that they don't have:
 * [{ start, end, level, wallets }]. `wallets`: which it can only be ("pbb" is Public Bank, and
 * the bank "My account" can be any), else one that is `missing`. `own`: what walletsIn() found.
 */
function strangersIn(s, own, wallets) {
  const kinds = Object.entries(KIND_WORDS).filter(([kind]) => !wallets.some((w) => w.kind === kind)).map(([kind, { strong }]) => ({ kind, names: strong }));
  const found = [];
  for (const provider of [...PROVIDERS, ...kinds]) {
    const { kind, names } = provider;
    for (const name of names) {
      let left = s;
      for (let hit; (hit = findWord(left, name));) {
        const n = { start: hit.at, end: hit.at + hit.length, word: name, level: 3 };
        left = left.slice(0, n.start) + blank(name).padEnd(hit.length) + left.slice(n.end);
        // Theirs already, unless that is only the 银行 in 大众银行
        if (SOMEBODYS.test(s.slice(0, n.start)) || [...own.filter((o) => !isKind(o.word)), ...found].some((o) => overlap(o, n))) continue;
        n.end += TAIL.exec(s.slice(n.end))?.[0].length ?? 0;
        const ofKind = wallets.filter((w) => w.kind === kind);
        const same = ofKind.filter((w) => isProvider(provider, w));
        const any = ofKind.filter((w) => !PROVIDERS.some((other) => other.kind === kind && isProvider(other, w)));
        found.push({ ...n, wallets: same.length ? same : any.length ? any : [{ kind, missing: true }] });
      }
    }
  }
  return found;
}

// ── What it was paid with ───────────────────────────────────────────────────

const PAID_BY = /(?:(^|[^a-z])(?:(?:all|both|paid|pay)\s+)*(?:by|with|via|using|used?|from|thru|through|on|in|into|to|all|both|it's)(?:\s+(?:my|the))?|(?:都是?|全部?)?(?:用了?|刷了?|从|以|拿|[存放汇转打]?[到进入]|存|[通透经]过)|都是?|全部?)\s*$/;
const PAID = /^\s*(?:(?:付[款了]?|支付|刷了?|扣[款掉]?|出钱)的?|里面?)/;

/** The range of a wallet's name with the words that say it was paid with; null without any. */
export function paidWith(s, { word, start, end }) {
  const before = PAID_BY.exec(s.slice(0, start));
  const after = PAID.exec(s.slice(end));
  if (!before && !after && word !== "刷卡") return null;
  return { start: before ? before.index + (before[1]?.length ?? 0) : start, end: end + (after?.[0].length ?? 0) };
}

/** Whether there is nothing but "from", "to" or 用 between an amount and a wallet's name. */
export const goesWith = (between) => !/[\p{L}\p{N}]/u.test(between.replace(/(?:^|[^a-z])(?:from|(?:in)?to|by|with|via|using|on|my|the)(?![a-z])|[从由自到去进入用]/g, " "));

/** "maybank loan 500", "TNG 充值 50": the name says what it was for, not what it was paid with. */
export const isAboutWallet = (s, { end }) =>
  /^\s*(?:(?:car |home |house |personal )?(?:loan|mortgage|bill|statement|fees?|charges?|interest|annual|reload|top|deposit|transfer|application|appointment|renewal|extension|photos?|vouchers?|gift)(?![a-z])|[车房]?贷|账单|帐单|年费|利息|手续费|还款|充值|加值|转账)/.test(s.slice(end));

// ── Money moved from one to another ─────────────────────────────────────────

const PAID_IN = `${word("bank(?:ed|ing)?[\\s-]?in")}`; // how Malaysians say it, and no name of a bank
const TAKEN_OUT = /withdr[ae]w|(?:^|[^a-z])dr[ae]wn?(?![a-z])|提[款现]|取[款现钱]|领钱|按了?钱|按了?(?=\s?\d)/; // 按钱: from a machine

// What is done with the money: the kind of wallet that `gets` it, and the kinds it comes `from`,
// the likeliest first.
const TOP_UP = { is: new RegExp(`reload|refill|top(?:ped|ping)?[\\s-]?up|充|[加增储]值|${word("load(?:ed)?")}`), gets: "ewallet", from: ["bank", "cash", "card"] };
const DEPOSIT = { is: new RegExp(`deposit|存|${PAID_IN}`), gets: "bank", from: ["cash"] };
const NOT_DEPOSITED = /[储寄内生保库留余封仓贮]存|存[储货包放车折档单]/g; // 储存盒, 内存条
const WITHDRAW = { is: new RegExp(`${TAKEN_OUT.source}|${word("cash(?:ed|ing)?[\\s-]?out|atm|t(?:ake|ook|aken|aking) out|pull(?:ed)? out")}|[取提领]|拿(?![去到给])`), gets: "cash", from: ["bank"] };
const PAY = { is: new RegExp(`${word("(?:re)?pay(?:ment|ing)?|(?:re)?paid|settled?|clear(?:ed)?|bill")}|[还付缴清交]|账单|帐单`), gets: "card", from: ["bank", "cash", "ewallet"] };
const MOVE = { is: new RegExp(`transfer|${word("tr?f|tfr|mov(?:ed?|ing)|shift(?:ed)?|sen[dt]")}|[转汇拨换]|-?>|→`), from: ["bank", "cash", "ewallet", "card"] };
const NOTHING = { is: /^/, from: MOVE.from }; // "50 to tng", "放50进tng"
const VERBS = [TOP_UP, DEPOSIT, WITHDRAW, PAY, MOVE, NOTHING];

const A_DEPOSIT = new RegExp(word("deposits?"));
const FIXED_DEPOSIT = new RegExp(`${word("fixed deposits?")}|定期|定存`); // no wallet here
const PAYS = new RegExp(word("pa(?:y|id|ying)"));
const REPAY = new RegExp(`${word("repay(?:ment|ing)?|repaid|settled?|clear(?:ed)?|pa(?:y|id) (?:back|off)")}|[还清]`); // a card's bill, whatever the order
const CARD_BILL = /^\s*(?:(?:bill|statement|payment|repayment|balance)(?![a-z])|账单|帐单|还款|欠款)/;
const FEE = new RegExp(`${word("fees?|charges?|tax|[sg]st|commission|interest")}|手续费|服务费|年费|利息|税`);

const MY = "(?:\\s*(?:my|the|own|我的?|自己的?)(?![a-z]))*\\s*$";
const INTO = new RegExp(`(?:(?:^|[^a-z])(?:on|in)?to|-?>|→|[到去进入至给往过])${MY}`);
const IN = new RegExp(`(?:^|[^a-z])in${MY}`); // "put 50 in tng", but "deposit 50 in cash"
const OUT_OF = new RegExp(`(?:(?:^|[^a-z])(?:from|frm|out of|with|by|via|using|used?|thru|through|on)|[从由自用刷拿以]|[通透经]过)${MY}`);

// What such a message may say besides. Any other word is a note ("transfer 50 to tng for
// parking"), or it is about something else: "transfer 50 to Ali", "lunch 50 paid credit card".
const BESIDES = /(^|[^a-z])(?:transfer(?:red|ring|s)?|tr?f|tfr|mov(?:ed?|ing)|shift(?:ed)?|sen[dt]|put|add(?:ed)?|load(?:ed)?|top(?:ped|ping)?[\s-]?up|refill(?:ed)?|reload(?:ed|ing)?|(?:with)?dr(?:awal|awn?|ew)|cash(?:ed|ing)?|bank(?:ed|ing)?|took|taken?|pull(?:ed)?|got|get|go(?:ing)?|went|chang(?:ed?|ing)|exchanged?|convert(?:ed)?|sav(?:ed?|ings?)|funds?|budget|atm|machine|deposit(?:ed)?|(?:re)?pay(?:ment|ing)?|(?:re)?paid|settled?|clear(?:ed)?|bill|statement|balance|off|out|of|back|up|from|frm|(?:on|in)?to|in|on|at|with|by|via|using|used?|thru|through|for|and|my|own|the|an?|some|this|it|money|duit|wang|amount|rm|ringgit|myr|i(?:'ve|'m)?|me|we|just|now|already|again|also|then|another|extra|more|please|pls|plz|kindly|help|can|you|want|need|okay|ok|thank(?:s| you)?|tq|thx|auto|online|instant|monthly|weekly|daily|duitnow|giro|ibg|fpx|account|acct?|e[\s-]?wallet|wallet|card|debit|credit|app|morning|afternoon|evening|night|noon|(?:last|next|every|each)\s(?:month|week|year)|months?|weeks?|weekends?|years?|coins?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![a-z])/g;
const BESIDES_HAN = /转账|转帐|充值|[加增储]值|[提取]款机|提款|提现|取[款现钱]|领钱|按了?(?=钱|\s|$)|存[款钱]|还[款钱]|汇款|账单|帐单|欠款|余额|里[面头]?|出来|进去|[那这][边里]|一下|帮我|麻烦你?|请|[谢多]谢|刚[刚才]?|现在|已经|早上|今早|上午|中午|下午|傍晚|晚上|今晚|自动|(?:这|上|下|每|本)个?(?:月|周|星期|礼拜)|每天|[今去]年|硬币|零钱|[网线]上|自己|银行|户口|[账帐]户|电子钱包|钱包|[我的了又再先来要想把将从由自用以到去至往进入给帮在出过转充换提取领拿存放加汇拨打还缴付交清笔钱块元卡]/g;
const besides = (text) => text.replace(BESIDES_HAN, blank).replace(BESIDES, (all, lead) => lead + blank(all.slice(lead.length)));

// "for genting": what it is for, and nobody's name.
const NO_NAME = new RegExp(word("trips?|travel(?:ling)?|holidays?|work|office|school|class|kampung|genting|penang|langkawi|mel?aka|malacca|ipoh|jb|johor|kl|klia|singapore|cameron|highway|later|use|usage|future|emergency|next|tomorrow|cny|raya|deepavali|christmas"));
/** Whether words that say who or what are a person: known to be, or not known at all ("ali"). */
const isSomebody = (words) => /\p{L}/u.test(words) && !NO_NAME.test(words) && !knownWords(words).some((w) => w.level > 1 && w.group !== "family");

const FOR = /(?:^|[^a-z])(?:for|help(?:ed|ing)?)\s+(?:(?:my|the|a)\s+)*$|[给帮替为]\s*(?:我的?\s*)?$/;
const CHEQUE = /(?:^|[^a-z])che(?:que|ck)s?(?![a-z])|支票/; // somebody paid with it

/** Whether words say that money was moved: "withdraw", 充值. */
export const isMoving = (s) => [TOP_UP, DEPOSIT, WITHDRAW, MOVE].some((verb) => verb.is.test(s.replace(NOT_DEPOSITED, blank)));

/** `s` without "bank in" and "cash back", which name no wallet. */
export const withoutPaidIn = (s) => s.replace(new RegExp(`${PAID_IN}|${word("cash back")}`, "g"), blank);

/**
 * Between which wallets money was moved, if that is what one `record` of a message is about:
 * { from, to, note }, lists of the wallets it can be, the likeliest first. An end is null if it
 * isn't one of the user's ("ali transfer 50 to my tng"), and `note` is where something else is
 * said. { missing: true } if there is no wallet it could come from, or none of the name it is
 * said to come from. { theirs } if it was put into somebody else's ("reload tng 50 for mum"):
 * the names that are not the user's wallet then. Null if the message is about something else.
 * `named` are the wallets in the record, `rest` is `s` without them, the amounts and the
 * dates, and `isIncome` whether the words say that it was earned.
 */
export function movedBetween(s, record, { named: own, rest: unnamed, wallets, isIncome }) {
  const has = (n, kind) => n.wallets.some((w) => w.kind === kind);
  const said = s.slice(record.start, record.end).replace(NOT_DEPOSITED, blank);
  const strangers = strangersIn(s, own, wallets).filter((n) => n.start >= record.start && n.end <= record.end);
  const named = [];
  const all = [...own.filter((o) => !strangers.some((n) => overlap(o, n))), ...strangers].sort((a, b) => a.start - b.start);
  for (const n of all) {
    // "from cimb to maybank visa": a card of Maybank, but "maybank visa 500" is paid from the one for the other.
    const bank = named[named.length - 1];
    const isOne = bank && !s.slice(bank.end, n.start).trim() && has(bank, "bank") && has(n, "card") && (all.length > 2 || bank.wallets[0].missing);
    if (isOne) named.pop();
    named.push(isOne ? { ...n, start: bank.start } : n);
  }
  const rest = strangers.reduce((text, n) => text.slice(0, n.start) + blank(s.slice(n.start, n.end)) + text.slice(n.end), unnamed);
  const other = besides(rest.slice(record.start, record.end));
  if (FEE.test(other)) return null;
  const at = other.search(/[\p{L}\p{N}]/u);
  const note = at < 0 ? null : { start: record.start + at, end: record.start + other.search(/[\p{L}\p{N}][^\p{L}\p{N}]*$/u) + 1 };

  const verb = VERBS.find(({ is }) => is.test(said));
  const verbAt = said.search(verb.is);
  const isKnown = (fits) => knownWords(other.slice(0, Math.max(0, verbAt))).some(fits);
  // "rental deposit 500 maybank" and "pay deposit 500" are what was paid, "deposit 500 to maybank" and "mum deposit 500" are not.
  const isPaid = A_DEPOSIT.test(said) && (PAYS.test(said) || (note && at < verbAt && !isKnown((w) => w.group === "family")));
  if (FIXED_DEPOSIT.test(said) || (isPaid && !named.some((n) => INTO.test(s.slice(record.start, n.start))))) return null;
  const lead = note && s.slice(record.start, note.start);
  const forMe = /[给帮替]\s?我(?!的?[妈爸家])|(?:^|[^a-z])for me(?![a-z])/.test(said) || own.some((n) => /(?:^|[^a-z])my\s+$/.test(s.slice(record.start, n.start)));
  // "ali transfer 50", "mum bank in 200", "transfer 50 from ali", but not "lunch money transfer 50"
  const bySomebody = note && !FOR.test(lead) && (verb === MOVE || verb === DEPOSIT || (verb === TOP_UP && forMe)) && (CHEQUE.test(other)
    || (at < verbAt ? isSomebody(other.slice(0, verbAt)) : /(?:^|[^a-z])from\s+$|[从由]\s*$/.test(lead)));

  const ofKinds = (kinds, list) => kinds.flatMap((kind) => list.filter((w) => w.kind === kind));
  const before = (n) => s.slice(record.start, n.start);
  const rightAfter = (n, { is }) => new RegExp(`(?:${is.source})[a-z]*${MY}`).test(before(n));
  const isLast = (n) => record.amount.end <= n.start; // "reload 50 visa"
  const roleOf = (n) => {
    if (OUT_OF.test(before(n)) || (PAID.test(s.slice(n.end, record.end)) && !/^\s*里/.test(s.slice(n.end)))) return "from";
    return INTO.test(before(n)) || (IN.test(before(n)) && !has(n, "cash")) ? "to" : "";
  };

  // "reload tng 50 for mum", "mum topup tng 50", 帮妈妈充tng 50, 给孩子存200
  const isTheirs = note && isSomebody(other) && (verb === TOP_UP
    ? FOR.test(lead) || (at < verbAt && !forMe && (isKnown((w) => w.group === "family") || own.some((n) => rightAfter(n, TOP_UP))))
    : verb === DEPOSIT && FOR.test(lead) && !own.some((n) => roleOf(n) === "to"));
  if (isTheirs) return { theirs: own.filter((n) => verb === TOP_UP && has(n, "ewallet") && roleOf(n) !== "from") };

  /** Which end the only wallet named is, or "" if this is no move. */
  function endOf(n) {
    const role = roleOf(n);
    if (verb === TOP_UP) {
      if (role === "from") return has(n, "ewallet") ? "" : role; // the phone's, paid with it
      return role || (has(n, "ewallet") || !(has(n, "cash") || isLast(n)) ? "to" : "from");
    }
    if (verb === DEPOSIT) return has(n, "cash") ? "from" : role === "from" || (has(n, "card") && !role) ? "" : "to"; // or a hotel's
    if (verb === WITHDRAW) return has(n, "cash") && role !== "from" ? "to" : n.start < record.start + verbAt ? "from" : role || "from"; // 去银行取200
    if (role) return role === "to" ? role : "";
    if (verb === PAY) return has(n, "card") && (CARD_BILL.test(s.slice(n.end, record.end)) || REPAY.test(said) || !isLast(n) || rightAfter(n, PAY)) ? "to" : "";
    return verb === MOVE && !has(n, "cash") && !has(n, "bank") && rightAfter(n, MOVE) ? "to" : "";
  }

  const ends = named.length > 2 ? named.filter(roleOf) : named; // "transfer 50 cash from maybank to tng"
  let from, to;
  if (ends.length === 2) {
    const [a, b] = ends;
    const [roleA, roleB] = ends.map(roleOf);
    const [getsA, getsB] = ends.map((n) => has(n, verb.gets));
    if ((roleB === "from" && roleA !== "from") || (roleA === "to" && roleB !== "to")) [from, to] = [b, a];
    else if (roleA === "from" || roleB === "to") [from, to] = [a, b];
    else if (getsA !== getsB) [from, to] = getsA ? [b, a] : [a, b];
    // "maybank tng 50" can only mean that, but in "grab 15 cash" Grab isn't one
    else if (verb === MOVE || (a.level > 2 && b.level > 2 && !/[\p{L}\p{N}]/u.test(rest.slice(record.start, record.end)))) [from, to] = [a, b];
    else return null;
  } else if (ends.length === 1) {
    const end = endOf(ends[0]);
    if (!end) return null;
    if (end === "to") [to] = ends;
    else [from] = ends;
  } else if (ends.length || !(TAKEN_OUT.test(said) || new RegExp(`${PAID_IN}|存|atm|[取提领]`).test(said))) {
    return null;
  }

  if (note) {
    // Is it sure where the money went? "reload tng 50 at petronas", not "reload hotlink 10 tng"
    const between = to && other.slice(Math.max(0, verbAt), Math.max(0, to.start - record.start)).trim();
    const isPlace = /(?:^|[^a-z])(?:at|for|near)\s+$|[在@]\s*$/.test(lead);
    const isSure = bySomebody && !from ? to || verb === DEPOSIT // "mum bank in 200"
      : verb === WITHDRAW ? TAKEN_OUT.test(said) && !!named.length
      : !to ? false
      : verb === TOP_UP ? isPlace || roleOf(to) === "to" || rightAfter(to, TOP_UP)
      : (verb === MOVE && roleOf(to) === "to") || (verb === DEPOSIT && (roleOf(to) === "to" || !between));
    if (!isSure || (isIncome && ends.length < 2)) return null;
  }
  if (isIncome && ends.length < 2 && !HAN.test(said)) return null; // "got paid 500 to maybank", but 给我转50到tng asks for it

  const others = (n) => wallets.filter((w) => !n || n.wallets.length > 1 || n.wallets[0] !== w);
  const prefer = (list) => (verb.gets && list.some((w) => w.kind === verb.gets) ? ofKinds([verb.gets], list) : list);
  let [out, into] = [from?.wallets, to && prefer(to.wallets)];
  if (!into) into = ofKinds(verb === WITHDRAW && from && has(from, "ewallet") ? ["bank", "cash"] : [verb.gets], others(from));
  const isThere = (list) => list.length > 0 && !list.some((w) => w.missing);
  if (bySomebody && !from) return { from: null, to: isThere(into) ? into : null, note };
  if (!out) out = ofKinds(verb === WITHDRAW && !into.some((w) => w.kind === "cash") && to ? ["ewallet", "bank", "cash"] : verb.from, others(to));
  if (into.length === 1) out = out.filter((w) => w !== into[0]);
  if (out.length === 1) into = into.filter((w) => w !== out[0]);
  if (!isThere(into)) return verb === WITHDRAW && isThere(out) ? { from: out, to: null, note } : null;
  return isThere(out) ? { from: out, to: into, note } : { missing: true, to: from ? null : into };
}

/**
 * What a question asks about money that was moved ("how much did I reload TNG this month"):
 * { from, to }, lists of wallets, either undefined if any will do. Null if it asks for
 * something else. `rest` is the question without the wallets `named`, the time and "how much".
 */
export function askedMoves(s, { named, rest, wallets }) {
  const isCard = named.some((n) => n.wallets.some((w) => w.kind === "card"));
  if (!isMoving(s) && !(isCard && PAY.is.test(s))) return null;
  if (/\p{L}/u.test(besides(rest).replace(/多少|几多/g, ""))) return null; // to Ali, for parking
  if (named.length === 1 && MOVE.is.test(s) && OUT_OF.test(s.slice(0, named[0].start))) return { from: named[0].wallets };
  const move = movedBetween(s, { start: 0, end: s.length, amount: { end: 0 } }, { named, rest, wallets, isIncome: false });
  if (!move?.to) return null;
  const isNamed = move.from?.some((w) => named.some((n) => n.wallets.includes(w)));
  return { from: isNamed ? move.from : undefined, to: move.to };
}

// ── How much is owed, and how much is left ──────────────────────────────────

const OWED = /欠|债|(?:^|[^a-z])(?:ow(?:ed?s?|ing)|debts?)(?![a-z])/;
const OWED_TO_ME = /欠(?:了|着)?我|(?:^|[^a-z])(?:ow(?:es?|ed|ing) (?:to )?me|am i (?:still )?owed|i'm owed)(?![a-z])/;
const ABOUT_OWED = /(^|[^a-z])(?:ow(?:ed?s?|ing)|debts?|loans?|who(?:m|ever)?|every(?:one|body)|any(?:one|body)|some(?:one|body)|people|persons?|others?|friends?|else|still|yet|am|there|open|outstanding|unpaid|unsettled|amount|sum|credit|cards?|back|they|them|he|she|him|her|most|least|biggest|largest|names?)(?![a-z])/g;
const ABOUT_OWED_HAN = /欠[款债钱]?|债务?|谁|别人|大家|人家|朋友|哪[些个]|哪几个|几个|什么人|有没有|没有|有|所有|全部|最[多少]|多少|人|还(?:没|未)?|一共|总共|现在|目前|钱|吗|[着给了的]/g;

/** What a question about money owed asks: { toMe }, or null if it is about something else. */
export const asksWhatIsOwed = (s) => (OWED.test(s) ? { toMe: OWED_TO_ME.test(s) } : null);

/** `s` with the words for that blanked out: what is left says who. */
export const withoutOwed = (s) => s.replace(ABOUT_OWED, (all, lead) => lead + blank(all.slice(lead.length))).replace(ABOUT_OWED_HAN, blank);

const LEFT = /剩|余额|结余|还有|有多少|欠|(?:^|[^a-z])(?:left|remain(?:s|ing)?|balance|owed?|have|has|got)(?![a-z])/;
const LEFT_IN_ALL = /剩|余额|结余|有多少钱|(?:^|[^a-z])(?:i (?:still )?(?:have|got)|(?:in|on) hand)(?![a-z])|(?:^|[^a-z])(?:left|remain(?:s|ing)?|balance)(?![a-z])|(?:do|have) i (?:have|got)(?![a-z])|钱包|(?:^|[^a-z])wallets?(?![a-z])/;
const SPENT = /花|支出|开销|开支|消费|用|付|买|刷|(?:^|[^a-z])(?:spen[dt]|spending|expenses?|pay|paid|buy|bought|used?|cost)(?![a-z])/;

/**
 * Whether a question is about what is in wallets, and not about what was spent. `rest`:
 * without their names; `nothingElse`: it names no time and nothing to add up; `isNow`: the
 * same, or today.
 */
export function asksWhatIsLeft(rest, { named, nothingElse, isNow }) {
  if (SPENT.test(rest)) return false;
  return named ? LEFT.test(rest) || nothingElse : isNow && LEFT_IN_ALL.test(rest);
}
