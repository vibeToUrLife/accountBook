// Bank statements: what is in the file, what of it is recorded already, and adding the rest.
import { appTests, view, docs, settle, storeKeys, U, ts, cat, PNG } from "./lib.mjs";
import { pdfOf, xlsxOf } from "./files.mjs";

const app = appTests();
const RM = [U + "settings/preferences", { currencySymbol: "RM" }];
const CATS = [cat("food", "Food"), cat("petrol", "Petrol"), cat("shop", "Shopping"), cat("salary", "Salary")];
const wallet = (id, name, kind, opening, since = "2026-10-01") => [`${U}wallets/${id}`, { name, kind, opening, since, createdAt: ts(`2026-09-0${1 + ["cash", "bank", "visa", "tng"].indexOf(id)}T00:00:00Z`) }];
const WALLETS = [wallet("cash", "Cash", "cash", 100), wallet("bank", "Maybank", "bank", 1000), wallet("tng", "TNG", "ewallet", 20)];
const tx = (id, amount, dateISO, more = {}) => [`${U}transactions/${id}`, { categoryId: "food", categoryName: "Food", type: "expense", amount, note: id, dateISO, createdAt: ts(`${dateISO}T03:00:00Z`), ...more }];

// A bank's statement. "DUITNOW TO ALI" says nothing about what it was for.
const NAMES = [120, [40, "Date"], [120, "Description"], [340, "Debit (RM)"], [420, "Credit (RM)"], [500, "Balance (RM)"]];
const statement = (rows, before = 1000, account = "") => {
  let left = before;
  const lines = rows.map(([date, text, amount], i) => {
    left = Math.round((left + amount) * 100) / 100;
    const at = 134 + i * 14;
    const money = (n) => `>${n.toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
    return [at, [40, date], [120, text], [amount < 0 ? 390 : 470, money(Math.abs(amount))], [560, money(left)]];
  });
  return [[60, [40, "MAYBANK STATEMENT OF ACCOUNT"]], ...(account ? [[72, [40, `Account Number ${account}`]]] : []), NAMES, ...lines];
};
const OCTOBER = [["01/10/2026", "SALARY ACME", 3000], ["05/10/2026", "KFC KLCC", -12.5], ["06/10/2026", "PETRONAS SS2", -60], ["07/10/2026", "DUITNOW TO ALI", -35], ["09/10/2026", "DUITNOW TO ALI", -20], ["12/10/2026", "ATM WITHDRAWAL", -200], ["20/10/2026", "SHOPEE", -45.6]];
const PDF = { name: "october.pdf", mimeType: "application/pdf", buffer: pdfOf([statement(OCTOBER)]) };
const csv = (text, name = "statement.csv") => ({ name, mimeType: "text/csv", buffer: Buffer.from(text) });

const SETTINGS = '.view-section[data-view="settings"] [data-statement]';
const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, " ").trim();
/** Picks a file as the user does, and waits until the window shows what is in it, or why not. */
async function pickFile(page, file, { from = SETTINGS, until = "#importAddBtn, #importBody .callout, #importBody form" } = {}) {
  if (from === SETTINGS) await view(page, "settings");
  await page.setInputFiles(from, file);
  await page.waitForSelector(until, { timeout: 15000 });
}
/** The rows of a group: "✓ KFC KLCC -RM12.50 Oct 5 Food". */
const rows = (page, group) => page.$$eval(`[data-group=${group}] .import-row`, (els) => els.map((el) => [
  el.querySelector("input").checked ? "✓" : "✗",
  ...[".rec-text", ".rec-amount", ".rec-date", ".import-there"].map((s) => el.querySelector(s)?.textContent),
  !el.querySelector(".import-there") && (el.querySelector("select").selectedOptions[0]?.textContent ?? "?"),
].filter(Boolean).join(" ")));
const row = (page, name, nth = 0) => page.locator(".import-row", { hasText: name }).nth(nth);
const give = (page, name, category, nth) => row(page, name, nth).locator("select").selectOption({ label: category });
const add = async (page) => { await page.click("#importAddBtn"); await settle(page, 450); }; // long enough for a tap at the same place not to count as a double tap
const saved = async (page) => Object.values(await docs(page, U + "transactions/")).filter((d) => d.bankKey)
  .sort((a, b) => (a.dateISO + a.note < b.dateISO + b.note ? -1 : 1)).map((d) => `${d.dateISO} ${d.type === "expense" ? "-" : "+"}${d.amount} ${d.categoryName} ${d.note}`);
const isOpen = (page) => page.isVisible("#importModal");

app("a statement in PDF: what is in it, one tap to add it, and nothing twice", { seed: [RM, ...CATS, tx("lunch", 12.5, "2026-10-05"), tx("fill", 60, "2026-09-29", { categoryId: "petrol", categoryName: "Petrol", note: "petronas" })] }, async (page, check, { requests }) => {
  check("pdf.js isn't loaded before there is a PDF", !requests.some((url) => url.includes("/vendor/")));
  await pickFile(page, PDF);
  check("the file", (await text(page, "#importMeta")) === "october.pdf · 7 records · Oct 1 – Oct 20", await text(page, "#importMeta"));
  check("what it comes to", (await text(page, ".import-sums")) === "Out -RM373.10 In +RM3000.00", await text(page, ".import-sums"));
  check("its balances fit", (await text(page, ".import-check")) === "Every amount fits the balances in the statement.");
  check("without wallets nothing asks for one", !(await page.locator("#importWallet").count()) && !(await page.isVisible("#importBalance")));
  check("what is unclear comes first", (await rows(page, "open")).join() === "✓ DUITNOW TO ALI -RM35.00 Oct 7 Pick a category.,✓ DUITNOW TO ALI -RM20.00 Oct 9 Pick a category.,✓ ATM WITHDRAWAL -RM200.00 Oct 12 Pick a category.", (await rows(page, "open")).join());
  check("the others have their category", (await rows(page, "ready")).join() === "✓ SALARY ACME +RM3000.00 Oct 1 Salary,✓ PETRONAS SS2 -RM60.00 Oct 6 Petrol,✓ SHOPEE -RM45.60 Oct 20 Shopping", (await rows(page, "ready")).join());
  await page.click("[data-group=there] summary"); await settle(page, 200);
  check("one is recorded: typed by hand on that day", (await rows(page, "there")).join() === "✗ KFC KLCC -RM12.50 Oct 5 = Food · lunch", (await rows(page, "there")).join());
  check("the button counts", (await text(page, "#importAddBtn")) === "Add 6 records");

  await add(page);
  check("not before all have a category", (await isOpen(page)) && (await text(page, "#importError")) === "3 have no category yet. Pick one, or take the tick away." && !(await saved(page)).length, await text(page, "#importError"));
  await give(page, "DUITNOW TO ALI", "Food");
  check("the same person gets the same", (await rows(page, "open")).join() === "✓ DUITNOW TO ALI -RM35.00 Oct 7 Food,✓ DUITNOW TO ALI -RM20.00 Oct 9 Food,✓ ATM WITHDRAWAL -RM200.00 Oct 12 Pick a category." && (await text(page, "#importLeft")) === "1 left", (await rows(page, "open")).join());
  await give(page, "DUITNOW TO ALI", "Shopping", 1);
  check("unless it is picked by hand", (await rows(page, "open"))[0].endsWith("Food") && (await rows(page, "open"))[1].endsWith("Shopping"));
  await row(page, "ATM WITHDRAWAL").locator("input").uncheck();
  check("and what isn't wanted is left out", (await text(page, "#importAddBtn")) === "Add 5 records" && await page.isHidden("#importError"));
  await add(page);
  const expected = "2026-10-01 +3000 Salary SALARY ACME,2026-10-06 -60 Petrol PETRONAS SS2,2026-10-07 -35 Food DUITNOW TO ALI,2026-10-09 -20 Shopping DUITNOW TO ALI,2026-10-20 -45.6 Shopping SHOPEE";
  check("saved", (await saved(page)).join() === expected && !(await isOpen(page)), (await saved(page)).join());
  check("as records are, and without a wallet", Object.values(await docs(page, U + "transactions/")).filter((d) => d.bankKey).every((d) => d.createdAt && Array.isArray(d.tags) && !("walletId" in d)));
  check("it says so", (await text(page, "#undoText")) === "Saved 5 records.", await text(page, "#undoText"));
  await view(page, "records");
  check("in the list", (await page.locator(".rec", { hasText: "SHOPEE" }).count()) === 1);

  await pickFile(page, PDF);
  check("the same file again: only what was left out is new", (await rows(page, "open")).join() === "✓ ATM WITHDRAWAL -RM200.00 Oct 12 Pick a category." && !(await rows(page, "ready")).length && (await text(page, "[data-group=there] summary")) === "Recorded already 6", (await rows(page, "open")).join());
  await page.click("#closeImportModal"); await settle(page, 200);
  check("nothing was picked by hand, so it closes at once", !(await isOpen(page)));
  await page.click("#undoBtn"); await settle(page, 300);
  check("Undo takes them out again", !(await saved(page)).length && (await storeKeys(page)).filter((k) => k.startsWith(U + "deleted/")).length === 5, (await saved(page)).join());
  check("and nothing else", !!(await docs(page, U + "transactions/")).lunch);
});

app("into a wallet: the balance fits the bank's, and money moved between wallets is no expense", { seed: [RM, ...CATS, ...WALLETS, tx("lunch", 12.5, "2026-10-05"), tx("fill", 60, "2026-10-06", { categoryId: "petrol", categoryName: "Petrol", walletId: "cash" })] }, async (page, check) => {
  await view(page, "wallets"); await page.click('#walletList [data-id="tng"]'); await settle(page, 300);
  await pickFile(page, PDF, { from: "#walletModal [data-statement]" });
  check("the wallet it was opened from", (await page.$eval("#importWallet", (el) => el.value)) === "tng");
  await page.check('#importWallet input[value="bank"]'); await settle(page, 200);
  check("cash from the machine goes to the pocket", (await rows(page, "ready")).includes("✓ ATM WITHDRAWAL -RM200.00 Oct 12 To Cash"), (await rows(page, "ready")).join());
  await page.click("[data-group=there] summary"); await settle(page, 200);
  check("a record in another wallet is found too", (await rows(page, "there")).join() === "✗ KFC KLCC -RM12.50 Oct 5 = Food · lunch,✗ PETRONAS SS2 -RM60.00 Oct 6 = Petrol · fill · Cash", (await rows(page, "there")).join());
  check("both go where the statement is from", (await text(page, "#importMoved")) === "2 of these get the wallet Maybank, where the statement is from.", await text(page, "#importMoved"));
  check("so that the balance is the bank's", (await text(page, "#importBalance")) === "Maybank then has RM3626.90 on Oct 20, as in the statement.", await text(page, "#importBalance"));
  await give(page, "DUITNOW TO ALI", "Food");
  await add(page);
  const records = await docs(page, U + "transactions/"), transfers = Object.values(await docs(page, U + "transfers/"));
  check("records in that wallet", Object.values(records).filter((d) => d.bankKey).every((d) => d.walletId === "bank") && (await saved(page)).length === 4, (await saved(page)).join());
  check("the two that were there as well", records.lunch.walletId === "bank" && records.fill.walletId === "bank" && !!records.fill.updatedAt && records.fill.amount === 60);
  check("and which rows they are is remembered", /^261005/.test(records.lunch.matchKey) && /^261006/.test(records.fill.matchKey) && !records.lunch.bankKey, JSON.stringify(records.lunch));
  check("a transfer", transfers.map((d) => `${d.fromId} ${d.fromName} ${d.toId} ${d.toName} ${d.amount} ${d.dateISO} ${d.note} ${/^261012/.test(d.fromKey)} ${"toKey" in d} ${!!d.createdAt}`).join() === "bank Maybank cash Cash 200 2026-10-12 ATM WITHDRAWAL true false true", JSON.stringify(transfers));
  await page.click("#closeWalletModal"); await settle(page, 200);
  check("the wallets", (await text(page, "#walletList")).includes("Maybank Bank account RM3626.90") && (await text(page, "#walletList")).includes("Cash RM300.00"), await text(page, "#walletList"));

  await pickFile(page, PDF);
  check("Settings remembers the wallet", (await page.$eval("#importWallet", (el) => el.value)) === "bank");
  check("nothing new in it", !(await rows(page, "open")).length && !(await rows(page, "ready")).length && (await text(page, "#importAddBtn")) === "Done", (await text(page, "#importBody")).slice(0, 200));
  await add(page);
  check("that is all", !(await isOpen(page)) && (await text(page, "#undoText")) === "Saved 5 records.", await text(page, "#undoText"));
  await page.click("#undoBtn"); await settle(page, 300);
  const after = await docs(page, U + "transactions/");
  check("Undo puts everything back", !(await saved(page)).length && !Object.keys(await docs(page, U + "transfers/")).length && !("walletId" in after.lunch) && !("matchKey" in after.lunch) && after.fill.walletId === "cash", JSON.stringify(after.lunch));
});

app("a wallet that differs from the statement can be set to what the bank says", { seed: [RM, ...CATS, ...WALLETS.slice(0, 1), wallet("bank", "Maybank", "bank", 900), tx("later", 10, "2026-10-25", { walletId: "bank" })] }, async (page, check) => {
  await pickFile(page, PDF);
  await give(page, "DUITNOW TO ALI", "Food");
  check("it says by how much", (await text(page, "#importBalance")) === "Maybank would have RM3526.90 on Oct 20, but the statement says RM3626.90. Change it to that.", await text(page, "#importBalance"));
  await page.check("#importSetBalance");
  await row(page, "SHOPEE").locator("input").uncheck();
  check("it counts what is ticked, and stays picked", (await text(page, "#importBalance")).startsWith("Maybank would have RM3572.50") && await page.isChecked("#importSetBalance"), await text(page, "#importBalance"));
  await add(page);
  await view(page, "wallets");
  check("now it is right on that day; what came later is off", (await text(page, "#walletList")).includes("Maybank Bank account RM3616.90"), await text(page, "#walletList"));
  await page.click("#undoBtn"); await settle(page, 300);
  const { bank } = await docs(page, U + "wallets/");
  check("Undo sets it back", bank.opening === 900 && bank.since === "2026-10-01", JSON.stringify(bank));
});

app("a statement older than the wallet says nothing about its balance", { seed: [RM, ...CATS, wallet("bank", "Maybank", "bank", 900, "2026-10-25")] }, async (page, check) => {
  await pickFile(page, PDF);
  check("no such line", await page.isHidden("#importBalance"));
});

app("a locked PDF asks for its password", { seed: [RM, ...CATS] }, async (page, check, { errors }) => {
  const locked = { ...PDF, buffer: pdfOf([statement(OCTOBER)], "900101015555") };
  await pickFile(page, locked);
  check("it asks", (await text(page, "#importBody")).startsWith("This file is locked."), await text(page, "#importBody"));
  check("where to type", await page.evaluate(() => document.activeElement?.name === "password"));
  await page.fill("#importBody [name=password]", "1234"); await page.keyboard.press("Enter");
  await page.waitForSelector("#importBody .form-error", { timeout: 15000 });
  check("a wrong one", (await text(page, "#importBody .form-error")) === "That isn't the password of this file.");
  await page.fill("#importBody [name=password]", "900101015555"); await page.keyboard.press("Enter");
  await page.waitForSelector("#importAddBtn", { timeout: 15000 });
  check("the right one opens it", (await text(page, "#importMeta")).includes("7 records"));
  check("it is kept nowhere", !(await page.evaluate(() => JSON.stringify(localStorage))).includes("900101015555"));
  await page.keyboard.press("Escape"); await settle(page, 200);

  await pickFile(page, locked);
  await page.click("#closeImportModal"); await settle(page, 300);
  check("or it is closed", !(await isOpen(page)) && !errors.length);
  await pickFile(page, PDF);
  check("and another one opens", (await text(page, "#importMeta")).includes("7 records"));
});

app("the same statement as CSV, Excel, a web page named .xls, and in Chinese", { seed: [RM, ...CATS] }, async (page, check) => {
  const day = (d) => new Date(Date.UTC(2026, 9, d));
  const files = {
    CSV: csv("Account,1122\n\nDate,Description,Debit,Credit,Balance\n05/10/2026,KFC KLCC,12.50,,987.50\n06/10/2026,SALARY,,\"3,000.10\",3987.60\n"),
    Excel: { name: "statement.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: xlsxOf([["Account", 1122], [], ["Date", "Description", "Debit", "Credit", "Balance"], [day(5), "KFC KLCC", 12.5, "", 987.5], [day(6), "SALARY", "", 3000.1, 3987.6000000000004]]) },
    "a web page": { name: "statement.xls", mimeType: "application/vnd.ms-excel", buffer: Buffer.from("<html><body><table><tr><td colspan=5>Account 1122</td></tr><tr><th>Date</th><th>Description</th><th>Debit</th><th>Credit</th><th>Balance</th></tr><tr><td>05/10/2026</td><td>KFC&nbsp;KLCC</td><td>12.50</td><td></td><td>987.50</td></tr><tr><td>06/10/2026</td><td>SALARY</td><td></td><td>3,000.10</td><td>3,987.60</td></tr></table></body></html>") },
    "an XML Spreadsheet": { name: "statement.xls", mimeType: "application/vnd.ms-excel", buffer: Buffer.from(`<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><ss:Workbook xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><ss:Worksheet ss:Name="Notes"><ss:Table>${"<ss:Row><ss:Cell><ss:Data ss:Type=\"String\">Read this first</ss:Data></ss:Cell></ss:Row>".repeat(9)}</ss:Table></ss:Worksheet><ss:Worksheet ss:Name="October"><ss:Table>
      <ss:Row><ss:Cell ss:MergeAcross="1"><ss:Data ss:Type="String">Date</ss:Data></ss:Cell><ss:Cell><ss:Data ss:Type="String">Description</ss:Data></ss:Cell><ss:Cell><ss:Data ss:Type="String">Debit</ss:Data></ss:Cell><ss:Cell><ss:Data ss:Type="String">Credit</ss:Data></ss:Cell><ss:Cell><ss:Data ss:Type="String">Balance</ss:Data></ss:Cell></ss:Row>
      <ss:Row><ss:Cell><ss:Data ss:Type="DateTime">2026-10-05T00:00:00.000</ss:Data></ss:Cell><ss:Cell ss:Index="3"><ss:Data ss:Type="String">KFC KLCC</ss:Data></ss:Cell><ss:Cell><ss:Data ss:Type="Number">12.5</ss:Data></ss:Cell><ss:Cell ss:Index="6"><ss:Data ss:Type="Number">987.5</ss:Data></ss:Cell></ss:Row>
      <ss:Row><ss:Cell><ss:Data ss:Type="DateTime">2026-10-06T00:00:00.000</ss:Data></ss:Cell><ss:Cell ss:Index="3"><ss:Data ss:Type="String">SALARY</ss:Data></ss:Cell><ss:Cell ss:Index="5"><ss:Data ss:Type="Number">3000.1</ss:Data></ss:Cell><ss:Cell><ss:Data ss:Type="Number">3987.6</ss:Data></ss:Cell></ss:Row></ss:Table></ss:Worksheet></ss:Workbook>`) },
    // "日期,摘要,支出,收入,余额" in GB 18030
    Chinese: { name: "statement.csv", mimeType: "text/csv", buffer: Buffer.concat([Buffer.from("c8d5c6da2cd5aad2aa2cd6a7b3f62ccad5c8eb2cd3e0b6ee0a", "hex"), Buffer.from("2026-10-05,KFC KLCC,12.50,,987.50\n2026-10-06,SALARY,,3000.10,3987.60\n")]) },
  };
  for (const [name, file] of Object.entries(files)) {
    await pickFile(page, file);
    check(name, (await rows(page, "ready")).join() === "✓ KFC KLCC -RM12.50 Oct 5 Food,✓ SALARY +RM3000.10 Oct 6 Salary" && (await text(page, ".import-check")).startsWith("Every amount fits"), (await text(page, "#importBody")).slice(0, 300));
    await page.click("#closeImportModal"); await settle(page, 100);
  }
});

app("a Chinese statement whose font isn't in the file; a day over several rows; an account in each sheet", { seed: [RM, ...CATS, ...WALLETS] }, async (page, check, { requests }) => {
  await pickFile(page, { ...PDF, buffer: pdfOf([[[60, [40, "账户明细"]], [100, [40, "交易日期"], [120, "摘要"], [340, "支出"], [420, "收入"], [500, "余额"]], [114, [40, "2026-10-05"], [120, "肯德基"], [360, ">12.50"], [525, ">987.50"]], [128, [40, "2026-10-06"], [120, "工资"], [445, ">3,000.00"], [525, ">3,987.50"]]]]) });
  check("the font's characters", (await rows(page, "ready")).join() === "✓ 肯德基 -RM12.50 Oct 5 Food,✓ 工资 +RM3000.00 Oct 6 Salary", (await text(page, "#importBody")).slice(0, 300));
  check("from this site", requests.some((url) => /\/vendor\/cmaps\/[\w-]+\.bcmap$/.test(url)));
  await page.click("#closeImportModal"); await settle(page, 100);

  await pickFile(page, { name: "statement.xls", mimeType: "application/vnd.ms-excel", buffer: Buffer.from("<html><body><table><tr><th>Date</th><th>Description</th><th>Debit</th><th>Credit</th><th>Balance</th></tr><tr><td rowspan=2>05/10/2026</td><td>DUITNOW TRANSFER<br>KFC KLCC</td><td>12.50</td><td></td><td>987.50</td></tr><tr><td>PETRONAS</td><td>60.00</td><td></td><td>927.50</td></tr></table></body></html>") });
  check("what goes over two rows is in both", (await rows(page, "ready")).join() === "✓ DUITNOW TRANSFER KFC KLCC -RM12.50 Oct 5 Food,✓ PETRONAS -RM60.00 Oct 5 Petrol", (await text(page, "#importBody")).slice(0, 300));
  await page.click("#closeImportModal"); await settle(page, 100);

  const day = (d) => new Date(Date.UTC(2026, 9, d));
  const names = ["Date", "Description", "Debit", "Credit", "Balance"];
  await pickFile(page, { name: "statement.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: xlsxOf([names, [day(5), "KFC KLCC", 12.5, "", 987.5], [day(6), "SALARY", "", 3000, 3987.5]], [names, [day(5), "SHOPEE", 45.6, "", 954.4]]) });
  check("both sheets", (await text(page, "#importAccount")) === "1 2" && (await rows(page, "ready")).length === 2);
  await page.check('#importAccount input[value="1"]'); await settle(page, 200);
  check("the second", (await rows(page, "ready")).join() === "✓ SHOPEE -RM45.60 Oct 5 Shopping", (await rows(page, "ready")).join());
});

app("a file with nothing to read in it says what to do", { seed: [RM, ...CATS] }, async (page, check, { errors }) => {
  const problems = {
    picture: [{ name: "photo.png", mimeType: "image/png", buffer: PNG }, "This is a picture."],
    "an old Excel file": [{ name: "old.xls", mimeType: "application/vnd.ms-excel", buffer: Buffer.from("d0cf11e0a1b11ae1", "hex") }, "This is an old Excel file"],
    "a PDF of pictures": [{ ...PDF, buffer: pdfOf([[]]) }, "This PDF only has pictures"],
    "a broken PDF": [{ ...PDF, buffer: Buffer.from("%PDF-1.4\nnothing here") }, "This file can't be read."],
    "a letter": [csv("Dear Ali,\nwe met on 01/10/2026.\n"), "The app found no transactions in this file."],
    "an empty file": [csv(""), "The app found no transactions in this file."],
    "too many": [csv(`Date,Description,Amount\n${"2026-10-01,KFC,-1.00\n".repeat(3001)}`), "There are 3001 transactions in this file, and 3000 is the most for one go."],
  };
  for (const [name, [file, says]] of Object.entries(problems)) {
    await pickFile(page, file);
    check(name, (await text(page, "#importBody .callout")).startsWith(says), await text(page, "#importBody"));
    await page.click("#closeImportModal"); await settle(page, 100);
  }
  await pickFile(page, problems.picture[0]);
  await pickFile(page, PDF, { from: "#importBody [data-statement]", until: "#importAddBtn" });
  check("another file can be picked at once", (await text(page, "#importMeta")).startsWith("october.pdf · 7 records"));
  check("nothing went wrong behind it", !errors.length, errors.join());
});

app("without a connection a PDF can't be read the first time, and it says why", { seed: [RM, ...CATS], block: ["/vendor/"] }, async (page, check) => {
  await pickFile(page, PDF);
  check("it says why", (await text(page, "#importBody .callout")).startsWith("The app couldn't load what it needs to read a PDF."), await text(page, "#importBody"));
  await page.click("#closeImportModal");
  await pickFile(page, csv("Date,Description,Amount\n05/10/2026,KFC,-12.50\n"));
  check("a CSV file needs nothing", (await rows(page, "ready")).join() === "✓ KFC -RM12.50 Oct 5 Food");
});

app("offline everything is added at once, and sent later", { seed: [RM, ...CATS, ...WALLETS] }, async (page, check) => {
  await page.evaluate(() => { window.__OFFLINE = true; window.__notify(); });
  await pickFile(page, csv(`Date,Description,Amount\n${Array.from({ length: 25 }, (_, i) => `${String(i + 1).padStart(2, "0")}/10/2026,KFC ${i},-1.50`).join("\n")}\n`));
  await add(page);
  check("they are there", (await saved(page)).length === 25 && !(await isOpen(page)));
  await view(page, "records");
  check("in the list", (await page.locator(".rec", { hasText: "KFC 24" }).count()) === 1);
  await page.evaluate(() => window.__goOnline()); await settle(page, 200);
  check("nothing failed", await page.isHidden("#appError"));
});

app("hundreds are sent in a few batches; the last one of a day is on top in the list", { seed: [RM, ...CATS] }, async (page, check) => {
  await pickFile(page, csv(`Date,Description,Amount\n${"2026-10-01,KFC,-1.00\n".repeat(230)}2026-10-02,first,-1.00\n2026-10-02,second,-2.00\n2026-10-02,third,-3.00\n`));
  await page.selectOption("#importRest", { label: "Food" });
  await add(page);
  check("all of them, also when they are alike", (await saved(page)).length === 233, String((await saved(page)).length));
  check("nothing was refused", await page.isHidden("#appError"));
  await view(page, "records");
  const list = await page.$$eval("#recordList .rec", (els) => els.map((el) => el.textContent.match(/first|second|third/)?.[0]).filter(Boolean));
  check("in the bank's order, the last first", list.join() === "third,second,first", list.join());
});

app("what was imported doesn't change what the form for a new record suggests", { seed: [RM, ...CATS, ...WALLETS, tx("kopi", 3, "2026-10-30", { walletId: "tng" })] }, async (page, check) => {
  await pickFile(page, csv("Date,Description,Amount\n05/10/2026,KFC KLCC,-12.50\n"));
  await page.check('#importWallet input[value="bank"]');
  await add(page);
  await view(page, "record"); await page.check('#txCategory input[value="food"]');
  check("the wallet used last by hand", (await page.$eval("#txWallet", (el) => el.value)) === "tng");
  check("no bank's words among the notes", (await page.$$eval("#noteSuggestions option", (els) => els.map((el) => el.value))).join() === "kopi");
});

const TWO_ACCOUNTS = { ...PDF, buffer: pdfOf([statement([["05/10/2026", "KFC KLCC", -12.5], ["06/10/2026", "PETRONAS SS2", -60]], 1000, "1140-1234-5678"), statement([["07/10/2026", "SHOPEE", -45.6], ["08/10/2026", "SALARY ACME", 100], ["09/10/2026", "GRAB RIDES", -8]], 5000, "5140-1234-5678")]) };
app("two accounts in one file go into two wallets, one after the other", { seed: [RM, ...CATS, ...WALLETS, wallet("visa", "CIMB Savings", "bank", 2000)] }, async (page, check) => {
  const both = TWO_ACCOUNTS;
  await pickFile(page, both);
  check("the first", (await rows(page, "ready")).join() === "✓ KFC KLCC -RM12.50 Oct 5 Food,✓ PETRONAS SS2 -RM60.00 Oct 6 Petrol" && (await text(page, "#importAccount")) === "1 2", (await rows(page, "ready")).join());
  await page.check('#importAccount input[value="1"]'); await settle(page, 450); // sooner, a tap at the same place would be a double tap
  check("the second, in another wallet", (await rows(page, "ready")).join() === "✓ SHOPEE -RM45.60 Oct 7 Shopping,✓ SALARY ACME +RM100.00 Oct 8 Salary,✓ GRAB RIDES -RM8.00 Oct 9 Petrol" && (await page.$eval("#importWallet", (el) => el.value)) !== "bank", (await rows(page, "ready")).join());
  await page.check('#importWallet input[value="visa"]');
  await page.click("#importAddBtn"); await page.waitForTimeout(500); await page.click("#importAddBtn"); await settle(page, 200);
  check("one tap adds one of them, also if it was two", (await isOpen(page)) && (await rows(page, "ready"))[0].startsWith("✓ KFC KLCC") && !(await page.locator("#importAccount").count()));
  await page.waitForTimeout(500);
  await add(page);
  const byWallet = Object.values(await docs(page, U + "transactions/")).map((d) => `${d.note} ${d.walletId}`).sort().join();
  check("each in its own", byWallet === "GRAB RIDES visa,KFC KLCC bank,PETRONAS SS2 bank,SALARY ACME visa,SHOPEE visa" && !(await isOpen(page)), byWallet);
});

app("the wallet that a file is opened from: that of the account with the most in it, whatever stands above", { seed: [RM, ...CATS, ...WALLETS, wallet("visa", "CIMB Savings", "bank", 2000)] }, async (page, check) => {
  const chosen = () => page.$eval("#importWallet", (el) => el.value);
  const from = async (id, file) => {
    await view(page, "wallets"); await page.click(`#walletList [data-id="${id}"]`); await settle(page, 300);
    await pickFile(page, file, { from: "#walletModal [data-statement]" });
  };
  await from("tng", TWO_ACCOUNTS);
  check("the smaller one gets another", (await chosen()) !== "tng" && (await rows(page, "ready"))[0].includes("KFC KLCC"));
  await page.check('#importAccount input[value="1"]'); await settle(page, 200);
  check("the bigger one is it", (await chosen()) === "tng");
  await page.click("#closeImportModal"); await page.click("#closeWalletModal"); await settle(page, 200);
  const [title, ...table] = statement([["05/10/2026", "TNG-EWALLET RELOAD", -50], ["06/10/2026", "CREDIT CARD PAYMENT 4321", -300], ["07/10/2026", "KFC KLCC", -12.5]]);
  const box = [[72, [40, "Account"], [150, "Type"], [250, "Date"], [555, ">Balance (RM)"]], [84, [40, "1140-1234-5678"], [150, "SAVINGS"], [250, "31/10/2026"], [555, ">637.50"]]];
  const file = { ...PDF, buffer: pdfOf([[title, ...box, ...table]]) };
  await from("visa", file);
  check("with a box above the transactions", (await chosen()) === "visa" && (await text(page, "#importMeta")).includes("3 records"), await text(page, "#importMeta"));
  await page.click("#closeImportModal"); await page.click("#closeWalletModal"); await settle(page, 200);
  await pickFile(page, file);
  check("else the one that the statement names above them, not the one that was reloaded", (await chosen()) === "bank" && (await rows(page, "ready"))[0] === "✓ TNG-EWALLET RELOAD -RM50.00 Oct 5 To TNG", `${await chosen()} ${(await rows(page, "ready")).join()}`);
});

