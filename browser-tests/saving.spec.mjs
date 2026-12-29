// Saving, changing, deleting and undoing: nothing is lost, doubled or left hanging,
// offline and with a second device too. Same setup as app.spec.mjs.
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  appTests, checks, docs, storeKeys, view, addForm, pick, picked, openRecord, deleteRecord, editCategory,
  settle, resume, reopen, signedIn, SLOW_PHOTOS, U, ts, cat, PNG,
} from "./lib.mjs";

const app = appTests();

const tx = (id, catId, amount, type, dateISO, extra = {}) =>
  [U + "transactions/" + id, { categoryId: catId, categoryName: "", type, amount, note: "", dateISO, createdAt: ts(dateISO + "T03:00:00Z"), ...extra }];
const RM = [U + "settings/preferences", { currencySymbol: "RM" }];
const stored = (page, kind) => docs(page, `${U}${kind}/`);
const count = async (page, kind) => Object.keys(await stored(page, kind)).length;
const shown = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }, sel);
const otherDevice = (page, path, data) => page.evaluate(([p, d]) => window.__otherDevice(p, d), [U + path, data]);
const goOffline = (page) => page.evaluate(() => { window.__OFFLINE = true; window.__notify(); });
const goOnline = (page) => page.evaluate(() => window.__goOnline());
const yes = async (page) => { await page.click("#confirmYesBtn"); await settle(page, 150); };
const undo = async (page) => { await page.click("#undoBtn"); await settle(page, 200); };

app("offline: every form saves at once and empties, so a second tap adds nothing twice", { seed: [RM, cat("c1", "Food")] }, async (page, check) => {
  await goOffline(page);
  const forms = [
    ["goals", "savingsGoals", "#goalForm", { "#goalName": "Trip", "#goalTarget": "5000" }],
    ["targets", "targets", "#targetForm", { "#targetText": "See Japan", "#targetAge": "40" }],
    ["debts", "debts", "#debtForm", { "#debtPerson": "Ali", "#debtAmount": "50" }],
    ["recurring", "recurring", "#recurringForm", { "#recurringAmount": "1200", "#recurringNote": "rent", "#recurringDay": "1" }],
    ["subscriptions", "subscriptions", "#subForm", { "#subName": "Netflix", "#subAmount": "55", "#subRenewal": "2026-11-05" }],
    ["budget", "categories", "#categoryForm", { "#categoryName": "Rent", "#categoryBudget": "1200" }],
  ];
  for (const [name, kind, form, fields] of forms) {
    const before = await count(page, kind);
    await addForm(page, name);
    for (const [field, value] of Object.entries(fields)) await page.fill(field, value);
    const submit = () => page.evaluate((f) => document.querySelector(`${f} [type="submit"]`).click(), form);
    await submit(); await submit(); await settle(page, 150);
    const left = await page.evaluate((ids) => ids.map((id) => document.querySelector(id).value), Object.keys(fields));
    check(`${name}: saved once, the form is empty`, (await count(page, kind)) === before + 1 && left.every((v) => v === ""), `${await count(page, kind) - before} saved, form: ${left}`);
  }
  await addForm(page, "debts"); await page.fill("#debtPerson", "Siti");
  await goOnline(page); await settle(page, 200);
  check("back online: what is being typed stays", (await page.inputValue("#debtPerson")) === "Siti");
});

app("goals: money added on two devices both counts; Undo takes back only its own", {
  seed: [RM, [U + "savingsGoals/g1", { name: "Trip", target: 1000, deadline: "2026-06-30", createdAt: ts("2026-01-01T00:00:00Z"), contributions: [
    { id: "a", amount: 100, kind: "deposit", dateISO: "2026-10-01", note: "", createdAtISO: "2026-10-01T00:00:00Z" },
    { id: "phone", amount: 300, kind: "deposit", dateISO: "2026-10-02", note: "", createdAtISO: "2026-10-02T00:00:00Z" }] }]],
  // What this device still shows: the phone's RM300 hasn't arrived.
  stale: { [U + "savingsGoals"]: [["g1", { name: "Trip", target: 1000, deadline: "2026-06-30", createdAt: ts("2026-01-01T00:00:00Z"), contributions: [
    { id: "a", amount: 100, kind: "deposit", dateISO: "2026-10-01", note: "", createdAtISO: "2026-10-01T00:00:00Z" }] }]] },
}, async (page, check) => {
  const amounts = async () => (await stored(page, "savingsGoals")).g1.contributions.map((c) => c.amount).join();
  await view(page, "goals"); await settle(page, 200);
  check("a goal past its deadline says so", /deadline has passed — RM900\.00/.test(await page.textContent("#goalsContainer")));
  await page.click('[data-action="open-contribute"]');
  await page.fill('.goal-contrib-form [name="amount"]', "50");
  await page.evaluate(() => { const b = document.querySelector('.goal-contrib-form [type="submit"]'); b.click(); b.click(); });
  await settle(page, 200);
  check("RM50 is added next to the RM300 this device hasn't heard of", (await amounts()) === "100,300,50", await amounts());
  check("the form closes", !(await shown(page, ".goal-contrib-form")));
  await undo(page);
  check("Undo takes back just the RM50", (await amounts()) === "100,300", await amounts());
  await page.click('[data-action="toggle-history"]');
  await page.click('[data-action="delete-contribution"][data-id="a"]'); await settle(page, 200);
  check("removing an entry leaves the others alone", (await amounts()) === "300", await amounts());
});

app("goals: typing goes on while something else in the app changes", {
  seed: [RM, cat("c1", "Food"), [U + "savingsGoals/g1", { name: "Trip", target: 1000, deadline: "", createdAt: ts("2026-01-01T00:00:00Z"), contributions: [{ id: "a", amount: 100, kind: "deposit", dateISO: "2026-10-01", note: "", createdAtISO: "" }] }]],
}, async (page, check) => {
  await view(page, "goals"); await settle(page, 200);
  await page.click('[data-action="open-contribute"]');
  await page.click('.goal-contrib-form [name="note"]'); await page.keyboard.type("bonus fr");
  await otherDevice(page, "transactions/t9", { categoryId: "c1", type: "expense", amount: 5, note: "", dateISO: "2026-10-31", createdAt: ts("2026-10-31T00:00:00Z") });
  await settle(page, 200); await page.keyboard.type("om ");
  await otherDevice(page, "savingsGoals/g1", { name: "Trip to Japan" });
  await settle(page, 200); await page.keyboard.type("boss");
  check("nothing typed is lost", (await page.inputValue('.goal-contrib-form [name="note"]')) === "bonus from boss", await page.inputValue('.goal-contrib-form [name="note"]'));
  check("the change shows", /Trip to Japan/.test(await page.textContent("#goalsContainer")));
  // A deposit that was already withdrawn can't be removed.
  await page.click('[data-action="cancel-contribute"]');
  await otherDevice(page, "savingsGoals/g1", { contributions: [{ id: "a", amount: 100, kind: "deposit", dateISO: "2026-10-01", note: "", createdAtISO: "" }, { id: "w", amount: 80, kind: "withdraw", dateISO: "2026-10-02", note: "", createdAtISO: "" }] });
  await settle(page, 200);
  await page.click('[data-action="toggle-history"]');
  await page.click('[data-action="delete-contribution"][data-id="a"]'); await settle(page, 200);
  check("a deposit that was withdrawn since stays, with the reason", (await stored(page, "savingsGoals")).g1.contributions.length === 2 && /already withdrawn/.test(await page.textContent("#goalsContainer")));
});

test("the Undo toast waits while a form is open: Save, Photos, Delete, × and the date stay tappable", async () => {
  const check = checks();
  await Promise.all([320, 375, 393, 402, 430].map(async (width) => {
    const { ctx, page, errors } = await app.open({ width, seed: [RM, cat("food", "Food", { budget: 600 }), tx("t1", "food", 12, "expense", "2026-10-30", { note: "lunch" }), tx("t2", "food", 30, "expense", "2026-10-02", { note: "dinner" })] });
    try {
      await view(page, "budget"); await settle(page, 200);
      await page.click('.budget-row[data-category-id="food"]');
      await openRecord(page, "t1");
      check(`${width}px: no keyboard over the form's buttons (nothing focused after a tap)`, await page.evaluate(() => document.activeElement?.tagName !== "INPUT"));
      await page.click("#editTxDeleteBtn"); await yes(page); await settle(page, 300);
      check(`${width}px: Undo is offered over the budget's list`, await shown(page, "#undoToast"));
      await openRecord(page, "t2"); await settle(page, 300); // its window has slid in
      const covered = await page.evaluate(() => ["editTxSaveBtn", "editTxPhotosBtn", "editTxDeleteBtn", "editTxDate", "closeEditModal"].filter((id) => {
        const el = document.getElementById(id), r = el.getBoundingClientRect();
        return !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      }));
      check(`${width}px: nothing covers the next record's form`, covered.length === 0, covered.join());
      await page.click("#closeEditModal"); await settle(page, 200);
      check(`${width}px: × only closes the form`, !(await shown(page, "#editTxModal")) && (await count(page, "transactions")) === 1);
      check(`${width}px: the toast is back`, await shown(page, "#undoToast"));
      await undo(page);
      check(`${width}px: and still brings the record back`, (await count(page, "transactions")) === 2);
      check(`${width}px: no page errors`, errors.length === 0, errors.join(" | "));
    } finally {
      await ctx.close();
    }
  }));
  check.done();
});

app("Undo undoes what the user just did, not what the app did by itself", {
  seed: [RM, cat("c1", "Food"), [U + "recurring/r1", { categoryId: "c1", categoryName: "Food", type: "expense", amount: 1200, note: "rent", dayOfMonth: 31, startISO: "2026-10-31", createdAt: ts("2026-08-01T00:00:00Z") }]],
  init: "window.__OFFLINE = true;",
}, async (page, check) => {
  await page.fill("#txAmount", "1850"); await page.click("#txSubmitBtn"); await settle(page, 200);
  await goOnline(page); await settle(page, 400);
  let all = await stored(page, "transactions");
  check("the rent was added meanwhile", !!all["rec_r1_2026-10"] && Object.keys(all).length === 2);
  check("the toast still belongs to the record just saved", /Saved RM18\.50/.test(await page.textContent("#undoText")), await page.textContent("#undoText"));
  await undo(page);
  all = await stored(page, "transactions");
  check("Undo removes that record and keeps the rent", Object.keys(all).join() === "rec_r1_2026-10", Object.keys(all).join());
  await settle(page, 800);
  check("then the app's own addition can be undone too", /Auto-added 1/.test(await page.textContent("#undoText")) && await shown(page, "#undoToast"));
  await undo(page);
  check("which removes it", (await count(page, "transactions")) === 0);
});

app("Undo stays usable after an Undo that is still waiting for the server", { seed: [RM, cat("c1", "Food"), cat("c2", "Shop"), tx("t1", "c1", 12, "expense", "2026-10-30")] }, async (page, check) => {
  await goOffline(page);
  await view(page, "budget"); await settle(page, 200);
  await editCategory(page, "c2"); await page.click("#deleteCategoryBtn"); await yes(page);
  check("a deleted category closes its windows", !(await shown(page, "#categoryModal")) && !(await shown(page, "#budgetRecordsModal")));
  await undo(page);
  check("the category is back", !!(await stored(page, "categories")).c2);
  await view(page, "records"); await settle(page, 200);
  await deleteRecord(page, "t1"); await undo(page);
  check("and so is a record deleted after it", !!(await stored(page, "transactions")).t1);
  // A record added and deleted before the server ever saw it.
  await view(page, "record"); await page.fill("#txAmount", "500"); await page.click("#txSubmitBtn"); await settle(page, 200);
  const id = Object.keys(await stored(page, "transactions")).find((k) => k !== "t1");
  await view(page, "records"); await settle(page, 200);
  await deleteRecord(page, id); await undo(page);
  await goOnline(page); await settle(page, 200);
  const createdAt = (await stored(page, "transactions"))[id]?.createdAt;
  check("a record restored before it was synced still gets its time", createdAt?.seconds > 0, JSON.stringify(createdAt));
});

