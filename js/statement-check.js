// Whether the amounts of a statement fit the balances it prints: that tells which came in and
// which went out, and that none is missing. Pure functions.
import { oddsOf } from "./statement-ways.js?v=2";

export const cents = (amount) => Math.round(amount * 100);

const OUT = /^(?:d|dr|debit|expenses?|out|withdrawals?|sent|spent|(?:transfer(?:red)?|money|paid) out|支出?|借方?|[转轉]?出)$/i;
const IN = /^(?:c|cr|credit|income|revenue|in|deposits?|received?|(?:transfer(?:red)?|money|paid) in|收入?|[贷貸]方?|[转轉]?入)$/i;
export const inOrOut = (word) => (OUT.test(word.trim()) ? -1 : IN.test(word.trim()) ? 1 : 0);

/** Whether the columns for money out and in count down: most amounts there have a minus. */
export function plainOf(list) {
  const mostly = (role) => {
    const read = list.map((numbers) => numbers[role]).filter((a) => a?.value);
    return read.filter((a) => a.sign < 0).length * 2 > read.length;
  };
  return { out: mostly("out"), in: mostly("in") };
}

/**
 * A transaction with its amount in cents and its direction: 1 in, -1 out, 0 when nothing tells.
 * `told` is what did: the "columns" or the "marks" beside the amounts. A minus in a column for
 * money out or in turns it round, unless most have one there (`plain`, from plainOf()).
 */
export function signed({ out, in: into, amount, balance }, { side = "", kind = "", plain = {} } = {}) {
  const left = balance ? cents(balance.value) * (balance.sign || 1) : null;
  const under = (read, role, sign) => ({ cents: cents(read.value), sign: read.sign && (read.sign < 0) !== !!plain[role] ? -sign : sign, balance: left, told: "columns" });
  if (into?.value) return under(into, "in", 1);
  if (out?.value) return under(out, "out", -1);
  if (!amount?.value) return { cents: 0, sign: 0, balance: left, told: null };
  const said = inOrOut(side) || (amount.sign ? 0 : inOrOut(kind));
  return { cents: cents(amount.value), sign: said || amount.sign, balance: left, told: said ? "columns" : amount.sign ? "marks" : null };
}

/** How the dates run: 1 when the oldest comes first, -1 when it is the latest, 0 when they don't tell. */
export function orderOf(steps) {
  const [within, across] = [{ up: 0, down: 0 }, { up: 0, down: 0 }]; // a table, and from one to the next
  let before = null;
  for (const { date, table } of steps) {
    if (!date) continue;
    if (before) {
      let days = (date.m - before.date.m) * 31 + date.d - before.date.d;
      if (date.y && before.date.y) days += (date.y - before.date.y) * 372;
      else if (Math.abs(days) > 186) days = -days; // December, January
      const count = before.table === table ? within : across;
      if (days > 0) count.up++;
      if (days < 0) count.down++;
    }
    before = { date, table };
  }
  const { up, down } = within;
  if (up || down) return up > down * 3 ? 1 : down > up * 3 ? -1 : 0;
  return across.up && !across.down ? 1 : 0; // where they go back, another account may begin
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

/**
 * Follows the balances both ways round, unless the `order` is known, and with the balance as money
 * or as a debt (`owed`): that of a card may be one (`card`, see cardIn() in js/statement-ways.js),
 * of others only where nothing else fits. Where both fit, the words of the rows tell (their `way`).
 * Another account may begin with an `opening` balance, or with a table that is `apart` from the one
 * before. Returns what follow() does, with `newestFirst`, `owed`, a `score`, and whether another
 * way fits as well but tells other directions: the other way round (`unclear`), or as money
 * instead of a debt, and the words hardly tell (`either`). `unlikely`: it isn't what they say.
 */
export function check(steps, { card = 0, order = 0, apart = () => true } = {}) {
  const ways = (order ? [order < 0] : [false, true]).flatMap((newestFirst) => [1, -1].map((owed) => {
    const list = steps.map((step) => ({ ...step, sign: step.sign * owed, step }));
    if (newestFirst) list.reverse();
    // Where another account may begin, in the order in which they are gone through.
    list.forEach((step, i) => { step.first = i > 0 && (step.opening || (step.table !== list[i - 1].table && apart(list[i - 1].table, step.table))); });
    const { good, bad, signs: told, starts } = follow(list);
    const signs = new Map([...told].map(([{ step }, sign]) => [step, sign * owed]));
    const odds = oddsOf(steps.map((step) => ({ sign: step.sign || (signs.get(step) ?? 0), way: step.way }))) - (card === 2 ? owed : 0);
    return {
      good, bad, newestFirst, owed: owed < 0, score: good - bad - starts.size / 2, signs, starts: new Set([...starts].map(({ step }) => step)),
      odds, unlikely: card ? odds < 0 : owed < 0,
    };
  }));
  const best = ways.reduce((a, b) => (b.score > a.score || (card && b.score === a.score && b.newestFirst === a.newestFirst && b.odds > a.odds) ? b : a));
  const others = ways.filter((way) => way.score === best.score && [...way.signs].some(([step, sign]) => best.signs.get(step) !== sign));
  const unclear = others.some((way) => way.newestFirst !== best.newestFirst && way.owed === best.owed);
  return { ...best, unclear, either: card > 0 && best.odds < 3 && others.some((way) => way.owed !== best.owed) };
}
