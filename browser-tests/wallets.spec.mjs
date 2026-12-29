// Wallets: how much is left in cash, bank, credit card and e-wallet, the transfers between
// them, and the wallet in everything that adds records.
import { readFile } from "node:fs/promises";
import { appTests, view, addForm, pick, picked, openRecord, docs, settle, reopen, U, ts, cat } from "./lib.mjs";

const app = appTests();
const RM = [U + "settings/preferences", { currencySymbol: "RM" }];
const FOOD = cat("food", "Food"), PETROL = cat("petrol", "Petrol");
const wallet = (id, name, kind, opening, since = "2026-10-20") => [`${U}wallets/${id}`, { name, kind, opening, since, createdAt: ts(`2026-10-0${1 + ["cash", "bank", "visa", "tng"].indexOf(id)}T00:00:00Z`) }];
const WALLETS = [wallet("cash", "Cash", "cash", 120), wallet("bank", "Maybank", "bank", 3000.5), wallet("visa", "Visa", "card", -200), wallet("tng", "TNG", "ewallet", 18.5)];
const tx = (id, amount, dateISO, walletId, more = {}) => [`${U}transactions/${id}`, { categoryId: "food", categoryName: "Food", type: "expense", amount, note: id, dateISO, createdAt: ts(`${dateISO}T03:00:00Z`), ...(walletId === undefined ? {} : { walletId }), ...more }];
const transfer = (id, fromId, toId, amount, dateISO, note = "") => {
  const names = { cash: "Cash", bank: "Maybank", visa: "Visa", tng: "TNG" };
  return [`${U}transfers/${id}`, { fromId, fromName: names[fromId], toId, toName: names[toId], amount, dateISO, note, createdAt: ts(`${dateISO}T04:00:00Z`) }];
};

const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, " ").trim();
const all = (page, selector) => page.$$eval(selector, (els) => els.map((el) => el.innerText.replace(/\s+/g, " ").trim()));
/** What the Wallets page says is in each: "Cash RM120.00, Visa Credit card RM200.00 owed, …" */
const balances = async (page) => { await view(page, "wallets"); return (await all(page, "#walletList .rec")).join(", "); };
const open = async (page, id) => { await view(page, "wallets"); await page.click(`#walletList [data-id="${id}"]`); await settle(page, 300); };
const save = async (page, amount) => { await page.fill("#txAmount", amount); await page.click("#txSubmitBtn"); await settle(page, 250); };
/** The wallets on the cards of the rules ("recurring") or the subscriptions ("subs"). */
const onCards = (page, list) => page.$$eval(`#${list}Container .card-wallet select`, (els) => els.map((el) => el.selectedOptions[0].text).join());
/** The clock of the phone moves on, and the app is opened again. */
const wakeOn = async (page, ctx, iso) => {
  await ctx.clock.setFixedTime(new Date(iso));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await settle(page, 500);
};
const later = (page, path, data) => page.evaluate(([p, d]) => window.__otherDevice(p, d), [U + path, data]).then(() => settle(page, 200));
const added = async (page) => Object.entries(await docs(page, U + "transactions/")).filter(([id]) => id.startsWith("id") || !/^[a-z]+$/.test(id)).map(([, d]) => d);

app("the first wallets: what is in them now, on their page and on the Dashboard", { seed: [RM, FOOD] }, async (page, check) => {
  await view(page, "record");
  check("without any, Add Record has no such row", await page.isHidden("#txWalletRow"));
  await save(page, "5.00");
  check("and a record says nothing about it", Object.values(await docs(page, U + "transactions/")).every((d) => !("walletId" in d)));
  await view(page, "dashboard");
  check("nor does the Dashboard", await page.isHidden("#dashWalletsBox"));
  await view(page, "records");
  check("nor the filter", await page.$eval("#walletFilter", (el) => el.hidden));

  await view(page, "wallets");
  check("the page says what to do", (await text(page, "#walletList")).startsWith("Add the places your money is in"));
  await page.click("#addWalletBtn");
  await page.fill("#walletAmount", "120"); await page.keyboard.press("Enter"); await settle(page, 200);
  check("a name isn't needed", (await balances(page)) === "Cash RM120.00", await balances(page));
  await page.click("#addWalletBtn"); await pick(page, "#walletKind", "bank"); await page.fill("#walletName", "Maybank"); await page.fill("#walletAmount", "3000.50"); await page.click("#walletSubmitBtn"); await settle(page, 200);
  await page.click("#addWalletBtn"); await pick(page, "#walletKind", "card");
  check("a card is asked for what is owed", (await text(page, "#walletAmountLabel")) === "What you owe on it now");
  await page.fill("#walletName", "Visa"); await page.fill("#walletAmount", "200"); await page.click("#walletSubmitBtn"); await settle(page, 200);
  await page.click("#addWalletBtn"); await pick(page, "#walletKind", "ewallet"); await page.fill("#walletName", "TNG"); await page.click("#walletSubmitBtn"); await settle(page, 200);

  check("all of them", (await balances(page)) === "Cash RM120.00, Maybank Bank account RM3000.50, Visa Credit card RM200.00 owed, TNG E-wallet RM0.00", await balances(page));
  check("together", (await text(page, "#walletSummary")).startsWith("In all wallets RM2920.50 You have RM3120.50 and owe RM200.00 on cards."), await text(page, "#walletSummary"));
  const stored = Object.values(await docs(page, U + "wallets/"));
  check("what is stored", stored.map((w) => `${w.name} ${w.kind} ${w.opening} ${w.since}`).join() === "Cash cash 120 2026-10-31,Maybank bank 3000.5 2026-10-31,Visa card -200 2026-10-31,TNG ewallet 0 2026-10-31", JSON.stringify(stored));
  await view(page, "dashboard");
  check("Dashboard", (await all(page, ".wallet-tile")).join() === "Cash RM120.00,Maybank RM3000.50,Visa · owed RM200.00,TNG RM0.00" && (await text(page, "#dashWalletsTotal")) === "RM2920.50", (await all(page, ".wallet-tile")).join());
  await page.click('.wallet-tile[data-id]'); await settle(page, 200);
  check("a tile opens its wallet", (await text(page, "#walletTitle")) === "Cash");
});