app("something just added and then changed: no Undo that would delete it", { seed: [RM, cat("c1", "Food"), tx("t1", "c1", 12, "expense", "2026-10-30")] }, async (page, check) => {
  const add = async (amount) => { await view(page, "record"); await page.fill("#txAmount", amount); await page.click("#txSubmitBtn"); await settle(page, 150); };
  const edit = async (id, note) => { await view(page, "records"); await settle(page, 100); await openRecord(page, id); await page.fill("#editTxNote", note); await page.click("#editTxSaveBtn"); await settle(page, 150); };
  await add("5.00");
  const [id] = Object.entries(await stored(page, "transactions")).find(([, d]) => d.amount === 5);
  await edit("t1", "another one");
  check("another record changed: it is still offered", await shown(page, "#undoToast") && /Saved RM5\.00/.test(await page.textContent("#undoText")));
  await edit(id, "tea");
  check("the same one: not any more", !(await shown(page, "#undoToast")) && (await stored(page, "transactions"))[id].note === "tea");
  await add("6.00");
  const [other] = Object.entries(await stored(page, "transactions")).find(([, d]) => d.amount === 6);
  await view(page, "records"); await openRecord(page, other); await page.click("#editTxSaveBtn"); await settle(page, 150);
  check("opened and saved as it was: nothing changed", await shown(page, "#undoToast"));
  await undo(page);
  check("so it can still be undone", !(other in await stored(page, "transactions")));
  await add("7.00");
  const [third] = Object.entries(await stored(page, "transactions")).find(([, d]) => d.amount === 7);
  await view(page, "records"); await openRecord(page, third); await page.click("#editTxPhotosBtn"); await settle(page, 200);
  await page.setInputFiles("#receiptViewerAddInput", { name: "r.png", mimeType: "image/png", buffer: PNG }); await settle(page, 300);
  await page.click("#closeReceiptViewer"); await page.click("#closeEditModal"); await settle(page, 100);
  check("with a photo by now: not any more, the photo would stay behind", (await stored(page, "transactions"))[third].receiptCount === 1 && !(await shown(page, "#undoToast")));
});

app("a deleted category keeps the name it had last, whatever still adds records to it", {
  seed: [RM, cat("c2", "Car"), tx("t1", "c1", 200, "expense", "2026-08-05", { categoryName: "Food" }), tx("t2", "c1", 50, "expense", "2026-10-30", { categoryName: "Groceries" }), // renamed in between
    [U + "subscriptions/s1", { name: "Veggie box", categoryId: "c1", categoryName: "Food", amount: 40, cycle: "month", nextRenewal: "2026-10-31", status: "active", createdAt: ts("2026-08-01T00:00:00Z") }],
    [U + "recurring/r1", { categoryId: "c1", categoryName: "Food", type: "expense", amount: 12, note: "milk", dayOfMonth: 1, startISO: "2026-10-31", createdAt: ts("2026-10-01T00:00:00Z") }],
    [U + "templates/p1", { categoryId: "c1", categoryName: "Food", type: "expense", amount: 9, note: "eggs", createdAt: ts("2026-10-01T00:00:00Z") }]],
}, async (page, check, { ctx }) => {
  const lists = await page.evaluate(() => ["subsContainer", "recurringContainer", "templateManageList", "dashUpcoming"].map((id) => [id, /Food/.test(document.getElementById(id).textContent)]));
  check("no list has the old name, right after the start", lists.every(([, old]) => !old), JSON.stringify(lists));
  const names = async () => { await view(page, "records"); await settle(page, 100); return page.$$eval("#recordList .rec-text", (els) => els.map((el) => el.firstChild.textContent.trim()).join()); };
  await view(page, "subscriptions"); await page.click('[data-action="pay-sub"]'); await settle(page, 250);
  check("a subscription is paid", (await stored(page, "transactions"))["sub_s1_2026-10-31"]?.categoryName === "Groceries" && (await names()) === "Groceries,Groceries,Groceries", await names());
  await ctx.clock.setFixedTime(new Date("2026-11-01T09:00:00+08:00")); await resume(page); await settle(page, 500);
  check("a rule has run", (await stored(page, "transactions"))["rec_r1_2026-11"]?.categoryName === "Groceries" && (await names()) === "Groceries,Groceries,Groceries,Groceries", await names());
});

app("Add Record: the picked category is deleted on another device: no other takes its place by itself", { seed: [RM, cat("c1", "Food"), cat("c2", "Gifts"), cat("c3", "Car")] }, async (page, check) => {
  const save = async (amount) => { await page.fill("#txAmount", amount); await page.click("#txSubmitBtn"); await settle(page, 200); };
  await pick(page, "#txCategory", "c1"); await save("5.00");
  await pick(page, "#txCategory", "c2"); await page.fill("#txAmount", "60.00");
  await otherDevice(page, "categories/c2", null); await settle(page, 200);
  await page.click("#txSubmitBtn"); await settle(page, 200);
  check("another one is asked for", (await count(page, "transactions")) === 1 && (await page.textContent("#txFormError")) === "Pick a category." && (await page.inputValue("#txAmount")) === "60.00", await page.textContent("#txFormError"));
  await otherDevice(page, "categories/c3", { name: "Bus" }); await settle(page, 200);
  check("still, when the list changes again", (await picked(page, "#txCategory")) === "");
  await pick(page, "#txCategory", "c1"); await page.click("#txSubmitBtn"); await settle(page, 200);
  check("and taken", Object.values(await stored(page, "transactions")).map((d) => `${d.categoryId} ${d.amount}`).join() === "c1 5,c1 60");
});

app("the day picked stays for the next record, not for the next day's; the next one is spending again", { seed: [RM, cat("c1", "Food"), cat("c2", "Salary")] }, async (page, check, { ctx }) => {
  const add = async (amount) => {
    await page.fill("#txAmount", amount); await page.click("#txSubmitBtn"); await settle(page, 150);
    const saved = Object.values(await stored(page, "transactions")).find((d) => d.amount === Number(amount));
    return `${saved?.type} ${saved?.dateISO}`;
  };
  const wait = async (iso) => { await ctx.clock.setFixedTime(new Date(iso)); await resume(page); await settle(page, 200); };
  await pick(page, "#txCategory", "c1"); await page.click("#yesterdayBtn"); await pick(page, "#txType", "revenue");
  check("yesterday's income", (await add("40.00")) === "revenue 2026-10-30");
  check("the toast says the day", /Saved RM40\.00 · Food · Yesterday/.test(await page.textContent("#undoText")), await page.textContent("#undoText"));
  check("in a row: the same day, but spending", (await add("41.00")) === "expense 2026-10-30");
  await wait("2026-10-31T10:05:00+08:00");
  check("back from another app", (await add("42.00")) === "expense 2026-10-30");
  await page.fill("#txNote", "half typed");
  await wait("2026-10-31T11:00:00+08:00");
  check("what is typed keeps its day", (await add("43.00")) === "expense 2026-10-30");
  await wait("2026-10-31T11:11:00+08:00");
  check("later: today", (await page.inputValue("#txDate")) === "2026-10-31" && (await add("44.00")) === "expense 2026-10-31");
  check("which the toast doesn't mention", /Saved RM44\.00 · Food$/.test(await page.textContent("#undoText")), await page.textContent("#undoText"));
  await page.fill("#txDate", "2026-10-12"); await page.dispatchEvent("#txDate", "change");
  await add("45.00");
  check("another day", /· Oct 12$/.test(await page.textContent("#undoText")), await page.textContent("#undoText"));
  await wait("2026-11-03T09:00:00+08:00");
  check("days later", (await add("46.00")) === "expense 2026-11-03");
});

app("a name of nothing but spaces, an amount beyond what the app can handle: every form says so", { seed: [RM, cat("c1", "Food")] }, async (page, check) => {
  for (const [name, kind, form, field, amount, rest] of [
    ["budget", "categories", "#categoryForm", "#categoryName", "#categoryBudget", {}],
    ["goals", "savingsGoals", "#goalForm", "#goalName", "#goalTarget", {}],
    ["targets", "targets", "#targetForm", "#targetText", "", { "#targetAge": "40" }],
    ["debts", "debts", "#debtForm", "#debtPerson", "#debtAmount", {}],
    ["subscriptions", "subscriptions", "#subForm", "#subName", "#subAmount", { "#subRenewal": "2026-11-05" }],
    ["recurring", "recurring", "#recurringForm", "", "#recurringAmount", { "#recurringDay": "1" }],
  ]) {
    const before = await count(page, kind);
    const save = async () => { await page.click(`${form} [type="submit"]`); await settle(page, 100); };
    /** What the browser says to the user is about this field. */
    const about = (f) => page.evaluate((f) => { const el = document.querySelector(f); return document.activeElement === el && !el.validity.valid && el.validationMessage; }, f);
    await addForm(page, name);
    for (const [id, value] of Object.entries({ ...rest, ...(amount && { [amount]: "50" }) })) await page.fill(id, value);
    if (field) {
      await page.fill(field, "   "); await save();
      check(`${name}: the name`, await about(field) && (await page.inputValue(field)) === "", await about(field));
      await page.fill(field, "Fine");
    }
    if (amount) {
      await page.fill(amount, "1000000000"); await save();
      check(`${name}: the amount`, await about(amount), await about(amount));
      await page.fill(amount, "999999999.99");
    }
    check(`${name}: not saved like that`, (await count(page, kind)) === before);
    await save();
    check(`${name}: saved once it is right`, (await count(page, kind)) === before + 1);
  }
});

app("the 'Are you sure?' prompt: nothing behind it can be tapped, and it never answers for something else", {
  seed: [RM, cat("c1", "Food"), tx("t1", "c1", 12, "expense", "2026-10-30"), tx("t2", "c1", 30, "expense", "2026-10-02")],
}, async (page, check) => {
  // Even if the taps came through to what is behind it.
  const del = (id) => page.evaluate((i) => { document.querySelector(`#recordList .rec[data-id="${i}"]`).click(); document.getElementById("editTxDeleteBtn").click(); }, id);
  await view(page, "records"); await settle(page, 200);
  await del("t1"); await settle(page, 300);
  const box = await page.evaluate(() => { const r = document.getElementById("confirmToast").getBoundingClientRect(); return { middle: Math.round(r.top + r.height / 2), backdrop: document.elementFromPoint(20, 820).id }; });
  check("in the middle of the screen, over a backdrop", Math.abs(box.middle - 426) < 3 && box.backdrop === "confirmBackdrop", JSON.stringify(box));
  await page.mouse.click(20, 820); await settle(page, 100);
  check("a tap outside is a no", !(await shown(page, "#confirmToast")) && (await shown(page, "#editTxModal")) && (await count(page, "transactions")) === 2);
  await del("t1"); await del("t2"); await settle(page, 100); await yes(page);
  check("asked twice, a yes deletes only the last one", Object.keys(await stored(page, "transactions")).join() === "t1");
  await del("t1"); await view(page, "dashboard"); await settle(page, 100);
  check("leaving the page drops the question", !(await shown(page, "#confirmToast")) && !(await shown(page, "#editTxModal")) && (await count(page, "transactions")) === 1);
});

app("Escape closes one thing at a time and never empties the form; N and / wait for dialogs to close", {
  width: 1280, seed: [RM, cat("c1", "Food", { budget: 100 }), tx("t1", "c1", 12, "expense", "2026-10-30", { note: "lunch" })],
}, async (page, check) => {
  await page.click("#txAmount"); await page.keyboard.type("1250"); await page.fill("#txNote", "dinner"); await page.keyboard.press("Escape");
  check("Escape leaves the Add Record form alone", (await page.inputValue("#txAmount")) === "12.50" && (await page.inputValue("#txNote")) === "dinner");
  await view(page, "budget"); await settle(page, 200);
  await page.click('.budget-row[data-category-id="c1"]'); await openRecord(page, "t1");
  await page.click("#editTxDeleteBtn"); await settle(page, 100);
  const open = async () => [await shown(page, "#confirmToast"), await shown(page, "#editTxModal"), await shown(page, "#budgetRecordsModal")].map(Number).join("");
  await page.keyboard.press("Escape"); check("Escape: first the question", (await open()) === "011", await open());
  await page.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, isComposing: true })));
  check("Escape in a Chinese keyboard's word list closes nothing", (await open()) === "011", await open());
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("n"); await page.keyboard.press("/"); await settle(page, 200);
  check("N and / do nothing behind a dialog", (await open()) === "011" && await page.evaluate(() => document.body.dataset.view === "budget"));
  await page.keyboard.press("Escape"); check("then the edit form", (await open()) === "001", await open());
  await page.keyboard.press("Escape"); check("then the budget's records", (await open()) === "000", await open());
  await page.keyboard.press("n"); await settle(page, 200);
  check("N opens Add Record again", await page.evaluate(() => document.body.dataset.view === "record"));
});

