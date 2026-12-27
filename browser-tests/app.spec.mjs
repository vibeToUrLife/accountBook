// Checks the real app in Chromium (iPhone-sized, UTC+8, fixed clock), with
// Firebase replaced by the in-memory stand-in in ./stubs.
// Run:  cd browser-tests && npm ci && npm test
// Named *.spec.mjs so the app's own `node --test` (repo root) doesn't pick it up.
import { test, before, after } from "node:test";
import {
  chromium, startServer, openApp, signedIn, docs, storeKeys, view, settle, resume, checks,
  U, ts, cat, PNG,
} from "./lib.mjs";

let browser, server, base;
before(async () => {
  ({ server, base } = await startServer());
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server?.close();
});

const tx = (id, catId, amount, type, dateISO, extra = {}) =>
  [U + "transactions/" + id, { categoryId: catId, categoryName: "", type, amount, note: "", dateISO, createdAt: ts(dateISO + "T03:00:00Z"), ...extra }];

// ── Recurring transactions ──────────────────────────────────────────────────

test("recurring: missed months, day 31, older rules, Undo", async () => {
  const check = checks();
  const { ctx, page, errors } = await openApp(browser, base, { seed: [
    cat("c1", "Rent"),
    [U + "recurring/r1", { categoryId: "c1", categoryName: "Rent", type: "expense", amount: 1200, note: "rent", dayOfMonth: 31, startISO: "2026-08-01", lastPostedMonth: "2026-08", createdAt: ts("2026-08-01T00:00:00Z") }],
    [U + "recurring/r2", { categoryId: "c1", categoryName: "Rent", type: "expense", amount: 30, note: "netflix", dayOfMonth: 5, createdAt: ts("2026-08-02T00:00:00Z") }],
    [U + "recurring/r3", { categoryId: "c1", categoryName: "Rent", type: "expense", amount: 9, note: "new", dayOfMonth: 5, startISO: "2026-10-20", createdAt: ts("2026-10-20T00:00:00Z") }],
    tx("old1", "c1", 30, "expense", "2026-10-05", { note: "netflix" }),
  ] });
  try {
    await settle(page, 800);
    let txs = await docs(page, U + "transactions/");
    const rules = await docs(page, U + "recurring/");
    check("missed September (day 31 → Sep 30) and October are recorded",
      txs["rec_r1_2026-09"]?.dateISO === "2026-09-30" && txs["rec_r1_2026-10"]?.dateISO === "2026-10-31", JSON.stringify(Object.keys(txs)));
    check("a month the old app already recorded isn't added again", !Object.keys(txs).some((k) => k.startsWith("rec_r2")) && Object.keys(txs).length === 3);
    check("rules remember the last recorded month",
      rules.r1.lastPostedMonth === "2026-10" && rules.r2.lastPostedMonth === "2026-10" && rules.r2.startISO === "2026-10-01" && !rules.r3.lastPostedMonth);
    check("toast offers Undo for the 2 records", /Auto-added 2/.test(await page.textContent("#undoText")) && !(await page.isHidden("#undoToast")));
    await resume(page); await settle(page); await resume(page); await settle(page);
    check("returning to the app adds nothing more", Object.keys(await docs(page, U + "transactions/")).length === 3);
    await page.click("#undoBtn"); await settle(page);
    txs = await docs(page, U + "transactions/");
    check("Undo removes the auto-added records", Object.keys(txs).length === 1 && !!txs.old1);
    await resume(page); await settle(page, 700);
    check("…and they aren't added back", Object.keys(await docs(page, U + "transactions/")).length === 1);
    check("no page errors", errors.length === 0, errors.join(" | "));
  } finally {
    await ctx.close();
  }
  check.done();
});

test("recurring: a device with an out-of-date cache doesn't record a month twice", async () => {
  const check = checks();
  const rule = { categoryId: "c1", categoryName: "Rent", type: "expense", amount: 1200, note: "rent", dayOfMonth: 31, startISO: "2026-08-01", createdAt: ts("2026-08-01T00:00:00Z") };
  const { ctx, page } = await openApp(browser, base, {
    seed: [cat("c1", "Rent"), [U + "recurring/r1", { ...rule, lastPostedMonth: "2026-10" }],
      tx("rec_r1_2026-09", "c1", 1200, "expense", "2026-09-30", { note: "rent" }),
      tx("rec_r1_2026-10", "c1", 1250, "expense", "2026-10-31", { note: "rent (edited)" })],
    stale: { "users/u1/recurring": [["r1", { ...rule, lastPostedMonth: "2026-08" }]], "users/u1/transactions": [] },
  });
  try {
    await settle(page, 800);
    const txs = await docs(page, U + "transactions/");
    check("nothing recorded twice; the edited October record is untouched",
      Object.keys(txs).length === 2 && txs["rec_r1_2026-10"].amount === 1250 && txs["rec_r1_2026-10"].note === "rent (edited)");
    check("no 'Auto-added' toast", await page.isHidden("#undoToast"));
  } finally {
    await ctx.close();
  }
  check.done();
});

test("recurring: offline at launch, recorded once back online", async () => {
  const check = checks();
  const { ctx, page } = await openApp(browser, base, {
    seed: [cat("c1", "Rent"), [U + "recurring/r1", { categoryId: "c1", type: "expense", amount: 50, note: "phone", dayOfMonth: 10, startISO: "2026-09-01", lastPostedMonth: "2026-09", createdAt: ts("2026-09-01T00:00:00Z") }]],
    init: () => { window.__OFFLINE = true; },
    local: { "accountBook.listsSeen.u1": JSON.stringify({ recurring: true, transactions: false }) },
  });
  try {
    await settle(page, 700);
    const err = (await page.textContent("#appError").catch(() => "")) || "";
    check("offline: nothing recorded, no error shown", Object.keys(await docs(page, U + "transactions/")).length === 0 && !err.trim(), err);
    await page.evaluate(() => window.__goOnline());
    await settle(page, 700);
    const txs = await docs(page, U + "transactions/");
    check("back online: October is recorded", txs["rec_r1_2026-10"]?.dateISO === "2026-10-10", JSON.stringify(Object.keys(txs)));
  } finally {
    await ctx.close();
  }
  check.done();
});

// ── Subscriptions ───────────────────────────────────────────────────────────

test("subscriptions: renewal dates and Pay & Record", async () => {
  const check = checks();
  const { ctx, page, errors } = await openApp(browser, base, { seed: [cat("c1", "Bills"),
    [U + "subscriptions/s1", { name: "Netflix", categoryId: "c1", categoryName: "Bills", amount: 50, cycle: "month", nextRenewal: "2026-10-15", status: "active", createdAt: ts("2026-01-01T00:00:00Z") }],
    [U + "subscriptions/s2", { name: "Gym", categoryId: "c1", categoryName: "Bills", amount: 100, cycle: "month", nextRenewal: "2026-10-31", renewalDay: 31, status: "active", createdAt: ts("2026-01-02T00:00:00Z") }]] });
  try {
    await view(page, "subscriptions"); await settle(page, 300);
    await page.evaluate(() => { const b = document.querySelector('[data-action="pay-sub"][data-id="s1"]'); b.click(); b.click(); });
    await settle(page);
    await page.evaluate(() => { const b = document.querySelector('[data-action="pay-sub"][data-id="s1"]'); if (b && !b.disabled) b.click(); });
    await settle(page);
    const txs = await docs(page, U + "transactions/");
    let subs = await docs(page, U + "subscriptions/");
    check("three taps record one expense", Object.keys(txs).filter((k) => k.startsWith("sub_s1_")).length === 1 && txs["sub_s1_2026-10-15"]?.amount === 50, JSON.stringify(Object.keys(txs)));
    check("paid 16 days late: recorded on the day it was charged, and the toast says so", txs["sub_s1_2026-10-15"]?.dateISO === "2026-10-15" && /· 2026-10-15/.test(await page.textContent("#undoToast")), `${txs["sub_s1_2026-10-15"]?.dateISO} ${await page.textContent("#undoToast")}`);
    check("Oct 15 → Nov 15 (no day lost in UTC+8)", subs.s1.nextRenewal === "2026-11-15" && subs.s1.renewalDay === 15, subs.s1.nextRenewal);
    await page.evaluate(() => document.querySelector('[data-action="pay-sub"][data-id="s2"]').click());
    await settle(page);
    subs = await docs(page, U + "subscriptions/");
    check("Oct 31 → Nov 30", subs.s2.nextRenewal === "2026-11-30", subs.s2.nextRenewal);
    await ctx.clock.setFixedTime(new Date("2026-11-30T10:00:00+08:00"));
    await resume(page); await settle(page, 900); // longer than a double tap
    await page.evaluate(() => document.querySelector('[data-action="pay-sub"][data-id="s2"]').click());
    await settle(page);
    subs = await docs(page, U + "subscriptions/");
    check("Nov 30 → Dec 31 (back on the 31st)", subs.s2.nextRenewal === "2026-12-31", subs.s2.nextRenewal);
    check("no page errors", errors.length === 0, errors.join(" | "));
  } finally {
    await ctx.close();
  }
  check.done();
});