app("a record goes to the wallet picked, and the next one like it goes there by itself", { seed: [RM, FOOD, PETROL, ...WALLETS, tx("fill", 50, "2026-10-25", "visa", { categoryId: "petrol", categoryName: "Petrol" })] }, async (page, check) => {
  await view(page, "record"); await pick(page, "#txCategory", "food");
  check("nothing in Food yet: the wallet used last", (await picked(page, "#txWallet")) === "visa", await picked(page, "#txWallet"));
  await pick(page, "#txWallet", "tng"); await page.fill("#txNote", "kopi");
  check("what is picked stays while the rest is typed", (await picked(page, "#txWallet")) === "tng");
  await save(page, "3.50");
  check("the toast says where", (await text(page, "#undoToast")).includes("Saved RM3.50 · Food · TNG"), await text(page, "#undoToast"));
  check("the next one in Food", (await picked(page, "#txWallet")) === "tng", await picked(page, "#txWallet"));
  await pick(page, "#txCategory", "petrol");
  check("Petrol goes to the card", (await picked(page, "#txWallet")) === "visa", await picked(page, "#txWallet"));
  await pick(page, "#txCategory", "food"); await pick(page, "#txWallet", "cash"); await pick(page, "#txCategory", "petrol");
  check("unless one is picked", (await picked(page, "#txWallet")) === "cash");
  await save(page, "20.00");
  await pick(page, "#txCategory", "food"); await pick(page, "#txWallet", ""); await save(page, "9.00");
  const saved = await added(page);
  check("stored", saved.map((d) => `${d.amount} ${d.walletId}`).sort().join() === "20 cash,3.5 tng,9 ", JSON.stringify(saved));

  check("what is left", (await balances(page)) === "Cash RM100.00, Maybank Bank account RM3000.50, Visa Credit card RM250.00 owed, TNG E-wallet RM15.00", await balances(page));
  await view(page, "records");
  check("the list names the wallet", (await all(page, "#recordList .rec")).some((r) => /kopi -RM3\.50 TNG$/.test(r)), (await all(page, "#recordList .rec")).join(" | "));
  await open(page, "tng");
  check("its own list doesn't", (await all(page, "#walletRecords .rec")).join() === "Food kopi -RM3.50", (await all(page, "#walletRecords .rec")).join());
  check("nothing about it in the draft", !(await page.evaluate(() => JSON.stringify(localStorage))).includes("walletId"));
});

app("the wallet suggested doesn't change by itself while a record is typed", { seed: [RM, FOOD, PETROL, ...WALLETS, tx("kopi", 4, "2026-10-29", "tng"), tx("fill", 60, "2026-10-28", "visa", { categoryId: "petrol", categoryName: "Petrol" })], init: `window.__HELD = ["${U}transactions"];` }, async (page, check) => {
  const wallet = () => picked(page, "#txWallet"), elsewhere = (id, walletId, minute) => page.evaluate((x) => window.__otherDevice(...x), tx(id, 9, "2026-10-31", walletId, { createdAt: ts(`2026-10-31T01:0${minute}:00Z`) }));
  await pick(page, "#txCategory", "food"); await page.fill("#txAmount", "5.00");
  await page.evaluate(() => window.__arrive()); await settle(page, 200);
  check("typed before the records were there: then the one that was used last for it", (await wallet()) === "tng", await wallet());
  await elsewhere("theirs", "bank", 1); await settle(page, 200);
  check("somebody else adds one like it from another wallet", (await wallet()) === "tng", await wallet());
  await page.click("#txSubmitBtn"); await settle(page, 300);
  const added = Object.values(await docs(page, U + "transactions/")).find((x) => x.amount === 5);
  check("it goes where it said", added.walletId === "tng", JSON.stringify(added));

  await pick(page, "#txCategory", "petrol");
  check("another category, another wallet", (await wallet()) === "visa", await wallet());
  await page.click('#txWallet label:has([value="visa"])'); await pick(page, "#txCategory", "food");
  check("one that was tapped stays, also if it was the one suggested", (await wallet()) === "visa", await wallet());
});

app("the edit form changes the wallet only when asked to", { seed: [RM, FOOD, ...WALLETS, tx("old", 5, "2026-10-30"), tx("gone", 6, "2026-10-30", "deleted"), tx("kopi", 7, "2026-10-30", "tng")] }, async (page, check) => {
  const change = async (id, wallet) => {
    await view(page, "records"); await openRecord(page, id);
    const was = await picked(page, "#editTxWallet");
    await page.fill("#editTxNote", "changed");
    if (wallet !== undefined) await pick(page, "#editTxWallet", wallet);
    await page.click("#editTxForm button[type=submit]"); await settle(page, 250);
    const now = (await docs(page, U + "transactions/"))[id];
    return `${was || "none"} > ${"walletId" in now ? now.walletId || "none" : "unsaid"}, ${now.note}`;
  };
  const results = [await change("old"), await change("gone"), await change("kopi"), await change("old", "cash"), await change("kopi", ""), await change("gone", "visa")];
  check("each", results.join(" | ") === "none > unsaid, changed | none > deleted, changed | tng > tng, changed | none > cash, changed | tng > none, changed | none > visa, changed", results.join(" | "));
  check("the balances follow", (await balances(page)).startsWith("Cash RM115.00, Maybank Bank account RM3000.50, Visa Credit card RM206.00 owed, TNG E-wallet RM18.50"), await balances(page));
});

app("what is dated before the amount was entered changes nothing, nor what is still to come", { seed: [RM, FOOD, ...WALLETS, tx("before", 40, "2026-10-19", "cash"), tx("since", 20, "2026-10-20", "cash"), tx("later", 10, "2026-11-02", "cash")] }, async (page, check) => {
  check("only the one since then", (await balances(page)).startsWith("Cash RM100.00"), await balances(page));
  await open(page, "cash");
  check("all are listed", (await all(page, "#walletRecords .rec-text b, #walletRecords .rec-note")).filter((s) => s !== "Food").join() === "later,since,before", (await all(page, "#walletRecords .rec-note")).join());
  check("and why", (await text(page, "#walletStanding")) === "In it now RM100.00 Counted from Oct 20, 2026, when you entered the amount. What was before that is in it already.", await text(page, "#walletStanding"));

  // Counted what is really there: 90
  await page.click("#editWalletBtn");
  check("the form has what the app thinks", (await page.inputValue("#walletAmount")) === "100.00");
  await page.fill("#walletName", "Purse"); await page.click("#walletSubmitBtn"); await settle(page, 200);
  let stored = (await docs(page, U + "wallets/")).cash;
  check("only the name changed", stored.name === "Purse" && stored.opening === 120 && stored.since === "2026-10-20" && !!stored.updatedAt, JSON.stringify(stored));
  await page.click("#editWalletBtn"); await page.fill("#walletAmount", "90"); await page.click("#walletSubmitBtn"); await settle(page, 200);
  stored = (await docs(page, U + "wallets/")).cash;
  check("corrected", stored.opening === 90 && stored.since === "2026-10-31" && (await text(page, "#walletStanding")).startsWith("In it now RM90.00"), JSON.stringify(stored));
  await page.click("#closeWalletModal");

  await view(page, "record"); await pick(page, "#txWallet", "cash"); await save(page, "15.00");
  check("from here on it counts again", (await balances(page)).startsWith("Purse Cash RM75.00"), await balances(page));
  await open(page, "cash"); await page.click("#editWalletBtn"); await page.fill("#walletAmount", "80"); await page.click("#walletSubmitBtn"); await settle(page, 200);
  stored = (await docs(page, U + "wallets/")).cash;
  check("corrected again, with a record of today in it", (await text(page, "#walletStanding")).startsWith("In it now RM80.00") && stored.opening === 80 && stored.counted.length === 1, JSON.stringify(stored));
  await page.click("#closeWalletModal");
  await view(page, "record"); await pick(page, "#txWallet", "cash"); await save(page, "3.00");
  check("and what comes later that day", (await balances(page)).startsWith("Purse Cash RM77.00"), await balances(page));
});

