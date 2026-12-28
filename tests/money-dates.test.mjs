// Money rounding, per-month budgets, subscription renewals and savings-goal
// months. Run in UTC+8 (the app's users) so local-vs-UTC date slips show up.
process.env.TZ = "Asia/Kuala_Lumpur";

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  roundMoney, percentOf, perDay, monthlyBudgetFor, parsePositiveAmount, isRealDate, parseTags, csvCell, doubleTapGuard,
  searchable, addAmountKey, amountKeysToCents, centsText, pastedAmountCents, readSetting, saveSetting,
} from "../utils.js";
import { nextRenewalDate, subscriptionPaymentId } from "../js/features/subscriptions.js";
import { goalSaved, goalProgress, monthlyNeeded, validateContribution } from "../js/features/goals.js";

test("roundMoney removes floating-point drift from sums", () => {
  assert.equal(roundMoney(1.01 + 7.19 + 1.8), 10);
  assert.equal(roundMoney(10.1 + 10.2 + 9.7), 30);
  assert.equal(roundMoney("12.345"), 12.35);
  assert.equal(roundMoney(undefined), 0);
});

test("roundMoney never returns -0 (no \"-0.00\" on screen)", () => {
  assert.ok(Object.is(roundMoney(-0.001), 0));
  assert.ok(Object.is(roundMoney(0.1 + 0.2 - 0.3), 0));
  assert.equal(roundMoney(-0.001).toFixed(2), "0.00");
});

test("perDay: rounded down to the cent, and exact where it comes out even", () => {
  assert.equal(perDay(531.65, 31), 17.15); // 17.15 * 100 is 1714.9999999999998
  assert.equal(perDay(2260.2, 2), 1130.1);
  assert.equal(perDay(100, 3), 33.33);
  assert.equal(perDay(0.3, 31), 0);
  for (let cents = 1; cents < 200000; cents += 7) {
    for (const days of [1, 2, 7, 30, 31]) assert.equal(Math.round(perDay((cents * days) / 100, days) * 100), cents);
  }
});

test("percentOf: whole percents come out whole, for every amount", () => {
  for (let budget = 1; budget <= 500; budget++) {
    for (let pct = 0; pct <= 200; pct++) {
      const spent = (budget * pct) / 100;
      const got = percentOf(spent, budget);
      assert.ok(Math.floor(got) === pct && Math.ceil(got) === pct, `${spent} of ${budget}: ${got} instead of ${pct}`);
    }
  }
  assert.ok(percentOf(99.99, 100) < 100 && percentOf(100.01, 100) > 100);
  assert.equal(percentOf(999999999.98, 999999999.99) < 100, true);
  assert.equal(percentOf(5, 0), 0);
});

test("parsePositiveAmount: whole cents, and nothing that rounds to 0", () => {
  assert.equal(parsePositiveAmount("12.345"), 12.35);
  assert.equal(parsePositiveAmount("0.004"), null, "would be saved as 0, which the database refuses");
  for (const bad of ["", "0", "-5", "abc", Infinity]) assert.equal(parsePositiveAmount(bad), null, String(bad));
  assert.equal(parsePositiveAmount("999999999.99"), 999999999.99);
  assert.equal(parsePositiveAmount("1000000000"), null, "more than the keypad takes: a slip of the finger");
});

test("searchable: what an iPhone types finds what a computer typed", () => {
  assert.equal(searchable(" McDonald’s "), searchable("mcdonald's"));
  assert.equal(searchable("ＧＲＡＢ　Food"), "grab food");
  assert.equal(searchable(undefined), "");
});

test("isRealDate: only days that exist, in the years the app can handle", () => {
  for (const ok of ["2026-10-31", "2028-02-29", "1900-01-01", "2100-12-31"]) assert.equal(isRealDate(ok), true, ok);
  for (const bad of ["", undefined, "2026-02-29", "2026-13-01", "20226-10-31", "0026-10-31", "1899-12-31", "2101-01-01", "2026-1-5", "2026-10-31T00:00"]) {
    assert.equal(isRealDate(bad), false, String(bad));
  }
});

