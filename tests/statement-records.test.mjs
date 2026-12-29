import { test } from "node:test";
import assert from "node:assert/strict";
import { alreadyThere, categoryFor, keysOf, learnFrom, movedWithin, otherWallet, walletOfStatement } from "../js/statement-records.js";

const row = (dateISO, amount, said, type = "expense", more = {}) => ({ dateISO, amount, type, said, text: said, category: "", account: 0, ...more });
const tx = (id, dateISO, amount, more = {}) => ({ id, dateISO, amount, type: "expense", note: "", categoryId: "food", ...more });
const WALLETS = ["bank", "tng", "cash"].map((id) => ({ id }));
/** Which record or transfer each row is, by id. */
const there = (rows, { transactions = [], transfers = [], walletId = "bank", wallets = WALLETS, guessOf }) => {
  const found = alreadyThere(rows, { keys: keysOf(rows), transactions, transfers, wallets, walletId, guessOf });
  return rows.map((_, i) => (found.get(i)?.tx ?? found.get(i)?.transfer)?.id ?? null);
};
/** Records as they are after a statement was added. */
const added = (rows, more = {}) => rows.map((r, i) => tx(`${r.said}${r.dateISO.slice(8)}`, r.dateISO, r.amount, { type: r.type, note: r.text, bankKey: keysOf(rows)[i], ...more }));

test("each row has a key of its own, the same whenever the file is read again", () => {
  const rows = [row("2026-10-01", 3.5, "KOPITIAM 123"), row("2026-10-01", 3.5, "KOPITIAM 123"), row("2026-10-02", 3.5, "KOPITIAM 123")];
  const keys = keysOf(rows);
  assert.equal(new Set(keys).size, 3, "two coffees on one day are two rows");
  assert.deepEqual(keysOf(rows.map((r) => ({ ...r }))), keys);
  assert.deepEqual(keysOf([rows[2], rows[0]]), [keys[2], keys[0]], "in another file, with other rows");
  assert.notEqual(keysOf([{ ...rows[0], type: "revenue" }])[0], keys[0]);
  assert.deepEqual(keys.map((key) => key.slice(0, 6)), ["261001", "261001", "261002"], "it starts with the day");
  // They are stored with the records: if they were others in a new version, all of a statement would be added once more.
  assert.deepEqual(keysOf([row("2026-10-05", 12.5, "KFC KLCC"), row("2026-10-05", 12.5, "KFC KLCC"), row("2026-10-06", 3000, "工资 ACME", "revenue")]), ["26100522h7tf4e704", "2610051srzxenji9d", "2610061kef5ezyjzr"]);
});

test("a row that was imported before is there, whatever became of its record", () => {
  const rows = [row("2026-10-01", 12.5, "KFC"), row("2026-10-01", 12.5, "GRAB")];
  const [key] = keysOf(rows);
  assert.deepEqual(there(rows, { transactions: [tx("a", "2026-09-01", 99, { bankKey: key, walletId: "bank", type: "revenue" })] }), ["a", null]);
  assert.deepEqual(there(rows, { transactions: [tx("a", "2026-09-01", 99, { matchKey: key })] }), ["a", null]);
  assert.deepEqual(there(rows, { transfers: [{ id: "m", fromId: "bank", toId: "tng", amount: 1, dateISO: "2026-01-01", fromKey: key }] }), ["m", null]);
  assert.deepEqual(there(rows, { transactions: [tx("a", "2026-10-01", 12.5, { bankKey: key }), tx("b", "2026-10-01", 12.5, { bankKey: key })] }), ["a", null], "one that is there twice isn't another row as well");
});