// ── Budgets and amounts ─────────────────────────────────────────────────────

test("budgets: per-month amounts, rounding, refunds", async () => {
  const check = checks();
  const { ctx, page, errors } = await openApp(browser, base, { seed: [
    [U + "settings/preferences", { currencySymbol: "RM" }],
    cat("food", "Food", { budget: 600, monthlyBudgets: { "2026-08": 500, "2026-10": 600 } }),
    cat("test", "Test", { budget: 0.3, monthlyBudgets: { "2026-10": 0.3 } }),
    cat("shop", "Shop", { budget: 500, monthlyBudgets: { "2026-10": 500 } }),
    tx("t1", "test", 0.1, "expense", "2026-10-02"), tx("t2", "test", 0.2, "expense", "2026-10-03"),
    tx("t4", "shop", 520, "expense", "2026-10-05"), tx("t5", "shop", 50, "revenue", "2026-10-06"),
  ] });
  try {
    await view(page, "budget"); await settle(page, 300);
    const card = (id) => page.evaluate((id) => document.querySelector(`tr[data-category-id="${id}"]`)?.innerText || "", id);
    const testCard = await card("test");
    check("RM0.30 budget, 0.10 + 0.20 spent: 'Fully used', not 'Over by RM0.00'", /fully used/i.test(testCard) && !/over by/i.test(testCard), testCard.replace(/\s+/g, " "));
    const shopCard = await card("shop");
    check("a refund counts against spending: no 'Over by' next to a positive balance", !/over by/i.test(shopCard) && /RM30\.00/.test(shopCard), shopCard.replace(/\s+/g, " "));
    await page.fill("#budgetMonth", "2026-09"); await page.dispatchEvent("#budgetMonth", "change"); await settle(page, 300);
    const sep = await card("food");
    check("September keeps August's RM500 after October became RM600", /RM500\.00/.test(sep) && !/RM600\.00/.test(sep), sep.replace(/\s+/g, " "));
    await page.fill("#budgetMonth", "2026-11"); await page.dispatchEvent("#budgetMonth", "change"); await settle(page, 300);
    check("November carries October's RM600 forward", /RM600\.00/.test(await card("food")));
    check("nothing shows -0.00", !(await page.evaluate(() => document.body.innerText.includes("-0.00"))));
    check("no page errors", errors.length === 0, errors.join(" | "));
  } finally {
    await ctx.close();
  }
  check.done();
});

test("budget records: tap a record to edit or delete it, right from a budget's list", async () => {
  const check = checks();
  const { ctx, page, errors } = await openApp(browser, base, { seed: [
    [U + "settings/preferences", { currencySymbol: "RM" }],
    cat("food", "Food", { budget: 600, monthlyBudgets: { "2026-10": 600 } }),
    cat("shop", "Shop"),
    tx("t1", "food", 12, "expense", "2026-10-30", { categoryName: "Food", note: "lunch" }),
    tx("t2", "food", 30, "expense", "2026-10-02", { categoryName: "Food", note: "dinner" }),
  ] });
  const list = () => page.evaluate(() => ({
    open: !document.getElementById("budgetRecordsModal").hidden,
    editing: !document.getElementById("editTxModal").hidden,
    rows: [...document.querySelectorAll("#budgetRecordsTbody tr")].map((tr) => tr.innerText.replace(/\s+/g, " ").trim()),
    summary: document.getElementById("budgetRecordsSummary").innerText.replace(/\s+/g, " "),
  }));
  const stored = async () => Object.keys(await docs(page, U + "transactions/"));
  // Tap a record (anywhere on it) to open its edit form.
  const tap = async (note) => {
    await page.locator("#budgetRecordsTbody tr", { hasText: note }).locator("td").first().click({ timeout: 5000 });
    await settle(page, 400); // on a phone the form slides up from below the screen first
  };
  // Whether a tap in the middle of this element reaches it (nothing on top of it).
  const onTop = (sel) => page.evaluate((sel) => {
    const el = document.querySelector(sel), r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !el.closest("[hidden]") && !!hit && el.contains(hit);
  }, sel);
  try {
    await view(page, "budget"); await settle(page, 300);
    await page.click('tr[data-category-id="food"] td:first-child');
    let s = await list();
    const rows = await page.evaluate(() => [...document.querySelectorAll("#budgetRecordsTbody tr")].map((tr) => ({ id: tr.dataset.id, buttons: tr.querySelectorAll("button").length, focusable: tr.tabIndex === 0 })));
    check("the budget's records have no buttons of their own; each one opens when tapped", s.open && rows.length === 2 && rows.every((r) => r.id && r.buttons === 0 && r.focusable), JSON.stringify(rows));

    await tap("lunch");
    const form = await page.evaluate(() => {
      const box = document.querySelector("#editTxModal .edit-modal").getBoundingClientRect();
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + 20);
      const shown = (id) => { const b = document.getElementById(id); return !!b && b.offsetParent !== null; };
      return {
        onTop: !!top && document.getElementById("editTxModal").contains(top), save: shown("editTxSaveBtn"), del: shown("editTxDeleteBtn"),
        category: document.getElementById("editTxCategory").value, amount: document.getElementById("editTxAmount").value,
        note: document.getElementById("editTxNote").value, date: document.getElementById("editTxDate").value,
      };
    });
    check("tapping a record opens its form over the budget's list", form.onTop && (await list()).open, JSON.stringify(form));
    check("the form holds that record", form.category === "food" && form.amount === "12.00" && form.note === "lunch" && form.date === "2026-10-30", JSON.stringify(form));
    check("the form has Save and Delete", form.save && form.del, JSON.stringify(form));

    await page.fill("#editTxAmount", "1550");
    await page.fill("#editTxNote", "lunch with Ali");
    await page.click("#editTxSaveBtn");
    await settle(page, 300);
    s = await list();
    const t1 = (await docs(page, U + "transactions/")).t1;
    check("saved: the record is changed", t1.amount === 15.5 && t1.note === "lunch with Ali", JSON.stringify(t1));
    check("the form closes and the budget's list stays open, showing the change", !s.editing && s.open && s.rows.some((r) => r.includes("RM15.50") && r.includes("lunch with Ali")), JSON.stringify(s.rows));
    check("the budget's totals follow (RM15.50 + RM30.00 spent)", s.summary.includes("RM45.50"), s.summary);

    // Keyboard: Enter on a focused record opens it too; Escape closes just the form.
    await page.focus('#budgetRecordsTbody tr[data-id="t2"]');
    await page.keyboard.press("Enter");
    await settle(page, 400);
    check("Enter on a record opens its form", (await list()).editing);
    await page.keyboard.press("Escape");
    s = await list();
    check("Escape closes just the form, back to the budget's list", !s.editing && s.open, JSON.stringify(s));

    // Delete in the form: asks first (above the form), Cancel keeps everything.
    await tap("dinner");
    await page.click("#editTxDeleteBtn");
    await settle(page, 300);
    check("Delete asks first, above the form", await onTop("#confirmYesBtn") && (await stored()).includes("t2"));
    await page.click("#confirmNoBtn", { timeout: 5000 });
    await settle(page, 300);
    check("Cancel: nothing deleted and the form stays open", (await list()).editing && (await stored()).includes("t2"));
    await page.click("#editTxDeleteBtn");
    await settle(page, 300);
    await page.click("#confirmYesBtn", { timeout: 5000 });
    await settle(page, 300);
    s = await list();
    check("confirmed: the record is deleted", !(await stored()).includes("t2"));
    check("the form closes; the record leaves the budget's list, which stays open, and the totals follow", !s.editing && s.open && s.rows.length === 1 && !s.rows.some((r) => r.includes("dinner")) && s.summary.includes("RM15.50"), JSON.stringify(s));
    check("Undo is offered above the budget's list", await onTop("#undoBtn"));
    await page.click("#undoBtn", { timeout: 5000 });
    await settle(page, 300);
    s = await list();
    check("Undo brings it back into the list and the totals", s.rows.length === 2 && s.rows.some((r) => r.includes("dinner")) && s.summary.includes("RM45.50"), JSON.stringify(s));

    // Offline the save only settles once the server has it: the form must not wait for that.
    await page.evaluate(() => { window.__OFFLINE = true; });
    await tap("dinner");
    await page.selectOption("#editTxCategory", "shop");
    await page.click("#editTxSaveBtn");
    await settle(page, 300);
    s = await list();
    check("offline: Save still closes the form", !s.editing && s.open, JSON.stringify(s));
    check("a record moved to another category leaves this budget's list", s.rows.length === 1 && !s.rows.some((r) => r.includes("dinner")), JSON.stringify(s.rows));
    await page.keyboard.press("Escape");
    check("Escape again closes the budget's list", !(await list()).open);
    check("no page errors", errors.length === 0, errors.join(" | "));
  } finally {
    await ctx.close();
  }
  check.done();
});

