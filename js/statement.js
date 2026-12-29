// Reads the statement of a bank, a credit card or an e-wallet: when what moved, and how much.
// Pure functions. A statement comes as the rows of a CSV or Excel file (js/statement-rows.js), or
// as the pieces of text on the pages of a PDF, each with its place (js/statement-pages.js).
//
// Every bank has its own layout. They all have a line that names the columns, and under it a
// line or more per transaction. So the columns are told by their names, and in a PDF by where
// they stand. Most also print what was left after each transaction: with that, every amount
// can be checked (js/statement-check.js).
import { addDays, dateFromISO, dateObjToISO, daysBetween, isRealDate } from "../utils.js?v=15";
import { cents, check, inOrOut, orderOf, plainOf, signed } from "./statement-check.js?v=2";
import { stepsOfPages } from "./statement-pages.js?v=2";
import { stepsOfRows } from "./statement-rows.js?v=2";
import { oddsOf, paidToCard, wayOf } from "./statement-ways.js?v=2";
import { clean, daysIn, iso, isOpening, last } from "./statement-words.js?v=2";

// ── Days ────────────────────────────────────────────────────────────────────

/**
 * The days that dates in a statement mean, in its order. Whether 01/10 is in October is told by
 * the others (01/25 can't be the 1st of a month), and by none being in the future. Where the year
 * isn't there, a date is in the year nearest to the one before it, and the last of all is no later
 * than the statement, which was made on the day `made`, or than a few days from now: what is done
 * on a Saturday can have the date of the next working day.
 */
function daysMeant(dates, made, today) {
  const either = dates.filter((x) => x?.either);
  const soon = dateObjToISO(addDays(dateFromISO(today), 7));
  const later = (month, day) => either.some((x) => x.y && x[month] <= 12 && iso(x.y, x[month], x[day]) > soon);
  const american = !either.some((x) => x.d > 12) && (either.some((x) => x.m > 12) || (later("m", "d") && !later("d", "m")));
  let [years, before, latest] = [0, null, null];
  const read = dates.map((x) => {
    if (!x) return null;
    const [m, d] = american && x.either ? [x.d, x.m] : [x.m, x.d];
    if (x.y) return { m, d, y: x.y };
    const at = m * 31 + d;
    if (before != null) years += at - before > 186 ? -1 : at - before < -186 ? 1 : 0;
    before = at;
    if (!latest || years * 372 + at > latest.at) latest = { at: years * 372 + at, m, d, years };
    return { m, d, years };
  });
  const limit = latest && [soon, dateObjToISO(addDays(dateFromISO(made), 45))].sort()[0];
  let first = Number(limit?.slice(0, 4)) - (latest?.years ?? 0);
  if (latest && iso(first + latest.years, latest.m, latest.d) > limit) first--;
  return read.map((x) => {
    const day = x && iso(x.y ?? first + x.years, x.m, x.d);
    return day && isRealDate(day) ? day : null;
  });
}

const MADE = /statement (?:date|period|month)|(?:tarikh|bulan) penyata|tempoh|period|as (?:at|of)|setakat|sehingga|[结結][单單]日期|[账帳][单單](?:日期?|周期|月份)|起止/i;
const STATEMENT = /statement|penyata|[账帳][单單]|[对對][账帳]/i;

/** The day a statement was made, from what it says about itself; `today` when it doesn't say. */
function dayMade(text, today) {
  const known = (said, how) => daysIn(said, how).filter((day) => daysBetween(today, day) <= 45);
  const lines = text.split("\n");
  // "Statement date: 31/10/24", "Statement for October 2024", or what it is on the line below.
  const named = lines.flatMap((line, i) => {
    const at = line.search(MADE);
    if (at < 0) return STATEMENT.test(line) ? known(line, { months: true }) : [];
    const days = known(line.slice(at, at + 120), { months: true });
    return days.length ? days : known(lines.slice(i + 1, i + 3).join(" "), { months: true });
  });
  return (named.length ? named : known(text.slice(0, 6000))).sort().pop() ?? today;
}

// ── What moved ──────────────────────────────────────────────────────────────

