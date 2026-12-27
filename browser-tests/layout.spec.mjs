// How the app looks and reads: everything fits a phone whatever the user typed, every
// button can be tapped, and a language switch reaches every text.
import { appTests, view, settle, U, ts, cat, PNG } from "./lib.mjs";

const app = appTests();
const VIEWS = ["record", "records", "budget", "stats", "insights", "dashboard", "goals", "targets", "debts", "subscriptions", "recurring", "settings", "help"];
const at = { createdAt: ts("2026-09-01T00:00:00Z") };
const launched = (page) => page.waitForFunction(() => document.documentElement.classList.contains("splash-gone"));

// Everything a user can type, as one long word, and amounts in the millions.
const LINK = "https://shopee.com.my/product/123456789/9876543210123456789?utm_source=share";
const WORD = "Groceries/Household/Everything32";
let n = 0;
const tx = (amount, dateISO, more = {}) => [`${U}transactions/t${++n}`, { categoryId: "c1", categoryName: WORD, type: "expense", amount, note: "", dateISO, createdAt: ts(dateISO + "T03:00:00Z"), ...more }];
const LONG = [
  [U + "settings/preferences", { currencySymbol: "RM" }],
  cat("c1", WORD, { budget: 1234567.89 }), cat("c2", "薪水"), cat("c3", "Travel", { budget: 3000, budgetPeriod: "year" }),
  tx(1999999.99, "2026-10-30", { note: LINK, tags: ["averylongtagwithoutanyspaces", "短"], receiptCount: 3 }), tx(12.5, "2026-10-31", { note: "=".repeat(60) }), tx(60000, "2026-09-12"),
  tx(2345678.9, "2026-10-31", { categoryId: "c2", type: "revenue", note: "teh tarik and roti canai with friends near the office" }), tx(2900, "2026-10-02", { categoryId: "c3" }),
  ...Array.from({ length: 12 }, (_, i) => tx(20 + i, `2026-10-${10 + i}`, { note: "跟朋友一起吃饭然后去看电影买了一些零食回家" })),
  [U + "savingsGoals/g1", { name: WORD, target: 9999999.99, deadline: "2027-10-31", contributions: [{ id: "a", amount: 1234567.89, kind: "deposit", dateISO: "2026-10-01", note: LINK }], ...at }],
  [U + "targets/x1", { text: `${WORD} ${LINK}`, age: 35, done: true, achievedAge: 34, ...at }], [U + "targets/x2", { text: "House", age: 40, done: false, ...at }],
  [U + "recurring/r1", { categoryId: "c1", categoryName: WORD, type: "expense", amount: 123456.78, note: LINK, dayOfMonth: 28, startISO: "2026-11-01", ...at }],
  [U + "templates/p1", { label: LINK.slice(0, 40), categoryId: "c1", categoryName: WORD, type: "expense", amount: 123456.78, note: LINK, ...at }],
  [U + "debts/d1", { person: WORD, direction: "owed_to_me", amount: 1234567.89, note: LINK, dueDate: "2026-10-01", dateISO: "2026-09-01", status: "outstanding", ...at }],
  [U + "subscriptions/s1", { name: WORD, amount: 123456.78, cycle: "month", nextRenewal: "2026-11-02", categoryId: "c1", categoryName: WORD, status: "active", ...at }],
];

// What reaches past the edge of a `width` wide screen, or can be scrolled sideways inside it.
const tooWide = (page, width) => page.evaluate((W) => {
  const page = document.documentElement.scrollWidth;
  const out = [...document.querySelectorAll("body *")].filter((el) => {
    if (!el.checkVisibility() || el.closest(".sidebar, .sr-only, .skip-link, svg, select")) return false;
    const { left, right, width } = el.getBoundingClientRect();
    if (!width) return false;
    return right > W + 0.5 || left < -0.5 || (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX));
  }).slice(0, 3).map((el) => `${el.tagName.toLowerCase()}${el.id && "#" + el.id}.${el.className}`);
  return page > W || out.length ? `page ${page}: ${out.join(", ")}` : "";
}, width);

