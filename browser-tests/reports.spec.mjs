// What the app works out from the records: budgets and their alerts, Statistics, the
// Dashboard and the monthly report.
import { appTests, view, addForm, pick, picked, openRecord, deleteRecord, editCategory, settle, resume, U, ts, cat } from "./lib.mjs";

const app = appTests();
const RM = [U + "settings/preferences", { currencySymbol: "RM" }];
let n = 0;
const tx = (categoryId, amount, dateISO, { type = "expense", note = "", categoryName = "" } = {}) =>
  [`${U}transactions/t${++n}`, { categoryId, categoryName, type, amount, note, dateISO, createdAt: ts(dateISO + "T03:00:00Z") }];
const income = (categoryId, amount, dateISO) => tx(categoryId, amount, dateISO, { type: "revenue" });
const monthly = (id, name, budget, from = "2026-08") => cat(id, name, { budget, monthlyBudgets: { [from]: budget } });

const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, " ").trim();
const all = (page, selector) => page.$$eval(selector, (els) => els.map((el) => el.textContent.replace(/\s+/g, " ").trim()));
const add = async (page, amount, categoryId) => {
  await view(page, "record");
  if (categoryId) await pick(page, "#txCategory", categoryId);
  await page.fill("#txAmount", amount); await page.keyboard.press("Enter"); await settle(page, 250);
};

// ── Budgets and alerts ──────────────────────────────────────────────────────

// Notifications as allowed by the user; what is shown is kept over a reload.
const ALERTS = {
  local: { "accountBook.budgetAlerts": "on" },
  init: () => {
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    const showNotification = async (title, { body }) => { sessionStorage.shown = (sessionStorage.shown || "") + `${title}: ${body}\n`; };
    navigator.serviceWorker.getRegistration = async () => ({ showNotification });
  },
};
const alerts = (page) => page.evaluate(() => { const s = sessionStorage.shown || ""; sessionStorage.shown = ""; return s.trim(); });

app("budget alerts are about this month, whichever month the Budget page shows", {
  ...ALERTS, seed: [RM, monthly("c1", "Food", 100), tx("c1", 130, "2026-09-12"), tx("c1", 20, "2026-10-12")],
}, async (page, check) => {
  await view(page, "budget"); await page.fill("#budgetMonth", "2026-09"); await settle(page, 100);
  check("September was over", (await text(page, "#budgetList")) === "Food Over by RM30.00 RM130.00 / RM100.00 130%", await text(page, "#budgetList"));
  await add(page, "5.00");
  check("no alert about September", (await alerts(page)) === "", await alerts(page));
  await view(page, "dashboard"); await settle(page, 100);
  check("nothing to worry about in October", await page.isHidden("#dashAlertsBox"), await text(page, "#dashBudgetAlerts"));
  check("and what is left is October's", (await text(page, "#dashMonth .budget-row")).startsWith("RM75.00 left in your budgets"), await text(page, "#dashMonth .budget-row"));
});

app("an alert comes once for each budget, not at every launch", {
  ...ALERTS, seed: [RM, monthly("c1", "Food", 100), tx("c1", 130, "2026-10-12")],
}, async (page, check) => {
  check("first launch", (await alerts(page)) === "Budget exceeded: Food: RM130.00 / RM100.00 — over by RM30.00");
  await page.reload(); await settle(page, 900);
  check("second launch: nothing new", (await alerts(page)) === "", await alerts(page));
  await add(page, "2.00");
  check("nor with another record", (await alerts(page)) === "");
  await view(page, "budget"); await editCategory(page, "c1"); await page.fill("#categoryBudget", "150"); await page.click("#categorySubmitBtn"); await settle(page, 250);
  check("the budget raised to 150: 88% of that is worth a warning", (await alerts(page)) === "Budget warning: Food: 88% of budget used (RM132.00 / RM150.00)", await alerts(page));
  await add(page, "20.00");
  check("and it is over again", /^Budget exceeded: Food: RM152\.00 \/ RM150\.00/.test(await alerts(page)));
});

app("yearly and lifetime budgets are watched too", {
  ...ALERTS, seed: [RM, cat("c1", "Travel", { budget: 1000, budgetPeriod: "year" }), cat("c2", "Course", { budget: 400, budgetPeriod: "lifetime" }), monthly("c3", "Food", 500),
    tx("c1", 1500, "2026-06-10"), tx("c1", 700, "2025-06-10"), tx("c2", 340, "2025-02-01"), tx("c3", 10, "2026-10-01")],
}, async (page, check) => {
  const sent = await alerts(page);
  check("alerts", /Budget exceeded: Travel · Yearly: RM1500\.00 \/ RM1000\.00/.test(sent) && /Budget warning: Course · Lifetime: 85% of budget used/.test(sent) && !/Food/.test(sent), sent);
  await view(page, "dashboard"); await settle(page, 100);
  const lines = await all(page, "#dashBudgetAlerts .rec");
  check("Dashboard", lines.join(" | ") === "Travel · Yearly RM1500.00 / RM1000.00 Over by RM500.00 | Course · Lifetime RM340.00 / RM400.00 85% used", lines.join(" | "));
  await view(page, "budget"); await settle(page, 100);
  const groups = await all(page, "#budgetList .budget-group");
  check("Budget: a group for each kind, the month's first", groups.map((g) => g.split(" ")[0]).join() === "Monthly,Yearly,Lifetime", groups.join(" | "));
  check("the sum is the month's alone", /^Left to spend in October RM490\.00 RM10\.00 \/ RM500\.00 2%/.test(await text(page, "#budgetSummary")), await text(page, "#budgetSummary"));
});

app("a budget opens with a tap, also when the finger moves a little", { seed: [RM, monthly("c1", "Food", 100)] }, async (page, check) => {
  await view(page, "budget");
  // What a phone sends for a tap that wobbles by 2 px. (Playwright's own tap never moves.)
  const tap = (selector) => page.evaluate((s) => {
    const target = document.querySelector(s), { left, top } = target.getBoundingClientRect();
    const touch = (dx) => [{ identifier: 1, target, clientX: left + 5 + dx, clientY: top + 5 }];
    for (const [type, dx] of [["touchstart", 0], ["touchmove", 2], ["touchend", 2]]) { // (WebKit makes no TouchEvent for a page)
      target.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { changedTouches: touch(dx), touches: type === "touchend" ? [] : touch(dx) }));
    }
    target.click();
  }, selector);
  await tap(".budget-row");
  check("its records", await page.isVisible("#budgetRecordsModal"));
  await tap("#editCategoryBtn");
  check("its Edit button", (await page.inputValue("#categoryName")) === "Food");
});

