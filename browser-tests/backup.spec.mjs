// Files from and into the app: the JSON backup, restoring it, and the CSV export.
import { readFile } from "node:fs/promises";
import { appTests, cat, docs, settle, ts, view, U } from "./lib.mjs";

const app = appTests();
const at = (iso) => ({ createdAt: ts(iso) });

// One of everything, with every field the app writes.
const EVERYTHING = [
  [U + "settings/preferences", { currencySymbol: "RM" }],
  cat("c1", "Food", { budget: 500, monthlyBudgets: { "2026-09": 450, "2026-10": 500 } }),
  cat("c2", "Holiday", { budget: 3000, budgetPeriod: "year", monthlyBudgets: {} }),
  [U + "transactions/t1", { categoryId: "c1", categoryName: "Food", type: "expense", amount: 12.5, note: "Lunch", noteLower: "lunch", tags: ["work", "工作"], dateISO: "2026-10-01", receiptCount: 0, ...at("2026-10-01T04:00:00Z") }],
  [U + "transactions/rec_r1_2026-10", { categoryId: "c1", categoryName: "Food", type: "revenue", amount: 1200, note: "", noteLower: "", tags: [], dateISO: "2026-10-05", recurringRuleId: "r1", ...at("2026-10-05T04:00:00Z") }],
  [U + "savingsGoals/g1", { name: "Trip", target: 3000, deadline: "2027-06-30", contributions: [{ id: "k1", amount: 200, kind: "deposit", dateISO: "2026-09-01", note: "", createdAtISO: "2026-09-01T04:00:00.000Z" }], ...at("2026-09-01T00:00:00Z") }],
  [U + "targets/l1", { text: "Marathon", age: 35, done: true, ...at("2026-09-02T00:00:00Z") }],
  [U + "recurring/r1", { categoryId: "c1", categoryName: "Food", type: "revenue", amount: 1200, note: "", dayOfMonth: 5, startISO: "2026-08-15", lastPostedMonth: "2026-10", walletId: "w1", ...at("2026-08-15T00:00:00Z") }],
  [U + "debts/d1", { person: "Ali", direction: "i_owe", amount: 50, note: "dinner", dateISO: "2026-10-02", dueDate: "2026-11-30", status: "outstanding", payments: { p1: { amount: 20, dateISO: "2026-10-05", createdAtISO: "2026-10-05T01:00:00.000Z" } }, ...at("2026-10-02T00:00:00Z") }],
  [U + "subscriptions/s1", { name: "Netflix", categoryId: "c1", categoryName: "Food", amount: 54.9, cycle: "month", nextRenewal: "2026-11-30", renewalDay: 31, lastPaidISO: "2026-10-31", status: "active", walletId: "w2", ...at("2026-08-31T00:00:00Z") }],
  [U + "templates/p1", { label: "Coffee", categoryId: "c1", categoryName: "Food", type: "expense", amount: 8, note: "coffee", walletId: "w1", ...at("2026-09-03T00:00:00Z") }],
  [U + "transactions/t2", { categoryId: "c1", categoryName: "Food", type: "expense", amount: 7.5, note: "Tea", noteLower: "tea", tags: [], dateISO: "2026-10-03", walletId: "w1", ...at("2026-10-03T04:00:00Z") }],
  [U + "wallets/w1", { name: "Cash", kind: "cash", opening: 50.25, since: "2026-10-01", ...at("2026-10-01T00:00:00Z") }],
  [U + "wallets/w2", { name: "Visa", kind: "card", opening: -320.5, since: "2026-10-01", ...at("2026-10-01T01:00:00Z") }],
  [U + "transfers/m1", { fromId: "w1", fromName: "Cash", toId: "w2", toName: "Visa", amount: 20, note: "bill", dateISO: "2026-10-04", ...at("2026-10-04T04:00:00Z") }],
];
const COLLECTIONS = ["settings", "categories", "transactions", "savingsGoals", "targets", "recurring", "debts", "subscriptions", "templates", "wallets", "transfers"];
const all = async (page) => Object.fromEntries(await Promise.all(COLLECTIONS.map(async (c) => [c, await docs(page, `${U}${c}/`)])));

