// How the app looks and reads: everything fits a phone whatever the user typed, every
// button can be tapped, and a language switch reaches every text.
import { appTests, view, addForm, pick, openRecord, settle, docs, U, ts, cat, PNG } from "./lib.mjs";
import { pdfOf } from "./files.mjs";

const app = appTests();
const VIEWS = ["record", "records", "budget", "stats", "dashboard", "wallets", "goals", "targets", "debts", "subscriptions", "recurring", "settings", "help"];
const at = { createdAt: ts("2026-09-01T00:00:00Z") };
/** Opens what is folded away on the page: forms to add something, tags and photos, the filters. */
const unfold = (page) => page.evaluate(() => { for (const box of document.querySelectorAll(".view-section.active details")) box.open = true; document.getElementById("filterForm").hidden = false; });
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
  [U + "debts/d1", { person: WORD, direction: "owed_to_me", amount: 1234567.89, note: LINK, dueDate: "2026-10-01", dateISO: "2026-09-01", status: "outstanding", payments: { p1: { amount: 234567.89, dateISO: "2026-10-05", createdAtISO: "" } }, ...at }],
  [U + "subscriptions/s1", { name: WORD, amount: 123456.78, cycle: "month", nextRenewal: "2026-11-02", categoryId: "c1", categoryName: WORD, status: "active", walletId: "w1", ...at }],
  [U + "wallets/w1", { name: "WWWWWWWWWWWWWWWWWWWWWWWW", kind: "bank", opening: 99999999.99, since: "2026-10-01", ...at }], [U + "wallets/w2", { name: "CIMB Visa Signature Card", kind: "card", opening: -1234567.89, since: "2026-10-01", ...at }],
  tx(1234.5, "2026-10-31", { walletId: "w1", note: LINK }), tx(12.5, "2026-10-31", { walletId: "w2" }),
  [U + "transfers/m1", { fromId: "w1", fromName: "WWWWWWWWWWWWWWWWWWWWWWWW", toId: "w2", toName: "CIMB Visa Signature Card", amount: 1234567.89, dateISO: "2026-10-30", note: LINK, ...at }],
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
  const dialog = async (name, viewName, ...buttons) => {
    await view(page, viewName);
    for (const button of buttons) { await page.locator(button).first().click(); await settle(page, 300); }
    await look(name);
    for (const _ of buttons) await page.keyboard.press("Escape");
    await settle(page, 60);
  };
  for (const name of VIEWS) { await view(page, name); await settle(page, 60); await look(name); await unfold(page); await look(`${name}, all of it`); }
  await dialog("a budget's records", "budget", ".budget-row");
  await dialog("the form of a budget", "budget", ".budget-row", "#editCategoryBtn");
  await dialog("the edit form", "records", "#recordList .rec");
  await dialog("a question", "records", "#recordList .rec", "#editTxDeleteBtn");
  await dialog("a category in Statistics", "stats", ".spend-row");
  await dialog("a day of the calendar", "stats", '[data-date="2026-10-30"]');
  await dialog("a goal's history", "goals", '[data-action="toggle-history"]');
  await dialog("adding money to a goal", "goals", '[data-action="open-contribute"]');
  await dialog("editing a target", "targets", '[data-action="edit-target"]');
  await dialog("a wallet", "wallets", "#walletList .rec");
  await dialog("the form of a wallet", "wallets", "#walletList .rec", "#editWalletBtn");
  await dialog("a transfer", "wallets", "#walletList .rec", '#walletRecords [data-action="open-transfer"]');
  await dialog("a part of a debt", "debts", '[data-action="add-payment"]');
  await view(page, "settings");
  const importing = async (name, file) => {
    await page.setInputFiles(await page.isVisible("#importModal") ? "#importBody [data-statement]" : '.view-section[data-view="settings"] [data-statement]', { name: `${WORD.replaceAll("/", "-")}-${LINK.length}.csv`, mimeType: "text/csv", buffer: Buffer.from(file) });
    await page.waitForSelector("#importAddBtn, #importBody .callout"); await page.evaluate(() => { for (const box of document.querySelectorAll("#importBody details")) box.open = true; }); await settle(page, 100);
    await look(name);
  };
  await importing("a file with nothing in it", "hello");
  // Two accounts, amounts in the millions, one that is there already and one the balance doesn't fit.
  await importing("a bank statement", `Date,Description,Amount\n2026-10-31,${LINK},1234.50\n2026-10-30,${LINK},9999999.99\n2026-10-30,${WORD} ${WORD},1234567.89\n2026-10-29,SALARY ${WORD},2345678.90\n2026-10-28,${"=".repeat(60)},5.00`);
  await page.click("#importAddBtn"); await look("a bank statement with something missing");
  await page.click("#closeImportModal");
  if (await page.isVisible("#confirmToast")) await page.click("#confirmYesBtn");
}
const fits = (width, lang) => [{ width, lang, seed: LONG }, (page, check) => everythingFits(page, check, { width })];

