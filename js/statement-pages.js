// The transactions on the pages of a PDF, which are pieces of text, each with its place. Pure
// functions. What a column holds is told by its name, and which lines are about one transaction
// by the space between them.
import { check, orderOf, plainOf, signed } from "./statement-check.js?v=2";
import { cardIn, wayOf } from "./statement-ways.js?v=2";
import { FOOT, PRINTED, columnsNamed, daysIn, isClock, isMoney, isName, isOpening, isSum, joinNames, last, readAmount, readDate, roleOf, saysMuch } from "./statement-words.js?v=2";

const text = (cells) => cells.map((cell) => cell.text).join(" ");
const distance = (a, b) => Math.max(0, a.x1 - b.x2, b.x1 - a.x2);
const nearest = (list, cell) => list.reduce((a, b) => (!a || distance(b, cell) < distance(a, cell) ? b : a), null);
const middle = (numbers) => numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? null;
const cellOf = ({ words }) => ({ words, x1: words[0].x1, x2: last(words).x2, text: words.map((word) => word.text).join(" ") });

// ── Lines ───────────────────────────────────────────────────────────────────

/**
 * The words on a page in lines, from top to bottom: [{ y, size, cells }], where a cell is
 * words with no more than a space between them: { x1, x2, text, words }. An `item` is a piece
 * of text on one line: { text, x, y, width, size }, `y` counted from the top. A word is `glued`
 * to the one before if they come from the same piece.
 */
export function linesOf(items) {
  const lines = [];
  const sorted = items.filter((item) => item.text.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  for (const item of sorted) {
    let line = last(lines);
    if (!line || item.y - line.y > Math.max(2, Math.min(line.size, item.size) * 0.4)) lines.push(line = { y: item.y, size: item.size, words: [] });
    line.size = Math.max(line.size, item.size);
    const each = item.width / item.text.length; // of a character, on average
    let end = null;
    for (const { 0: word, index } of item.text.matchAll(/\S+/g)) {
      line.words.push({ text: word.normalize("NFKC"), x1: item.x + index * each, x2: item.x + (index + word.length) * each, glued: index - 1 === end });
      end = index + word.length;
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
      } else if (gap < size || word.glued) cell.words.push(word);
      else cells.push({ words: [word] });
    }
    return { y, size, cells: cells.map(cellOf) };
  });
}

// ── The names of the columns ────────────────────────────────────────────────

/** How wide a space between two pieces of text is, mostly. 0 where a text comes in one piece. */
function spaceIn(lines) {
  const inside = lines.flatMap(({ cells }) => cells.flatMap(({ words }) => words.slice(1).map((word, i) => ({ word, gap: word.x1 - words[i].x2 }))));
  const gaps = inside.filter(({ word }) => !word.glued).map(({ gap }) => gap).sort((a, b) => a - b);
  return gaps.length < inside.length * 0.9 ? 0 : gaps[Math.floor(gaps.length / 4)] ?? 0;
}
/** The words of a cell, cut wherever there is more than a space between them. */
function cutAtGaps({ words }, space) {
  const parts = [[words[0]]];
  words.slice(1).forEach((word, i) => { if (!word.glued && word.x1 - words[i].x2 >= space * 1.4) parts.push([word]); else last(parts).push(word); });
  return parts.map((list) => cellOf({ words: list }));
}

/**
 * The names in some lines as one line of cells: that of a column may take two or three of them.
 * What stands above names and is no part of one is left out. `grew`: with what the first line has
 * in it, one of them says something else.
 */