async function everythingFits(page, check, { width }) {
  const look = async (name) => { const problem = await tooWide(page, width); check(name, !problem, problem); };
  const dialog = async (name, viewName, button) => {
    await view(page, viewName); await page.locator(button).first().click(); await settle(page, 250);
    await look(name);
    await page.keyboard.press("Escape"); await settle(page, 60);
  };
  for (const name of VIEWS) { await view(page, name); await settle(page, name === "dashboard" || name === "stats" ? 400 : 60); await look(name); }
  await dialog("a budget's records", "budget", ".budget-card-name");
  await dialog("the edit form", "records", '[data-action="edit-tx"]');
  await dialog("a question", "records", '[data-action="delete-tx"]');
  await dialog("a day of the heatmap", "dashboard", '[data-date="2026-10-30"]');
  await dialog("a goal's history", "goals", '[data-action="toggle-history"]');
  await dialog("adding money to a goal", "goals", '[data-action="open-contribute"]');
  await dialog("editing a target", "targets", '[data-action="edit-target"]');
}
const fits = (width, lang) => [{ width, lang, seed: LONG }, (page, check) => everythingFits(page, check, { width })];

app("no page or dialog is wider than the smallest iPhone, in English", ...fits(320, "en"));
app("no page or dialog is wider than the smallest iPhone, in Chinese", ...fits(320, "zh"));
app("no page or dialog is wider than an ordinary iPhone", ...fits(393, "en"));

app("the header is one row at every width, also with the Offline sign", {
  init: "window.__OFFLINE = true; Object.defineProperty(navigator, 'onLine', { get: () => false });",
}, async (page, check) => {
  check("offline sign", await page.isVisible("#offlinePill"));
  // Fonts differ from phone to phone: also with one that is much wider.
  for (const lang of ["en", "zh", "en, a wider font"]) {
    if (lang.includes("wider")) await page.addStyleTag({ content: "header * { letter-spacing: 0.25em !important; }" });
    await page.evaluate(() => { document.getElementById("authStatus").textContent = "Signed in: a.rather.long.address@mail.example.com"; });
    for (const width of [320, 350, 351, 360, 375, 393, 402, 430, 600, 640, 641, 700, 979, 980, 1100]) {
      await page.setViewportSize({ width, height: 852 });
      const { height, wide, gap, narrow } = await page.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        return {
          height: box("header").height, wide: document.documentElement.scrollWidth, gap: box("#offlinePill").left - box("header h1").right,
          narrow: [...document.querySelectorAll("header button")].filter((b) => b.getBoundingClientRect().width < 44).map((b) => b.id),
        };
      });
      check(`${lang} ${width}`, height < 70 && wide <= width && gap >= 0 && !narrow.length, `${height}px high, ${wide}px wide, ${gap}px between, too narrow to tap: ${narrow}`);
    }
    await page.click("#langToggleBtn");
  }
});

// Buttons and fields that have no scroll position in which they can be tapped.
const covered = (page) => page.evaluate(() => {
  const end = document.documentElement.scrollHeight - innerHeight;
  const free = (el) => [0.4, 0.6, 0.25].some((part) => {
    const box = el.getBoundingClientRect();
    scrollTo(0, Math.max(0, Math.min(end, box.top + scrollY + box.height / 2 - innerHeight * part)));
    const { left, right, top, height } = el.getBoundingClientRect();
    return [(left + right) / 2, right - 6].every((x) => {
      const hit = document.elementFromPoint(x, top + height / 2);
      return hit && (el.contains(hit) || hit.contains(el));
    });
  });
  return [...document.querySelectorAll("main .view-section.active :is(button, input, select, a, label.btn)")]
    .filter((el) => el.checkVisibility() && !free(el)).map((el) => el.id || el.dataset.action || el.textContent.trim());
});
const nothingCovered = async (page, check) => {
  await launched(page);
  for (const name of VIEWS) {
    await view(page, name); await settle(page, 80);
    const list = await covered(page);
    check(name, !list.length, list.join(", "));
  }
};
app("every button can be tapped: none stays under the floating ones", { seed: LONG }, nothingCovered);
app("every button can be tapped on the smallest iPhone too", { width: 320, seed: LONG }, nothingCovered);