app("the Enter that picks a word on a Chinese keyboard sends and saves nothing", {
  width: 1280, seed: [RM, cat("c1", "Food"), [U + "targets/g1", { text: "See Japan", age: 40, done: false, createdAt: ts("2026-01-01T00:00:00Z") }]],
}, async (page, check) => {
  // Chrome marks such a key press as composing; Safari only gives it key code 229.
  const pick = (sel, how) => page.evaluate(([s, extra]) => document.querySelector(s).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...extra })), [sel, how]);
  await view(page, "targets"); await settle(page, 200);
  await page.click('[data-action="edit-target"]'); await page.fill("[data-edit-text]", "去日本");
  for (const how of [{ isComposing: true }, { keyCode: 229 }]) await pick("[data-edit-text]", how);
  check("a target being edited stays open", (await page.inputValue("[data-edit-text]")) === "去日本" && (await stored(page, "targets")).g1.text === "See Japan");
  await page.press("[data-edit-text]", "Enter"); await settle(page, 200);
  check("a real Enter saves it", (await stored(page, "targets")).g1.text === "去日本");
  await page.click("#assistantBtn"); await page.fill("#assistantInput", "午饭 12");
  for (const how of [{ isComposing: true }, { keyCode: 229 }]) await pick("#assistantInput", how);
  check("a message to the assistant isn't sent yet", (await page.inputValue("#assistantInput")) === "午饭 12" && (await count(page, "transactions")) === 0);
});

app("amount fields: typed, corrected and pasted amounts", { width: 1280, seed: [RM, cat("c1", "House"), tx("big", "c1", 250000, "expense", "2026-10-30", { note: "deposit" })] }, async (page, check) => {
  const type = async (keys) => { await page.fill("#txAmount", ""); await page.click("#txAmount"); await page.keyboard.type(keys); return page.inputValue("#txAmount"); };
  for (const [keys, want] of [["1550", "15.50"], ["15.5", "15.50"], ["15.", "15.00"], ["10000000", "100000.00"], ["99999999999", "999999999.99"], ["999999999991", "999999999.99"]]) {
    const got = await type(keys);
    check(`"${keys}" → ${want}`, got === want, got);
  }
  await type("1550"); await page.keyboard.press("Backspace");
  check("Backspace takes back the last digit", (await page.inputValue("#txAmount")) === "1.55");
  await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.type("7");
  check("typing over a selected amount starts again", (await page.inputValue("#txAmount")) === "0.07");
  await page.evaluate(() => {
    const clipboardData = new DataTransfer(); clipboardData.setData("text", "RM 1,550.75");
    document.getElementById("txAmount").dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  });
  check("a pasted amount means what it says", (await page.inputValue("#txAmount")) === "1550.75", await page.inputValue("#txAmount"));
  await page.click("#txSubmitBtn"); await settle(page, 200);
  check("and is saved so", Object.values(await stored(page, "transactions")).some((r) => r.amount === 1550.75));
  // Changing only the note of a large record must not touch its amount.
  await view(page, "records"); await settle(page, 200);
  await openRecord(page, "big"); await page.fill("#editTxNote", "house deposit"); await page.click("#editTxSaveBtn"); await settle(page, 200);
  const big = (await stored(page, "transactions")).big;
  check("RM250,000 stays RM250,000", big.amount === 250000 && big.note === "house deposit", JSON.stringify(big));
});

app("editing a record saves what was changed and nothing else", {
  seed: [RM, cat("c1", "Food"), cat("c2", "Shop"),
    tx("t1", "c1", 12, "expense", "2026-10-30", { note: "lunch", tags: ["work"] }),
    tx("t2", "gone", 15, "expense", "2026-10-29", { note: "car wash", categoryName: "Transport" }),
    tx("t3", "c1", 9, "expense", "2026-10-28", { note: "tea" })],
}, async (page, check) => {
  const edit = (id) => openRecord(page, id);
  await view(page, "records"); await settle(page, 200);
  await edit("t1");
  await page.fill("#editTxAmount", "0"); await page.click("#editTxSaveBtn"); await settle(page, 100);
  check("amount 0: says so in the form, which stays open", /greater than 0/.test(await page.textContent("#editTxError")) && await shown(page, "#editTxError"));
  await page.fill("#editTxAmount", "1500");
  await otherDevice(page, "transactions/t1", { note: "lunch with Ali" });
  await page.click("#editTxSaveBtn"); await settle(page, 200);
  const t1 = (await stored(page, "transactions")).t1;
  check("the note changed on another device meanwhile is kept", t1.amount === 15 && t1.note === "lunch with Ali" && t1.tags.join() === "work", JSON.stringify(t1));

  await edit("t2");
  check("a record of a deleted category still shows it", /Transport \(deleted\)/.test(await page.textContent("#editTxCategory .chip:has(:checked)")));
  await page.fill("#editTxNote", "car wash + wax"); await page.click("#editTxSaveBtn"); await settle(page, 200);
  let t2 = (await stored(page, "transactions")).t2;
  check("editing its note doesn't move it to another category", t2.categoryId === "gone" && t2.categoryName === "Transport" && t2.note === "car wash + wax", JSON.stringify(t2));
  await edit("t2"); await pick(page, "#editTxCategory", "c2"); await page.click("#editTxSaveBtn"); await settle(page, 200);
  t2 = (await stored(page, "transactions")).t2;
  check("unless a new one is picked", t2.categoryId === "c2" && t2.categoryName === "Shop", JSON.stringify(t2));

  await edit("t3"); await page.fill("#editTxNote", "milk tea");
  await page.evaluate((p) => { window.__store.delete(p); document.getElementById("editTxSaveBtn").click(); }, U + "transactions/t3"); await settle(page, 200);
  check("saving a record deleted on another device doesn't bring it back", !(await stored(page, "transactions")).t3);
  await edit("t1"); await otherDevice(page, "transactions/t1", null); await settle(page, 200);
  check("a record deleted while its form is open closes the form and says why", !(await shown(page, "#editTxModal")) && /deleted on another device/.test(await page.textContent("#appError")));
});

app("something another device deletes while the question is open: no Undo that would bring back a different one", {
  seed: [RM, cat("c1", "Food"), tx("t1", "c1", 12, "expense", "2026-10-30"), tx("t2", "c1", 15, "expense", "2026-10-29"),
    ...["Ali", "Mei"].map((person, i) => [U + `debts/d${i + 1}`, { person, direction: "i_owe", amount: 20, note: "", dateISO: "2026-10-01", dueDate: "", createdAt: ts("2026-10-01T00:00:00Z") }])],
}, async (page, check) => {
  const ask = async (id) => { await page.click(`[data-id="${id}"] [data-action="delete-debt"], [data-action="delete-debt"][data-id="${id}"]`); await settle(page, 200); };
  await view(page, "debts"); await ask("d1"); await yes(page);
  check("the first is deleted, with Undo", await shown(page, "#undoToast"));
  await settle(page, 400); await ask("d2"); await otherDevice(page, "debts/d2", null); await settle(page, 200); await yes(page);
  check("the second is gone, too: nothing to undo", !(await shown(page, "#undoToast")) && (await count(page, "debts")) === 0, `${await count(page, "debts")}`);
  // A record's form closes by itself, and says why.
  await view(page, "records"); await openRecord(page, "t2"); await page.click("#editTxDeleteBtn"); await settle(page, 200);
  await otherDevice(page, "transactions/t2", null); await settle(page, 200);
  check("a record: the question is withdrawn", !(await shown(page, "#confirmToast")) && !(await shown(page, "#editTxModal")) && /deleted on another device/.test(await page.textContent("#appError")), await page.textContent("#appError"));
});

app("the edit form follows the categories: one added or deleted on another device meanwhile", {
  seed: [RM, cat("c1", "Food"), cat("c2", "Car"), cat("c3", "Pets"), tx("t1", "c1", 12, "expense", "2026-10-30", { categoryName: "Food" })],
}, async (page, check) => {
  const chips = () => page.$$eval("#editTxCategory label", (all) => all.map((l) => l.innerText.trim() + (l.querySelector("input").checked ? "*" : "")).join());
  const save = async () => { await page.click("#editTxSaveBtn"); await settle(page, 150); };
  await view(page, "records"); await openRecord(page, "t1"); await pick(page, "#editTxCategory", "c2");
  await otherDevice(page, "categories/c2", null); await settle(page, 200);
  check("the one picked is gone", (await chips()) === "Food,Pets", await chips());
  await save();
  check("another one is asked for", (await page.textContent("#editTxError")) === "Pick a category." && (await stored(page, "transactions")).t1.categoryId === "c1");
  await otherDevice(page, "categories/c4", { name: "Fun", budget: 0, budgetPeriod: "month", createdAt: ts("2026-10-31T01:00:00Z") }); await settle(page, 200);
  check("a new one can be picked", (await chips()) === "Food,Pets,Fun", await chips());
  await pick(page, "#editTxCategory", "c3"); await save();
  const { t1 } = await stored(page, "transactions");
  check("saved under the right name", t1.categoryId === "c3" && t1.categoryName === "Pets", `${t1.categoryId} ${t1.categoryName}`);
  await openRecord(page, "t1"); await otherDevice(page, "categories/c3", null); await settle(page, 200);
  check("the one it is in stays, also when it is deleted", (await chips()) === "Pets (deleted)*,Food,Fun", await chips());
  await page.fill("#editTxNote", "cat food"); await save();
  check("so the rest can be changed", (await stored(page, "transactions")).t1.note === "cat food" && (await stored(page, "transactions")).t1.categoryId === "c3");
});

app("dates: only days the app can handle", { width: 1280, seed: [RM, cat("c1", "Food")] }, async (page, check) => {
  await page.fill("#txAmount", "500");
  await page.evaluate(() => { document.getElementById("txDate").value = "20226-10-31"; });
  await page.click("#txSubmitBtn"); await settle(page, 100);
  check("a five-digit year isn't saved", (await count(page, "transactions")) === 0 && /Pick a date/.test(await page.textContent("#txFormError")), await page.textContent("#txFormError"));
  await page.fill("#txDate", "2026-10-30"); await page.click("#txSubmitBtn"); await settle(page, 100);
  check("a normal one is", Object.values(await stored(page, "transactions"))[0]?.dateISO === "2026-10-30");
});

app("templates: a double tap records once; a deleted category is asked for", {
  seed: [RM, cat("c1", "Rental"), cat("c2", "Food"),
    [U + "templates/tp1", { label: "Coffee", categoryId: "c2", categoryName: "Food", type: "expense", amount: 5, note: "coffee", createdAt: ts("2026-09-01T00:00:00Z") }],
    [U + "templates/tp2", { label: "Car wash", categoryId: "gone", categoryName: "Transport", type: "expense", amount: 15, note: "car wash", createdAt: ts("2026-09-02T00:00:00Z") }]],
}, async (page, check) => {
  await page.dblclick('.template-chip[data-id="tp1"]'); await settle(page, 900);
  check("a double tap records once", (await count(page, "transactions")) === 1);
  await page.click('.template-chip[data-id="tp1"]'); await settle(page, 200);
  check("a second coffee later is recorded", (await count(page, "transactions")) === 2);
  await page.click('.template-chip[data-id="tp2"]'); await settle(page, 200);
  check("a template of a deleted category records nothing and asks for one", (await count(page, "transactions")) === 2 && (await picked(page, "#txCategory")) === "" && /category was deleted/.test(await page.textContent("#txFormError")), await picked(page, "#txCategory"));
  await page.click("#txSubmitBtn"); await settle(page, 100);
  check("nor does Record, until one is picked", (await count(page, "transactions")) === 2);
  await pick(page, "#txCategory", "c1"); await page.click("#txSubmitBtn"); await settle(page, 200);
  check("then it is saved", Object.values(await stored(page, "transactions")).some((r) => r.note === "car wash" && r.amount === 15 && r.categoryId === "c1"));

  await goOffline(page);
  await pick(page, "#txCategory", "c2"); await page.fill("#txNote", "tea");
  await page.dblclick("#saveTemplateBtn"); await settle(page, 200);
  check("Save as Template: one template, with Undo", (await count(page, "templates")) === 3 && /Template saved/.test(await page.textContent("#undoText")) && !(await page.isDisabled("#saveTemplateBtn")));
  await undo(page);
  check("Undo removes it", (await count(page, "templates")) === 2);
  await view(page, "settings"); await settle(page, 200);
  await page.click('[data-action="delete-template"][data-id="tp1"]'); await yes(page);
  check("deleting one asks first", (await count(page, "templates")) === 1);
  await undo(page);
  check("and can be undone", (await stored(page, "templates")).tp1?.label === "Coffee");
});

