// Unit tests for js/totals.js: periods, sums and the month-end forecast.
// Run with: node --test (from the project root)
import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastMonth, forecastSpending, periodBefore, periodOf, recordsIn, sumUp } from "../js/totals.js";
import { dateFromISO, daysBetween } from "../utils.js";

const spend = (dateISO, amount, categoryId = "food") => ({ dateISO, amount, type: "expense", categoryId });
const earn = (dateISO, amount, categoryId = "food") => ({ dateISO, amount, type: "revenue", categoryId });
const around = (unit, iso) => periodOf(unit, dateFromISO(iso));

test("periodOf: the first and last day of the week, month or year", () => {
  assert.deepEqual(around("week", "2026-11-01"), { from: "2026-10-26", to: "2026-11-01" }, "a Sunday ends its week");
  assert.deepEqual(around("week", "2026-11-02"), { from: "2026-11-02", to: "2026-11-08" }, "a Monday starts one");
  assert.deepEqual(around("month", "2026-10-31"), { from: "2026-10-01", to: "2026-10-31" });
  assert.deepEqual(around("month", "2028-02-29"), { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(around("year", "2026-07-04"), { from: "2026-01-01", to: "2026-12-31" });
});

test("periodBefore: the week, month or year before, however long that was", () => {
  const before = (unit, iso) => periodBefore(unit, around(unit, iso));
  assert.deepEqual(before("month", "2026-11-15"), { from: "2026-10-01", to: "2026-10-31" }, "31 days before 30");
  assert.deepEqual(before("month", "2026-05-31"), { from: "2026-04-01", to: "2026-04-30" }, "30 before 31");
  assert.deepEqual(before("month", "2026-03-31"), { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(before("month", "2026-01-01"), { from: "2025-12-01", to: "2025-12-31" });
  assert.deepEqual(before("year", "2029-06-01"), { from: "2028-01-01", to: "2028-12-31" }, "a leap year");
  assert.deepEqual(before("week", "2027-01-01"), { from: "2026-12-21", to: "2026-12-27" });
});

// The phone abroad: read as a Date, "2026-11-01" is still 31 October in Los Angeles.
test("a record belongs to the month it is dated in, in every time zone", () => {
  const home = process.env.TZ;
  const records = [spend("2026-10-01", 70), spend("2026-10-31", 20), spend("2026-11-01", 50)];
  for (const zone of ["America/Los_Angeles", "UTC", "Asia/Kuala_Lumpur", "Pacific/Kiritimati", "Europe/London"]) {
    process.env.TZ = zone;
    assert.deepEqual(recordsIn(around("month", "2026-10-15"), records).map((tx) => tx.amount), [70, 20], zone);
    assert.deepEqual(recordsIn(around("week", "2026-11-01"), records).map((tx) => tx.amount), [20, 50], zone);
    assert.equal(daysBetween("2026-03-01", "2026-04-01"), 31, `${zone}: over a clock change`);
  }
  if (home === undefined) delete process.env.TZ;
  else process.env.TZ = home;
});

test("recordsIn: all of them without a period (a lifetime budget)", () => {
  const records = [spend("2019-01-01", 1), spend("2026-10-01", 2)];
  assert.deepEqual(recordsIn(null, records), records);
});

test("sumUp: whole cents, so amounts that should be equal are", () => {
  const parts = [1000.1, 900.2, 900.3].map((amount) => spend("2026-10-01", amount));
  assert.notEqual(1000.1 + 900.2 + 900.3, 2800.6);
  assert.deepEqual(sumUp([...parts, earn("2026-10-01", 2800.6)]), { expense: 2800.6, revenue: 2800.6, net: 0 });
  assert.deepEqual(sumUp([]), { expense: 0, revenue: 0, net: 0 });
});

test("forecastMonth: everyday spending goes on as it has", () => {
  const food = [spend("2026-10-01", 10), spend("2026-10-05", 30), spend("2026-10-10", 60), spend("2026-09-30", 999)];
  const totals = forecastMonth(food, "2026-10-10");
  assert.equal(totals.length, 22, "today and the 21 days left");
  assert.equal(totals[0], 100);
  assert.equal(totals[1], 110, "100 in 10 days: 10 a day");
  assert.equal(totals[21], 310);
  assert.deepEqual(forecastMonth(food, "2026-10-31"), [100], "nothing left to come on the last day");
});

test("forecastMonth: rent is paid once, whatever the day", () => {
  assert.equal(forecastMonth([spend("2026-10-01", 1200)], "2026-10-01").pop(), 1200, "not 1200 a day");
  assert.equal(forecastMonth([spend("2026-10-01", 1200), spend("2026-10-02", 80)], "2026-10-03").pop(), 1280, "rent and the power bill");
  const due = forecastMonth([spend("2026-10-28", 1200)], "2026-10-03");
  assert.deepEqual([due[0], due[24], due[25], due.pop()], [0, 0, 1200, 1200], "due on the 28th: not spent before that");
});

test("forecastMonth: refunds count against what was spent", () => {
  const shop = [spend("2026-10-01", 100), spend("2026-10-02", 100), spend("2026-10-03", 100), earn("2026-10-04", 200)];
  assert.equal(forecastMonth(shop, "2026-10-10").pop(), 100 + 10 * 21);
  assert.equal(forecastMonth([...shop, earn("2026-10-05", 500)], "2026-10-10").pop(), -400, "more came back than was spent: it doesn't go on");
});

test("forecastSpending: each category by itself, income left out", () => {
  const records = [
    spend("2026-10-01", 1200, "rent"),
    ...["2026-10-01", "2026-10-02", "2026-10-03"].map((day) => spend(day, 20)),
    spend("2026-10-20", 50, "gift"), earn("2026-10-02", 5000, "salary"), spend("2026-11-01", 999),
  ];
  assert.equal(forecastSpending(records, "2026-10-03"), 1200 + 60 + 20 * 28 + 50);
  assert.equal(forecastSpending([], "2026-10-03"), 0);
});