function stacked(lines) {
  const roles = lines.map(({ cells }) => new Set(cells.map((cell) => roleOf(cell.text)).filter(Boolean)).size);
  const base = lines.reduce((a, _, i) => (roles[i] - roles[a] || lines[i].cells.length - lines[a].cells.length) >= 0 ? i : a, 0);
  const names = lines[base].cells.map(({ x1, x2, text: said }) => ({ x1, x2, text: said }));
  let grew = false;
  const isNew = ({ text: said }) => roleOf(said) && !names.some((name) => roleOf(name.text) === roleOf(said));
  const add = (cells) => names.push(...cells.filter(({ text: said }) => roleOf(said) || isName(said)));
  const known = []; // what stands alone in a line that says nothing new
  // From the line that names most to those around it, first to those below.
  const others = [...lines.keys()].filter((i) => i !== base).sort((a, b) => (b > base) - (a > base) || Math.abs(a - base) - Math.abs(b - base));
  for (const i of others) {
    const alone = [];
    let isNames = i > base;
    for (const { x1, x2, text: said } of lines[i].cells) {
      const under = names.filter((name) => distance(name, { x1, x2 }) === 0);
      if (!under.length) alone.push({ x1, x2, text: said });
      for (const name of under) { // or above several: "Amount" above "Debit" and "Credit"
        const one = joinNames(name.text, said, i < base);
        if (!one) continue;
        name.text = one.text;
        if (under.length === 1) Object.assign(name, { x1: Math.min(name.x1, x1), x2: Math.max(name.x2, x2) });
        isNames ||= one.grew;
        grew ||= one.grew && (i === 0 || base === 0);
      }
    }
    // Above a gap: the name of a column in one line, unless it is a title. That says nothing new.
    if (isNames || alone.some(isNew)) add(alone); else known.push(alone);
  }
  // Now it may: "Butiran Transaksi", since the other "Transaksi" turned out to be a "Tarikh Transaksi".
  for (const alone of known) if (alone.some(isNew)) add(alone);
  return Object.assign(names.sort((a, b) => a.x1 - b.x1), { grew });
}

const hasNumbers = ({ cells }) => cells.some((cell) => readDate(cell.text) || readAmount(cell.text)?.value || daysIn(cell.text).length || cell.words.some((word) => PRINTED.test(word.text)));

/** The columns named in some lines, also where their names nearly touch: { columns, grew }, or null when there are none. */
function columnsIn(lines, { space, dateless }) {
  const cut = lines.map((line) => ({ ...line, cells: line.cells.flatMap((cell) => cutAtGaps(cell, space)) }));
  const read = (some) => {
    const names = stacked(some);
    const columns = columnsNamed(names, { needsText: true, dateless });
    return columns && { columns, grew: names.grew };
  };
  const whole = read(lines);
  const more = cut.some(({ cells }, i) => cells.length > lines[i].cells.length) && read(cut);
  return more && (!whole || saysMuch(more.columns) > saysMuch(whole.columns)) ? more : whole;
}

/** The columns that the lines from `i` on name, if all of them belong to the names: { columns, height, grew }, or null. */
function namesFrom(lines, i, how) {
  let best = null;
  for (let height = 1; height <= 7 && i + height <= lines.length; height++) {
    const line = lines[i + height - 1];
    if (hasNumbers(line) || (height > 1 && (line.page !== lines[i].page || line.y - lines[i + height - 2].y > line.size * 2.5))) break;
    // Four lines, three of them before a table is named. More only where they lie half a line apart.
    if (height > (best ? 4 : 3) && line.y - lines[i].y > line.size * (best ? 4 : 3)) break;
    // What follows the names is about the first transaction, unless it is names, too.
    if (best && !line.cells.every((cell) => isName(cell.text))) break;
    const read = columnsIn(lines.slice(i, i + height), how);
    if (!read && !best) continue;
    best = { ...(!read || (best && saysMuch(read.columns) < saysMuch(best.columns)) ? best : read), height };
  }
  return best;
}

/** The columns named from line `i` on: { columns, height }, or null, also when that line is only the title above them. */
function namesAt(lines, i, how) {
  const best = namesFrom(lines, i, how);
  if (!best || columnsIn([lines[i]], how)) return best;
  for (let n = 1; n < best.height; n++) {
    const below = namesFrom(lines, i + n, how);
    const more = below ? saysMuch(best.columns) - saysMuch(below.columns) : 1;
    if (more < 0 || (!more && !best.grew)) return null;
  }
  return best;
}

/**
 * The tables in the lines: [{ columns, names, lines }], the first without columns: what stands
 * above them. The names mostly come again on every page; then the columns are the same object.
 * `dateless`: also where no column is called a date.
 */
function tablesOf(lines, how) {
  const tables = [{ columns: null, names: [], lines: [] }];
  for (let i = 0; i < lines.length; i++) {
    const named = namesAt(lines, i, how);
    const before = last(tables);
    if (!named) { before.lines.push(lines[i]); continue; }
    const names = lines.slice(i, i + named.height);
    i += named.height - 1;
    const under = last(before.names);
    // The same names once more, in another language: those that say more count.
    if (under && under.page === names[0].page && names[0].y - under.y < under.size * 6 && !before.lines.some(hasNumbers)) {
      if (saysMuch(named.columns) >= saysMuch(before.columns)) before.columns = named.columns;
      Object.assign(before, { names: [...before.names, ...names], lines: [] });
    } else tables.push({ columns: named.columns, names, lines: [] });
  }
  const known = [];
  const alike = (a, b) => a.length === b.length && a.every((c, n) => c.role === b[n].role && Math.abs(c.x1 - b[n].x1) < 4 && Math.abs(c.x2 - b[n].x2) < 4);
  for (const table of tables.slice(1)) {
    const same = known.find((columns) => alike(columns, table.columns));
    if (same) table.columns = same;
    else known.push(table.columns);
  }
  return tables;
}