const LEFT = /\bbal(?:ance)?\b|\bbaki\b|\blimit\b|\btotal\b|\bjumlah\b|[余餘结結][余餘额額]|[额額]度/i;
// What a statement asks for or adds up, below the last transaction.
const SUM = /\bdue\b|\bminimum\b|\bsub-?total\b|\bavailable\b|\bturnover\b|\boverdue\b|\bno\.? of\b|合[计計]|[总總小][计計额額]|[应應][还還]|最低/i;
const FAILED = /fail|cancel|declin|reject|unsuccess|void|expired|gagal|batal|失[败敗]|取消|[关關][闭閉]/i;

/** The numbers of accounts and cards in a text. */
const accountsIn = (text) => new Set([...text.matchAll(/(?:account|akaun|\ba\/c|\bacc\b|card|\bkad\b|[账賬帳][号號户戶]|卡[号號])[^\n\d]{0,40}(\d[\d -]{5,}\d)/gi)].map(([, number]) => number.replace(/\D/g, "")));

const movedBy = (raw) => cents((raw.out ?? raw.in ?? raw.amount)?.value ?? 0);
/** Whether the balances of two lines are as far apart as the amount of one of them. */
const goesOn = (a, b) => {
  const apart = Math.abs(cents(a.balance.value) * (a.balance.sign || 1) - cents(b.balance.value) * (b.balance.sign || 1));
  return apart === movedBy(a) || apart === movedBy(b);
};

/**
 * What of the lines with amounts is a transaction: { list, leftOut }. Statements print sums below
 * the last one, and limits above the first, without a date. So a line without a date is only one if
 * there are more of them between those with a date (it is printed once a day), or if the balances
 * tell. `leftOut`: those below the last date that nothing tells about, neither this nor their words.
 */
function withoutSums(all) {
  const dateless = (raw) => !raw.date && !raw.unread && !raw.opening;
  // Of each table the first and the last line with a date, and the last with a date or a balance.
  const tables = new Map();
  all.forEach((raw, i) => {
    const { first = i, dated } = tables.get(raw.table) ?? {};
    if (raw.date) tables.set(raw.table, { first, dated: i, end: i });
    else if (raw.balance && dated != null) tables.set(raw.table, { first, dated, end: i });
  });
  // Transactions without a date among those with one: it is printed once a day. If more of them
  // have the same as the one above, on a page, each has its own.
  const moves = all.filter((raw) => movedBy(raw) && !raw.opening);
  const alike = moves.filter((raw, i) => {
    const before = moves[i - 1];
    return raw.date && before?.date && raw.table === before.table && raw.page === before.page && raw.date.m === before.date.m && raw.date.d === before.date.d;
  }).length;
  const within = all.filter((raw, i) => dateless(raw) && raw.words && i > tables.get(raw.table)?.first && i < tables.get(raw.table).dated).length;
  const each = alike > 0 && alike >= within;
  const daily = !each && within > 0;
  let [above, begun] = [null, false];
  const leftOut = [];
  const list = all.filter((raw, i) => {
    if (raw.out?.value && raw.in?.value) return false; // of both columns
    if (raw.late && !raw.date && !/\p{L}/u.test(raw.words)) return false; // the numbers in a box below the sums
    const sum = dateless(raw) && (raw.balance
      ? !daily && !!above?.balance && !goesOn(above, raw)
      : each || !begun || raw.late || !raw.words || !(daily || i <= tables.get(raw.table)?.end));
    if (sum) {
      if (!raw.balance && !each && begun && !raw.late && raw.words && movedBy(raw) && !LEFT.test(raw.words) && !SUM.test(raw.words)) leftOut.push(raw);
      return false;
    }
    begun ||= !!raw.date;
    above = raw;
    return true;
  });
  return { list, leftOut };
}