app("no page or dialog is wider than the smallest iPhone, in English", ...fits(320, "en"));
app("no page or dialog is wider than the smallest iPhone, in Chinese", ...fits(320, "zh"));
app("no page or dialog is wider than an ordinary iPhone", ...fits(393, "en"));

// Texts with too little contrast to what is behind them (WCAG: 4.5, large ones 3).
const hardToRead = (page) => page.evaluate(() => {
  const read = (colour) => { const [r, g, b, a = 1] = colour.match(/[\d.]+/g).map(Number); return colour.startsWith("color") ? [r * 255, g * 255, b * 255, a] : [r, g, b, a]; };
  const over = (top, below) => { const a = top[3] + below[3] * (1 - top[3]); return a ? [...[0, 1, 2].map((i) => (top[i] * top[3] + below[i] * below[3] * (1 - top[3])) / a), a] : below; };
  const light = (c) => c.slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const out = new Set(), texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node; (node = texts.nextNode()); ) {
    const el = node.parentElement;
    if (!/[\p{L}\p{N}]/u.test(node.data) || !el.checkVisibility() || el.closest(".sr-only, .skip-link, .sidebar, option, svg, :disabled, .heat-0.later")) continue;
    let behind = [0, 0, 0, 0], opacity = 1, picture = false;
    for (let p = el; p; p = p.parentElement) {
      const { backgroundImage, backgroundColor, opacity: part } = getComputedStyle(p);
      opacity *= part;
      if (behind[3] < 1 && !picture) { picture = backgroundImage !== "none"; behind = over(behind, read(backgroundColor)); }
    }
    if (picture) continue;
    const { color, fontSize, fontWeight } = getComputedStyle(el), ink = read(color);
    ink[3] *= opacity;
    const [a, b] = [light(over(ink, behind)), light(behind)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05);
    if (ratio < (parseFloat(fontSize) >= (fontWeight >= 700 ? 18.66 : 24) ? 3 : 4.5)) out.add(`${ratio.toFixed(1)} "${node.data.trim().slice(0, 20)}" ${el.className || el.parentElement.id || el.parentElement.className}`);
  }
  return [...out].slice(0, 5).join(", ");
});
for (const theme of ["light", "dark"]) app(`every text can be read: ${theme}`, { theme, seed: LONG, now: "2026-10-20T10:00:00+08:00" }, async (page, check) => {
  await launched(page);
  await page.addStyleTag({ content: "* { animation: none !important; transition: none !important; }" });
  const look = async (name) => { const list = await hardToRead(page); check(name, !list, list); };
  for (const name of VIEWS) { await view(page, name); await unfold(page); await settle(page, 80); await look(name); }
  for (const [name, ...buttons] of [
    ["records", "#recordList .rec"], ["records", "#recordList .rec", "#editTxDeleteBtn"], ["budget", ".budget-row", "#editCategoryBtn"],
    ["wallets", "#walletList .rec", "#editWalletBtn"], ["wallets", "#walletList .rec", '#walletRecords [data-action="open-transfer"]'], ["goals", '[data-action="toggle-history"]', '[data-action="open-contribute"]'],
    ["debts", '[data-action="add-payment"]'], ["settings", "#inviteBtn"], ["records", "#assistantBtn"],
  ]) {
    await view(page, name);
    for (const button of buttons) { await page.locator(button).first().click(); await settle(page, 300); }
    await look(`${name}: ${buttons.at(-1)}`);
    for (const _ of buttons) await page.keyboard.press("Escape");
    await settle(page, 60);
  }
});

app("Statistics: a large number is written smaller, not over two lines", {
  seed: [[U + "settings/preferences", { currencySymbol: "RM" }], cat("c1", "Food"), tx(80948.64, "2026-10-20", { categoryName: "Food" }), tx(9000, "2026-10-21", { categoryName: "Food", type: "revenue" })],
}, async (page, check) => {
  await page.addStyleTag({ content: ".stat-row b { font-family: monospace !important; }" }); // as wide on every machine
  await view(page, "stats"); await settle(page, 200);
  for (const width of [320, 393, 1100]) {
    await page.setViewportSize({ width, height: 852 }); await settle(page, 100);
    const { broken, sizes } = await page.evaluate(() => {
      const numbers = [...document.querySelectorAll(".stat-row b")], range = document.createRange();
      return {
        broken: numbers.filter((b) => { range.selectNodeContents(b); return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1; }).map((b) => b.textContent),
        sizes: [...document.querySelectorAll(".stat-row")].map((row) => [...new Set([...row.querySelectorAll("b")].map((b) => Math.round(parseFloat(getComputedStyle(b).fontSize))))].join("/")),
      };
    });
    check(`${width}: on one line, the three of a row alike`, !broken.length && sizes.every((s) => s >= 11), `${broken.join(", ")} ${sizes.join(", ")}`);
  }
});

