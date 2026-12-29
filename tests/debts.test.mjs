// What is left of a debt that is paid back bit by bit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOpen, isPaidOff, leftOf, paidOf, paymentsOf } from "../js/features/debts.js";

const debt = (amount, payments, status = "outstanding") => ({ amount, status, ...(payments ? { payments } : {}) });
const paid = (amount, dateISO = "2026-10-05", createdAtISO = `${dateISO}T01:00:00.000Z`) => ({ amount, dateISO, createdAtISO });

test("what was paid back comes off what was owed, to the cent", () => {
  const ali = debt(500, { a: paid(100), b: paid(50.5) });
  assert.deepEqual([paidOf(ali), leftOf(ali), isOpen(ali)], [150.5, 349.5, true]);
  assert.deepEqual([paidOf(debt(500)), leftOf(debt(500)), isOpen(debt(500))], [0, 500, true]);
  // 10.10 + 10.20 + 9.70 is 29.999999999999996
  const cents = debt(30, { a: paid(10.1), b: paid(10.2), c: paid(9.7) });
  assert.deepEqual([paidOf(cents), leftOf(cents), isPaidOff(cents)], [30, 0, true]);
  assert.equal(leftOf(debt(100.1, { a: paid(33.4) })), 66.7, "not 66.69999999999999");
});

test("with nothing left it is settled by itself, until a payment is deleted or made smaller", () => {
  assert.equal(isOpen(debt(100, { a: paid(60), b: paid(40) })), false);
  assert.equal(isOpen(debt(100, { a: paid(60) })), true);
  assert.equal(isOpen(debt(100, { a: paid(60), b: paid(39.99) })), true);
});

test("paid back on two phones at once, more than was owed: nothing is left, not less than that", () => {
  const twice = debt(100, { a: paid(80), b: paid(80) });
  assert.deepEqual([paidOf(twice), leftOf(twice), isOpen(twice)], [160, 0, false]);
});

test("marked as paid by hand it is settled, whatever was paid before", () => {
  const byHand = debt(100, { a: paid(60) }, "settled");
  assert.deepEqual([isOpen(byHand), isPaidOff(byHand), leftOf(byHand)], [false, false, 40], "it can be marked as unpaid again");
  assert.equal(isOpen(debt(100, undefined, "settled")), false);
});

test("a debt without an amount, which the app doesn't write, stays in the list, to be deleted", () => {
  assert.deepEqual([isOpen(debt(0)), isOpen(debt(undefined)), leftOf(debt(undefined))], [true, true, 0]);
});

test("the payments: the latest first, and of one day the one that was added last", () => {
  const ali = debt(500, { a: paid(1, "2026-10-05", "2026-10-05T01:00:00.000Z"), b: paid(2, "2026-10-20", "2026-10-04T01:00:00.000Z"), c: paid(3, "2026-10-05", "2026-10-06T01:00:00.000Z") });
  assert.deepEqual(paymentsOf(ali).map((p) => p.id), ["b", "c", "a"]);
  assert.deepEqual(paymentsOf(ali)[0], { id: "b", ...paid(2, "2026-10-20", "2026-10-04T01:00:00.000Z") });
  assert.equal(paymentsOf(debt(5, { a: { id: "z", ...paid(1) } }))[0].id, "a", "the id it is stored by");
  assert.deepEqual(paymentsOf(debt(5)), []);
});

test("what one of the payments can be at most: all that is owed without it", () => {
  const ali = debt(500, { a: paid(100), b: paid(150) });
  assert.deepEqual([leftOf(ali), leftOf(ali, "a"), leftOf(ali, "b"), paidOf(ali, "a")], [250, 350, 400, 150]);
});