test("a purchase is new, though one like it was imported from an earlier statement or from that of another wallet", () => {
  const september = [row("2026-09-29", 2.1, "PLUS TOLL"), row("2026-09-30", 2.1, "PLUS TOLL"), row("2026-09-30", 5, "KOPITIAM")];
  const october = [row("2026-10-01", 2.1, "PLUS TOLL"), row("2026-10-02", 2.1, "PLUS TOLL"), row("2026-10-03", 5, "NASI LEMAK")];
  assert.deepEqual(there(october, { transactions: added(september, { walletId: "bank" }) }), [null, null, null]);
  assert.deepEqual(there(october, { transactions: added(september), wallets: [], walletId: "" }), [null, null, null]);
  const tng = [row("2026-10-02", 2.1, "PARKING"), row("2026-10-03", 5, "PLUS TOLL"), row("2026-10-03", 12.35, "PLUS")];
  assert.deepEqual(there([...october, row("2026-10-03", 12.35, "PLUS TOLL")], { transactions: added(tng, { walletId: "tng" }) }), [null, null, null, null]);
  assert.deepEqual(there(october, { transactions: added(tng), wallets: [], walletId: "" }), [null, null, null]);
});

test("the same statement in another form is there, too", () => {
  const pdf = [row("2026-10-05", 12.35, "SALE DEBIT KFC KLCC"), row("2026-10-06", 10, "GRAB RIDES"), row("2026-10-08", 10, "PARKING")];
  const csv = [row("2026-10-05", 12.35, "KFC"), row("2026-10-07", 10, "GRAB*A-7XK"), row("2026-10-08", 10, "24 HOUR CAR PARK")];
  assert.deepEqual(there(csv, { transactions: added(pdf, { walletId: "bank" }) }), ["SALE DEBIT KFC KLCC05", "GRAB RIDES06", "PARKING08"], "of the same day, or booked one day later");
  assert.deepEqual(there(csv, { transactions: added(pdf), wallets: [], walletId: "" }), ["SALE DEBIT KFC KLCC05", "GRAB RIDES06", null], "without wallets it must have a word of it: it may be of another account");
});

test("a statement that was added to the wrong wallet is found there, but not a few rows that are the same by chance", () => {
  const rows = [row("2026-10-01", 0.05, "INTEREST", "revenue"), row("2026-10-05", 12.5, "KFC"), row("2026-10-06", 8.9, "GRAB")];
  assert.deepEqual(there(rows, { transactions: added(rows, { walletId: "cash" }) }), ["INTEREST01", "KFC05", "GRAB06"]);
  assert.deepEqual(there(rows, { transactions: added(rows.slice(0, 1), { walletId: "tng" }) }), [null, null, null]);
  assert.deepEqual(there(rows, { transactions: added(rows, { walletId: "deleted" }) }), ["INTEREST01", "KFC05", "GRAB06"], "one that is gone is no other wallet");
  const both = [...added(rows, { walletId: "cash" }), ...added(rows, { walletId: "bank" }).map((x) => ({ ...x, id: `bank ${x.id}` }))];
  assert.deepEqual(there(rows, { transactions: both }), ["bank INTEREST01", "bank KFC05", "bank GRAB06"], "those in this wallet first");
});

test("a record typed by hand is the row of the same amount a few days around", () => {
  const rows = [row("2026-10-01", 1, "first"), row("2026-10-10", 12.35, "KFC"), row("2026-10-31", 1, "last")];
  const near = (...list) => there(rows, { transactions: list })[1];
  assert.equal(near(tx("a", "2026-10-06", 12.35)), "a");
  assert.equal(near(tx("a", "2026-10-14", 12.35)), "a");
  assert.equal(near(tx("a", "2026-10-15", 12.35)), null);
  assert.equal(near(tx("a", "2026-10-10", 12.36)), null);
  assert.equal(near(tx("a", "2026-10-10", 12.35, { type: "revenue" })), null);
  assert.equal(near(tx("far", "2026-10-08", 12.35), tx("near", "2026-10-11", 12.35)), "near");
  assert.equal(near(tx("lunch", "2026-10-10", 12.35, { note: "lunch" }), tx("kfc", "2026-10-10", 12.35, { note: "KFC" })), "kfc", "of two, the one whose note is in the text");
});