test("budget records: never scroll sideways, on a phone or a computer", async () => {
  const check = checks();
  const longNote = "Dinner-with-the-whole-team-after-the-quarterly-review-meeting-downtown-by-the-river";
  for (const width of [320, 393, 1280]) {
    const { ctx, page, errors } = await openApp(browser, base, { width, seed: [
      [U + "settings/preferences", { currencySymbol: "RM" }],
      cat("food", "Food", { budget: 600 }),
      tx("t1", "food", 12345.67, "expense", "2026-10-30", { note: "lunch" }),
      tx("t2", "food", 30, "revenue", "2026-10-21", { note: longNote }),
    ] });
    try {
      await view(page, "budget"); await settle(page, 300);
      await page.click('tr[data-category-id="food"] td:first-child');
      await settle(page, 400);
      const r = await page.evaluate(() => {
        const wrap = document.querySelector(".budget-records-table-wrap"), dialog = document.querySelector(".budget-records-modal");
        return { list: [wrap.scrollWidth, wrap.clientWidth], dialog: [dialog.scrollWidth, dialog.clientWidth], page: [document.documentElement.scrollWidth, innerWidth] };
      });
      const fits = ([content, box]) => content <= box;
      check(`${width}px: the records don't scroll sideways`, fits(r.list), JSON.stringify(r));
      check(`${width}px: nor do the dialog and the page`, fits(r.dialog) && fits(r.page), JSON.stringify(r));
      check(`${width}px: no page errors`, errors.length === 0, errors.join(" | "));
    } finally {
      await ctx.close();
    }
  }
  check.done();
});

// ── Deleting with Undo ──────────────────────────────────────────────────────

test("delete + Undo keeps a record's photos; they go once Undo expires", async () => {
  const check = checks();
  const { ctx, page, errors } = await openApp(browser, base, { seed: [cat("c1", "Food"),
    tx("t1", "c1", 12, "expense", "2026-10-30", { categoryName: "Food", note: "lunch", receiptCount: 1 }),
    [U + "transactions/t1/receipts/p1", { dataUrl: "data:image/png;base64,AAAA", createdAt: ts("2026-10-30T04:00:01Z") }]] });
  try {
    await view(page, "records"); await settle(page, 300);
    const del = async () => {
      await page.evaluate(() => document.querySelector('[data-action="delete-tx"][data-id="t1"]').click());
      await page.waitForSelector("#confirmToast:not([hidden])");
      await page.click("#confirmYesBtn"); await settle(page, 300);
    };
    await del();
    let keys = await storeKeys(page);
    check("delete keeps the photo during the Undo window", !keys.includes(U + "transactions/t1") && keys.includes(U + "transactions/t1/receipts/p1"));
    await page.click("#undoBtn"); await settle(page, 400);
    keys = await storeKeys(page);
    const realTimestamp = await page.evaluate(() => typeof window.__store.get("users/u1/transactions/t1")?.createdAt?.toMillis === "function");
    check("Undo brings back the record with its photo and timestamp", keys.includes(U + "transactions/t1") && keys.includes(U + "transactions/t1/receipts/p1") && realTimestamp);
    await del();
    await page.waitForTimeout(5800);
    keys = await storeKeys(page);
    const queue = await page.evaluate(() => localStorage.getItem("accountBook.receiptPurge"));
    check("after the Undo window the photo is deleted too", !keys.includes(U + "transactions/t1/receipts/p1") && !queue, queue || "");
    check("no page errors", errors.length === 0, errors.join(" | "));
  } finally {
    await ctx.close();
  }
  check.done();
});

// ── Backup import ───────────────────────────────────────────────────────────

test("import: links kept, junk dropped, no markup, no duplicates", async () => {
  const check = checks();
  const { ctx, page, errors } = await openApp(browser, base);
  try {
    await view(page, "settings"); await settle(page, 200);
    const backup = {
      categories: [{ id: "catA", name: "Food", budget: 300, monthlyBudgets: { "2026-10": 300 }, createdAt: "2026-08-01T00:00:00.000Z" }],
      transactions: [{ id: "txA", categoryId: "catA", amount: "12.50", type: "expense", dateISO: "2026-10-01", note: "Lunch", createdAt: { seconds: 1790000000, nanoseconds: 0 } }, { id: "bad", categoryId: "catA", amount: "abc" }],
      savingsGoals: [{ id: "g1", name: "Trip", target: 1000, contributions: [{ id: "k1", amount: 200, kind: "deposit", dateISO: "2026-09-01" }] }],
      templates: [{ id: "tp1", label: "Car", categoryId: "catA", amount: 50, type: "expense" }],
      settings: { currencySymbol: "<img src=x onerror=window.__pwned=1>" },
    };
    const file = { name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) };
    const importFile = async () => {
      await page.setInputFiles("#importJsonInput", file);
      await page.waitForSelector("#confirmToast:not([hidden])");
      const label = await page.textContent("#confirmYesBtn");
      await page.click("#confirmYesBtn"); await settle(page, 500);
      return label;
    };
    const label = await importFile();
    check("the confirm button says 'Restore'", label.trim() === "Restore", label);
    const cats = await docs(page, U + "categories/");
    const txs = await docs(page, U + "transactions/");
    const goals = await docs(page, U + "savingsGoals/");
    const settings = await page.evaluate(() => JSON.parse(JSON.stringify(window.__store.get("users/u1/settings/preferences") || {})));
    check("records keep their ids and stay linked to their category", !!cats.catA && !!txs.txA && txs.txA.categoryId === "catA" && txs.txA.amount === 12.5);
    const status = await page.textContent("#backupStatus");
    check("the invalid entry is skipped and reported", !txs.bad && /Skipped 1 invalid/.test(status), status);
    check("goal deposits and templates are restored", goals.g1?.contributions?.length === 1 && !!(await docs(page, U + "templates/")).tp1);
    check("the currency symbol can't inject markup", !/[<>]/.test(settings.currencySymbol || "") && !(await page.evaluate(() => window.__pwned)), settings.currencySymbol);
    await importFile();
    check("importing again doesn't duplicate anything",
      Object.keys(await docs(page, U + "categories/")).length === 1 && Object.keys(await docs(page, U + "transactions/")).length === 1);
    check("no page errors", errors.length === 0, errors.join(" | "));
  } finally {
    await ctx.close();
  }
  check.done();
});