app("recurring: the form's categories follow along; a twin rule records too; 'Run now' answers next to the button", {
  now: "2026-10-15T10:00:00+08:00",
  seed: [RM, cat("c1", "Phone"), [U + "recurring/a", { categoryId: "c1", categoryName: "Phone", type: "expense", amount: 38, note: "", dayOfMonth: 15, startISO: "2026-10-01", createdAt: ts("2026-10-01T00:00:00Z") }]],
}, async (page, check) => {
  await view(page, "recurring"); await settle(page, 300);
  check("line A is recorded", !!(await stored(page, "transactions"))["rec_a_2026-10"]);
  await addForm(page, "recurring"); await page.fill("#recurringAmount", "38"); await page.fill("#recurringDay", "15");
  await page.click("#recurringSubmitBtn"); await settle(page, 500);
  check("line B, the same amount on the same day, is recorded as well", (await count(page, "transactions")) === 2, JSON.stringify(Object.keys(await stored(page, "transactions"))));

  await otherDevice(page, "categories/c2", { name: "Insurance", budget: 0, budgetPeriod: "month", createdAt: ts("2026-10-15T00:00:00Z") });
  await otherDevice(page, "categories/c1", { name: "Mobile" }); await settle(page, 200);
  const names = () => page.evaluate(() => [...document.getElementById("recurringCategory").options].map((o) => o.textContent).join());
  check("a new category is in the list, a renamed one has its new name", (await names()) === "Mobile,Insurance", await names());
  check("the rules show the new name too", /Mobile/.test(await page.textContent("#recurringContainer")));

  await page.click("#runRecurringBtn"); await settle(page, 300);
  const status = await page.evaluate(() => { const r = document.getElementById("recurringStatus").getBoundingClientRect(); return { text: document.getElementById("recurringStatus").textContent, visible: r.top > 0 && r.bottom < innerHeight, error: !document.getElementById("appError").hidden }; });
  check("nothing due: says so next to the button, in sight", /recorded up to today/.test(status.text) && status.visible && !status.error, JSON.stringify(status));
  await goOffline(page); await otherDevice(page, "recurring/a", { lastPostedMonth: "2026-08" }); await settle(page, 200);
  await page.click("#runRecurringBtn"); await settle(page, 300);
  check("offline: says why it can't", /unavailable/.test(await page.textContent("#recurringStatus")) && !(await page.isDisabled("#runRecurringBtn")), await page.textContent("#recurringStatus"));
  await view(page, "record"); await view(page, "recurring");
  check("the message is gone when coming back", (await page.textContent("#recurringStatus")) === "");

  await page.click('[data-action="delete-recurring"][data-id="a"]'); await yes(page);
  check("deleting a rule asks first", !(await stored(page, "recurring")).a);
  await undo(page);
  check("Undo brings it back with the month it was recorded for", (await stored(page, "recurring")).a?.lastPostedMonth === "2026-08");
});

app("recurring: a rule that can't be recorded doesn't keep the others from theirs", {
  now: "2026-10-15T10:00:00+08:00",
  seed: [RM, cat("c1", "Phone"), ...[["zero", { amount: 0 }], ["words", { amount: "a lot" }], ["refused", {}], ["long", { note: "n".repeat(600) }], ["good", {}]].map(([id, odd], i) =>
    [U + `recurring/${id}`, { categoryId: "c1", categoryName: "Phone", type: "expense", amount: 38 + i, note: "", dayOfMonth: 15, startISO: "2026-10-01", createdAt: ts(`2026-10-0${i + 1}T00:00:00Z`), ...odd }])],
  init: `window.__DENIED = ["users/u1/transactions/rec_refused_2026-10"];`,
}, async (page, check) => {
  await view(page, "recurring"); await settle(page, 300);
  const records = await stored(page, "transactions");
  check("those that can be are", Object.keys(records).sort().join() === "rec_good_2026-10,rec_long_2026-10" && records["rec_long_2026-10"].note.length === 500, Object.keys(records).join());
  check("it says how many", /Auto-added 2/.test(await page.textContent("#undoText")), await page.textContent("#undoText"));
  await page.click("#runRecurringBtn"); await settle(page, 300);
  check("'Run now' says that one was refused", /Permission denied/.test(await page.textContent("#recurringStatus")), await page.textContent("#recurringStatus"));
});

app("subscriptions and debts: every tap can be taken back", {
  seed: [RM, cat("c1", "Bills"),
    [U + "subscriptions/s1", { name: "Netflix", categoryId: "c1", categoryName: "Bills", amount: 55, cycle: "month", nextRenewal: "2026-10-31", status: "active", createdAt: ts("2026-01-01T00:00:00Z") }],
    [U + "subscriptions/s2", { name: "Gym", categoryId: "c1", categoryName: "Bills", amount: 90, cycle: "month", nextRenewal: "2026-11-01", status: "active", createdAt: ts("2026-01-02T00:00:00Z") }],
    [U + "subscriptions/s3", { name: "Old", categoryId: "c1", categoryName: "Bills", amount: 10, cycle: "month", nextRenewal: "2026-03-31", renewalDay: 31, status: "cancelled", cancelledAt: ts("2026-04-01T00:00:00Z"), createdAt: ts("2026-01-03T00:00:00Z") }],
    [U + "debts/d1", { person: "Ali", direction: "owed_to_me", amount: 500, note: "", dueDate: "", status: "outstanding", createdAt: ts("2026-01-01T00:00:00Z") }]],
}, async (page, check, { ctx }) => {
  const sub = async (id) => (await stored(page, "subscriptions"))[id];
  await view(page, "subscriptions"); await settle(page, 200);
  await page.click('[data-action="pay-sub"][data-id="s1"]'); await settle(page, 200);
  check("Pay & Record: an expense, and the next renewal", (await count(page, "transactions")) === 1 && (await sub("s1")).nextRenewal === "2026-11-30", JSON.stringify(await sub("s1")));
  await undo(page);
  const s1 = await sub("s1");
  check("Undo: no expense, and due again", (await count(page, "transactions")) === 0 && s1.nextRenewal === "2026-10-31" && !("lastPaidISO" in s1) && !("renewalDay" in s1), JSON.stringify(s1));
  await page.click('[data-action="cancel-sub"][data-id="s1"]'); await settle(page, 200);
  check("cancelled", (await sub("s1")).status === "cancelled");
  await undo(page);
  check("Undo: active again", (await sub("s1")).status === "active" && !("cancelledAt" in (await sub("s1"))));
  await page.check("#subShowCancelled"); await settle(page, 100);
  await page.click('[data-action="reactivate-sub"][data-id="s3"]'); await settle(page, 200);
  check("Reactivate: from the next renewal on, nothing overdue", (await sub("s3")).status === "active" && (await sub("s3")).nextRenewal === "2026-10-31", JSON.stringify(await sub("s3")));
  await page.click('[data-action="delete-sub"][data-id="s3"]'); await yes(page);
  check("Delete asks first", !(await sub("s3")));
  await undo(page);
  check("and can be undone", (await sub("s3"))?.name === "Old");
  await ctx.clock.setFixedTime(new Date("2026-11-01T09:00:00+08:00")); await resume(page); await settle(page, 200);
  const gym = await page.evaluate(() => { const b = document.querySelector('[data-action="pay-sub"][data-id="s2"]'); return { text: b.closest(".debt-card").textContent, off: b.disabled }; });
  check("on the renewal day the open list says so and can be paid", /Renews today/.test(gym.text) && !gym.off, JSON.stringify(gym));

  await view(page, "debts"); await settle(page, 200);
  await page.click('[data-action="settle-debt"]'); await settle(page, 200);
  const debt = async () => (await stored(page, "debts")).d1;
  check("Mark paid", (await debt()).status === "settled");
  await undo(page);
  check("Undo: still owed", (await debt()).status === "outstanding" && !("settledAt" in (await debt())));
  await page.click('[data-action="settle-debt"]'); await page.check("#debtShowSettled"); await settle(page, 200);
  await page.click('[data-action="reopen-debt"]'); await settle(page, 200);
  check("Mark unpaid, any time later", (await debt()).status === "outstanding");
  await page.click('[data-action="delete-debt"]'); await yes(page);
  check("Delete asks first", !(await debt()));
  await undo(page);
  check("and can be undone, in its old place", (await debt())?.createdAt?.seconds === Date.parse("2026-01-01T00:00:00Z") / 1000);
});

app("a life goal changed on two phones keeps both changes", { seed: [RM, [U + "targets/g1", { text: "See Japan", age: 40, done: false, createdAt: ts("2026-01-01T00:00:00Z") }]] }, async (page, check) => {
  const goal = async () => { const { text, age, done } = (await stored(page, "targets")).g1; return `${text} ${age} ${done}`; };
  await view(page, "targets"); await page.click('[data-action="edit-target"]'); await page.fill("[data-edit-age]", "45");
  await otherDevice(page, "targets/g1", { text: "See Hokkaido", done: true }); await settle(page, 200);
  await page.press("[data-edit-age]", "Enter"); await settle(page, 200);
  check("theirs and ours", (await goal()) === "See Hokkaido 45 true", await goal());
  check("on the screen, too", /See Hokkaido/.test(await page.textContent("#targetsContainer")), await page.textContent("#targetsContainer"));
});