app("month after month: each purchase is added once, also when one like it is there", { seed: [RM, ...CATS, ...WALLETS, tx("lunch", 10, "2026-09-30", { walletId: "bank", note: "kfc" })] }, async (page, check) => {
  const month = (name, ...list) => csv(`Date,Description,Amount\n${list.join("\n")}\n`, name);
  const files = [
    ["bank", month("september.csv", "29/09/2026,PETRONAS SS2,-50.00", "30/09/2026,KFC KLCC,-10.00"), "✓ PETRONAS SS2 -RM50.00 Sep 29 Petrol", "✗ KFC KLCC -RM10.00 Sep 30 = Food · kfc"],
    ["tng", month("tng.csv", "01/10/2026,KFC SS2,-10.00", "05/10/2026,PETRONAS SS2,-50.00"), "✓ KFC SS2 -RM10.00 Oct 1 Food,✓ PETRONAS SS2 -RM50.00 Oct 5 Petrol", ""],
    ["bank", month("october.csv", "02/10/2026,KFC KLCC,-10.00", "04/10/2026,PETRONAS SS2,-50.00"), "✓ KFC KLCC -RM10.00 Oct 2 Food,✓ PETRONAS SS2 -RM50.00 Oct 4 Petrol", ""],
  ];
  for (const [id, file, ready, there] of files) {
    await pickFile(page, file);
    await page.check(`#importWallet input[value="${id}"]`); await settle(page, 200);
    if (there) { await page.click("[data-group=there] summary"); await settle(page, 200); }
    check(file.name, (await rows(page, "ready")).join() === ready && (await rows(page, "there")).join() === there, `${await rows(page, "ready")} / ${await rows(page, "there")}`);
    await add(page);
  }
  check("five of them", (await saved(page)).length === 5, (await saved(page)).join());
});