// In Safari the rows of a grid may keep the height they had before.
app("the phone is turned: everything goes where it is when the page is opened that way", { seed: LONG }, async (page, check) => {
  const places = () => page.$$eval(".view-section.active *", (els) => els.filter((el) => el.getClientRects().length).map((el) => { const { left, top, width, height } = el.getBoundingClientRect(); return `${el.id || el.tagName} ${[left, top + scrollY, width, height].map(Math.round)}`; }));
  await page.addStyleTag({ content: "* { animation: none !important; }" });
  for (const name of ["stats", "dashboard", "subscriptions"]) for (const width of [320, 852, 393]) {
    await view(page, name); await settle(page, 100);
    await page.setViewportSize({ width, height: 852 }); await settle(page, 150);
    const turned = await places();
    await view(page, "help"); await view(page, name); await settle(page, 100);
    const opened = await places(), other = opened.filter((place, i) => place !== turned[i]);
    check(`${name}, ${width}`, turned.length === opened.length && !other.length, `${other.length}: ${other.slice(0, 3).join(" | ")}`);
  }
});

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
          narrow: [...document.querySelectorAll("header button")].filter((b) => b.checkVisibility() && b.getBoundingClientRect().width < 44).map((b) => b.id),
        };
      });
      check(`${lang} ${width}`, height < 70 && wide <= width && gap >= 0 && !narrow.length, `${height}px high, ${wide}px wide, ${gap}px between, too narrow to tap: ${narrow}`);
    }
    await page.click("#langToggleBtn");
  }
});

// Buttons and fields that have no scroll position in which they can be tapped.
const covered = (page, within = "main .view-section.active") => page.evaluate((within) => {
  const root = document.querySelector(within);
  const end = document.documentElement.scrollHeight - innerHeight;
  const free = (el) => [0.4, 0.6, 0.25].some((part) => {
    const box = el.getBoundingClientRect();
    if (root.matches(".view-section")) scrollTo(0, Math.max(0, Math.min(end, box.top + scrollY + box.height / 2 - innerHeight * part)));
    else el.scrollIntoView({ block: part === 0.25 ? "start" : part === 0.6 ? "end" : "center" });
    const { left, right, top, height } = el.getBoundingClientRect();
    return [left + 6, (left + right) / 2, right - 6].every((x) => {
      const hit = document.elementFromPoint(x, top + height / 2);
      return hit && (el.contains(hit) || hit.contains(el));
    });
  });
  return [...root.querySelectorAll(":is(button, input, select, a, label.btn)")]
    .filter((el) => el.checkVisibility() && !el.matches(".sr-only") && !free(el)).map((el) => el.id || el.dataset.action || el.name || el.textContent.trim());
}, within);
const nothingCovered = async (page, check) => {
  await launched(page);
  for (const name of VIEWS) {
    await view(page, name); await unfold(page); await settle(page, 80);
    const list = await covered(page);
    check(name, !list.length, list.join(", "));
  }
  for (const [name, id, ...buttons] of [
    ["budget", "budgetRecordsModal", ".budget-row"],
    ["budget", "categoryModal", ".budget-row", "#editCategoryBtn"],
    ["records", "editTxModal", "#recordList .rec"],
    ["records", "receiptViewerModal", "#recordList .rec", "#editTxPhotosBtn"],
    ["records", "confirmToast", "#recordList .rec", "#editTxDeleteBtn"],
    ["stats", "dayDetailModal", '[data-date="2026-10-30"]'],
    ["debts", "paymentModal", '[data-action="add-payment"]'],
    ["records", "assistantPanel", "#assistantBtn"],
  ]) {
    await view(page, name);
    for (const button of buttons) { await page.locator(button).first().click(); await settle(page, 350); }
    let list = await covered(page, `#${id}`);
    for (let tries = 0; tries < 8 && list.length; tries++) { await settle(page, 150); list = await covered(page, `#${id}`); } // it goes up with the keyboard
    check(id, (await page.isVisible(`#${id}`)) && !list.length, list.join(", "));
    for (const _ of buttons) await page.keyboard.press("Escape");
  }
  if (await page.isHidden("#menuBtn")) return;
  await page.click("#menuBtn"); await settle(page, 400);
  const list = await covered(page, ".sidebar");
  check("the menu", !list.length, list.join(", "));
};
app("every button can be tapped: none stays under the bar at the bottom", { seed: LONG }, nothingCovered);
app("every button can be tapped on the smallest iPhone too", { width: 320, seed: LONG }, nothingCovered);