/** Sorts out directions and days, and checks the balances. */
function finish({ steps: found, card, head, above, names }, today) {
  const { list, leftOut } = withoutSums(found.map((raw) => {
    const words = `${raw.kind ?? ""} ${raw.text ?? ""}`.trim();
    return { ...raw, words, opening: isOpening(words) };
  }));
  const plain = plainOf(list);
  const steps = [];
  let date = null;
  for (const raw of list) {
    if (raw.date || raw.unread) date = raw.date; // else that of the line above: some print it once a day
    if (FAILED.test(raw.status ?? "")) continue;
    let step = { ...signed(raw, { ...raw, plain }), words: raw.words, way: wayOf(raw.words, card), raw, date, table: raw.table, opening: raw.opening };
    if (raw.guess && step.told === "columns") step.told = null;
    if (raw.opening && step.cents && step.balance == null) step = { ...step, balance: step.cents * (step.sign || 1), cents: 0, sign: 0 };
    if (step.cents || step.balance != null) steps.push(step);
  }
  // Lines at the ends that only say what is left, or a limit. Any other without an amount has one
  // that wasn't read.
  const isIdle = (step) => !!step && !step.cents && !step.opening;
  const isLeft = (step) => !step.raw.date || LEFT.test(step.words) || !step.words;
  while (isIdle(last(steps)) && (isLeft(last(steps)) || last(steps).balance === steps[steps.length - 2]?.balance)) steps.pop();
  const [first, next] = steps;
  if (next?.balance != null && isIdle(first) && isLeft(first) && Math.abs(next.balance - first.balance) !== next.cents) steps.shift();

  // Another account begins where the days start again, or under another number or other names.
  const days = daysMeant(steps.map((step) => step.date), dayMade(head, today), today);
  steps.forEach((step, i) => { step.dateISO = days[i]; });
  const span = new Map();
  for (const { table, dateISO, cents: moved } of steps) if (dateISO && moved) {
    const { from = dateISO, to = dateISO } = span.get(table) ?? {};
    span.set(table, { from: dateISO < from ? dateISO : from, to: dateISO > to ? dateISO : to });
  }
  const numbers = above.map(accountsIn);
  const apart = (a, b) => {
    if (names[a] !== names[b] || (numbers[a]?.size && numbers[b]?.size && ![...numbers[b]].some((number) => numbers[a].has(number)))) return true;
    const [one, other] = [span.get(a), span.get(b)];
    return !one || !other || other.from < one.to || other.from === one.from;
  };

  const checked = check(steps, { card, order: orderOf(steps), apart });
  const told = steps.some((step) => step.told === "columns");
  if (checked.newestFirst) steps.reverse();
  const adds = checked.good + checked.bad ? !checked.bad && !(isIdle(steps[0]) && !isLeft(steps[0])) : null;
  let account = 0;
  for (const step of steps) step.account = checked.starts.has(step) ? ++account : account;
  const moves = steps.filter((step) => step.cents);

  // Only payments are marked on a card's statement ("500.00CR"), only withdrawals on others.
  const marks = new Set(moves.filter((step) => step.told === "marks").map((step) => step.sign));
  const unmarked = marks.size === 1 ? -[...marks][0] : 0;
  for (const step of moves) {
    const sure = !!step.sign && !step.raw.guess;
    const by = unmarked || (checked.signs.get(step) ?? 0);
    step.sure = sure || (!step.sign && !!by && (!!unmarked || !(checked.unclear || checked.either)));
    // Nothing tells but the words, and that there was less than nothing before if it came in.
    const below = card < 2 && !checked.owed && step.balance != null && step.balance < step.cents;
    step.sign ||= by || (step.way > 0 && !below ? 1 : -1);
  }
  // Cards often count what is owed: 45.60 for a purchase, and -500.00 for a payment. Where it
  // doesn't say that it is a card, nearly all have to be purchases, and one of the others such a payment.
  const [less, more] = [-1, 1].map((sign) => moves.filter((step) => step.sign === sign));
  const odds = oddsOf(moves);
  const owing = () => less.some((step) => paidToCard(step.words)) && ((card && odds <= -3) || (more.length > less.length * 2 && more.filter((step) => step.way > 0).length * 4 < more.length));
  const turned = !told && marks.has(-1) && !checked.good && odds < 0 && (card === 2 || owing());

  const rows = moves.map((step) => ({
    dateISO: step.dateISO, amount: step.cents / 100, type: step.sign * (turned ? -1 : 1) < 0 ? "expense" : "revenue", sure: step.sure,
    text: noteOf(step.raw), said: clean(step.words), category: clean(step.raw.category), account: step.account,
  })).filter((row) => row.dateISO);
  const lastDay = rows.map((row) => row.dateISO).sort().pop();
  const heads = Array.from({ length: account + 1 }, (_, n) => clean(above[steps.find((step) => step.account === n)?.table] || head));
  const left = last(steps.filter((step) => step.balance != null))?.balance;
  return {
    rows: rows.sort((a, b) => (a.dateISO < b.dateISO ? -1 : a.dateISO > b.dateISO ? 1 : 0)),
    adds: rows.length < moves.length ? false : adds,
    certain: told || (!!checked.good && !checked.either),
    closing: adds && !account && lastDay ? { amount: (left / 100) * (checked.owed ? -1 : 1), dateISO: lastDay } : null,
    leftOut: leftOut.map((raw) => ({ text: noteOf(raw), amount: movedBy(raw) / 100 })),
    heads,
  };
}

