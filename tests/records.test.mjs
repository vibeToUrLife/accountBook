// What the pages made of the records work out: finding an amount, records by day, the
// categories used most and the shades of the calendar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { amountMatches, groupByDay } from "../js/features/record-list.js";
import { usedMost } from "../js/features/category-picker.js";
import { heatLevels } from "../js/features/statistics.js";

test("searching for an amount finds it, however it is typed", () => {
  for (const term of ["70.14", "70.1", "70.", "70", "RM70.14", "rm 70", "-70.14", "-RM70.14", "RM-70", "７０.14"]) {
    assert.equal(amountMatches(70.14, term, "RM"), true, term);
  }
  assert.equal(amountMatches(1200, "1,200"), true);
  assert.equal(amountMatches(1200.5, "1,200.50"), true);
  assert.equal(amountMatches(12.5, "12.50"), true);
  assert.equal(amountMatches(0.5, "0.5"), true);
});

test("and only that one", () => {
  for (const term of ["7", "70.15", "0.14", "170", "70.144", "RM", "", "-", "70 kopi", "7o"]) {
    assert.equal(amountMatches(70.14, term, "RM"), false, term);
  }
  assert.equal(amountMatches(700, "70"), false);
  assert.equal(amountMatches(70.14, "$70"), false); // another currency's sign
  assert.equal(amountMatches(70.14, "$70", "$"), true);
});

test("records by day: in the order given, each day with what it comes to", () => {
  const tx = (id, dateISO, amount, type = "expense") => ({ id, dateISO, amount, type });
  const days = groupByDay([tx("a", "2026-10-31", 0.1), tx("b", "2026-10-31", 0.2), tx("c", "2026-10-31", 50, "revenue"), tx("d", "2026-10-29", 5), tx("e", undefined, 1)]);
  assert.deepEqual(days.map((d) => [d.dateISO, d.records.map((r) => r.id).join(""), d.expense, d.revenue]), [
    ["2026-10-31", "abc", 0.3, 50],
    ["2026-10-29", "d", 5, 0],
    ["", "e", 1, 0],
  ]);
  assert.deepEqual(groupByDay([]), []);
});

test("the categories used most: by their records since a day, else in their own order", () => {
  const categories = ["a", "b", "c", "d"].map((id) => ({ id }));
  const used = (categoryId, dateISO) => ({ categoryId, dateISO });
  const records = [used("c", "2026-10-20"), used("c", "2026-10-21"), used("d", "2026-10-22"), used("gone", "2026-10-22"), used("a", "2026-01-01"), used("a", "2026-01-02"), used("a", "2026-01-03")];
  assert.deepEqual(usedMost(categories, records, "2026-08-01", 3), ["c", "d", "a"]);
  assert.deepEqual(usedMost(categories, [], "2026-08-01", 2), ["a", "b"]);
});

test("the calendar's shades: the day the rent is paid doesn't make all others pale", () => {
  const level = heatLevels([1200, 10, 20, 30, 45, 21]);
  assert.deepEqual([0, 10, 20, 30, 45, 1200].map(level), [0, 1, 2, 3, 4, 4]);
  assert.deepEqual([5, 0, undefined].map(heatLevels([5])), [2, 0, 0]);
  assert.equal(heatLevels([])(3), 4);
});