app("on a phone: the pages used most are in the bar at the bottom, the others in the menu, the assistant in the header", { seed: LONG }, async (page, check) => {
  const at = () => page.evaluate(() => document.body.dataset.view);
  const tabs = await page.$$eval(".tab", (all) => all.map((tab) => tab.dataset.view));
  check("five pages", tabs.join() === "dashboard,records,record,budget,stats", tabs.join());
  for (const name of tabs) {
    await page.click(`.tab[data-view="${name}"]`);
    const current = await page.$$eval('.tab[aria-current="page"]', (all) => all.map((tab) => tab.dataset.view).join());
    check(`${name}: opens and is marked`, (await at()) === name && current === name, `${await at()} ${current}`);
  }
  await page.click("#menuBtn"); await settle(page, 400);
  const others = await page.$$eval(".sidebar-item", (all) => all.filter((item) => item.checkVisibility()).map((item) => item.dataset.view));
  check("the menu has the rest", others.join() === "wallets,goals,targets,recurring,debts,subscriptions,settings,help", others.join());
  check("and who is signed in", /me@example\.com|Signed in/.test(await page.textContent("#sidebarAccount")), await page.textContent("#sidebarAccount"));
  await page.click('.sidebar-item[data-view="debts"]'); await settle(page, 400);
  check("a page of the menu", (await at()) === "debts" && !(await page.$('.tab[aria-current="page"]')), await at());
  await page.click("#assistantBtn");
  check("the assistant", await page.isVisible("#assistantInput"));
  await page.keyboard.press("Escape");
  await page.click('.tab[data-view="record"]');
  check("Add Record is ready for the amount", (await page.evaluate(() => document.activeElement.id)) === "txAmount");
});

// An iPhone's keyboard covers the page's lower half without making the page smaller, and may
// push the page up a little to show a field. In these tests it comes and goes with __keyboard().
const PHONE = { keyboard: 0, init: `const box = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, scale: 1 }); Object.defineProperty(window, "visualViewport", { value: box });
  window.__keyboard = (covers, pushed = 0) => { Object.assign(box, { height: innerHeight - covers, offsetTop: pushed }); box.dispatchEvent(new Event("resize")); };` };
const keyboard = (page, covers, pushed) => page.evaluate(([covers, pushed]) => window.__keyboard(covers, pushed), [covers, pushed]);

app("with the keyboard up: Save and what it says stay above it, the bar at the bottom is out of the way", {
  seed: [cat("c1", "Food"), cat("c2", "Car")], ...PHONE,
}, async (page, check) => {
  await launched(page);
  const bottom = (id) => page.$eval(id, (el) => (el.checkVisibility() ? Math.round(el.getBoundingClientRect().bottom) : 0));
  const without = await bottom("#txSubmitBtn");
  check("Save is over the bar", without < (await page.$eval("#tabbar", (el) => el.getBoundingClientRect().top)), String(without));
  await page.click("#txAmount"); await keyboard(page, 336); await page.keyboard.type("1250"); await settle(page, 300);
  check("Save is over the keyboard", (await bottom("#txSubmitBtn")) <= 516 && (await bottom("#txSubmitBtn")) > 440, String(await bottom("#txSubmitBtn")));
  await page.keyboard.press("Enter"); await settle(page, 200);
  check("so is what is missing", (await page.textContent("#txFormError")) === "Pick a category." && (await bottom("#txFormError")) < 516 && (await bottom("#txFormError")) > 60, `${await page.textContent("#txFormError")} ${await bottom("#txFormError")}`);
  await pick(page, "#txCategory", "c2"); await page.click("#txAmount"); await page.keyboard.press("Enter"); await settle(page, 200);
  check("and Undo", (await page.isVisible("#undoToast")) && (await bottom("#undoToast")) <= 516, String(await bottom("#undoToast")));
  await keyboard(page, 0); await settle(page, 200);
  check("without it as before", (await bottom("#txSubmitBtn")) === without, String(await bottom("#txSubmitBtn")));
});

/** Waits until a window is where it should be: what of it can't be used, of the field that is typed in, Save and what is beside it? Seen is the screen from `top` to `end`. */
const inWindow = async (page, id, field, top, end, isSheet) => {
  for (let tries = 0; ; tries++) {
    const now = await unusable(page, id, field, top, end);
    if (isSheet && now.bottom !== end) now.wrong.push("the window's lower edge");
    if (!now.wrong.length || tries > 15) return now;
    await settle(page, 60);
  }
};
const unusable = (page, id, field, top, end) => page.evaluate(([id, field, top, end]) => {
  const box = document.querySelector(id), all = box.querySelector(".edit-modal") ?? box, wrong = [], round = (at) => `${Math.round(at.top)}–${Math.round(at.bottom)}`;
  const at = all.getBoundingClientRect(), typed = all.querySelector(field);
  if (at.top < top || at.bottom > end + 1) wrong.push("the window");
  if (document.activeElement !== typed) wrong.push(`the focus is on ${document.activeElement.id || document.activeElement.tagName}`);
  for (const el of [typed, ...all.querySelectorAll(":is(.form-actions, .assistant-input-row) button")]) {
    const own = el.getBoundingClientRect(), hit = document.elementFromPoint((own.left + own.right) / 2, (own.top + own.bottom) / 2);
    if (el.checkVisibility() && (own.top < at.top || own.bottom > at.bottom || !el.contains(hit))) wrong.push(`${el.id || field} ${round(own)}`);
  }
  return { bottom: Math.round(at.bottom), at: `${round(at)} of ${top}–${end}`, wrong };
}, [id, field, top, end]);

