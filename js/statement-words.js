// The words and the numbers of statements: amounts, dates, and what the columns are called and
// the lines that are no transactions, in English, Malay and Chinese. Pure functions.
import { isRealDate } from "../utils.js?v=15";

export const clean = (text) => String(text ?? "").normalize("NFKC").replace(/[\s\u200b\ufeff]+/g, " ").trim();
export const last = (list) => list[list.length - 1];
const HAN = /[\u3400-\u9fff]/;

// ── Amounts ─────────────────────────────────────────────────────────────────

const CURRENCY = "rm|myr|sgd|usd|eur|gbp|aud|nzd|cad|chf|cny|rmb|hkd|twd|jpy|krw|thb|idr|php|vnd|inr|aed|[$€£¥元]";
const MONEY = new RegExp(`^([-+−–(])?(?:${CURRENCY})?([-+−–])?(\\d{1,3}(?:,\\d{3})+|\\d+)?(\\.\\d{1,2})?(?:${CURRENCY})?\\)?(cr|dr|od|c|d|[-+−–])?$`, "i");

/**
 * An amount as { value, sign }: "1,234.56", "RM12.50", "-12.50", "12.50-", "(12.50)", ".35",
 * "12.50 CR", "12.50 MYR". `sign` is 1 for money in, -1 for money out, 0 when there is no mark.
 */