app("99.6% of a budget isn't all of it", { seed: [RM, monthly("c1", "Food", 1000), tx("c1", 996, "2026-10-12")] }, async (page, check) => {
  await view(page, "budget");
  check("4 are left", (await text(page, "#budgetList")) === "Food RM4.00 left RM996.00 / RM1000.00 99%", await text(page, "#budgetList"));
});

app("29 of 100 is 29%, and 110 of 100 is 110%", {
  seed: [RM, monthly("c1", "Food", 100), tx("c1", 29, "2026-10-12"), monthly("c2", "Fun", 100), tx("c2", 110, "2026-10-12"), monthly("c3", "Rent", 90), tx("s", 1000, "2026-10-01", { type: "revenue" })],
}, async (page, check) => {
  await view(page, "budget");
  const shares = await all(page, "#budgetList .budget-line.small > :last-child");
  check("each budget", shares.join() === "29%,110%,0%", shares.join());
  const together = await text(page, "#budgetSummary");
  check("290 together, of an income of 1000", /RM151\.00 RM139\.00 \/ RM290\.00 47%/.test(together) && /RM710\.00 of the month's income isn't in any budget\./.test(together), together);
});

app("income recorded in a budget raises what is left of it, and isn't counted beside the budgets as well", {
  seed: [RM, monthly("c1", "Rent", 1500), cat("c2", "Salary"), cat("c3", "Travel", { budget: 3000, budgetPeriod: "year" }),
    tx("c1", 1500, "2026-10-01"), income("c1", 1000, "2026-10-02"), income("c3", 400, "2026-10-04"), income("c2", 3000, "2026-10-03"), income("c1", 1000, "2026-09-02")],
}, async (page, check) => {
  await view(page, "budget");
  const total = () => text(page, "#budgetSummary");
  check("the housemates' share of the rent", (await total()) === "Left to spend in October RM1000.00 RM500.00 / RM1500.00 33% It's the last day of the month. RM1500.00 of the month's income isn't in any budget.", await total());
  await page.click("#budgetPrevMonth"); await settle(page, 100);
  check("a month with nothing else", (await total()) === "Left over in September RM2500.00 +RM1000.00 / RM1500.00 0%", await total());
});

app("the Budget page starts with what is left of all budgets, and what that is a day", {
  now: "2026-10-22T10:00:00+08:00",
  seed: [RM, monthly("c1", "Food", 600), monthly("c2", "Car", 400), cat("c3", "Gifts"), tx("c1", 250.5, "2026-10-12"), tx("c2", 420, "2026-10-13"), tx("c3", 80, "2026-10-14"), tx("c1", 700, "2026-09-14"), income("c3", 900, "2026-10-01")],
}, async (page, check) => {
  await view(page, "budget"); await settle(page, 100);
  const total = () => text(page, "#budgetSummary");
  // One category over its budget eats into what is left for the others.
  check("this month", (await total()) === "Left to spend in October RM329.50 RM670.50 / RM1000.00 67% That is RM32.95 a day for the 10 days left. Your monthly budgets are RM100.00 more than the month's income.", await total());
  check("each, and those without a limit at the end", (await all(page, "#budgetList .budget-group")).join(" | ") === "Monthly FoodRM349.50 left RM250.50 / RM600.0041% CarOver by RM20.00 RM420.00 / RM400.00105% | No limit Gifts+RM900.00 -RM80.00", (await all(page, "#budgetList .budget-group")).join(" | "));
  await page.click("#budgetPrevMonth"); await settle(page, 100);
  check("the month before", (await total()) === "Left over in September RM300.00 RM700.00 / RM1000.00 70%", await total());
  await page.click('.budget-row[data-category-id="c1"]');
  check("its records are that month's", /2026-09-01 → 2026-09-30 · 1 record$/.test(await text(page, "#budgetRecordsMeta")), await text(page, "#budgetRecordsMeta"));
  await page.click("#closeBudgetRecordsModal"); await page.click("#budgetNextMonth"); await page.click("#budgetNextMonth"); await settle(page, 100);
  check("and forward", (await page.inputValue("#budgetMonth")) === "2026-11" && (await total()) === "Left to spend in November RM1000.00 RM0.00 / RM1000.00 0%", await total());
});

app("income in a budget's category adds to what is left of it", {
  now: "2026-10-22T10:00:00+08:00",
  seed: [RM, monthly("c1", "Food", 500), monthly("c2", "Car", 100), income("c1", 300, "2026-10-01"), tx("c1", 100, "2026-10-02"), tx("c2", 30, "2026-10-03")],
}, async (page, check) => {
  const budget = async () => { await view(page, "budget"); await settle(page, 100); return `${(await text(page, "#budgetSummary")).split(" That is")[0]} | ${(await all(page, "#budgetList .budget-row")).join(" | ")}`; };
  check("more than the budget", (await budget()) === "Left to spend in October RM770.00 +RM170.00 / RM600.00 0% | FoodRM700.00 left +RM200.00 / RM500.000% | CarRM70.00 left RM30.00 / RM100.0030%", await budget());
  await view(page, "dashboard"); await settle(page, 100);
  check("on the Dashboard", (await text(page, "#dashMonth .budget-row")).startsWith("RM770.00 left in your budgets"), await text(page, "#dashMonth .budget-row"));
  await add(page, "650.00", "c1");
  check("used up as it is spent", (await budget()).includes("FoodRM50.00 left RM450.00 / RM500.0090%"), await budget());
  await add(page, "50.01", "c1");
  check("and over", (await budget()).includes("FoodOver by RM0.01 RM500.01 / RM500.00101%"), await budget());
});

app("a category added for a later month shows up as soon as there is a record in it", { seed: [RM, monthly("c1", "Food", 500), monthly("c2", "Holiday", 900, "2026-12")] }, async (page, check) => {
  const listed = async () => { await view(page, "budget"); await settle(page, 100); return (await all(page, "#budgetList .budget-row")).join(" | "); };
  check("not before", (await listed()) === "FoodRM500.00 left RM0.00 / RM500.000%", await listed());
  await add(page, "80.00", "c2");
  check("then without a limit", (await listed()) === "FoodRM500.00 left RM0.00 / RM500.000% | Holiday-RM80.00", await listed());
});