for (const [device, width, height, covers] of [["a large iPhone", 430, 932, 379], ["the smallest iPhone", 320, 568, 297], ["an iPhone held sideways", 844, 390, 210], ["an iPad", 1024, 768, 400]]) app(`no window stays behind the keyboard: ${device}`, { width, seed: LONG, ...PHONE }, async (page, check) => {
  await page.setViewportSize({ width, height }); await keyboard(page, 0); await launched(page);
  for (const [name, button, id, ...fields] of [ // the first field is the one that has the focus at once
    ["debts", '[data-action="add-payment"]', "#paymentModal", "#paymentAmount"],
    ["wallets", '[data-action="transfer"]', "#transferModal", "#transferAmount", "#transferNote"],
    ["wallets", "#addWalletBtn", "#walletFormModal", "#walletName", "#walletAmount"],
    ["budget", "#addCategoryBtn", "#categoryModal", "#categoryName", "#categoryBudget"],
    ["records", "#recordList .rec", "#editTxModal", "#editTxAmount", "#editTxTags", "#editTxNote"],
    ["settings", "#inviteBtn", "#sharingModal", "[name=name]"],
    ["settings", "", "#importModal", "[name=password]"],
    ["records", "#assistantBtn", "#assistantPanel", "#assistantInput"],
  ]) {
    await view(page, name);
    if (button) await page.locator(button).first().click();
    else await page.setInputFiles('.view-section[data-view="settings"] [data-statement]', { name: "a.pdf", mimeType: "application/pdf", buffer: pdfOf([[]], "1234") });
    await page.waitForSelector(`${id} ${fields[0]}`); await settle(page, 60);
    await page.waitForFunction((id) => !document.querySelector(id).getAnimations({ subtree: true }).length, id);
    const place = () => page.$eval(id, (el) => { const { top, bottom } = (el.querySelector(".edit-modal") ?? el).getBoundingClientRect(); return `${Math.round(top)}–${Math.round(bottom)}`; });
    const before = await place();
    if (["#walletFormModal", "#editTxModal", "#sharingModal"].includes(id)) await page.focus(`${id} ${fields[0]}`);
    for (const field of fields) for (const pushed of [0, 120]) {
      await keyboard(page, covers, pushed); await page.focus(`${id} ${field}`);
      const { at, wrong } = await inWindow(page, id, field, pushed, height - covers + pushed, width < 980 && (id !== "#assistantPanel" || width < 600));
      check(`${id} ${field}${pushed ? ", the page pushed up" : ""}`, !wrong.length, `${at}: ${wrong.join(", ")}`);
    }
    await page.evaluate(() => document.activeElement.blur()); await keyboard(page, 0);
    for (let tries = 0; tries < 15 && (await place()) !== before; tries++) await settle(page, 60);
    check(`${id} without it: as before`, (await place()) === before, `${await place()}, was ${before}`);
    await page.keyboard.press("Escape"); await settle(page, 60);
  }
});

app("the keyboard's numbers come late or are left behind, and Save stays under the finger", { seed: LONG, ...PHONE }, async (page, check) => {
  await launched(page); await view(page, "debts");
  const at = (el) => page.$eval(el, (e) => { const { top, bottom } = e.getBoundingClientRect(); return { top: Math.round(top), bottom: Math.round(bottom) }; });
  const bottom = async () => (await at("#paymentModal .edit-modal")).bottom;
  await page.click('[data-action="add-payment"]');
  await page.evaluate(() => { visualViewport.dispatchEvent(new Event("resize")); setTimeout(() => { visualViewport.height = innerHeight - 336; }, 300); }); await settle(page, 700);
  check("the event first, the height later", (await bottom()) === 516, String(await bottom()));
  // iOS 26 forgets a part of what it covered, and how far it had pushed the page.
  await page.evaluate(() => { document.activeElement.blur(); window.__keyboard(24, 30); }); await settle(page, 400);
  check("closed: the window is at the lower edge again", (await bottom()) === 852, String(await bottom()));
  await page.click("#paymentAmount"); await keyboard(page, 336); await page.keyboard.type("10050"); await settle(page, 300);
  for (let tries = 0; tries < 15 && (await bottom()) !== 516; tries++) await settle(page, 60);
  const save = await at("#paymentSubmitBtn");
  await page.mouse.move(196, (save.top + save.bottom) / 2); await page.mouse.down();
  await page.evaluate(() => { document.activeElement.blur(); window.__keyboard(0); }); await settle(page, 300);
  check("the field is left before the tap is a click: nothing moves", (await bottom()) === 516, String(await bottom()));
  await page.mouse.up(); await settle(page, 200);
  const { payments } = (await docs(page, `${U}debts/`)).d1;
  check("and it saves", (await page.isHidden("#paymentModal")) && Object.values(payments).some((p) => p.amount === 100.5), JSON.stringify(payments));

  await page.setViewportSize({ width: 393, height: 640 }); await page.click("#assistantBtn");
  for (const words of ["how much this month", "how much last month", "how much this year", "how much today"]) { await page.fill("#assistantInput", words); await page.keyboard.press("Enter"); await settle(page, 60); }
  const without = await at("#assistantChat");
  await keyboard(page, 336); await settle(page, 400);
  const [chat, answer] = [await at("#assistantChat"), await at("#assistantChat > :last-child")];
  check("less of the chat is seen, but its end", chat.bottom - chat.top < without.bottom - without.top - 50 && answer.bottom <= chat.bottom && answer.bottom > chat.top, JSON.stringify([without, chat, answer]));
  // A home-screen app may be told that the page is lower now, though nothing in it has moved.
  await page.evaluate(() => { Object.defineProperty(window, "innerHeight", { value: 304 }); visualViewport.dispatchEvent(new Event("resize")); }); await settle(page, 400);
  check("whatever innerHeight says", (await at("#assistantPanel")).bottom === 304, JSON.stringify(await at("#assistantPanel")));
});

