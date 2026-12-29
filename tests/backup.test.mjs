// Restoring from a backup file: links survive, junk is dropped, nothing runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBackup, missingContributions, cleanCurrencySymbol, exportRecord } from "../js/backup.js";

let counter = 0;
const opts = { today: "2026-10-31", newId: () => `new${++counter}` };

test("returns null for files that aren't backups", () => {
  assert.equal(parseBackup(null, opts), null);
  assert.equal(parseBackup({ categories: [] }, opts), null);
  assert.equal(parseBackup({ categories: {}, transactions: [] }, opts), null);
});

test("records keep their ids, so transactions stay linked to their category", () => {
  const out = parseBackup({
    categories: [{ id: "catFood1", name: "Food", budget: 500, monthlyBudgets: { "2026-10": 500 } }],
    transactions: [{ id: "tx1", categoryId: "catFood1", amount: 12.5, type: "expense", dateISO: "2026-10-01", note: "Lunch", tags: ["Work", "work"] }],
  }, opts);
  assert.equal(out.categories[0].id, "catFood1");
  assert.equal(out.transactions[0].id, "tx1");
  assert.equal(out.transactions[0].data.categoryId, "catFood1");
  assert.equal(out.transactions[0].data.noteLower, "lunch");
  assert.deepEqual(out.transactions[0].data.tags, ["work"]);
  assert.deepEqual(out.categories[0].data.monthlyBudgets, { "2026-10": 500 });
});

test("an unusable category id gets a new id and its records follow it", () => {
  const out = parseBackup({
    categories: [{ id: "bad id/<x>", name: "Food" }],
    transactions: [{ id: "tx1", categoryId: "bad id/<x>", amount: 5 }],
    subscriptions: [{ id: "s1", name: "Netflix", amount: 50, categoryId: "bad id/<x>" }],
  }, opts);
  const newId = out.categories[0].id;
  assert.match(newId, /^new\d+$/);
  assert.equal(out.transactions[0].data.categoryId, newId);
  assert.equal(out.subscriptions[0].data.categoryId, newId);
});

test("wallets and transfers come back, and records find their wallet", () => {
  const out = parseBackup({
    categories: [{ id: "c1", name: "Food" }],
    wallets: [
      { id: "cash", name: "Cash", kind: "cash", opening: 50.5, since: "2026-10-01", counted: ["a", 5, "x/y"] },
      { id: "vnd", name: "Techcombank", kind: "bank", opening: 25_000_000_000.5, since: "2026-10-01" },
      { id: "bad id/<x>", name: "Visa", kind: "card", opening: -320.25, since: "yesterday" },
      { id: "odd", name: "Odd", kind: "<b>", opening: "Infinity" },
      { id: "nameless", name: " " },
    ],
    transfers: [
      { id: "m1", fromId: "cash", fromName: "Cash", toId: "bad id/<x>", toName: "Visa", amount: 20, dateISO: "2026-10-05", note: "pay" },
      { id: "m2", fromId: "cash", toId: "cash", amount: 5 },
      { id: "m3", fromId: "cash", toId: "", amount: 5 },
      { id: "m4", fromId: "cash", toId: "tng", amount: 0 },
    ],
    transactions: [{ id: "a", categoryId: "c1", amount: 5, walletId: "bad id/<x>" }, { id: "b", categoryId: "c1", amount: 5, walletId: "" }, { id: "c", categoryId: "c1", amount: 5 }],
    recurringRules: [{ id: "r1", categoryId: "c1", amount: 10, walletId: "cash" }],
    subscriptions: [{ id: "s1", name: "Netflix", amount: 50, walletId: "cash" }],
    templates: [{ id: "p1", categoryId: "c1", note: "kopi", walletId: "cash" }],
  }, opts);
  const visa = out.wallets[2].id;
  assert.match(visa, /^new\d+$/);
  assert.deepEqual(out.wallets.map((w) => w.data), [
    { name: "Cash", kind: "cash", opening: 50.5, since: "2026-10-01", counted: ["a"] },
    { name: "Techcombank", kind: "bank", opening: 25_000_000_000.5, since: "2026-10-01" },
    { name: "Visa", kind: "card", opening: -320.25, since: "" },
    { name: "Odd", kind: "cash", opening: 0, since: "" },
  ]);
  assert.deepEqual(out.transfers.map((x) => [x.id, x.data]), [["m1", { fromId: "cash", fromName: "Cash", toId: visa, toName: "Visa", amount: 20, note: "pay", dateISO: "2026-10-05" }]]);
  assert.deepEqual(out.transactions.map((x) => x.data.walletId), [visa, "", undefined]);
  assert.ok(!("walletId" in out.transactions[2].data));
  assert.deepEqual([out.recurringRules, out.subscriptions, out.templates].map(([x]) => x.data.walletId), ["cash", "cash", "cash"]);
  assert.equal(out.skipped, 4);
});