// ── What a line says ────────────────────────────────────────────────────────

/**
 * Takes the dates out of the cells of a line: [{ date, x1, x2 }], at most two. They stand under
 * the names of their columns, or at the start of the line when there are no names.
 */
function takeDates(cells, columns, { short, packed }) {
  const found = [];
  const near = columns?.filter(({ role }) => role === "date") ?? [];
  const isNear = (place, isNumber) => { // 280484 nearer to the name of another column: the number of a cheque
    const off = Math.min(...near.map((column) => distance(column, place)));
    return off < 25 && !(isNumber && columns.some((column) => distance(column, place) < off));
  };
  for (let c = 0; c < cells.length && found.length < 2; c++) {
    let { words } = cells[c];
    while (words.length && found.length < 2) {
      const said = words.map((word) => word.text).join(" ");
      const date = readDate(said, { short, packed: packed && near.length > 0 });
      const taken = date && said.slice(0, date.length).trim().split(" ").length;
      const place = date && { x1: words[0].x1, x2: words[taken - 1].x2 };
      const more = date && said.slice(date.length).split(" ")[0]; // 20261005CIBBMYKL010 is no date
      if (!date || (more && /^[\p{L}\d]/u.test(more) && !isClock(more)) || (near.length && !isNear(place, /^\d+$/.test(said.slice(0, date.length))))) break;
      found.push({ date, ...place });
      words = words.slice(taken);
      while (words.length && isClock(words[0].text.replace(/^[ap]\.?m\.?$/i, "0:00"))) words = words.slice(1);
    }
    cells[c] = words.length ? cellOf({ words }) : null;
    if (near.length) continue;
    // Only a number of the line, or the other date, may stand before a date.
    if (found.length ? cells[c] : !/^\d{0,4}\.?$/.test(cells[c]?.text ?? "")) break;
  }
  for (let c = cells.length - 1; c >= 0; c--) if (!cells[c] || (found.length && !near.length && cells[c].x2 <= found[0].x1)) cells.splice(c, 1);
  return found;
}

const MARK = /^(?:[-+−–]|cr|dr|od)$/i;
const SIGN = /^(?:[-+−–]|[-+−–]?(?:rm|myr))$/i;

/** Takes the amounts out of a line's cells: [{ value, sign, x1, x2, inText }]. */
function takeAmounts(cells, size, columns) {
  const amounts = [];
  const money = columns?.filter(isMoney) ?? [];
  const from = columns ? Math.min(...money.map(({ x1 }) => x1)) - 10 : 0;
  const close = (a, b) => a && b && b.x1 - a.x2 < size * 0.8;
  for (const cell of cells) {
    const kept = [];
    const { words } = cell;
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      if (!PRINTED.test(word.text) || word.x2 < from) { kept.push(word); continue; }
      const own = [word];
      while (SIGN.test(last(kept)?.text ?? "") && close(last(kept), own[0])) own.unshift(kept.pop());
      if (MARK.test(words[i + 1]?.text ?? "") && close(word, words[i + 1])) own.push(words[++i]);
      const mark = /(?:cr|dr|od|[-+−–])$/i.exec(word.text)?.[0].length ?? 0; // hangs over the edge that amounts share
      amounts.push({
        ...readAmount(own.map((w) => w.text).join("")), x1: word.x1, x2: word.x2 - (word.x2 - word.x1) * (mark / word.text.length),
        inText: kept.length > 0, back: () => { cell.words = [...(cell.words ?? []), ...own].sort((a, b) => a.x1 - b.x1); },
      });
    }
    cell.words = kept;
  }
  // Marks and "RM" may stand apart from the amount, at the edge of its column. Where money out and
  // money in have a column each, "-" is what an empty one says.
  const alone = (cell) => cell.words.length === 1 && cell.words[0];
  const both = ["out", "in"].every((role) => money.some((column) => column.role === role));
  for (const cell of cells) {
    const word = alone(cell);
    if (!word || !(MARK.test(word.text) || SIGN.test(word.text))) continue;
    const before = last(amounts.filter((a) => a.x2 <= word.x1 + 1)), after = amounts.find((a) => a.x1 >= word.x2 - 1);
    if (/^(?:cr|dr|od)$/i.test(word.text)) {
      if (!before || word.x1 - before.x2 > size * 6) continue;
      before.sign ||= readAmount(`1${word.text}`).sign;
    } else {
      const column = nearest(columns ?? [], word);
      if (!after || (columns ? !money.includes(column) : after.x1 - word.x2 > size * 6)) continue;
      if (!both && /^[-+−–]/.test(word.text) && nearest(columns ?? [], after) === column) after.sign ||= readAmount(`${word.text}1`).sign;
    }
    cell.words = [];
  }
  return amounts;
}