// ── Dates after midnight ────────────────────────────────────────────────────

test("resumed after midnight: the default date moves to the new day", async () => {
  const check = checks();
  const { ctx, page } = await openApp(browser, base, { seed: [cat("c1", "Food")], now: "2026-10-31T23:59:00+08:00" });
  try {
    const before = await page.inputValue("#txDate");
    await ctx.clock.setFixedTime(new Date("2026-11-01T08:00:00+08:00"));
    await resume(page); await settle(page, 200);
    const afterResume = await page.inputValue("#txDate");
    check("Oct 31 → Nov 1 when the app comes back", before === "2026-10-31" && afterResume === "2026-11-01", `${before} → ${afterResume}`);
    await page.fill("#txDate", "2026-10-20");
    await ctx.clock.setFixedTime(new Date("2026-11-02T08:00:00+08:00"));
    await resume(page); await settle(page, 200);
    check("a date the user picked is left alone", (await page.inputValue("#txDate")) === "2026-10-20");
  } finally {
    await ctx.close();
  }
  check.done();
});

test("midnight with the app on the screen: today's date and the new month's budgets, also in a form left open", async () => {
  const check = checks();
  const { ctx, page } = await openApp(browser, base, {
    seed: [cat("c1", "Food", { budget: 500, monthlyBudgets: { "2026-08": 500, "2026-11": 700, "2026-12": 800 } })], now: "2026-10-31T23:59:59+08:00",
  });
  const at = async (time) => { await ctx.clock.setFixedTime(new Date(time)); await settle(page, 1300); };
  const form = async () => `${await page.inputValue("#categoryBudget")} ${/2026-\d\d/.exec(await page.textContent("#categoryBudgetHint"))}`;
  try {
    await view(page, "budget"); await page.click('[data-action="edit-category"]');
    check("October's amount is being edited", (await form()) === "500 2026-10", await form());
    await at("2026-11-01T00:00:59+08:00");
    check("the date of a new record", (await page.inputValue("#txDate")) === "2026-11-01", await page.inputValue("#txDate"));
    check("the Budget page", (await page.inputValue("#budgetMonth")) === "2026-11" && /700\.00/.test(await page.textContent("#categoryTbody")), await page.textContent("#categoryTbody"));
    check("the form has November's amount, so saving another name doesn't change it", (await form()) === "700 2026-11", await form());
    await page.fill("#categoryBudget", "650");
    await at("2026-12-01T00:00:59+08:00");
    check("an amount that was typed stays", (await form()) === "650 2026-12", await form());
  } finally {
    await ctx.close();
  }
  check.done();
});

// ── Layout ──────────────────────────────────────────────────────────────────

test("layout on a phone: fits the screen, no iOS zoom, translated labels, readable dark mode", async () => {
  const check = checks();
  const { ctx, page, requests } = await openApp(browser, base, { seed: [cat("c1", "Food"),
    tx("t1", "c1", 12, "expense", "2026-10-30", { categoryName: "Food", note: "lunch" })], lang: "zh", theme: "dark" });
  try {
    const fonts = requests.filter((u) => u.includes("fonts.googleapis.com"));
    check("the unused Orbitron font isn't requested", fonts.length > 0 && !fonts.some((u) => /Orbitron/.test(u)), fonts[0] || "no font request");
    const views = await page.evaluate(() => [...document.querySelectorAll(".sidebar-item")].map((b) => b.dataset.view));
    const small = [];
    let widest = 0;
    for (const v of views) {
      await view(page, v); await settle(page, 150);
      const r = await page.evaluate(() => ({
        w: document.documentElement.scrollWidth,
        small: [...document.querySelectorAll("input, select, textarea")]
          .filter((el) => el.offsetParent !== null && !["file", "checkbox", "radio"].includes(el.type) && parseFloat(getComputedStyle(el).fontSize) < 16)
          .map((el) => `${el.id || el.className || el.tagName}:${getComputedStyle(el).fontSize}`),
      }));
      widest = Math.max(widest, r.w);
      if (r.small.length) small.push(`${v}: ${r.small.join(", ")}`);
      if (v === "stats") check("Statistics fits the 393px screen", r.w <= 393, `scrollWidth ${r.w}`);
    }
    check("every visible field is at least 16px (no iOS zoom)", small.length === 0, small.join(" | "));
    check("no screen scrolls sideways", widest <= 393, `widest ${widest}`);
    await view(page, "records"); await settle(page, 200);
    const label = await page.evaluate(() => document.querySelector("td[data-label]")?.getAttribute("data-label"));
    check("record card labels are translated", label === "日期", label);
    const bg = await page.evaluate(() => { const b = document.querySelector('[data-action="delete-tx"]'); return b ? getComputedStyle(b).backgroundColor : ""; });
    check("dark-mode Delete button uses the deeper red", bg === "rgb(185, 28, 28)", bg);
  } finally {
    await ctx.close();
  }
  check.done();
});

test("header logo: the app's own icon, kept through translation and cached for offline", async () => {
  const check = checks();
  for (const [lang, title, menu] of [["en", "Account Book", "Menu"], ["zh", "记账本", "菜单"]]) {
    const { ctx, page } = await openApp(browser, base, { seed: [cat("c1", "Food")], lang });
    try {
      const r = await page.evaluate(async () => {
        const icon = document.querySelector('link[rel="icon"][type="image/svg+xml"]').getAttribute("href");
        const logos = [".app-header h1 img", ".sidebar-header h2 img"].map((s) => {
          const img = document.querySelector(s);
          return img && { src: img.getAttribute("src"), alt: img.getAttribute("alt"), loaded: img.complete && img.naturalWidth > 0 };
        });
        const sw = await (await fetch("./sw.js")).text();
        return {
          icon, logos, precached: sw.includes(`"${icon}"`),
          title: document.querySelector(".app-header h1").textContent.trim(),
          menu: document.querySelector(".sidebar-header h2").textContent.trim(),
        };
      });
      check(`${lang}: header and menu show the app icon (the browser icon's file)`, r.logos.every((l) => l && l.src === r.icon), JSON.stringify(r.logos));
      check(`${lang}: the icon loads`, r.logos.every((l) => l?.loaded));
      check(`${lang}: decorative (empty alt), headings read "${title}" / "${menu}"`,
        r.logos.every((l) => l?.alt === "") && r.title === title && r.menu === menu, `${r.title} / ${r.menu}`);
      if (lang === "en") check("the icon is in the service worker's offline cache", r.precached, r.icon);
    } finally {
      await ctx.close();
    }
  }
  check.done();
});

// ── Adding records ──────────────────────────────────────────────────────────