export function readAmount(text) {
  let s = clean(text).replaceAll(" ", "");
  if (/^\D*\d{1,3}(\.\d{3})*,\d{2}\D*$/.test(s)) s = s.replaceAll(".", "").replace(",", "."); // 1.234,56
  const m = MONEY.exec(s);
  if (!m || (!m[3] && !/^\.\d\d$/.test(m[4] ?? ""))) return null;
  const marks = [m[1], m[2], m[5]].join("").toLowerCase();
  return {
    value: Number((m[3] ?? "0").replaceAll(",", "") + (m[4] ?? "")),
    sign: /[-−–(d]/.test(marks) ? -1 : /[+c]/.test(marks) ? 1 : 0,
  };
}

/** As a PDF prints an amount: with its two decimals. */
export const PRINTED = /^[-+−–(]?(?:rm|myr)?[-+−–]?(?:\d{1,3}(?:,\d{3})+|\d+)?\.\d{2}\)?(?:cr|dr|od|[-+−–])?$/i;

// ── Dates ───────────────────────────────────────────────────────────────────

// English and Malay.
const MONTHS = ["jan(?:uary|uari)?", "feb(?:ruary|ruari)?", "mar(?:ch)?|mac", "apr(?:il)?", "may|mei", "june?", "jul(?:y|ai)?", "aug(?:ust)?|ogos?", "sept?(?:ember)?", "o[ck]t(?:ober)?", "nov(?:ember)?", "dec(?:ember)?|dis(?:ember)?"];
const MONTH = `(${MONTHS.join("|")})(?![a-z])`;
const TH = "(?:st|nd|rd|th)?"; // 1st, 2nd
const monthOf = (name) => MONTHS.findIndex((m) => new RegExp(`^(?:${m})$`, "i").test(name)) + 1;
const DATES = [
  { re: /^(\d{4})\s?[-/.年]\s?(\d{1,2})\s?[-/.月]\s?(\d{1,2})日?(?!\d)/, parts: ([y, m, d]) => ({ y, m, d }) },
  { re: /^(20\d\d)(0[1-9]|1[0-2])([0-2]\d|3[01])(?!\d)/, parts: ([y, m, d]) => ({ y, m, d }) },
  { re: /^([0-2]\d|3[01])(0[1-9]|1[0-2])(20\d\d)(?!\d)/, parts: ([d, m, y]) => ({ y, m, d }) },
  { re: /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/, parts: ([d, , m, y]) => ({ y, m, d, either: true }) },
  { re: new RegExp(`^(\\d{1,2})${TH}[-/. ]?${MONTH}\\.?[-/, ]*(20\\d\\d)(?!\\d)`, "i"), parts: ([d, m, y]) => ({ y, m: monthOf(m), d }) },
  // Two digits may be the year, or how the name of the shop starts: 04 OCT 99 SPEEDMART.
  { re: new RegExp(`^(\\d{1,2})${TH}[-/. ]?${MONTH}\\.?(?:[-/, ]*|[ ,]*['’])(\\d\\d)(?![\\d.,:/])(?! ?${MONTH})`, "i"), parts: ([d, m, y]) => ({ y, m: monthOf(m), d }), short: true },
  { re: new RegExp(`^(\\d{1,2})${TH}[-/. ]?${MONTH}\\.?`, "i"), parts: ([d, m]) => ({ m: monthOf(m), d, named: true }) },
  { re: new RegExp(`^${MONTH}\\.? ?(\\d{1,2})(?!\\d)(?:,? ?(20\\d\\d))?`, "i"), parts: ([m, d, y]) => ({ y, m: monthOf(m), d }) },
  { re: /^(\d{1,2})([-/])(\d{1,2})(?![-/.,\d])/, parts: ([d, , m]) => ({ m, d, either: true }) },
  { re: /^(\d{1,2}) ?月 ?(\d{1,2}) ?日/, parts: ([m, d]) => ({ m, d }) },
  { re: /^([0-2]\d|3[01])(0[1-9]|1[0-2])(\d\d)(?!\d)/, parts: ([d, m, y]) => ({ y, m, d }), packed: true }, // 311026
];
const WEEKDAY = /^\(?(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|isnin|selasa|rabu|khamis|jumaat|sabtu|ahad|(?:星期|周|週)[一二三四五六日天])\.?\)?,?(?= |$)/i;
/** What may stand beside a date or under it. */
export const TIME = /^[T ]?\d{1,2}:\d{2}(:\d{2})?(\.\d+)?( ?[ap]\.?m\.?)?(?![\d:])/i;
export const isClock = (text) => !text.replace(WEEKDAY, "").trim().replace(TIME, "").trim();

/**
 * The date a text starts with: { y, m, d, either, short, packed, named, length }, or null. `y` is null
 * when the year isn't there; `either`: 01/10 may also be the tenth of January; `short`: the year
 * has two digits after the name of a month, which aren't read with `short: false`. Six digits are
 * only read with `packed`: under the name of a column of dates.
 */
export function readDate(text, { short = true, packed = false } = {}) {
  const day = /^[(a-z\u5468\u661f\u9031]/i.test(text) ? WEEKDAY.exec(text)?.[0].length ?? 0 : 0; // "Sat, 31 Oct 2026"
  const from = day ? day + (text[day] === " " ? 1 : 0) : 0;
  const rest = from ? text.slice(from) : text;
  for (const { re, parts, short: two = false, packed: six = false } of DATES) {
    if ((two && !short) || (six && !packed)) continue;
    const found = re.exec(rest);
    if (!found) continue;
    const { y, m, d, either = false, named = false } = parts(found.slice(1));
    const [month, dayOf] = [Number(m), Number(d)];
    if (!month || !dayOf || month > (either ? 31 : 12) || dayOf > 31 || (month > 12 && dayOf > 12)) continue;
    return { y: y ? Number(y) + (y.length === 2 ? 2000 : 0) : null, m: month, d: dayOf, either, short: two, packed: six, named, length: from + found[0].length };
  }
  return null;
}

export const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

const MONTH_ONLY = [
  { re: new RegExp(`^${MONTH}\\.?[-/, ]*(20\\d\\d)(?!\\d)`, "i"), parts: ([m, y]) => ({ y, m: monthOf(m) }) },
  { re: /^(20\d\d)\s?年\s?(\d{1,2})\s?月/, parts: ([y, m]) => ({ y, m }) },
];
/** All the days that a text names with their year. `months`: "October 2026" as well, as the last day of it. */
export function daysIn(text, { months = false } = {}) {
  const days = [];
  const inWord = (c) => /[\da-z]/i.test(c ?? "");
  for (let i = 0; i < text.length; i++) {
    if (!inWord(text[i]) || inWord(text[i - 1])) continue;
    const rest = text.slice(i, i + 24);
    const date = readDate(rest);
    const day = date?.y && iso(date.y, date.m, date.d);
    if (day && isRealDate(day)) days.push(day);
    for (const { re, parts } of months && !day ? MONTH_ONLY : []) {
      const found = re.exec(rest);
      const { y, m } = found ? parts(found.slice(1)) : {};
      const ends = m >= 1 && m <= 12 ? [31, 30, 29, 28].map((d) => iso(y, m, d)).find(isRealDate) : null;
      if (!ends) continue;
      days.push(ends);
      i += found[0].length - 1;
    }
    if (date && (day || !months)) i += date.length - 1;
  }
  return days;
}

// ── The names of columns ────────────────────────────────────────────────────

const OUTS = /debit|withdraw|pengeluaran|keluar|outgoing|\bspent\b|\bout\b|\bdr\b|\bexpenses?\b|^(?:charges?|purchases?)\b|支出|提款|取款|借方|[转轉]出/;
// "Money in", "In (RM)" and "Amount In", but not "Amount in RM".
const INS = /credit(?! card)|deposit|kredit|masuk|simpanan|incoming|\bincome\b|receipts?$|received|earned|(?:money|paid|cash|transfers?) in\b|(?:^|[^t] |amounts? )in$|^in\b(?! \w)|\bcr\b|lodge?ment|收入|存入|存款|[贷貸]方|[转轉]入/;

const ACCOUNT = /\b(?:account|akaun|a\/c|statement|penyata)\b/; // "Deposit Account", "Penyata Akaun Simpanan"
const moves = (words) => ({ test: (s) => words.test(s) && !ACCOUNT.test(s) });

// The first that fits counts: "Transaction Date" is a date.
const NAMES = [
  ["date", /(?:^|[^p])date|tarikh|^tkh\b|日期|timestamp|(?:created|posted|completed|finished|booked|settled)(?: ?(?:at|on))?$|(?:交易|付款|[创創]建|支付)[時时][间間]/],
  ["time", /^(?:(?:trans(?:action)?|txn|trx|post(?:ing)?) )?(?:time|dt|day)$|^(?:masa|hari|when)$|[時时][间間]$/], // a date where there is no other
  ["balance", /balance|\bbaki\b|余额|餘額|[结結][余餘]|存[余餘]/],
  ["status", /status|[状狀][态態]/],
  ["category", /categor|kategori|分[类類]|[类類][别別]/],
  ["side", /^(?:dr|d) ?\/ ?(?:cr|c)\b|^(?:cr|c) ?\/ ?(?:dr|d)\b|收 ?\/? ?支|借 ?\/? ?[贷貸]|indicator|direction|\bin ?\/ ?(?:money )?out\b|\bout ?\/ ?(?:money )?in\b/],
  ["kind", /type|jenis|[类類]型/],
  // Wise: from whom and to whom, and how much in the currency of each.
  ["source", /^source amount/],
  ["target", /^target amount/],
  ["payer", /^source name/],
  ["payee", /^target name/],
  ["other", /\btax\b|cukai|foreign|original|asing|\busd\b|exchange|\brate\b|\bfees?\b/], // amounts that say nothing here
  ["ref", /\bref|rujukan|cheque|\bchq|\bcek\b|serial|currency|mata wang|[单單][号號]|流水|[账帳][号號]|\bno\b|^bil\b|number|nombor|holder|^(?:tags?|wallet|account|credit card|debit card|card)$/],
  ["side", { test: (s) => OUTS.test(s) && INS.test(s) }], // "Withdrawal/Deposit"
  ["paid", /payments?(?: \((?:rm|myr)\))?$/],
  ["out", moves(OUTS)],
  ["in", moves(INS)],
  ["amount", /amount|amaun|\bamt\b|jumlah|\brm\b|\bmyr\b|\bvalue\b|\bnilai\b|金[额額]|[银銀][码碼]|款[额額]/],
  ["text", /\bdesc|[dk]iskripsi|deskripsi|particular|details?\b|butir|transa|urus ?niaga|keterangan|perihal|narra|remark|memo|\bnotes?\b|merchant|peniaga|payee|penerima|\bnam[ea]\b|recipient|beneficiary|activity|摘要|[说說]明|[备備][注註]|商品|[对對]方|[项項]目|用途|描述|明[细細]|[内內]容/],
];
const MONEY_COLUMNS = ["out", "in", "amount", "balance", "source", "target", "other"];
export const isMoney = ({ role }) => MONEY_COLUMNS.includes(role);

export function roleOf(name) {
  const s = clean(name).toLowerCase().replace(/[:：*]+/g, "").trim();
  if (!s || s.length > 60) return null;
  return NAMES.find(([, words]) => words.test(s))?.[0] ?? null;
}

// What the names of columns are made of.
const NAME_WORDS = new Set(`date dates dd mm yy yyyy mmm ddmmyy ddmmyyyy day month year time posting posted post transaction transactions trans trx txn txns value effective entry booking
  description descriptions particulars particular details detail narration narrative remarks remark notes note memo reference references ref no nos number cheque chq check serial amount amounts amt
  debit debits credit credits dr cr withdrawal withdrawals withdrawn deposit deposits payment payments receipt receipts money paid in out incoming outgoing balance balances running closing ledger available statement
  account wallet type category status activity merchant name payee payer recipient beneficiary sender other your our of and or the per rm myr usd currency foreign original local equivalent exchange rate tax gst sst fee fees
  charge charges purchase purchases expense expenses income spent received earned interest profit branch channel location country code id s n
  desc tran cash tarikh tkh masa masuk keluar urusniaga urus niaga transaksi butir butiran keterangan perihal diskripsi kiskripsi deskripsi jumlah amaun nilai baki penyata simpanan pengeluaran kredit bayaran rujukan nombor bil cek jenis kategori
  mata wang asing akaun semasa pos catatan siri cawangan lain hari bulan tahun hb bln thn`.split(/\s+/));
/** Whether a text is nothing but the name of a column, or a part of one: "(RM)", "Date", "(dd/mm/yy)". */
export const isName = (text) => clean(text).toLowerCase().split(/[^\p{L}\p{N}]+/u).every((word) => !word || NAME_WORDS.has(word) || (HAN.test(word) && word.length <= 8 && roleOf(word)));

// The names of other tables than one of transactions: a box about the statement itself, deposits, instalments.
const OTHER_TABLE = /maturity|matang|placement|principal|instal?lment|ansuran|\btenure\b|tempoh|expiry|limit|had kredit|\bunits?\b|\bnav\b|statement date|tarikh penyata|\bdue\b|minimum/;

// What half a name may say, and what the whole one then does: "Amount" under "Debit", "(RM)" under
// "Balance", "Transaction" above "Date", "Tarikh" above "Masuk". All else says enough by itself.
const AMOUNTS = /^(?:out|in|amount|balance|date|side|other|source|target)$/;
const HALVES = { amount: AMOUNTS, time: /^date$/, in: /^date$/, out: /^date$/, paid: /^(?:date|out|in|amount|text|kind|ref)$/ };
const UNIT = /^[^\p{L}\p{N}]*(?:(?:rm|myr|sgd|usd|us|s|dd|mm+|yy(?:yy)?)(?![a-z])[^\p{L}\p{N}]*)+$/iu; // "(S$)", "(dd/mm/yy)"
const HALF = /^\W*(?:trans(?:actions?)?|tran|trx|txns?|urus ?niaga|transaksi|purchases?|charges?|account|wallet|card|cheque|交易)\W*$/i;

/**
 * The name that `own` is a part of, when `part` stands above it (or under it, unless `isAbove`):
 * { text, grew }, or null when they are no one name. Then what stands there is about something
 * else, such as the title of the table: "Deposit Account" above "Description". `grew`: it says
 * something else than `own` alone.
 */
export function joinNames(own, part, isAbove = true) {
  const said = isAbove ? `${part} ${own}` : `${own} ${part}`;
  const [role, now] = [own, said].map(roleOf);
  const isOther = (name) => OTHER_TABLE.test(clean(name).toLowerCase());
  if (isOther(said) && !isOther(own) && !isOther(part)) return null; // "Account Statement" above "Date"
  if (role === now) return isName(part) ? { text: said, grew: false } : null;
  if (!now || (!isName(part) && !roleOf(part)) || (isAbove && UNIT.test(part))) return null;
  const isHalf = HALVES[role]?.test(now) || (UNIT.test(own) && AMOUNTS.test(now)) || (HALF.test(own) && !(isAbove && now === "ref"))
    || (!role && (!isAbove || (isName(own) && roleOf(part) === now))); // "Posting" above "Date", "Baki" above "Semasa"
  // "Withdrawal/" above "Deposit".
  const both = now === "side" && /[/&|]\s*$/.test(isAbove ? part : own) !== /^\s*[/&|]/.test(isAbove ? own : part);
  return isHalf || both ? { text: said, grew: true } : null;
}

/** How much a column says about when it was: the day of the purchase, rather than the one it was booked on. */
const rankOfDate = (name) => (/\btran|trx|txn|urus ?niaga|purchase|交易/i.test(name) ? 3 : /value|nilai/i.test(name) ? 1 : 2);

/**
 * The columns that a line of cells names, or null when it isn't such a line: it must name at
 * least an amount, and the date, unless `dateless`. `needsText`: also what it was for. For other
 * tables than one of transactions it is an empty list.
 */
export function columnsNamed(cells, { needsText = false, dateless = false } = {}) {
  if (cells.length < 2) return null;
  const columns = cells.map((cell) => ({ ...cell, role: roleOf(cell.text), rank: rankOfDate(cell.text) }));
  const has = (...roles) => columns.some(({ role }) => roles.includes(role));
  const all = (role) => columns.filter((column) => column.role === role);
  if (!has("date") && has("time")) Object.assign(all("time")[0], { role: "date", isTime: true });
  for (const column of all("time")) column.role = "ref";
  if (columns.filter(({ role }) => role).length > 1 && cells.some(({ text }) => OTHER_TABLE.test(clean(text).toLowerCase())) && (has("date") || has("balance"))) return [];
  // "Charges" and "Payments" of a card: what is paid to it comes in.
  for (const column of all("paid")) column.role = has("out") ? "in" : "out";
  if ((!dateless && !has("date")) || !has("out", "in", "amount", "side", "source") || (needsText && !has("text", "kind"))) return null;
  // "Debit/Credit" says which of the two it was, or is what the amounts are called.
  if (!has("out", "in", "amount", "source")) all("side")[0].role = "amount";
  if (!has("side")) for (const column of all("source")) column.role = "other";
  if (!has("side") && has("target")) all("target")[0].role = "amount";
  // "Amount Out (RM)" and "Amount In (RM)". Alone, that is the amount in ringgit.
  const into = has("out") && !has("in") && all("amount").find(({ text }) => /\bin\b/i.test(text));
  if (into) into.role = "in";
  if (!has("in", "amount")) for (const column of all("out")) column.role = "amount"; // "Payment", with a minus or without
  const amounts = all("amount");
  if (has("out") && has("in")) {
    // Beside them, it is what is left (Wise calls that "Amount"), or both of them in one.
    for (const column of amounts) column.role = !has("balance") && /incoming/i.test(cells.map(({ text }) => text).join()) ? "balance" : "other";
  } else if (amounts.length > 1) {
    // Two amounts, one in the currency of the shop: the one in ringgit counts.
    const own = amounts.find(({ text }) => /\brm\b|\bmyr\b|billing|local|tempatan/i.test(text)) ?? last(amounts);
    for (const column of amounts) if (column !== own) column.role = "other";
  }
  return columns;
}

const WORTH = { date: 3, balance: 3, text: 2, kind: 1, side: 1, payer: 1, payee: 1, category: 0.5, status: 0.5, ref: 0.2 };
/** How much the names of columns say, to tell which of two readings of them is the right one. */
export function saysMuch(columns) {
  const times = (role) => columns.filter((column) => column.role === role).length;
  const roles = new Set(columns.map(({ role }) => role));
  // Money in without money out is hardly a table: the title above "Amount" was "Deposit Account".
  const isTime = columns.some((column) => column.isTime); // "Time" is a date only where nothing else is
  const amounts = times("out") && times("in") ? 6 + (times("out") + times("in") - 2) * 0.1 : times("amount") || times("source") ? 3 : times("out") || times("in") ? 2.9 : 0;
  const days = new Set(columns.filter(({ role }) => role === "date").map(({ rank }) => rank)).size;
  return amounts + (days > 1 ? 0.2 : 0) - (isTime ? 0.5 : 0) + [...roles].reduce((sum, role) => sum + (WORTH[role] ?? 0), 0);
}

// ── Lines that are no transactions ──────────────────────────────────────────

// A shop may be called New Balance, and people write "baki sewa" when they pay the rest of the
// rent. So such a line has no other words than these, and one of those that say what it is.
const SUM_WORDS = new Set(`total totals subtotal sub grand page jumlah sum sums keseluruhan kecil besar balance balances baki bal penyata akhir penutup semasa terkini akaun new current closing ending opening beginning available ledger statement outstanding
  account carried brought forward fwd c b f d h cf bf cd bd limit had amount amounts amaun due overdue past minimum min bayaran payment payments monthly retail cash purchase purchases advance advances
  debit debits credit credits dr cr kredit withdrawal withdrawals pengeluaran deposit deposits simpanan transaction transactions urusniaga turnover number no nos of count for this the your our you month months period bulan ini
  from last previous next lepas lalu terdahulu permulaan awal sebelum dibawa bawa ke hadapan di as at on and to in out money paid received interest rate charge charges fee fees tax points point reward rewards rebate rebates earned redeemed redemption bonus expired cashback
  summary ringkasan card cards kad visa mastercard rm myr overlimit protected pidm year date is be all
  january february march april may mei june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec`.split(/\s+/));
const SUM = /\btotals?\b|subtotal|jumlah|balance|\bbaki\b|\b(?:over)?limit\b|had kredit|available|\bdue\b|turnover|summary|ringkasan|\bno\.? of\b|(?:c|b) ?\/ ?(?:f|d)\b|carried|brought|\brate\b|\bpoints\b|earned|to date|minimum/i;
const HAN_SUM = /^(?:本[期月])?.{0,6}(?:合[计計]|[总總小][计計]|[余餘][额額]|[结結][余餘]|[还還]款[额額]|[账帳][单單]金[额額]|[额額]度)$/;
export const lettersOf = (text) => text.toLowerCase().split(/[^\p{L}]+/u).filter((word) => word && !/^x+$/.test(word));
const onlySums = (text) => lettersOf(text).every((word) => SUM_WORDS.has(word));

/** Whether a line only sums up: "TOTAL DEBIT :", "Baki Akhir / Closing balance", "本期应还款额". */
export function isSum(text) {
  const s = clean(text);
  return HAN.test(s) ? s.split(/[\s/:：()]+/).every((part) => !part || (HAN.test(part) ? HAN_SUM.test(part) : onlySums(part))) : SUM.test(s) && onlySums(s);
}

const OPENING = /opening|beginning|previous|brought|last|\bb ?\/ ?f\b|\bbf\b|permulaan|awal|terdahulu|lepas|lalu|dibawa|bawa ke/i;
/** Whether it says what was there before the first transaction. */
export function isOpening(text) {
  const s = clean(text);
  if (HAN.test(s)) return /^(?:上[期月次]|承[前上]|前期|期初).{0,4}(?:[余餘][额額]?|[结結][余餘转轉])$/.test(s);
  return /balance|\bbaki\b|\bb ?\/ ?f\b/i.test(s) && OPENING.test(s) && !/payment|bayaran/i.test(s) && onlySums(s);
}

/** What stands at the foot of a page. */
export const FOOT = /^\W*(?:page \d|muka surat|end of|note\b|nota\b|perhatian|important|please|sila\b|this is a computer)|[页頁]$/i;
