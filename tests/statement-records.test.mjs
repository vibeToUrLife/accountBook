import { test } from "node:test";
import assert from "node:assert/strict";
import { alreadyThere, categoryFor, keysOf, learnFrom, movedWithin, otherWallet, walletOfStatement } from "../js/statement-records.js";

const row = (dateISO, amount, said, type = "expense", more = {}) => ({ dateISO, amount, type, said, text: said, category: "", account: 0, ...more });
const tx = (id, dateISO, amount, more = {}) => ({ id, dateISO, amount, type: "expense", note: "", categoryId: "food", ...more });
/** Which record or transfer each row is, by id. */
const there = (rows, { transactions = [], transfers = [], walletId = "bank" }) => {
  const found = alreadyThere(rows, { keys: keysOf(rows), transactions, transfers, walletId });
  return rows.map((_, i) => (found.get(i)?.tx ?? found.get(i)?.transfer)?.id ?? null);
};

test("each row has a key of its own, the same whenever the file is read again", () => {
  const rows = [row("2026-10-01", 3.5, "KOPITIAM 123"), row("2026-10-01", 3.5, "KOPITIAM 123"), row("2026-10-02", 3.5, "KOPITIAM 123")];
  const keys = keysOf(rows);
  assert.equal(new Set(keys).size, 3, "two coffees on one day are two rows");
  assert.deepEqual(keysOf(rows.map((r) => ({ ...r }))), keys);
  assert.deepEqual(keysOf([rows[2], rows[0]]), [keys[2], keys[0]], "in another file, with other rows");
  assert.notEqual(keysOf([{ ...rows[0], type: "revenue" }])[0], keys[0]);
});

test("a row that was imported before is there, whatever became of its record", () => {
  const rows = [row("2026-10-01", 12.5, "KFC"), row("2026-10-01", 12.5, "GRAB")];
  const [key] = keysOf(rows);
  assert.deepEqual(there(rows, { transactions: [tx("a", "2026-09-01", 99, { bankKey: key, walletId: "cash", type: "revenue" })] }), ["a", null]);
  assert.deepEqual(there(rows, { transfers: [{ id: "m", fromId: "x", toId: "y", amount: 1, dateISO: "2026-01-01", bankKey: key }] }), ["m", null]);
});

test("a record typed by hand is the row of the same amount a few days around", () => {
  const rows = [row("2026-10-10", 12.35, "KFC")];
  const near = (...list) => there(rows, { transactions: list })[0];
  assert.equal(near(tx("a", "2026-10-06", 12.35)), "a");
  assert.equal(near(tx("a", "2026-10-14", 12.35)), "a");
  assert.equal(near(tx("a", "2026-10-15", 12.35)), null);
  assert.equal(near(tx("a", "2026-10-10", 12.36)), null);
  assert.equal(near(tx("a", "2026-10-10", 12.35, { type: "revenue" })), null);
  assert.equal(near(tx("far", "2026-10-08", 12.35), tx("near", "2026-10-11", 12.35)), "near");
  assert.equal(near(tx("lunch", "2026-10-10", 12.35, { note: "lunch" }), tx("kfc", "2026-10-10", 12.35, { note: "KFC" })), "kfc", "of two, the one whose note is in the text");
});

test("each record stands for one row", () => {
  const rows = [row("2026-10-01", 5, "KOPITIAM"), row("2026-10-02", 5, "KOPITIAM"), row("2026-10-03", 5, "KOPITIAM")];
  assert.deepEqual(there(rows, { transactions: [tx("b", "2026-10-02", 5), tx("c", "2026-10-03", 5)] }), [null, "b", "c"]);
});

test("a record in another wallet is only the same on the same day, or the next one with an odd amount", () => {
  const at = (dateISO, amount) => there([row("2026-10-10", amount, "KFC")], { transactions: [tx("a", dateISO, amount, { walletId: "cash" })] })[0];
  assert.deepEqual([at("2026-10-10", 10), at("2026-10-11", 10), at("2026-10-11", 12.35), at("2026-10-12", 12.35)], ["a", null, "a", null]);
  const both = [tx("cash", "2026-10-10", 10, { walletId: "cash" }), tx("bank", "2026-10-12", 10, { walletId: "bank" })];
  assert.deepEqual(there([row("2026-10-10", 10, "KFC")], { transactions: both }), ["bank"], "one in this wallet comes first");
});

test("a transfer is the row at the end that the statement is from", () => {
  const transfers = [{ id: "m", fromId: "bank", toId: "tng", amount: 50, dateISO: "2026-10-05", note: "" }];
  const [out, into] = [[row("2026-10-05", 50, "TNG")], [row("2026-10-05", 50, "Reload", "revenue")]];
  assert.deepEqual([there(out, { transfers }), there(into, { transfers }), there(into, { transfers, walletId: "tng" }), there(out, { transfers, walletId: "" })], [["m"], [null], ["m"], [null]]);
});

test("money moved from one account in the file to another one in it is found on both sides", () => {
  const rows = [row("2026-10-01", 500, "TRANSFER"), row("2026-10-01", 500, "TRANSFER", "revenue", { account: 1 }), row("2026-10-01", 500, "SALARY", "revenue"), row("2026-10-02", 20, "KFC")];
  assert.deepEqual([...movedWithin(rows)].sort(), [0, 1]);
  assert.deepEqual([...movedWithin(rows.map((r) => ({ ...r, account: 0 })))], []);
});