app("Budgets to watch: each once, also when it is nearly used up and heading over", {
  now: "2026-10-22T10:00:00+08:00", seed: [RM, monthly("c1", "Food", 100), monthly("c2", "Car", 100), ...["02", "08", "14", "20"].flatMap((d) => [tx("c1", 21, `2026-10-${d}`), tx("c2", 19, `2026-10-${d}`)])],
}, async (page, check) => {
  await view(page, "dashboard"); await settle(page, 100);
  const rows = await all(page, "#dashBudgetAlerts .rec");
  check("one line each", rows.length === 2 && rows[0].startsWith("Food RM84.00 / RM100.00 84% used") && rows[1].startsWith("Car at this rate"), rows.join(" | "));
});

app("a category added while recording is picked, and its budget starts this month", { seed: [RM, cat("c1", "Food"), cat("c2", "Car")] }, async (page, check) => {
  await view(page, "budget"); await page.fill("#budgetMonth", "2026-08");
  await view(page, "record"); await page.fill("#txAmount", "45.00"); await page.click("#txSubmitBtn");
  check("asked for one", (await text(page, "#txFormError")) === "Pick a category.");
  await page.click('[data-action="new-category"]'); await page.fill("#categoryName", "Pets"); await page.fill("#categoryBudget", "80"); await page.keyboard.press("Enter"); await page.keyboard.press("Enter"); await settle(page, 200);
  const pets = await page.evaluate(() => [...window.__store].filter(([, c]) => c.name === "Pets").map(([path, c]) => [path.split("/").pop(), JSON.stringify(c.monthlyBudgets)]));
  check("added once", pets.length === 1 && pets[0][1] === '{"2026-10":80}', JSON.stringify(pets));
  check("picked, and the amount is still there", (await picked(page, "#txCategory")) === pets[0]?.[0] && (await page.inputValue("#txAmount")) === "45.00", await picked(page, "#txCategory"));
  check("and no longer asked for", !(await text(page, "#txFormError")), await text(page, "#txFormError"));
});

app("many categories: those used most are on the form, the others behind More", {
  seed: [RM, ...Array.from({ length: 16 }, (_, i) => cat(`c${i}`, `Kind ${i}`, { createdAt: ts(`2026-08-01T00:${10 + i}:00Z`) })), ...[13, 14, 15, 15, 0].map((i, k) => tx(`c${i}`, 5, `2026-10-0${k + 1}`)), ...[12, 12, 12].map((i) => tx(`c${i}`, 5, "2026-05-01"))],
}, async (page, check) => {
  const shown = () => page.$$eval("#txCategory .chip", (chips) => chips.filter((c) => c.checkVisibility()).map((c) => c.textContent.trim().replace("Kind ", "")).join());
  check("eleven, always in the same order", (await shown()) === "0,1,2,3,4,5,6,7,13,14,15", await shown());
  await page.click('[data-action="all-categories"]');
  check("More: all of them", (await shown()).split(",").length === 16 && !(await page.isVisible('[data-action="all-categories"]')), await shown());
  await pick(page, "#txCategory", "c12"); await page.fill("#txAmount", "3.00"); await page.click("#txSubmitBtn"); await settle(page, 200);
  check("after saving the short list again, with the one just used", (await shown()) === "0,1,2,3,4,5,6,12,13,14,15", await shown());
  await view(page, "records"); await page.click("#recordList .rec"); await settle(page, 300);
  check("a record's own category is there too", (await picked(page, "#editTxCategory")) === "c12" && (await page.isVisible('#editTxCategory .chip:has([value="c12"])')) && !(await page.isVisible('#editTxCategory .chip:has([value="c11"])')));
});

app("budget alerts the phone doesn't allow (any more) aren't said to be on", {
  local: { "accountBook.budgetAlerts": "on" }, seed: [RM],
  init: () => {
    window.__allowed = "denied";
    Object.defineProperty(Notification, "permission", { get: () => window.__allowed });
    Notification.requestPermission = async () => window.__allowed;
  },
}, async (page, check) => {
  const says = async () => `${await text(page, "#toggleBudgetAlertsBtn")}: ${await text(page, "#budgetAlertsStatus")}`;
  const REFUSED = "Enable Budget Alerts: Permission denied. Enable notifications in your browser settings.";
  await view(page, "settings");
  check("not allowed", (await says()) === REFUSED, await says());
  await page.click("#toggleBudgetAlertsBtn");
  check("nor after trying", (await says()) === REFUSED, await says());
  await page.evaluate(() => { window.__allowed = "granted"; }); await resume(page);
  check("allowed in the phone's settings", (await says()) === "Disable Budget Alerts: On — you'll be alerted at 80% and over budget.", await says());
  await page.click("#toggleBudgetAlertsBtn");
  check("switched off", (await says()) === "Enable Budget Alerts: Off", await says());
});

// ── Statistics ──────────────────────────────────────────────────────────────

const stats = async (page, unit) => { await view(page, "stats"); if (unit) await pick(page, "#statsRange", unit); await settle(page, 100); };
const trends = async (page) => `${await text(page, "#expenseTrend")} | ${await text(page, "#revenueTrend")}`;

app("Statistics compares with the calendar month before", {
  now: "2026-11-15T10:00:00+08:00",
  seed: [RM, cat("c1", "Rent"), cat("c2", "Salary"), ...["2026-09-01", "2026-10-01", "2026-11-01"].flatMap((d) => [tx("c1", 1500, d), income("c2", 3000, d)]),
    tx("c1", 500, "2026-09-30"), tx("c1", 500, "2026-10-31"), tx("c1", 500, "2026-11-10")],
}, async (page, check) => {
  await stats(page);
  check("November like October", (await trends(page)) === "→ 0% | → 0%" && (await text(page, "#statsCompared")) === "Percentages compare with the month before.", await trends(page));
  await page.fill("#statsMonth", "2026-10"); await settle(page, 150);
  check("October like September", (await trends(page)) === "→ 0% | → 0%", await trends(page));
  await page.click("#statsPrev"); await settle(page, 100);
  check("nothing before September", (await page.inputValue("#statsMonth")) === "2026-09" && (await trends(page)) === " | " && await page.isHidden("#statsCompared"), await trends(page));
  await stats(page, "year");
  check("no records the year before", (await trends(page)) === " | " && await page.isHidden("#statsCompared"), await trends(page));
});