// Whoever starts with wallets has recorded this morning's lunch already, and counts the cash after it.
app("a wallet added in the evening: what was paid with it that day is in the amount typed", { seed: [RM, FOOD, wallet("tng", "TNG", "ewallet", 18.5), tx("lunch", 12, "2026-10-31"), tx("dinner", 30, "2026-10-31"), tx("future", 5, "2026-11-02")] }, async (page, check) => {
  await view(page, "wallets"); await page.click("#addWalletBtn"); await page.fill("#walletAmount", "100"); await page.click("#walletSubmitBtn"); await settle(page, 200);
  const purse = async () => (await all(page, "#walletList .rec")).find((r) => r.startsWith("Cash"));
  check("what was typed", (await purse()) === "Cash RM100.00", await purse());
  const put = async (note) => {
    await view(page, "records"); await openRecord(page, note);
    await page.click('#editTxWallet label:has-text("Cash")'); await page.click("#editTxForm button[type=submit]"); await settle(page, 250);
    await view(page, "wallets");
  };
  await put("lunch");
  check("lunch, put into it afterwards", (await purse()) === "Cash RM100.00", await purse());
  await view(page, "record"); await page.click('#txWallet label:has-text("Cash")'); await save(page, "8.00"); await view(page, "wallets");
  check("supper, added after it", (await purse()) === "Cash RM92.00", await purse());
  await view(page, "wallets"); await page.click('#walletList button.rec:has-text("TNG")'); await settle(page, 200); await page.click("#walletTransferBtn"); await settle(page, 200);
  await page.click('#transferFrom label:has-text("Cash")'); await page.fill("#transferAmount", "20.00"); await page.click("#transferSubmitBtn"); await settle(page, 200); await page.click("#closeWalletModal");
  check("and what was moved out of it", (await purse()) === "Cash RM72.00", await purse());
});

app("a transfer moves money between two wallets, and is neither spending nor income", { seed: [RM, FOOD, ...WALLETS, tx("kopi", 4, "2026-10-30", "tng")] }, async (page, check) => {
  await open(page, "tng"); await page.click("#walletTransferBtn"); await settle(page, 200);
  check("into it, from the bank", `${await picked(page, "#transferFrom")} ${await picked(page, "#transferTo")}` === "bank tng", `${await picked(page, "#transferFrom")} ${await picked(page, "#transferTo")}`);
  await page.click("#transferSubmitBtn");
  check("an amount is needed", (await text(page, "#transferError")) === "Enter an amount greater than 0.");
  await page.fill("#transferAmount", "50.00"); await page.keyboard.press("Enter"); await settle(page, 250);
  check("the form closes, with a word about it", (await page.isHidden("#transferModal")) && (await text(page, "#undoToast")).includes("Moved RM50.00: Maybank → TNG"), await text(page, "#undoToast"));
  check("in the wallet's list", (await all(page, "#walletRecords .rec")).join() === "From Maybank +RM50.00,Food kopi -RM4.00", (await all(page, "#walletRecords .rec")).join());
  await page.click("#closeWalletModal");
  check("both changed", (await balances(page)) === "Cash RM120.00, Maybank Bank account RM2950.50, Visa Credit card RM200.00 owed, TNG E-wallet RM64.50", await balances(page));
  check("the sum didn't", (await text(page, "#walletSummary .hero-amount")) === "RM2935.00", await text(page, "#walletSummary"));
  await view(page, "dashboard");
  check("nor what was spent", (await text(page, "#dashMonth .hero-amount")) === "RM4.00", await text(page, "#dashMonth .hero-amount"));

  // Changed: 80, to the card
  await open(page, "bank"); await page.click('#walletRecords [data-action="open-transfer"]'); await settle(page, 200);
  await page.fill("#transferAmount", "80.00"); await pick(page, "#transferTo", "visa"); await page.fill("#transferNote", "card bill"); await page.click("#transferSubmitBtn"); await settle(page, 200);
  check("changed", (await all(page, "#walletRecords .rec")).join() === "To Visa card bill -RM80.00", (await all(page, "#walletRecords .rec")).join());
  // The other way round, by picking the same wallet for both
  await page.click('#walletRecords [data-action="open-transfer"]'); await settle(page, 200); await pick(page, "#transferFrom", "visa");
  check("the two change places", `${await picked(page, "#transferFrom")} ${await picked(page, "#transferTo")}` === "visa bank");
  await page.keyboard.press("Escape"); await settle(page, 100);
  check("Escape closes only the form", (await page.isHidden("#transferModal")) && (await page.isVisible("#walletModal")));
  await page.click('#walletRecords [data-action="open-transfer"]'); await settle(page, 200); await page.click("#deleteTransferBtn"); await page.click("#confirmYesBtn"); await settle(page, 200);
  check("deleted", (await all(page, "#walletRecords .rec")).length === 0 && !Object.keys(await docs(page, U + "transfers/")).length);
  await page.click("#undoToast button"); await settle(page, 200);
  const [back] = Object.values(await docs(page, U + "transfers/"));
  check("and back", back?.amount === 80 && back.toId === "visa" && back.toName === "Visa" && back.note === "card bill", JSON.stringify(back));
});

