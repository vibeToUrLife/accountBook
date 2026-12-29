// Debts that are paid back bit by bit: what comes off, what is left, and all the places that say so.
import { appTests, view, docs, settle, reopen, U, ts } from "./lib.mjs";

const app = appTests();
const RM = [U + "settings/preferences", { currencySymbol: "RM" }];
const paid = (amount, dateISO) => ({ amount, dateISO, createdAtISO: `${dateISO}T03:00:00.000Z` });
const debt = (id, person, amount, more = {}) => [`${U}debts/${id}`, {
  person, direction: "owed_to_me", amount, note: "", dateISO: "2026-09-01", dueDate: "", status: "outstanding", createdAt: ts("2026-09-01T00:00:00Z"), ...more,
}];
const TWICE = { payments: { p1: paid(100, "2026-10-05"), p2: paid(100, "2026-10-20") } };

const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, " ").trim();
const all = (page, selector) => page.$$eval(selector, (els) => els.map((el) => el.innerText.replace(/\s+/g, " ").trim()).join());
/** What the page says of a debt, without its buttons. */
const card = (page, id) => text(page, `.debt-card:has([data-id="${id}"]) .debt-info`);
const buttons = (page, id) => all(page, `.debt-card:has([data-id="${id}"]) .debt-actions .btn`);
const sums = (page) => all(page, "#debtSummary .debt-summary-value");
const stored = async (page, id) => (await docs(page, `${U}debts/`))[id];
/** The payments in the database: "100 2026-10-05, 50 2026-10-31" */
const payments = async (page, id) => Object.values((await stored(page, id)).payments ?? {}).map((p) => `${p.amount} ${p.dateISO}`).join(", ");
const open = async (page, action, id, payment) => { await page.click(`[data-action="${action}"][data-id="${id}"]${payment ? `[data-payment="${payment}"]` : ""}`); await settle(page, 450); };
const type = async (page, amount) => { await page.fill("#paymentAmount", ""); await page.locator("#paymentAmount").pressSequentially(amount); };
const save = async (page) => { await page.click("#paymentSubmitBtn"); await settle(page, 200); };
const error = (page) => page.evaluate(() => { const el = document.getElementById("paymentError"); return el.hidden ? "" : el.textContent; });
const isOpen = (page) => page.isVisible("#paymentModal");
const undo = async (page) => { await page.click("#undoBtn"); await settle(page, 200); };
const otherDevice = (page, path, data) => page.evaluate(([p, d]) => window.__otherDevice(p, d), [U + path, data]);

app("a part that is paid back comes off, on every page that says what is owed", {
  seed: [RM, debt("ali", "Ali", 500, { dueDate: "2026-11-05", note: "car" }), debt("mei", "Mei", 80, { direction: "i_owe", createdAt: ts("2026-08-01T00:00:00Z") })],
}, async (page, check) => {
  await view(page, "debts"); await settle(page, 200);
  check("before", (await sums(page)) === "RM500.00,RM80.00,RM420.00" && !(await page.$(".debt-payments")), await sums(page));
  await open(page, "add-payment", "ali");
  check("the window", (await text(page, "#paymentTitle")) === "Ali paid back" && (await text(page, "#paymentLeft")) === "RM500.00 is still owed." && (await page.inputValue("#paymentDate")) === "2026-10-31" && !(await page.isVisible("#deletePaymentBtn")), await text(page, "#paymentForm"));
  await page.keyboard.type("10050");
  check("typed at once; what will be left", (await page.inputValue("#paymentAmount")) === "100.50" && (await text(page, "#paymentLeft")) === "RM399.50 left after this.", await text(page, "#paymentLeft"));
  await save(page);
  check("saved, beside the whole amount", !(await isOpen(page)) && (await payments(page, "ali")) === "100.5 2026-10-31" && (await stored(page, "ali")).amount === 500 && (await stored(page, "ali")).status === "outstanding", JSON.stringify(await stored(page, "ali")));
  check("the card", (await card(page, "ali")) === "Ali owes me RM399.50 2026-09-01 Due 2026-11-05 car RM100.50 of RM500.00 paid back", await card(page, "ali"));
  check("the sums", (await sums(page)) === "RM399.50,RM80.00,RM319.50", await sums(page));
  check("the toast", (await text(page, "#undoText")) === "RM100.50 taken off, RM399.50 left.", await text(page, "#undoText"));
  await undo(page);
  check("Undo", (await payments(page, "ali")) === "" && (await card(page, "ali")) === "Ali owes me RM500.00 2026-09-01 Due 2026-11-05 car", await card(page, "ali"));

  await open(page, "add-payment", "mei");
  check("what I pay back", (await text(page, "#paymentTitle")) === "Paid back to Mei");
  await type(page, "2000"); await page.fill("#paymentDate", "2026-10-15"); await save(page);
  check("on another day", (await payments(page, "mei")) === "20 2026-10-15" && (await sums(page)) === "RM500.00,RM60.00,RM440.00", `${await payments(page, "mei")}; ${await sums(page)}`);

  await open(page, "add-payment", "ali"); await type(page, "12000"); await save(page);
  await view(page, "dashboard"); await settle(page, 300);
  check("Dashboard: what is left", /Ali.*RM380\.00/.test(await text(page, "#dashUpcoming")), await text(page, "#dashUpcoming"));
  await page.click("#assistantBtn"); await settle(page, 300);
  await page.fill("#assistantInput", "who owes me money"); await page.click("#assistantSendBtn"); await settle(page, 300);
  const answer = await page.evaluate(() => [...document.querySelectorAll("#assistantChat .chat-bot")].at(-1).innerText);
  check("the assistant: what is left", /RM380\.00/.test(answer) && !/500/.test(answer), answer);
});