const formSeed = [cat("c1", "Food"), cat("c2", "Transport"), cat("c3", "Rental"),
  [U + "settings/preferences", { currencySymbol: "RM" }],
  [U + "templates/tp1", { label: "Car wash", categoryId: "c2", categoryName: "Transport", type: "expense", amount: 15, note: "car wash", createdAt: ts("2026-09-01T00:00:00Z") }],
  [U + "templates/tp2", { label: "Petrol", categoryId: "c2", categoryName: "Transport", type: "expense", amount: 0, note: "petrol", createdAt: ts("2026-09-02T00:00:00Z") }]];

test("add record: instant save, feedback, Undo, offline, photos", async () => {
  const check = checks();
  const { ctx, page, errors } = await openApp(browser, base, { seed: formSeed });
  try {
    const btn = await page.evaluate(() => { const r = document.getElementById("txSubmitBtn").getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
    check("Record is on screen without scrolling", btn.bottom <= 852 && btn.top > 0, JSON.stringify(btn));
    await page.type("#txAmount", "0");
    await page.click("#txSubmitBtn"); await settle(page, 200);
    const err = await page.evaluate(() => { const e = document.getElementById("txFormError"); return e.hidden ? "" : e.textContent; });
    check("amount 0.00: message next to the button, nothing saved", /greater than 0/.test(err) && Object.keys(await docs(page, U + "transactions/")).length === 0, err);
    await page.fill("#txAmount", "");
    await page.selectOption("#txCategory", "c2");
    await page.type("#txAmount", "1250");
    await page.fill("#txNote", "grab home");
    await page.click("#txSubmitBtn"); await settle(page);
    let txs = Object.values(await docs(page, U + "transactions/"));
    const toast = await page.textContent("#undoText");
    check("saved with 'Saved RM12.50 · Transport' and the form cleared",
      txs.length === 1 && txs[0].amount === 12.5 && txs[0].note === "grab home" && /Saved RM12\.50 · Transport/.test(toast)
      && (await page.inputValue("#txAmount")) === "" && (await page.inputValue("#txNote")) === "", toast);
    check("the error message is gone after a good save", await page.evaluate(() => document.getElementById("txFormError").hidden));
    await page.click("#undoBtn"); await settle(page);
    check("Undo on 'Saved' removes the record", Object.keys(await docs(page, U + "transactions/")).length === 0);
    await page.evaluate(() => { window.__OFFLINE = true; });
    await page.type("#txAmount", "500");
    await page.click("#txSubmitBtn"); await settle(page);
    await page.type("#txAmount", "300");
    await page.click("#txSubmitBtn"); await settle(page);
    txs = Object.values(await docs(page, U + "transactions/"));
    const disabled = await page.evaluate(() => document.getElementById("txSubmitBtn").disabled);
    check("offline: two records in a row, the button stays usable", txs.length === 2 && !disabled && txs.map((t) => t.amount).sort().join() === "3,5", JSON.stringify(txs.map((t) => t.amount)));
    await page.evaluate(() => { window.__OFFLINE = false; });
    await page.setInputFiles("#txReceiptInput", { name: "r.png", mimeType: "image/png", buffer: PNG });
    await page.waitForFunction(() => document.querySelectorAll("#txReceiptPreview .receipt-thumb").length === 1, null, { timeout: 5000 });
    await page.type("#txAmount", "990");
    await page.click("#txSubmitBtn"); await settle(page);
    const withPhoto = Object.entries(await docs(page, U + "transactions/")).find(([, t]) => t.amount === 9.9);
    const photos = withPhoto ? (await storeKeys(page)).filter((k) => k.startsWith(`${U}transactions/${withPhoto[0]}/receipts/`)).length : 0;
    check("a photo is saved with its record", !!withPhoto && withPhoto[1].receiptCount === 1 && photos === 1, `photos=${photos}`);
    check("no page errors", errors.length === 0, errors.join(" | "));
  } finally {
    await ctx.close();
  }
  check.done();
});

test("add record: last category remembered, one-tap templates", async () => {
  const check = checks();
  const { ctx, page, errors } = await openApp(browser, base, { seed: formSeed, local: { "accountBook.lastCategory": "c3" } });
  try {
    check("the form opens on the last category", (await page.inputValue("#txCategory")) === "c3");
    await page.click('.template-chip[data-id="tp1"]'); await settle(page);
    const txs = Object.values(await docs(page, U + "transactions/"));
    check("a template with an amount records in one tap", txs.length === 1 && txs[0].amount === 15 && txs[0].categoryId === "c2" && /Saved RM15\.00/.test(await page.textContent("#undoText")));
    await page.click('.template-chip[data-id="tp2"]'); await settle(page);
    check("a template without an amount fills the form",
      Object.keys(await docs(page, U + "transactions/")).length === 1 && (await page.inputValue("#txNote")) === "petrol" && (await page.inputValue("#txCategory")) === "c2");
    check("no page errors", errors.length === 0, errors.join(" | "));
  } finally {
    await ctx.close();
  }
  check.done();
});

// ── Assistant ───────────────────────────────────────────────────────────────

test("assistant: amounts, dates, Chinese numbers, notes, Undo", async () => {
  const check = checks();
  const { ctx, page, errors } = await openApp(browser, base, { seed: formSeed });
  try {
    await page.click("#assistantBarBtn"); await settle(page, 200);
    const say = async (text) => {
      const before = new Set(Object.keys(await docs(page, U + "transactions/")));
      await page.fill("#assistantInput", text);
      await page.click("#assistantSendBtn"); await settle(page, 500);
      return Object.entries(await docs(page, U + "transactions/")).filter(([id]) => !before.has(id)).map(([, t]) => t);
    };
    let r = await say("rent 1,200");
    check("'rent 1,200' → one record of 1200", r.length === 1 && r[0].amount === 1200, JSON.stringify(r.map((t) => t.amount)));
    r = await say("3月5日 加油 50");
    check("'3月5日 加油 50' → RM50 on 2026-03-05", r.length === 1 && r[0].amount === 50 && r[0].dateISO === "2026-03-05", JSON.stringify(r.map((t) => [t.amount, t.dateISO])));
    r = await say("午饭一百零五块");
    check("'午饭一百零五块' → 105", r.length === 1 && r[0].amount === 105, JSON.stringify(r.map((t) => t.amount)));
    r = await say("今天吃鸡饭18块");
    check("'今天吃鸡饭18块' keeps the user's words as the note", r.length === 1 && r[0].amount === 18 && /鸡饭/.test(r[0].note), JSON.stringify(r.map((t) => t.note)));
    r = await say("lunch 12, coffee 5");
    const toast = await page.textContent("#undoText");
    check("'lunch 12, coffee 5' → two records, one toast", r.length === 2 && r.map((t) => t.amount).sort((a, b) => a - b).join() === "5,12" && /Saved 2 records/.test(toast), toast);
    await page.click("#undoBtn"); await settle(page);
    const left = Object.values(await docs(page, U + "transactions/")).map((t) => t.amount).sort((a, b) => a - b);
    check("Undo (above the open assistant) removes both", !left.includes(12) && !left.includes(5) && left.length === 4, JSON.stringify(left));
    r = await say("sandwich 8");
    check("'sandwich 8' isn't split at 'and'", r.length === 1 && r[0].amount === 8 && /sandwich/.test(r[0].note), JSON.stringify(r.map((t) => [t.amount, t.note])));
    check("no page errors", errors.length === 0, errors.join(" | "));
  } finally {
    await ctx.close();
  }
  check.done();
});

// ── Launch and charts ───────────────────────────────────────────────────────

test("launch: theme and language applied before app.js arrives", async () => {
  const check = checks();
  const { ctx, page, requests } = await openApp(browser, base, { seed: formSeed, lang: "zh", theme: "dark", block: ["/app.js"], waitSignedIn: false });
  try {
    await page.waitForTimeout(800);
    const s = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      hidden: document.documentElement.classList.contains("i18n-pending"),
      title: document.querySelector(".app-header h1").textContent.trim(),
      langBtn: document.querySelector(".lang-toggle-label").textContent,
    }));
    check("dark theme, Chinese text, page visible without app.js", s.theme === "dark" && !s.hidden && s.title === "记账本" && s.langBtn === "EN", JSON.stringify(s));
    check("the Firebase SDK is preloaded from the start", requests.some((u) => u.includes("firebase-firestore.js")));
  } finally {
    await ctx.close();
  }
  check.done();
});