app("Add Record on a phone: the assistant opens from the action row", {}, async (page, check) => {
  check("no floating button over the form", !(await page.isVisible("#assistantFab")) && !(await page.isVisible("#quickAddFab")));
  await page.click("#assistantBarBtn");
  check("it opens", await page.isVisible("#assistantInput"));
  await page.keyboard.press("Escape"); await view(page, "budget");
  check("elsewhere it floats", (await page.isVisible("#assistantFab")) && (await page.isVisible("#quickAddFab")));
});

app("on a computer: the assistant floats on every page, dates stay on one line", { width: 1280, seed: LONG }, async (page, check) => {
  check("Add Record", (await page.isVisible("#assistantFab")) && !(await page.isVisible("#assistantBarBtn")) && !(await page.isVisible("#quickAddFab")));
  await view(page, "records"); await settle(page, 80);
  const lines = await page.$$eval("#txTbody td:first-child", (cells) => cells.map((cell) => { const text = document.createRange(); text.selectNodeContents(cell); return text.getClientRects().length; }));
  check("dates", lines.length > 5 && lines.every((count) => count === 1), String(lines));
});

app("a budget's records on a phone: the pencil doesn't lie over the note", { seed: LONG }, async (page, check) => {
  await view(page, "budget"); await page.locator(".budget-card-name").first().click(); await settle(page, 300);
  const over = await page.$$eval("#budgetRecordsTbody tr", (rows) => rows.filter((row) => {
    const pencil = row.querySelector(".row-go").getBoundingClientRect(), text = document.createRange();
    text.selectNodeContents(row.cells[3]);
    return [...text.getClientRects()].some((line) => line.right > pencil.left && line.left < pencil.right && line.bottom > pencil.top && line.top < pencil.bottom);
  }).length);
  check("none", over === 0, `${over} records`);
});

app("the closed menu casts no shadow on the page and can't be reached with Tab", {}, async (page, check) => {
  const menu = () => page.$eval(".sidebar", (el) => { const { visibility, boxShadow } = getComputedStyle(el); return `${visibility} ${boxShadow === "none" ? "" : "shadow"}`.trim(); });
  check("closed", (await menu()) === "hidden", await menu());
  await page.click("#menuBtn"); await settle(page, 400);
  check("open", (await menu()) === "visible shadow", await menu());
  await page.click('.sidebar-item[data-view="budget"]'); await settle(page, 400);
  check("closed again, on the page picked", (await menu()) === "hidden" && (await page.isVisible("#categoryForm")), await menu());
  // Opened again while it is still closing.
  await page.evaluate(() => { for (const id of ["menuBtn", "closeSidebar", "menuBtn"]) document.getElementById(id).click(); }); await settle(page, 500);
  check("the page behind it stays dark", await page.isVisible("#sidebarOverlay"));
  await page.mouse.click(380, 600); await settle(page, 500);
  check("and a tap there closes it", (await menu()) === "hidden" && (await page.isHidden("#sidebarOverlay")), await menu());
});

app("the heatmap's day numbers can be read on every shade", {
  seed: [cat("c1", "Food"), tx(1000, "2026-10-05"), tx(600, "2026-10-06"), tx(300, "2026-10-07")],
}, async (page, check) => {
  for (const theme of ["light", "dark"]) {
    await view(page, "dashboard"); await settle(page, 200);
    const shades = await page.$$eval('[data-date="2026-10-05"], [data-date="2026-10-06"], [data-date="2026-10-07"]', (days) => days.map((day) => {
      const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const paint = (color, alpha = 1) => { canvas.globalAlpha = alpha; canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); return [...canvas.getImageData(0, 0, 1, 1).data]; };
      const light = (rgb) => rgb.slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      paint(getComputedStyle(document.body).backgroundColor);
      paint(getComputedStyle(day.closest(".card")).backgroundColor);
      const number = getComputedStyle(day.querySelector(".heatmap-daynum"));
      const back = light(paint(getComputedStyle(day).backgroundColor)), text = light(paint(number.color, Number(number.opacity)));
      return { shade: day.className.match(/heatmap-l\d/)[0], contrast: (Math.max(back, text) + 0.05) / (Math.min(back, text) + 0.05) };
    }));
    check(`${theme}: three shades`, new Set(shades.map((s) => s.shade)).size === 3, JSON.stringify(shades));
    for (const { shade, contrast } of shades) check(`${theme} ${shade}`, contrast >= 4.5, contrast.toFixed(2));
    await page.click("#themeToggleBtn"); await settle(page, 300);
  }
});

