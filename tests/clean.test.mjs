// What comes from the database, made into what the pages expect (js/clean.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { cleaned, photoUrl } from "../js/clean.js";

const time = { toMillis: () => 5, toDate: () => new Date(5) };
// An item of every list with all its fields, as the app writes them.
const COMPLETE = {
  categories: { name: "Food", budget: 500, budgetPeriod: "year", monthlyBudgets: { "2026-10": 450.5 }, createdAt: time },
  transactions: {
    categoryId: "food", categoryName: "Food", type: "expense", amount: 12.5, note: "鸡饭", tags: ["work"], dateISO: "2026-10-31", walletId: "tng",
    by: "mei", byName: "Mei", receiptCount: 2, recurringRuleId: "r", bankKey: "261031x", matchKey: "261031y", createdAt: time, updatedAt: time,
  },
  recurring: { categoryId: "home", categoryName: "Home", type: "revenue", amount: 900, note: "rent", dayOfMonth: 31, startISO: "2026-10-01", lastPostedMonth: "2026-10", walletId: "", createdAt: time },
  templates: { label: "Kopi", categoryId: "food", categoryName: "Food", type: "revenue", amount: 2.5, note: "", walletId: "cash", createdAt: time },
  subscriptions: {
    name: "Netflix", categoryId: "fun", categoryName: "Fun", amount: 55, cycle: "year", nextRenewal: "2026-11-30", renewalDay: 31,
    lastPaidISO: "2026-10-31", walletId: "card", status: "cancelled", cancelledAt: time, createdAt: time,
  },
  debts: { person: "Ali", direction: "owed_to_me", amount: 200, note: "tickets", dateISO: "2026-10-01", dueDate: "2026-11-01", status: "settled", settledAt: time, createdAt: time, payments: { "aB3x_-9": { amount: 50.5, dateISO: "2026-10-05", createdAtISO: "2026-10-05T01:00:00.000Z" } } },
  savingsGoals: {
    name: "Japan", target: 5000, deadline: "2027-03-01", createdAt: time, updatedAt: time,
    contributions: [{ id: "c1", amount: 100, kind: "withdraw", dateISO: "2026-10-31", note: "", createdAtISO: "2026-10-31T02:00:00.000Z" }],
  },
  targets: { text: "Marathon", age: 40, done: true, createdAt: time },
  wallets: { name: "TNG", kind: "ewallet", opening: -20.5, since: "2026-10-01", counted: ["a", "b"], createdAt: time, updatedAt: time },
  transfers: { fromId: "bank", fromName: "Maybank", toId: "tng", toName: "TNG", amount: 50, note: "top up", dateISO: "2026-10-31", fromKey: "261031x", toKey: "261031y", createdAt: time, updatedAt: time },
  members: { name: "Mei", code: "ABCDEFGHJK", joinedAt: time },
  books: { name: "Low", code: "ABCDEFGHJK", joinedAt: time },
};

test("what the app itself has written stays exactly as it is", () => {
  for (const [list, data] of Object.entries(COMPLETE)) assert.deepEqual(cleaned(list, "x", data), { ...data, id: "x" }, list);
});

test("a field that is missing stays missing where that means something", () => {
  const old = cleaned("transactions", "x", { categoryId: "food", type: "expense", amount: 5, dateISO: "2026-10-31", createdAt: time });
  assert.ok(!("walletId" in old) && !("by" in old) && !("byName" in old) && !("receiptCount" in old) && !("updatedAt" in old));
  assert.equal(old.note, "");
  assert.deepEqual(old.tags, []);
  assert.ok(!("monthlyBudgets" in cleaned("categories", "x", { name: "Food" })));
  assert.ok(!("lastPaidISO" in cleaned("subscriptions", "x", { name: "TV" })));
  assert.ok(!("payments" in cleaned("debts", "x", { person: "Ali", amount: 5 })));
});

test("what was paid back of a debt: a payment without an amount, or that couldn't be changed by its id, is left out", () => {
  const of = (payments) => cleaned("debts", "x", { person: "Ali", amount: 5, payments }).payments;
  assert.deepEqual(of({ a: { amount: "2", dateISO: "soon" }, b: { amount: -3 }, c: null, d: "4", e: { amount: [4] }, "f.g": { amount: 1 }, "": { amount: 1 } }), { a: { amount: 2, dateISO: "", createdAtISO: "" } });
  for (const odd of [null, "x", 7, [], [{ amount: 1 }]]) assert.deepEqual(of(odd), {});
});