app("Statistics: the periods side by side; tapping one goes there", {
  seed: [RM, cat("c1", "Food"), cat("c2", "Salary"), tx("c1", 100, "2026-04-03"), tx("c1", 300, "2026-06-03"), tx("c1", 200, "2026-09-03"), tx("c1", 400, "2026-10-03"), income("c2", 800, "2026-10-01"), tx("c1", 50, "2026-10-29")],
}, async (page, check) => {
  // [name, height of the expense column, of the income column] and which one is chosen.
  const columns = () => page.$$eval("#statsPeriods .column", (all) => all.map((c) => `${c.classList.contains("chosen") ? "*" : ""}${c.innerText.trim()} ${[...c.querySelectorAll("i")].map((i) => parseInt(i.style.height)).join("/")}`).join(", "));
  await stats(page);
  check("six months, none of them left out", (await columns()) === "May 0/0, Jun 37/0, Jul 0/0, Aug 0/0, Sep 25/0, *Oct 56/100", await columns());
  const said = await page.getAttribute("#statsPeriods .column:last-child", "aria-label");
  check("each says what it was", said === "October: spent RM450.00, income RM800.00", said);
  await page.click('#statsPeriods [data-from="2026-06-01"]'); await settle(page, 100);
  check("June", (await page.inputValue("#statsMonth")) === "2026-06" && (await text(page, "#totalExpense")) === "RM300.00" && (await columns()).includes("*Jun"), await columns());
  await page.fill("#statsMonth", "2026-04"); await settle(page, 100);
  check("the first month has none before it to compare with", await page.isHidden("#statsPeriodsBox"), await columns());
  await stats(page, "week");
  check("weeks, from Monday", (await text(page, "#statsRangeLabel")) === "Oct 26 – Nov 1" && /^9\/21 \S+, .*\*10\/26 \S+$/.test(await columns()), `${await text(page, "#statsRangeLabel")} ${await columns()}`);
  await page.click("#statsPrev"); await settle(page, 100);
  check("the week before", (await text(page, "#statsRangeLabel")) === "Oct 19 – Oct 25" && (await text(page, "#totalExpense")) === "RM0.00", await text(page, "#statsRangeLabel"));
});

app("Statistics counts a deleted category's spending, and leaves income out of the breakdown", {
  seed: [RM, cat("c1", "Food"), cat("c2", "Salary"), cat("c3", "Shopping"), cat("c5", "Coffee"),
    tx("c1", 300, "2026-10-03"), tx("gone", 700, "2026-10-04", { categoryName: "Travel" }), income("c2", 5000, "2026-10-01"), tx("c1", 200, "2026-09-03"),
    tx("c3", 900, "2026-10-05"), income("c3", 850, "2026-10-06"), tx("old", 40, "2026-10-07", { categoryName: "Coffee" }), tx("c5", 10, "2026-10-08")],
}, async (page, check) => {
  await stats(page);
  const rows = await all(page, ".spend-row");
  check("the categories add up to the total", rows.join(" | ") === "ShoppingRM900.00 46%new | TravelRM700.00 36%new | FoodRM300.00 15%↑ 50% | CoffeeRM50.00 3%new" && (await text(page, "#totalExpense")) === "RM1950.00", rows.join(" | "));
  const bars = await page.$$eval(".spend-row .budget-bar i", (all) => all.map((bar) => parseInt(bar.style.width)).join());
  check("the bars are as long as they should be", bars === "100,77,33,5", bars);

  await page.click('.spend[data-name="Food"] .spend-row'); await settle(page, 100);
  const months = await page.$$eval(".spend-detail .column", (all) => all.map((c) => `${c.innerText.trim()} ${c.querySelector("i").style.height}`).join());
  check("a tap shows the category in the months before", /^Sep 6\d.*%,Oct 100%$/.test(months), months);
  await page.click('.spend-detail [data-action="show-category"]'); await settle(page, 100);
  check("and leads to its records of that month", (await page.evaluate(() => document.body.dataset.view)) === "records" && (await all(page, "#recordList .rec")).join() === "Food -RM300.00" && (await text(page, "#filterSummary")) === "2026-10-01 → 2026-10-31 · Expense · Food", `${await all(page, "#recordList .rec")} ${await text(page, "#filterSummary")}`);
  await stats(page); await page.click('.spend[data-name="Travel"] .spend-row'); await page.click('.spend-detail [data-action="show-category"]'); await settle(page, 100);
  check("also those of a deleted one", (await all(page, "#recordList .rec")).join() === "Travel -RM700.00", (await all(page, "#recordList .rec")).join());
  await view(page, "dashboard"); await page.click("#allRecordsBtn"); await settle(page, 100);
  check("all records again, from the Dashboard", (await page.locator("#recordList .rec").count()) === 8 && await page.isHidden("#filterCount"));
});

app("Statistics and the list it leads to have the same records, whatever the categories are called", {
  seed: [RM, cat("c1", "Food"), cat("c2", "Food"), cat("c3", "Fast food"),
    tx("c1", 10, "2026-10-03"), tx("c2", 20, "2026-10-04"), tx("c3", 5, "2026-10-04"), tx("gone", 1, "2026-10-05", { categoryName: "Fo" }), tx("c1", 3, "2026-10-05", { note: "for Fo" }),
    // Renamed from Trip to Travel, then deleted: the last one added has the new name
    tx("old", 7, "2026-10-01", { categoryName: "Trip" }), tx("old", 8, "2026-10-06", { categoryName: "Travel" })],
}, async (page, check) => {
  await stats(page);
  check("a deleted category has one name", (await all(page, ".spend-row b")).join() === "Food,Travel,Fast food,Fo", (await all(page, ".spend-row b")).join());
  for (const [name, amounts] of [["Food", "3,20,10"], ["Fo", "1"], ["Travel", "8,7"], ["Fast food", "5"]]) {
    await stats(page); await page.click(`.spend[data-name="${name}"] .spend-row`); await settle(page, 50);
    const counted = await text(page, '.spend-detail [data-action="show-category"]');
    await page.click('.spend-detail [data-action="show-category"]'); await settle(page, 100);
    const found = (await all(page, "#recordList .rec")).map((r) => parseInt(r.split("RM")[1])).join();
    check(name, found === amounts && counted === (found.includes(",") ? `See the ${found.split(",").length} records` : "See the record"), `${counted}: ${found}`);
  }
  check("the filter lists each name once", (await all(page, '#filterForm [name="category"] option')).join() === "All,Food,Fast food,Fo,Travel" || (await all(page, '#filterForm [name="category"] option')).join() === "All,Food,Fast food,Travel,Fo", (await all(page, '#filterForm [name="category"] option')).join());
});

app("only income in a month: Statistics says there is no spending", { seed: [RM, cat("c2", "Salary"), income("c2", 5000, "2026-10-01")] }, async (page, check) => {
  await stats(page);
  check("no categories, no calendar", (await text(page, "#statsTbody")) === "No expense data in this range." && await page.isHidden("#statsCalendarBox"), await text(page, "#statsTbody"));
});