// Notes when the launch screen is first drawn, starts to go and is gone (ms since the
// page began loading), and what was drawn when app.js said it was ready.
const WATCH_SPLASH = `(${() => {
  const s = (window.__splash = {});
  // How it looks: background, and how visible the colour layer and the logo are.
  const look = () => {
    const el = document.getElementById("splash"), st = getComputedStyle(el);
    return {
      bg: st.backgroundColor, image: st.backgroundImage.slice(0, 15),
      colours: +getComputedStyle(el, "::before").opacity, logo: +getComputedStyle(el.querySelector(".splash-logo")).opacity,
      ui: ["authCard", "appContent"].some((id) => { const box = document.getElementById(id); return !!box && !box.hidden; }),
      fading: document.getAnimations().find((a) => a.animationName === "splash-fade-in" && a.effect.target.matches(".splash-logo"))?.currentTime,
    };
  };
  const firstFrame = () => {
    if (!document.getElementById("splash")) return requestAnimationFrame(firstFrame);
    s.shown = performance.now();
    s.first = look();
  };
  requestAnimationFrame(firstFrame);
  document.addEventListener("app-ready", () => {
    s.ready = performance.now();
    s.categoriesAtReady = document.querySelectorAll('#txCategory option[value]:not([value=""])').length;
  });
  new MutationObserver(() => {
    const c = document.documentElement.classList;
    if (c.contains("splash-leaving") && s.leaving == null) { s.leaving = performance.now(); s.atLeaving = look(); }
    if (c.contains("splash-gone") && s.gone == null) s.gone = performance.now();
  }).observe(document, { attributes: true, subtree: true, attributeFilter: ["class"] });
}})();`;
// Opened from the iPhone home screen.
const IOS_APP = `Object.defineProperty(Navigator.prototype, "standalone", { get: () => true, configurable: true });`;
// The live site's host stands in for this test server's in firebase-config.js, so the
// home-screen app signs in by going to Google directly here too.
const directGoogleHere = (base) => [["**/firebase-config.js*", async (route) => {
  const response = await route.fetch();
  const host = new URL(base).host;
  route.fulfill({ response, body: (await response.text()).replace('["accbook.vercel.app"]', `["accbook.vercel.app", "${host}"]`) });
}]];

test("launch screen: the logo first, gone once the first page is drawn, never stuck", async () => {
  const check = checks();
  const seed = [...formSeed, tx("t1", "c1", 12, "expense", "2026-10-30", { categoryName: "Food" })];
  const cases = [
    ["signed in", { seed }, "Account Book"],
    ["signed in, Chinese", { seed, lang: "zh" }, "记账本"],
    ["signed out", { seed, init: WATCH_SPLASH + "window.__SIGNED_OUT = true;" }, "Account Book"],
    ["iPhone home-screen app", { seed, init: WATCH_SPLASH + IOS_APP }, "Account Book"],
    // As on the live site, where Firebase's popup/redirect helper never answers in the
    // home-screen app: Auth used to wait 5 s for it on every launch.
    ["iPhone home-screen app, Firebase's sign-in helper never answering",
      { seed, init: WATCH_SPLASH + IOS_APP + "window.__AUTH_HELPER_NEVER_ANSWERS = true;", routes: directGoogleHere(base) }, "Account Book"],
    // The rest of the page arrives 600 ms after the logo is drawn: the minimum time still
    // counts from the logo, not from when the rest arrived.
    ["page arriving in pieces", { seed, path: "?arrive=slow" }, "Account Book"],
    // Past the 4 s mark with nothing drawn: it must wait rather than uncover just the header.
    ["Firebase Auth answers after 6 s", { seed, init: WATCH_SPLASH + "window.__AUTH_DELAY = 6000;" }, "Account Book"],
    // Thousands of records: Firebase reads them from the phone one by one, for seconds.
    ["the records take long", { seed, init: WATCH_SPLASH + `window.__HELD = ["${U}transactions"];` }, "Account Book"],
  ];
  for (const [label, opts, name] of cases) {
    const { ctx, page, errors } = await openApp(browser, base, { init: WATCH_SPLASH, ...opts, waitSignedIn: false });
    try {
      const start = await page.evaluate(() => {
        const splash = document.getElementById("splash"), r = splash?.getBoundingClientRect();
        const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
        return {
          covers: !!r && r.width === innerWidth && r.height === innerHeight && splash.contains(top),
          shown: !!splash && getComputedStyle(splash).visibility === "visible",
          pagePending: document.documentElement.classList.contains("i18n-pending"),
          logo: splash?.querySelector(".splash-logo").getBoundingClientRect().width,
          name: [...(splash?.querySelectorAll(".splash-name span") || [])].filter((el) => el.offsetParent !== null).map((el) => el.textContent).join(),
        };
      });
      check(`${label}: the logo covers the screen as the page opens`, start.covers && start.shown && start.logo > 100, JSON.stringify(start));
      check(`${label}: the name under it is "${name}"`, start.name === name, start.name);

      await page.waitForFunction(() => window.__splash.gone != null, null, { timeout: 12000 });
      const s = await page.evaluate(() => ({ ...window.__splash, inDom: !!document.getElementById("splash"), signIn: !document.getElementById("authCard").hidden }));
      const t = JSON.stringify(s, (k, v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v));
      check(`${label}: taken out of the page after its fade`, !s.inDom && s.gone - s.leaving >= 300, t);
      if (label.startsWith("iPhone home-screen app")) {
        // Same plain white as the iOS launch image and the frame iOS shows before the page draws.
        // (On a busy machine it can be a frame or two into the fade by the time it is looked at.)
        check(`${label}: the first frame is plain white`, s.first.bg === "rgb(255, 255, 255)" && s.first.image === "none" && s.first.colours === s.first.logo && (s.first.logo < 0.1 || s.first.fading > 0), t);
        check(`${label}: then the colours and the logo fade in`, s.atLeaving.colours === 1 && s.atLeaving.logo === 1, t);
      } else {
        check(`${label}: colours and logo from the first frame`, s.first.image === "radial-gradient" && s.first.logo === 1, t);
      }
      check(`${label}: on screen at least ~0.8 s, so it doesn't just flash by`, s.leaving - s.shown >= 750, t);
      check(`${label}: the app is drawn underneath when it goes`, s.atLeaving.ui, t);
      check(`${label}: goes right after that once the app is ready`, s.ready != null && s.leaving - Math.max(s.ready, s.shown + 800) < 300, t);
      if (label === "signed out") check(`${label}: the sign-in form is what's underneath`, s.signIn, t);
      else check(`${label}: Add Record has its categories before it goes`, s.categoriesAtReady >= 1, t);
      if (label === "the records take long") check(`${label}: doesn't wait for them`, s.leaving - s.shown < 2000, t);
      if (label === "Firebase Auth answers after 6 s") check(`${label}: waits for it (no page with only the header at 4 s)`, s.leaving > 6000, t);
      if (label.endsWith("never answering")) check(`${label}: doesn't wait for it`, s.leaving - s.shown < 2000, t);
      check(`${label}: no "didn't load" message`, !(await page.evaluate(() => document.documentElement.classList.contains("splash-failed"))));
      check(`${label}: no page errors`, errors.length === 0, errors.join(" | "));
    } finally {
      await ctx.close();
    }
  }
  check.done();
});