test("what came from a bank's statement is still known after a restore, so it isn't added again", () => {
  const out = parseBackup({
    categories: [{ id: "c1", name: "Food" }],
    transactions: [{ id: "a", categoryId: "c1", amount: 5, bankKey: "2610312gosa7pa2gv" }, { id: "b", categoryId: "c1", amount: 5, bankKey: "<b>" }, { id: "c", categoryId: "c1", amount: 5, bankKey: 7 }, { id: "d", categoryId: "c1", amount: 5, matchKey: "2610311abc" }],
    transfers: [{ id: "m", fromId: "bank", toId: "cash", amount: 5, fromKey: "2610311abc", toKey: "<b>" }],
  }, opts);
  assert.deepEqual(out.transactions.map((x) => x.data.bankKey), ["2610312gosa7pa2gv", undefined, undefined, undefined]);
  assert.deepEqual(out.transactions.map((x) => x.data.matchKey), [undefined, undefined, undefined, "2610311abc"]);
  assert.ok(!("bankKey" in out.transactions[3].data));
  assert.deepEqual([out.transfers[0].data.fromKey, "toKey" in out.transfers[0].data], ["2610311abc", false]);
});

test("records keep who added them, whichever book of a family they go to", () => {
  const file = (extra) => ({
    categories: [], ...extra,
    transactions: [{ id: "owner" }, { id: "mei", by: "mei", byName: "Mei" }, { id: "tom", by: "tom", byName: "T".repeat(60) }, { id: "odd", by: { toString: 1 }, byName: "?" }].map((t) => ({ categoryId: "c1", amount: 5, ...t })),
  });
  const added = (into, raw) => parseBackup(raw, { ...opts, into, me: { id: "low", name: "Low" } }).transactions.map(({ data }) => `${data.by ?? "-"} ${data.byName ?? "-"}`);
  const tom = `tom ${"T".repeat(40)}`;
  const lows = file({ book: { id: "low", name: "Low" } });
  assert.deepEqual(added("low", lows), ["- -", "mei Mei", tom, "- -"], "back where they came from");
  assert.deepEqual(added("mei", lows), ["low Low", "- -", tom, "low Low"], "one's own, into hers");
  const meis = file({ book: { id: "mei", name: "Mei" } });
  assert.deepEqual(added("mei", meis), ["- -", "- -", tom, "- -"], "hers, into hers");
  assert.deepEqual(added("low", meis), ["mei Mei", "mei Mei", tom, "mei Mei"], "hers, into one's own");
  for (const older of [file(), file({ book: "?" }), file({ book: { id: "a/b" } }), file({ book: { id: { toString: 1 } } })]) {
    assert.deepEqual(added("low", older), ["- -", "mei Mei", tom, "- -"]);
    assert.deepEqual(added("mei", older), ["low Low", "- -", tom, "low Low"], "the file doesn't say whose: one's own");
  }
});

test("amounts are validated: text numbers are converted, junk is skipped", () => {
  const out = parseBackup({
    categories: [{ id: "c1", name: "Food" }],
    transactions: [
      { id: "a", categoryId: "c1", amount: "50" },
      { id: "b", categoryId: "c1", amount: "1,200" },
      { id: "c", categoryId: "c1", amount: "abc" },
      { id: "d", categoryId: "c1", amount: -5 },
      { id: "e", categoryId: "", amount: 5 },
    ],
  }, opts);
  assert.deepEqual(out.transactions.map((t) => t.data.amount), [50, 1200]);
  assert.equal(out.skipped, 3);
});