// What an amount field shows after these keys.
const typed = (text) => {
  const keys = [...text].reduce(addAmountKey, "");
  return keys ? centsText(amountKeysToCents(keys)) : "";
};

test("amount fields: digits come in from the right, as in a bank app", () => {
  assert.equal(typed("1"), "0.01");
  assert.equal(typed("1001"), "10.01");
  assert.equal(typed("00550"), "5.50");
});

test("amount fields: a decimal point means what it says", () => {
  assert.equal(typed("15."), "15.00");
  assert.equal(typed("15.5"), "15.50");
  assert.equal(typed("15.50"), "15.50");
  assert.equal(typed("15.505"), "15.50", "no third decimal");
  assert.equal(typed("1.5.0"), "1.50", "no second point");
  assert.equal(typed(".5"), "0.50");
  assert.equal(typed("15。5"), "15.50", "the point of a Chinese keyboard");
  assert.equal(typed("１５"), "0.15", "full-width digits");
  assert.equal(typed("1a5"), "0.15");
});

test("amount fields: a digit too many is ignored instead of changing the amount", () => {
  assert.equal(typed("10000000"), "100000.00", "RM100,000 can be typed");
  assert.equal(typed("999999999991"), "999999999.99");
});

test("amount fields: pasted amounts mean what they say", () => {
  const pasted = (s) => { const c = pastedAmountCents(s); return c == null ? null : centsText(c); };
  assert.equal(pasted("1550"), "1550.00");
  assert.equal(pasted("RM 1,550.75"), "1550.75");
  assert.equal(pasted("1,550"), "1550.00");
  assert.equal(pasted("15,50"), "15.50");
  assert.equal(pasted("1.234.567,89"), "1234567.89");
  assert.equal(pasted(".50"), "0.50");
  assert.equal(pasted("total: 8.80."), "8.80");
  assert.equal(pasted("1 234.50"), "1234.50", "a space between the thousands");
  assert.equal(pasted("12\u00a0345\u202f678,90"), "12345678.90", "one that doesn't break");
  assert.equal(pasted("5 12"), "5.00", "two numbers");
  assert.equal(pasted("1 2345"), "1.00");
  for (const nothing of ["", "abc", "0.00", "99999999999999"]) assert.equal(pasted(nothing), null, nothing);
});

test("tags: Chinese commas separate them too", () => {
  assert.deepEqual(parseTags("工作，紧急、出差;Trip , trip"), ["工作", "紧急", "出差", "trip"]);
});

test("tags: typed with a # they are the same", () => {
  assert.deepEqual(parseTags("#Work, ＃出差, # home, work, ##, #1"), ["work", "出差", "home", "1"]);
});

test("csvCell: quotes are doubled, and text that looks like a formula stays text", () => {
  assert.equal(csvCell('say "hi", ok'), '"say ""hi"", ok"');
  assert.equal(csvCell("=HYPERLINK(1)"), '"\'=HYPERLINK(1)"');
  for (const start of ["+", "-", "@", "\t"]) assert.equal(csvCell(start + "x"), `"'${start}x"`);
  assert.equal(csvCell(undefined), '""');
  assert.equal(csvCell("a=b"), '"a=b"');
});

test("settings: remembered on the device, and a browser that blocks storage is no reason to stop", () => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
  saveSetting("a", "1");
  assert.equal(readSetting("a"), "1");
  saveSetting("a", null);
  assert.equal(readSetting("a"), null);
  assert.equal(kept.size, 0);

  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("SecurityError"); } });
  saveSetting("a", "1");
  assert.equal(readSetting("a"), null);
  delete globalThis.localStorage;
});

test("doubleTapGuard: the second half of a double tap, not a later tap or another button", async () => {
  const again = doubleTapGuard(40);
  assert.equal(again("a"), false);
  assert.equal(again("a"), true);
  assert.equal(again("b"), false);
  assert.equal(again("a"), false);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(again("a"), false);
});