test("launch screen: when the app can't start, it says so and offers a reload (never just the header)", async () => {
  const check = checks();
  for (const [label, opts, failed] of [
    // Firebase Auth wedged (on iPhone: IndexedDB closed under its first read).
    ["Firebase Auth never answers", { init: WATCH_SPLASH + "window.__AUTH_DELAY = Infinity;" }, /stuck at: sign-in check/],
    // boot.js blocked too, so the page stays hidden for translation: the logo still shows.
    ["app.js doesn't load", { lang: "zh", block: ["/app.js", "/js/boot.js"] }, /app\.js didn't start.*failed to load app\.js/],
  ]) {
    const { ctx, page } = await openApp(browser, base, { seed: formSeed, init: WATCH_SPLASH, ...opts, waitSignedIn: false });
    try {
      await page.waitForTimeout(5000);
      const mid = await page.evaluate(() => ({
        logo: !!document.getElementById("splash") && !document.documentElement.classList.contains("splash-leaving"),
        problem: document.documentElement.classList.contains("splash-failed"),
      }));
      check(`${label}: still the logo (loading) at 5 s, not an empty page`, mid.logo && !mid.problem, JSON.stringify(mid));

      await page.waitForFunction(() => document.documentElement.classList.contains("splash-failed"), null, { timeout: 14000 });
      const r = await page.evaluate(() => {
        const visible = (el) => !!el && el.offsetParent !== null, splash = document.getElementById("splash");
        const shownText = (sel) => [...document.querySelectorAll(sel)].filter(visible).map((el) => el.textContent).join();
        return {
          after: Math.round(performance.now() - window.__splash.shown),
          message: shownText("#splash .splash-problem p:first-child span"), button: shownText("#splash .splash-reload span"),
          error: document.getElementById("splashError").textContent,
          covers: splash.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2)), ariaHidden: splash.getAttribute("aria-hidden"),
        };
      });
      check(`${label}: after ~15 s it says it's taking longer than usual, with a Reload button`, r.after >= 14900 && r.message.length > 10 && /^(Reload|重新加载)$/.test(r.button), JSON.stringify(r));
      check(`${label}: still covering the page, and now read out by screen readers`, r.covers && r.ariaHidden === null, JSON.stringify(r));
      check(`${label}: it says where start-up stopped`, failed.test(r.error), r.error);

      await page.evaluate(() => { window.__beforeReload = true; });
      await Promise.all([page.waitForEvent("load"), page.click(".splash-reload")]);
      check(`${label}: Reload reloads the page`, await page.evaluate(() => window.__beforeReload !== true));
    } finally {
      await ctx.close();
    }
  }
  check.done();
});

test("Firebase Auth: the session in localStorage, not IndexedDB (which iOS can close mid-start); its popup/redirect helper only where it's used", async () => {
  const check = checks();
  for (const [label, opts, helper] of [
    // Browsers sign in with Firebase's popup (or its redirect).
    ["a browser", {}, true],
    // The home-screen app goes to Google itself. Firebase's helper never answers there,
    // and Auth waited 5 s for it on every launch.
    ["the iPhone home-screen app", { init: "window.__SIGNED_OUT = true;" + IOS_APP, routes: directGoogleHere(base) }, false],
  ]) {
    const { ctx, page } = await openApp(browser, base, { seed: formSeed, init: "window.__SIGNED_OUT = true;", ...opts, waitSignedIn: false });
    try {
      await page.waitForFunction(() => !document.getElementById("authCard").hidden);
      const r = await page.evaluate(() => ({
        persistence: window.__authInit.persistence.map((p) => p.type), helper: !!window.__authInit.popupRedirectResolver,
        error: document.getElementById("authError").hidden ? "" : document.getElementById("authError").textContent,
      }));
      check(`${label}: localStorage first, sessionStorage as fallback, no IndexedDB`, r.persistence.join() === "LOCAL,SESSION", r.persistence.join());
      check(`${label}: Firebase's popup/redirect helper ${helper ? "set up" : "not loaded"}`, r.helper === helper);
      check(`${label}: no sign-in error at launch`, r.error === "", r.error);
    } finally {
      await ctx.close();
    }
  }
  check.done();
});

// A Google ID token as Google would send it (the app only reads its claims; Firebase checks it).
const idToken = (claims) => ["{\"alg\":\"RS256\"}", JSON.stringify(claims)].map((p) => Buffer.from(p).toString("base64url")).join(".") + ".sig";
const NOW = Date.parse("2026-10-31T10:00:00+08:00"); // openApp's fixed clock

test("Google sign-in in the iPhone home-screen app: off to Google, back with a token, signed in", async () => {
  const check = checks();
  const asked = [];
  // Stand-in for Google: notes what it was asked, then sends the user back with a token.
  const google = ["https://accounts.google.com/**", (route) => {
    const url = new URL(route.request().url());
    asked.push(url);
    const q = url.searchParams;
    const back = `${q.get("redirect_uri")}#id_token=${idToken({ nonce: q.get("nonce"), email: "me@example.com" })}&state=${q.get("state")}&authuser=0`;
    route.fulfill({ status: 302, headers: { location: back } });
  }];
  const { ctx, page, errors } = await openApp(browser, base, {
    seed: formSeed, init: "window.__SIGNED_OUT = true;" + IOS_APP, routes: [...directGoogleHere(base), google], waitSignedIn: false,
  });
  try {
    await page.waitForFunction(() => !document.getElementById("authCard").hidden);
    await page.click("#googleBtn");
    // Through Google and /__/auth/handler and back: wait for the app itself, signed in.
    await page.waitForFunction(() => {
      const box = document.getElementById("appContent");
      return location.pathname === "/" && !!box && !box.hidden;
    }, null, { timeout: 10000 });
    const q = asked[0]?.searchParams;
    check("goes to Google once, for an ID token for Firebase's web client", asked.length === 1 && q.get("response_type") === "id_token"
      && q.get("client_id") === "152621770538-uq82t2jcpt5dghp2nudr8qeen7o4ubtc.apps.googleusercontent.com"
      && q.get("scope") === "openid email profile" && /^[0-9a-f]{32}$/.test(q.get("state")) && /^[0-9a-f]{32}$/.test(q.get("nonce")), asked.map(String).join(" | "));
    check("comes back to /__/auth/handler on this site", q?.get("redirect_uri") === new URL("__/auth/handler", base).href, q?.get("redirect_uri"));
    const r = await page.evaluate(() => ({
      calls: window.__authCalls || [], url: location.href, status: document.getElementById("authStatus").textContent,
      left: ["accountBook.googleSignIn", "accountBook.googleReturn"].filter((k) => localStorage.getItem(k) !== null),
    }));
    check("signs in to Firebase with Google's token, not the popup or Firebase's redirect", r.calls.length === 1 && r.calls[0].startsWith("credential:") && r.calls[0].includes("."), r.calls.join());
    check("signed in, back on the app's own address (the token isn't left in it)", /Signed in/.test(r.status) && r.url === base, `${r.status} | ${r.url}`);
    check("nothing about the sign-in is left in storage", r.left.length === 0, r.left.join());
    check("no page errors", errors.length === 0, errors.join(" | "));
  } finally {
    await ctx.close();
  }

  // A browser keeps Firebase's popup.
  const tab = await openApp(browser, base, { seed: formSeed, init: "window.__SIGNED_OUT = true;", routes: directGoogleHere(base), waitSignedIn: false });
  try {
    await tab.page.waitForFunction(() => !document.getElementById("authCard").hidden);
    await tab.page.click("#googleBtn");
    await tab.page.waitForFunction(() => (window.__authCalls || []).length > 0, null, { timeout: 5000 });
    const calls = await tab.page.evaluate(() => window.__authCalls);
    check("a browser signs in with Firebase's popup", calls.join() === "popup", calls.join());
  } finally {
    await tab.ctx.close();
  }
  check.done();
});

