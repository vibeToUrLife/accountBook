// Reads the statement of a bank, a credit card or an e-wallet: when what moved, and how much.
// Pure functions. A statement comes as the rows of a CSV file, or as the pieces of text on
// the pages of a PDF, each with its place (see js/statement-file.js).
//
// Every bank has its own layout. They all have a line that names the columns, and under it a
// line or more per transaction. So the columns are told by their names, and in a PDF by where
// they stand. Most also print what was left after each transaction: with that, every amount
// can be checked.
import { addDays, dateFromISO, dateObjToISO, daysBetween, isRealDate } from "../utils.js?v=14";

const clean = (text) => String(text ?? "").normalize("NFKC").replace(/[\s\u200b\ufeff]+/g, " ").trim();
const cents = (amount) => Math.round(amount * 100);
const last = (list) => list[list.length - 1];

// ── Amounts and dates ───────────────────────────────────────────────────────

const MONEY = /^([-+−–(])?(?:rm|myr|[$€£¥]|[a-z]{3}(?=\d))?([-+−–])?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\)?(cr|dr|c|d|[-+−–])?$/i;

/**
 * An amount as { value, sign }: "1,234.56", "RM12.50", "-12.50", "12.50-", "(12.50)",
 * "12.50 CR". `sign` is 1 for money in, -1 for money out, 0 when there is no mark.
 */
