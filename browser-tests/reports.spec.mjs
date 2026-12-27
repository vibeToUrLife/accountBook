// What the app works out from the records: budgets and their alerts, Statistics, Insights,
// the Dashboard and the monthly report.
import { appTests, view, settle, resume, U, ts, cat } from "./lib.mjs";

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
  if (categoryId) await page.selectOption("#txCategory", categoryId);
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
  check("September was over", /OVER BY RM30\.00/i.test(await text(page, "#categoryTbody")), await text(page, "#categoryTbody"));
  await add(page, "5.00");
  check("no alert about September", (await alerts(page)) === "", await alerts(page));
  await view(page, "dashboard"); await settle(page, 100);
  check("nothing to worry about in October", (await text(page, "#dashBudgetAlerts")) === "All budgets are on track.", await text(page, "#dashBudgetAlerts"));
});

app("an alert comes once for each budget, not at every launch", {
  ...ALERTS, seed: [RM, monthly("c1", "Food", 100), tx("c1", 130, "2026-10-12")],
}, async (page, check) => {
  check("first launch", (await alerts(page)) === "Budget exceeded: Food: RM130.00 / RM100.00 — over by RM30.00");
  await page.reload(); await settle(page, 900);
  check("second launch: nothing new", (await alerts(page)) === "", await alerts(page));
  await add(page, "2.00");
  check("nor with another record", (await alerts(page)) === "");
  await view(page, "budget"); await page.click('[data-action="edit-category"]'); await page.fill("#categoryBudget", "150"); await page.click("#categorySubmitBtn"); await settle(page, 250);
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
  const lines = await all(page, "#dashBudgetAlerts .dash-alert-item");
  check("Dashboard", lines.join(" | ") === "Travel · Yearly: RM1500.00 / RM1000.00 — Over by RM500.00 | Course · Lifetime: RM340.00 / RM400.00 — 85% used", lines.join(" | "));
  await view(page, "insights"); await settle(page, 100);
  const insights = await text(page, "#insightsContent");
  check("Insights", /Travel · Yearly Over by RM500\.00/.test(insights) && /Course · Lifetime 85% used/.test(insights), insights);
});

app("a budget card opens with a tap, also when the finger moves a little", { seed: [RM, monthly("c1", "Food", 100)] }, async (page, check) => {
  await view(page, "budget");
  // What a phone sends for a tap that wobbles by 2 px. (Playwright's own tap never moves.)
  const tap = (selector) => page.evaluate((s) => {
    const target = document.querySelector(s), { left, top } = target.getBoundingClientRect();
    const touch = (dx) => [new Touch({ identifier: 1, target, clientX: left + 5 + dx, clientY: top + 5 })];
    for (const [type, dx] of [["touchstart", 0], ["touchmove", 2], ["touchend", 2]]) {
      target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, changedTouches: touch(dx), touches: type === "touchend" ? [] : touch(dx) }));
    }
    target.click();
  }, selector);
  await tap(".budget-card-name");
  check("the card", await page.isVisible("#budgetRecordsModal"));
  await page.click("#closeBudgetRecordsModal");
  await tap('[data-action="edit-category"]');
  check("its Edit button", (await page.inputValue("#categoryName")) === "Food");
});

app("99.6% of a budget isn't all of it", { seed: [RM, monthly("c1", "Food", 1000), tx("c1", 996, "2026-10-12")] }, async (page, check) => {
  await view(page, "budget");
  check("the card", /99% used/i.test(await text(page, ".budget-badge")) && (await text(page, ".budget-progress-label")) === "99%", await text(page, "#categoryTbody"));
});

