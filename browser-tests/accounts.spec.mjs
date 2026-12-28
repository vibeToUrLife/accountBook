// Signing in and out: nothing of one account is left for the next, what goes wrong is said
// in the interface's language, and the app starts in a browser that blocks storage.
import { appTests, docs, signInAs, reopen, SLOW_PHOTOS, view, addForm, editCategory, settle, U, ts, cat, PNG } from "./lib.mjs";

const app = appTests();
const RM = [U + "settings/preferences", { currencySymbol: "RM" }];
const BOB = { uid: "bob", email: "bob@example.com" };
const tx = (id, catId, amount, dateISO, note = "", type = "expense") =>
  [U + "transactions/" + id, { categoryId: catId, categoryName: "", type, amount, note, dateISO, createdAt: ts(dateISO + "T03:00:00Z") }];
const authError = (page) => page.evaluate(() => { const el = document.getElementById("authError"); return el.hidden ? "" : el.textContent; });
const appError = (page) => page.evaluate(() => { const el = document.getElementById("appError"); return el.hidden ? "" : document.getElementById("appErrorText").textContent; });
const signedOut = (page) => page.evaluate(() => !document.getElementById("authCard").hidden && document.getElementById("appContent").hidden);
const calls = (page) => page.evaluate(() => (window.__authCalls || []).join());
const VIEWS = ["records", "budget", "stats", "dashboard", "wallets", "goals", "targets", "debts", "subscriptions", "recurring", "settings", "record"];
// On a phone signing out is in the menu.
const signOut = async (page) => { await page.click("#menuBtn"); await page.click("#menuSignOutBtn"); };

// Everything on the page that says `word`: drawn, typed or only in the markup.
const traces = (page, word) => page.evaluate((w) => {
  const has = (s) => String(s).toLowerCase().includes(w);
  const found = [...document.querySelectorAll("input, select, textarea")].filter((el) => has(el.value)).map((el) => `#${el.id}=${el.value}`);
  const html = document.body.innerHTML;
  if (has(html)) found.push("page: " + html.slice(Math.max(0, html.toLowerCase().indexOf(w) - 80), html.toLowerCase().indexOf(w) + 60));
  return found;
}, word);

const ALICE = [
  [U + "settings/preferences", { currencySymbol: "ALI" }],
  cat("a1", "Alice food", { budget: 100, monthlyBudgets: { "2026-10": 100 } }), cat("a2", "Alice clinic"),
  tx("t1", "a1", 95, "2026-10-05", "Alice dinner"), tx("t2", "a2", 40, "2026-10-06", "Alice therapy"),
  [U + "savingsGoals/g1", { name: "Alice trip", target: 500, contributions: [], createdAt: ts("2026-09-01T00:00:00Z") }],
  [U + "targets/l1", { text: "Alice house", age: 40, done: false, createdAt: ts("2026-09-01T00:00:00Z") }],
  [U + "debts/d1", { person: "Alice's friend", direction: "owed_to_me", amount: 70, note: "", dueDate: "2026-11-05", status: "outstanding", createdAt: ts("2026-09-01T00:00:00Z") }],
  [U + "subscriptions/s1", { name: "Alice TV", categoryId: "a1", categoryName: "Alice food", amount: 55, cycle: "month", nextRenewal: "2026-11-20", status: "active", createdAt: ts("2026-09-01T00:00:00Z") }],
  [U + "recurring/r1", { categoryId: "a1", categoryName: "Alice food", type: "expense", amount: 10, note: "Alice rent", dayOfMonth: 5, startISO: "2026-11-01", createdAt: ts("2026-09-01T00:00:00Z") }],
  [U + "templates/m1", { label: "Alice lunch", categoryId: "a1", categoryName: "Alice food", type: "expense", amount: 9, note: "", createdAt: ts("2026-09-01T00:00:00Z") }],
];
const BOBS = [
  ["users/bob/categories/b1", { name: "Bob food", budget: 0, budgetPeriod: "month", createdAt: ts("2026-09-01T00:00:00Z") }],
  ["users/bob/transactions/b2", { categoryId: "b1", categoryName: "Bob food", type: "expense", amount: 3, note: "Bob tea", dateISO: "2026-10-30", createdAt: ts("2026-10-30T03:00:00Z") }],
];