app("deleting a wallet leaves its records", { seed: [RM, FOOD, ...WALLETS, tx("kopi", 4, "2026-10-30", "tng"), transfer("m1", "bank", "tng", 50, "2026-10-29", "top up")] }, async (page, check) => {
  await open(page, "tng"); await page.click("#editWalletBtn"); await page.click("#deleteWalletBtn");
  check("the question", (await text(page, "#confirmToast")).startsWith("Delete this wallet? Its records stay, in no wallet."), await text(page, "#confirmToast"));
  await page.click("#confirmYesBtn"); await settle(page, 200);
  check("its windows are closed", (await page.isHidden("#walletModal")) && (await page.isHidden("#walletFormModal")));
  check("gone, and what it had with the bank stays", (await balances(page)) === "Cash RM120.00, Maybank Bank account RM2950.50, Visa Credit card RM200.00 owed", await balances(page));
  await view(page, "records");
  check("the record is in none", (await all(page, "#recordList .rec")).join() === "Food kopi -RM4.00", (await all(page, "#recordList .rec")).join());
  await open(page, "bank");
  check("the transfer still has its name", (await all(page, "#walletRecords .rec")).join() === "To TNG top up -RM50.00", (await all(page, "#walletRecords .rec")).join());
  await page.click("#walletRecords .rec"); await settle(page, 200);
  check("also in its form", (await all(page, "#transferTo label")).join() === "Cash,Maybank,Visa,TNG (deleted)" && (await picked(page, "#transferTo")) === "tng", (await all(page, "#transferTo label")).join());
  await page.fill("#transferAmount", "60.00"); await page.click("#transferSubmitBtn"); await settle(page, 200);
  const moved = (await docs(page, U + "transfers/")).m1;
  check("which can be saved", moved.amount === 60 && moved.toId === "tng" && moved.toName === "TNG", JSON.stringify(moved));
  await page.click("#closeWalletModal"); await page.click("#undoToast button"); await settle(page, 250);
  check("Undo brings it back with all of it", (await balances(page)).endsWith("TNG E-wallet RM74.50"), await balances(page));

  await open(page, "tng"); await page.click("#editWalletBtn");
  await page.evaluate((u) => window.__otherDevice(u + "wallets/tng", null), U); await settle(page, 200);
  check("deleted on another phone: its windows close", (await page.isHidden("#walletModal")) && (await page.isHidden("#walletFormModal")));
});

app("the records of one wallet, and the wallet in the CSV file", { seed: [RM, FOOD, ...WALLETS, tx("kopi", 4, "2026-10-30", "tng"), tx("rice", 5, "2026-10-30", "cash"), tx("old", 6, "2026-10-01"), tx("gone", 7, "2026-10-02", "deleted")] }, async (page, check) => {
  await view(page, "records"); await page.click("#filterBtn");
  const notes = () => all(page, "#recordList .rec-note");
  await page.selectOption("#walletFilter select", "tng"); await settle(page, 400);
  check("one wallet", (await notes()).join() === "kopi", (await notes()).join());
  check("said above the list", (await text(page, "#filterSummary")).includes("TNG"), await text(page, "#filterSummary"));
  await page.selectOption("#walletFilter select", { label: "No wallet" }); await settle(page, 400);
  check("none, or one deleted since", (await notes()).join() === "gone,old", (await notes()).join());
  await page.selectOption("#walletFilter select", ""); await settle(page, 400);
  const [file] = await Promise.all([page.waitForEvent("download"), page.click("#exportCsvBtn")]);
  const lines = (await readFile(await file.path(), "utf8")).replace(/^\ufeff/, "").trim().split(/\r?\n/);
  check("CSV", lines[0] === "Date,Category,Type,Amount,Note,Tags,Wallet" && lines.some((l) => l.endsWith(',"kopi","","TNG"') || l.endsWith("kopi,,TNG")) && lines.some((l) => /gone.*,("")?$/.test(l)), lines.join(" | "));
});

app("rules, subscriptions and templates have a wallet too", { seed: [RM, FOOD, ...WALLETS, [U + "templates/kopi", { label: "Kopi", categoryId: "food", categoryName: "Food", type: "expense", amount: 3, note: "kopi", walletId: "tng", createdAt: ts("2026-10-01T00:00:00Z") }],
  [U + "subscriptions/old", { name: "Spotify", categoryId: "food", categoryName: "Food", amount: 15, cycle: "month", nextRenewal: "2026-10-31", renewalDay: 31, status: "active", walletId: "visa", createdAt: ts("2026-09-01T00:00:00Z") }],
  [U + "recurring/rent", { categoryId: "food", categoryName: "Food", type: "expense", amount: 900, note: "rent", dayOfMonth: 30, startISO: "2026-10-29", walletId: "bank", createdAt: ts("2026-10-29T00:00:00Z") }]] }, async (page, check) => {
  const records = await docs(page, U + "transactions/");
  check("a rule's record", records["rec_rent_2026-10"]?.walletId === "bank", JSON.stringify(records));
  await addForm(page, "recurring"); await pick(page, "#recurringWallet", "cash"); await page.fill("#recurringAmount", "50"); await page.fill("#recurringDay", "5"); await page.click("#recurringForm button[type=submit]"); await settle(page, 200);
  check("a new rule", Object.values(await docs(page, U + "recurring/")).some((r) => r.amount === 50 && r.walletId === "cash"));
  check("the cards say which", (await onCards(page, "recurring")) === "Maybank,Cash", await onCards(page, "recurring"));

  await addForm(page, "subscriptions"); await page.fill("#subName", "Netflix"); await page.fill("#subAmount", "55"); await page.fill("#subRenewal", "2026-11-05"); await pick(page, "#subWallet", "visa"); await page.click("#subForm button[type=submit]"); await settle(page, 200);
  check("a new subscription", Object.values(await docs(page, U + "subscriptions/")).some((s) => s.name === "Netflix" && s.walletId === "visa"));
  check("and those of the subscriptions", (await onCards(page, "subs")) === "Visa,Visa", await onCards(page, "subs"));
  await page.click('[data-action="pay-sub"][data-id="old"]'); await settle(page, 250);
  if (await page.isVisible("#confirmToast")) { await page.click("#confirmYesBtn"); await settle(page, 200); }
  const paid = Object.entries(await docs(page, U + "transactions/")).find(([id]) => id.startsWith("sub_"));
  check("its payment", paid?.[1].walletId === "visa", JSON.stringify(paid));

  await view(page, "record"); await page.click('[data-action="apply-template"]'); await settle(page, 250);
  check("a template", Object.values(await docs(page, U + "transactions/")).some((d) => d.note === "kopi" && d.walletId === "tng"));
  await pick(page, "#txWallet", "cash"); await page.fill("#txNote", "nasi"); await page.fill("#txAmount", "8.00"); await page.click("#saveTemplateBtn"); await settle(page, 200);
  check("a new one", Object.values(await docs(page, U + "templates/")).some((d) => d.note === "nasi" && d.walletId === "cash"), JSON.stringify(await docs(page, U + "templates/")));
});