const download = async (page, button) => {
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 5000 }), page.click(button)]);
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), "utf8") };
};
const choose = (page, content, name = "backup.json") => page.setInputFiles("#importJsonInput", { name, mimeType: "application/json", buffer: Buffer.from(typeof content === "string" ? content : JSON.stringify(content)) });
const restore = async (page, content) => {
  await choose(page, content);
  await page.waitForSelector("#confirmToast:not([hidden])");
  const question = await page.textContent("#confirmToast");
  await page.click("#confirmYesBtn");
  await settle(page);
  return question;
};

app("a backup restores everything it was made from, into an empty account and over later changes", { seed: EVERYTHING }, async (page, check) => {
  await view(page, "settings");
  const before = await all(page);
  const file = await download(page, "#exportJsonBtn");
  check("its name has the date", file.name === "accountbook-backup-2026-10-31.json", file.name);

  const { page: other, ctx } = await app.open({ seed: [] });
  await view(other, "settings");
  const question = await restore(other, file.text);
  check("the question says that photos aren't in it", /photos/.test(question), question);
  const after = await all(other);
  delete before.transactions.t1.receiptCount; // photos aren't in the file
  for (const record of Object.values(after.transactions)) {
    check("other phones hear of a restored record", record.updatedAt?.seconds === Date.parse("2026-10-31T02:00:00Z") / 1000, JSON.stringify(record));
    delete record.updatedAt;
  }
  for (const c of COLLECTIONS) check(`the same ${c}`, JSON.stringify(sorted(after[c])) === JSON.stringify(sorted(before[c])), `${JSON.stringify(after[c])} instead of ${JSON.stringify(before[c])}`);
  await ctx.close();

  // Changed since the backup: a later month's budget, a photo, a deposit and a part of a debt
  // paid back. The budgets are as in the file again; the photo count, which the file doesn't
  // have, the deposit and that payment stay.
  const deposits = async (p) => (await docs(p, U + "savingsGoals/")).g1.contributions.map((c) => `${c.id} ${c.amount}`).join(", ");
  const since = { id: "k2", amount: 150, kind: "deposit", dateISO: "2026-10-20", note: "", createdAtISO: "2026-10-20T04:00:00.000Z" };
  await page.evaluate(([u, k1, k2]) => {
    window.__otherDevice(u + "categories/c1", { name: "Eating out", monthlyBudgets: { "2026-11": 900 } });
    window.__otherDevice(u + "transactions/t1", { amount: 99, receiptCount: 2 });
    window.__otherDevice(u + "savingsGoals/g1", { name: "Japan", contributions: [k1, k2] });
    window.__otherDevice(u + "debts/d1", { amount: 99, payments: { p1: { amount: 25 }, p2: { amount: 5, dateISO: "2026-10-20", createdAtISO: "" } } });
  }, [U, before.savingsGoals.g1.contributions[0], since]);
  await restore(page, file.text);
  const again = await all(page);
  check("the goal too, with the deposit made since", again.savingsGoals.g1.name === "Trip" && (await deposits(page)) === "k1 200, k2 150", `${again.savingsGoals.g1.name}: ${await deposits(page)}`);
  const { amount, payments } = again.debts.d1;
  check("the debt too, with what was paid back since", amount === 50 && JSON.stringify(Object.entries(payments).map(([id, p]) => [id, p.amount])) === '[["p1",20],["p2",5]]', JSON.stringify(again.debts.d1));
  await page.evaluate(([u, k2]) => window.__otherDevice(u + "savingsGoals/g1", { contributions: [k2] }), [U, since]);
  await restore(page, file.text);
  check("a deposit deleted since is back", (await deposits(page)) === "k2 150, k1 200", await deposits(page));
  check("the category as in the file", again.categories.c1.name === "Food" && JSON.stringify(again.categories.c1.monthlyBudgets) === '{"2026-09":450,"2026-10":500}', JSON.stringify(again.categories.c1));
  check("the record too, with its photos", again.transactions.t1.amount === 12.5 && again.transactions.t1.receiptCount === 2, JSON.stringify(again.transactions.t1));
});