/** Where the texts in a column start, if at least two of its lines agree on that. */
function startOf(column, lines) {
  const times = new Map();
  for (const { x1 } of lines.flatMap(({ cells }) => cells)) if (x1 > column.x1 - 20 && x1 < column.x2) times.set(Math.round(x1), (times.get(Math.round(x1)) ?? 0) + 1);
  const [start, n] = [...times].reduce((a, b) => (b[1] > a[1] ? b : a), [null, 1]);
  return n > 1 ? start : null;
}

/**
 * Where the texts of two columns nearly touch, they look like one cell. So one that stands under
 * the names of both is cut between them, where there is more than a `space`. If they even come in
 * one piece, it is only known about where its words are: it is cut where the column starts.
 */
function cutCells({ cells, size }, columns, { space, starts }) {
  return cells.flatMap((cell) => {
    const under = columns.filter((column) => distance(column, cell) === 0);
    const parts = [];
    let { words } = cell;
    for (let i = 1; i < under.length; i++) {
      const start = starts.get(under[i]);
      const between = words.slice(1).map((word, n) => ({ n: n + 1, word, gap: word.x1 - words[n].x2, off: start == null ? Infinity : Math.abs(word.x1 - start) }));
      const widest = between.filter(({ n, word }) => !word.glued && word.x1 > under[i - 1].x2 && words[n - 1].x2 < under[i].x2).reduce((a, b) => (!a || b.gap > a.gap ? b : a), null);
      const closest = between.filter(({ word }) => word.glued).reduce((a, b) => (!a || b.off < a.off ? b : a), null);
      const cut = widest && widest.gap >= space * 1.4 ? widest : closest?.off < size ? closest : null;
      if (!cut) continue;
      parts.push(words.slice(0, cut.n));
      words = words.slice(cut.n);
    }
    return [...parts, words].map((list) => cellOf({ words: list }));
  });
}

/** A line of a table taken apart: with its `dates`, its `amounts`, and the `cells` that are left. */
function takeApart(line, columns, { space, starts, ...how }) {
  const cells = columns ? cutCells(line, columns, { space, starts }) : line.cells.map((cell) => ({ ...cell }));
  const dates = takeDates(cells, columns, how);
  const amounts = takeAmounts(cells, line.size, columns);
  // Something else where the date should be, and not only the number of the line: better no date
  // than the one of the line above.
  const unread = !dates.length && !!columns?.some((column) => column.role === "date" && line.cells.some((cell) => distance(column, cell) === 0 && /\d/.test(cell.text) && !/^\d{1,3}\.?$/.test(cell.text) && !isClock(cell.text)));
  return { ...line, dates, amounts, cells, unread };
}

/**
 * How the dates are written: { short, packed }. `short`: two digits after the name of a month are
 * the year; else a text starts with them: 04 OCT 99 SPEEDMART. `packed`: six digits are a date.
 */
function writtenAs(tables, today) {
  const dates = tables.flatMap(({ columns, lines }) => lines.flatMap(({ cells }) => takeDates(cells.map((cell) => ({ ...cell })), columns, { short: true, packed: true }).map(({ date }) => date)));
  const year = Number(today.slice(0, 4));
  const mostly = (list, form) => list.filter((date) => date[form] && date.y <= year + 1 && date.y > year - 15).length >= list.length * 0.9;
  return { short: mostly(dates.filter((date) => date.named || date.short), "short"), packed: mostly(dates, "packed") };
}

// ── Which lines are about one transaction ───────────────────────────────────

const same = (line) => text(line.cells).replace(/\d/g, "#");