app("categories: a form saved offline closes; one still in use says so when deleted; one deleted elsewhere stays deleted", {
  seed: [RM, cat("c1", "Bills", { budget: 100, monthlyBudgets: { "2026-08": 80, "2026-10": 100 } }), cat("c2", "Fun"), tx("t1", "c1", 5, "expense", "2026-10-05", { categoryName: "Bills" }),
    [U + "subscriptions/s1", { name: "Netflix", categoryId: "c1", categoryName: "Bills", amount: 55, cycle: "month", nextRenewal: "2026-11-20", status: "active", createdAt: ts("2026-01-01T00:00:00Z") }]],
}, async (page, check) => {
  const edit = (id) => editCategory(page, id);
  await goOffline(page); await view(page, "budget"); await settle(page, 200);
  await edit("c1"); await page.fill("#categoryName", "Monthly bills"); await page.fill("#categoryBudget", "120");
  await page.click("#categorySubmitBtn"); await settle(page, 200);
  const c1 = (await stored(page, "categories")).c1;
  check("saved", c1.name === "Monthly bills" && JSON.stringify(c1.monthlyBudgets) === '{"2026-08":80,"2026-10":120}', JSON.stringify(c1));
  check("the form is gone; the window below it has the new name and amount", !(await shown(page, "#categoryModal")) && (await page.textContent("#budgetRecordsTitle")) === "Monthly bills" && /RM120\.00/.test(await page.textContent("#budgetRecordsSummary")));
  await page.click("#closeBudgetRecordsModal");
  await edit("c2");
  check("a category without a limit opens with 0, so it can be renamed", (await page.inputValue("#categoryBudget")) === "0");
  await page.fill("#categoryName", "Leisure"); await page.click("#categorySubmitBtn"); await settle(page, 200);
  check("and is renamed", (await stored(page, "categories")).c2.name === "Leisure");
  await page.click("#closeBudgetRecordsModal");
  await goOnline(page); await settle(page, 200);
  await edit("c1"); await page.fill("#categoryBudget", "130"); await otherDevice(page, "categories/c1", { name: "Rent" }); await page.click("#categorySubmitBtn"); await settle(page, 200);
  check("renamed elsewhere while the amount is changed", (await stored(page, "categories")).c1.name === "Rent");
  await page.click("#closeBudgetRecordsModal");
  await edit("c1"); await page.fill("#categoryName", "Monthly bills"); await otherDevice(page, "categories/c1", { monthlyBudgets: { "2026-10": 140 } }); await page.click("#categorySubmitBtn"); await settle(page, 200);
  const both = (await stored(page, "categories")).c1;
  check("only what was changed is saved: a name and an amount from two phones are both kept", both.name === "Monthly bills" && both.monthlyBudgets["2026-10"] === 140, JSON.stringify(both));
  await page.click("#closeBudgetRecordsModal");
  await edit("c2"); await otherDevice(page, "categories/c2", null); await settle(page, 200);
  check("deleted elsewhere while being edited: the form closes, and the window below it", !(await shown(page, "#categoryModal")) && !(await shown(page, "#budgetRecordsModal")));
  await addForm(page, "budget");
  check("the next one is for a new category", (await page.textContent("#categoryModalTitle")) === "Add category" && (await page.inputValue("#categoryName")) === "" && !(await shown(page, "#deleteCategoryBtn")));
  await page.click("#closeCategoryModal");
  await view(page, "records"); await settle(page, 200);
  check("records show the category's new name", /Monthly bills/.test(await page.textContent("#recordList")));
  await view(page, "budget"); await settle(page, 200);
  await edit("c1"); await page.click("#deleteCategoryBtn"); await settle(page, 100);
  check("the question names what still uses it", /Netflix still use it/.test(await page.textContent("#confirmText")), await page.textContent("#confirmText"));
});

app("photos: each on its own record, counted right, offline too", {
  seed: [RM, cat("c1", "Food"), tx("x", "c1", 12, "expense", "2026-10-30", { receiptCount: 2 }), tx("y", "c1", 30, "expense", "2026-10-02", { receiptCount: 5 }),
    [U + "transactions/x/receipts/p1", { dataUrl: "data:image/png;base64,AAAA", createdAt: ts("2026-10-30T04:00:01Z") }],
    [U + "transactions/x/receipts/p2", { dataUrl: "data:image/png;base64,BBBB", createdAt: ts("2026-10-30T04:00:02Z") }],
    [U + "transactions/y/receipts/q1", { dataUrl: "data:image/png;base64,CCCC", createdAt: ts("2026-10-30T04:00:03Z") }]],
}, async (page, check) => {
  const photos = async (id) => (await storeKeys(page)).filter((k) => k.startsWith(`${U}transactions/${id}/receipts/`)).length;
  const counted = async (id) => (await stored(page, "transactions"))[id]?.receiptCount;
  const open = async (id) => { await openRecord(page, id); await page.click("#editTxPhotosBtn"); await settle(page, 250); };
  const close = async () => { await page.click("#closeReceiptViewer"); await page.click("#closeEditModal"); };
  const status = () => page.textContent("#receiptViewerStatus");
  const files = (n) => Array.from({ length: n }, (_, i) => ({ name: `r${i}.png`, mimeType: "image/png", buffer: PNG }));

  await view(page, "records"); await settle(page, 200);
  await open("y");
  check("a wrong count from an earlier version is put right", (await status()) === "1 photo" && (await counted("y")) === 1, `${await status()} ${await counted("y")}`);
  check("on the form's button too", (await page.textContent("#editTxPhotoCount")) === "1", await page.textContent("#editTxPhotoCount"));
  await close();

  // Closed at once, then another record's photos opened: they still belong to the first.
  await open("x");
  await page.setInputFiles("#receiptViewerAddInput", files(2));
  await page.evaluate(() => { for (const at of ["#closeReceiptViewer", "#closeEditModal", '#recordList .rec[data-id="y"]', "#editTxPhotosBtn"]) document.querySelector(at).click(); });
  await settle(page, 500);
  check("photos added to X stay with X", (await photos("x")) === 4 && (await photos("y")) === 1 && (await counted("x")) === 4 && (await counted("y")) === 1, `${await photos("x")} ${await photos("y")}`);
  check("and Y's dialog shows Y's photo", (await page.locator("#receiptViewerGrid img").count()) === 1);
  await close();

  await open("x");
  const del = page.locator('#receiptViewerGrid [data-action="delete-receipt"]').first();
  const round = await del.evaluate((b) => { const r = b.getBoundingClientRect(); return Math.round(r.width) === Math.round(r.height); });
  check("the × on a photo is a small circle, not stretched over it", round);
  await del.click(); await settle(page, 200);
  check("× asks first", await shown(page, "#confirmToast") && (await photos("x")) === 4);
  await yes(page);
  check("one photo less, on the paperclip too", (await photos("x")) === 3 && (await counted("x")) === 3 && (await status()) === "3 photos", await status());

  await goOffline(page); await settle(page, 100);
  await page.setInputFiles("#receiptViewerAddInput", files(9)); await settle(page, 600);
  check("offline: photos show at once", (await status()) === "12 photos" && (await counted("x")) === 12, `${await status()} ${await counted("x")}`);
  await page.setInputFiles("#receiptViewerAddInput", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("no picture") }); await settle(page, 300);
  check("a file that isn't a photo: says so", /couldn't be read/.test(await status()), await status());
  await page.keyboard.press("Escape");
  check("Escape closes the dialog, back to the record", !(await shown(page, "#receiptViewerModal")) && await shown(page, "#editTxModal"));
  await page.keyboard.press("Escape");
  await page.evaluate((p) => { Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false }); window.__store.delete(p); }, U + "transactions/y/receipts/q1");
  await open("y");
  check("offline, photos that aren't on this device are not 'no photos yet'", /offline/.test(await status()) && !/No photos yet/.test(await page.textContent("#receiptViewerGrid")), await status());
});

app("photos picked for a new record are saved with it, even when Record is tapped at once", {
  seed: [RM, cat("c1", "Food")], init: SLOW_PHOTOS,
}, async (page, check) => {
  const files = (n) => Array.from({ length: n }, (_, i) => ({ name: `r${i}.png`, mimeType: "image/png", buffer: PNG }));
  const photosOf = async () => {
    const keys = await storeKeys(page), records = await stored(page, "transactions");
    return Object.entries(records).map(([id, r]) => `${r.note}:${keys.filter((k) => k.startsWith(`${U}transactions/${id}/receipts/`)).length}/${r.receiptCount}`).sort().join(" ");
  };
  await page.click("#txMore > summary");
  await page.setInputFiles("#txReceiptInput", files(2));
  check("a place for each photo right away", (await page.locator("#txReceiptPreview .receipt-thumb").count()) === 2);
  await page.fill("#txAmount", "1250"); await page.fill("#txNote", "lunch"); await page.click("#txSubmitBtn"); await settle(page, 100);
  check("the record is saved without waiting", (await count(page, "transactions")) === 1);
  await page.fill("#txAmount", "300"); await page.fill("#txNote", "parking"); await page.click("#txSubmitBtn");
  await settle(page, 1400);
  check("the photos follow to the right record", (await photosOf()) === "lunch:2/2 parking:0/0", await photosOf());

  await page.click("#txMore > summary");
  await page.setInputFiles("#txReceiptInput", files(1)); await settle(page, 700);
  const picker = page.waitForEvent("filechooser", { timeout: 700 }).then(() => true, () => false);
  await page.click("#txReceiptPreview img");
  check("tapping a picked photo shows it, not the photo picker", await shown(page, "#receiptLightbox") && !(await picker));
  await page.keyboard.press("Escape");
  await page.fill("#txAmount", "700"); await page.fill("#txNote", "dinner"); await page.click("#txSubmitBtn"); await settle(page, 300);
  check("a photo that is ready goes with its record", /dinner:1\/1/.test(await photosOf()), await photosOf());
  await undo(page);
  check("Undo takes the photo with it", (await photosOf()) === "lunch:2/2 parking:0/0" && !(await storeKeys(page)).some((k) => /receipts/.test(k) && !k.includes("receipts/000") && !k.includes("receipts/001")), await photosOf());
});

const photo = { name: "receipt.png", mimeType: "image/png", buffer: PNG };
const inForm = (page) => page.evaluate(() => [...["txCategory", "txType", "txAmount", "txNote", "txTags", "txDate"].map((id) => document.getElementById(id).value), document.querySelectorAll("#txReceiptPreview img").length].join("|"));
const kept = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("accountBook.draft")).join());

app("Add Record: what isn't recorded yet is still in the form when the phone closed the app meanwhile", {
  seed: [RM, cat("c1", "Food"), cat("c2", "Car"), [U + "templates/m1", { label: "Lunch", categoryId: "c1", categoryName: "Food", type: "expense", amount: 0, note: "noodles", createdAt: ts("2026-09-01T00:00:00Z") }]],
  // The categories can take a while, and the phone may close the app before they are here.
  init: () => { if (sessionStorage.getItem("slow")) window.__HELD = ["users/u1/categories"]; },
}, async (page, check, { ctx }) => {
  await pick(page, "#txCategory", "c2"); await pick(page, "#txType", "revenue");
  await page.locator("#txAmount").pressSequentially("4250"); await page.fill("#txNote", "petrol 95");
  await page.click("#txMore > summary"); await page.fill("#txTags", "work, car");
  await page.setInputFiles("#txReceiptInput", [photo, photo]); await settle(page, 300);
  await reopen(page);
  check("everything is back, the photos too, and in sight", (await inForm(page)) === "c2|revenue|42.50|petrol 95|work, car|2026-10-31|2" && await shown(page, "#txReceiptPreview img"), await inForm(page));

  await page.evaluate(() => sessionStorage.setItem("slow", "1"));
  await reopen(page); await reopen(page);
  await page.evaluate(() => { sessionStorage.removeItem("slow"); window.__arrive(); }); await settle(page, 200);
  check("also when the categories came late", (await inForm(page)) === "c2|revenue|42.50|petrol 95|work, car|2026-10-31|2", await inForm(page));

  await ctx.clock.setFixedTime(new Date("2026-11-01T08:00:00+08:00")); await reopen(page);
  check("the next morning it is dated that day, as in an app left open", (await inForm(page)).split("|")[5] === "2026-11-01", await inForm(page));
  await page.fill("#txDate", "2026-10-20"); await page.click('[data-action="remove-pending"][data-idx="0"]'); await reopen(page);
  check("but a day that was picked stays; a photo removed stays away", (await inForm(page)) === "c2|revenue|42.50|petrol 95|work, car|2026-10-20|1", await inForm(page));
  await page.locator("#txAmount").press("End"); await page.keyboard.type("0");
  check("the amount goes on where it stopped", (await page.inputValue("#txAmount")) === "425.00", await page.inputValue("#txAmount"));

  await page.click("#txSubmitBtn"); await settle(page, 300);
  const [[id, saved]] = Object.entries(await stored(page, "transactions"));
  check("recorded with its photo", saved.amount === 425 && saved.type === "revenue" && saved.categoryId === "c2" && saved.dateISO === "2026-10-20" && saved.receiptCount === 1 && (await storeKeys(page)).filter((k) => k.startsWith(`${U}transactions/${id}/receipts/`)).length === 1, JSON.stringify(saved));
  check("nothing of it is kept", (await kept(page)) === "", await kept(page));
  await reopen(page);
  check("the form is empty the next time, on today", (await inForm(page)) === "c2|expense|||" + "|2026-11-01|0", await inForm(page));

  await page.click('[data-action="apply-template"]'); await reopen(page);
  check("what a template filled in is kept, too", (await inForm(page)) === "c1|expense||noodles||2026-11-01|0", await inForm(page));
  await page.fill("#txNote", ""); await pick(page, "#txCategory", "c1"); await page.fill("#txDate", "2026-10-02"); await reopen(page);
  check("emptied by hand, it starts afresh", (await inForm(page)) === "c2|expense|||" + "|2026-11-01|0", await inForm(page));
});

