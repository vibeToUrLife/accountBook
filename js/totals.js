// Adding up records, for every screen that shows totals. Pure functions: records in,
// numbers out.
import { addDays, dateFromISO, dateObjToISO, roundMoney, startOfWeek } from "../utils.js?v=14";

/**
 * The week (from Monday), month or year that `date` is in, as its first and last day.
 * Days are compared as text, the way records store them: read as a Date, "2026-11-01" is
 * midnight UTC, which west of Greenwich is still October.
 */
export function periodOf(unit, date) {
  const y = date.getFullYear();
  const m = date.getMonth();
  const [first, last] =
    unit === "week" ? [startOfWeek(date), addDays(startOfWeek(date), 6)]
    : unit === "month" ? [new Date(y, m, 1), new Date(y, m + 1, 0)]
    : [new Date(y, 0, 1), new Date(y, 11, 31)];
  return { from: dateObjToISO(first), to: dateObjToISO(last) };
}

/** The week, month or year before `period`. */
export function periodBefore(unit, period) {
  return periodOf(unit, addDays(dateFromISO(period.from), -1));
}

/** The records dated within `period`; all of them without one. */
export function recordsIn(period, records) {
  return period ? records.filter((tx) => tx.dateISO >= period.from && tx.dateISO <= period.to) : records;
}

/** What records add up to, in whole cents: sums of decimals drift (0.1 + 0.2). */
export function sumUp(records) {
  let expense = 0;
  let revenue = 0;
  for (const tx of records) {
    if (tx.type === "expense") expense += tx.amount;
    else revenue += tx.amount;
  }
  return { expense: roundMoney(expense), revenue: roundMoney(revenue), net: roundMoney(revenue - expense) };
}

/**
 * What a category will have cost by the end of each day from `today` (YYYY-MM-DD) to the end
 * of the month, if it goes on like this: the first number is today's total, the last the
 * month's. Records dated later this month count on their day. The rest is carried on only
 * with spending on at least three days: rent or a yearly fee doesn't come back every day.
 */
export function forecastMonth(records, today) {
  const month = periodOf("month", dateFromISO(today));
  const day = Number(today.slice(8));
  const lastDay = Number(month.to.slice(8));
  const later = new Array(lastDay + 1).fill(0);
  const daysSpent = new Set();
  let total = 0;
  for (const tx of recordsIn(month, records)) {
    const amount = tx.type === "expense" ? tx.amount : -tx.amount;
    if (tx.dateISO > today) later[Number(tx.dateISO.slice(8))] += amount;
    else {
      total += amount;
      if (amount > 0) daysSpent.add(tx.dateISO);
    }
  }
  const perDay = daysSpent.size >= 3 ? Math.max(0, total / day) : 0;
  const totals = [roundMoney(total)];
  for (let d = day + 1; d <= lastDay; d++) {
    total += perDay + later[d];
    totals.push(roundMoney(total));
  }
  return totals;
}

/** What this month's spending will add up to, category by category (see forecastMonth). */
export function forecastSpending(records, today) {
  const byCategory = new Map();
  for (const tx of records) {
    if (tx.type !== "expense") continue;
    if (!byCategory.has(tx.categoryId)) byCategory.set(tx.categoryId, []);
    byCategory.get(tx.categoryId).push(tx);
  }
  let total = 0;
  for (const list of byCategory.values()) total += forecastMonth(list, today).pop();
  return roundMoney(total);
}