app("29 of 100 is 29%, and 110 of 100 is 110%", {
  seed: [RM, monthly("c1", "Food", 100), tx("c1", 29, "2026-10-12"), monthly("c2", "Fun", 100), tx("c2", 110, "2026-10-12"), monthly("c3", "Rent", 90), tx("s", 1000, "2026-10-01", { type: "revenue" })],
}, async (page, check) => {
  await view(page, "budget");
  const shares = await all(page, ".budget-progress-label");
  check("the cards", shares.join() === "29%,110%,0%", shares.join());
  await view(page, "dashboard");
  check("290 of an income of 1000", (await text(page, "#allocNote")).startsWith("29% of income budgeted"), await text(page, "#allocNote"));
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

const stats = async (page) => { await view(page, "stats"); await page.waitForFunction(() => window.Chart?.getChart?.("statsChart") || !document.getElementById("statsChartMessage").hidden); await settle(page, 200); };
const chart = (page) => page.evaluate(() => { const c = window.Chart.getChart("statsChart"); return c.data.labels.map((l, i) => `${l} ${c.data.datasets[0].data[i]}`); });

app("Statistics compares with the calendar month before", {
  now: "2026-11-15T10:00:00+08:00",
  seed: [RM, cat("c1", "Rent"), cat("c2", "Salary"), ...["2026-09-01", "2026-10-01", "2026-11-01"].flatMap((d) => [tx("c1", 1500, d), income("c2", 3000, d)]),
    tx("c1", 500, "2026-09-30"), tx("c1", 500, "2026-10-31"), tx("c1", 500, "2026-11-10")],
}, async (page, check) => {
  await stats(page);
  const trends = async () => `${await text(page, "#expenseTrend")} | ${await text(page, "#revenueTrend")}`;
  check("November like October", (await trends()) === "→ 0% vs prev | → 0% vs prev", await trends());
  await page.fill("#statsMonth", "2026-10"); await settle(page, 150);
  check("October like September", (await trends()) === "→ 0% vs prev | → 0% vs prev", await trends());
  await page.selectOption("#statsRange", "year"); await settle(page, 150);
  check("no records the year before", (await trends()) === "↑ new | ↑ new", await trends());
});

app("Statistics counts a deleted category's spending, and leaves income out of the breakdown", {
  seed: [RM, cat("c1", "Food"), cat("c2", "Salary"), cat("c3", "Shopping"), cat("c5", "Coffee"),
    tx("c1", 300, "2026-10-03"), tx("gone", 700, "2026-10-04", { categoryName: "Travel" }), income("c2", 5000, "2026-10-01"),
    tx("c3", 900, "2026-10-05"), income("c3", 850, "2026-10-06"), tx("old", 40, "2026-10-07", { categoryName: "Coffee" }), tx("c5", 10, "2026-10-08")],
}, async (page, check) => {
  await stats(page);
  const expected = ["Shopping 900", "Travel 700", "Food 300", "Coffee 50"];
  check("the doughnut adds up to the total", (await chart(page)).join() === expected.join() && (await text(page, "#totalExpense")) === "RM1950.00", (await chart(page)).join());
  const chips = await all(page, ".stats-cat-chip");
  check("the list below is the same", chips.join() === expected.map((c) => c.replace(" ", " RM") + ".00").join(), chips.join());
  const colours = await page.evaluate(() => {
    const slices = window.Chart.getChart("statsChart").data.datasets[0].backgroundColor.map((c) => c.replace(" / 0.85", ""));
    return [...document.querySelectorAll(".stats-cat-chip .cat-dot")].every((dot, i) => dot.getAttribute("style") === `background:${slices[i]}`);
  });
  check("in the same colours", colours);
});

app("only income in a month: Statistics says there is no spending", { seed: [RM, cat("c2", "Salary"), income("c2", 5000, "2026-10-01")] }, async (page, check) => {
  await stats(page);
  check("chart and list", (await text(page, "#statsChartMessage")) === "No expense data in this range." && (await text(page, "#statsTbody")) === "No expense data in this range.");
});

app("rent due later this month is counted once, not every day", {
  now: "2026-10-03T10:00:00+08:00",
  seed: [RM, monthly("c1", "Food", 700), monthly("c2", "Rent", 1300), ...["2026-10-01", "2026-10-02", "2026-10-03"].map((d) => tx("c1", 20, d)), tx("c2", 1200, "2026-10-28"), tx("c3", 90, "2026-10-01", { categoryName: "Fee" })],
}, async (page, check) => {
  await stats(page);
  check("Statistics", (await text(page, "#dailyAvgExpense")) === "RM50.00" && (await text(page, "#projectedExpense")) === `~RM${60 + 20 * 28 + 1200 + 90}.00`, `${await text(page, "#dailyAvgExpense")} ${await text(page, "#projectedExpense")}`);
  await view(page, "insights"); await settle(page, 100);
  check("Insights", /spend about RM1910\.00 by month-end \(RM50\.00 a day so far\)/.test(await text(page, "#insightsContent")), await text(page, "#insightsContent"));
  await view(page, "dashboard"); await settle(page, 100);
  const lines = () => all(page, "#dashBudgetAlerts > div");
  check("Dashboard: rent isn't going over", (await lines()).join() === "Rent: RM1200.00 / RM1300.00 — 92% used", (await lines()).join(" | "));
  await add(page, "15.00", "c1");
  await view(page, "dashboard"); await settle(page, 100);
  check("food is, and says when", (await lines()).includes("Food: at this rate you'll spend ~RM775.00 (budget RM700.00) — likely over around day 29."), (await lines()).join(" | "));
});

app("the day before a month's last: 1 day left", { now: "2026-10-30T10:00:00+08:00", seed: [RM, cat("c1", "Food"), tx("c1", 20, "2026-10-01")] }, async (page, check) => {
  await stats(page);
  check("singular", (await text(page, "#daysLeft")) === "1 day", await text(page, "#daysLeft"));
});

app("yearly Statistics without any records is about this year", { seed: [RM] }, async (page, check) => {
  await view(page, "stats"); await page.selectOption("#statsRange", "year"); await settle(page, 150);
  check("range", (await text(page, "#statsRangeLabel")) === "Year range: 2026-01-01 → 2026-12-31", await text(page, "#statsRangeLabel"));
  await add(page, "9.00"); await view(page, "stats"); await settle(page, 100);
  check("the year can be chosen", (await all(page, "#statsYear option")).join() === "2026" && (await page.inputValue("#statsYear")) === "2026");
});

app("a record of next year doesn't become the year shown", { seed: [RM, cat("c1", "Food"), tx("c1", 5, "2027-01-02"), tx("c1", 9, "2026-10-01"), tx("c1", 7, "2024-05-01")] }, async (page, check) => {
  check("this year first", (await page.inputValue("#statsYear")) === "2026" && (await all(page, "#statsYear option")).join() === "2027,2026,2024", (await all(page, "#statsYear option")).join());
});

// Los Angeles is a day behind for most of Malaysia's day; a record's date is a day, not a moment.
app("abroad, a record stays in the month and week it is dated in", {
  zone: "America/Los_Angeles", now: "2026-11-04T12:00:00-08:00",
  seed: [RM, monthly("c1", "Food", 1000), tx("c1", 70, "2026-10-01"), tx("c1", 400, "2026-11-01"), tx("c1", 30, "2026-11-02"), income("c1", 6, "2026-12-01")],
}, async (page, check) => {
  await view(page, "budget"); await settle(page, 100);
  check("Budget", /SPENT RM430\.00 INCOME RM0\.00/i.test(await text(page, "#categoryTbody")), await text(page, "#categoryTbody"));
  await stats(page);
  check("Statistics, the month", (await text(page, "#totalExpense")) === "RM430.00", await text(page, "#totalExpense"));
  await page.selectOption("#statsRange", "week"); await settle(page, 150);
  check("and the week from Monday", (await text(page, "#statsRangeLabel")) === "Week range: 2026-11-02 → 2026-11-08" && (await text(page, "#totalExpense")) === "RM30.00", `${await text(page, "#statsRangeLabel")} ${await text(page, "#totalExpense")}`);
});

// ── Insights and Dashboard ──────────────────────────────────────────────────

app("Insights follows the records and the calendar", { seed: [RM, cat("c1", "Food"), tx("c1", 500, "2026-09-03")] }, async (page, check, { ctx }) => {
  await view(page, "insights"); await settle(page, 100);
  check("nothing yet in October", /Nothing logged this month yet/.test(await text(page, "#insightsContent")));
  await page.evaluate(({ path, data }) => window.__otherDevice(path, { ...data, createdAt: { __ts: Date.now() } }), { path: U + "transactions/new", data: { categoryId: "c1", categoryName: "Food", type: "revenue", amount: 5000, note: "", dateISO: "2026-10-31" } });
  await settle(page, 200);
  const insights = await text(page, "#insightsContent");
  check("a record from another device shows at once", /You're up RM5000\.00/.test(insights), insights);
  check("and compares with a month without income", /↓ spending 100% less/.test(insights) && /↑ income \(none last month\)/.test(insights), insights);
  await ctx.clock.setFixedTime(new Date("2026-11-01T08:00:00+08:00")); await resume(page); await settle(page, 200);
  check("next day it is about November", /Your November so far/.test(await text(page, "#insightsContent")), await text(page, "#insightsContent"));
});

app("budgets that add up to the income leave nothing over", {
  seed: [RM, monthly("c1", "Food", 1000.1), monthly("c2", "Transport", 900.2), monthly("c3", "Rental", 900.3), cat("c4", "Salary"), income("c4", 2800.6, "2026-10-01")],
}, async (page, check) => {
  await view(page, "dashboard"); await settle(page, 100);
  check("allocated to the cent", (await text(page, "#allocNote")) === "100% of income budgeted — RM0.00 still unallocated." && !(await page.evaluate(() => document.getElementById("allocBar").classList.contains("over"))), await text(page, "#allocNote"));
});

app("the Dashboard names deleted categories", {
  seed: [RM, cat("c1", "Food"), tx("gone", 80, "2026-09-02", { categoryName: "Travel" }), tx("gone2", 30, "2026-09-02", { categoryName: "Gym" }), tx("c1", 0.1, "2026-09-02"), tx("c1", 0.3, "2026-10-02")],
}, async (page, check) => {
  await view(page, "dashboard"); await settle(page, 100);
  const rows = await all(page, ".mom-cat-row");
  check("this month vs last month", rows.join(" | ") === "Travel ↓ RM-80.00 (-100%) | Gym ↓ RM-30.00 (-100%) | Food ↑ +RM0.20 (+200%)", rows.join(" | "));
  await page.waitForFunction(() => window.Chart?.getChart?.("trendChart"));
  const chips = await all(page, ".trend-chip");
  check("trends", chips.join(" | ") === "Travel RM80.00 | Gym RM30.00 | Food RM0.40", chips.join(" | "));
  const lines = () => page.evaluate(() => window.Chart.getChart("trendChart")?.data.datasets.map((d) => `${d.label} ${d.data.join()}`).join(" | "));
  check("their lines", (await lines()) === "Travel 0,0,0,0,80,0 | Gym 0,0,0,0,30,0 | Food 0,0,0,0,0.1,0.3", await lines());
  await page.click('.trend-chip:has-text("Travel")'); await settle(page, 100);
  check("a tap hides one", (await lines()) === "Gym 0,0,0,0,30,0 | Food 0,0,0,0,0.1,0.3", await lines());
  for (const chip of ["Gym", "Food"]) { await page.click(`.trend-chip:has-text("${chip}")`); await settle(page, 60); }
  check("none left", (await text(page, "#trendChartMessage")) === "Select at least one category to see its trend.");
});

app("charts follow the theme, also when it is switched", { theme: "dark", seed: [RM, cat("c1", "Food"), tx("c1", 20, "2026-10-01")] }, async (page, check) => {
  await view(page, "dashboard"); await page.waitForFunction(() => window.Chart?.getChart?.("cashflowChart"));
  const colours = () => page.evaluate(() => {
    const { x } = window.Chart.getChart("cashflowChart").options.scales, css = getComputedStyle(document.documentElement);
    return x.ticks.color === css.getPropertyValue("--muted").trim() && x.grid.color === css.getPropertyValue("--border").trim() ? x.ticks.color : "";
  });
  const dark = await colours();
  await page.click("#themeToggleBtn"); await settle(page, 150);
  const light = await colours();
  check("dark, then light", dark && light && dark !== light, `${dark} ${light}`);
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