app("on a computer: the menu stays beside the page, without a bar at the bottom; × closes it", { width: 1280, seed: LONG }, async (page, check) => {
  const menu = () => page.evaluate(() => document.querySelector(".sidebar").getBoundingClientRect().right > 0 && document.querySelector(".sidebar").checkVisibility({ visibilityProperty: true }));
  const beside = () => page.evaluate(() => document.querySelector("main").getBoundingClientRect().left >= document.querySelector(".sidebar").getBoundingClientRect().right);
  check("open at the start, beside the page", (await menu()) && (await beside()));
  check("no bar", !(await page.isVisible("#tabbar")));
  await page.click('.sidebar-item[data-view="records"]'); await settle(page, 400);
  check("still open on another page", (await menu()) && (await page.isVisible("#recordList")));
  await page.click("#closeSidebar");
  for (let i = 0; i < 20 && await menu(); i++) await settle(page, 100); // it slides out, slowly on a busy machine
  check("× closes it", !(await menu()));
  await page.click('[data-open-view="help"]:visible'); await settle(page, 200);
  check("it stays closed", !(await menu()));
  await page.click("#menuBtn");
  for (let i = 0; i < 20 && !(await menu()); i++) await settle(page, 100);
  check("the button opens it again", (await menu()) && !(await page.isVisible("#sidebarOverlay")));
});

app("a long note leaves room for the amount: every record's amount can be read", { width: 320, seed: LONG }, async (page, check) => {
  for (const [name, list, open] of [["records", "#recordList"], ["dashboard", "#dashRecentTx"], ["budget", "#budgetRecordsList", ".budget-row"], ["stats", "#dayDetailList", '[data-date="2026-10-30"]']]) {
    await view(page, name); if (open) await page.locator(open).first().click(); await settle(page, 300);
    const rows = await page.$$eval(`${list} .rec`, (all) => all.map((rec) => {
      const text = rec.querySelector(".rec-text").getBoundingClientRect(), amount = rec.querySelector(".rec-amount"), box = amount.getBoundingClientRect();
      return { amount: amount.textContent, free: text.right <= box.left + 0.5, whole: amount.scrollWidth <= amount.clientWidth + 1 && box.right <= rec.getBoundingClientRect().right, high: rec.getBoundingClientRect().height };
    }));
    const wrong = rows.filter((r) => !r.free || !r.whole || r.high < 44);
    check(name, rows.length > 0 && !wrong.length, JSON.stringify(wrong.slice(0, 3)));
  }
});

app("the closed menu casts no shadow on the page and can't be reached with Tab", {}, async (page, check) => {
  const menu = () => page.$eval(".sidebar", (el) => { const { visibility, boxShadow } = getComputedStyle(el); return `${visibility} ${boxShadow === "none" ? "" : "shadow"}`.trim(); });
  check("closed", (await menu()) === "hidden", await menu());
  await page.click("#menuBtn"); await settle(page, 400);
  check("open", (await menu()) === "visible shadow", await menu());
  await page.click('.sidebar-item[data-view="goals"]'); await settle(page, 400);
  check("closed again, on the page picked", (await menu()) === "hidden" && (await page.isVisible("#goalsContainer")), await menu());
  // Opened again while it is still closing.
  await page.evaluate(() => { for (const id of ["menuBtn", "closeSidebar", "menuBtn"]) document.getElementById(id).click(); }); await settle(page, 500);
  check("the page behind it stays dark", await page.isVisible("#sidebarOverlay"));
  await page.mouse.click(380, 600); await settle(page, 500);
  check("and a tap there closes it", (await menu()) === "hidden" && (await page.isHidden("#sidebarOverlay")), await menu());
});