test("monthlyBudgetFor: a month without its own amount uses the latest earlier month", () => {
  const months = { "2026-08": 500, "2026-10": 600 };
  assert.equal(monthlyBudgetFor(months, "2026-08"), 500);
  assert.equal(monthlyBudgetFor(months, "2026-09"), 500, "September is not changed by editing October");
  assert.equal(monthlyBudgetFor(months, "2026-10"), 600);
  assert.equal(monthlyBudgetFor(months, "2026-11"), 600, "October's change carries forward");
  assert.equal(monthlyBudgetFor(months, "2026-07"), null, "nothing before the first month");
});

test("monthlyBudgetFor: editing an earlier month leaves later months alone", () => {
  const months = { "2026-08": 500, "2026-09": 400, "2026-10": 600 };
  assert.equal(monthlyBudgetFor(months, "2026-09"), 400);
  assert.equal(monthlyBudgetFor(months, "2026-10"), 600);
  assert.equal(monthlyBudgetFor(months, "2026-11"), 600);
});

test("monthlyBudgetFor ignores junk keys and values", () => {
  assert.equal(monthlyBudgetFor({ "2026-8": 1, foo: 2, "2026-07": "x", "2026-06": 300 }, "2026-09"), 300);
  assert.equal(monthlyBudgetFor(null, "2026-09"), null);
  assert.equal(monthlyBudgetFor({ "2026-08": 0 }, "2026-09"), 0, "a budget set to 0 is still a budget");
});

test("nextRenewalDate keeps the same day each month in UTC+8 (no day lost per payment)", () => {
  assert.equal(nextRenewalDate("2026-11-15", "month", 15), "2026-12-15");
  assert.equal(nextRenewalDate("2026-12-01", "month", 1), "2027-01-01", "December isn't charged twice");
  let d = "2026-01-15";
  for (let i = 0; i < 12; i++) d = nextRenewalDate(d, "month", 15);
  assert.equal(d, "2027-01-15", "twelve payments land on the same day a year later");
});

test("nextRenewalDate uses the month's last day when it is shorter, then returns to the anchor day", () => {
  assert.equal(nextRenewalDate("2026-01-31", "month", 31), "2026-02-28");
  assert.equal(nextRenewalDate("2026-02-28", "month", 31), "2026-03-31");
  assert.equal(nextRenewalDate("2026-03-31", "month", 31), "2026-04-30");
  assert.equal(nextRenewalDate("2028-01-30", "month", 30), "2028-02-29", "leap year");
});

test("nextRenewalDate: yearly renewals", () => {
  assert.equal(nextRenewalDate("2026-11-01", "year", 1), "2027-11-01");
  assert.equal(nextRenewalDate("2028-02-29", "year", 29), "2029-02-28");
  assert.equal(nextRenewalDate("2031-02-28", "year", 29), "2032-02-29");
});

test("nextRenewalDate falls back to the date's own day without an anchor", () => {
  assert.equal(nextRenewalDate("2026-05-20", "month"), "2026-06-20");
});

test("subscriptionPaymentId is the same for the same renewal", () => {
  assert.equal(subscriptionPaymentId("abc", "2026-11-15"), "sub_abc_2026-11-15");
  assert.equal(subscriptionPaymentId("abc", "2026-11-15"), subscriptionPaymentId("abc", "2026-11-15"));
});

test("goalSaved rounds to cents, so a goal filled with decimals counts as reached", () => {
  const goal = { target: 30, contributions: [
    { id: "a", amount: 10.1, kind: "deposit" },
    { id: "b", amount: 10.2, kind: "deposit" },
    { id: "c", amount: 9.7, kind: "deposit" },
  ] };
  assert.equal(goalSaved(goal), 30);
  assert.equal(goalProgress(goal).isDone, true);
  assert.equal(validateContribution(goal, { amount: 30, kind: "withdraw" }), null, "the whole amount can be withdrawn");
});

test("monthlyNeeded: Oct 31 → Dec 1 is two months (month-end doesn't roll over)", () => {
  const goal = { target: 1000, deadline: "2026-12-01", contributions: [] };
  assert.equal(monthlyNeeded(goal, "2026-10-31"), 500);
});

test("monthlyNeeded: same day next month is one month", () => {
  const goal = { target: 600, deadline: "2026-11-30", contributions: [] };
  assert.equal(monthlyNeeded(goal, "2026-10-31"), 600);
});