app("a transfer has a row in the statement of each wallet, and is there in both", { seed: [RM, ...CATS, ...WALLETS, [`${U}transfers/typed`, { fromId: "cash", fromName: "Cash", toId: "tng", toName: "TNG", amount: 20, dateISO: "2026-10-04", note: "", createdAt: ts("2026-10-04T03:00:00Z") }]] }, async (page, check) => {
  const transfers = async () => Object.values(await docs(page, U + "transfers/")).sort((a, b) => a.amount - b.amount);
  await pickFile(page, csv("Date,Description,Amount\n05/10/2026,TNG-EWALLET RELOAD,-50.00\n06/10/2026,KFC KLCC,-12.50\n"));
  await page.check('#importWallet input[value="bank"]'); await settle(page, 200);
  await add(page);
  await pickFile(page, csv("Date,Transaction Type,Description,Amount\n04/10/2026,Reload,Quick Reload,20.00\n05/10/2026,Reload,Quick Reload,50.00\n07/10/2026,Payment,TEALIVE,-8.00\n08/10/2026,Reload,Reload,75.00\n"));
  await page.check('#importWallet input[value="tng"]'); await settle(page, 200);
  check("from the other side", (await rows(page, "ready")).join() === "✓ TEALIVE -RM8.00 Oct 7 Food,✓ Reload +RM75.00 Oct 8 From Maybank" && !(await rows(page, "open")).length && (await text(page, "[data-group=there] summary")) === "Recorded already 2", (await text(page, "#importBody")).slice(0, 300));
  await give(page, "Reload", "From Cash");
  await add(page);
  const [typed, added, last] = await transfers();
  check("each end knows its row", /^261005/.test(added.fromKey) && /^261005/.test(added.toKey) && added.fromKey !== added.toKey && /^261004/.test(typed.toKey) && !("fromKey" in typed) && last.fromId === "cash" && /^261008/.test(last.toKey) && !("fromKey" in last), JSON.stringify(await transfers()));
  await page.click("#undoBtn"); await settle(page, 300);
  check("Undo", (await transfers()).length === 2 && (await transfers()).every((d) => !("toKey" in d)) && (await saved(page)).length === 1, JSON.stringify(await transfers()));
});