/**
 * The lines of tables with the same columns in runs, { page, lines, sum }, between what stands
 * above the transactions, sums them up or ends the page. `sum`: such a line ended it.
 */
function runsOf(parts) {
  const dated = parts.flatMap(({ lines }) => lines.filter((line) => line.dates.length && line.cells.length));
  const left = middle(dated.map((line) => line.cells[0].x1)), dateEnd = middle(dated.map((line) => last(line.dates).x2));
  // Lines at the left edge, where the dates stand and not what is said, are none of the table.
  const outside = (line) => left > dateEnd && line.cells.length && line.cells[0].x1 < dateEnd - 2 && !isClock(line.cells[0].text);
  const runs = [];
  for (const part of parts) {
    const end = part.lines.map((line) => line.dates.length > 0).lastIndexOf(true);
    const beside = (line, n) => n > 0 && line.y - part.lines[n - 1].y < line.size * 0.95; // half a line lower: part of the same
    let [run, ended, top] = [null, false, true];
    part.lines.forEach((line, n) => {
      const said = text(line.cells);
      const counts = line.amounts.length > 0;
      if (line.dates.length) ended = false;
      else {
        // Without an amount, such words end the transactions only below the last one with a date.
        const below = n > end && !beside(line, n);
        const sum = !!said && isSum(said) && (counts ? !isOpening(said) : below);
        if (sum || (!counts && below && (ended || FOOT.test(said)))) {
          if (sum && run) run.sum = true;
          [ended, run] = [true, null];
          return;
        }
        if (!counts && outside(line)) return;
      }
      if (left > dateEnd) line.cells = line.cells.filter((cell) => cell.x2 > dateEnd || !isClock(cell.text)); // the time under the date
      line.late = ended;
      if (!run) runs.push(run = { page: line.page, table: part.table, top, sum: false, lines: [] });
      top = false;
      run.lines.push(line);
    });
  }
  return runs;
}

/**
 * Puts the lines of the runs together that are about one transaction: a list of { lines, anchor },
 * where the `anchor` is the line with the amounts. What more there is to say stands `below` it
 * mostly. Some print the amounts at the end of the text, then it stands `above`, and some in the
 * middle (`around`). Which of these it is, is told by the space between the lines.
 */