test("many things cost 10.00: then the category must fit, or a word", () => {
  const rows = [row("2026-10-01", 1, "first"), row("2026-10-10", 10, "PARKING KLCC"), row("2026-10-31", 1, "last")];
  const near = (dateISO, more, category = "car", options = {}) => there(rows, { transactions: [tx("a", dateISO, 10, { walletId: "bank", ...more })], guessOf: () => (category ? `c:${category}` : ""), ...options })[1];
  assert.equal(near("2026-10-10", { categoryId: "food" }), "a", "of the same day");
  assert.equal(near("2026-10-11", { categoryId: "food" }), null);
  assert.equal(near("2026-10-13", { categoryId: "car" }), "a");
  assert.equal(near("2026-10-14", { categoryId: "car" }), null);
  assert.equal(near("2026-10-14", { categoryId: "food", note: "parking" }), "a");
  assert.equal(near("2026-10-11", { categoryId: "food" }, ""), "a", "nothing tells what the row is");
  assert.deepEqual(["2026-10-12", "2026-10-13"].map((day) => near(day, { categoryId: "car" }, "car", { wallets: [], walletId: "" })), ["a", null], "without wallets it may have been paid with anything");
});

test("what was typed for a day that isn't in the file is seldom a row of it", () => {
  const at = (dateISO, amount, more) => there([row("2026-10-01", amount, "PARKING"), row("2026-10-31", 1, "last")], { transactions: [tx("a", dateISO, amount, more)] })[0];
  assert.deepEqual([at("2026-09-30", 10), at("2026-09-30", 10, { note: "parking" }), at("2026-09-29", 12.35), at("2026-09-28", 12.35)], [null, "a", "a", null]);
});

test("each record stands for one row, in this file and in the next one", () => {
  const rows = [row("2026-10-01", 5, "KOPITIAM"), row("2026-10-02", 5, "KOPITIAM"), row("2026-10-03", 5, "KOPITIAM")];
  assert.deepEqual(there(rows, { transactions: [tx("b", "2026-10-02", 5), tx("c", "2026-10-03", 5)] }), [null, "b", "c"]);
  const september = [row("2026-09-30", 12.35, "KFC")];
  const typed = tx("kfc", "2026-10-01", 12.35, { note: "KFC" });
  assert.deepEqual(there(september, { transactions: [typed] }), ["kfc"]);
  assert.deepEqual(there([row("2026-10-01", 12.35, "KFC")], { transactions: [{ ...typed, matchKey: keysOf(september)[0] }] }), [null]);
});

test("a record typed into another wallet is only the same on the same day, if more than the amount fits", () => {
  const at = (dateISO, amount, more = {}) => there([row("2026-10-10", amount, "KFC")], { transactions: [tx("a", dateISO, amount, { walletId: "cash", ...more })], guessOf: () => "c:food" })[0];
  assert.deepEqual([at("2026-10-10", 12.35), at("2026-10-11", 12.35), at("2026-10-10", 10, { categoryId: "car" }), at("2026-10-10", 10), at("2026-10-10", 10, { categoryId: "car", note: "kfc" })], ["a", null, null, "a", "a"]);
  const both = [tx("cash", "2026-10-10", 12.35, { walletId: "cash" }), tx("bank", "2026-10-12", 12.35, { walletId: "bank" })];
  assert.deepEqual(there([row("2026-10-10", 12.35, "KFC"), row("2026-10-12", 1, "last")], { transactions: both }), ["bank", null], "one in this wallet comes first");
});

