// The transactions in the rows of a CSV file or of the sheets of an Excel file. Pure functions.
import { check, inOrOut, orderOf, plainOf, signed } from "./statement-check.js?v=2";
import { cardIn, wayOf } from "./statement-ways.js?v=2";
import { clean, columnsNamed, isMoney, isName, isOpening, isSum, joinNames, readAmount, readDate, roleOf, saysMuch } from "./statement-words.js?v=2";

/**
 * The rows of a CSV file, each a list of texts. The separator is the one that splits most lines alike,
 * into most: 03/10/2026;SALARY;3,000.00;5,120.40 is no list with commas.
 */
export function readCsv(text) {
  const s = text.replace(/^\ufeff/, "");
  const head = s.split(/\r?\n/, 60).map((line) => line.replace(/"[^"]*"/g, ""));
  const splits = (separator) => {
    const counts = new Map();
    for (const line of head) counts.set(line.split(separator).length, (counts.get(line.split(separator).length) ?? 0) + 1);
    return Math.max(0, ...[...counts].map(([n, lines]) => lines * (n - 1)));
  };
  const separator = [",", ";", "\t", "|"].reduce((a, b) => (splits(b) > splits(a) ? b : a));

  const ends = (i) => i >= s.length || s[i] === separator || s[i] === "\n" || s[i] === "\r";
  /**
   * Where a text in quotes that starts at `i` ends, or -1 when nothing ends it: then the quote is
   * part of the text, as in 27" IPS. A quote in it should be doubled, but not all files do that.
   */
  const endOf = (i, start) => {
    const line = s.indexOf("\n", i);
    let careless = -1;
    for (let at = s.indexOf('"', i + 1); at >= 0; at = s.indexOf('"', at + 1)) {
      const inLine = line < 0 || at < line;
      if (s[at + 1] === '"') {
        if (inLine && careless < 0 && ends(at + 2)) careless = at + 1;
        at++;
      } else if (ends(at + 1)) {
        if (inLine) return at;
        // It goes on over the end of the line, unless the next one starts as this one does: with a date.
        return careless >= 0 || !(readDate(s.slice(start, start + 24)) && readDate(s.slice(line + 1, line + 25))) ? (careless >= 0 ? careless : at) : -1;
      }
    }
    return careless;
  };

  const rows = [];
  let [row, cell, start] = [[], "", 0]; // `start`: of the line
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const end = c === '"' && !cell.trim() ? endOf(i, start) : -1;
    if (end >= 0) {
      cell = s.slice(i + 1, end).replaceAll('""', '"');
      i = end;
    } else if (c === separator) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      rows.push([...row, cell]);
      [row, cell, start] = [[], "", i + 1];
    } else cell += c;
  }
  rows.push([...row, cell]);
  // ="0123" and '-12.50 are how such files keep Excel from reading a text as something else.
  return rows.map((cells) => cells.map((x) => clean(x).replace(/^="(.*)"$/, "$1").replace(/^=(?=\d|$)|^'(?=[-+=@])/, ""))).filter((cells) => cells.some(Boolean));
}

const hasNumbers = (cells) => cells.some((x) => readDate(x) || readAmount(x)?.value);
const asCells = (cells) => cells.map((text, i) => ({ text, x1: i, x2: i }));

/** How large a share of what the rows have in column `i` fits. */
const share = (rows, i, fits) => {
  const filled = rows.map((cells) => cells[i]).filter(Boolean);
  return filled.length ? filled.filter(fits).length / filled.length : 0;
};
const isDate = (text) => !!readDate(text);

/**
 * What the columns of a file without names (or with names we don't know) hold, from what is in
 * them: one list of columns for every way in which that may be meant.
 */
function columnsByContent(all) {
  const rows = all.filter((cells) => cells.some(isDate) && cells.some((x) => readAmount(x)));
  const width = Math.max(0, ...rows.map((cells) => cells.length));
  const columns = Array.from({ length: width }, (_, i) => ({ x1: i, x2: i, rank: 2, role: null }));
  const date = columns.find(({ x1 }) => share(rows, x1, isDate) > 0.7);
  if (!date) return [];
  date.role = "date";
  const amounts = columns.filter((c) => !c.role && share(rows, c.x1, (x) => readAmount(x)) > 0.7 && share(rows, c.x1, (x) => /[.,]\d{2}\D*$|^\D*0\D*$/.test(x)) > 0.5);
  if (!amounts.length) return [];
  for (const column of columns) if (!column.role && !amounts.includes(column) && share(rows, column.x1, (x) => /[a-z\u3400-\u9fff]{3}/i.test(x)) > 0.5) column.role = "text";
  const both = amounts.length > 1 && rows.some((cells) => amounts.slice(0, 2).every(({ x1 }) => readAmount(cells[x1])?.value));
  const ways = amounts.length > 2 ? [["out", "in", "balance"], ["in", "out", "balance"]] : amounts.length === 1 ? [["amount"]] : both ? [["amount", "balance"]] : [["out", "in"], ["in", "out"]];
  return ways.map((roles) => columns.map((column) => (amounts.includes(column) ? { ...column, role: roles[amounts.indexOf(column)] ?? "other" } : column)));
}

/**
 * The names in two rows as one: "Amount (RM)" above "Debit" and "Credit". What stands above
 * several columns has its text in the first of them. `grew`: with the upper one they say something else.
 */
function joined(upper, lower) {
  const roles = (cells) => new Set(cells.map(roleOf).filter(Boolean)).size;
  const isUpper = roles(upper) > roles(lower); // names more: the other one only adds to it
  let grew = false;
  const names = Array.from({ length: Math.max(upper.length, lower.length) }, (_, c) => {
    const low = lower[c] ?? "";
    const up = upper[c] || (roleOf(low) === "amount" && upper.slice(0, c).filter(Boolean).pop()) || "";
    if (!up || !low) return up || low;
    const one = isUpper ? joinNames(up, low, false) : joinNames(low, up);
    grew ||= !!one?.grew;
    return one?.text ?? (isUpper && upper[c] ? up : low);
  });
  return { names, grew };
}

/**
 * The columns that the row `i` names: { columns, height }, or null, also when it is only the title
 * above them. Their names may take two rows. A column for the date may have a name we don't know.
 */
function namesAt(rows, i) {
  if (hasNumbers(rows[i])) return null;
  const read = (cells, height, grew = false) => {
    const columns = columnsNamed(asCells(cells), { dateless: true });
    if (!columns) return null;
    if (columns.length && !columns.some(({ role }) => role === "date")) {
      const next = rows.slice(i + height, i + height + 40);
      const date = cells.filter(Boolean).length > 2 && columns.find(({ role, x1 }) => !isMoney({ role }) && share(next, x1, isDate) > 0.7);
      if (!date) return null;
      date.role = "date";
    }
    return { columns, height, grew };
  };
  const one = read(rows[i], 1);
  const below = rows[i + 1] && !hasNumbers(rows[i + 1]) && rows[i + 1].every(isName) ? rows[i + 1] : null;
  if (!below) return one;
  const { names, grew } = joined(rows[i], below);
  const both = read(names, 2, grew);
  if (one) return both && saysMuch(both.columns) > saysMuch(one.columns) ? both : one;
  const alone = both && read(below, 2);
  const more = alone ? saysMuch(both.columns) - saysMuch(alone.columns) : 1;
  return more > 0 || (!more && grew) ? both : null;
}

const NO_TEXT = /branch|cawangan|channel|saluran|location|country|negara|code|\bkod\b|\bid\b/i;
/** Where no name tells which column says what it was for: the one with the most to say in the `rows`. */
function findText(columns, rows) {
  const says = ({ x1 }) => {
    const said = rows.map((cells) => cells[x1] ?? "").filter((cell) => /\p{L}{2}/u.test(cell) && !readDate(cell));
    return said.length * 2 < rows.length ? 0 : new Set(said).size;
  };
  if (columns.some(({ role }) => ["text", "payer", "payee"].includes(role))) return;
  const kind = Math.max(0, ...columns.filter(({ role }) => role === "kind").map(says));
  const rest = columns.filter(({ role, text }) => (!role || role === "ref") && !NO_TEXT.test(text)).map((column) => ({ column, n: says(column) - (column.role ? 0.5 : 0) }));
  const best = rest.reduce((a, b) => (!a || b.n > a.n ? b : a), null);
  if (best?.n > kind) best.column.role = "text";
}

/** A row as finish() in js/statement.js takes it, or null when it is no transaction. */
function asStep(cells, columns, table) {
  const all = (role) => columns.filter((c) => c.role === role).map((c) => cells[c.x1]).filter(Boolean);
  const dates = columns.filter((c) => c.role === "date").sort((a, b) => b.rank - a.rank).map((c) => readDate(cells[c.x1] ?? "", { packed: true })).filter(Boolean);
  const step = { date: dates[0] ?? null, table, side: all("side")[0] ?? "", status: all("status").join(" "), kind: all("kind").join(" "), category: all("category")[0] ?? "", text: [...new Set(all("text"))].join(" ") };
  for (const role of ["out", "in", "amount", "balance", "source"]) {
    const read = all(role).map(readAmount).find(Boolean);
    if (read) step[role] = read;
  }
  if (step.source && (!step.amount || inOrOut(step.side) < 0)) step.amount = step.source; // what left, in its own currency
  step.text ||= all(inOrOut(step.side) < 0 ? "payee" : "payer").join(" ");
  if (!["out", "in", "amount", "balance"].some((role) => step[role])) return null;
  if (dates.length) return step;
  const opening = cells.find(isOpening);
  if (opening) return { ...step, kind: "", text: opening };
  // "Total, , 2978.60": no date where one should be. Many print it only once a day, though.
  if (all("date").length) return /^\d/.test(all("date")[0]) ? { ...step, unread: true } : null;
  const said = `${step.kind} ${step.text}`.trim();
  return said && !isSum(said) ? step : null;
}

const textOf = (rows) => rows.map((cells) => cells.join(" ")).join("\n");

/** 3,000.00 without quotes, in a row that got too long by it: in one piece again. */
function joinThousands(cells, width) {
  const joined = [];
  for (const cell of cells) {
    if (cells.length > width && /^\d{3}(?:\.\d{2}\D*)?$/.test(cell) && /^[-+(]?(?:rm)?\d{1,3}(?:,\d{3})*$/i.test(joined[joined.length - 1] ?? "")) joined[joined.length - 1] += `,${cell}`;
    else joined.push(cell);
  }
  return joined.length >= width ? joined : cells;
}

/** The transactions in the rows of each sheet, as finish() takes them: { steps, card, head, above, names }. */
export function stepsOfRows(sheets) {
  const steps = [];
  let mentioned = 0; // a card, in a sheet without names
  const above = [];
  const names = [];
  for (const sheet of sheets) {
    const rows = sheet.map((cells) => cells.map(clean)); // a web page may have spaces and line breaks around each text
    let columns = null;
    let start = 0;
    const from = above.length;
    for (let i = 0; i < rows.length; i++) {
      const named = namesAt(rows, i);
      if (named) {
        ({ columns } = named);
        if (columns.length) {
          findText(columns, rows.slice(i + named.height, i + named.height + 60));
          above.push(rows.slice(start, i));
          names.push(rows.slice(i, i + named.height));
          start = i + named.height;
        }
        i += named.height - 1;
      } else if (columns?.length) {
        const step = asStep(joinThousands(rows[i], columns.length), columns, above.length - 1);
        if (step) { steps.push(step); start = i + 1; }
      }
    }
    if (above.length > from) continue;
    // Without names: of the ways in which it may be meant, the one in which the balances add up.
    const card = cardIn(textOf(rows.slice(0, 20)));
    const ways = columnsByContent(rows).map((list) => {
      const own = rows.map((cells) => asStep(cells, list, above.length)).filter(Boolean);
      const { good, bad, unlikely } = check(own.map((step) => ({ ...signed(step, { ...step, plain: plainOf(own) }), way: wayOf(step.text, card), table: 0 })), { card, order: orderOf(own) });
      return { own, good, score: good - bad - (unlikely ? 0.5 : 0) };
    });
    if (!ways.length) continue;
    mentioned = Math.max(mentioned, card);
    const best = ways.reduce((a, b) => (b.score > a.score ? b : a));
    const guess = ways.length > 1 && !best.good;
    above.push([]);
    names.push([]);
    steps.push(...best.own.map((step) => ({ ...step, guess })));
  }
  const head = textOf(above[0] ?? []);
  return { steps, card: Math.max(mentioned, cardIn(head, textOf(names.flat()))), head, above: above.map(textOf), names: names.map(textOf) };
}