test("values the app puts into HTML can't carry markup", () => {
  const out = parseBackup({
    categories: [], transactions: [],
    settings: { currencySymbol: "<img src=x onerror=alert(1)>" },
    targets: [{ id: "t1", text: "Retire", age: "<img src=x onerror=alert(1)>" }],
    recurringRules: [{ id: "r1", categoryId: "c1", amount: 10, dayOfMonth: "<b>1</b>" }],
  }, opts);
  assert.ok(!/[<>"'&]/.test(out.currencySymbol));
  assert.ok(out.currencySymbol.length <= 5);
  assert.equal(out.targets[0].data.age, 0);
  assert.equal(out.recurringRules[0].data.dayOfMonth, 1);
  assert.equal(cleanCurrencySymbol(" RM "), "RM");
  assert.equal(cleanCurrencySymbol("$"), "$");
});

test("dates must be real YYYY-MM-DD dates; a missing record date becomes today", () => {
  const out = parseBackup({
    categories: [{ id: "c1", name: "Food" }],
    transactions: [{ id: "a", categoryId: "c1", amount: 1, dateISO: 20261001 }, { id: "b", categoryId: "c1", amount: 1, dateISO: "2026-13-45" }],
    debts: [{ id: "d1", person: "Ali", amount: 20, dueDate: "soon" }],
  }, opts);
  assert.deepEqual(out.transactions.map((t) => t.data.dateISO), ["2026-10-31", "2026-10-31"]);
  assert.equal(out.debts[0].data.dueDate, "");
});

test("what was paid back of a debt stays with it, and each payment keeps its id", () => {
  const paid = { p1: { amount: 40, dateISO: "2026-10-05", createdAtISO: "2026-10-05T01:00:00.000Z" } };
  const debts = [
    { id: "d1", person: "Ali", amount: 100, payments: paid },
    { id: "d2", person: "Mei", amount: 100, payments: { p1: { amount: "1,000.5" }, "a.b": { amount: 3, dateISO: "2026-10-06" }, p2: { amount: 0 }, p3: null } },
    { id: "d3", person: "Tom", amount: 100, payments: {} },
    { id: "d4", person: "Ann", amount: 100, payments: [paid.p1] },
    { id: "d5", person: "Bob", amount: 100, payments: null },
  ];
  const [ali, mei, ...others] = parseBackup({ categories: [], transactions: [], debts }, opts).debts.map((d) => d.data);
  assert.deepEqual(ali.payments, paid);
  assert.deepEqual(mei.payments.p1, { amount: 1000.5, dateISO: "2026-10-31", createdAtISO: "" }, "without a day: today, but the money counts");
  assert.deepEqual(Object.entries(mei.payments).filter(([id]) => id !== "p1").map(([id, p]) => [/^[\w-]+$/.test(id), p.amount]), [[true, 3]]);
  assert.deepEqual(others.map((d) => [d.person, "payments" in d]), [["Tom", false], ["Ann", false], ["Bob", false]]);
});

test("a day that doesn't exist, a year the app can't show, and amounts below one cent are left out", () => {
  const out = parseBackup({
    categories: [{ id: "c1", name: "Food" }],
    transactions: [{ id: "a", categoryId: "c1", amount: 1, dateISO: "2026-02-31" }, { id: "b", categoryId: "c1", amount: 1, dateISO: "0001-01-01" }, { id: "c", categoryId: "c1", amount: 0.004, dateISO: "2026-10-01" }],
  }, opts);
  assert.deepEqual(out.transactions.map((t) => [t.id, t.data.dateISO]), [["a", "2026-10-31"], ["b", "2026-10-31"]]);
  assert.equal(out.skipped, 1);
});

test("nothing the database would refuse, or that can't be shown, gets through", () => {
  const out = parseBackup({
    categories: [{ id: "__food__", name: "Food", budget: "1e400", monthlyBudgets: { "2026-10": 1e300, "2026-11": 0, "2026-12": "x" } }],
    transactions: [{ id: "__proto__", categoryId: "__food__", amount: 5, recurringRuleId: "<b>" }, { id: "b", categoryId: "__food__", amount: 1e300 }, { id: "c", categoryId: "__food__", amount: 999999999.99, recurringRuleId: "r1" }],
    savingsGoals: [{ id: "g1", name: "Trip", createdAt: 9e15, contributions: [{ id: "k1", amount: 5, dateISO: "2026-10-01", createdAtISO: 9e15 }, { id: "k2", amount: 6, dateISO: "2026-10-02", createdAtISO: "+275760-09-13T00:00:00.000Z" }] }],
  }, opts);
  const [food] = out.categories;
  assert.match(food.id, /^new\d+$/);
  assert.equal(food.data.budget, 0);
  assert.deepEqual(food.data.monthlyBudgets, { "2026-10": 0, "2026-11": 0 });
  assert.match(out.transactions[0].id, /^new\d+$/);
  assert.deepEqual(out.transactions.map((t) => [t.data.categoryId, t.data.amount, t.data.recurringRuleId]), [[food.id, 5, undefined], [food.id, 999999999.99, "r1"]]);
  assert.equal(out.skipped, 1);
  assert.equal(out.savingsGoals[0].createdAt, null);
  assert.deepEqual(out.savingsGoals[0].data.contributions.map((c) => c.createdAtISO), ["", ""]);
});

test("goal deposits, templates and recurring progress are restored", () => {
  const out = parseBackup({
    categories: [{ id: "c1", name: "Food" }],
    transactions: [],
    savingsGoals: [{ id: "g1", name: "Trip", target: 3000, contributions: [
      { id: "k1", amount: 500, kind: "deposit", dateISO: "2026-09-01" },
      { id: "k2", amount: "x", kind: "deposit", dateISO: "2026-09-02" },
    ] }],
    templates: [{ id: "tp1", label: "Car", categoryId: "c1", amount: 50, type: "expense" }],
    recurringRules: [{ id: "r1", categoryId: "c1", amount: 1200, dayOfMonth: 31, startISO: "2026-08-15", lastPostedMonth: "2026-10" }],
  }, opts);
  assert.equal(out.savingsGoals[0].data.contributions.length, 1);
  assert.equal(out.savingsGoals[0].data.contributions[0].amount, 500);
  assert.equal(out.templates[0].data.label, "Car");
  assert.equal(out.recurringRules[0].data.lastPostedMonth, "2026-10");
  assert.equal(out.recurringRules[0].data.startISO, "2026-08-15");
});

test("a goal keeps the deposits made since the backup: only the missing ones are added", () => {
  const deposit = (id, amount, dateISO) => ({ id, amount, kind: "deposit", dateISO, note: "", createdAtISO: `${dateISO}T04:00:00.000Z` });
  const [old, since] = [deposit("k1", 300, "2026-09-01"), deposit("k2", 150, "2026-10-20")];
  const fromFile = (contributions) => parseBackup({ categories: [], transactions: [], savingsGoals: [{ id: "g1", name: "Trip", contributions }] }, opts).savingsGoals[0].data.contributions;
  assert.deepEqual(missingContributions(fromFile([old]), [old, since]), []);
  assert.deepEqual(missingContributions(fromFile([old]), [since]), [old], "deleted since the backup");
  assert.deepEqual(missingContributions(fromFile([old]), undefined), [old]);
  // Without an id it gets a new one each time the file is read: still the same deposit.
  const nameless = { ...old, id: undefined };
  assert.deepEqual(missingContributions(fromFile([nameless]), [old]), []);
  assert.deepEqual(missingContributions(fromFile([nameless]), fromFile([nameless])), []);
});

test("createdAt is read back from ISO strings and from Firestore's {seconds, nanoseconds}", () => {
  const out = parseBackup({
    categories: [{ id: "c1", name: "A", createdAt: "2026-10-01T02:03:04.000Z" }, { id: "c2", name: "B", createdAt: { seconds: 1790000000, nanoseconds: 5000000 } }, { id: "c3", name: "C" }],
    transactions: [],
  }, opts);
  assert.equal(out.categories[0].createdAt.toISOString(), "2026-10-01T02:03:04.000Z");
  assert.equal(out.categories[1].createdAt.getTime(), 1790000000005);
  assert.equal(out.categories[2].createdAt, null);
});

test("exportRecord turns Firestore timestamps into ISO strings", () => {
  const fakeTimestamp = { toDate: () => new Date("2026-10-31T10:00:00.000Z") };
  assert.deepEqual(exportRecord({ id: "x", amount: 5, createdAt: fakeTimestamp }), { id: "x", amount: 5, createdAt: "2026-10-31T10:00:00.000Z" });
});