// Alice opens every page and leaves something unsaved in every form.
async function aliceAtWork(page) {
  for (const name of VIEWS) { await view(page, name); await settle(page, 60); }
  await page.fill("#txNote", "Alice draft");
  await page.setInputFiles("#txReceiptInput", { name: "alice.png", mimeType: "image/png", buffer: PNG }); await settle(page, 300);
  await addForm(page, "goals"); await page.click('[data-action="open-contribute"]'); await page.fill('.goal-contrib-form [name="note"]', "Alice bonus"); await page.fill("#goalName", "Alice boat");
  await view(page, "targets"); await page.click('[data-action="edit-target"]'); await page.fill("#targetCurrentAge", "33");
  await addForm(page, "debts"); await page.fill("#debtPerson", "Alice's cousin");
  await view(page, "budget"); await editCategory(page, "a1"); await page.fill("#categoryName", "Alice food 2");
  await view(page, "stats"); await page.click(".spend-row"); await page.click('[data-date="2026-10-05"]'); await settle(page, 200);
  await view(page, "records"); await page.fill("#searchInput", "alice d"); await settle(page, 400);
  await page.click(".rec:visible"); await settle(page, 300); await page.click("#closeEditModal");
  await page.click("#assistantBtn"); await settle(page, 300);
  await page.fill("#assistantInput", "Alice lunch 5"); await page.click("#assistantSendBtn"); await page.fill("#assistantInput", "Alice again"); await settle(page, 200);
}

async function bobSeesOnlyHisOwn(page, check) {
  check("opens on the first page", (await page.evaluate(() => document.body.dataset.view)) === "record");
  check("no photo waits on the form", (await page.locator("#txReceiptPreview img").count()) === 0);
  for (const name of VIEWS) {
    await view(page, name); await settle(page, 80);
    const found = [...(await traces(page, "alice")), ...(await traces(page, "ali3")), ...(await traces(page, "ali9"))];
    check(`${name}: nothing of Alice`, found.length === 0, found.join(" | "));
  }
  check("no currency of hers in Settings", (await page.inputValue("#currencySymbolInput")) === "", await page.inputValue("#currencySymbolInput"));
  check("nor her age", (await page.inputValue("#targetCurrentAge")) === "", await page.inputValue("#targetCurrentAge"));
  await addForm(page, "budget");
  check("a new category, not a change to hers", (await page.textContent("#categoryModalTitle")) === "Add category" && (await page.inputValue("#categoryName")) === "", await page.inputValue("#categoryName"));
  await page.click("#closeCategoryModal");
  await view(page, "records"); await settle(page, 80);
  check("his own records are there", /Bob tea/.test(await page.textContent("#recordList")), await page.textContent("#recordList"));
}

app("signing out leaves nothing for the next account, on screen or in a form", { seed: [...ALICE, ...BOBS] }, async (page, check) => {
  await aliceAtWork(page);
  await page.click("#closeAssistant");
  const loaded = page.waitForEvent("load", { timeout: 5000 });
  await signOut(page);
  await loaded; await settle(page, 300);
  check("the sign-in form is there, and empty", (await signedOut(page)) && (await page.inputValue("#authEmail")) === "" && (await page.inputValue("#authPassword")) === "");
  const left = await traces(page, "alice");
  check("nothing of Alice", left.length === 0, left.join(" | "));

  await page.fill("#authEmail", BOB.email); await page.fill("#authPassword", "secret-1"); await page.click("#signInBtn"); await settle(page, 600);
  await bobSeesOnlyHisOwn(page, check);
  await view(page, "record");
  await page.fill("#txAmount", "7.00"); await page.keyboard.press("Enter"); await settle(page, 300);
  const his = Object.values(await docs(page, "users/bob/transactions/")).find((t) => t.amount === 7);
  check("his new record is only his", his?.categoryId === "b1" && his.note === "" && his.receiptCount === 0, JSON.stringify(his));
});