app("the calendar's days and amounts can be read on every shade", {
  seed: [cat("c1", "Food"), tx(1000, "2026-10-05"), tx(30, "2026-10-06"), tx(20, "2026-10-07"), tx(10, "2026-10-08")],
}, async (page, check) => {
  for (const theme of ["light", "dark"]) {
    await view(page, "stats"); await settle(page, 200);
    const shades = await page.$$eval(["05", "06", "07", "08"].flatMap((d) => [`[data-date="2026-10-${d}"] span`, `[data-date="2026-10-${d}"] b`]).join(), (texts) => texts.map((el) => {
      const day = el.closest(".heat-day");
      const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const paint = (color, alpha = 1) => { canvas.globalAlpha = alpha; canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); return [...canvas.getImageData(0, 0, 1, 1).data]; };
      const light = (rgb) => rgb.slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
      paint(getComputedStyle(document.body).backgroundColor);
      paint(getComputedStyle(day.closest(".panel")).backgroundColor);
      const number = getComputedStyle(el);
      const back = light(paint(getComputedStyle(day).backgroundColor)), text = light(paint(number.color, Number(number.opacity)));
      return { shade: day.className.match(/heat-\d/)[0], text: el.textContent, contrast: (Math.max(back, text) + 0.05) / (Math.min(back, text) + 0.05) };
    }));
    check(`${theme}: four shades`, new Set(shades.map((s) => s.shade)).size === 4 && shades.length === 8, JSON.stringify(shades));
    for (const { shade, text, contrast } of shades) check(`${theme} ${shade}, "${text}"`, contrast >= 4.5, contrast.toFixed(2));
    await page.click("#themeToggleBtn"); await settle(page, 300);
  }
});

app("the calendar's amounts stay in their cells, however large", {
  width: 320, seed: [cat("c1", "House"), ...[0.4, 9999.49, 9999.5, 99499, 999499, 999500, 9949999, 9950000, 340000000, 999999999.99].map((amount, i) => tx(amount, `2026-10-${10 + i}`))],
}, async (page, check) => {
  await view(page, "stats"); await settle(page, 200);
  const days = await page.$$eval("#heatmapCalendar b", (all) => all.filter((b) => b.textContent).map((b) => {
    const cell = b.closest(".heat-day").getBoundingClientRect();
    const range = document.createRange(); range.selectNodeContents(b);
    const text = range.getBoundingClientRect();
    return { text: b.textContent, fits: text.left >= cell.left && text.right <= cell.right };
  }));
  check("short", days.map((d) => d.text).join() === "1,9999,10k,99k,999k,1.0M,9.9M,10M,340M,1.0B", days.map((d) => d.text).join());
  check("all of them fit", days.every((d) => d.fits), days.filter((d) => !d.fits).map((d) => d.text).join());
});

app("Undo after deleting in a short list of records: the window's title and × stay free", {
  seed: [cat("c1", "Food", { budget: 500 }), tx(12, "2026-10-31", { categoryName: "Food" }), tx(30, "2026-10-31", { categoryName: "Food" })],
}, async (page, check) => {
  for (const [name, viewName, opener, title] of [["a day", "stats", '[data-date="2026-10-31"]', "#dayDetailTitle"], ["a budget", "budget", ".budget-row", "#budgetRecordsTitle"]]) {
    await view(page, viewName); await page.click(opener); await settle(page, 450);
    await page.locator(".records-modal:visible .rec").first().click(); await page.click("#editTxDeleteBtn"); await page.click("#confirmYesBtn"); await settle(page, 300);
    const covered = await page.evaluate((title) => {
      const box = document.querySelector(title).closest(".edit-modal"), toast = document.getElementById("undoToast").getBoundingClientRect();
      return { shown: toast.height > 0, head: Math.round(box.querySelector(".edit-modal-header").getBoundingClientRect().bottom), toast: Math.round(toast.top) };
    }, title);
    check(name, covered.shown && covered.head <= covered.toast, JSON.stringify(covered));
    await page.click("#undoBtn"); await settle(page, 450); await page.keyboard.press("Escape"); await settle(page, 450);
  }
});