export function readAmount(text) {
  let s = clean(text).replaceAll(" ", "");
  if (/^\D*\d{1,3}(\.\d{3})*,\d{2}\D*$/.test(s)) s = s.replaceAll(".", "").replace(",", "."); // 1.234,56
  const m = MONEY.exec(s);
  if (!m) return null;
  const marks = [m[1], m[2], m[5]].join("").toLowerCase();
  return {
    value: Number(m[3].replaceAll(",", "") + (m[4] ?? "")),
    sign: /[-−–(d]/.test(marks) ? -1 : /[+c]/.test(marks) ? 1 : 0,
  };
}

// English and Malay.
const MONTHS = ["jan(?:uary|uari)?", "feb(?:ruary|ruari)?", "mar(?:ch)?|mac", "apr(?:il)?", "may|mei", "june?", "jul(?:y|ai)?", "aug(?:ust)?|ogos?", "sept?(?:ember)?", "o[ck]t(?:ober)?", "nov(?:ember)?", "dec(?:ember)?|dis(?:ember)?"];
const MONTH = `(${MONTHS.join("|")})(?![a-z])`;
const monthOf = (name) => MONTHS.findIndex((m) => new RegExp(`^(?:${m})$`, "i").test(name)) + 1;
const DATES = [
  { re: /^(\d{4})\s?[-/.年]\s?(\d{1,2})\s?[-/.月]\s?(\d{1,2})日?(?!\d)/, parts: ([y, m, d]) => ({ y, m, d }) },
  { re: /^(20\d\d)(0[1-9]|1[0-2])([0-2]\d|3[01])(?!\d)/, parts: ([y, m, d]) => ({ y, m, d }) },
  { re: /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/, parts: ([d, , m, y]) => ({ y, m, d, either: true }) },
  { re: new RegExp(`^(\\d{1,2})[-/. ]?${MONTH}\\.?(?:[-/, ]*(20\\d\\d|\\d\\d)(?![\\d.,:/]))?`, "i"), parts: ([d, m, y]) => ({ y, m: monthOf(m), d }) },
  { re: new RegExp(`^${MONTH}\\.? ?(\\d{1,2})(?!\\d)(?:,? ?(20\\d\\d))?`, "i"), parts: ([m, d, y]) => ({ y, m: monthOf(m), d }) },
  { re: /^(\d{1,2})([-/])(\d{1,2})(?![-/.,\d])/, parts: ([d, , m]) => ({ m, d, either: true }) },
];
const TIME = /^[T ]?\d{1,2}:\d{2}(:\d{2})?(\.\d+)?( ?[ap]\.?m\.?)?(?![\d:])/i;

/**
 * The date a text starts with: { y, m, d, either, length }, or null. `y` is null when the year
 * isn't there; `either`: 01/10 may also be the tenth of January.
 */
export function readDate(text) {
  for (const { re, parts } of DATES) {
    const found = re.exec(text);
    if (!found) continue;
    const { y, m, d, either = false } = parts(found.slice(1));
    const [month, day] = [Number(m), Number(d)];
    if (!month || !day || month > (either ? 31 : 12) || day > 31 || (month > 12 && day > 12)) continue;
    return { y: y ? Number(y) + (y.length === 2 ? 2000 : 0) : null, m: month, d: day, either, length: found[0].length };
  }
  return null;
}

const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/**
 * The days that dates in a statement mean, in its order. Whether 01/10 is in October is told by
 * the others (01/25 can't be the 1st of a month). Where the year isn't there, a date is in the
 * year nearest to the one before it, and the last of all is no later than the statement, which
 * was made on the day `made`.
 */
function daysMeant(dates, made, today) {
  const american = dates.some((x) => x?.either && x.m > 12) && !dates.some((x) => x?.either && x.d > 12);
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
  const limit = latest && [today, dateObjToISO(addDays(dateFromISO(made), 45))].sort()[0];
  let first = Number(limit?.slice(0, 4)) - (latest?.years ?? 0);
  if (latest && iso(first + latest.years, latest.m, latest.d) > limit) first--;
  return read.map((x) => {
    const day = x && iso(x.y ?? first + x.years, x.m, x.d);
    return day && isRealDate(day) ? day : null;
  });
}

/** The day a statement was made, from what it says about itself; `today` when it doesn't say. */
function dayMade(text, today) {
  const DAY = /\d[\d\s./-]*(?:[a-z]{3,9}[\s.,/-]*)?\d{2,4}/gi;
  const daysIn = (s) => [...s.matchAll(DAY)].map(([found]) => readDate(found.trim())).filter((x) => x?.y)
    .map(({ y, m, d }) => iso(y, m, d)).filter((day) => isRealDate(day) && daysBetween(today, day) <= 45);
  // "Statement date: 31/10/24", "1 Oct 2024 - 31 Oct 2024", in Malay, Chinese or English.
  const named = [...text.matchAll(/(?:statement date|tarikh penyata|statement period|tempoh|period|as (?:at|of)|setakat|sehingga|[结結][单單]日期|账单日期|起止)[^\n]{0,80}/gi)]
    .flatMap(([found]) => daysIn(found));
  const days = named.length ? named : daysIn(text.slice(0, 4000)).slice(0, 1);
  return days.sort().pop() ?? today;
}

// ── The names of columns ────────────────────────────────────────────────────

// In English, Malay and Chinese. The first that fits counts: "Transaction Date" is a date.
const NAMES = [
  ["date", /date|tarikh|日期|交易[时時][间間]/],
  ["balance", /balance|\bbaki\b|余额|餘額|[结結][余餘]|存[余餘]/],
  ["status", /status|[状狀][态態]/],
  ["category", /categor|kategori|分[类類]|[类類][别別]/],
  ["side", /^(?:dr|debit|d) ?\/ ?(?:cr|credit|c)\b|^(?:cr|credit|c) ?\/ ?(?:dr|debit|d)\b|收 ?\/ ?支|indicator/],
  ["kind", /type|jenis|[类類]型/],
  ["other", /\btax\b|cukai|foreign|original|asing|\busd\b|exchange|\brate\b/], // amounts that say nothing here
  ["ref", /\bref|rujukan|cheque|\bchq|\bcek\b|serial|currency|mata wang|[单單][号號]|流水|[账帳][号號]|\bno\b|number|nombor|^time$|^masa$|^(?:tags?|wallet|account)$/],
  ["out", /debit|withdraw|pengeluaran|keluar|money out|paid out|payments?$|\bspent\b|支出|提款|取款|借方|[转轉]出|^out$|^dr$/],
  ["in", /credit|deposit|kredit|masuk|simpanan|money in|paid in|receipts?$|earned|收入|存入|存款|[贷貸]方|[转轉]入|^in$|^cr$/],
  ["amount", /amount|amaun|jumlah|\brm\b|\bmyr\b|\bvalue\b|金[额額]|[银銀][码碼]|款[额額]/],
  ["text", /descript|[dk]iskripsi|deskripsi|particular|details?\b|butir|transa|urus ?niaga|keterangan|perihal|narra|remark|memo|\bnotes?\b|merchant|payee|\bname\b|recipient|beneficiary|摘要|[说說]明|[备備][注註]|商品|[对對]方|[项項]目|用途|描述/],
];
const MONEY_COLUMNS = ["out", "in", "amount", "balance", "other"];
const isMoney = ({ role }) => MONEY_COLUMNS.includes(role);

function roleOf(name) {
  const s = clean(name).toLowerCase().replace(/[:：*]+/g, "").trim();
  if (!s || s.length > 60) return null;
  return NAMES.find(([, words]) => words.test(s))?.[0] ?? null;
}

/** How much a column says about when it was: the day of the purchase, rather than the one it was booked on. */
const rankOfDate = (name) => (/transa|trx|txn|urus ?niaga|purchase|交易/i.test(name) ? 3 : /value|nilai/i.test(name) ? 1 : 2);

/**
 * The columns that a line of cells names, or null when it isn't such a line: it must name at
 * least the date and an amount. `needsText`: also what it was for.
 */
function columnsNamed(cells, { needsText }) {
  if (cells.length < 2 || cells.some(({ text }) => readAmount(text)?.value || readDate(clean(text)))) return null;
  const columns = cells.map((cell) => ({ ...cell, role: roleOf(cell.text), rank: rankOfDate(cell.text) }));
  const has = (...roles) => columns.some(({ role }) => roles.includes(role));
  if (!has("date") || !has("out", "in", "amount", "side") || (needsText && !has("text", "kind"))) return null;
  // "Debit/Credit" says which of the two it was, or is what the amounts are called.
  if (!has("out", "in", "amount")) columns.find(({ role }) => role === "side").role = "amount";
  // Two amounts, one in the currency of the shop: the one in ringgit counts.
  const amounts = columns.filter(({ role }) => role === "amount");
  if (amounts.length > 1) {
    const own = amounts.find(({ text }) => /\brm\b|\bmyr\b|billing|local|tempatan/i.test(text)) ?? last(amounts);
    for (const column of amounts) if (column !== own) column.role = "other";
  }
  return columns;
}
const saysMuch = (columns) => new Set(columns.map(({ role }) => role).filter(Boolean)).size;

// ── A CSV file ──────────────────────────────────────────────────────────────

/** The rows of a CSV file, each a list of texts. The separator is the one that splits most lines alike. */
export function readCsv(text) {
  const s = text.replace(/^\ufeff/, "");
  const head = s.split(/\r?\n/, 60).map((line) => line.replace(/"[^"]*"/g, ""));
  const splits = (separator) => {
    const counts = new Map();
    for (const line of head) counts.set(line.split(separator).length, (counts.get(line.split(separator).length) ?? 0) + 1);
    return Math.max(0, ...[...counts].map(([n, lines]) => (n > 1 ? lines * 100 + n : 0)));
  };
  const separator = [",", ";", "\t", "|"].reduce((a, b) => (splits(b) > splits(a) ? b : a));

  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') cell += s[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === separator) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else cell += c;
  }
  rows.push([...row, cell]);
  // ="0123" and '-12.50 are how such files keep Excel from reading a text as something else.
  return rows.map((cells) => cells.map((x) => clean(x).replace(/^=(?=\d|$)|^'(?=[-+=@])/, ""))).filter((cells) => cells.some(Boolean));
}

/** What the columns of a file without names (or with names we don't know) hold, from what is in them. */
function columnsByContent(all) {
  const rows = all.filter((cells) => cells.some((x) => readDate(x)) && cells.some((x) => readAmount(x)));
  const width = Math.max(0, ...rows.map((cells) => cells.length));
  const share = (i, fits) => {
    const filled = rows.map((cells) => cells[i]).filter(Boolean);
    return filled.length ? filled.filter(fits).length / filled.length : 0;
  };
  const columns = Array.from({ length: width }, (_, i) => ({ x1: i, x2: i, rank: 2, role: null }));
  const date = columns.find(({ x1 }) => share(x1, (x) => readDate(x)) > 0.7);
  if (!date) return null;
  date.role = "date";
  const amounts = columns.filter((c) => !c.role && share(c.x1, (x) => readAmount(x)) > 0.7 && share(c.x1, (x) => /[.,]\d{2}\D*$|^\D*0\D*$/.test(x)) > 0.5);
  if (!amounts.length) return null;
  const both = amounts.length > 1 && rows.some((cells) => amounts.slice(0, 2).every(({ x1 }) => readAmount(cells[x1])?.value));
  const roles = amounts.length > 2 ? ["out", "in", "balance"] : amounts.length === 1 ? ["amount"] : both ? ["amount", "balance"] : ["out", "in"];
  amounts.forEach((column, i) => { column.role = roles[i] ?? "other"; });
  for (const column of columns) if (!column.role && share(column.x1, (x) => /[a-z\u3400-\u9fff]{3}/i.test(x)) > 0.5) column.role = "text";
  return columns;
}

/** The transactions in the rows of a CSV file, as finish() takes them. */
function stepsOfRows(rows) {
  const asCells = (cells) => cells.map((text, i) => ({ text, x1: i, x2: i }));
  const named = rows.findIndex((cells, i) => i < 60 && columnsNamed(asCells(cells), { needsText: false }));
  const columns = named < 0 ? columnsByContent(rows) : columnsNamed(asCells(rows[named]), { needsText: false });
  if (!columns) return { steps: [], head: "" };

  const steps = [];
  for (const cells of rows.slice(named + 1)) {
    const all = (role) => columns.filter((c) => c.role === role).map((c) => cells[c.x1]).filter(Boolean);
    const dates = columns.filter((c) => c.role === "date").sort((a, b) => b.rank - a.rank).map((c) => readDate(cells[c.x1] ?? "")).filter(Boolean);
    const numbers = {};
    for (const role of ["out", "in", "amount", "balance"]) {
      const read = all(role).map(readAmount).find(Boolean);
      if (read) numbers[role] = read;
    }
    const side = all("side")[0] ?? "";
    if (!Object.keys(numbers).length) continue;
    // "Total, , 2978.60": no date where one should be.
    if (!dates.length && (all("date").length || SUMS.test(all("text").join(" ")))) continue;
    steps.push({ date: dates[0] ?? null, ...numbers, side, status: all("status").join(" "), kind: all("kind").join(" "), category: all("category")[0] ?? "", text: [...new Set(all("text"))].join(" ") });
  }
  return { steps, head: rows.slice(0, Math.max(named, 0) + 1).map((cells) => cells.join(" ")).join("\n") };
}

// ── The pages of a PDF ──────────────────────────────────────────────────────

/**
 * The words on a page in lines, from top to bottom: [{ y, size, cells }], where a cell is
 * words with no more than a space between them: { x1, x2, text, words }. An `item` is a piece
 * of text on one line: { text, x, y, width, size }, `y` counted from the top.
 */
export function linesOf(items) {
  const lines = [];
  const sorted = items.filter(({ text }) => text.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  for (const item of sorted) {
    let line = last(lines);
    if (!line || item.y - line.y > Math.max(2, Math.min(line.size, item.size) * 0.4)) lines.push(line = { y: item.y, size: item.size, words: [] });
    line.size = Math.max(line.size, item.size);
    const each = item.width / item.text.length; // of a character, on average
    for (const { 0: text, index } of item.text.matchAll(/\S+/g)) {
      line.words.push({ text: text.normalize("NFKC"), x1: item.x + index * each, x2: item.x + (index + text.length) * each });
    }
  }
  return lines.map(({ y, size, words }) => {
    const cells = [];
    for (const word of words.sort((a, b) => a.x1 - b.x1)) {
      const cell = last(cells);
      const before = cell && last(cell.words);
      if (before && word.text === before.text && Math.abs(word.x1 - before.x1) < 1.5) continue; // printed twice, to look bold
      const gap = before ? word.x1 - before.x2 : Infinity;
      if (gap < size * 0.12) { // a word in two pieces
        before.text += word.text;
        before.x2 = Math.max(before.x2, word.x2);
      } else if (gap < size) cell.words.push(word);
      else cells.push({ words: [word] });
    }
    return { y, size, cells: cells.map(cellOf) };
  });
}
const cellOf = ({ words }) => ({ words, x1: words[0].x1, x2: last(words).x2, text: words.map(({ text }) => text).join(" ") });

/** Cells of lines that stand under each other as one: the name of a column may take two or three lines. */
function stacked(lines) {
  const cells = lines[0].cells.map(({ x1, x2, text }) => ({ x1, x2, text }));
  for (const line of lines.slice(1)) {
    for (const { x1, x2, text } of line.cells) {
      const above = cells.find((c) => x1 < c.x2 && c.x1 < x2);
      if (above) Object.assign(above, { x1: Math.min(above.x1, x1), x2: Math.max(above.x2, x2), text: `${above.text} ${text}` });
      else cells.push({ x1, x2, text });
    }
  }
  return cells.sort((a, b) => a.x1 - b.x1);
}

/** The columns named from line `i` on: { columns, height }, or null. */
function columnsAt(lines, i) {
  let best = null;
  for (let height = 1; height <= 3 && i + height <= lines.length; height++) {
    const block = lines.slice(i, i + height);
    if (block.some((line, n) => n && (line.page !== block[0].page || line.y - block[n - 1].y > line.size * 2.5))) break;
    const columns = columnsNamed(stacked(block), { needsText: true });
    if (columns && (!best || saysMuch(columns) > saysMuch(best.columns))) best = { columns, height };
  }
  return best;
}

const PRINTED = /^[-+−–(]?(?:rm|myr)?[-+−–]?(?:\d{1,3}(?:,\d{3})+|\d+)?\.\d{2}\)?(?:cr|dr|[-+−–])?$/i; // with its two decimals
const distance = (a, b) => Math.max(0, a.x1 - b.x2, b.x1 - a.x2);
const nearest = (list, cell) => list.reduce((a, b) => (!a || distance(b, cell) < distance(a, cell) ? b : a), null);

/** Takes the dates at the start of a line out of its cells: [{ date, x1, x2 }], at most two. */
function takeDates(cells, columns) {
  const found = [];
  const near = columns?.filter(({ role }) => role === "date");
  for (let c = 0; c < cells.length && c < 3 && found.length < 2; c++) {
    let { words } = cells[c];
    while (words.length && found.length < 2) {
      const text = words.map((w) => w.text).join(" ");
      const date = readDate(text);
      const taken = date && text.slice(0, date.length).trim().split(" ").length;
      const place = date && { x1: words[0].x1, x2: words[taken - 1].x2 };
      if (!date || (near && !near.some((column) => distance(column, place) < 25))) break;
      found.push({ date, ...place });
      words = words.slice(taken);
      if (words.length && TIME.test(words[0].text)) words = words.slice(/^[ap]\.?m\.?$/i.test(words[1]?.text ?? "") ? 2 : 1);
    }
    cells[c] = words.length ? cellOf({ words }) : null;
    // Only a number of the line, or the other date, may stand before a date.
    if (!found.length && !/^\d{0,4}\.?$/.test(text(cells[c]))) break;
    if (found.length && cells[c]) break;
  }
  if (found.length) for (let c = cells.length - 1; c >= 0; c--) if (!cells[c] || (cells[c].x2 <= found[0].x1)) cells.splice(c, 1);
  return found;
}
const text = (cell) => cell?.text ?? "";

/** Takes the amounts out of a line's cells: [{ value, sign, x1, x2, inText }]. */
function takeAmounts(cells, size, from) {
  const amounts = [];
  for (let c = 0; c < cells.length; c++) {
    const kept = [];
    const { words } = cells[c];
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      if (!PRINTED.test(word.text) || word.x2 < from) { kept.push(word); continue; }
      let written = word.text;
      const close = (a, b) => a && b && b.x1 - a.x2 < size * 0.8;
      for (let next = word; /^(?:[-+−–]|[-+−–]?(?:rm|myr))$/i.test(last(kept)?.text ?? "") && close(last(kept), next);) {
        next = kept.pop();
        written = next.text + written;
      }
      if (/^(?:[-+−–]|cr|dr)$/i.test(words[i + 1]?.text ?? "") && close(word, words[i + 1])) written += words[++i].text;
      const mark = /(?:cr|dr|[-+−–])$/i.exec(word.text)?.[0].length ?? 0; // hangs over the edge that amounts share
      amounts.push({ ...readAmount(written), x1: word.x1, x2: word.x2 - (word.x2 - word.x1) * (mark / word.text.length), inText: kept.length > 0, back: { c, words: words.slice(0, i + 1) } });
    }
    cells[c] = kept.length ? cellOf({ words: kept }) : null;
  }
  for (let c = cells.length - 1; c >= 0; c--) if (!cells[c]) cells.splice(c, 1);
  return amounts;
}

// Lines that sum up. (A shop may be called New Balance or Total Fitness.)
const SUMS = /^\W*(?:(?:sub|grand)[ -]?total|totals?(?=\W*$|\W*(?:rm|of|for|new|current|debit|credit|deposit|withdrawal|amount|payment|purchase|charge|interest|balance|outstanding|fee|transaction))|jumlah|new balance\W*$|(?:ending|closing|current|minimum|available|ledger|statement|outstanding) (?:balance|payment|amount)|credit limit|baki (?:akhir|penutup|semasa)|balance (?:c\/f|c\/d|carried)|baki (?:h\/b|di ?bawa))|合[计計]|[总總][计計]|小[计計]/i;
// What stands at the foot of a page.
const FOOT = /^\W*(?:page \d|muka surat|end of|note\b|nota\b|perhatian|important|please|sila\b|this is a computer)|[页頁]$/i;

/** The transactions on the pages of a PDF, as finish() takes them. */
function stepsOfPages(pages) {
  const lines = pages.flatMap((items, page) => linesOf(items).map((line) => ({ ...line, page })));
  const steps = [];
  const loose = []; // lines with neither a date nor an amount: more about a transaction, or nothing
  let columns = null;
  let head = null; // the line that named them
  let table = 0; // counts the lines that named columns
  let ended = false;
  const head1 = lines.findIndex((_, i) => columnsAt(lines, i));

  for (let i = Math.max(head1, 0); i < lines.length; i++) {
    const line = lines[i];
    const named = head1 < 0 ? null : columnsAt(lines, i);
    if (named) {
      // The same names again in another language: those that say more count.
      const again = head && last(steps)?.table !== table && head.page === line.page && line.y - head.y < line.size * 6;
      if (!again || saysMuch(named.columns) >= saysMuch(columns)) columns = named.columns;
      if (!again) table++;
      i += named.height - 1;
      head = lines[i];
      ended = false;
      continue;
    }
    const cells = line.cells.map((cell) => ({ ...cell }));
    const dates = takeDates(cells, columns);
    const start = columns ? Math.min(...columns.filter(isMoney).map(({ x1 }) => x1)) - 10 : 0;
    const amounts = takeAmounts(cells, line.size, start);
    // Something else where the date should be: better no date than the one of the line above.
    const unread = !dates.length && columns?.some((column) => column.role === "date" && distance(column, line.cells[0]) === 0 && /\d/.test(line.cells[0].text));
    const place = { page: line.page, y: line.y, size: line.size, table, unread };
    if (dates.length || amounts.length) {
      const words = cells.map(({ text }) => text).join(" ");
      if (!dates.length && SUMS.test(words)) { ended = true; continue; }
      steps.push({ ...place, columns, dates, amounts, cells: [cells], words });
      ended = false;
    } else if (!ended && FOOT.test(line.cells[0].text)) ended = true;
    else if (!ended) loose.push({ ...place, columns, cells });
  }
  placeAmounts(steps);
  addLoose(steps, loose);
  return { steps: steps.map(asStep), head: lines.slice(0, 60).map(({ cells }) => cells.map((c) => c.text).join(" ")).join("\n") };
}

/** Every way to put `n` groups, in order, into `m` columns, in order: [column of the 1st, of the 2nd …]. */
function* waysToPlace(n, m, from = 0) {
  if (!n) { yield []; return; }
  for (let first = from; first < m; first++) for (const rest of waysToPlace(n - 1, m, first)) yield [first, ...rest];
}

/**
 * Finds the column of every amount. Amounts of a column end at the same place, but its name may
 * stand to the left of that, nearer to the next column. So the amounts are put in groups by
 * where they end, and of all ways to give the groups to the columns, from left to right, the
 * one counts in which the balances add up best, then the one with the names nearest.
 */
function placeAmounts(steps) {
  for (const columns of new Set(steps.map((step) => step.columns))) {
    const own = steps.filter((step) => step.columns === columns);
    const ends = own.flatMap((step) => step.amounts.filter((a) => !a.inText).map((a) => a.x2)).sort((a, b) => a - b);
    // An amount in the middle of a text is part of it, unless it ends where the others do.
    for (const step of own) {
      step.amounts = step.amounts.filter((a) => {
        if (!a.inText || ends.some((x) => Math.abs(x - a.x2) < 3)) return true;
        const cell = step.cells[0][a.back.c];
        if (cell) step.cells[0][a.back.c] = cellOf({ words: a.back.words });
        return false;
      });
    }
    const groups = [];
    for (const x of ends) if (groups.length && x - last(last(groups)) < 14) last(groups).push(x); else groups.push([x]);
    const groupOf = (a) => groups.findIndex((g) => a.x2 <= last(g) + 3);
    // Without names: the ways in which statements put them.
    const ways = columns ? [columns.filter(isMoney)] : [["amount"], ["amount", "balance"], ["out", "in", "balance"], ["in", "out", "balance"], ["out", "in"]].map((roles) => roles.map((role) => ({ role })));
    let best = null;
    for (const money of ways) {
      for (const way of waysToPlace(Math.min(groups.length, 7), money.length)) {
        let off = way.some((c) => c == null) ? Infinity : 0;
        const read = own.map((step) => {
          const numbers = {};
          for (const a of step.amounts) {
            const column = money[way[Math.max(0, groupOf(a))]] ?? last(money);
            if (numbers[column.role]) off += 20;
            numbers[column.role] = a;
            if (columns) off += (distance(a, column) + Math.abs(a.x2 - column.x2) / 20) / 100;
          }
          return numbers;
        });
        const { good, bad, starts } = check(read.map((numbers, i) => ({ ...signed(numbers, {}), table: own[i].table })));
        const score = good * 10 - (bad + starts.size) * 3 - off - (columns ? 0 : money.length);
        if (!best || score > best.score) best = { score, read };
      }
    }
    own.forEach((step, i) => { step.numbers = best?.read[i] ?? {}; });
  }
}

/**
 * Gives the loose lines to the transaction they are about: the one above, or, when lines stand
 * between the names of the columns and the first transaction, the nearest one: then each date is
 * in the middle of its lines.
 */
function addLoose(steps, loose) {
  const belongs = (line, step) => step && step.table === line.table && step.page === line.page;
  const inMiddle = loose.some((line) => {
    const first = steps.find((step) => belongs(line, step));
    return first && line.y < first.y && first.y - line.y < line.size * 2;
  });
  for (const line of loose) {
    const own = steps.filter((step) => belongs(line, step) && (step.dates.length || Object.keys(step.numbers).some((role) => role !== "balance")));
    const above = last(own.filter((step) => step.y < line.y));
    const step = inMiddle ? own.reduce((a, b) => (!a || Math.abs(b.y - line.y) < Math.abs(a.y - line.y) ? b : a), null) : above;
    if (!step) continue;
    const end = Math.max(step.y, step.end ?? 0);
    if (Math.abs(line.y - (line.y > step.y ? end : step.y)) > Math.max(line.size, step.size) * 2.2) continue; // at the foot of the page
    const margin = Math.min(...step.cells.flat().map((c) => c.x1), ...(step.dates.length ? [] : [Infinity]));
    if (!inMiddle && step.dates.length && line.cells[0].x1 < last(step.dates).x2 && margin > last(step.dates).x2) continue; // under the date
    if (line.y > step.y) { step.cells.push(line.cells); step.end = line.y; } else step.cells.unshift(line.cells);
  }
}

/** A transaction of a PDF with its texts sorted into their columns. */
function asStep({ dates, numbers, cells, columns, table, unread }) {
  const near = columns?.filter(({ role }) => role && role !== "date" && !MONEY_COLUMNS.includes(role)) ?? [];
  const texts = { text: [], kind: [], status: [], side: [], category: [] };
  // Column by column, so that what is written over several lines stays together.
  const placed = cells.flat().map((cell) => ({ cell, column: nearest(near, cell) }));
  for (const column of near.length ? near : [null]) {
    for (const { cell } of placed.filter((p) => p.column === column)) texts[column?.role ?? "text"]?.push(cell.text);
  }
  const byRank = (d) => nearest(columns?.filter(({ role }) => role === "date") ?? [], d)?.rank ?? 0;
  const [date] = [...dates].sort((a, b) => byRank(b) - byRank(a));
  const joined = Object.fromEntries(Object.entries(texts).map(([role, list]) => [role, list.join(" ")]));
  return { date: date?.date ?? null, unread, ...numbers, ...joined, table };
}

// ── What moved ──────────────────────────────────────────────────────────────

const OUT = /^(?:d|dr|debit|expenses?|out|withdrawals?|支出|[转轉]出|出)$/i;
const IN = /^(?:c|cr|credit|income|revenue|in|deposits?|收入|[转轉]入|入)$/i;
const inOrOut = (word) => (OUT.test(word.trim()) ? -1 : IN.test(word.trim()) ? 1 : 0);
const CAME_IN = /\b(?:receiv\w*|(?:transfer|trf|tfr) (?:from|fr)|reload|top ?-?up|refund|cash ?in|cash ?back|cashback|earnings?|salary|gaji|dividend|interest|hibah|credit|deposit|reversal)\b|收款|退款|充值|收入|利息|工[资資]/i;

/** A transaction with its amount in cents and its direction: 1 in, -1 out, 0 when nothing tells. */
function signed({ out, in: into, amount, balance }, { side = "", kind = "" }) {
  const left = balance ? cents(balance.value) * (balance.sign || 1) : null;
  if (into?.value) return { cents: cents(into.value), sign: into.sign < 0 && !out ? -1 : 1, balance: left, told: "columns" };
  if (out?.value) return { cents: cents(out.value), sign: -1, balance: left, told: "columns" };
  if (!amount?.value) return { cents: 0, sign: 0, balance: left };
  const said = inOrOut(side) || (amount.sign ? 0 : inOrOut(kind));
  return { cents: cents(amount.value), sign: said || amount.sign, balance: left, told: said ? "columns" : amount.sign ? "marks" : null };
}

/**
 * Goes through the transactions from the oldest on and compares each balance with the one before:
 * how many fit (`good`) and don't (`bad`), the direction of those that had none (`signs`), and
 * where a table starts from another balance (`starts`): there another account begins.
 */
function follow(steps) {
  const signs = new Map();
  const starts = new Set();
  let [good, bad, before, moved, unsure, first] = [0, 0, null, 0, [], null];
  for (const step of steps) {
    if (step.first) first = step;
    if (step.sign) moved += step.sign * step.cents;
    else if (step.cents) unsure.push(step);
    if (step.balance == null) continue;
    const rest = step.balance - before - moved;
    const fits = unsure.length ? unsure.length === 1 && Math.abs(rest) === unsure[0].cents : !rest;
    if (before != null && !fits) first ? starts.add(first) : bad++;
    else if (before != null && (moved || unsure.length)) {
      good++;
      if (unsure.length) signs.set(unsure[0], Math.sign(rest));
    }
    [before, moved, unsure, first] = [step.balance, 0, [], null];
  }
  return { good, bad, signs, starts };
}

/** Both ways round, as many statements start with the latest, and with what is owed counted up. */
function check(steps) {
  const ways = [false, true].flatMap((newestFirst) => [1, -1].map((owed) => {
    const list = steps.map((step) => ({ ...step, sign: step.sign * owed, step }));
    if (newestFirst) list.reverse();
    // The first one of a table, in the order in which they are gone through.
    list.forEach((step, i) => { step.first = i > 0 && step.table !== list[i - 1].table; });
    const { good, bad, signs, starts } = follow(list);
    return { good, bad, newestFirst, owed: owed < 0, signs: new Map([...signs].map(([{ step }, sign]) => [step, sign * owed])), starts: new Set([...starts].map(({ step }) => step)) };
  }));
  // Where nothing is marked, both ways of counting fit: then it is money, not a debt.
  return ways.reduce((a, b) => (b.good - b.bad - b.starts.size / 2 > a.good - a.bad - a.starts.size / 2 ? b : a));
}

const FAILED = /fail|cancel|declin|reject|unsuccess|void|expired|gagal|batal|失[败敗]|取消|[关關][闭閉]/i;
const STARTS_WITH = /(?:opening|beginning|previous|brought|last statement|b\/f|\bbf\b|permulaan|awal|terdahulu|lepas).*(?:balance|baki)|(?:balance|baki).*(?:opening|beginning|previous|brought|last statement|b\/f|\bbf\b|permulaan|awal|terdahulu|lepas)|(?:上[期次]|承前).*[余餘结結]/i;
const ON_CARD = /credit card|kad kredit|card statement|信用卡/i;

/** Sorts out directions and days, and checks the balances. */
function finish(all, head, today) {
  const steps = [];
  let date = null;
  for (const raw of all) {
    const words = `${raw.kind ?? ""} ${raw.text ?? ""}`.trim();
    if (raw.date || raw.unread) date = raw.date; // else that of the line above: some print it once a day
    if (FAILED.test(raw.status ?? "")) continue;
    let step = { ...signed(raw, raw), words, raw, date, table: raw.table };
    if (step.cents && STARTS_WITH.test(words)) step = { ...step, balance: step.balance ?? step.cents * (step.sign || 1), cents: 0, sign: 0 };
    if (step.cents || step.balance != null) steps.push(step);
  }

  const checked = check(steps);
  const adds = checked.good + checked.bad ? !checked.bad : null;
  const told = steps.some((s) => s.told === "columns");
  if (checked.newestFirst) steps.reverse();
  let account = 0;
  for (const step of steps) step.account = checked.starts.has(step) ? ++account : account;
  const moves = steps.filter((s) => s.cents);

  // Only payments are marked on a card's statement ("500.00CR"), only withdrawals on others.
  const marks = new Set(moves.filter((s) => s.told === "marks").map((s) => s.sign));
  const unmarked = marks.size === 1 ? -[...marks][0] : 0;
  for (const step of moves) {
    step.sign ||= unmarked || (ON_CARD.test(head) ? -1 : 1) * (checked.signs.get(step) ?? 0);
    step.sure = !!step.sign;
    step.sign ||= CAME_IN.test(step.words) ? 1 : -1;
  }
  // A card's own file often counts purchases up: 45.60, and a payment -500.00.
  const less = moves.filter((s) => s.sign < 0);
  const turned = !told && marks.has(-1) && !checked.good && moves.length > less.length * 3 && less.some((s) => /payment|bayaran|thank you|refund|reversal|还款|還款/i.test(s.words));

  const days = daysMeant(moves.map((s) => s.date), dayMade(head, today), today);
  const rows = moves.map((step, i) => ({
    dateISO: days[i], amount: step.cents / 100, type: step.sign * (turned ? -1 : 1) < 0 ? "expense" : "revenue", sure: step.sure,
    text: noteOf(step.raw), said: clean(step.words), category: clean(step.raw.category), account: step.account,
  })).filter((row) => row.dateISO);
  const lastDay = rows.map((row) => row.dateISO).sort().pop();
  const left = last(steps.filter((s) => s.balance != null))?.balance;
  return {
    rows: rows.sort((a, b) => (a.dateISO < b.dateISO ? -1 : a.dateISO > b.dateISO ? 1 : 0)),
    adds: rows.length < moves.length ? false : adds,
    certain: told || !!checked.good,
    closing: adds && !account && lastDay ? { amount: (left / 100) * (checked.owed ? -1 : 1), dateISO: lastDay } : null,
    accounts: account + 1,
    head: clean(head),
  };
}

// What banks put before the name of the shop, and after it.
const LEAD = /^(?:sale debit|pre-?auth(?:orised)? debit|(?:my)?debit(?: card)?(?: sales?| purchase| payment)?|pos (?:debit|purchase)|payment via (?:mydebit|debit card)|duitnow qr(?: pos)?(?: payment| p2p| trsf)?(?: dr)?|qr (?:pos )?payment|fpx payment|e-?commerce(?: purchase)?|online purchase|card purchase|retail purchase|purchase)\b[\s:*/-]*(?=[^\s\d]|\d+[- ]?[a-z])/i;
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
 * Reads a statement: `rows` of a CSV file, or `pages` of a PDF. Returns
 * - `rows`: [{ dateISO, amount, type, sure, text, said, category, account }], the oldest first.
 *   `sure`: whether the file tells if it came in or went out; `text` is for the note, `said` all
 *   that the statement says; `category` the one that the file itself gives
 * - `adds`: whether all amounts fit the balances in it, or null when it has none
 * - `certain`: whether columns or balances told what came in and what went out, not marks alone
 * - `closing`: what was left at the end, { amount, dateISO }, when the balances fit
 * - `accounts`: how many it covers, as far as the balances tell; `account` is a row's
 * - `head`: what it says above the transactions
 */
export function readStatement({ rows, pages }, { today }) {
  const { steps, head } = pages ? stepsOfPages(pages) : stepsOfRows(rows);
  return finish(steps, head, today);
}