test("Google sign-in that doesn't come back right says so and signs nobody in", async () => {
  const check = checks();
  const pending = JSON.stringify({ state: "s1", nonce: "n1", at: NOW });
  const cases = [
    // Left for Google, came back without finishing (e.g. tapped Done).
    ["came back without finishing", { "accountBook.googleSignIn": pending }, true],
    // A token that doesn't answer this app's request is refused.
    ["a token for someone else's request", { "accountBook.googleSignIn": pending, "accountBook.googleReturn": `id_token=${idToken({ nonce: "n1" })}&state=other` }, true],
    ["a replayed token (wrong nonce)", { "accountBook.googleSignIn": pending, "accountBook.googleReturn": `id_token=${idToken({ nonce: "old" })}&state=s1` }, true],
    ["Google refused", { "accountBook.googleSignIn": pending, "accountBook.googleReturn": "error=access_denied&state=s1" }, true],
    // Firebase's own redirect (browsers whose popups are blocked) without a result.
    ["a Firebase redirect without a result", { "accountBook.googleRedirect": "1" }, true],
    // Started an hour ago and never finished: old news, nothing to say.
    ["an old unfinished sign-in", { "accountBook.googleSignIn": JSON.stringify({ state: "s1", nonce: "n1", at: NOW - 3600e3 }) }, false],
    ["a normal launch", {}, false],
  ];
  for (const [label, local, says] of cases) {
    // The note is written before each page load; only the first load matters here.
    const { ctx, page, errors } = await openApp(browser, base, { seed: formSeed, init: "window.__SIGNED_OUT = true;" + IOS_APP, local, waitSignedIn: false });
    try {
      await page.waitForFunction(() => !document.getElementById("authCard").hidden || !document.getElementById("appContent").hidden);
      const r = await page.evaluate(() => ({
        error: document.getElementById("authError").hidden ? "" : document.getElementById("authError").textContent,
        calls: window.__authCalls || [], signedIn: !document.getElementById("appContent").hidden,
      }));
      check(`${label}: nobody is signed in`, r.calls.length === 0 && !r.signedIn, r.calls.join());
      check(`${label}: ${says ? "says Google sign-in didn't finish" : "says nothing"}`, says ? /didn't finish/.test(r.error) : r.error === "", r.error);
      check(`${label}: no page errors`, errors.length === 0, errors.join(" | "));
    } finally {
      await ctx.close();
    }
  }
  check.done();
});

test("charts: Chart.js loads from the site only when a chart screen opens", async () => {
  const check = checks();
  const { ctx, page, requests, errors } = await openApp(browser, base, { seed: [...formSeed, tx("t1", "c1", 20, "expense", "2026-10-20", { categoryName: "Food" })] });
  try {
    const chartRequests = () => requests.filter((u) => /chart\.umd\.js|esm\.sh|jsdelivr/.test(u));
    // How much of a chart's canvas has something on it.
    const inked = (id) => page.evaluate((id) => {
      const { width, height } = document.getElementById(id);
      const { data } = document.getElementById(id).getContext("2d").getImageData(0, 0, width, height);
      return data.filter((_, i) => i % 4 === 3).filter(Boolean).length / (width * height);
    }, id);
    await page.clock.setSystemTime(new Date("2026-10-31T02:00:00Z")); // charts grow in by a clock that runs
    check("not downloaded at launch", chartRequests().length === 0, chartRequests().join(", "));
    await view(page, "stats");
    await page.waitForFunction(() => !!window.Chart, null, { timeout: 5000 }).catch(() => {});
    await settle(page, 400);
    const drawn = await page.evaluate(() => !!(window.Chart?.getChart && window.Chart.getChart("statsChart")));
    check("Statistics loads it once from vendor/ and draws the chart", chartRequests().length === 1 && /vendor\/chart\.umd\.js/.test(chartRequests()[0]) && drawn, chartRequests().join(", "));
    await settle(page, 1200);
    check("the ring is on screen", (await inked("statsChart")) > 0.2, String(await inked("statsChart")));
    await view(page, "dashboard"); await settle(page, 1500);
    for (const id of ["cashflowChart", "trendChart"]) check(`${id} is on screen`, (await inked(id)) > 0.02, String(await inked(id)));
    check("Dashboard reuses it", chartRequests().length === 1 && await page.evaluate(() => !!window.Chart.getChart("trendChart")));
    check("no page errors", errors.length === 0, errors.join(" | "));
  } finally {
    await ctx.close();
  }
  check.done();
});

test("statistics doughnut: fills the card on a phone and fits a 320px screen", async () => {
  const check = checks();
  const seed = [...formSeed];
  ["Food", "Transport", "Rental"].forEach((name, i) => seed.push(tx("s" + i, "c" + (i + 1), 100 + i * 37.5, "expense", "2026-10-1" + i, { categoryName: name })));
  for (const width of [393, 320]) {
    const { ctx, page, errors } = await openApp(browser, base, { seed, width });
    try {
      await view(page, "stats");
      await page.waitForFunction(() => window.Chart?.getChart?.("statsChart"), null, { timeout: 5000 });
      await settle(page, 300);
      const r = await page.evaluate(() => {
        const chart = window.Chart.getChart("statsChart");
        const arc = chart.getDatasetMeta(0).data[0];
        return { outer: Math.round(arc.outerRadius), legend: chart.options.plugins.legend.display, scrollW: document.documentElement.scrollWidth };
      });
      if (width === 393) {
        check("the doughnut is large on a phone (was ~36px radius)", r.outer >= 100, `outer radius ${r.outer}`);
        check("no legend inside the chart (the chips below are the legend)", r.legend === false);
      }
      check(`Statistics doesn't scroll sideways at ${width}px`, r.scrollW <= width, `scrollWidth ${r.scrollW}`);
      check(`no page errors at ${width}px`, errors.length === 0, errors.join(" | "));
    } finally {
      await ctx.close();
    }
  }
  check.done();
});

// ── Budget alerts ───────────────────────────────────────────────────────────

test("budget alerts are shown through the service worker (needed on iPhone)", async () => {
  const check = checks();
  const init = () => {
    window.__shown = [];
    // Headless Chromium always reports "denied"; act as if the user allowed alerts.
    try { Object.defineProperty(Notification, "permission", { get: () => "granted" }); } catch {}
    const reg = { showNotification: (title, opts) => { window.__shown.push({ title, body: opts && opts.body }); return Promise.resolve(); } };
    if (navigator.serviceWorker) navigator.serviceWorker.getRegistration = () => Promise.resolve(reg);
  };
  const { ctx, page, errors } = await openApp(browser, base, {
    seed: [...formSeed.filter(([p]) => !p.includes("categories/c1")),
      cat("c1", "Food", { budget: 100, monthlyBudgets: { "2026-10": 100 } }),
      tx("t1", "c1", 130, "expense", "2026-10-20", { categoryName: "Food" })],
    local: { "accountBook.budgetAlerts": "on" }, init,
  });
  try {
    await view(page, "dashboard"); await settle(page, 600);
    const shown = await page.evaluate(() => window.__shown);
    check("an over-budget alert goes through the service worker", shown.length >= 1 && /Budget exceeded/.test(shown[0].title) && /Food/.test(shown[0].body), JSON.stringify(shown));
    check("no page errors", errors.length === 0, errors.join(" | "));
  } finally {
    await ctx.close();
  }
  check.done();
});