// ── Language ────────────────────────────────────────────────────────────────

// Every text on the page, and what a screen reader or a tooltip says.
const texts = (page) => page.evaluate(() => {
  const out = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode;
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.nodeValue.replace(/\s+/g, " ").trim();
      if (text && node.parentElement.checkVisibility()) out.push(text);
    } else if (node.checkVisibility()) {
      for (const name of ["title", "aria-label", "alt", "placeholder"]) if (node.getAttribute(name)) out.push(`${name}: ${node.getAttribute(name)}`);
    }
  }
  return out;
});

/**
 * Takes the same steps in a page that was in `lang` from the start, and in one that
 * switches to it afterwards: both must read the same, then and in each of `views`.
 */
async function readsTheSame(check, lang, options, steps, views = []) {
  const read = async (start) => {
    const { ctx, page } = await app.open({ ...options, lang: start });
    await launched(page);
    const seen = {};
    await steps(page);
    if (start !== lang) { await page.click("#langToggleBtn"); await settle(page, 200); }
    seen.now = await texts(page);
    for (const name of views) { await view(page, name); await settle(page, 100); seen[name] = await texts(page); }
    await ctx.close();
    return seen;
  };
  const [direct, switched] = await Promise.all([read(lang), read(lang === "en" ? "zh" : "en")]);
  for (const name of Object.keys(direct)) {
    const only = (a, b) => a.filter((text) => !b.includes(text));
    const stale = only(switched[name], direct[name]), missing = only(direct[name], switched[name]);
    check(`${lang}, ${name}`, !stale.length && !missing.length, `${stale.join(" | ")} instead of ${missing.join(" | ")}`);
  }
  return direct;
}

const WORDS = [
  cat("c1", "Food", { budget: 100 }), cat("c2", "Travel", { budget: 500, budgetPeriod: "year" }), cat("c3", "Gym"),
  tx(85, "2026-10-02", { categoryName: "Food", note: "lunch" }), tx(40, "2026-10-04", { categoryName: "Food", note: "lunch" }), tx(20, "2026-10-05", { categoryId: "gone", categoryName: "" }), tx(900, "2026-09-01", { categoryName: "Food", type: "revenue" }),
  [U + "savingsGoals/g1", { name: "Japan", target: 8000, deadline: "2027-10-31", contributions: [{ id: "a", amount: 100, kind: "deposit", dateISO: "2026-10-01", note: "" }, { id: "b", amount: 50, kind: "withdraw", dateISO: "2026-10-02", note: "" }], ...at }],
  [U + "targets/x1", { text: "Swim", age: 35, done: true, achievedAge: 34, ...at }],
  [U + "debts/d1", { person: "Ahmad", direction: "owed_to_me", amount: 200, note: "", dueDate: "2026-10-10", dateISO: "2026-09-01", status: "outstanding", ...at }],
  [U + "subscriptions/s1", { name: "Netflix", amount: 45, cycle: "month", nextRenewal: "2026-11-02", categoryId: "c1", categoryName: "Food", status: "active", ...at }],
];