test("a time that the server hasn't set yet stays null", () => {
  assert.equal(cleaned("debts", "x", { createdAt: null }).createdAt, null);
  assert.equal(cleaned("debts", "x", {}).createdAt, undefined);
});

test("anything else than what belongs in a field is taken for an empty one", () => {
  const odd = [null, true, [1, { a: 2 }, null], { toMillis: 1 }, { toString: 1, valueOf: 1 }, () => {}, NaN, Infinity, 1e300, "x", -5];
  const kindOf = (value) => (Array.isArray(value) ? "list" : typeof value);
  for (const [list, sample] of Object.entries(COMPLETE)) {
    for (const value of odd) {
      const item = cleaned(list, "x", Object.fromEntries(Object.keys(sample).map((field) => [field, value])));
      for (const field of Object.keys(sample)) {
        if (list === "books" && field === "code") continue; // compared only, see js/features/sharing.js
        const what = `${list}.${field} = ${inspect(value)} → ${inspect(item[field])}`;
        if (sample[field] === time) assert.ok(item[field] === null || typeof item[field] !== "object" || typeof item[field].toMillis === "function", what);
        else assert.equal(kindOf(item[field]), kindOf(sample[field]), what);
        if (typeof sample[field] === "number") assert.ok(Math.abs(item[field]) <= 1e12, what);
      }
    }
  }
});

test("one of the values the app knows, or the usual one", () => {
  assert.equal(cleaned("transactions", "x", { type: "expense" }).type, "expense");
  assert.equal(cleaned("transactions", "x", { type: "constructor" }).type, "revenue");
  assert.equal(cleaned("categories", "x", { budgetPeriod: "week" }).budgetPeriod, "month");
  assert.equal(cleaned("wallets", "x", { kind: "bank" }).kind, "bank");
  assert.equal(cleaned("wallets", "x", { kind: "__proto__" }).kind, "cash");
});

test("the day a subscription renews is one of a month: counting on from another might never end", () => {
  const day = (renewalDay) => cleaned("subscriptions", "x", { renewalDay }).renewalDay;
  assert.deepEqual([31, 1, "15"].map(day), [31, 1, 15]);
  assert.deepEqual([-16, 0, 32, 1.5, 1e9, "x", {}].map(day), [0, 0, 0, 0, 0, 0, 0]);
});

test("dates are real ones, texts and tags not endless", () => {
  assert.equal(cleaned("transactions", "x", { dateISO: "2026-02-30" }).dateISO, "");
  assert.equal(cleaned("transactions", "x", { note: "n".repeat(5000) }).note.length, 1000);
  assert.equal(cleaned("transactions", "x", { note: 12 }).note, "12");
  assert.equal(cleaned("transactions", "x", { tags: Array(50).fill("t".repeat(99)) }).tags.length, 20);
  assert.deepEqual(cleaned("transactions", "x", { tags: ["a", 1, null, ["b"]] }).tags, ["a"]);
  assert.deepEqual(cleaned("categories", "x", { monthlyBudgets: { "2026-10": "50", "2026-13": 5, x: 1 } }).monthlyBudgets, { "2026-10": 50 });
});

test("a goal's deposits stay as they are stored, or are left out", () => {
  const good = { id: "a", amount: "5.5", kind: "deposit", dateISO: "2026-10-31", note: "", createdAtISO: "2026-10-31T00:00:00Z", more: 1 };
  const old = { amount: 5 };
  const contributions = [good, null, 5, { amount: {} }, { amount: "x" }, { amount: 1, note: {} }, { amount: 1e13 }, old];
  assert.deepEqual(cleaned("savingsGoals", "x", { contributions }).contributions, [good, old]);
  assert.deepEqual(cleaned("savingsGoals", "x", { contributions: "x" }).contributions, []);
});

test("the id is that of the document, whatever is stored as one", () => {
  assert.equal(cleaned("debts", "real", { id: "other" }).id, "real");
});

test("a photo is an address with nothing else in it", () => {
  assert.equal(photoUrl("data:image/jpeg;base64,/9j/4AAQ+A=="), "data:image/jpeg;base64,/9j/4AAQ+A==");
  for (const bad of ['data:image/jpeg;base64,x" onerror="1', "data:image/svg+xml;base64,AAAA", "https://example.com/x.png", "javascript:1", "data:image/jpeg;base64,AA\nBB", 5, null, undefined, {}]) assert.equal(photoUrl(bad), "", String(bad));
});