const BILLS = cat("bills", "Bills"), bill = { categoryId: "bills", categoryName: "Bills" };
const rule = (id, amount, dayOfMonth, more = {}) => [`${U}recurring/${id}`, { ...bill, type: "expense", amount, note: id, dayOfMonth, startISO: "2026-06-01", lastPostedMonth: "2026-10", createdAt: ts("2026-06-01T00:00:00Z"), ...more }];
const subscription = (name, amount, nextRenewal, more = {}) => [`${U}subscriptions/${name}`, { name, ...bill, amount, cycle: "month", nextRenewal, renewalDay: 1, status: "active", createdAt: ts("2026-06-02T00:00:00Z"), ...more }];

// What everybody has who used the app before there were wallets.
app("rules and subscriptions from before the wallets take money from the one they are told to, never from another record's", {
  seed: [RM, FOOD, BILLS, wallet("bank", "Maybank", "bank", 3000), wallet("tng", "TNG", "ewallet", 100), tx("phone", 10, "2026-10-28", "tng", bill),
    tx("rec_rent_2026-10", 900, "2026-10-01", undefined, { ...bill, note: "rent", recurringRuleId: "rent" }), rule("rent", 900, 1), subscription("Netflix", 55, "2026-11-01")],
}, async (page, check, { ctx }) => {
  const paid = async (start) => Object.entries(await docs(page, U + "transactions/")).filter(([id]) => id.startsWith(start)).map(([id, d]) => `${id.slice(-10)} ${d.walletId ?? "unsaid"}`).sort().join();
  await wakeOn(page, ctx, "2026-11-01T09:00:00+08:00");
  check("nobody said which wallet", (await paid("rec_rent")) === "nt_2026-10 unsaid,nt_2026-11 unsaid", await paid("rec_rent"));
  await view(page, "subscriptions"); await page.click('[data-action="pay-sub"]'); await settle(page, 250);
  check("nor for the subscription", (await paid("sub_Netflix")) === "2026-11-01 unsaid", await paid("sub_Netflix"));
  check("TNG only paid the phone", (await balances(page)) === "Maybank Bank account RM3000.00, TNG E-wallet RM90.00", await balances(page));

  await view(page, "records"); await openRecord(page, "rec_rent_2026-11"); await pick(page, "#editTxWallet", "bank"); await page.click("#editTxSaveBtn"); await settle(page, 250);
  await view(page, "recurring");
  check("the rule follows its own last record", (await onCards(page, "recurring")) === "Maybank", await onCards(page, "recurring"));
  await view(page, "subscriptions");
  check("a subscription says that it has none", (await onCards(page, "subs")) === "No wallet", await onCards(page, "subs"));
  await page.selectOption("#subsContainer .card-wallet select", "bank"); await settle(page, 200);
  check("until one is picked on its card", (await docs(page, U + "subscriptions/")).Netflix.walletId === "bank" && (await onCards(page, "subs")) === "Maybank");
  await view(page, "record"); await pick(page, "#txCategory", "bills"); await pick(page, "#txWallet", "tng"); await save(page, "10.00");
  await wakeOn(page, ctx, "2026-12-01T09:00:00+08:00");
  await view(page, "subscriptions"); await page.click('[data-action="pay-sub"]'); await settle(page, 250);
  check("the next month: both from the bank", (await paid("rec_rent_2026-12")) === "nt_2026-12 bank" && (await paid("sub_Netflix_2026-12")) === "2026-12-01 bank", `${await paid("rec_rent_2026-12")} ${await paid("sub_Netflix_2026-12")}`);
  check("in the balances", (await balances(page)) === "Maybank Bank account RM1145.00, TNG E-wallet RM80.00", await balances(page));

  await view(page, "recurring"); await page.selectOption("#recurringContainer .card-wallet select", ""); await settle(page, 200);
  check("none, picked by hand, is an answer, too", (await docs(page, U + "recurring/")).rent.walletId === "" && (await onCards(page, "recurring")) === "No wallet");
});

app("the wallet of a rule or a subscription, changed by keys: the focus stays on it", {
  width: 1280, seed: [RM, FOOD, ...WALLETS, rule("rent", 900, 5), rule("water", 30, 6), subscription("Netflix", 55, "2026-11-20"), subscription("Gym", 80, "2026-11-21")],
}, async (page, check) => {
  for (const [name, list, box] of [["recurring", "recurring", "#recurringContainer"], ["subscriptions", "subscriptions", "#subsContainer"]]) {
    await view(page, name); await page.keyboard.press("Tab"); // who uses the keyboard
    const second = page.locator(`${box} .card-wallet select`).nth(1);
    const id = await second.getAttribute("data-id");
    await second.focus();
    for (const wallet of ["tng", "bank"]) {
      await second.selectOption(wallet); await settle(page, 200);
      check(`${name}: ${wallet}`, (await docs(page, U + list + "/"))[id].walletId === wallet && (await page.evaluate(() => document.activeElement.dataset.id)) === id, await page.evaluate(() => document.activeElement.outerHTML.slice(0, 90)));
    }
  }
});

app("when a wallet is deleted, what still uses it is named, and adds to no wallet from then on", {
  seed: [RM, FOOD, BILLS, wallet("bank", "Maybank", "bank", 3000), wallet("tng", "TNG", "ewallet", 100), tx("phone", 10, "2026-10-28", "tng", bill), tx("card", 50, "2026-10-29", "bank", bill),
    rule("rent", 900, 1, { walletId: "bank" }), rule("water", 30, 2, { walletId: "tng" }), subscription("Netflix", 55, "2026-11-01", { walletId: "bank" }), subscription("Gym", 80, "2026-11-01", { walletId: "bank", status: "cancelled" }),
    [U + "templates/kopi", { label: "Kopi", categoryId: "food", categoryName: "Food", type: "expense", amount: 3, note: "kopi", walletId: "bank", createdAt: ts("2026-10-01T00:00:00Z") }]],
}, async (page, check, { ctx }) => {
  await open(page, "bank"); await page.click("#editWalletBtn"); await page.click("#deleteWalletBtn");
  check("the question", (await text(page, "#confirmToast")).startsWith("Delete this wallet? Its records stay, in no wallet. rent, Netflix, Kopi still use it: what they add will be in no wallet, too."), await text(page, "#confirmToast"));
  await page.click("#confirmYesBtn"); await settle(page, 200);
  check("their cards", (await onCards(page, "recurring")) === "No wallet,TNG" && (await onCards(page, "subs")) === "No wallet", `${await onCards(page, "recurring")} ${await onCards(page, "subs")}`);
  await view(page, "record"); await page.click('[data-action="apply-template"]'); await settle(page, 250);
  await wakeOn(page, ctx, "2026-11-02T09:00:00+08:00");
  await view(page, "subscriptions"); await page.click('[data-action="pay-sub"]'); await settle(page, 250);
  const from = Object.values(await docs(page, U + "transactions/")).filter((d) => d.createdAt && !["phone", "card"].includes(d.note)).map((d) => `${d.note.split(" ")[0]} ${d.walletId}`).sort().join();
  check("none of them takes from TNG", from === "Netflix ,kopi ,rent ,water tng", from);
  check("which has what its own rule left", (await balances(page)) === "TNG E-wallet RM60.00", await balances(page));
});