const sorted = (v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

app("a file that isn't a backup, or that the server refuses: said in the app's language, next to the button", { lang: "zh", seed: EVERYTHING }, async (page, check) => {
  await view(page, "settings");
  const error = async () => ((await page.isVisible("#backupError")) ? page.textContent("#backupError") : "");
  for (const [what, content] of Object.entries({ "a CSV file": "date,amount\n2026-10-01,5", "a backup cut short": '{"categories":[{"id":"c1"', "another JSON file": { hello: 1 } })) {
    await choose(page, content);
    await page.waitForFunction(() => document.getElementById("backupError").textContent);
    check(what, (await error()) === "这个文件不是记账本的备份。", await error());
    await page.click("#exportJsonBtn"); // an export clears it
    check(`${what}: gone with the next try`, (await error()) === "");
  }

  // A time that doesn't exist used to stop the whole import.
  const backup = { categories: [{ id: "c9", name: "旅行" }], transactions: [{ id: "x", categoryId: "c9", amount: 0.001 }], savingsGoals: [{ id: "g9", name: "车", contributions: [{ amount: 5, dateISO: "2026-10-01", createdAtISO: 9e15 }] }] };
  await restore(page, backup);
  check("the rest is imported", (await page.textContent("#backupStatus")).includes("已跳过 1 条") && (await docs(page, U + "savingsGoals/")).g9.contributions[0].amount === 5, await page.textContent("#backupStatus"));

  await page.evaluate(() => { window.__REFUSE = "permission-denied"; });
  await restore(page, backup);
  check("refused by the server", (await error()).startsWith("备份没有全部保存成功") && !(await page.isVisible("#backupStatus")), await error());
  await page.click("#langToggleBtn");
  check("in English after switching", (await error()).startsWith("Not everything in the backup was saved."), await error());
});

app("nothing is exported or restored while a list is still missing", { seed: EVERYTHING, init: `window.__LISTEN_ERRORS = { "${U}debts": "unavailable" };` }, async (page, check) => {
  let downloads = 0;
  page.on("download", () => downloads++);
  await view(page, "settings");
  await page.click("#exportJsonBtn");
  await settle(page);
  check("it says why", /still loading/.test(await page.textContent("#backupError")) && downloads === 0, `${downloads}: ${await page.textContent("#backupError")}`);
  await page.evaluate(() => { document.getElementById("backupError").textContent = ""; });
  await restore(page, { categories: [{ id: "c9", name: "Pets" }], transactions: [] });
  check("nor restored", /still loading/.test(await page.textContent("#backupError")) && !(await docs(page, U + "categories/")).c9, await page.textContent("#backupError"));
});

app("a list the server won't give: the export says that, not that it is still loading", { seed: EVERYTHING, init: `window.__LISTEN_ERRORS = { "${U}debts": "permission-denied" };` }, async (page, check) => {
  await view(page, "settings");
  await page.click("#exportJsonBtn");
  check("why", /^Permission denied/.test(await page.textContent("#backupError")), await page.textContent("#backupError"));
});

// The share sheet of the iPhone's home-screen app: a file can be saved there.
const HOME_SCREEN = `
  Object.defineProperty(navigator, "standalone", { value: true });
  window.__shared = [];
  navigator.canShare = ({ files }) => files.length === 1;
  navigator.share = async ({ files: [file] }) => { window.__shared.push([file.name, file.type, await file.text()]); if (window.__shareFails) throw new DOMException("no", window.__shareFails); };`;

app("home-screen app on an iPhone: files go to the share sheet, not to a download without a way back", { seed: EVERYTHING, init: HOME_SCREEN }, async (page, check) => {
  let downloads = 0;
  page.on("download", () => downloads++);
  await view(page, "settings");
  await page.click("#exportJsonBtn");
  await page.evaluate(() => { window.__shareFails = "AbortError"; });
  await view(page, "records");
  await page.click("#exportCsvBtn");
  await settle(page);
  const [json, csv] = await page.evaluate(() => window.__shared);
  check("the backup", json[0] === "accountbook-backup-2026-10-31.json" && json[1] === "application/json" && JSON.parse(json[2]).transactions.length === 3, json.join(" "));
  check("the CSV file", csv[0] === "account-book-2026-10-31.csv" && csv[1] === "text/csv" && csv[2].includes("Lunch"), csv.join(" "));
  check("closing the sheet is not an error", downloads === 0, `${downloads} downloads`);
  await page.evaluate(() => { window.__shareFails = "NotAllowedError"; });
  await download(page, "#exportCsvBtn"); // not allowed to share: a download after all
});