app("the last part settles it; a payment can be changed, deleted, and both undone", { seed: [RM, debt("ali", "Ali", 500, { dueDate: "2026-11-05", ...TWICE })] }, async (page, check) => {
  await view(page, "debts"); await settle(page, 200);
  await open(page, "add-payment", "ali"); await type(page, "30000");
  check("all of it", (await text(page, "#paymentLeft")) === "RM0.00 left after this.", await text(page, "#paymentLeft"));
  await save(page);
  check("nothing is owed any more", (await text(page, "#undoText")) === "RM300.00 taken off. All paid back." && (await text(page, "#debtsContainer")) === "No debts to show." && (await sums(page)) === "RM0.00,RM0.00,RM0.00", await text(page, "#debtsContainer"));
  await view(page, "dashboard"); await settle(page, 200);
  check("nor due", !/Ali/.test(await text(page, "#dashUpcoming")), await text(page, "#dashUpcoming"));

  await view(page, "debts"); await page.check("#debtShowSettled"); await settle(page, 200);
  check("among the settled ones", (await card(page, "ali")) === "Ali owes me RM500.00 2026-09-01 Due 2026-11-05 3 payment(s)" && (await buttons(page, "ali")) === "Delete", `${await card(page, "ali")}; ${await buttons(page, "ali")}`);
  await page.click(".debt-payments summary"); await settle(page, 100);
  check("each payment", (await all(page, ".debt-payments .rec")) === "2026-10-31 RM300.00,2026-10-20 RM100.00,2026-10-05 RM100.00", await all(page, ".debt-payments .rec"));

  await page.click(".debt-payments .rec"); await settle(page, 450);
  check("to change", (await page.inputValue("#paymentAmount")) === "300.00" && (await page.inputValue("#paymentDate")) === "2026-10-31" && await page.isVisible("#deletePaymentBtn"));
  await type(page, "25000"); await page.fill("#paymentDate", "2026-10-30"); await save(page);
  check("changed: only that one", (await payments(page, "ali")) === "100 2026-10-05, 100 2026-10-20, 250 2026-10-30", await payments(page, "ali"));
  check("so something is owed again, and the payments stay unfolded", /^Ali owes me RM50\.00/.test(await card(page, "ali")) && (await page.locator(".debt-payments .rec:visible").count()) === 3, await card(page, "ali"));
  await undo(page);
  check("Undo", (await payments(page, "ali")) === "100 2026-10-05, 100 2026-10-20, 300 2026-10-31", await payments(page, "ali"));

  await open(page, "edit-payment", "ali", "p1"); await page.click("#deletePaymentBtn"); await settle(page, 200);
  check("Delete asks first", (await text(page, "#confirmText")) === "Delete this payment?" && (await payments(page, "ali")).startsWith("100 2026-10-05"));
  await page.click("#confirmNoBtn"); await settle(page, 200);
  check("No: the window stays", await isOpen(page));
  await settle(page, 300); await page.click("#deletePaymentBtn"); await settle(page, 200); await page.click("#confirmYesBtn"); await settle(page, 200);
  check("Yes: it is owed again", !(await isOpen(page)) && (await payments(page, "ali")) === "100 2026-10-20, 300 2026-10-31" && /^Ali owes me RM100\.00/.test(await card(page, "ali")), await card(page, "ali"));
  await undo(page);
  check("Undo of that", (await payments(page, "ali")) === "100 2026-10-20, 300 2026-10-31, 100 2026-10-05" && (await stored(page, "ali")).payments.p1.createdAtISO === "2026-10-05T03:00:00.000Z", JSON.stringify((await stored(page, "ali")).payments));
  await open(page, "delete-debt", "ali"); await page.click("#confirmYesBtn"); await settle(page, 200);
  check("the debt goes with them", !(await stored(page, "ali")));
  await undo(page);
  check("and comes back with them", (await payments(page, "ali")).split(", ").length === 3);
});