app("another kind of wallet: what is owed stays owed, and only what was changed is saved", { seed: [RM, FOOD, wallet("cash", "Visa", "cash", 0), wallet("bank", "Maybank", "bank", 3000), tx("shoes", 85, "2026-10-30", "cash")] }, async (page, check) => {
  const stored = async (id) => (await docs(page, U + "wallets/"))[id];
  await open(page, "cash"); await page.click("#editWalletBtn");
  check("as cash", (await page.inputValue("#walletAmount")) === "-85.00");
  await pick(page, "#walletKind", "card");
  check("the same on a card", (await page.inputValue("#walletAmount")) === "85.00" && (await text(page, "#walletAmountLabel")) === "What you owe on it now", await page.inputValue("#walletAmount"));
  await pick(page, "#walletKind", "bank"); await pick(page, "#walletKind", "card");
  check("there and back", (await page.inputValue("#walletAmount")) === "85.00", await page.inputValue("#walletAmount"));
  await page.click("#walletSubmitBtn"); await settle(page, 200);
  check("only the kind is saved", (await stored("cash")).kind === "card" && (await stored("cash")).opening === 0 && (await stored("cash")).since === "2026-10-20", JSON.stringify(await stored("cash")));
  check("owed", (await text(page, "#walletStanding")).startsWith("Owed on it now RM85.00"), await text(page, "#walletStanding"));

  await page.click("#editWalletBtn"); await page.fill("#walletAmount", "20.00"); await pick(page, "#walletKind", "ewallet");
  check("an amount typed by hand stays", (await page.inputValue("#walletAmount")) === "20.00", await page.inputValue("#walletAmount"));
  await page.click("#closeWalletForm"); await page.click("#closeWalletModal");

  // Meanwhile, on another phone
  await open(page, "bank"); await page.click("#editWalletBtn");
  await later(page, "transactions/rent", { ...tx("rent", 500, "2026-10-31", "bank")[1] });
  await pick(page, "#walletKind", "ewallet"); await page.click("#walletSubmitBtn"); await settle(page, 200);
  check("500 spent there while the form was open", (await text(page, "#walletStanding")).startsWith("In it now RM2500.00") && (await stored("bank")).kind === "ewallet", await text(page, "#walletStanding"));
  await page.click("#editWalletBtn"); await later(page, "wallets/bank", { name: "MAE" }); await page.fill("#walletAmount", "2400.00"); await page.click("#walletSubmitBtn"); await settle(page, 200);
  check("a new name there, an amount here", (await stored("bank")).name === "MAE" && (await stored("bank")).opening === 2400, JSON.stringify(await stored("bank")));
  await page.click("#editWalletBtn"); await later(page, "wallets/bank", { opening: 60, since: "2026-10-31", counted: ["rent"] }); await page.fill("#walletName", "Mae"); await page.click("#walletSubmitBtn"); await settle(page, 200);
  check("an amount there, a name here", (await text(page, "#walletTitle")) === "Mae" && (await text(page, "#walletStanding")).startsWith("In it now RM60.00"), await text(page, "#walletStanding"));
  await page.click("#editWalletBtn"); await page.click("#walletSubmitBtn"); await settle(page, 200);
  check("nothing changed, nothing saved", (await page.isHidden("#walletFormModal")) && (await stored("bank")).opening === 60);
});

app("a transfer changed on two phones keeps both changes", { seed: [RM, FOOD, ...WALLETS, transfer("m1", "bank", "tng", 50, "2026-10-29")] }, async (page, check) => {
  const stored = async () => { const { amount, dateISO, note, fromId, toId, fromName, toName } = (await docs(page, U + "transfers/")).m1; return [amount, dateISO, note, fromId, fromName, toId, toName].join(" "); };
  const edit = async () => { await page.click('#walletRecords [data-action="open-transfer"]'); await settle(page, 200); };
  const save = async () => { await page.click("#transferSubmitBtn"); await settle(page, 200); };
  await open(page, "tng"); await edit();
  await later(page, "transfers/m1", { amount: 500, dateISO: "2026-10-28" });
  await page.fill("#transferNote", "topup"); await save();
  check("the amount there, a note here", (await stored()) === "500 2026-10-28 topup bank Maybank tng TNG", await stored());
  await edit(); await later(page, "transfers/m1", { note: "for parking" }); await pick(page, "#transferFrom", "cash"); await save();
  check("the note there, a wallet here", (await stored()) === "500 2026-10-28 for parking cash Cash tng TNG", await stored());
  await edit(); await later(page, "wallets/cash", null);
  check("one of its wallets deleted there", (await all(page, "#transferFrom label")).join() === "Maybank,Visa,TNG,Cash (deleted)" && (await picked(page, "#transferFrom")) === "cash", (await all(page, "#transferFrom label")).join());
  await page.fill("#transferAmount", "60.00"); await save();
  check("its name stays", (await stored()) === "60 2026-10-28 for parking cash Cash tng TNG", await stored());
});