app("Add Record: with two tabs open, only one of them has the unfinished record", { width: 1280, seed: [RM, cat("c1", "Food")] }, async (page, check, { ctx }) => {
  await page.fill("#txNote", "lunch");
  const second = await ctx.newPage();
  await second.goto(page.url(), { waitUntil: "domcontentloaded" }); await signedIn(second);
  check("the second starts empty, so nothing is added twice", (await second.inputValue("#txNote")) === "", await second.inputValue("#txNote"));
  await second.fill("#txNote", "dinner"); await second.fill("#txAmount", "9"); await second.keyboard.press("Enter"); await settle(second, 200);
  await reopen(page);
  check("the first still has it", (await page.inputValue("#txNote")) === "lunch", await page.inputValue("#txNote"));
  await second.close(); await page.close();
  const next = await ctx.newPage();
  await next.goto(page.url(), { waitUntil: "domcontentloaded" }); await signedIn(next);
  check("and so has the app when it is opened again", (await next.inputValue("#txNote")) === "lunch", await next.inputValue("#txNote"));
});

app("Add Record: big photos that wait leave room for what else the browser has to remember", { seed: [RM, cat("c1", "Food")] }, async (page, check) => {
  const noise = Buffer.from(await page.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 1000, height: 1000 }), g = c.getContext("2d"), d = g.createImageData(1000, 1000);
    for (let i = 0, x = 1; i < d.data.length; i++) { x = (x * 1103515245 + 12345) % 2147483648; d.data[i] = i % 4 === 3 ? 255 : (x >> 16) & 255; }
    g.putImageData(d, 0, 0); return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  }), "base64");
  await page.setInputFiles("#txReceiptInput", Array.from({ length: 6 }, (_, i) => ({ name: `big${i}.jpg`, mimeType: "image/jpeg", buffer: noise })));
  await page.waitForFunction(() => document.querySelectorAll("#txReceiptPreview img").length === 6);
  await page.fill("#txNote", "six photos");
  const used = await page.evaluate(() => Object.entries(localStorage).reduce((n, [k, v]) => n + k.length + v.length, 0));
  check("at most 1.5 million characters", used > 400000 && used < 1510000, String(used));
  await reopen(page);
  const [, , , note, , , photos] = (await inForm(page)).split("|");
  check("as many as fit are back", note === "six photos" && Number(photos) >= 1 && Number(photos) < 6, `${note} ${photos}`);
});

app("scan: a camera that starts after the dialog was closed is switched off", {
  seed: [RM, cat("c1", "Food")],
  init: `window.__cams = []; Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: () => new Promise((resolve) => setTimeout(() => {
    const canvas = document.createElement("canvas"); canvas.getContext("2d"); const stream = canvas.captureStream(); window.__cams.push(stream); resolve(stream); }, 300)) } });`,
}, async (page, check) => {
  const live = () => page.evaluate(() => window.__cams.map((s) => s.getTracks()[0].readyState).join());
  await page.click("#scanReceiptBtn"); await page.click("#receiptCameraBtn"); await page.click("#closeReceiptModal"); await settle(page, 500);
  check("closed while starting", (await live()) === "ended", await live());
  await page.click("#scanReceiptBtn"); await page.click("#receiptCameraBtn"); await page.click("#receiptCameraBtn"); await settle(page, 700);
  check("tapped twice: one camera runs", (await live()) === "ended,ended,live", await live());
  await page.click("#closeReceiptModal");
  check("and stops with the dialog", (await live()) === "ended,ended,ended", await live());
});

app("what is deleted leaves a note, so that a phone that sends it again doesn't bring it back", {
  seed: [RM, cat("c1", "Food"), tx("t1", "c1", 12, "expense", "2026-10-30"),
    [U + "transactions/t1/receipts/p1", { dataUrl: "data:image/png;base64,AAAA", createdAt: ts("2026-10-30T04:00:01Z") }]],
}, async (page, check) => {
  const notes = async () => Object.entries(await stored(page, "deleted")).map(([id, note]) => `${id}:${Object.keys(note)}`).join(" ");
  await view(page, "records"); await settle(page, 100);
  await deleteRecord(page, "t1");
  check("a record: its id and when", (await count(page, "transactions")) === 0 && (await notes()) === "t1:at", await notes());
  await undo(page);
  check("Undo: the record, and no note", (await count(page, "transactions")) === 1 && (await notes()) === "", await notes());

  await openRecord(page, "t1"); await page.click("#editTxPhotosBtn"); await settle(page, 250);
  await page.locator('#receiptViewerGrid [data-action="delete-receipt"]').click(); await yes(page);
  check("a photo", (await notes()) === "p1:at", await notes());
  await page.keyboard.press("Escape");

  await view(page, "record"); await page.fill("#txAmount", "500"); await page.setInputFiles("#txReceiptInput", photo); await settle(page, 200);
  await page.click("#txSubmitBtn"); await settle(page, 200); await undo(page);
  check("a new record taken back with Undo, and its photo", (await count(page, "transactions")) === 1 && (await notes()).split(" ").length === 3, await notes());
});

app("a new item that Firebase sent twice: the server refuses the second one, and nobody needs to hear of it", { seed: [RM, cat("c1", "Food"), tx("t1", "c1", 12, "expense", "2026-10-30")] }, async (page, check) => {
  const said = () => page.evaluate(() => { const el = document.getElementById("appError"); return el.hidden ? "" : el.textContent.trim(); });
  await page.evaluate(() => { window.__SENT_TWICE = true; });
  await page.fill("#txAmount", "500"); await page.setInputFiles("#txReceiptInput", photo); await settle(page, 200);
  await page.click("#txSubmitBtn"); await settle(page, 300);
  check("a record with a photo", (await count(page, "transactions")) === 2 && (await said()) === "", await said());
  await addForm(page, "targets"); await page.fill("#targetText", "See Japan"); await page.fill("#targetAge", "40"); await page.click('#targetForm [type="submit"]'); await settle(page, 200);
  check("a target", (await count(page, "targets")) === 1 && (await said()) === "", await said());

  // Deleted on another device before the second one: only its note is left.
  await page.evaluate(() => { const real = window.__store.set; window.__store.set = function (path, data) { real.call(this, path, data); if (/\/transactions\/auto\w+$/.test(path)) setTimeout(() => { this.delete(path); real.call(this, path.replace("transactions", "deleted"), { at: 1 }); }, 0); return this; }; });
  await view(page, "record"); await page.fill("#txAmount", "700"); await page.click("#txSubmitBtn"); await settle(page, 300);
  check("one that was deleted elsewhere since", (await said()) === "", await said());

  await page.evaluate(() => { window.__REFUSE = "permission-denied"; });
  await view(page, "records"); await openRecord(page, "t1"); await page.fill("#editTxNote", "x"); await page.click("#editTxModal [type=submit]"); await settle(page, 200);
  check("a change that is refused is still reported", /Permission denied/.test(await said()), await said());
});

app("a write the server refuses is reported, in sight, until closed", { seed: [RM, cat("c1", "Food")] }, async (page, check) => {
  await page.evaluate(() => { window.__REFUSE = "permission-denied"; });
  await page.fill("#txAmount", "500"); await page.click("#txSubmitBtn"); await settle(page, 200);
  await page.evaluate(() => window.scrollTo(0, 400)); await settle(page, 100);
  const bar = await page.evaluate(() => { const r = document.getElementById("appError").getBoundingClientRect(); return { text: document.getElementById("appError").textContent, seen: r.top >= 60 && r.bottom < 400 }; });
  check("the message stays in sight while scrolling", /Permission denied/.test(bar.text) && bar.seen, JSON.stringify(bar));
  await page.click("#closeAppError");
  check("× closes it", !(await shown(page, "#appError")));

  // The records of a budget are in a window, which stays open when one of them was changed.
  await page.evaluate(() => { window.__REFUSE = null; window.__otherDevice("users/u1/transactions/t1", { categoryId: "c1", categoryName: "Food", type: "expense", amount: 5, note: "", dateISO: "2026-10-30", createdAt: null }); window.__REFUSE = "permission-denied"; });
  await view(page, "budget"); await page.click('#budgetList [data-category-id="c1"]'); await settle(page, 300); await page.click('#budgetRecordsModal [data-id="t1"]'); await settle(page, 500);
  await page.fill("#editTxAmount", "6.00"); await page.click("#editTxModal [type=submit]"); await settle(page, 500);
  check("above a window that is open", /Permission denied/.test(await page.textContent("#appError")) && await page.isVisible("#budgetRecordsModal"));
  await page.click("#closeAppError", { timeout: 2000 }).catch(() => {});
  check("× closes the message, not the window", !(await shown(page, "#appError")) && await page.isVisible("#budgetRecordsModal"));
});

app("CSV export: what the list shows, safe to open in a spreadsheet", {
  lang: "zh", seed: [RM, cat("c1", "吃的"),
    tx("t1", "c1", 12.5, "expense", "2026-10-30", { note: '=HYPERLINK("http://x")', tags: ["工作", "紧急"] }),
    tx("t2", "c1", 30, "revenue", "2026-10-31", { note: 'say "hi"', tags: ["工作"] }),
    tx("t3", "gone", 8, "expense", "2026-10-01", { note: "bus", categoryName: "交通" })],
}, async (page, check) => {
  const csv = async () => {
    const [file] = await Promise.all([page.waitForEvent("download"), page.click("#exportCsvBtn")]);
    return (await readFile(await file.path(), "utf8")).replace(/^\uFEFF/, "").trim().split("\n");
  };
  await view(page, "records"); await settle(page, 200);
  let lines = await csv();
  check("newest first, types in the app's language, tags last", lines.length === 4 && /^日期,分类,类型,金额,备注,标签$/.test(lines[0]) && lines[1] === '"2026-10-31","吃的","收入",30.00,"say ""hi""","工作"', lines.join("\n"));
  check("a note that looks like a formula stays text", lines[2].includes(`"'=HYPERLINK(""http://x"")"`), lines[2]);
  check("a deleted category keeps its name", lines[3].includes("交通"), lines[3]);
  await page.fill("#searchInput", "工作"); await settle(page, 500);
  lines = await csv();
  check("searching by tag exports the records it finds", lines.length === 3, lines.join("\n"));
});

app("records still on their way: the app is open, and says so instead of showing nothing or 0", {
  lang: "zh",
  init: `window.__HELD = ["${U}transactions"];`,
  seed: [RM, cat("c1", "Food", { budget: 100 }), tx("t1", "c1", 12, "expense", "2026-10-30", { note: "early" }),
    [U + "recurring/r1", { categoryId: "c1", categoryName: "Food", type: "expense", amount: 5, note: "", dayOfMonth: 1, startISO: "2026-11-01", lastPostedMonth: "2026-10", createdAt: ts("2026-10-01T00:00:00Z") }]],
}, async (page, check) => {
  const waitFor = "数据还在加载，请稍后再试。";
  await page.waitForSelector("html.splash-gone", { state: "attached" });
  check("Add Record says nothing: nothing is missing there", !(await shown(page, "#recordsLoading")) && (await picked(page, "#txCategory")) === "c1");
  await page.fill("#txAmount", "3.50"); await page.fill("#txNote", "new"); await page.press("#txNote", "Enter"); await settle(page);
  check("a record can be added", (await count(page, "transactions")) === 2 && (await shown(page, "#undoToast")));

  for (const name of ["records", "budget", "stats", "dashboard"]) {
    await view(page, name);
    check(`${name}: loading`, (await shown(page, "#recordsLoading")) && (await page.textContent("#recordsLoading")) === "正在加载你的记录…");
  }
  await view(page, "records");
  check("the list doesn't claim there are none", (await page.textContent("#recordList")).trim() === "加载中…", await page.textContent("#recordList"));
  await page.click("#exportCsvBtn");
  check("CSV export", (await page.textContent("#appErrorText")) === waitFor, await page.textContent("#appErrorText"));
  await view(page, "settings"); await page.click("#exportPdfBtn");
  check("monthly report", (await page.textContent("#reportError")) === waitFor && (await page.isHidden("#report")), await page.textContent("#reportError"));
  await view(page, "recurring"); await page.click("#runRecurringBtn");
  check("recurring", (await page.textContent("#recurringStatus")) === waitFor, await page.textContent("#recurringStatus"));
  await page.click("#assistantBtn"); await page.fill("#assistantInput", "这个月花了多少"); await page.press("#assistantInput", "Enter");
  check("the assistant doesn't answer 0, and keeps the question", (await page.textContent("#assistantChat")).endsWith(waitFor) && (await page.inputValue("#assistantInput")) === "这个月花了多少", await page.textContent("#assistantChat"));

  await page.evaluate(() => window.__arrive()); await settle(page, 200);
  await page.press("#assistantInput", "Enter"); await settle(page);
  check("then it answers", /RM15\.50/.test(await page.textContent("#assistantChat")), await page.textContent("#assistantChat"));
  await page.click("#closeAssistant"); await view(page, "records");
  check("the list is there", /early/.test(await page.textContent("#recordList")) && /new/.test(await page.textContent("#recordList")) && !(await shown(page, "#recordsLoading")));
});