// ── Categories ──────────────────────────────────────────────────────────────

const categories = ["Food", "Transport", "Shopping", "Groceries", "Bills", "Health", "Salary"].map((name) => ({ id: name, name }));
const guess = (said, { type = "expense", category = "", before = [] } = {}) => categoryFor({ said, type, category }, { categories, learned: learnFrom(before.map(([note, categoryId]) => ({ note, categoryId })), categories) });

test("shops are known by name", () => {
  const all = { "PAYMENT VIA MYDEBIT MCDONALDS-KOTA RAYA": "Food", "GRABFOOD KUALA LUMPUR": "Food", "GRAB RIDES-EC": "Transport", "PETRONAS TAMAN DESA": "Transport", "99 SPEEDMART 2041": "Groceries", "SHOPEE MALAYSIA": "Shopping", "WATSONS MIDVALLEY": "Health", "UNIFI BILL": "Bills", "TENAGA NASIONAL BHD": "Bills", "KLINIK FAMILI": "Health", "麦当劳 餐饮": "Food", "DUITNOW TO TAN AH KOW": null, "ATM FEE": null };
  for (const [said, is] of Object.entries(all)) assert.equal(guess(said), is, said);
});

test("what the user picked for the same shop before counts more", () => {
  const before = [["SHOPEE MALAYSIA", "Groceries"], ["Kedai Runcit Ah Hock", "Food"], ["grab", "Shopping"]];
  assert.equal(guess("SALE DEBIT SHOPEE MALAYSIA", { before }), "Groceries");
  assert.equal(guess("KEDAI RUNCIT AH HOCK KLANG", { before }), "Food", "with more after it");
  assert.equal(guess("GRABFOOD KUALA LUMPUR", { before }), "Food", "which says more than an earlier \"grab\"");
  assert.equal(guess("SHOPEE", { before: [["shopee", "gone"]] }), "Shopping", "not one that was deleted since");
});

test("the file's own category counts most, by its name", () => {
  assert.equal(guess("SHOPEE", { category: "health" }), "Health");
  assert.equal(guess("XYZ", { category: "Groceries & supermarkets" }), "Groceries");
  assert.equal(guess("XYZ", { category: "Misc" }), null);
});

test("money that came in is income, unless it came back from a shop", () => {
  assert.equal(guess("SALARY OCT ACME SDN BHD", { type: "revenue" }), "Salary");
  assert.equal(guess("GAJI", { type: "revenue" }), "Salary");
  assert.equal(guess("REFUND SHOPEE", { type: "revenue" }), "Shopping");
  assert.equal(guess("TRANSFER FROM TAN", { type: "revenue" }), null);
});

// ── Wallets ─────────────────────────────────────────────────────────────────

const wallets = [["cash", "Cash", "cash"], ["bank", "Maybank", "bank"], ["visa", "CIMB Visa", "card"], ["tng", "TNG", "ewallet"]].map(([id, name, kind]) => ({ id, name, kind }));
const other = (said, type = "expense", walletId = "bank", list = wallets) => otherWallet({ said, type }, { walletId, wallets: list, transfers: [] });

test("money that only went to another wallet is a transfer", () => {
  const all = [["CASH WITHDRAWAL ATM SS2", "cash"], ["ATM FEE", null], ["CREDIT CARD PAYMENT CIMB", "visa"], ["FPX PAYMENT CIMB CARD BILL", "visa"], ["TNG-EWALLET KUALA LUMPUR", "tng"], ["TOUCH N GO EWALLET RELOAD", "tng"], ["DUITNOW TO TAN AH KOW", null], ["KFC", null]];
  for (const [said, is] of all) assert.equal(other(said), is, said);
  assert.equal(other("CASH DEPOSIT CDM", "revenue"), "cash");
  assert.equal(other("PAYMENT RECEIVED - THANK YOU", "revenue", "visa"), "bank");
  assert.equal(other("Reload via FPX", "revenue", "tng"), "bank");
  assert.equal(other("Quick Reload Payment (via GO+ Balance)", "revenue", "tng"), null, "money that was in the e-wallet all the time");
  assert.equal(other("REFUND SHOPEE", "revenue", "visa"), null);
});

test("without such a wallet, or in none, nothing is a transfer", () => {
  assert.equal(other("CASH WITHDRAWAL", "expense", "bank", wallets.filter((w) => w.id !== "cash")), null);
  assert.equal(other("CASH WITHDRAWAL", "expense", ""), null);
  const cards = [...wallets, { id: "amex", name: "Maybank Amex", kind: "card" }];
  assert.equal(other("CREDIT CARD PAYMENT CIMB", "expense", "bank", cards), "visa", "of two cards the one that is named");
  assert.equal(other("CREDIT CARD PAYMENT", "expense", "bank", cards), null);
});

test("the wallet that a statement is of", () => {
  const of = (head, last) => walletOfStatement({ head }, { wallets, last });
  assert.equal(of("Maybank Islamic Berhad statement of account"), "bank");
  assert.equal(of("CREDIT CARD STATEMENT"), "visa");
  assert.equal(of("Touch 'n Go eWallet history"), "tng");
  assert.equal(of("penyata", "cash"), "cash", "nothing says it: as the last time");
  assert.equal(of("penyata", "gone"), "bank");
  assert.equal(walletOfStatement({ head: "" }, { wallets: [], last: "" }), "");
});