app("a language switch changes everything on the page, also what the code wrote there", { waitSignedIn: false }, async (_, check) => {
  const steps = async (page) => {
    // The budget form's button after "Edit", and messages that were on screen.
    await view(page, "budget"); await page.locator('[data-action="edit-category"]').first().click(); await page.click("#cancelCategoryEdit");
    await view(page, "goals"); await page.click('[data-action="toggle-history"]'); await page.locator('[data-action="delete-contribution"]').last().click(); await page.click('[data-action="open-contribute"]');
    await page.fill('.goal-contrib-form [name="amount"]', "70"); await page.selectOption('.goal-contrib-form [name="kind"]', "withdraw"); await page.click('.goal-contrib-form [type="submit"]');
    await view(page, "settings"); await page.fill("#pdfReportMonth", "2020-01"); await page.click("#exportPdfBtn");
    await view(page, "record"); await page.setInputFiles("#txReceiptInput", { name: "a.png", mimeType: "image/png", buffer: PNG });
    await page.selectOption("#txCategory", "c3"); await page.fill("#txNote", "lunch"); await page.click("#txSubmitBtn"); await settle(page, 400);
  };
  const [en] = await Promise.all(["en", "zh"].map((lang) => readsTheSame(check, lang, { seed: WORDS }, steps, VIEWS)));
  for (const [name, text] of [
    ["now", "Enter an amount greater than 0."], ["now", "alt: Pending photo 1"], ["budget", "Add category"], ["settings", "No transactions found for 2020-01"],
    ["goals", "Part of this deposit was already withdrawn. Remove that withdrawal first."], ["goals", "You can only withdraw up to 50.00."],
  ]) check(`on screen: ${text}`, en[name].includes(text));
  check("on screen: the suggested category", en.now.some((text) => text.startsWith("Suggest: Food")));
});

app("a language switch changes the sign-in error and the page's own error", { waitSignedIn: false }, async (_, check) => {
  const signedOut = { init: "window.__SIGNED_OUT = true;", waitSignedIn: false };
  const signIn = (page) => page.click("#signInBtn");
  check("sign-in error", (await readsTheSame(check, "en", signedOut, signIn)).now.includes("Please enter email and password."));
  await readsTheSame(check, "zh", signedOut, signIn);
  const refused = async (page) => {
    await page.evaluate(() => { window.__REFUSE = "resource-exhausted"; });
    await view(page, "targets"); await page.fill("#targetText", "Swim"); await page.fill("#targetAge", "40"); await page.click('#targetForm [type="submit"]'); await settle(page, 200);
  };
  check("page error", (await readsTheSame(check, "en", {}, refused)).now.some((text) => text.startsWith("Quota exceeded")));
  await readsTheSame(check, "zh", {}, refused);
});

app("keyboard: Tab goes round inside a dialog, Escape goes back to where it was opened, and N does nothing behind it", { width: 1200, seed: LONG, init: "window.print = () => {};" }, async (page, check) => {
  const at = () => page.evaluate(() => { const el = document.activeElement; return { id: el.id, action: el.dataset.action, dialog: el.closest('[role="dialog"], [role="alertdialog"], #report')?.closest("[id]").id }; });
  for (const [viewName, button, id] of [
    ["budget", ".budget-card-name", "budgetRecordsModal"],
    ["records", '[data-action="receipts-tx"]', "receiptViewerModal"],
    ["records", '[data-action="delete-tx"]', "confirmToast"],
    ["dashboard", '[data-date="2026-10-30"]', "dayDetailModal"],
    ["settings", "#exportPdfBtn", "report"],
  ]) {
    await view(page, viewName); await settle(page, 100);
    await page.locator(button).first().focus();
    const from = await at();
    await page.locator(button).first().click(); await settle(page, 150);
    const outside = [];
    for (const key of ["Tab", ...Array(25).fill("Tab"), ...Array(30).fill("Shift+Tab")]) {
      await page.keyboard.press(key);
      const now = await page.evaluate((d) => { const el = document.activeElement; return document.getElementById(d).contains(el) ? "" : el.id || el.tagName; }, id);
      if (now) outside.push(`${key} → ${now}`);
    }
    check(`${id}: Tab stays inside`, !outside.length, outside.slice(0, 3).join(", "));
    await page.locator(`#${id} button`).first().focus();
    await page.keyboard.press("n"); await settle(page, 150);
    check(`${id}: N does nothing behind it`, (await page.evaluate(() => document.body.dataset.view)) === viewName);
    await page.keyboard.press("Escape"); await settle(page, 100);
    check(`${id}: Escape goes back to the button`, JSON.stringify(await at()) === JSON.stringify(from), `${JSON.stringify(await at())} instead of ${JSON.stringify(from)}`);
  }
  await page.keyboard.press("n"); await settle(page, 200);
  check("without a dialog N opens Add Record", (await at()).id === "txAmount", JSON.stringify(await at()));
});