app("a category that isn't there yet is made on the way", { seed: [RM, ...CATS] }, async (page, check) => {
  await pickFile(page, PDF);
  await row(page, "DUITNOW TO ALI").locator("select").selectOption("new");
  const onTop = () => { const box = document.getElementById("categoryName").getBoundingClientRect(); return document.getElementById("categoryName").contains(document.elementFromPoint(box.x + 5, box.y + 5)); };
  check("its form is on top", await page.waitForFunction(onTop, null, { timeout: 5000 }).then(() => true, () => false));
  await settle(page, 200);
  await page.fill("#categoryName", "Friends"); await page.click("#categorySubmitBtn"); await settle(page, 450); // else the next tap there is the second half of a double tap
  check("the rows get it", (await rows(page, "open")).slice(0, 2).every((r) => r.endsWith("Friends")) && await isOpen(page), (await rows(page, "open")).join());
  await page.selectOption("#importRest", { label: "Petrol" }); await page.selectOption("#importRest", { label: "Food" });
  check("one for all that have none", (await rows(page, "open")).join().match(/Friends|Food/g).join() === "Friends,Friends,Food" && (await text(page, "#importLeft")) === "", (await rows(page, "open")).join());
  await add(page);
  check("saved with it", (await saved(page)).filter((s) => s.includes("Friends DUITNOW TO ALI")).length === 2, (await saved(page)).join());
});