app("the calendar: the day the rent is paid doesn't make the others pale; a day opens with its records", {
  seed: [RM, cat("c1", "Food"), cat("c2", "Rent"), tx("c2", 1200, "2026-10-01"), tx("c1", 20, "2026-10-02", { note: "lunch" }), tx("c1", 25, "2026-10-02", { note: "dinner" }), tx("c1", 20, "2026-10-03"), tx("c1", 8, "2026-10-05"), tx("c1", 22, "2026-10-06"), income("c1", 5, "2026-10-06")],
}, async (page, check) => {
  await stats(page);
  const day = (d) => page.$eval(`[data-date="2026-10-${d}"]`, (el) => `${el.className.match(/heat-(\d)/)[1]}:${el.querySelector("b").textContent}`);
  const shades = [];
  for (const d of ["01", "02", "03", "04", "05", "06"]) shades.push(await day(d)); // (large amounts: see layout.spec.mjs)
  check("shades and amounts", shades.join() === "4:1200,4:45,2:20,0:,1:8,2:22", shades.join());
  check("the 1st is a Thursday", (await page.evaluate(() => [...document.querySelectorAll("#heatmapCalendar > *")].indexOf(document.querySelector('[data-date="2026-10-01"]')))) === 7 + 3);
  await page.click('[data-date="2026-10-02"]'); await settle(page, 300);
  const open = async () => `${await text(page, "#dayDetailTitle")} | ${await text(page, "#dayDetailSummary")} | ${(await all(page, "#dayDetailList .rec")).join(", ")}`;
  check("a day", (await open()) === "Fri, October 2, 2026 | spent RM45.00 | Food lunch -RM20.00, Food dinner -RM25.00", await open());
  await openRecord(page, await page.$eval("#dayDetailList .rec", (el) => el.dataset.id));
  await page.fill("#editTxAmount", "5.00"); await page.click("#editTxSaveBtn"); await settle(page, 300);
  check("a record changed there: the day and the calendar follow", (await open()).includes("spent RM30.00") && (await day("02")) === "3:30", `${await open()} ${await day("02")}`);
  await page.click("#closeDayDetail");
  await stats(page, "year");
  check("only a month has one", await page.isHidden("#statsCalendarBox"));
});

app("rent due later this month is counted once, not every day", {
  now: "2026-10-03T10:00:00+08:00",
  seed: [RM, monthly("c1", "Food", 700), monthly("c2", "Rent", 1300), ...["2026-10-01", "2026-10-02", "2026-10-03"].map((d) => tx("c1", 20, d)), tx("c2", 1200, "2026-10-28"), tx("c3", 90, "2026-10-01", { categoryName: "Fee" })],
}, async (page, check) => {
  await stats(page);
  check("Statistics", (await text(page, "#dailyAvgExpense")) === "RM50.00" && (await text(page, "#projectedExpense")) === `~RM${60 + 20 * 28 + 1200 + 90}.00`, `${await text(page, "#dailyAvgExpense")} ${await text(page, "#projectedExpense")}`);
  await page.click("#statsPrev"); await settle(page, 50);
  check("only for the current month", await page.isHidden("#projectionRow"));
  await view(page, "dashboard"); await settle(page, 100);
  const lines = () => all(page, "#dashBudgetAlerts .rec");
  check("Dashboard: rent isn't going over", (await lines()).join() === "Rent RM1200.00 / RM1300.00 92% used", (await lines()).join(" | "));
  await add(page, "15.00", "c1");
  await view(page, "dashboard"); await settle(page, 100);
  check("food is, and says when", (await lines()).includes("Food at this rate ~RM775.00 of RM700.00 over around day 29"), (await lines()).join(" | "));
});