// While the server doesn't answer, Firestore hands out what is on the phone: nothing, on a new one.
app("a new phone and no answer from the server: everything says it is loading, nothing says it is empty", {
  init: `window.__OFFLINE = true; window.__NO_COPY = !localStorage.getItem("accountBook.listsSeen.u1");`,
  seed: [RM, cat("c1", "Food", { budget: 100 }), tx("t1", "c1", 12, "expense", "2026-10-30", { note: "early" }),
    [U + "savingsGoals/g1", { name: "Trip", target: 500, contributions: [], createdAt: ts("2026-10-01T00:00:00Z") }],
    [U + "debts/d1", { person: "Ali", direction: "owed_to_me", amount: 30, status: "open", createdAt: ts("2026-10-01T00:00:00Z") }]],
}, async (page, check) => {
  const LISTS = { budget: "budgetList", records: "recordList", stats: "statsTbody", dashboard: "dashUpcoming", goals: "goalsContainer", targets: "targetsContainer", debts: "debtsContainer", subscriptions: "subsContainer", recurring: "recurringContainer", settings: "templateManageList" };
  const says = async () => {
    const said = {};
    for (const [name, id] of Object.entries(LISTS)) { await view(page, name); said[name] = (await page.textContent(`#${id}`)).trim(); }
    return said;
  };
  const category = async () => (await page.textContent("#txCategory")).trim();
  const backup = async () => {
    await view(page, "settings");
    const file = page.waitForEvent("download", { timeout: 1000 }).catch(() => null);
    await page.evaluate(() => document.getElementById("exportJsonBtn").click()); // the Undo toast may lie over it
    return (await file) ? JSON.parse(await readFile(await (await file).path(), "utf8")) : page.textContent("#backupError");
  };
  await page.waitForSelector("html.splash-gone", { state: "attached" });
  let now = await says();
  check("every list is loading", Object.values(now).every((text) => text === "Loading…") && (await category()) === "Loading…", JSON.stringify(now));
  await view(page, "budget");
  check("and the page says so", await shown(page, "#recordsLoading"));
  check("no backup of nothing", /still loading/.test(await backup()));

  await addForm(page, "budget"); await page.fill("#categoryName", "Pets"); await page.fill("#categoryBudget", "0"); await page.press("#categoryBudget", "Enter"); await settle(page, 150);
  await view(page, "record"); await page.fill("#txAmount", "3.00"); await page.press("#txAmount", "Enter"); await settle(page, 150);
  now = await says();
  check("what is added now is there", /Pets/.test(now.budget) && /Pets/.test(now.records), JSON.stringify(now));
  check("but isn't taken for everything", await page.evaluate(() => !document.getElementById("recordsLoading").hidden) && /still loading/.test(await backup()));

  await goOnline(page); await settle(page, 200);
  now = await says();
  check("the server answers", /Food/.test(now.budget) && /Pets/.test(now.budget) && /early/.test(now.records) && /Trip/.test(now.goals) && /Ali/.test(now.debts), JSON.stringify(now));
  check("what is empty says so now", /^No targets yet/.test(now.targets) && /^No subscriptions/.test(now.subscriptions) && /^No templates/.test(now.settings), JSON.stringify(now));
  let saved = await backup();
  check("a whole backup", saved.categories?.length === 2 && saved.transactions?.length === 2 && saved.savingsGoals?.length === 1 && saved.debts?.length === 1, JSON.stringify(saved));

  // Offline again, but the phone has had everything by now.
  await page.reload(); await settle(page, 700);
  now = await says();
  check("launched offline later: all of it is on the phone", /Food/.test(now.budget) && /^No targets yet/.test(now.targets) && (await page.isHidden("#recordsLoading")), JSON.stringify(now));
  saved = await backup();
  check("also for a backup", saved.categories?.length === 1 && saved.transactions?.length === 1, JSON.stringify(saved));
});

app("Add Record: 'similar record' and the suggested category are about what is in the form, whoever filled it in", {
  seed: [RM, cat("c1", "Food"), cat("c2", "Transport"), tx("t1", "c1", 12, "expense", "2026-10-31", { note: "lunch" }),
    tx("t2", "c2", 30, "expense", "2026-10-31", { note: "petrol" }), tx("t3", "c2", 31, "expense", "2026-10-20", { note: "petrol" }),
    [U + "templates/m1", { label: "Dinner", categoryId: "c1", type: "expense", amount: 0, note: "dinner", createdAt: ts("2026-10-01T00:00:00Z") }]],
}, async (page, check) => {
  const similar = () => shown(page, "#duplicateWarning");
  const suggested = async () => ((await shown(page, "#autoCategorySuggestion")) ? page.textContent("#autoCategorySuggestion") : "");
  await pick(page, "#txCategory", "c1"); await page.fill("#txDate", "2026-10-29"); await page.fill("#txAmount", "12.00"); await settle(page);
  check("nothing like it on the 29th", !(await similar()));
  await page.click("#todayBtn");
  check("Today: there is", await similar());
  await otherDevice(page, "transactions/t1", null); await settle(page, 100);
  check("not any more", !(await similar()));

  await page.fill("#txAmount", "30.00"); await page.fill("#txNote", "petrol"); await settle(page);
  check("petrol is Transport", /Transport/.test(await suggested()) && !(await similar()), await suggested());
  await page.click("#autoCategorySuggestion");
  check("taken: a record like it exists", (await picked(page, "#txCategory")) === "c2" && (await similar()) && !(await suggested()));
  await pick(page, "#txCategory", "c1");
  check("back to Food", /Transport/.test(await suggested()) && !(await similar()));
  await page.click("#txSubmitBtn");
  check("recorded: the next record starts without it", !(await suggested()) && !(await similar()), await suggested());
  await page.fill("#txNote", "petrol"); await settle(page);
  check("suggested once more", /Transport/.test(await suggested()));
  await page.click('[data-action="apply-template"]');
  check("a template brings its own note", (await page.inputValue("#txNote")) === "dinner" && !(await suggested()), await suggested());
});

app("Enter in the note saves the record, also in Safari, which keeps that key for its list of earlier notes", { seed: [RM, cat("c1", "Food")] }, async (page, check) => {
  const records = async () => Object.values(await docs(page, U + "transactions/")).map((r) => r.note).join();
  const fill = async (note) => { await page.fill("#txAmount", "5.00"); await page.fill("#txNote", note); };
  // What Safari sends: the key goes down and up, without a keypress and without sending the form.
  const enter = async (more = {}, picked = "") => {
    await page.evaluate(([more, picked]) => {
      const key = (type) => txNote.dispatchEvent(new KeyboardEvent(type, { key: "Enter", bubbles: true, cancelable: true, ...more }));
      key("keydown");
      if (picked) txNote.value = picked;
      key("keyup");
    }, [more, picked]);
    await settle(page, 60);
  };
  await fill("one"); await enter();
  check("saved as the key is let go", (await records()) === "one" && (await page.inputValue("#txNote")) === "", await records());
  await fill("two"); await page.press("#txNote", "Enter"); await settle(page, 60);
  check("any other browser: once", (await records()) === "one,two", await records());
  await fill("nas"); await enter({}, "nasi lemak");
  check("a note picked from the list isn't the record yet", (await records()) === "one,two" && (await page.inputValue("#txNote")) === "nasi lemak", await records());
  await enter({ isComposing: true });
  check("nor is a word picked on a Chinese keyboard", (await records()) === "one,two", await records());
});

app("records of one day: the last added first, also those added offline; a leftover without a time isn't one", {
  seed: [RM, cat("c1", "Food"),
    tx("b", "c1", 1, "expense", "2026-10-31", { note: "first", createdAt: ts("2026-10-31T00:10:00Z") }),
    tx("a", "c1", 2, "expense", "2026-10-31", { note: "second", createdAt: ts("2026-10-31T00:20:00Z") }),
    tx("c", "c1", 3, "expense", "2026-10-31", { note: "no time", createdAt: null }),
    [U + "transactions/z", { receiptCount: 1 }]],
}, async (page, check) => {
  const notes = () => page.$$eval("#recordList .rec-note", (all) => all.map((el) => el.textContent.trim()).join(","));
  await goOffline(page);
  for (const [i, note] of ["third", "fourth", "fifth"].entries()) {
    await page.clock.setFixedTime(new Date(`2026-10-31T01:0${i}:00Z`));
    await page.fill("#txAmount", "5.00"); await page.fill("#txNote", note); await page.press("#txNote", "Enter"); await settle(page, 60);
  }
  await view(page, "records");
  check("offline", (await notes()) === "fifth,fourth,third,second,first,no time", await notes());
  await goOnline(page); await settle(page, 150);
  check("once back online", (await notes()) === "fifth,fourth,third,second,first,no time", await notes());
});

app("the device's storage failed: no dead buttons, the app says so and offers to reload", {
  lang: "zh", seed: [RM, cat("c1", "Food"), tx("t1", "c1", 12, "expense", "2026-10-30")],
  // As in Safari, which keeps what is thrown in a file from another site (Firebase's) from the page.
  init: `addEventListener("error", (e) => { if (e.error) { e.stopImmediatePropagation(); dispatchEvent(new ErrorEvent("error", { message: "Script error." })); } });`,
}, async (page, check, opened) => {
  const prompt = async () => ((await page.isVisible("#confirmToast")) ? page.textContent("#confirmText") : "");
  const record = async () => { await page.fill("#txAmount", "3.50"); await page.fill("#txNote", "nasi"); await page.press("#txNote", "Enter"); await settle(page); };
  await record();
  // Firebase stopped for good: every call throws.
  await page.evaluate(() => { window.__STOPPED = true; });
  await page.click("#undoBtn"); await settle(page);
  check("Undo", /^这台设备的存储出了问题/.test(await prompt()) && !(await shown(page, "#appError")), await prompt());
  await page.click("#confirmNoBtn");
  await record();
  check("a new record", /^这台设备的存储出了问题/.test(await prompt()) && (await page.textContent("#confirmYesBtn")) === "重新加载", await prompt());
  check("what was typed is still there", (await page.inputValue("#txNote")) === "nasi" && (await page.inputValue("#txAmount")) === "3.50");
  await page.click("#confirmNoBtn");
  await view(page, "records"); await deleteRecord(page, "t1");
  check("deleting", /^这台设备的存储出了问题/.test(await prompt()), await prompt());
  await page.click("#confirmNoBtn");
  // Only this write failed: "unavailable", which has nothing to do with the connection.
  await page.evaluate(() => { window.__STOPPED = false; window.__REFUSE = "unavailable"; });
  await view(page, "record"); await record();
  check("one write that failed", /^这台设备的存储出了问题/.test(await prompt()) && !(await shown(page, "#appError")), await prompt());
  await Promise.all([page.waitForEvent("load"), page.click("#confirmYesBtn")]);
  opened.errors.length = 0; // Firebase's own, thrown on purpose
});