app("a file that doesn't tell in from out: the signs can be turned round", { seed: [RM, ...CATS] }, async (page, check) => {
  await pickFile(page, csv("Date,Description,Amount\n05/10/2026,KFC,12.50\n06/10/2026,ALI,20.00\n07/10/2026,SALARY,3000.00\n"));
  check("it says to look", (await text(page, ".import-check")).startsWith("Look at the signs: - is money that went out"), await text(page, "#importBody"));
  const amounts = () => page.$$eval(".import-row", (els) => els.map((el) => `${el.querySelector(".rec-text").textContent} ${el.querySelector(".rec-amount").textContent}`).sort().join());
  const before = await amounts();
  check("what most likely is", before === "ALI -RM20.00,KFC -RM12.50,SALARY +RM3000.00", before);
  await row(page, "ALI").locator("[data-action=swap]").click();
  check("one", (await amounts()) === "ALI +RM20.00,KFC -RM12.50,SALARY +RM3000.00", await amounts());
  await page.click("[data-action=swap-all]");
  check("all", (await amounts()) === "ALI -RM20.00,KFC +RM12.50,SALARY -RM3000.00", await amounts());
});

app("lines without a date that aren't in the list are named, beside what else is to be looked at", { seed: [RM, ...CATS] }, async (page, check) => {
  await pickFile(page, csv("Date,Description,Amount\n05/10/2026,KFC,12.50\n06/10/2026,ALI,20.00\n,PAR <B>SON,71.86\n,TOTAL,104.36\n"));
  const says = (await page.locator(".import-check").allInnerTexts()).map((said) => said.replace(/\s+/g, " ").trim());
  check("both", says.length === 2 && says[0].startsWith("Look at the signs: - is money that went out") && says[1] === "Not in the list, since the statement prints no date beside them: PAR <B>SON RM71.86. If these aren't sums, add them yourself.", says);
});