function together(runs, elsewhere) {
  const gap = (run, n) => run.lines[n].y - run.lines[n - 1].y;
  for (const run of runs) run.at = run.lines.flatMap((line, i) => (line.amounts.length ? [i] : []));
  const pairs = runs.flatMap((run) => run.at.slice(1).map((j, n) => ({ run, i: run.at[n], j })));
  const lone = (line) => line.dates.length > 0 && !line.amounts.length; // a date without an amount
  const all = runs.flatMap((run) => run.lines);
  const anchors = all.filter((line) => line.amounts.length);

  // Each date on the line below its amount (Wise), rather than above it.
  const first = runs.find((run) => run.at.length);
  if (!first) return [];
  const datesBelow = !anchors.some((line) => line.dates.length) && first.lines.slice(0, first.at[0]).every((line) => !lone(line)) && all.filter(lone).length >= anchors.length * 0.8;
  const cuts = (line) => lone(line) && !datesBelow;

  const inner = pairs.filter(({ run, i, j }) => j - i > 1 && !run.lines.slice(i + 1, j).some(cuts));
  const steps = middle(pairs.filter(({ i, j }) => j - i === 1).map(({ run, j }) => gap(run, j)));
  const within = middle(runs.flatMap((run) => run.lines.flatMap((line, n) => (line.amounts.length || run.lines.length < 2 ? [] : [Math.min(n ? gap(run, n) : Infinity, n + 1 < run.lines.length ? gap(run, n + 1) : Infinity)]))));
  const attached = (space) => within != null && space <= within * 1.1 && (steps == null || space < steps * 0.95);

  /** The first line of the next transaction, between the amounts in the lines i and j. */
  const cutOf = ({ run, i, j }, layout) => {
    const date = run.lines.findIndex((line, n) => n > i && n < j && cuts(line));
    if (date > 0) return date;
    if (layout === "above") return i + 1;
    let cut = j;
    if (layout === "around") for (let n = j - 1; n > i; n--) if (gap(run, n) > gap(run, cut) + 0.1) cut = n;
    return cut;
  };
  const wrong = (layout) => {
    const votes = inner.map((pair) => {
      const cut = cutOf(pair, layout);
      const others = Array.from({ length: pair.j - pair.i }, (_, n) => pair.i + 1 + n).filter((n) => n !== cut).map((n) => gap(pair.run, n));
      return gap(pair.run, cut) < Math.max(...others) - 0.6;
    });
    for (const run of runs) {
      const n = layout === "below" ? run.at[0] : last(run.at) + 1; // text right before the first amount, or right after the last one
      if (run.at.length && n > 0 && n < run.lines.length && !run.lines[layout === "below" ? n - 1 : n].dates.length) votes.push(attached(gap(run, n)));
    }
    return votes.filter(Boolean).length / Math.max(1, votes.length);
  };
  // A date with a text, and the amount only further down.
  const split = runs.flatMap((run) => run.lines.filter((line, n) => cuts(line) && line.cells.length && !(run.lines.slice(n + 1).find((next) => next.amounts.length || next.dates.length) ?? line).dates.length)).length;
  const whole = pairs.filter(({ run, i, j }) => run.lines[i].dates.length && j - i > 1 && !run.lines[i + 1].dates.length).length;
  const layouts = split && split >= (split + whole) * 0.2 ? ["above", "below"] : ["below", "above"];
  const layout = layouts.find((one) => wrong(one) <= 0.1) ?? "around";

  // In the middle: all that isn't as far away as the next transaction is.
  const between = middle(pairs.map((pair) => gap(pair.run, cutOf(pair, "around"))));
  const most = (line) => (layout === "around" ? (between ? between * 0.9 : line.size * 1.7) : line.size * 2.2);

  const blocks = [];
  let waiting = []; // the text at the end of a page, about an amount on the next one
  for (const [r, run] of runs.entries()) {
    const { lines, at } = run;
    const ends = at.map((i, n) => (n + 1 < at.length ? cutOf({ run, i, j: at[n + 1] }, layout) : i + 1));
    const goOn = (n, step) => { while (n + step >= 0 && n + step < lines.length && !lines[n + step].amounts.length && !cuts(lines[n + step]) && gap(run, Math.max(n, n + step)) <= most(lines[n])) n += step; return n; };
    let start = 0;
    if (at.length) {
      const date = lines.findIndex((line, n) => n < at[0] && cuts(line));
      start = date >= 0 ? date : layout === "below" ? at[0] : goOn(at[0], -1);
      if (layout !== "above") ends[at.length - 1] = goOn(last(at), 1) + 1;
    }
    // Text that goes on on the next page. What stands at the top of several pages is no such text.
    const before = runs[r - 1];
    const above = (at.length ? lines.slice(0, start) : lines).filter((line) => !line.dates.length && !elsewhere.has(same(line)));
    if (layout !== "above" && run.top && above.length <= 6 && before && !before.sum && before.page === run.page - 1 && blocks.length) last(blocks).lines.push(...above);
    at.forEach((i, n) => {
      const block = { anchor: lines[i], table: run.table, lines: lines.slice(n ? ends[n - 1] : start, ends[n]) };
      if (!n && layout === "above") block.lines.unshift(...waiting);
      blocks.push(block);
    });
    waiting = layout === "above" && at.length ? lines.slice(last(ends)) : [];
  }
  return blocks;
}

// ── Amounts and texts in their columns ──────────────────────────────────────

/** Every way to put `n` groups, in order, into `m` columns, in order: [column of the 1st, of the 2nd …]. */
function* waysToPlace(n, m, from = 0) {
  if (!n) { yield []; return; }
  for (let first = from; first < m; first++) for (const rest of waysToPlace(n - 1, m, first)) yield [first, ...rest];
}

/** An amount in the middle of a text is part of it, unless it ends where the others do. */
function settleAmounts(lines) {
  const ends = lines.flatMap(({ amounts }) => amounts.filter((a) => !a.inText).map((a) => a.x2));
  for (const line of lines) {
    line.amounts = line.amounts.filter((a) => {
      if (!a.inText || ends.some((x) => Math.abs(x - a.x2) < 3)) return true;
      a.back();
      return false;
    });
    line.cells = line.cells.filter(({ words }) => words.length).map(cellOf);
  }
}