// Only Chromium lets a test touch the screen while the page is busy; its times are only told with the real clock.
if (process.env.BROWSER !== "webkit") app("a double tap on a phone that the first one keeps busy", {
  now: null, seed: [RM, cat("c1", "Food"), tx("t1", "c1", 12, "expense", "2026-10-30")],
}, async (page, check, { ctx }) => {
  await view(page, "records"); await page.waitForTimeout(700); // the launch screen is gone by then
  const cdp = await ctx.newCDPSession(page), { x, y, width, height } = await page.locator('.rec[data-id="t1"]:visible').boundingBox();
  const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await page.evaluate(() => { window.taps = 0; window.addEventListener("click", () => { window.taps++; for (const end = performance.now() + 700; performance.now() < end;); }); });
  const sent = [];
  for (let i = 0; i < 2; i++) {
    sent.push(touch("touchStart", [{ x: x + width / 2, y: y + height / 2 }]), touch("touchEnd", []));
    await new Promise((done) => setTimeout(done, 200));
  }
  await Promise.all(sent); await page.waitForTimeout(900);
  check("the window that the first opened is still open, the second did nothing", await shown(page, "#editTxModal") && (await page.evaluate(() => window.taps)) === 1, String(await page.evaluate(() => window.taps)));
});

app("a quick double tap does what one tap does, whatever is under the finger by then", {
  seed: [RM, cat("c1", "Food"), ...Array.from({ length: 30 }, (_, i) => tx(`t${i}`, "c1", i + 1, "expense", "2026-10-30", { note: `n${i}` }))],
}, async (page, check) => {
  /** Two taps on the same spot, `pause` ms apart; then what they brought about has settled. */
  const twice = async (selector, pause = 60) => {
    await page.locator(selector).evaluate((el) => el.scrollIntoView({ block: "center" })); // not under the bar at the bottom
    const { x, y, width, height } = await page.locator(selector).boundingBox();
    for (const wait of [pause, 500]) { await page.mouse.click(x + width / 2, y + height / 2); await page.waitForTimeout(wait); }
  };
  const open = () => shown(page, "#editTxModal");
  await view(page, "records");
  await openRecord(page, "t0"); await page.click("#closeEditModal"); await page.waitForTimeout(500); // the launch screen is gone by now
  await twice('.rec[data-id="t20"]:visible');
  check("on a record: its window opens and stays", await open() && (await page.inputValue("#editTxNote")) === "n20");
  await twice("#editTxDeleteBtn");
  check("on Delete: the question stays", await page.isVisible("#confirmToast"));
  await twice("#confirmYesBtn");
  check("on Yes: one record is gone, and Undo is still offered", (await count(page, "transactions")) === 29 && await page.isVisible("#undoToast"));
  await twice('.rec[data-id="t10"]:visible');
  await page.fill("#editTxNote", "changed");
  await twice("#editTxSaveBtn");
  check("on Save: the window closes", !(await open()) && (await stored(page, "transactions")).t10.note === "changed");
  await openRecord(page, "t10");
  // The window's × is over the list: move the list, so that a record is right behind it.
  const box = await page.locator("#closeEditModal").boundingBox(), [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.evaluate((y) => { const row = document.querySelector('#recordList .rec[data-id="t5"]').getBoundingClientRect(); document.scrollingElement.scrollTop += row.top + row.height / 2 - y; }, y);
  for (const wait of [60, 500]) { await page.mouse.click(x, y); await page.waitForTimeout(wait); }
  check("on ×: the window closes, and the record behind it stays where it is", !(await open()));
  // Taps that are meant: later, or somewhere else.
  await page.mouse.click(x, y); await page.waitForTimeout(450);
  check("later on, a tap there opens that record", await open());
  await page.click("#closeEditModal"); await page.waitForTimeout(450);
  await page.locator('.rec[data-id="t7"]:visible').evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.locator('.rec[data-id="t7"]:visible').click(); await page.waitForTimeout(450);
  await page.mouse.click(5, 5); await page.waitForTimeout(100);
  check("beside the window closes it", !(await open()));
  await page.locator('.rec[data-id="t7"]:visible').click(); await page.locator("#closeEditModal").click(); await page.waitForTimeout(100);
  check("so does its ×, however quick", !(await open()));
  await page.mouse.click(x, y); await page.keyboard.press("Escape"); await page.mouse.click(x, y); await page.waitForTimeout(100);
  check("closed with Escape: the tap after it is meant", await open());
  await page.keyboard.press("Escape"); await page.waitForTimeout(450);
  // Going through the months while the offer to undo runs out.
  await openRecord(page, "t9"); await page.click("#editTxDeleteBtn"); await page.waitForTimeout(450); await page.click("#confirmYesBtn"); await page.waitForTimeout(100);
  await view(page, "stats"); await page.waitForTimeout(450);
  check("Undo is there", await page.isVisible("#undoToast"));
  await page.click("#statsPrev"); await page.evaluate(() => { document.getElementById("undoToast").hidden = true; }); await page.click("#statsPrev"); await page.waitForTimeout(100);
  check("both taps count", (await page.inputValue("#statsMonth")) === "2026-08", await page.inputValue("#statsMonth"));
});

app("nor does its second tap reach what the first one has moved under the finger", {
  seed: [RM, cat("c1", "Food"), ...Array.from({ length: 14 }, (_, i) => [`${U}subscriptions/s${i}`, { name: `S${i}`, categoryId: "c1", categoryName: "Food", amount: 10 + i, cycle: "month", nextRenewal: `2026-11-${10 + i}`, renewalDay: 10 + i, status: "active", createdAt: ts("2026-09-01T00:00:00Z") }])], // so many that the page stays where it is when the form is folded up
}, async (page, check) => {
  /** A tap on `first`, and another one at once on the same spot, where `then` is by now. */
  const twice = async (first, then) => {
    await page.locator(first).evaluate((el) => el.scrollIntoView({ block: "center" }));
    const { x, y, width, height } = await page.locator(first).boundingBox(), at = [x + width / 2, y + height / 2];
    await page.mouse.click(...at);
    // Where the list is by then depends on the height of everything above it: let it be just there. (Only the list:
    // a form that is folded up keeps its place and size for the browser.)
    const hit = await page.evaluate(([then, x, y]) => {
      const button = document.querySelector(then), box = button.getBoundingClientRect(), list = button.closest('[id$="Container"]');
      list.style.position = "relative"; list.style.left = `${x - box.x - box.width / 2}px`; list.style.top = `${y - box.y - box.height / 2}px`;
      return Boolean(document.elementFromPoint(x, y)?.closest(then));
    }, [then, ...at]);
    await page.mouse.click(...at);
    await page.evaluate(() => { for (const el of document.querySelectorAll('[id$="Container"][style]')) el.removeAttribute("style"); });
    await page.waitForTimeout(500);
    return hit;
  };
  const of = async (id) => (await stored(page, "subscriptions"))[id];
  const button = (id, action) => `[data-action="${action}"][data-id="${id}"]`;
  await addForm(page, "subscriptions");
  await page.fill("#subName", "New"); await page.fill("#subAmount", "5"); await page.fill("#subRenewal", "2026-11-30");
  check("saving a new one: the other is under the finger", await twice("#subSubmitBtn", button("s1", "cancel-sub")));
  check("and stays as it is", (await of("s1")).status === "active" && (await count(page, "subscriptions")) === 15);
  await page.click(button("s2", "cancel-sub")); await page.waitForTimeout(450);
  check("Undo is offered already", await page.isVisible("#undoToast"));
  check("cancelling one: the next moves up", await twice(button("s1", "cancel-sub"), button("s0", "cancel-sub")));
  check("and isn't cancelled too", (await of("s1")).status === "cancelled" && (await of("s0")).status === "active");
  await page.click(button("s0", "cancel-sub")); await page.waitForTimeout(100);
  check("a tap that is meant does it", (await of("s0")).status === "cancelled");
});

app("a tap isn't lost because something arrives while the finger is down", {
  seed: [RM, cat("c1", "Food", { budget: 100, budgetPeriod: "month" }), ...["2026-10-29", "2026-10-30"].map((day, i) => tx(`t${i}`, "c1", i + 1, "expense", day, { note: `n${i}` })), [`${U}debts/d1`, { person: "Ali", direction: "i_owe", amount: 5, dueDate: "", note: "", dateISO: "2026-10-01", createdAt: ts("2026-10-01T03:00:00Z") }]],
}, async (page, check) => {
  let news = 0;
  /** The finger goes down on `selector`, another device adds a record and a debt, and the finger comes up. */
  const press = async (selector, hold = 60) => {
    await page.locator(selector).evaluate((el) => el.scrollIntoView({ block: "center" }));
    const { x, y, width, height } = await page.locator(selector).boundingBox();
    await page.mouse.move(x + width / 2, y + height / 2); await page.mouse.down();
    news += 1;
    await otherDevice(page, `transactions/new${news}`, tx("", "c1", 10, "expense", "2026-10-31", { note: `new ${news}` })[1]);
    await otherDevice(page, `debts/new${news}`, { person: `Siti ${news}`, direction: "i_owe", amount: 7, dueDate: "", note: "", dateISO: "2026-10-01", createdAt: ts("2026-10-01T03:00:00Z") });
    await page.waitForTimeout(hold); await page.mouse.up(); await page.waitForTimeout(300);
  };
  await page.waitForFunction(() => document.documentElement.classList.contains("splash-gone"));
  await view(page, "budget"); await press(".budget-row");
  check("a budget opens", await shown(page, "#budgetRecordsModal") && /13\.00/.test(await page.textContent("#budgetRecordsSummary")), await page.textContent("#budgetRecordsSummary"));
  await page.keyboard.press("Escape");
  await view(page, "records"); await press('.rec[data-id="t1"]:visible');
  check("a record opens", await shown(page, "#editTxModal") && (await page.inputValue("#editTxNote")) === "n1");
  await page.keyboard.press("Escape");
  await view(page, "dashboard"); await press('#dashRecentTx .rec[data-id="t0"]');
  check("on the Dashboard, too", await shown(page, "#editTxModal") && (await page.inputValue("#editTxNote")) === "n0");
  await page.keyboard.press("Escape");
  await view(page, "debts"); await press('[data-action="settle-debt"][data-id="d1"]');
  check("a debt is settled", (await stored(page, "debts")).d1.status === "settled");
  await view(page, "records");
  check("what arrived is there", (await page.locator("#recordList .rec", { hasText: "new " }).count()) === news);
  // What a field brings about as it is left: a month typed in where there is no picker for it, a word just typed.
  const middle = async (selector) => { const { x, y, width, height } = await page.locator(selector).first().boundingBox(); await page.mouse.move(x + width / 2, y + height / 2); };
  await page.fill("#searchInput", "n1"); await middle('.rec[data-id="t1"]:visible'); await page.mouse.down(); await page.waitForTimeout(260); await page.mouse.up();
  check("a tap right after typing a word", await shown(page, "#editTxModal") && (await page.inputValue("#editTxNote")) === "n1");
  await page.keyboard.press("Escape"); await page.fill("#searchInput", "");
  await view(page, "budget"); await page.waitForTimeout(100); await middle(".budget-row"); await page.mouse.down();
  await page.$eval("#budgetMonth", (field) => { field.value = "2026-09"; field.dispatchEvent(new Event("change", { bubbles: true })); });
  await page.waitForTimeout(60); await page.mouse.up();
  check("a tap right after typing a month", await shown(page, "#budgetRecordsModal") && !/13\.00/.test(await page.textContent("#budgetRecordsSummary")), await page.textContent("#budgetRecordsSummary"));
  await page.keyboard.press("Escape"); await page.waitForTimeout(100);
  check("and the list is that month's", !/13\.00/.test(await page.textContent("#budgetList")), await page.textContent("#budgetList"));
  await view(page, "records"); await page.waitForTimeout(300);
  // A finger that stays there is no tap.
  const { x, y, width, height } = await page.locator("#recordList .rec").first().boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2); await page.mouse.down();
  await otherDevice(page, "transactions/late", tx("", "c1", 3, "expense", "2026-10-31", { note: "late" })[1]);
  await page.waitForTimeout(1300);
  check("a finger that stays keeps nothing waiting for long", (await page.textContent("#recordList")).includes("late"));
  await page.mouse.up();
});