app("another account signing in from another tab: this one starts over for it", { seed: [...ALICE, ...BOBS] }, async (page, check) => {
  await aliceAtWork(page);
  await page.evaluate(() => { window.__before = true; });
  await signInAs(page, BOB);
  check("on a new page", !(await page.evaluate(() => window.__before)));
  await bobSeesOnlyHisOwn(page, check);
});

app("signing out offline asks first: what isn't sent yet would wait for this account to come back", { seed: [RM, cat("c1", "Food")] }, async (page, check) => {
  await page.evaluate(() => { window.__OFFLINE = true; window.__notify(); window.__before = true; });
  await page.fill("#txAmount", "12"); await page.keyboard.press("Enter"); await settle(page, 300);
  await signOut(page); await settle(page, 1900);
  check("asks", /haven't reached the server yet/.test(await page.textContent("#confirmText")) && (await page.isVisible("#confirmToast")), await page.textContent("#confirmText"));
  await page.click("#confirmNoBtn"); await settle(page, 200);
  check("no: still signed in, and can be tapped again", !(await signedOut(page)) && (await page.isEnabled("#menuSignOutBtn")) && (await page.evaluate(() => window.__before)));
  await signOut(page); await settle(page, 1900);
  const loaded = page.waitForEvent("load", { timeout: 5000 });
  await page.click("#confirmYesBtn"); await loaded; await settle(page, 300);
  check("yes: signed out", await signedOut(page));
});

app("signing out: a photo just picked still gets to its record, a record that isn't finished is dropped", {
  seed: [RM, cat("c1", "Food")],
  init: `${SLOW_PHOTOS}; addEventListener("pagehide", () => { if (location.href !== "about:blank") sessionStorage.setItem("writes", JSON.stringify(window.__writes)); });`,
}, async (page, check) => {
  const form = () => page.evaluate(() => txAmount.value + txNote.value + document.querySelectorAll("#txReceiptPreview .receipt-thumb").length);
  const leave = async () => { const loaded = page.waitForEvent("load", { timeout: 5000 }); await signOut(page); await loaded; await settle(page, 300); };
  await page.setInputFiles("#txReceiptInput", { name: "receipt.png", mimeType: "image/png", buffer: PNG });
  await page.fill("#txAmount", "12"); await page.click("#txSubmitBtn");
  await page.fill("#txNote", "half a record");
  await leave();
  const written = await page.evaluate(() => JSON.parse(sessionStorage.getItem("writes")).map(([how, path]) => `${how} ${path.split("/").slice(2).filter((_, i) => i % 2 === 0).join("/")}`).join(", "));
  check("the photo was saved first", written === "set transactions, set transactions/receipts, update transactions", written);
  check("signed out, and nothing of the form is kept on the device", (await signedOut(page)) && !(await page.evaluate(() => JSON.stringify(localStorage).includes("half a record"))));
  await signInAs(page, { uid: "u1", email: "me@example.com" });
  check("back in: an empty form", (await form()) === "0", await form());

  await page.fill("#txNote", "waits for me"); await signInAs(page, BOB);
  check("someone else signs in: not theirs", (await form()) === "0", await form());
  await signInAs(page, { uid: "u1", email: "me@example.com" });
  check("without signing out it is still there", (await form()) === "waits for me0", await form());
});

app("the current age belongs to the account, also one saved by an earlier version", { init: "window.__SIGNED_OUT = true;", waitSignedIn: false, seed: ALICE }, async (page, check) => {
  await page.waitForFunction(() => !document.getElementById("authCard").hidden);
  await page.evaluate(() => localStorage.setItem("accountBook.currentAge", "33"));
  const age = async () => { await view(page, "targets"); return page.inputValue("#targetCurrentAge"); };
  await signInAs(page, { uid: "u1", email: "alice@example.com" });
  check("the first account takes over the saved one", (await age()) === "33" && /in 7 yrs/.test(await page.textContent("#targetsContainer")), await page.textContent("#targetsContainer"));
  await signInAs(page, BOB);
  check("the next has none", (await age()) === "", await age());
  await page.fill("#targetCurrentAge", "25");
  await signInAs(page, { uid: "u1", email: "alice@example.com" });
  check("each keeps its own", (await age()) === "33", await age());
  await page.fill("#targetCurrentAge", ""); await signInAs(page, BOB); await signInAs(page, { uid: "u1", email: "alice@example.com" });
  check("and can remove it", (await age()) === "", await age());
});

// ── The sign-in form ────────────────────────────────────────────────────────

const OUT = { init: "window.__SIGNED_OUT = true;", waitSignedIn: false, seed: [RM, cat("c1", "Food")] };
const formShown = (page) => page.waitForFunction(() => !document.getElementById("authCard").hidden);
const fail = (page, ...codes) => page.evaluate((c) => { window.__AUTH_ERRORS = c; }, codes);

app("Enter (Go on a phone's keyboard) signs in; it never creates an account", { ...OUT, width: 1280 }, async (page, check) => {
  await formShown(page);
  check("no menu before that", await page.isHidden("#menuBtn") && await page.isHidden(".sidebar"));
  await page.fill("#authEmail", "bob@example.com"); await page.press("#authEmail", "Enter"); await settle(page, 100);
  check("without a password: asks for it", /enter email and password/.test(await authError(page)) && (await calls(page)) === "", await authError(page));
  await page.fill("#authPassword", "secret-1"); await page.press("#authPassword", "Enter"); await settle(page, 500);
  check("signed in", (await calls(page)) === "sign in:bob@example.com" && !(await signedOut(page)), await calls(page));
  check("then there is one", await page.isVisible("#menuBtn") && await page.isVisible(".sidebar"));
});

app("why signing in failed is said in Chinese, never in Firebase's words", { ...OUT, lang: "zh" }, async (page, check) => {
  await formShown(page);
  await page.fill("#authEmail", "bob@example"); await page.fill("#authPassword", "secret-1");
  for (const [code, says] of Object.entries({
    "auth/invalid-credential": /邮箱或密码错误。如果是用 Google 注册的/,
    "auth/invalid-email": /邮箱地址格式不对/,
    "auth/too-many-requests": /尝试次数太多/,
    "auth/user-disabled": /已被停用/,
    "auth/internal-error": /^登录失败。 \(auth\/internal-error\)$/,
  })) {
    await fail(page, code); await page.click("#signInBtn"); await settle(page, 60);
    const text = await authError(page);
    check(code, says.test(text) && !/Firebase|Error/.test(text), text);
    check(`${code}: can try again`, await page.isEnabled("#signInBtn"));
  }
});

app("Forgot password: a link by mail, in the app's language, and never a word about who has an account", { ...OUT, lang: "zh" }, async (page, check) => {
  const note = () => page.evaluate(() => { const el = document.getElementById("authNote"); return el.hidden ? "" : el.textContent; });
  const forgot = async () => { await page.click("#forgotPasswordBtn"); await settle(page, 80); };
  await formShown(page);
  await forgot();
  check("no email typed yet: asks for it", (await authError(page)) === "请先填写邮箱。" && (await calls(page)) === "" && (await page.evaluate(() => document.activeElement.id)) === "authEmail", await authError(page));
  await page.fill("#authEmail", " bob@example.com "); await forgot();
  const said = await note();
  check("sent, in Chinese", (await calls(page)) === "reset:bob@example.com:zh-CN" && /如果 bob@example\.com 在这里有账号/.test(said) && (await authError(page)) === "", `${await calls(page)} ${said} ${await authError(page)}`);
  await fail(page, "auth/user-not-found"); await forgot();
  check("nobody by that address: the same answer", (await note()) === said && (await authError(page)) === "", `${await note()} ${await authError(page)}`);
  await fail(page, "auth/too-many-requests"); await forgot();
  check("not sent: says why, and nothing about a link", /尝试次数太多/.test(await authError(page)) && (await note()) === "", `${await authError(page)} ${await note()}`);
  await page.click("#langToggleBtn"); await forgot();
  check("in English", (await calls(page)).endsWith("reset:bob@example.com:en") && /If bob@example\.com has an account here/.test(await note()), await note());
  await page.fill("#authPassword", "secret-1"); await page.press("#authPassword", "Enter"); await settle(page, 500);
  check("signing in works as before", !(await signedOut(page)));
});

app("Google: closing its window is a no; where popups don't work, the page goes there instead", OUT, async (page, check) => {
  await formShown(page);
  await fail(page, "auth/popup-closed-by-user"); await page.click("#googleBtn"); await settle(page, 60);
  check("closed: says so and stays", (await calls(page)) === "popup" && /popup was closed/.test(await authError(page)), `${await calls(page)} ${await authError(page)}`);
  await page.click("#googleBtn"); await settle(page, 60);
  check("tried again: without a popup this time", (await calls(page)) === "popup,redirect", await calls(page));

  await page.reload(); await formShown(page);
  await fail(page, "auth/popup-blocked"); await page.click("#googleBtn"); await settle(page, 60);
  check("blocked: at once", (await calls(page)) === "popup,redirect", await calls(page));
});

// ── Trouble ─────────────────────────────────────────────────────────────────

app("a browser that blocks storage: the app says so, and works", {
  ...OUT,
  init: () => {
    window.__SIGNED_OUT = true;
    for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(window, name, { get() { throw new DOMException("Access is denied for this document.", "SecurityError"); } });
  },
}, async (page, check) => {
  await formShown(page);
  check("the sign-in form says what is wrong", /blocking storage/.test(await authError(page)), await authError(page));
  check("records aren't kept in a cache that needs storage", (await page.evaluate(() => window.__cache)) === "memory");
  await page.evaluate(() => window.__signIn({ uid: "u1", email: "me@example.com" })); await settle(page, 500);
  await page.fill("#txAmount", "12"); await page.keyboard.press("Enter"); await settle(page, 300);
  check("records are saved", Object.values(await docs(page, U + "transactions/")).length === 1);
  await view(page, "targets"); await page.fill("#targetCurrentAge", "30");
  await page.click("#themeToggleBtn");
});

app("elsewhere records are kept on the device", { seed: [RM] }, async (page, check) => {
  check("persistent cache", (await page.evaluate(() => window.__cache)) === "persistent");
});

// Listening again after 30 s, here after 300 ms.
const soon = "const later = setTimeout; window.setTimeout = (f, ms, ...a) => later(f, ms === 30000 ? 300 : ms, ...a);";
app("records that can't be loaded: says so instead of showing an empty book, and tries again", {
  init: soon + 'window.__LISTEN_ERRORS = { "users/u1/transactions": "unavailable" };', seed: [RM, cat("c1", "Food"), tx("t1", "c1", 9, "2026-10-30", "noodles")],
}, async (page, check) => {
  await settle(page, 900);
  check("says so", /unavailable/.test(await appError(page)), await appError(page));
  check("the launch screen didn't wait for them", await page.evaluate(() => document.documentElement.classList.contains("splash-leaving") || !document.getElementById("splash")));
  await page.evaluate(() => { window.__LISTEN_ERRORS = {}; }); await settle(page, 600);
  await view(page, "records"); await settle(page, 100);
  check("there once it works again", /noodles/.test(await page.textContent("#recordList")));
});