/** How badly amounts that end at one place go with a name: they stand under it, or right of it as far as to the next one. */
function misfit(amounts, column, money) {
  if (amounts.filter((a) => distance(a, column) === 0).length * 2 >= amounts.length) return 0;
  const place = { x1: middle(amounts.map((a) => a.x1)), x2: middle(amounts.map((a) => a.x2)) };
  const right = place.x1 >= column.x2;
  const next = money.some((c) => c !== column && (right ? c.x1 > column.x1 && c.x1 < place.x1 : c.x2 < column.x2 && c.x2 > place.x2));
  return (next ? 10 : right ? 0.5 : 1.5) + distance(place, column) / 100;
}

/**
 * Finds the column of every amount. Amounts of a column end at the same place, but its name may
 * stand to the left of that, nearer to the next column. So the amounts are put in groups by
 * where they end, and of all ways to give the groups to the columns, from left to right, the
 * one counts in which the balances add up best, then the one that fits the names.
 */
function placeAmounts(blocks, columns, card) {
  const amountsOf = (block) => block.anchor.amounts;
  const groups = [];
  for (const x of blocks.flatMap((block) => amountsOf(block).map((a) => a.x2)).sort((a, b) => a - b)) if (groups.length && x - last(last(groups)) < 14) last(groups).push(x); else groups.push([x]);
  const groupOf = (a) => groups.findIndex((g) => a.x2 <= last(g));
  const inGroup = groups.map((_, g) => blocks.flatMap((block) => amountsOf(block).filter((a) => groupOf(a) === g)));
  const order = orderOf(blocks.map((block) => ({ date: block.date, table: block.table })));
  // Without names: the ways in which statements put them.
  const words = blocks.map(({ lines }) => wayOf(lines.map((line) => text(line.cells)).join(" "), card));
  // Where the names tell money out from money in, they count for more than the words of the rows.
  const named = ["out", "in"].every((role) => columns?.some((column) => column.role === role));
  const ways = columns ? [columns.filter(isMoney)] : [["amount"], ["amount", "balance"], ["out", "in", "balance"], ["in", "out", "balance"], ["out", "in"]].map((roles) => roles.map((role) => ({ role })));
  const tried = [];
  for (const money of ways) {
    for (const way of waysToPlace(Math.min(groups.length, 7), money.length)) {
      let off = columns ? way.reduce((sum, c, g) => sum + misfit(inGroup[g], money[c], money), 0) : money.length;
      const read = blocks.map((block) => {
        const numbers = {};
        for (const a of amountsOf(block)) {
          const { role } = money[way[groupOf(a)]] ?? last(money);
          if (numbers[role]) off += 20;
          numbers[role] = a;
        }
        return numbers;
      });
      const plain = plainOf(read);
      const checked = check(read.map((numbers, i) => ({ ...signed(numbers, { plain }), way: words[i], table: blocks[i].table })), { card, order });
      tried.push({ score: checked.good * 10 - (checked.bad + checked.starts.size) * 3 - (checked.good && checked.unlikely ? (named ? 0.4 : 4) : 0) - off, read, roles: way.map((c) => money[c].role).join() });
    }
  }
  const best = tried.reduce((a, b) => (!a || b.score > a.score ? b : a), null);
  // Without the names of the columns and without balances nothing tells what came in.
  const guess = tried.some((way) => way !== best && way.score > best.score - 0.8 && way.roles !== best.roles);
  blocks.forEach((block, i) => Object.assign(block, { numbers: best?.read[i] ?? {}, guess }));
}

/** A transaction with its texts sorted into their columns, as finish() in js/statement.js takes it. */
function asStep({ anchor, lines, date, numbers, guess, table }, columns) {
  const near = columns?.filter(({ role }) => role && role !== "date" && !isMoney({ role })) ?? [];
  const texts = { text: [], kind: [], status: [], side: [], category: [] };
  // Column by column, so that what is written over several lines stays together. A number under a
  // name that says nothing ("S/N"), or under the date, is left out.
  const placed = lines.flatMap((line) => line.cells).filter((cell) => /\D/.test(cell.text) || !columns || ![null, "date"].includes(nearest(columns, cell).role)).map((cell) => ({ cell, column: nearest(near, cell) }));
  for (const column of near.length ? near : [null]) {
    for (const { cell } of placed.filter((p) => p.column === column)) texts[column?.role ?? "text"]?.push(cell.text);
  }
  const joined = Object.fromEntries(Object.entries(texts).map(([role, list]) => [role, list.join(" ")]));
  return { date, unread: anchor.unread && !date, ...numbers, ...joined, table, page: anchor.page, guess, late: anchor.late };
}