app("what can't be: the window says why, and nothing is saved", { seed: [RM, debt("ali", "Ali", 500, TWICE)] }, async (page, check) => {
  const before = "100 2026-10-05, 100 2026-10-20";
  await view(page, "debts"); await settle(page, 200);
  await open(page, "add-payment", "ali"); await save(page);
  check("nothing typed", (await error(page)) === "Enter an amount greater than 0." && await page.evaluate(() => document.activeElement.id === "paymentAmount"), await error(page));
  await type(page, "30001"); await save(page);
  check("more than is owed", (await error(page)) === "Only RM300.00 is still owed." && (await text(page, "#paymentLeft")) === "RM300.00 is still owed.", `${await error(page)} ${await text(page, "#paymentLeft")}`);
  await type(page, "30000"); await page.fill("#paymentDate", ""); await save(page);
  check("no day", (await error(page)) === "Pick a date.", await error(page));
  await page.keyboard.press("Escape"); await settle(page, 200);
  check("Escape closes it", !(await isOpen(page)) && (await payments(page, "ali")) === before);
  await open(page, "add-payment", "ali");
  check("opened again: as new", (await error(page)) === "" && (await page.inputValue("#paymentAmount")) === "" && (await page.inputValue("#paymentDate")) === "2026-10-31");
  await page.click("#closePayment"); await settle(page, 450);

  await page.click(".debt-payments summary"); await settle(page, 100);
  await open(page, "edit-payment", "ali", "p1"); await type(page, "40001"); await save(page);
  check("one that is there can be all that is owed without it", (await error(page)) === "Only RM400.00 is still owed.", await error(page));
  const writes = await page.evaluate(() => window.__writes.length);
  await type(page, "10000"); await save(page);
  check("nothing changed, nothing written", !(await isOpen(page)) && !(await page.isVisible("#undoToast")) && (await page.evaluate(() => window.__writes.length)) === writes);
  await open(page, "edit-payment", "ali", "p1"); await type(page, "40000"); await save(page);
  check("all of it", (await payments(page, "ali")) === "400 2026-10-05, 100 2026-10-20", await payments(page, "ali"));
});

app("tapped twice, or Enter pressed twice, it comes off once", { seed: [RM, debt("ali", "Ali", 500)] }, async (page, check) => {
  await view(page, "debts"); await settle(page, 200);
  await page.dblclick('[data-action="add-payment"]'); await settle(page, 450);
  check("the window stays open", await isOpen(page));
  await type(page, "5000"); await page.dblclick("#paymentSubmitBtn"); await settle(page, 450);
  check("Save", (await payments(page, "ali")) === "50 2026-10-31" && !(await isOpen(page)), await payments(page, "ali"));
  await open(page, "add-payment", "ali"); await type(page, "6000"); await page.keyboard.press("Enter"); await page.keyboard.press("Enter"); await settle(page, 300);
  check("Enter", (await payments(page, "ali")) === "50 2026-10-31, 60 2026-10-31", await payments(page, "ali"));
  await page.evaluate(() => { const form = document.getElementById("paymentForm"); form.requestSubmit(); form.requestSubmit(); }); await settle(page, 200);
  check("nor from a closed window", (await payments(page, "ali")).split(", ").length === 2);
});

