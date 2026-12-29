import { test } from "node:test";
import assert from "node:assert/strict";
import { balancesOf, startingWith, totalOf, walletOfMaker, likelyWallet, likelyEnds, movedIn, movementsOf, TRANSFER } from "../js/wallets.js";

const today = "2026-10-31";
const spent = (walletId, amount, dateISO = today, more = {}) => ({ id: "t", walletId, amount, dateISO, type: "expense", categoryId: "c1", ...more });
const got = (walletId, amount, dateISO = today) => spent(walletId, amount, dateISO, { type: "revenue" });
const moved = (fromId, toId, amount, dateISO = today) => ({ id: "x", fromId, toId, fromName: fromId, toName: toId, amount, dateISO });
const balances = (wallets, transactions = [], transfers = []) => Object.fromEntries(balancesOf(wallets, { transactions, transfers, today }));

test("a wallet has what was in it, less what was spent and plus what came in", () => {
  const cash = { id: "cash", opening: 100, since: "2026-10-01" };
  assert.deepEqual(balances([cash]), { cash: 100 });
  assert.deepEqual(balances([cash], [spent("cash", 12.1), spent("cash", 0.2), got("cash", 5)]), { cash: 92.7 });
  assert.deepEqual(balances([cash], [spent("other", 50), spent("", 50), spent(undefined, 50)]), { cash: 100 }, "records of other wallets, and of none");
});

test("what was before the wallet's first day is in its amount already, and what is still to come isn't there yet", () => {
  const cash = { id: "cash", opening: 100, since: "2026-10-10" };
  assert.deepEqual(balances([cash], [spent("cash", 1, "2026-10-09"), spent("cash", 2, "2026-10-10"), spent("cash", 4, "2026-11-01")]), { cash: 98 });
  assert.deepEqual(balances([cash, { id: "tng", opening: 0, since: "2026-10-20" }], [], [moved("cash", "tng", 30, "2026-10-15")]), { cash: 70, tng: 0 }, "each wallet by its own day");
});

test("a transfer takes from one wallet and gives to the other; paying a card takes off what is owed", () => {
  const wallets = [{ id: "bank", opening: 1000, since: "" }, { id: "visa", kind: "card", opening: -320, since: "" }];
  assert.deepEqual(balances(wallets, [spent("visa", 80)], [moved("bank", "visa", 300)]), { bank: 700, visa: -100 });
  assert.deepEqual(balances(wallets, [], [moved("bank", "gone", 50)]), { bank: 950, visa: -320 }, "the other one was deleted");
});

test("telling a wallet what is in it now makes that its balance, whatever was recorded", () => {
  const lunch = spent("cash", 12, today, { id: "lunch" });
  const dinner = spent(undefined, 30, today, { id: "dinner" }); // in no wallet yet
  const breakfast = spent("cash", 8, "2026-10-30", { id: "breakfast" });
  const data = { today, transactions: [lunch, dinner, breakfast, spent("cash", 40, "2026-10-20", { id: "old" }), spent("cash", 9, "2026-11-01", { id: "planned" })], transfers: [{ ...moved("bank", "cash", 20), id: "atm" }] };
  const start = startingWith(75.5, data);
  assert.deepEqual(start, { opening: 75.5, since: today, counted: ["lunch", "dinner", "breakfast", "atm"] });
  const now = (transactions, transfers = data.transfers) => balancesOf([{ id: "cash", ...start }], { today, transactions, transfers }).get("cash");
  assert.equal(now(data.transactions), 75.5);
  assert.equal(now([spent("cash", 10.5, today, { id: "supper" }), ...data.transactions]), 65, "what is added later that day counts");
  assert.equal(now([lunch, { ...dinner, walletId: "cash" }]), 75.5, "today's dinner, put into the wallet afterwards, was paid before the money was counted");
  assert.equal(now([{ ...lunch, amount: 15 }]), 75.5, "corrected");
  assert.equal(now([], []), 75.5, "deleted");
  assert.equal(now([{ ...breakfast, dateISO: today }]), 75.5, "it was today's: paid before the money was counted, too");
  assert.equal(balancesOf([{ id: "cash", ...start }], { today: "2026-11-02", transactions: [{ ...lunch, dateISO: "2026-11-01" }], transfers: [] }).get("cash"), 63.5, "moved to a later day");
});

test("the total takes off what is owed on cards", () => {
  const wallets = [{ id: "a", kind: "bank" }, { id: "b", kind: "card" }, { id: "c", kind: "card" }, { id: "d", kind: "cash" }];
  assert.deepEqual(totalOf(wallets, new Map([["a", 1000.1], ["b", -320.2], ["c", 15], ["d", -5]])), { total: 689.9, owed: 320.2, have: 1010.1 });
  assert.deepEqual(totalOf([], new Map()), { total: 0, owed: 0, have: 0 });
});

test("the wallet of a new record: the category's last one, else the one used last, else the first", () => {
  const wallets = [{ id: "cash" }, { id: "tng" }, { id: "visa" }];
  const of = (categoryId, transactions) => likelyWallet(categoryId, wallets, transactions);
  assert.equal(of("c1", []), "cash");
  assert.equal(of("c1", [spent(undefined, 5)]), "cash", "records from before there were wallets");
  assert.equal(of("c1", [spent("visa", 5, today, { categoryId: "c2" }), spent("tng", 5), spent("cash", 5)]), "tng");
  assert.equal(of("c3", [spent("visa", 5, today, { categoryId: "c2" }), spent("tng", 5)]), "visa");
  assert.equal(of("c1", [spent("deleted", 5), spent("tng", 5)]), "tng");
  assert.equal(of("c1", [spent("", 5), spent("tng", 5)]), "", "none, picked by hand");
  assert.equal(likelyWallet("c1", [], [spent("tng", 5)]), undefined, "no wallets");
  const imported = { bankKey: "k1" };
  assert.equal(of("c1", [spent("visa", 5, today, imported), spent("tng", 5)]), "tng", "what was typed says more than a bank's statement");
  assert.equal(of("c1", [spent("visa", 5, today, imported), spent("tng", 5, today, { categoryId: "c2" })]), "visa", "if anything was");
});