// What banks put before the name of the shop, and after it.
const LEAD = /^(?:sale debit|pre-?auth(?:orised)? debit|(?:my)?debit(?: card)?(?: sales?| purchase| payment)?|pos (?:debit|purchase)|payment via (?:mydebit|debit card)|duitnow qr(?: pos)?(?: payment| p2p| trsf)?(?: dr)?|qr (?:pos )?payment|fpx payment|e-?commerce(?: purchase)?|online purchase|card purchase|retail purchase|purchase)\b(?! (?:advice|note)\b| (?:\S+ ){0,2}(?:fees?|charges?|caj)\b)[\s:*/,-]*(?=[^\s\d]|\d+[- ]?[a-z])/i;
const PLACE = / (?:(?:w\.?p\.? ?)?kuala ?lumpur|petaling ?jaya|shah ?alam|subang ?jaya|cyberjaya|putrajaya|puchong|klang|kajang|selangor|johor(?: ?bahru)?|pulau ?pinang|penang|george ?town|ipoh|perak|mel?aka|seremban|kuching|kota ?kinabalu|singapore)(?= mys?\b| sg\b| sgp\b)| mys?(?=$| (?:usd|sgd|eur|gbp|cny|jpy|thb|idr|aud)\b)/gi;
const CLOCK = /(?:^| )\d{1,2}:\d{2}(?::\d{2})?(?: ?[ap]\.?m\b\.?)?/gi;

/** A text without the long numbers in it, nor the rest of one that goes on on the next line. */
function withoutNumbers(text) {
  let cut = 0; // the digits of the word before, if it was such a number
  return clean(text).replace(CLOCK, "").split(" ").filter((word) => {
    const digits = (word.match(/\d/g) ?? []).length;
    cut = digits > 5 || (cut > 12 && digits === word.length) ? digits : 0;
    return !cut;
  }).join(" ").replace(/^[\s*:/,-]+|[\s*:/,-]+$/g, "");
}

/** What a record of it says: the text without long numbers, and without what all payments start with. */
function noteOf({ text = "", kind = "" }) {
  if (inOrOut(kind)) kind = "";
  const said = withoutNumbers(text) || withoutNumbers(kind) || clean(text) || clean(kind);
  const short = said.replace(LEAD, "").replace(PLACE, "").trim() || said;
  return short.length <= 80 ? short : short.slice(0, 80).replace(/\s+\S*$/, "");
}

/**
 * Reads a statement: the `sheets` of a CSV or an Excel file, each a list of rows, or the `pages`
 * of a PDF. Returns
 * - `rows`: [{ dateISO, amount, type, sure, text, said, category, account }], the oldest first.
 *   `sure`: whether the file tells if it came in or went out; `text` is for the note, `said` all
 *   that the statement says; `category` the one that the file itself gives
 * - `adds`: whether all amounts fit the balances in it, or null when it has none
 * - `certain`: whether columns or balances told what came in and what went out, not marks alone
 * - `closing`: what was left at the end, { amount, dateISO }, when the balances fit
 * - `leftOut`: [{ text, amount }], lines below the last one with a date that may be transactions
 * - `heads`: what it says above the transactions of each account that it covers; `account` is
 *   the place of a row's
 */
export function readStatement({ sheets, pages }, { today }) {
  return finish(pages ? stepsOfPages(pages, { today }) : stepsOfRows(sheets), today);
}