/**
 * The transactions on the pages, as finish() in js/statement.js takes them, and the text above
 * them: { steps, card, head, above, names }, the last two being what stands over each table and
 * what its columns are called. `card`: whether it is a card's, as cardIn() says.
 */
export function stepsOfPages(pages, { today }) {
  const lines = pages.flatMap((items, page) => linesOf(items).map((line) => ({ ...line, page }))).filter((line) => /[\p{L}\p{N}]/u.test(text(line.cells)));
  const space = spaceIn(lines);
  const ofMoves = ({ columns }) => columns?.length;
  let tables = tablesOf(lines, { space });
  if (!tables.some(ofMoves)) tables = tablesOf(lines, { space, dateless: true });
  const named = tables.some(ofMoves);
  if (!named) tables = [{ columns: null, names: [], lines }];
  const how = { ...writtenAs(tables.slice(named ? 1 : 0), today), space };
  const start = named ? lines.indexOf(tables.find(ofMoves).names[0]) : lines.findIndex((line) => {
    const { dates, amounts } = takeApart(line, null, how);
    return dates.length && amounts.length;
  });
  if (start < 0) return { steps: [], card: 0, head: "", above: [], names: [] };
  const head = lines.slice(0, start);
  if (!named) tables[0].lines = lines.slice(start);

  // Each table's lines page by page. On a page with names, what stands above them says nothing about transactions.
  const parts = [];
  const above = tables.map(() => []);
  tables.forEach((table, t) => {
    // What stands above all tables, or in one that isn't of transactions.
    if (named && !ofMoves(table)) return void above[t + 1]?.push(...table.names, ...table.lines);
    const starts = new Map(table.columns?.map((column) => [column, startOf(column, table.lines)]));
    const byPage = new Map();
    for (const line of table.lines) byPage.set(line.page, [...(byPage.get(line.page) ?? []), line]);
    for (const [page, list] of byPage) {
      const taken = list.map((line) => takeApart(line, table.columns, { ...how, starts }));
      const next = tables[t + 1]?.names[0];
      if (next?.page === page && page !== table.names[0]?.page && !taken.some((line) => line.dates.length && line.amounts.length)) above[t + 1].push(...list);
      else parts.push({ table: t, page, columns: table.columns, lines: taken });
    }
  });
  const card = cardIn(textOfLines(head), textOfLines(tables.filter(ofMoves).flatMap((table) => table.names)));

  // What stands above the first transaction on page after page isn't about one of the page before.
  const counts = (line) => line.dates.length > 0 || line.amounts.length > 0;
  const tops = parts.map(({ lines: list }) => new Set(list.slice(0, Math.max(0, list.findIndex(counts))).map(same)));
  const elsewhere = new Set(tops.flatMap((top) => [...top]).filter((key) => {
    const times = tops.filter((top) => top.has(key)).length;
    return times > 1 && (tops[0].has(key) || times >= Math.max(3, tops.length * 0.6));
  }));
  // Nor is what stands in the same place at the foot of the pages.
  const place = (line) => `${Math.round(line.y)} ${same(line)}`;
  const feet = parts.map(({ lines: list }) => new Set(list.slice(list.map(counts).lastIndexOf(true) + 1).map(place)));
  for (const part of parts) part.lines = part.lines.filter((line) => counts(line) || feet.filter((foot) => foot.has(place(line))).length < Math.max(2, parts.length * 0.6));

  const blocks = [];
  for (const columns of new Set(parts.map((part) => part.columns))) {
    const own = parts.filter((part) => part.columns === columns);
    settleAmounts(own.flatMap((part) => part.lines));
    const byRank = (date) => nearest(columns?.filter(({ role }) => role === "date") ?? [], date)?.rank ?? 0;
    const list = together(runsOf(own), elsewhere);
    for (const block of list) {
      const dates = block.anchor.dates.length ? block.anchor.dates : block.lines.flatMap((line) => line.dates);
      block.date = [...dates].sort((a, b) => byRank(b) - byRank(a))[0]?.date ?? null;
    }
    placeAmounts(list, columns, card);
    blocks.push(...list.map((block) => ({ at: block.anchor, step: asStep(block, columns) })));
  }
  blocks.sort((a, b) => a.at.page - b.at.page || a.at.y - b.at.y);
  return { steps: blocks.map(({ step }) => step), card, head: textOfLines(head), above: above.map(textOfLines), names: tables.map((table) => textOfLines(table.names)) };
}
const textOfLines = (lines) => lines.map((line) => text(line.cells)).join("\n");