test("the wallet of a rule or a subscription: the one picked for it, never another one", () => {
  const wallets = [{ id: "cash" }, { id: "tng" }];
  const of = (item, transactions = []) => walletOfMaker({ id: "r1", categoryId: "c1", ...item }, wallets, transactions);
  assert.equal(of({ walletId: "tng" }), "tng");
  assert.equal(of({ walletId: "" }), "", "none, picked by hand");
  assert.equal(of({ walletId: "deleted" }), "", "its wallet was deleted: in none");
  // from before there were wallets
  assert.equal(of({}, [spent("tng", 30)]), undefined, "another record of its category says nothing");
  const own = (walletId, more) => spent(walletId, 900, today, { id: "rec_r1_2026-10", recurringRuleId: "r1", ...more });
  assert.equal(of({}, [spent("tng", 30), own("cash"), own("tng", { id: "rec_r1_2026-09" })]), "cash", "its own last record was put into one");
  assert.equal(of({}, [own(undefined), own("cash", { id: "rec_r1_2026-09" })]), "cash");
  assert.equal(of({}, [own("deleted")]), "");
  assert.equal(of({}, [spent("tng", 55, today, { id: "sub_r1_2026-10-31" })]), "tng", "a subscription's payment");
  assert.equal(of({}, [spent("tng", 55, today, { id: "sub_r12_2026-10-31" })]), undefined, "another's");
});

test("what moved through a wallet, the latest first, with transfers seen from its side", () => {
  const at = (n) => ({ toMillis: () => n });
  const list = movementsOf("tng", {
    transactions: [spent("tng", 1, "2026-10-30", { id: "a", createdAt: at(5) }), spent("cash", 2), spent("tng", 3, today, { id: "b", createdAt: null }), spent("tng", 4, today, { id: "c", createdAt: at(1) })],
    transfers: [{ ...moved("bank", "tng", 50), id: "in", createdAt: at(3), note: "reload" }, { ...moved("tng", "cash", 9, "2026-10-29"), id: "out", createdAt: at(9) }, moved("bank", "cash", 7)],
  });
  assert.deepEqual(list.map((x) => x.id), ["b", "in", "c", "a", "out"]);
  assert.deepEqual(list.map((x) => !!x[TRANSFER]), [false, true, false, false, true]);
  assert.deepEqual([list[1].type, list[1].other, list[1].note, list[4].type, list[4].other.id], ["revenue", { id: "bank", name: "bank" }, "reload", "expense", "cash"]);
});

test("a new transfer: like the last one, else out of the bank", () => {
  const wallet = (id, kind) => ({ id, name: id, kind });
  const wallets = [wallet("cash", "cash"), wallet("bank", "bank"), wallet("visa", "card"), wallet("tng", "ewallet")];
  const ends = (known, transfers = []) => { const { from, to } = likelyEnds(known, wallets, transfers); return `${from} > ${to}`; };
  assert.equal(ends({}), "bank > cash");
  assert.equal(ends({ to: ["tng"] }), "bank > tng");
  assert.equal(ends({ to: ["bank"] }), "cash > bank");
  assert.equal(ends({ from: ["bank"] }), "bank > cash");
  assert.equal(ends({ from: ["cash"] }), "cash > visa");
  assert.equal(ends({ from: ["tng"], to: ["visa"] }), "tng > visa");
  assert.equal(ends({ from: ["tng", "cash"], to: ["tng"] }), "cash > tng", "never the same at both ends");
  assert.equal(ends({ from: ["tng"], to: ["tng"] }), "undefined > tng");
  assert.equal(ends({ of: "tng" }), "bank > tng");
  assert.equal(ends({ of: "bank" }), "bank > cash");

  const moved = (fromId, toId) => ({ fromId, toId });
  const transfers = [moved("bank", "gone"), moved("cash", "tng"), moved("bank", "visa")]; // the last one first
  assert.equal(ends({}, transfers), "cash > tng");
  assert.equal(ends({ of: "bank" }, transfers), "bank > visa");
  assert.equal(ends({ of: "tng" }, transfers), "cash > tng");
  assert.equal(ends({ to: ["visa"] }, transfers), "bank > visa");
  assert.equal(ends({ from: ["bank"], to: ["tng"] }, transfers), "bank > tng");
  assert.equal(ends({ from: ["bank", "cash"], to: ["tng"] }, transfers), "cash > tng", "as the last time, if that fits");
  assert.equal(ends({ to: ["tng"] }, [moved("tng", "tng"), ...transfers]), "cash > tng", "one that went nowhere says nothing");
});

test("what was moved in a time", () => {
  const transfers = [moved("bank", "tng", 50.1), moved("bank", "tng", 0.2, "2026-10-01"), moved("bank", "tng", 9, "2026-09-30"), moved("tng", "bank", 5), moved("cash", "tng", 7)];
  const period = { from: "2026-10-01", to: "2026-10-31" };
  assert.deepEqual(movedIn({ to: ["tng"], period }, transfers), { sum: 57.3, count: 3 });
  assert.deepEqual(movedIn({ from: ["bank"], to: ["tng", "cash"], period }, transfers), { sum: 50.3, count: 2 });
  assert.deepEqual(movedIn({ from: ["visa"], period }, transfers), { sum: 0, count: 0 });
});