// Only Chromium can pretend to have a notch; the styles are the same everywhere.
if (process.env.BROWSER !== "webkit") app("an iPhone held sideways: nothing to read or tap is beside its notch", { seed: LONG, init: "window.print = () => {};" }, async (page, check, { ctx }) => {
  const notch = { top: 0, bottom: 21, left: 59, right: 59 };
  const cdp = await ctx.newCDPSession(page);
  await page.setViewportSize({ width: 852, height: 393 });
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { ...notch, topMax: 0, bottomMax: 21, leftMax: 59, rightMax: 59 } });
  const beside = () => page.evaluate(({ left, right }) => {
    const top = [...document.querySelectorAll(".edit-modal-overlay, #report, #assistantPanel")].filter((el) => el.checkVisibility()).pop() ?? document;
    return [...top.querySelectorAll("button, input, select, textarea, a, summary, h1, h2, h3, .rec")].filter((el) => {
      const box = el.getBoundingClientRect();
      return el.checkVisibility() && box.width && box.right > 0 && !el.closest(".skip-link, .sidebar:not(.open)") && (box.left < left - 0.5 || box.right > innerWidth - right + 0.5);
    }).slice(0, 3).map((el) => el.id || el.className || el.tagName).join(", ");
  }, notch);
  const look = async (name) => { await settle(page, 350); const found = await beside(); check(name, !found, found); };
  for (const name of VIEWS) { await view(page, name); await look(name); }
  for (const [name, viewName, ...buttons] of [
    ["a record", "records", "#recordList .rec"], ["a budget", "budget", ".budget-row"], ["a day", "stats", '[data-date="2026-10-30"]'], ["a wallet", "wallets", "#walletList .rec"], ["the assistant", "record", "#assistantBtn"], ["the report", "settings", "#exportPdfBtn"],
  ]) {
    await view(page, viewName); await page.locator(buttons[0]).first().click(); await look(name);
    await page.keyboard.press("Escape"); await settle(page, 450);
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
    // Titles and hints of windows that were open, and messages that were on screen.
    await addForm(page, "budget"); await page.click("#closeCategoryModal"); await page.click(".budget-row"); await page.click("#closeBudgetRecordsModal");
    await view(page, "stats"); await page.click(".spend-row");
    await view(page, "goals"); await page.click('[data-action="toggle-history"]'); await page.locator('[data-action="delete-contribution"]').last().click(); await page.click('[data-action="open-contribute"]');
    await page.fill('.goal-contrib-form [name="amount"]', "70"); await page.selectOption('.goal-contrib-form [name="kind"]', "withdraw"); await page.click('.goal-contrib-form [type="submit"]');
    await view(page, "settings"); await page.fill("#pdfReportMonth", "2020-01"); await page.click("#exportPdfBtn");
    await view(page, "record"); await page.click("#txMore > summary"); await page.setInputFiles("#txReceiptInput", { name: "a.png", mimeType: "image/png", buffer: PNG });
    await pick(page, "#txCategory", "c3"); await page.fill("#txNote", "lunch"); await page.click("#txSubmitBtn"); await settle(page, 400);
  };
  const [en] = await Promise.all(["en", "zh"].map((lang) => readsTheSame(check, lang, { seed: WORDS }, steps, VIEWS)));
  for (const [name, text] of [
    ["now", "Enter an amount greater than 0."], ["now", "alt: Pending photo 1"], ["budget", "Add category"], ["settings", "No transactions found for 2020-01"],
    ["goals", "Part of this deposit was already withdrawn. Remove that withdrawal first."], ["goals", "You can only withdraw up to 50.00."],
  ]) check(`on screen: ${text}`, en[name].includes(text));
  check("on screen: the suggested category", en.now.includes("Usually") && en.now.includes(": tap to use it"));
});

app("a language switch changes the sign-in error and the page's own error", { waitSignedIn: false }, async (_, check) => {
  const signedOut = { init: "window.__SIGNED_OUT = true;", waitSignedIn: false };
  const signIn = (page) => page.click("#signInBtn");
  check("sign-in error", (await readsTheSame(check, "en", signedOut, signIn)).now.includes("Please enter email and password."));
  await readsTheSame(check, "zh", signedOut, signIn);
  const refused = async (page) => {
    await page.evaluate(() => { window.__REFUSE = "resource-exhausted"; });
    await addForm(page, "targets"); await page.fill("#targetText", "Swim"); await page.fill("#targetAge", "40"); await page.click('#targetForm [type="submit"]'); await settle(page, 200);
  };
  check("page error", (await readsTheSame(check, "en", {}, refused)).now.some((text) => text.startsWith("Quota exceeded")));
  await readsTheSame(check, "zh", {}, refused);
});

app("keyboard: Tab goes round inside a dialog, Escape goes back to where it was opened, and N does nothing behind it", { width: 1200, seed: LONG, init: "window.print = () => {};" }, async (page, check) => {
  const at = () => page.evaluate(() => { const el = document.activeElement; return { id: el.id, action: el.dataset.action, dialog: el.closest('[role="dialog"], [role="alertdialog"], #report')?.closest("[id]").id }; });
  for (const [viewName, button, id, first] of [
    ["budget", ".budget-row", "budgetRecordsModal"],
    ["budget", "#addCategoryBtn", "categoryModal"],
    ["records", '#recordList .rec:has-text("teh tarik")', "editTxModal"], // income: the second of the two types is picked
    ["records", "#editTxPhotosBtn", "receiptViewerModal", "#recordList .rec"],
    ["records", "#editTxDeleteBtn", "confirmToast", "#recordList .rec"],
    ["stats", '[data-date="2026-10-30"]', "dayDetailModal"],
    ["debts", '[data-action="add-payment"]', "paymentModal"],
    ["settings", "#exportPdfBtn", "report"],
  ]) {
    await view(page, viewName); await settle(page, 100);
    if (first) { await page.locator(first).first().click(); await settle(page, 150); }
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