app("while the wallets are still on their way", { seed: [RM, FOOD, BILLS, ...WALLETS, tx("kopi", 4, "2026-10-30", "tng"), rule("rent", 900, 30, { walletId: "bank", lastPostedMonth: "2026-09" }),
  [U + "templates/teh", { label: "Teh", categoryId: "food", categoryName: "Food", type: "expense", amount: 3, note: "teh", walletId: "visa", createdAt: ts("2026-10-01T00:00:00Z") }]], init: `window.__HELD = ["${U}wallets"];` }, async (page, check) => {
  const records = () => docs(page, U + "transactions/");
  check("the rule waits for them", !Object.keys(await records()).some((id) => id.startsWith("rec_")), Object.keys(await records()).join());
  await view(page, "record"); await page.click('[data-action="apply-template"]'); await settle(page, 250);
  check("a template keeps its own", Object.values(await records()).find((d) => d.note === "teh")?.walletId === "visa");
  await page.click("#assistantBtn");
  await page.fill("#assistantInput", "transfer 50 from maybank to tng"); await page.keyboard.press("Enter"); await settle(page, 250);
  check("the assistant can't know yet what is one", (await all(page, "#assistantChat .chat-bot")).at(-1).startsWith("Your data is still loading.") && (await page.inputValue("#assistantInput")) === "transfer 50 from maybank to tng" && Object.keys(await records()).length === 2, (await all(page, "#assistantChat .chat-bot")).at(-1));
  await page.click("#closeAssistant");
  await view(page, "records"); await openRecord(page, "kopi");
  check("an open record has no such row", await page.isHidden("#editTxWalletRow"));
  await page.evaluate(() => window.__arrive()); await settle(page, 500);
  check("until they are there", (await page.isVisible("#editTxWalletRow")) && (await picked(page, "#editTxWallet")) === "tng", await picked(page, "#editTxWallet"));
  await page.fill("#editTxNote", "kopi o"); await page.click("#editTxSaveBtn"); await settle(page, 250);
  check("and it stays in its wallet", (await records()).kopi.walletId === "tng" && (await records()).kopi.note === "kopi o", JSON.stringify((await records()).kopi));
  check("the rent, too", (await records())["rec_rent_2026-10"]?.walletId === "bank", JSON.stringify((await records())["rec_rent_2026-10"]));
});

app("the only wallet, deleted on another phone while one of its records is open", { seed: [RM, FOOD, WALLETS[3], tx("kopi", 4, "2026-10-30", "tng")] }, async (page, check) => {
  await view(page, "records"); await openRecord(page, "kopi");
  await later(page, "wallets/tng", null);
  await page.fill("#editTxNote", "kopi o"); await page.click("#editTxSaveBtn"); await settle(page, 250);
  check("it can still be saved", (await page.isHidden("#editTxModal")) && (await docs(page, U + "transactions/")).kopi.note === "kopi o");
});

app("the assistant: several in one message, what was moved and what is owed", {
  seed: [RM, FOOD, BILLS, ...WALLETS, transfer("m1", "bank", "tng", 50, "2026-10-03"), transfer("m2", "cash", "tng", 5.5, "2026-10-02"), transfer("m3", "bank", "tng", 9, "2026-09-30"),
    [U + "debts/ali", { person: "Ali", direction: "i_owe", amount: 80, note: "tickets", dateISO: "2026-10-01", createdAt: ts("2026-10-01T00:00:00Z") }],
    [U + "debts/mei", { person: "Mei", direction: "owed_to_me", amount: 30, note: "", dateISO: "2026-10-01", createdAt: ts("2026-10-02T00:00:00Z") }],
    [U + "debts/old", { person: "Ali", direction: "i_owe", amount: 500, note: "", dateISO: "2026-09-01", status: "settled", createdAt: ts("2026-09-02T00:00:00Z") }]],
}, async (page, check) => {
  await page.click("#assistantBtn");
  const say = async (message) => { await page.fill("#assistantInput", message); await page.keyboard.press("Enter"); await settle(page, 250); return (await all(page, "#assistantChat .chat-bot")).at(-1); };
  let answer = await say("withdraw 200, reload tng 50, lunch 12 cash");
  check("two transfers and a record", /^3 transaction\(s\) recorded! Transfer · Maybank → Cash · RM200\.00 · 2026-10-31.*Transfer · Maybank → TNG · RM50\.00 · 2026-10-31.*Expense · Food · RM12\.00 · 2026-10-31 · lunch · Cash/.test(answer), answer);
  check("each in its place", (await added(page)).length === 1 && Object.keys(await docs(page, U + "transfers/")).length === 5);
  await page.click("#undoToast button"); await settle(page, 250);
  check("one Undo for all of them", (await added(page)).length === 0 && Object.keys(await docs(page, U + "transfers/")).length === 3 && (await all(page, "#assistantChat .chat-bot")).at(-1).startsWith("Deleted"), (await all(page, "#assistantChat .chat-bot")).at(-1));

  await say("withdraw 200, lunch 12");
  await page.locator("#assistantChat .chat-record", { hasText: "Cash · RM200.00" }).last().locator("button").click(); await settle(page, 250);
  await page.fill("#transferAmount", "250.00"); await page.click("#transferSubmitBtn"); await settle(page, 250);
  check("Edit opens the right one", (await all(page, "#assistantChat .chat-record")).at(-2).includes("Maybank → Cash · RM250.00"), (await all(page, "#assistantChat .chat-record")).at(-2));
  check("and the change stays: no Undo of all of them", await page.isHidden("#undoToast"));

  answer = await say("how much did i reload tng this month");
  check("moved into TNG", answer === "October 2026 · into TNG RM55.50 moved 2 transfer(s) between wallets", answer);
  answer = await say("how much did i transfer from maybank to tng last month");
  check("from one to the other", answer === "September 2026 · Maybank → TNG RM9.00 moved 1 transfer(s) between wallets", answer);
  answer = await say("how much do i owe");
  check("owed: to people and on cards", answer === "I owe RM280.00 Ali · tickets: RM80.00 Visa: RM200.00", answer);
  answer = await say("how much do i owe ali");
  check("to one", answer === "I owe · ali RM80.00 Ali · tickets: RM80.00", answer);
  answer = await say("who owes me money");
  check("to me", answer === "Owed to me RM30.00 Mei: RM30.00", answer);
  answer = await say("how much does Sam owe me");
  check("nobody: it says so, and shows who does", answer === "There is no open debt with Sam. Owed to me · In all RM30.00 Mei: RM30.00", answer);
  answer = await say("how much do i owe right now");
  check("no name in there", answer === "I owe RM280.00 Ali · tickets: RM80.00 Visa: RM200.00", answer);
  await page.evaluate((path) => window.__otherDevice(path, null), U + "debts/mei"); await settle(page, 250);
  answer = await say("how much does Sam owe me");
  check("nobody at all", answer === "There is no open debt with Sam.", answer);
  await say("kopi 4 tng, lunch 20 cash with ali");
  answer = await say("how much without tng this month");
  check("spent with any other", answer === "October 2026 · without TNG RM32.00 expense 2 record(s) found", answer);
});