app("two phones: what each adds or changes stays, also what was saved without a connection", { seed: [RM, debt("ali", "Ali", 500, TWICE)], keep: true }, async (page, check) => {
  const deletedThere = (id) => page.evaluate(([path, id]) => { const { payments: { [id]: _, ...payments }, ...debt } = window.__store.get(path); window.__store.set(path, { ...debt, payments }); window.__notify(); }, [U + "debts/ali", id]);
  await view(page, "debts"); await settle(page, 200);
  await open(page, "add-payment", "ali"); await type(page, "5000");
  await otherDevice(page, "debts/ali", { payments: { their1: paid(150, "2026-10-30") } }); await settle(page, 200);
  check("one arrives while another is typed", (await text(page, "#paymentLeft")) === "RM100.00 left after this." && (await page.inputValue("#paymentAmount")) === "50.00", await text(page, "#paymentLeft"));
  await save(page);
  check("both stay", (await payments(page, "ali")) === "100 2026-10-05, 100 2026-10-20, 150 2026-10-30, 50 2026-10-31", await payments(page, "ali"));

  await page.click(".debt-payments summary"); await settle(page, 100);
  await open(page, "edit-payment", "ali", "their1"); await type(page, "16000"); await deletedThere("their1"); await settle(page, 200); await save(page);
  check("one that was deleted there isn't made anew", /^Item not found/.test(await error(page)) && await isOpen(page) && !(await payments(page, "ali")).includes("160"), `${await error(page)}: ${await payments(page, "ali")}`);
  await page.click("#closePayment"); await settle(page, 450);

  await page.evaluate(() => { window.__OFFLINE = true; });
  await open(page, "add-payment", "ali"); await type(page, "2500"); await save(page);
  check("offline: it comes off at once", /^Ali owes me RM225\.00/.test(await card(page, "ali")) && !(await page.isVisible("#appError")), await card(page, "ali"));
  await page.evaluate(() => window.__goOnline()); await settle(page, 200);
  check("and stays", (await payments(page, "ali")) === "100 2026-10-05, 100 2026-10-20, 50 2026-10-31, 25 2026-10-31", await payments(page, "ali"));
  await reopen(page); await view(page, "debts"); await settle(page, 200);
  check("after a restart, too", /^Ali owes me RM225\.00/.test(await card(page, "ali")), await card(page, "ali"));

  await open(page, "add-payment", "ali"); await type(page, "1000"); await otherDevice(page, "debts/ali", null); await settle(page, 200); await save(page);
  check("a debt that was deleted there", /^Item not found/.test(await error(page)) && !(await stored(page, "ali")), await error(page));
});

app("marked as paid by hand, and as unpaid again: what was paid before stays off", { seed: [RM, debt("ali", "Ali", 500, TWICE)], lang: "zh" }, async (page, check) => {
  await view(page, "debts"); await settle(page, 200);
  check("in Chinese", (await card(page, "ali")) === "Ali 欠我 RM300.00 2026-09-01 已还 RM200.00，共 RM500.00" && (await buttons(page, "ali")) === "还一部分,标记已付,删除", `${await card(page, "ali")}; ${await buttons(page, "ali")}`);
  await page.click('[data-action="settle-debt"]'); await page.check("#debtShowSettled"); await settle(page, 200);
  check("settled", (await card(page, "ali")) === "Ali 欠我 RM500.00 2026-09-01 还款 2 笔" && (await buttons(page, "ali")) === "改回未付,删除", `${await card(page, "ali")}; ${await buttons(page, "ali")}`);
  await settle(page, 450); await page.click('[data-action="reopen-debt"]'); await settle(page, 200);
  check("open again", /^Ali 欠我 RM300\.00/.test(await card(page, "ali")), await card(page, "ali"));
});