test("a transfer is the row at the end that the statement is from", () => {
  const transfer = { id: "m", fromId: "bank", toId: "tng", amount: 50, dateISO: "2026-10-05", note: "" };
  const [out, into] = [[row("2026-10-05", 50, "TNG")], [row("2026-10-05", 50, "Reload", "revenue")]];
  const all = (transfers) => [there(out, { transfers }), there(into, { transfers }), there(into, { transfers, walletId: "tng" }), there(out, { transfers, walletId: "" })];
  assert.deepEqual(all([transfer]), [["m"], [null], ["m"], [null]]);
  assert.deepEqual(all([{ ...transfer, fromId: "deleted" }]), [["m"], [null], ["m"], [null]], "typed for a bank's wallet that was deleted and made anew");
  // Added from the bank's statement: the e-wallet's has its other end, on the next day.
  const fromBank = { ...transfer, dateISO: "2026-10-04", fromKey: keysOf([row("2026-10-04", 50, "TNG RELOAD")])[0] };
  assert.deepEqual(there(into, { transfers: [fromBank], walletId: "tng" }), ["m"]);
  assert.deepEqual(there([row("2026-10-06", 50, "TNG RELOAD"), row("2026-10-08", 1, "x")], { transfers: [fromBank] }), [null, null], "the next reload is another one");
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

test("a person's name may have a word for something in it, and isn't that of another person", () => {
  for (const said of ["DUITNOW TRANSFER TAN MEE LING", "TRANSFER TO A/C LIM PAU LIN", "IBG TRANSFER NG TEA HUAT", "INSTANT TRANSFER HO BOOK SENG", "DUITNOW TRANSFER GUARDIAN SECURITY"]) assert.equal(guess(said), null, said);
  assert.equal(guess("DUITNOW TRANSFER ABU BAKAR ROTI"), "Food");
  assert.equal(guess("DUITNOW QR TEH TARIK PLACE"), "Food", "paid at a shop");
  const before = [["TAN AH KOW", "Bills"], ["OUTWARD INST TRF LANDLORD WONG", "Bills"], ["AMIN MAJU KLANG", "Bills"]];
  assert.deepEqual(["TRANSFER TO A/C TAN AH KOW", "TRANSFER TO A/C TAN BEE LAN", "OUTWARD INST TRF ALI BIN ABU"].map((said) => guess(said, { before })), ["Bills", null, null]);
  assert.deepEqual(["SALE DEBIT AMIN MAJU BANGSAR", "DUITNOW TRANSFER AMIN MAJU LEE"].map((said) => guess(said, { before })), ["Bills", null], "two shops that start alike may be one");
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
  // Paid with a card, or something else done at the machine.
  for (const said of ["DEBIT CARD PAYMENT KFC KLCC", "DEBIT CARD PAYMENT", "CARD PAYMENT SHOPEE", "VISA PAYMENT GRAB", "PAYMENT CARDIO CLINIC", "ATM TRANSFER TO ALI BIN ABU", "ATM IBFT TO CIMB LIM", "ATM BILL PAYMENT TNB", "ATM CARD ANNUAL FEE"]) assert.equal(other(said), null, said);
  assert.equal(other("CARD PAYMENT CIMB PLATINUM"), "visa");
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
  assert.equal(of("CREDIT CARD STATEMENT\nCash Advance Limit 5,000.00"), "visa", "never the cash in the pocket for the word");
  assert.equal(of("Savings Account\nEnjoy 5% cash back"), "bank");
  assert.equal(of("Savings Account", "visa"), "bank", "not the card that was used last");
});

test("a card's statement names its bank, too, which has a wallet of its own", () => {
  const list = [{ id: "cash", name: "Cash", kind: "cash" }, { id: "bank", name: "Maybank", kind: "bank" }, { id: "gold", name: "CIMB Gold", kind: "card" }, { id: "visa", name: "Maybank Visa", kind: "card" }];
  const head = "Maybank Islamic Berhad\nCREDIT CARD STATEMENT\nCredit Limit 10,000.00";
  assert.equal(walletOfStatement({ head }, { wallets: list, last: "bank" }), "visa");
  assert.equal(walletOfStatement({ head: "CREDIT CARD STATEMENT\nCredit Limit 10,000.00" }, { wallets: list, last: "visa" }), "visa", "of several cards the one it was the last time");
  assert.equal(walletOfStatement({ head }, { wallets: list.slice(0, 2), last: "bank" }), "", "without a wallet for the card in none");
});

test("of more accounts in a file, only what names a wallet tells the others", () => {
  const rest = wallets.filter((w) => w.id !== "tng");
  assert.equal(walletOfStatement({ head: "GO+ Transactions", others: true }, { wallets: rest, last: "bank" }), "");
  assert.equal(walletOfStatement({ head: "Maybank savings account", others: true }, { wallets: rest, last: "" }), "bank");
});