app("the day before a month's last: 1 day left", { now: "2026-10-30T10:00:00+08:00", seed: [RM, cat("c1", "Food", { budget: 100 }), tx("c1", 20, "2026-10-01")] }, async (page, check, { ctx }) => {
  await stats(page);
  check("singular", (await text(page, "#daysLeft")) === "1 day", await text(page, "#daysLeft"));
  await view(page, "budget"); await settle(page, 50);
  check("today counts for the budgets", /RM40\.00 a day for the 2 days left/.test(await text(page, "#budgetSummary")), await text(page, "#budgetSummary"));
  await ctx.clock.setFixedTime(new Date("2026-10-31T10:00:00+08:00")); await resume(page); await settle(page, 200);
  check("the last day", /It's the last day of the month\./.test(await text(page, "#budgetSummary")), await text(page, "#budgetSummary"));
});

app("yearly Statistics without any records is about this year", { seed: [RM, cat("c1", "Food")] }, async (page, check) => {
  await stats(page, "year");
  check("this year", (await page.inputValue("#statsYear")) === "2026" && (await text(page, "#totalExpense")) === "RM0.00", await page.inputValue("#statsYear"));
  await add(page, "9.00"); await view(page, "stats"); await settle(page, 100);
  check("the year can be chosen", (await all(page, "#statsYear option")).join() === "2026" && (await page.inputValue("#statsYear")) === "2026" && (await text(page, "#totalExpense")) === "RM9.00");
});

app("a record of next year doesn't become the year shown", { seed: [RM, cat("c1", "Food"), tx("c1", 5, "2027-01-02"), tx("c1", 9, "2026-10-01"), tx("c1", 7, "2024-05-01")] }, async (page, check) => {
  await stats(page, "year");
  check("this year first", (await page.inputValue("#statsYear")) === "2026" && (await all(page, "#statsYear option")).join() === "2027,2026,2024", (await all(page, "#statsYear option")).join());
  await page.click("#statsPrev"); await settle(page, 50);
  check("the one before has no records", (await page.inputValue("#statsYear")) === "2025" && (await text(page, "#totalExpense")) === "RM0.00", await page.inputValue("#statsYear"));
  await page.click("#statsPrev"); await settle(page, 50);
  check("but the one before that", (await page.inputValue("#statsYear")) === "2024" && (await text(page, "#totalExpense")) === "RM7.00" && (await all(page, "#statsYear option")).join() === "2027,2026,2024", (await all(page, "#statsYear option")).join());
  await page.click('#statsPeriods .column >> nth=-2'); await settle(page, 50);
  check("a column without records opens, too", (await page.inputValue("#statsYear")) === "2023" || (await page.inputValue("#statsYear")) === "2025", await page.inputValue("#statsYear"));
});

// Los Angeles is a day behind for most of Malaysia's day; a record's date is a day, not a moment.
app("abroad, a record stays in the month and week it is dated in", {
  zone: "America/Los_Angeles", now: "2026-11-04T12:00:00-08:00",
  seed: [RM, monthly("c1", "Food", 1000), tx("c1", 70, "2026-10-01"), tx("c1", 400, "2026-11-01"), tx("c1", 30, "2026-11-02"), income("c1", 6, "2026-12-01")],
}, async (page, check) => {
  await view(page, "budget"); await settle(page, 100);
  check("Budget", (await text(page, "#budgetList")) === "Food RM570.00 left RM430.00 / RM1000.00 43%", await text(page, "#budgetList"));
  await stats(page);
  check("Statistics, the month", (await text(page, "#totalExpense")) === "RM430.00", await text(page, "#totalExpense"));
  await stats(page, "week");
  check("and the week from Monday", (await text(page, "#statsRangeLabel")) === "Nov 2 – Nov 8" && (await text(page, "#totalExpense")) === "RM30.00", `${await text(page, "#statsRangeLabel")} ${await text(page, "#totalExpense")}`);
  await view(page, "records"); await settle(page, 100);
  check("Records, each under its day", (await all(page, ".rec-day-head > :first-child")).join(" | ") === "Tue, Dec 1 | Mon, Nov 2 | Sun, Nov 1 | Thu, Oct 1", (await all(page, ".rec-day-head > :first-child")).join(" | "));
});

// ── Records ─────────────────────────────────────────────────────────────────

app("records by day: a line for each, what the day came to, and an amount can be searched for", {
  seed: [RM, cat("c1", "Food"), cat("c2", "Car"), tx("c1", 70.14, "2026-10-30", { note: "dinner" }), tx("c1", 12.5, "2026-10-31", { note: "lunch" }), income("c1", 3, "2026-10-31"), tx("c2", 170, "2026-10-29", { note: "petrol 70" }), tx("c2", 700, "2025-12-29", { note: "tyres" })],
}, async (page, check) => {
  await view(page, "records"); await settle(page, 100);
  const days = async () => (await all(page, "#recordList .rec-day")).join(" | ");
  check("today, yesterday, a day, and one of last year", (await days()) === "Today · Sat, Oct 31+RM3.00 -RM12.50 Food lunch -RM12.50 Food +RM3.00 | Yesterday · Fri, Oct 30-RM70.14 Food dinner -RM70.14 | Thu, Oct 29-RM170.00 Car petrol 70 -RM170.00 | Mon, Dec 29, 2025-RM700.00 Car tyres -RM700.00", await days());
  check("all together", (await text(page, "#recordsFound")) === "5 records · spent RM952.64 · income RM3.00", await text(page, "#recordsFound"));
  const found = async (term) => { await page.fill("#searchInput", term); await settle(page, 280); return (await all(page, "#recordList .rec")).map((r) => r.split(" ").at(-1)).join(); };
  for (const [term, amounts] of [["70.14", "-RM70.14"], ["RM70.14", "-RM70.14"], ["70", "-RM70.14,-RM170.00"], ["170", "-RM170.00"], ["700", "-RM700.00"], ["car", "-RM170.00,-RM700.00"], ["LUNCH", "-RM12.50"], ["99", ""]]) {
    const got = await found(term);
    check(`"${term}"`, got === amounts, got);
  }
  check("nothing found says so", (await text(page, "#recordList")) === "No records found." && (await text(page, "#recordsFound")) === "", await text(page, "#recordList"));
  await found("");
  await page.click("#filterBtn"); await page.selectOption('#filterForm [name="category"]', "Car"); await page.fill('#filterForm [name="min"]', "200"); await settle(page, 320);
  check("filters", (await all(page, "#recordList .rec")).join() === "Car tyres -RM700.00" && (await text(page, "#filterSummary")) === "Car · ≥ 200" && (await text(page, "#filterCount")) === "2", await text(page, "#filterSummary"));
  await page.click("#clearFiltersBtn"); await settle(page, 50);
  check("taken off again", (await page.locator("#recordList .rec").count()) === 5 && await page.isHidden("#filterForm") && await page.isHidden("#filterCount"));
});

app("the filter stays on a category that gets another name", {
  seed: [RM, cat("c1", "Food"), cat("c2", "Car"), tx("c1", 5, "2026-10-30", { categoryName: "Food" }), tx("c2", 6, "2026-10-30"), tx("gone", 7, "2026-10-29", { categoryName: "Old" })],
}, async (page, check) => {
  const shown = async () => `${await text(page, "#filterSummary")}: ${(await all(page, "#recordList .rec")).join()}`;
  const other = async (path, data) => { await page.evaluate(([p, d]) => window.__otherDevice(p, d), [U + path, data]); await settle(page, 200); };
  await view(page, "records"); await page.click("#filterBtn"); await page.selectOption('#filterForm [name="category"]', "Food"); await settle(page, 320);
  check("one of three", (await shown()) === "Food: Food -RM5.00", await shown());
  await other("categories/c1", { name: "Groceries" });
  check("renamed", (await shown()) === "Groceries: Groceries -RM5.00", await shown());
  await other("categories/c2", { name: "Food" });
  check("another one gets the old name", (await shown()) === "Groceries: Groceries -RM5.00", await shown());
  await other("categories/c1", null);
  check("deleted: its records are still there", (await shown()) === "Food: Food -RM5.00,Food -RM6.00", await shown());
});

app("a tag is found with and without its #", {
  seed: [RM, cat("c1", "Food"), ...[["work", "2026-10-30"], ["#work trip", "2026-10-29"], ["home", "2026-10-28"]].map(([tag, day], i) => { const [path, data] = tx("c1", i + 1, day); return [path, { ...data, tags: [tag] }]; }), tx("c1", 4, "2026-10-27", { note: "homework #7" }), tx("c1", 5, "2026-10-26")],
}, async (page, check) => {
  await view(page, "records"); await settle(page, 100);
  const amounts = async () => { await settle(page, 320); return (await all(page, "#recordList .rec")).map((r) => parseInt(r.split("RM")[1])).join(); };
  for (const [term, found] of [["#work", "1,2"], ["work", "1,2,4"], ["#home", "3"], ["#7", ""], ["#", "1,2,3,4"]]) {
    await page.fill("#searchInput", term);
    check(`search "${term}"`, (await amounts()) === found, await amounts());
  }
  await page.fill("#searchInput", ""); await page.click("#filterBtn"); await page.fill('#filterForm [name="tag"]', "#Work");
  check("the filter", (await amounts()) === "1,2" && (await text(page, "#filterSummary")) === "#Work", `${await amounts()} ${await text(page, "#filterSummary")}`);
  await view(page, "record"); await page.fill("#txAmount", "9.00"); await page.click("#txMore > summary"); await page.fill("#txTags", "#Holiday, #"); await page.click("#txSubmitBtn"); await settle(page, 150);
  check("typed with one, saved without", (await page.evaluate(() => [...window.__store.values()].find((d) => d.amount === 9)?.tags.join())) === "holiday");
});

app("a long list is drawn bit by bit as it is scrolled, and stays that long when a record changes", {
  seed: [RM, cat("c1", "Food"), ...Array.from({ length: 300 }, (_, i) => tx("c1", 1 + i, `2026-0${9 - Math.floor(i / 30 / 2)}-${String(28 - (i % 28)).padStart(2, "0")}`, { note: `n${i}` }))],
}, async (page, check) => {
  await view(page, "records"); await settle(page, 200);
  const rows = () => page.locator("#recordList .rec").count();
  const first = await rows();
  check("not all at once", first >= 60 && first < 200, String(first));
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await settle(page, 80); await page.evaluate(() => scrollTo(0, 0)); await settle(page, 80);
  const end = () => page.locator("#recordList .rec-day-head > span:first-child").last().textContent(), day = await end(), more = await rows();
  for (let i = 0; i < 3; i++) { await deleteRecord(page, await page.locator("#recordList .rec").first().getAttribute("data-id")); await settle(page, 450); }
  check("three deleted: it ends at the same day, not later each time", more > first && (await end()) === day && (await rows()) === more - 3, `${await rows()} of ${more}, ${await end()}, not ${day}`);
  for (let i = 0; i < 12 && (await rows()) < 297; i++) { await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await settle(page, 80); }
  check("all of them at the end", (await rows()) === 297, String(await rows()));
  const last = page.locator("#recordList .rec").last();
  const id = await last.getAttribute("data-id");
  await openRecord(page, id); await page.fill("#editTxNote", "changed"); await page.click("#editTxSaveBtn"); await settle(page, 200);
  check("still all, and still in sight", (await rows()) === 297 && /changed/.test(await last.textContent()) && await last.evaluate((el) => { const { top, bottom } = el.getBoundingClientRect(); return top > 0 && bottom < innerHeight; }), await last.textContent());
});

// ── Dashboard ───────────────────────────────────────────────────────────────

app("the Dashboard follows the records and the calendar", { seed: [RM, monthly("c1", "Food", 600), cat("c2", "Pay"), tx("c1", 500, "2026-09-03")] }, async (page, check, { ctx }) => {
  await view(page, "dashboard"); await settle(page, 100);
  const month = () => text(page, "#dashMonth");
  check("nothing yet in October", (await month()) === "Spent in October RM0.00 Income RM0.00 Net RM0.00 RM600.00 left in your budgets", await month());
  const other = (id, data) => page.evaluate(({ path, data }) => window.__otherDevice(path, { ...data, createdAt: { __ts: Date.now() } }), { path: `${U}transactions/${id}`, data: { categoryName: "", note: "", dateISO: "2026-10-31", ...data } });
  await other("pay", { categoryId: "c2", type: "revenue", amount: 5000 }); await other("eat", { categoryId: "c1", type: "expense", amount: 620, note: "party" });
  await settle(page, 200);
  check("records from another device show at once", (await month()) === "Spent in October RM620.00 Income RM5000.00 Net RM4380.00 Over budget by RM20.00", await month());
  check("also among the latest, with their day", (await all(page, "#dashRecentTx .rec")).join(" | ") === "Food party -RM620.00Today · Sat, Oct 31 | Pay +RM5000.00Today · Sat, Oct 31 | Food -RM500.00Thu, Sep 3", (await all(page, "#dashRecentTx .rec")).join(" | "));
  await view(page, "budget"); await page.fill("#budgetMonth", "2026-09"); await view(page, "dashboard"); await settle(page, 100);
  await page.click("#dashBudgetAlerts .rec"); await settle(page, 300);
  check("a budget to watch opens with this month's records, whatever the Budget page showed", /2026-10-01 → 2026-10-31 · 1 record$/.test(await text(page, "#budgetRecordsMeta")), await text(page, "#budgetRecordsMeta"));
  await page.click("#closeBudgetRecordsModal");
  await openRecord(page, "eat"); await page.fill("#editTxAmount", "20.00"); await page.click("#editTxSaveBtn"); await settle(page, 200);
  check("a record can be changed from here", /Spent in October RM20\.00/.test(await month()) && await page.isHidden("#dashAlertsBox"), await month());
  await ctx.clock.setFixedTime(new Date("2026-11-01T08:00:00+08:00")); await resume(page); await settle(page, 200);
  check("next day it is about November", (await month()).startsWith("Spent in November RM0.00 Income RM0.00"), await month());
  await page.click("#dashMonth .budget-row"); await settle(page, 100);
  check("what is left leads to the budgets", (await page.evaluate(() => document.body.dataset.view)) === "budget" && /^Left to spend in November/.test(await text(page, "#budgetSummary")), await text(page, "#budgetSummary"));
});

app("what falls due soon leads to its page", {
  seed: [RM, cat("c1", "Bills"), [U + "subscriptions/s1", { name: "Netflix", categoryId: "c1", categoryName: "Bills", amount: 55, cycle: "month", nextRenewal: "2026-11-05", status: "active", createdAt: ts("2026-01-01T00:00:00Z") }],
    [U + "debts/d1", { person: "Ali", direction: "i_owe", amount: 30, dueDate: "2026-10-29", status: "outstanding", createdAt: ts("2026-10-01T00:00:00Z") }]],
}, async (page, check) => {
  await view(page, "dashboard"); await settle(page, 100);
  const lines = await all(page, "#dashUpcoming .rec");
  check("the overdue one first", lines.join(" | ") === "Ali You owe -RM30.00Oct 29 · 2 days overdue | Netflix Subscription renewal -RM55.00Nov 5 · in 5 days", lines.join(" | "));
  await page.click('#dashUpcoming .rec:has-text("Netflix")'); await settle(page, 200);
  check("Netflix", (await page.evaluate(() => document.body.dataset.view)) === "subscriptions", await page.evaluate(() => document.body.dataset.view));
});

app("budgets that add up to the income: nothing is left over and nothing is said about it", {
  seed: [RM, monthly("c1", "Food", 1000.1), monthly("c2", "Transport", 900.2), monthly("c3", "Rental", 900.3), cat("c4", "Salary"), income("c4", 2800.6, "2026-10-01")],
}, async (page, check) => {
  await view(page, "budget"); await settle(page, 100);
  check("to the cent", /RM2800\.60/.test(await text(page, "#budgetSummary")) && !/income/.test(await text(page, "#budgetSummary")), await text(page, "#budgetSummary"));
});

// ── Monthly report ──────────────────────────────────────────────────────────

const REPORT = {
  init: "window.__printed = 0; window.print = () => { window.__printed++; window.__printTitle = document.title; };",
  seed: [RM, cat("c1", "Food"), cat("c2", "Salary"), tx("c1", 12.5, "2026-10-31", { note: "lunch <b>" }), tx("c1", 8, "2026-10-15"), tx("c1", 7, "2026-10-01"), tx("c1", 6, "2026-10-20", { note: "https://example.com/" + "a".repeat(90) }), income("c2", 3000, "2026-10-01"), tx("c1", 99, "2026-09-30")],
};
const reportShown = (page) => page.isVisible("#report");

app("monthly report: this month's records by date, ready to print", REPORT, async (page, check) => {
  await view(page, "settings");
  await page.click("#exportPdfBtn");
  check("opens and prints", (await reportShown(page)) && (await page.evaluate(() => window.__printed)) === 1);
  check("under a name that says what it is", (await page.evaluate(() => window.__printTitle)) === "Report 2026-10");
  const dates = await all(page, "#reportPage tbody td:first-child");
  check("oldest first", dates.join() === "2026-10-01,2026-10-01,2026-10-15,2026-10-20,2026-10-31", dates.join());
  check("totals", /Expense RM33\.50 Revenue RM3000\.00 Net RM2966\.50/.test(await text(page, ".report-totals")), await text(page, ".report-totals"));
  check("a note is text", (await all(page, "#reportPage tbody td:last-child")).includes("lunch <b>"));
  const width = await page.evaluate(() => document.getElementById("report").scrollWidth);
  check("fits the phone", width <= 393, String(width));

  await page.emulateMedia({ media: "print" });
  const printed = await page.evaluate(() => [...document.body.children].filter((el) => el.getBoundingClientRect().height > 0).map((el) => el.id || el.tagName));
  check("only the report is printed", printed.join() === "report" && !(await page.isVisible(".report-bar")), printed.join());
  check("as a table", await page.isVisible("#reportPage thead"));
  await page.emulateMedia({ media: null });

  await page.keyboard.press("Escape");
  check("Escape closes it", !(await reportShown(page)) && (await page.title()) === "Account Book", await page.title());
  await page.click("#exportPdfBtn"); await page.click("#reportCloseBtn");
  check("so does Close", !(await reportShown(page)));
});

// In an iPhone's home-screen app window.print() does nothing: a PDF goes to the share sheet.
app("monthly report in the home-screen app on an iPhone: a real PDF file, to share, save or print", {
  lang: "zh",
  init: `${REPORT.init}
    Object.defineProperty(navigator, "standalone", { value: true });
    navigator.canShare = () => true;
    navigator.share = async ({ files: [file] }) => { window.__shared = [file.name, file.type, new Uint8Array(await file.arrayBuffer())]; };`,
  seed: [RM, cat("c1", "餐饮 🍜"), ...Array.from({ length: 90 }, (_, i) => tx("c1", 10 + i, `2026-10-${String(1 + (i % 31)).padStart(2, "0")}`, { note: i % 9 ? "午餐" : "跟朋友一起吃饭然后去看电影 https://example.com/" + "a".repeat(60) }))],
}, async (page, check) => {
  await view(page, "settings");
  await page.click("#exportPdfBtn"); await settle(page, 300);
  const file = await page.evaluate(async () => {
    const [name, type, bytes] = window.__shared;
    const text = Array.from(bytes, (b) => String.fromCharCode(b)).join("");
    const at = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)?.[1]);
    const starts = [...text.slice(at).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    const pages = [];
    for (const m of text.matchAll(/DCTDecode\/Length (\d+)>>\nstream\n/g)) {
      const from = m.index + m[0].length;
      const picture = await createImageBitmap(new Blob([bytes.slice(from, from + Number(m[1]))], { type: "image/jpeg" }));
      const canvas = Object.assign(document.createElement("canvas"), { width: 119, height: 168 });
      const g = canvas.getContext("2d");
      g.drawImage(picture, 0, 0, 119, 168);
      const { data } = g.getImageData(0, 0, 119, 168);
      const inked = (from, to) => { let n = 0; for (let i = from * 119 * 4; i < to * 119 * 4; i += 4) n += data[i] < 235; return n; };
      pages.push({ size: `${picture.width}x${picture.height}`, top: inked(0, 7), ink: inked(7, 160) });
    }
    return { name, type, begins: text.slice(0, 8), objects: starts.length, wrong: starts.filter((s, i) => !text.startsWith(`${i + 1} 0 obj\n`, s)).length, count: Number(/\/Count (\d+)/.exec(text)[1]), pages, size: bytes.length };
  });
  check("a PDF with a name that says what it is", file.name === "2026-10 报表.pdf" && file.type === "application/pdf" && file.begins === "%PDF-1.4", JSON.stringify(file));
  check("its parts are where it says", file.objects === 2 + 3 * file.count && !file.wrong, JSON.stringify(file));
  check("90 records on several pages, each with text inside its margins", file.count >= 3 && file.pages.length === file.count && file.pages.every((p) => p.size === "1785x2526" && p.ink > 50 && !p.top), JSON.stringify(file));
  check("no print dialog; the report stays open below", (await page.evaluate(() => window.__printed)) === 0 && (await reportShown(page)));
  await page.evaluate(() => { window.__shared = null; });
  await page.click("#reportPrintBtn"); await settle(page, 200);
  check("the button does it again", (await page.evaluate(() => window.__shared?.[2].length)) > 10000);
});

app("monthly report: says why there is none, next to the button", { ...REPORT, lang: "zh" }, async (page, check) => {
  await view(page, "settings");
  await page.fill("#pdfReportMonth", "2025-01"); await page.click("#exportPdfBtn");
  check("a month without records", (await text(page, "#reportError")) === "2025-01 没有记录" && !(await reportShown(page)), await text(page, "#reportError"));
  await page.fill("#pdfReportMonth", ""); await page.click("#exportPdfBtn");
  check("no month", (await text(page, "#reportError")) === "请先选择月份。");
  await page.fill("#pdfReportMonth", "2026-09"); await page.click("#exportPdfBtn");
  check("then it works, in Chinese", (await reportShown(page)) && (await text(page, "#reportPage h1")) === "记账本月度报表" && !(await page.isVisible("#reportError")));
});