app("what was picked isn't lost by a tap beside the window", { seed: [RM, ...CATS] }, async (page, check) => {
  await pickFile(page, PDF);
  await give(page, "DUITNOW TO ALI", "Food");
  await page.keyboard.press("Escape"); await settle(page, 200);
  check("it asks", (await isOpen(page)) && (await text(page, "#confirmToast")).includes("Close without adding these?"));
  await page.click("#confirmNoBtn"); await settle(page, 200);
  check("no: all is as it was", (await isOpen(page)) && (await rows(page, "open"))[0].endsWith("Food"));
  await page.click("#closeImportModal"); await page.click("#confirmYesBtn"); await settle(page, 200);
  check("yes: closed, nothing added", !(await isOpen(page)) && !(await saved(page)).length);
});

app("while it is open: records from another device, and a category that is deleted", { seed: [RM, ...CATS] }, async (page, check) => {
  await pickFile(page, PDF);
  await give(page, "DUITNOW TO ALI", "Shopping");
  await page.evaluate((path) => window.__otherDevice(path, { categoryId: "food", categoryName: "Food", type: "expense", amount: 45.6, note: "bag", dateISO: "2026-10-19", createdAt: { __ts: Date.parse("2026-10-19T03:00:00Z") } }), U + "transactions/other");
  await settle(page, 300);
  check("found among the rows", !(await rows(page, "ready")).some((r) => r.includes("SHOPEE")) && (await text(page, "[data-group=there] summary")) === "Recorded already 1", (await rows(page, "ready")).join());
  check("what was picked stays", (await rows(page, "open"))[0].endsWith("Shopping"));
  await page.evaluate((path) => window.__otherDevice(path, { categoryId: "food", categoryName: "Food", type: "expense", amount: 9, note: "petronas", dateISO: "2026-10-31", createdAt: { __ts: Date.parse("2026-10-31T01:59:00Z") } }), U + "transactions/snack"); await settle(page, 300);
  check("what a row says already stays, whatever others record meanwhile", (await rows(page, "ready")).some((r) => r.includes("PETRONAS") && r.endsWith("Petrol")), (await rows(page, "ready")).join());
  await page.evaluate((path) => window.__otherDevice(path, null), U + "categories/shop"); await settle(page, 300);
  check("a category that is gone is asked for again", (await rows(page, "open")).slice(0, 2).every((r) => r.endsWith("Pick a category.")), (await rows(page, "open")).join());
});