app("the assistant doesn't take money out of the wallet that gets it", { seed: [RM, FOOD, WALLETS[3]] }, async (page, check) => {
  await page.click("#assistantBtn");
  const say = async (message) => { await page.fill("#assistantInput", message); await page.keyboard.press("Enter"); await settle(page, 250); return (await all(page, "#assistantChat .chat-bot")).at(-1); };
  const answer = await say("reload tng 50");
  check("it says what is missing", answer === "I don't know which wallet this money comes from. Add that one first, on the Wallets page." && (await page.inputValue("#assistantInput")) === "reload tng 50", answer);
  await say("reload 10 using tng");
  await page.click("#closeAssistant");
  check("paid with it: spending", (await balances(page)) === "TNG E-wallet RM8.50" && !Object.keys(await docs(page, U + "transfers/")).length, await balances(page));
});

app("the assistant: paid with, moved and left", { seed: [RM, FOOD, PETROL, ...WALLETS, tx("fill", 50, "2026-10-25", "visa", { categoryId: "petrol", categoryName: "Petrol" })] }, async (page, check) => {
  await page.click("#assistantBtn");
  const say = async (message) => { await page.fill("#assistantInput", message); await page.keyboard.press("Enter"); await settle(page, 250); return (await all(page, "#assistantChat .chat-bot")).at(-1); };
  let answer = await say("kopi 3.50 TNG");
  check("recorded in TNG", /Expense recorded! Food · RM3\.50 · 2026-10-31 · kopi · TNG/.test(answer), answer);
  answer = await say("petrol 40");
  check("Petrol goes to the card by itself", /Petrol · RM40\.00 · 2026-10-31 · petrol · Visa/.test(answer), answer);
  answer = await say("reload tng 50");
  check("a transfer", /Transfer recorded! Maybank → TNG · RM50\.00 · 2026-10-31/.test(answer), answer);
  answer = await say("how much in tng?");
  check("what is left", answer === "TNG · In it now RM65.00", answer);
  answer = await say("how much do I owe on visa?");
  check("what is owed", answer === "Visa · Owed on it now RM290.00", answer);
  answer = await say("how much do I have?");
  check("all of them", answer === "In all wallets RM2845.50 Cash: RM120.00 Maybank: RM2950.50 Visa: RM290.00 owed TNG: RM65.00", answer);
  answer = await say("how much did I spend with visa");
  check("what was spent", answer.startsWith("October 2026 · Visa RM90.00 expense"), answer);
  check("two records and a transfer", (await added(page)).length === 2 && Object.values(await docs(page, U + "transfers/")).length === 1);

  await page.locator("#assistantChat .chat-record button").last().click(); await settle(page, 250);
  await page.fill("#transferAmount", "70.00"); await page.click("#transferSubmitBtn"); await settle(page, 250);
  check("Edit opens the transfer, and the reply follows", (await all(page, "#assistantChat .chat-record")).at(-1).startsWith("Maybank → TNG · RM70.00"), (await all(page, "#assistantChat .chat-record")).at(-1));
});

app("in Chinese", { lang: "zh", seed: [RM, FOOD, ...WALLETS.map(([p, d]) => [p, { ...d, name: { Cash: "现金", Visa: "信用卡" }[d.name] ?? d.name }]), transfer("m1", "bank", "tng", 50, "2026-10-29")] }, async (page, check) => {
  check("the page", (await balances(page)) === "现金 RM120.00, Maybank 银行户口 RM2950.50, 信用卡 RM200.00 欠, TNG 电子钱包 RM68.50", await balances(page));
  check("together", (await text(page, "#walletSummary")).startsWith("所有钱包一共 RM2939.00 手上有 RM3139.00，信用卡欠 RM200.00。"), await text(page, "#walletSummary"));
  await open(page, "tng");
  check("a transfer", (await all(page, "#walletRecords .rec")).join() === "从 Maybank 转入 +RM50.00", (await all(page, "#walletRecords .rec")).join());
  await page.click("#closeWalletModal"); await page.click("#assistantBtn");
  const say = async (message) => { await page.fill("#assistantInput", message); await page.keyboard.press("Enter"); await settle(page, 250); return (await all(page, "#assistantChat .chat-bot")).at(-1); };
  let answer = await say("鸡饭 8 现金");
  check("recorded", /RM8\.00 · 2026-10-31 · 鸡饭 · 现金/.test(answer), answer);
  answer = await say("还信用卡 100");
  check("paid off", /已记录转账！ Maybank → 信用卡 · RM100\.00/.test(answer), answer);
  answer = await say("TNG 还剩多少");
  check("left", answer === "TNG · 现在有 RM68.50", answer);
});

app("the wallet picked for a half-typed record is still picked when the app comes back", { seed: [RM, FOOD, ...WALLETS] }, async (page, check) => {
  await view(page, "record"); await page.fill("#txAmount", "7.00"); await pick(page, "#txWallet", "tng"); await settle(page, 300);
  await reopen(page); await settle(page, 300);
  check("as it was", (await page.inputValue("#txAmount")) === "7.00" && (await picked(page, "#txWallet")) === "tng", `${await page.inputValue("#txAmount")} ${await picked(page, "#txWallet")}`);
});

app("a new wallet waits for the records of the day: they are in its amount already", { seed: [RM, FOOD, tx("lunch", 12, "2026-10-31")], init: `window.__HELD = ["${U}transactions"];` }, async (page, check) => {
  const stored = async () => Object.values(await docs(page, U + "wallets/"));
  await view(page, "wallets"); await page.click("#addWalletBtn"); await page.fill("#walletAmount", "100"); await page.click("#walletSubmitBtn"); await settle(page, 200);
  check("not before they are there", (await text(page, "#walletError")).startsWith("Your data is still loading.") && !(await stored()).length, await text(page, "#walletError"));
  await page.evaluate(() => window.__arrive()); await settle(page, 600);
  await page.click("#walletSubmitBtn"); await settle(page, 200);
  check("then with them", (await stored())[0]?.opening === 100 && (await stored())[0].counted.join() === "lunch", JSON.stringify(await stored()));
});

app("wallets that arrive after the records leave what is typed alone", { seed: [RM, FOOD, ...WALLETS], init: `window.__HELD = ["${U}wallets"];` }, async (page, check) => {
  await view(page, "record"); await page.fill("#txAmount", "7.00");
  check("not there yet", await page.isHidden("#txWalletRow"));
  await page.evaluate(() => window.__arrive()); await settle(page, 300);
  check("the row is there, and the amount", (await page.isVisible("#txWalletRow")) && (await page.inputValue("#txAmount")) === "7.00");
});