app("the records aren't here yet: it waits for them before it says what is new", { seed: [RM, ...CATS, tx("lunch", 12.5, "2026-10-05")], init: `window.__HELD = ["users/u1/transactions"];` }, async (page, check) => {
  await view(page, "settings"); await page.setInputFiles(SETTINGS, PDF); await page.waitForTimeout(2500);
  check("it says that they are still coming", (await page.locator(".import-wait").count()) === 1 && !(await page.locator("#importAddBtn").count()), await text(page, "#importBody"));
  await page.evaluate(() => window.__arrive()); await page.waitForSelector("#importAddBtn", { timeout: 5000 });
  check("then", (await text(page, "[data-group=there] summary")) === "Recorded already 1", await text(page, "#importBody"));
});

app("a long statement: the rows are drawn as they come into sight, and all are added", { seed: [RM, ...CATS] }, async (page, check) => {
  await pickFile(page, csv(`Date,Description,Amount\n${Array.from({ length: 400 }, (_, i) => `2026-0${1 + Math.floor(i / 50)}-${String(1 + (i % 28)).padStart(2, "0")},KFC ${i},-${1 + i}.00`).join("\n")}\n`));
  const drawn = () => page.locator(".import-row").count();
  check("a few at first", (await drawn()) === 60, String(await drawn()));
  for (let i = 0; i < 12 && (await drawn()) < 400; i++) { await page.$eval("#importModal .edit-modal", (el) => { el.scrollTop = el.scrollHeight; }); await settle(page, 80); }
  check("then the others", (await drawn()) === 400, String(await drawn()));
  await add(page); await settle(page, 600);
  check("all of them", (await saved(page)).length === 400, String((await saved(page)).length));
});
