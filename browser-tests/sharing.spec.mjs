// One book for several people (js/features/sharing.js): inviting, joining, changing between
// books, leaving, and what others may have put into a book. Who may do what is up to the
// rules, which are tested in ../firestore-tests.
import { appTests, view, addForm, pick, picked, docs, storeKeys, settle, signInAs, reopen, openRecord, deleteRecord, U, ts, cat, PNG } from "./lib.mjs";

const app = appTests();
const MEI = "users/mei/";
const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse("2026-10-31T10:00:00+08:00"); // the clock in these tests
const tx = (book, id, amount, note, extra = {}) => [`${book}transactions/${id}`, { categoryId: "food", categoryName: "Food", type: "expense", amount, note, tags: [], dateISO: "2026-10-30", receiptCount: 0, createdAt: ts("2026-10-30T03:00:00Z"), ...extra }];
const mine = [[U + "settings/preferences", { currencySymbol: "RM" }], cat("food", "My food"), tx(U, "m1", 7, "my own tea")];
const hers = [[MEI + "settings/preferences", { currencySymbol: "S$" }], [MEI + "categories/food", { name: "Her food", budget: 100, budgetPeriod: "month", createdAt: ts("2026-08-01T00:00:00Z") }],
  tx(MEI, "h1", 12, "her noodles"), tx(MEI, "h2", 30, "my petrol", { by: "u1", byName: "Low" }), tx(MEI, "h3", 5, "Tom's bread", { by: "tom", byName: "Tommy" }), tx(MEI, "h4", 99, "the rent", { recurringRuleId: "r1" }), tx(MEI, "h5", 1, "from Ann", { by: "ann", byName: "Ann" })];
const member = (book, id, name, code = "AAAAABBBBB", day = "01") => [`${book}members/${id}`, { name, code, joinedAt: ts(`2026-10-${day}T00:00:00Z`) }];
const inHers = [member(MEI, "u1", "Low"), member(MEI, "tom", "Tom", "CCCCCDDDDD", "02"), [U + "books/mei", { name: "Mei", code: "AAAAABBBBB", joinedAt: ts("2026-10-01T00:00:00Z") }]];
const inviteOf = (code, extra = {}) => [`invites/${code}`, { book: "mei", from: "Mei", createdAt: ts("2026-10-30T00:00:00Z"), ...extra }];
const known = (book) => ({ "accountBook.sharing.u1": JSON.stringify({ name: "Low", book, known: ["mei"] }) });

const text = (page, selector) => page.$eval(selector, (el) => el.innerText.replace(/\s+/g, " ").trim());
const on = (page) => page.evaluate(() => document.body.dataset.view);
const title = (page) => page.$eval("#bookName", (el) => el.textContent);
const windowSays = (page) => page.evaluate(() => (document.getElementById("sharingModal").hidden ? "" : document.getElementById("sharingModal").innerText.replace(/\s+/g, " ").trim()));
const problem = (page) => page.evaluate(() => { const el = document.querySelector("#sharingForm .form-error"); return !el || el.hidden ? "" : el.textContent; });
const appError = (page) => page.evaluate(() => (document.getElementById("appError").hidden ? "" : document.getElementById("appErrorText").textContent));
const send = async (page) => { await page.click('#sharingForm [type="submit"]'); await settle(page, 450); }; // sooner, the next one would be a double tap
const records = (page) => page.$$eval("#recordList .rec-text", (els) => els.map((el) => el.innerText.replace(/\s+/g, " ").trim()));
/** Does something after which the app starts over, and waits until it is there again. */
async function andAgain(page, action) {
  const loaded = page.waitForEvent("load", { timeout: 6000 });
  await action();
  await loaded;
  await page.waitForFunction(() => /Signed in/.test(document.getElementById("authStatus").textContent));
  await settle(page, 400);
}
const openCode = async (page, code) => { await view(page, "settings"); await page.click("#haveCodeBtn"); await page.fill('#sharingForm [name="code"]', code); await send(page); };

app("inviting: a code that can be sent, looked at again and revoked", { seed: mine, init: `navigator.share = async (what) => { window.__shared = what.text; }; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => { window.__copied = text; } } });` }, async (page, check) => {
  await view(page, "settings");
  check("only what one can do is offered", await page.isVisible("#inviteBtn") && await page.isVisible("#haveCodeBtn") && await page.isHidden("#leaveBookBtn") && await page.isHidden("#bookChoice"));
  await page.click("#inviteBtn"); await settle(page, 100);
  check("it says what that means", /sees everything in your book/.test(await windowSays(page)), await windowSays(page));
  check("a name to begin with", (await page.inputValue('#sharingForm [name="name"]')) === "me", await page.inputValue('#sharingForm [name="name"]'));
  await page.fill('#sharingForm [name="name"]', "  "); await send(page);
  check("not without a name", (await page.$eval('#sharingForm [name="name"]', (el) => el.value === "" && !el.checkValidity())) && !(await storeKeys(page)).some((k) => k.startsWith("invites/")));
  await send(page);
  check("nor with the field left empty", /Type your name\. Create invitation$/.test(await windowSays(page)) && !(await storeKeys(page)).some((k) => k.startsWith("invites/")), await windowSays(page));
  await page.fill('#sharingForm [name="name"]', " Low  Low "); await send(page);

  const invites = Object.entries(await docs(page, "invites/"));
  const [code, { createdAt, ...rest }] = invites[0] ?? ["", {}];
  check("an invitation is saved", invites.length === 1 && /^[A-HJ-NP-Z2-9]{10}$/.test(code) && JSON.stringify(rest) === JSON.stringify({ book: "u1", from: "Low Low" }) && createdAt.seconds * 1000 === now, JSON.stringify(invites));
  const spelled = `${code.slice(0, 5)}-${code.slice(5)}`;
  check("and its code shown", (await text(page, ".invite-code")) === spelled && /until Nov 3, 10:00 AM/.test(await windowSays(page)), await windowSays(page));
  await page.click('[data-action="send-invitation"]');
  const shared = await page.evaluate(() => window.__shared);
  check("sent with the link and the code", shared.includes(`/#join=${code}\n`) && shared.includes(spelled), shared);
  await page.click('[data-action="copy-invitation"]'); await settle(page, 100);
  check("or copied", (await page.evaluate(() => window.__copied)) === shared && /Copied/.test(await windowSays(page)), await windowSays(page));

  await page.click("#closeSharingModal");
  check("it stays in the settings", (await text(page, "#sharingPeople")).includes(`Invitation ${spelled}, until Nov 3`), await text(page, "#sharingPeople"));
  await page.click('[data-action="open-invitation"]'); await settle(page, 100);
  check("to be sent once more", (await text(page, ".invite-code")) === spelled);
  await page.click('[data-action="revoke-invitation"]'); await page.click("#confirmNoBtn"); await settle(page, 100);
  check("no: it stays", (await storeKeys(page)).includes(`invites/${code}`) && (await windowSays(page)).includes(spelled));
  await page.click('[data-action="revoke-invitation"]'); await page.click("#confirmYesBtn"); await settle(page, 200);
  check("revoked", !(await storeKeys(page)).includes(`invites/${code}`) && (await windowSays(page)) === "" && (await text(page, "#sharingPeople")) === "");
  await page.click("#inviteBtn");
  check("the name is remembered", (await page.inputValue('#sharingForm [name="name"]')) === "Low Low");
  await page.keyboard.press("Escape");
  check("Escape closes it", (await windowSays(page)) === "");
});

app("invitations of others and those out of date aren't listed; the latter are cleared away", {
  seed: [...mine, inviteOf("ABCDEFGHJK"), inviteOf("MMMMMMMMMM", { book: "u1", from: "Low" }), inviteOf("NNNNNNNNNN", { book: "u1", from: "Low", createdAt: ts(new Date(now - 3.5 * DAY).toISOString()) }), inviteOf("PPPPPPPPPP", { book: "u1", from: "Low", createdAt: ts(new Date(now - 5 * DAY).toISOString()) })],
}, async (page, check) => {
  await view(page, "settings"); await settle(page, 200);
  check("only the one that works", (await text(page, "#sharingPeople")).startsWith("Invitation MMMMM-MMMMM, until Nov 2") && (await page.locator('[data-action="open-invitation"]').count()) === 1, await text(page, "#sharingPeople"));
  check("the old one is gone", !(await storeKeys(page)).includes("invites/PPPPPPPPPP") && (await storeKeys(page)).includes("invites/ABCDEFGHJK"));
});

app("without a connection no code is given away", { seed: mine }, async (page, check) => {
  await view(page, "settings");
  await page.evaluate(() => { window.__OFFLINE = true; window.__notify(); });
  await page.click("#inviteBtn"); await send(page);
  check("it says so, and can be tried again", /Check your connection/.test(await problem(page)) && await page.isEnabled('#sharingForm [type="submit"]'), await problem(page));
  await page.evaluate(() => window.__goOnline()); await settle(page, 200);
  check("nothing was left behind to be sent later", !(await storeKeys(page)).some((k) => k.startsWith("invites/")));
  await send(page);
  check("then it works", (await page.locator(".invite-code").count()) === 1);
});

app("somebody joins: the owner sees it, and can remove them", { seed: [...mine, tx(U, "m2", 20, "Mei's fish", { by: "mei", byName: "Mei" })] }, async (page, check) => {
  await view(page, "settings"); await page.click("#inviteBtn"); await send(page);
  const [code] = Object.keys(await docs(page, "invites/"));
  await page.evaluate((code) => { window.__otherDevice("users/u1/members/mei", { name: "Mei Lim", code, joinedAt: { __ts: Date.now() } }); window.__otherDevice(`invites/${code}`, null); }, code);
  await settle(page, 200);
  check("the window says so", /Mei Lim is in your book now/.test(await windowSays(page)), await windowSays(page));
  await send(page);
  check("and closes", (await windowSays(page)) === "");
  check("who is in it", (await text(page, "#sharingPeople")) === "Me (owner) Mei Lim Remove", await text(page, "#sharingPeople"));
  check("still one's own book, the only one", (await title(page)) === "Account Book" && await page.isHidden("#bookChoice"));
  await view(page, "records");
  check("her records have her name", (await text(page, '.rec[data-id="m2"] .rec-side')) === "-RM20.00 Mei Lim" && (await text(page, '.rec[data-id="m1"] .rec-side')) === "-RM7.00", await text(page, '.rec[data-id="m2"] .rec-side'));

  await view(page, "settings");
  await page.click('[data-action="remove-member"]'); await page.click("#confirmYesBtn"); await settle(page, 200);
  check("removed", !(await storeKeys(page)).includes("users/u1/members/mei") && (await text(page, "#sharingPeople")) === "");
  await view(page, "records");
  check("her records stay, with the name she had then", (await text(page, '.rec[data-id="m2"] .rec-side')) === "-RM20.00 Mei", await text(page, '.rec[data-id="m2"] .rec-side'));
  check("there is nobody to filter by", await page.isHidden("#personFilter"));
});

app("joining: what it means, then the other book opens", { seed: [...mine, ...hers, inviteOf("ABCDEFGHJK")], keep: true }, async (page, check) => {
  await openCode(page, "abcde fghjk");
  check("whose book it is, and what joining means", /^Join Mei's book\?.*The others see what you record there\. This doesn't show them your own book/.test(await windowSays(page)), await windowSays(page));
  await page.fill('#sharingForm [name="name"]', "Low");
  await andAgain(page, () => page.click('#sharingForm [type="submit"]'));

  const { joinedAt, ...entry } = (await docs(page, MEI + "members/")).u1 ?? {};
  check("one is a member, with the code that lets one in", JSON.stringify(entry) === JSON.stringify({ name: "Low", code: "ABCDEFGHJK" }) && joinedAt.seconds * 1000 === now, JSON.stringify(entry));
  check("the invitation is used up", !(await storeKeys(page)).includes("invites/ABCDEFGHJK"));
  const { mei } = await docs(page, U + "books/");
  check("the book is on one's list", mei?.name === "Mei" && mei.code === "ABCDEFGHJK", JSON.stringify(mei));
  check("and open, on the page that sums it up", (await title(page)) === "Mei's book" && (await on(page)) === "dashboard" && (await windowSays(page)) === "" && (await page.isHidden("#confirmToast")), await title(page));
  await view(page, "records");
  check("with its records only", (await records(page)).length === 5 && !(await records(page)).join().includes("my own tea"), (await records(page)).join(" | "));
  await reopen(page);
  check("also the next time", (await title(page)) === "Mei's book");
});

app("an invitation that doesn't work says why", {
  seed: [...mine, inviteOf("EXPAREDAAA", { createdAt: ts(new Date(now - 3 * DAY - 1000).toISOString()) }), inviteOf("MYQWNAAAAA", { book: "u1", from: "Low" }), inviteOf("ABCDEFGHJK")],
}, async (page, check) => {
  await openCode(page, "hello");
  check("not a code", /isn't an invitation code/.test(await problem(page)), await problem(page));
  for (const [code, why] of [["ZZZZZ-ZZZZZ", /There's no invitation with this code/], ["EXPAR-EDAAA", /isn't valid any more/]]) {
    await page.fill('#sharingForm [name="code"]', code); await send(page);
    check(code, why.test(await problem(page)), await problem(page));
  }
  await page.fill('#sharingForm [name="code"]', "MYQWN-AAAAA"); await send(page);
  check("one's own", /your own invitation/.test(await problem(page)), await problem(page));
  await page.evaluate(() => { window.__OFFLINE = true; window.__notify(); });
  await page.fill('#sharingForm [name="code"]', "ABCDE-FGHJK"); await send(page);
  check("no connection", /Check your connection/.test(await problem(page)), await problem(page));
  await page.evaluate(() => window.__goOnline()); await send(page);
  check("then it goes on", /^Join Mei's book/.test(await windowSays(page)));
  await page.evaluate(() => { window.__REFUSE = "permission-denied"; window.__DENIED = ["users/mei"]; }); // somebody else was faster
  await send(page);
  check("used up meanwhile", /isn't valid any more/.test(await problem(page)) && (await title(page)) === "Account Book", await problem(page));
});

app("joining when the answer gets lost: one is in all the same", { seed: [...mine, ...hers, inviteOf("ABCDEFGHJK")], keep: true }, async (page, check) => {
  await openCode(page, "ABCDE-FGHJK");
  await page.evaluate(() => { window.__ANSWER_LOST = true; });
  await andAgain(page, () => page.click('#sharingForm [type="submit"]'));
  check("the book opens", (await title(page)) === "Mei's book", await title(page));
});

app("the window closed while the server is asked: it doesn't open again", { seed: [...mine, inviteOf("ABCDEFGHJK")] }, async (page, check) => {
  await view(page, "settings"); await page.click("#haveCodeBtn"); await page.fill('#sharingForm [name="code"]', "ABCDE-FGHJK");
  await page.evaluate(() => { document.querySelector('#sharingForm [type="submit"]').click(); document.getElementById("closeSharingModal").click(); });
  await settle(page, 450); // sooner it would be a double tap
  check("closed", (await windowSays(page)) === "");
  await page.click("#haveCodeBtn"); await page.fill('#sharingForm [name="code"]', "ABCDE-FGHJK"); await send(page);
  check("and works the next time", /^Join Mei's book/.test(await windowSays(page)));
});

app("the window closed and opened again before the server has answered", { seed: mine }, async (page, check) => {
  await view(page, "settings");
  await page.evaluate(() => { window.__HELD = ["answers"]; });
  await page.click("#inviteBtn"); await send(page);
  check("it is busy", /One moment/.test(await windowSays(page)) && await page.isDisabled('#sharingForm [type="submit"]'), await windowSays(page));
  await page.keyboard.press("Escape");
  await page.evaluate(() => { window.__HELD = null; }); // the next ones get their answer
  await page.click("#inviteBtn"); await send(page);
  const code = await text(page, ".invite-code");
  check("another one can be made", /^\w{5}-\w{5}$/.test(code), await windowSays(page));
  await page.evaluate(() => window.__arrive()); await settle(page, 200);
  check("the late answer changes nothing in the window", (await text(page, ".invite-code")) === code);
  await page.keyboard.press("Escape");
  check("the settings have both", (await page.locator('[data-action="open-invitation"]').count()) === 2);
});

app("who is to be kept out isn't, until the server knows", { seed: [...mine, member(U, "mei", "Mei")] }, async (page, check) => {
  await view(page, "settings"); await page.click("#inviteBtn"); await send(page);
  await page.evaluate(() => { window.__OFFLINE = true; window.__notify(); });
  await page.click('[data-action="revoke-invitation"]'); await page.click("#confirmYesBtn"); await settle(page, 200);
  check("an invitation: it is still there, and why", /Check your connection/.test(await problem(page)) && (await page.locator(".invite-code").count()) === 1 && await page.isEnabled('[data-action="revoke-invitation"]'), await windowSays(page));
  await page.keyboard.press("Escape");
  await page.click('[data-action="remove-member"]'); await page.click("#confirmYesBtn"); await settle(page, 200);
  check("a person", /Check your connection/.test(await appError(page)) && (await text(page, "#sharingPeople")).includes("Mei Remove") && await page.isEnabled('[data-action="remove-member"]'), await appError(page));
  await page.evaluate(() => window.__goOnline()); await settle(page, 200);
  check("nothing was left behind to be sent later", (await storeKeys(page)).some((k) => k.startsWith("invites/")) && (await storeKeys(page)).includes("users/u1/members/mei"));
  await page.click('[data-action="remove-member"]'); await page.click("#confirmYesBtn"); await settle(page, 200);
  await page.click('[data-action="open-invitation"]'); await page.click('[data-action="revoke-invitation"]'); await page.click("#confirmYesBtn"); await settle(page, 200);
  check("then it works", (await text(page, "#sharingPeople")) === "" && (await appError(page)) === "" && (await windowSays(page)) === "", `${await text(page, "#sharingPeople")} ${await appError(page)}`);
});

app("the link of an invitation, signed in already", { seed: [...mine, inviteOf("ABCDEFGHJK")], path: "#join=ABCDEFGHJK" }, async (page, check) => {
  check("asks right away", /^Join Mei's book/.test(await windowSays(page)), await windowSays(page));
  check("the code has left the address bar", !(await page.evaluate(() => location.href)).includes("join"));
  await page.click("#closeSharingModal");
  await page.evaluate(() => { location.hash = "join=ABCDEFGHJK"; }); await settle(page, 300);
  check("opened again while the app is there", /^Join Mei's book/.test(await windowSays(page)));
  await page.click("#closeSharingModal");
  await reopen(page);
  check("it doesn't come back by itself", (await windowSays(page)) === "");
});

app("the link of an invitation, for who has no account yet", { seed: [inviteOf("ABCDEFGHJK"), ...hers], path: "#join=ABCDEFGHJK", init: `window.__SIGNED_OUT = !sessionStorage.getItem("in");`, keep: true, waitSignedIn: false }, async (page, check) => {
  await page.waitForFunction(() => !document.getElementById("authCard").hidden); await settle(page, 200);
  check("it says what this is about", /You're invited to a shared book/.test(await text(page, "#authNote")), await text(page, "#authNote"));
  await page.reload(); await page.waitForFunction(() => !document.getElementById("authCard").hidden); await settle(page, 200);
  check("also after coming back from Google, say", /You're invited to a shared book/.test(await text(page, "#authNote")));
  await signInAs(page, { uid: "new", email: "new@example.com" }); await settle(page, 200);
  check("signed in: asks", /^Join Mei's book/.test(await windowSays(page)) && (await page.inputValue('#sharingForm [name="name"]')) === "new", await windowSays(page));
  await page.evaluate(() => sessionStorage.setItem("in", "1"));
});

app("a link from last month is forgotten", { seed: mine, local: { "accountBook.join": JSON.stringify({ code: "ABCDEFGHJK", at: now - 30 * DAY }) } }, async (page, check) => {
  check("nothing asks", (await windowSays(page)) === "");
});

app("the link once more, by who joined with it, is the way to the book", { seed: [...mine, ...hers, ...inHers], path: "#join=AAAAABBBBB", local: known("u1"), keep: true, waitSignedIn: false }, async (page, check) => {
  await page.waitForFunction(() => document.getElementById("bookName")?.textContent === "Mei's book", null, { timeout: 8000 });
  await settle(page, 300);
  check("without asking", (await windowSays(page)) === "");
});

app("two books: each has its own records, form and currency", { seed: [...mine, ...hers, ...inHers], local: known("u1"), keep: true }, async (page, check) => {
  check("one's own is open", (await title(page)) === "My book", await title(page));
  await page.fill("#txNote", "half typed"); await page.fill("#txAmount", "3"); await settle(page, 400);
  await page.click("#menuBtn"); await settle(page, 300);
  const chips = await page.$$eval("#menuBooks .chip", (els) => els.map((el) => el.innerText.trim() + (el.querySelector("input").checked ? "*" : "")));
  check("the menu has both", chips.join() === "My book*,Mei's book", chips.join());
  await andAgain(page, () => pick(page, "#menuBooks", "mei"));
  check("the other one, on the same page", (await title(page)) === "Mei's book" && (await on(page)) === "record" && (await page.inputValue("#txNote")) === "" && (await text(page, ".amount-symbol")) === "S$", await text(page, ".amount-symbol"));
  await page.fill("#txAmount", "45"); await page.fill("#txNote", "fish"); await page.click('#txForm [type="submit"]'); await settle(page, 200);
  const added = Object.values(await docs(page, MEI + "transactions/")).find((t) => t.note === "fish");
  check("a record goes there, with who added it", added?.by === "u1" && added.byName === "Low" && added.categoryName === "Her food", JSON.stringify(added));
  check("not to one's own", !Object.values(await docs(page, U + "transactions/")).some((t) => t.note === "fish"));
  await view(page, "settings");
  check("in the settings, too", (await picked(page, "#bookChoice")) === "mei" && /This doesn't show anybody your own book/.test(await text(page, "#sharingText")));
  check("who is in it", (await text(page, "#sharingPeople")) === "Mei (owner) Me Tom", await text(page, "#sharingPeople"));
  check("one can leave, not invite or remove", await page.isVisible("#leaveBookBtn") && await page.isHidden("#inviteBtn") && !(await page.locator('[data-action="remove-member"]').count()));
  await andAgain(page, () => pick(page, "#bookChoice", "u1"));
  check("back, with what was half typed", (await title(page)) === "My book" && (await on(page)) === "settings" && (await page.inputValue("#txNote")) === "half typed" && (await page.inputValue("#txAmount")) === "0.03", `${await page.inputValue("#txNote")} ${await page.inputValue("#txAmount")}`);
  await view(page, "record"); await page.click('#txForm [type="submit"]'); await settle(page, 200);
  const own = Object.values(await docs(page, U + "transactions/")).find((t) => t.note === "half typed");
  check("one's own records name nobody", own && !("by" in own) && !("byName" in own), JSON.stringify(own));
});

app("photos still being made smaller are saved before another book opens", { seed: [...mine, ...hers, ...inHers], local: known("u1"), keep: true, init: `{ const set = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src").set;
    Object.defineProperty(HTMLImageElement.prototype, "src", { configurable: true, get() { return this.getAttribute("src"); }, set(v) { if (String(v).startsWith("blob:")) window.__decode = () => set.call(this, v); else set.call(this, v); } }); }` }, async (page, check) => {
  await page.fill("#txAmount", "800");
  await page.setInputFiles("#txReceiptInput", { name: "a.png", mimeType: "image/png", buffer: PNG });
  await page.click('#txForm [type="submit"]'); await settle(page, 100);
  await page.click("#menuBtn"); await settle(page, 300); await pick(page, "#menuBooks", "mei"); await settle(page, 300);
  check("it waits", (await title(page)) === "My book");
  await andAgain(page, () => page.evaluate(() => window.__decode()));
  check("then opens", (await title(page)) === "Mei's book");
  check("the photo was saved", (await storeKeys(page)).filter((k) => /^users\/u1\/transactions\/\w+\/receipts\//.test(k)).length === 1);
});

app("a book joined on another device is offered here, once", { seed: [...mine, ...hers, ...inHers], keep: true }, async (page, check) => {
  await settle(page, 200);
  check("offered", /You're in Mei's book, too/.test(await text(page, "#confirmToast")), await text(page, "#confirmToast"));
  await page.click("#confirmNoBtn"); await settle(page, 200);
  check("no: one's own stays open, the other is in the menu", (await title(page)) === "My book" && (await page.locator("#menuBooks .chip").count()) === 2);
  await reopen(page); await settle(page, 200);
  check("not offered again", await page.isHidden("#confirmToast"));
  await page.evaluate(() => { window.__otherDevice("users/ann/members/u1", { name: "Low" }); window.__otherDevice("users/u1/books/ann", { name: "Ann" }); }); await settle(page, 200);
  check("another one is", /You're in Ann's book, too/.test(await text(page, "#confirmToast")));
  await andAgain(page, () => page.click("#confirmYesBtn"));
  check("yes opens it", (await title(page)) === "Ann's book", await title(page));
});

app("leaving a book", { seed: [...mine, ...hers, ...inHers], local: { ...known("mei"), "accountBook.draft.mei": JSON.stringify({ note: "secret" }), "accountBook.currentAge.mei": "40", "accountBook.draft.u1": JSON.stringify({ note: "keep me" }) }, keep: true }, async (page, check) => {
  await view(page, "settings");
  await page.click("#leaveBookBtn"); await page.click("#confirmNoBtn"); await settle(page, 100);
  check("asks first", (await title(page)) === "Mei's book");
  await andAgain(page, async () => { await page.click("#leaveBookBtn"); await page.click("#confirmYesBtn"); });
  const keys = await storeKeys(page);
  check("no longer a member, nor on the list", !keys.includes(MEI + "members/u1") && !keys.includes(U + "books/mei") && keys.includes(MEI + "members/tom"));
  check("one's own book is there", (await title(page)) === "Account Book" && (await appError(page)) === "" && (await page.inputValue("#txNote")) === "keep me", `${await title(page)} ${await appError(page)}`);
  const local = await page.evaluate(() => Object.entries(localStorage).filter(([k, v]) => /\bmei\b/.test(k + v)).map(String));
  check("nothing of the other is left on this device", !local.length, local.join(" | "));
  await view(page, "records");
  check("what one recorded there stays", keys.includes(MEI + "transactions/h2") && (await records(page)).join() === "My food my own tea", (await records(page)).join());
});

app("leaving a book whose owner uses the same device: what is theirs stays on it", { seed: [...mine, ...hers, ...inHers], local: { ...known("mei"), "accountBook.sharing.mei": JSON.stringify({ name: "Mei", book: "mei" }), "accountBook.currentAge.mei": "40" }, keep: true }, async (page, check) => {
  await view(page, "settings");
  await andAgain(page, async () => { await page.click("#leaveBookBtn"); await page.click("#confirmYesBtn"); });
  const local = await page.evaluate(() => ["currentAge.mei", "sharing.mei"].map((key) => localStorage.getItem(`accountBook.${key}`)));
  check("their age and their name", local[0] === "40" && JSON.parse(local[1]).name === "Mei", local.join());
});

app("leaving without a connection: it is sent later", { seed: [...mine, ...hers, ...inHers], local: known("mei"), keep: true, init: `const later = setTimeout; window.setTimeout = (run, ms, ...more) => later(run, ms === 3000 ? 200 : ms, ...more);` }, async (page, check) => {
  await page.evaluate(() => { window.__OFFLINE = true; window.__notify(); });
  await view(page, "settings");
  await andAgain(page, async () => { await page.click("#leaveBookBtn"); await page.click("#confirmYesBtn"); });
  check("one's own book is there", (await title(page)) === "Account Book");
});

app("removed from a book while it is open: one's own takes its place", { seed: [...mine, ...hers, ...inHers], local: known("mei"), keep: true }, async (page, check) => {
  await andAgain(page, () => page.evaluate(() => { sessionStorage.setItem("removed", "1"); window.__DENIED = ["users/mei"]; window.__otherDevice("users/mei/members/u1", null); }));
  check("it says why", (await appError(page)) === "You're no longer in the book of Mei. This is your own." && (await title(page)) === "Account Book", `${await appError(page)} ${await title(page)}`);
  check("the book is off the list", !(await storeKeys(page)).includes(U + "books/mei"));
  await reopen(page);
  check("once", (await appError(page)) === "");
});

app("removed: its member list says so before anything else does", { seed: [...mine, ...hers, ...inHers], local: known("mei"), keep: true }, async (page, check) => {
  await andAgain(page, () => page.evaluate(() => window.__otherDevice("users/mei/members/u1", null)));
  check("one's own book", (await title(page)) === "Account Book" && /no longer in the book of Mei/.test(await appError(page)), `${await title(page)} ${await appError(page)}`);
});

app("removed, and somebody else signs in next: only who was removed is told", { seed: [...mine, ...hers, ...inHers], local: known("mei"), keep: true, init: `if (sessionStorage.getItem("removed")) window.__SIGNED_OUT = true;` }, async (page, check) => {
  const loaded = page.waitForEvent("load");
  await page.evaluate(() => { sessionStorage.setItem("removed", "1"); window.__otherDevice("users/mei/members/u1", null); });
  await loaded; await page.waitForFunction(() => !document.getElementById("authCard").hidden);
  await signInAs(page, { uid: "bob", email: "bob@example.com" }); await settle(page, 200);
  check("somebody else", (await appError(page)) === "", await appError(page));
  await signInAs(page, { uid: "u1", email: "me@example.com" }); await settle(page, 200);
  check("who was removed", /no longer in the book of Mei/.test(await appError(page)), await appError(page));
});

app("removed while the app was closed", { seed: [...mine, ...hers, ...inHers.slice(1)], local: known("mei"), keep: true, init: `window.__DENIED = ["users/mei"];`, waitSignedIn: false }, async (page, check) => {
  await page.waitForFunction(() => !document.getElementById("appError").hidden, null, { timeout: 8000 }); await settle(page, 400);
  check("one's own book, and why", /no longer in the book of/.test(await appError(page)) && (await title(page)) === "Account Book", `${await appError(page)} ${await title(page)}`);
  await view(page, "records");
  check("with its records", (await records(page)).join() === "My food my own tea");
});

app("signed out, the server refuses everything: that isn't being removed", { seed: [...mine, ...hers, ...inHers], local: known("mei"), keep: true }, async (page, check) => {
  await page.evaluate(() => { window.__DENIED = ["users", "invites"]; window.__notify(); }); await settle(page, 400);
  check("the book stays open", (await title(page)) === "Mei's book" && (await storeKeys(page)).includes(U + "books/mei"));
  await reopen(page);
  check("also the next time, and nothing is said", (await title(page)) === "Mei's book" && (await appError(page)) === "", `${await title(page)} ${await appError(page)}`);
});

app("a book that can't be read although one is in it: the usual message, nothing is given up", { seed: [...mine, ...hers, ...inHers], local: known("mei"), init: `window.__LISTEN_ERRORS = { "users/mei/debts": "permission-denied" };` }, async (page, check) => {
  await settle(page, 300);
  check("reported", /Permission denied/.test(await appError(page)), await appError(page));
  check("still in the book", (await title(page)) === "Mei's book" && (await storeKeys(page)).includes(U + "books/mei"));
});

app("who added a record: beside it, in its form, to filter by, and in the file", { seed: [...mine, ...hers, ...inHers], local: known("mei"), init: `window.__files = []; const make = URL.createObjectURL; URL.createObjectURL = (file) => { file.text().then((text) => window.__files.push(text)); return make.call(URL, file); };` }, async (page, check) => {
  await view(page, "records");
  const names = await page.$$eval("#recordList .rec", (els) => Object.fromEntries(els.map((el) => [el.dataset.id, el.querySelector(".rec-more")?.textContent ?? ""])));
  check("not beside one's own, nor what the app added", JSON.stringify(names) === JSON.stringify({ h1: "Mei", h2: "", h3: "Tom", h4: "", h5: "Ann" }), JSON.stringify(names));
  await openRecord(page, "h3");
  check("in the form", (await text(page, "#editTxBy")) === "Added by Tom", await text(page, "#editTxBy"));
  await page.fill("#editTxNote", "bread"); await page.click("#editTxSaveBtn"); await settle(page, 200);
  check("who changes it isn't who added it", (await docs(page, MEI + "transactions/")).h3.by === "tom" && (await docs(page, MEI + "transactions/")).h3.note === "bread");
  await openRecord(page, "h2");
  check("not in one's own", await page.isHidden("#editTxBy"));
  await page.click("#closeEditModal");
  await page.click("#filterBtn");
  const options = await page.$$eval("#personFilter option", (els) => els.map((el) => el.textContent.trim()).join());
  check("the people", options === "All,Mei,Me,Tom", options);
  for (const [who, expected] of [["mei", "her noodles"], ["u1", "my petrol"], ["tom", "bread"]]) {
    await page.selectOption('#filterForm [name="person"]', who); await settle(page, 350);
    check(`only those of ${who}`, (await records(page)).join() === `Her food ${expected}`, (await records(page)).join());
  }
  check("the filter is named", (await text(page, "#filterSummary")) === "Tom");
  await page.click("#clearFiltersBtn"); await settle(page, 200);
  await page.click("#exportCsvBtn"); await settle(page, 200);
  const csv = (await page.evaluate(() => window.__files[0])).replace("\uFEFF", "").split("\n");
  check("the file", csv[0].endsWith(",Tags,Added by") && [["her noodles", "Mei"], ["my petrol", "Me"], ["bread", "Tom"], ["the rent", ""], ["from Ann", "Ann"]].every(([note, who]) => csv.some((line) => line.endsWith(`"${note}","","${who}"`))), csv.join(" / "));
  await deleteRecord(page, "h1"); await page.click("#undoBtn"); await settle(page, 200);
  check("deleted and brought back", (await docs(page, MEI + "transactions/")).h1.note === "her noodles" && !("by" in (await docs(page, MEI + "transactions/")).h1));
});

app("a subscription paid by a member says who did; what the app adds by itself doesn't", {
  seed: [...hers, ...inHers, [MEI + "subscriptions/s", { name: "TV", amount: 20, categoryId: "food", categoryName: "Her food", cycle: "month", nextRenewal: "2026-10-31", renewalDay: 31, status: "active", createdAt: ts("2026-10-01T00:00:00Z") }],
    [MEI + "recurring/r1", { categoryId: "food", categoryName: "Her food", type: "expense", amount: 99, note: "the rent", dayOfMonth: 31, startISO: "2026-10-01", createdAt: ts("2026-10-01T00:00:00Z") }]], local: known("mei"),
}, async (page, check) => {
  await view(page, "subscriptions"); await page.click('[data-action="pay-sub"]'); await settle(page, 300);
  const all = await docs(page, MEI + "transactions/");
  const paid = Object.values(all).find((t) => t.note === "TV subscription");
  check("paid", paid?.by === "u1" && paid.byName === "Low", JSON.stringify(paid));
  check("the rent", all["rec_r1_2026-10"] && !("by" in all["rec_r1_2026-10"]), Object.keys(all).join());
});

app("the backup has who added what, and doesn't wait for the lists of people and books", { seed: [...mine, tx(U, "m2", 20, "fish", { by: "mei", byName: "Mei" })], init: `window.__HELD = ["users/u1/books", "users/u1/members"]; window.__files = []; const make = URL.createObjectURL; URL.createObjectURL = (file) => { file.text().then((text) => window.__files.push(text)); return make.call(URL, file); };` }, async (page, check) => {
  await view(page, "settings"); await page.click("#exportJsonBtn"); await settle(page, 200);
  const file = await page.evaluate(() => window.__files[0]);
  check("exported", !!file && JSON.parse(file).transactions.find((t) => t.id === "m2").byName === "Mei" && JSON.parse(file).book.id === "u1", file?.slice(0, 200));
  await page.evaluate(() => window.__otherDevice("users/u1/transactions/m2", null));
  await page.setInputFiles("#importJsonInput", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(file ?? "{}") });
  await page.click("#confirmYesBtn"); await settle(page, 300);
  const back = (await docs(page, U + "transactions/")).m2;
  check("and restored", back?.by === "mei" && back.byName === "Mei", JSON.stringify(back));
});

app("a backup of one's own, restored in the other book: the records keep who added them", { seed: [...mine, ...hers, ...inHers], local: known("mei") }, async (page, check) => {
  const record = (id, extra) => ({ id, categoryId: "food", amount: 5, type: "expense", dateISO: "2026-10-01", note: id, ...extra });
  const restore = async (file) => {
    await page.setInputFiles("#importJsonInput", { name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
    await page.click("#confirmYesBtn"); await settle(page, 300);
    const all = await docs(page, MEI + "transactions/");
    return file.transactions.map(({ id }) => `${id}: ${all[id]?.by ?? "-"} ${all[id]?.byName ?? "-"}`).join(", ");
  };
  await view(page, "settings");
  const own = await restore({ book: { id: "u1", name: "Low" }, categories: [], transactions: [record("a"), record("b", { by: "mei", byName: "Mei" }), record("c", { by: "tom", byName: "Tommy" })] });
  check("with the book it is from", own === "a: u1 Low, b: - -, c: tom Tommy", own);
  const older = await restore({ categories: [], transactions: [record("d")] });
  check("from before a backup had that", older === "d: u1 Low", older);
  await view(page, "records");
  check("as the others see it", (await page.locator('.rec[data-id="b"] .rec-side').innerText()).includes("Mei") && !(await page.locator('.rec[data-id="a"] .rec-side').innerText()).includes("Mei"));
});

app("a reminder about the other book opens it on the right page", { seed: [...mine, ...hers, ...inHers], local: known("u1"), keep: true, path: "?view=debts&book=mei" }, async (page, check) => {
  check("the book and the page", (await title(page)) === "Mei's book" && (await on(page)) === "debts", await title(page));
  check("not in the address bar", (await page.evaluate(() => location.search)) === "");
  const tapped = (data) => page.evaluate((data) => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data })), data);
  await tapped({ view: "subscriptions", book: "mei" }); await settle(page, 100);
  check("while it is open: the page", (await on(page)) === "subscriptions");
  await tapped({ view: "goals", book: "stranger" }); await settle(page, 100);
  check("a book one isn't in is none", (await title(page)) === "Mei's book" && (await on(page)) === "goals");
  await reopen(page);
  check("it is the one that was open last, like any other", (await title(page)) === "Mei's book", await title(page));
  await andAgain(page, () => tapped({ view: "debts", book: "u1" }));
  check("another one", (await title(page)) === "My book" && (await on(page)) === "debts", await title(page));
});

app("where the browser keeps nothing, another book can't be opened, and it says so", { seed: [...mine, ...hers, ...inHers], init: `for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(window, name, { get() { throw new DOMException("Access is denied for this document.", "SecurityError"); } });` }, async (page, check) => {
  await page.click("#confirmYesBtn"); await settle(page, 200);
  check("when it is offered", /blocking storage/.test(await appError(page)) && (await title(page)) === "My book", await appError(page));
  await view(page, "settings"); await page.click("#closeAppError");
  await page.locator('#bookChoice input[value="mei"]').click({ force: true }); await settle(page, 200);
  check("when it is picked", /blocking storage/.test(await appError(page)) && await page.isChecked('#bookChoice input[value="u1"]'), await appError(page));
});

app("a link can't open a book that one isn't in", { seed: [...mine, ...hers], path: "?view=debts&book=mei" }, async (page, check) => {
  check("one's own is open", (await title(page)) === "Account Book" && (await on(page)) === "debts");
  await view(page, "records");
  check("with one's own records", (await records(page)).join() === "My food my own tea");
});

app("opened on the settings, and nobody is signed in", { init: "window.__SIGNED_OUT = true;", path: "?view=settings", waitSignedIn: false }, async (page, check) => {
  await page.waitForFunction(() => !document.getElementById("authCard").hidden); await settle(page, 200);
  check("nothing asks for a sign-in", (await text(page, "#authNote")) === "" && (await appError(page)) === "", await appError(page));
  await signInAs(page, { uid: "bob", email: "bob@example.com" }); await settle(page, 200);
  check("signed in: the settings", await page.isVisible("#inviteBtn"));
});

app("signing out: no half-typed record of any book stays", { seed: [...mine, ...hers, ...inHers], local: { ...known("u1"), "accountBook.draft.mei": JSON.stringify({ note: "secret" }), "accountBook.draft.mei.photos": "[]" }, keep: true }, async (page, check) => {
  await page.fill("#txNote", "half typed"); await settle(page, 400);
  const loaded = page.waitForEvent("load", { timeout: 5000 });
  await page.click("#menuBtn"); await page.click("#menuSignOutBtn"); await loaded; await settle(page, 200);
  const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("accountBook.draft.")));
  check("none", !left.length, left.join());
  await signInAs(page, { uid: "bob", email: "bob@example.com" });
  check("another account gets its own book", (await title(page)) === "Account Book" && await page.isHidden("#menuBooksRow"));
});

// ─── A book that somebody filled with what doesn't belong there ───

const EVIL = `"'><img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>`;
const ID = `x"><img src=x onerror=window.__pwned=3>`;
const time = { __ts: Date.parse("2026-10-30T03:00:00Z") };
const evil = (extra) => ({ createdAt: time, ...extra });
const TEXTS = {
  transactions: { categoryId: EVIL, categoryName: EVIL, type: "expense", amount: 5, note: EVIL, tags: [EVIL], dateISO: "2026-10-30", walletId: ID, by: "tom", byName: EVIL, bankKey: EVIL, receiptCount: 1 },
  categories: { name: EVIL, budget: 1, budgetPeriod: "month", monthlyBudgets: { "2026-10": 1, [EVIL]: 5 } },
  savingsGoals: { name: EVIL, target: 100, deadline: EVIL, contributions: [{ id: ID, amount: 5, kind: EVIL, dateISO: EVIL, note: EVIL, createdAtISO: EVIL }] },
  targets: { text: EVIL, age: EVIL, done: EVIL },
  recurring: { categoryId: ID, categoryName: EVIL, type: EVIL, amount: 5, note: EVIL, dayOfMonth: EVIL, startISO: EVIL, lastPostedMonth: EVIL, walletId: ID },
  templates: { label: EVIL, categoryId: ID, categoryName: EVIL, type: EVIL, amount: 5, note: EVIL, walletId: ID },
  debts: { person: EVIL, direction: EVIL, amount: 5, note: EVIL, dateISO: EVIL, dueDate: "2026-11-02", status: EVIL },
  subscriptions: { name: EVIL, categoryId: ID, categoryName: EVIL, amount: 5, cycle: EVIL, nextRenewal: "2026-10-30", renewalDay: EVIL, status: EVIL, walletId: ID },
  wallets: { name: EVIL, kind: EVIL, opening: 5, since: EVIL },
  transfers: { fromId: ID, fromName: EVIL, toId: "w", toName: EVIL, amount: 5, note: EVIL, dateISO: "2026-10-30", bankKey: EVIL },
};
const ODD = [null, 5, "text", true, [1, { a: 2 }, null], { toMillis: 1, toDate: 2, toString: 3, a: { b: 1 } }, -1e308];
const hostile = [
  ...Object.entries(TEXTS).flatMap(([list, data]) => [
    [`${MEI}${list}/${ID.replaceAll("/", "")}`, evil(data)],
    [`${MEI}${list}/w`, evil(data)],
    // Every field as something else than it should be; and with nothing but a time.
    ...ODD.map((odd, i) => [`${MEI}${list}/odd${i}`, evil(Object.fromEntries(Object.keys(data).map((field) => [field, odd])))]),
    [`${MEI}${list}/bare`, evil({})],
    [`${MEI}${list}/times`, { ...data, createdAt: { toMillis: 5 }, updatedAt: "yesterday", id: ID }],
  ]),
  // What the app itself never saves with a record: that it is a transfer, as in a wallet's list.
  ...[{ transfer: true }, { transfer: true, other: {} }].map((extra, i) => [`${MEI}transactions/fake${i}`, evil({ ...TEXTS.transactions, dateISO: "2100-12-31", ...extra })]),
  [`${MEI}subscriptions/endless`, evil({ ...TEXTS.subscriptions, status: "cancelled", cycle: "month", nextRenewal: "2026-03-31", renewalDay: -16 })],
  [`${MEI}transactions/w/receipts/${ID.replaceAll("/", "")}`, evil({ dataUrl: `data:image/jpeg;base64,x" onerror="window.__pwned=4` })],
  [`${MEI}settings/preferences`, { currencySymbol: "<b>x" }],
  [`${MEI}members/${ID.replaceAll("/", "")}`, { name: EVIL, code: EVIL, joinedAt: EVIL }], [`${MEI}members/odd`, { name: { a: 1 }, joinedAt: 5 }],
  [U + "books/mei", { name: EVIL, code: 5, joinedAt: EVIL }], member(MEI, "u1", EVIL), member(MEI, "tom", EVIL),
];
const VIEWS = ["records", "budget", "wallets", "stats", "dashboard", "goals", "targets", "recurring", "debts", "subscriptions", "settings", "help", "record"];

const traps = (lang) => [{ seed: [...mine, ...hostile], local: known("mei"), lang }, async (page, check) => {
  await settle(page, 300);
  const opened = [];
  const open = async (name, ...buttons) => {
    for (const button of buttons) {
      const el = page.locator(button).first();
      if (!(await el.count())) { check(`${name}: ${button} is there`, false); return; }
      await el.evaluate((el) => el.click()); await settle(page, 60);
    }
    opened.push(name);
    for (let i = 0; i < 4; i++) await page.keyboard.press("Escape");
  };
  for (const name of VIEWS) { await view(page, name); await settle(page, 80); }
  await view(page, "records");
  for (const id of ["w", "odd0", "odd3", "odd4", "odd5", "bare", "times", "fake0", "fake1"]) await open(`record ${id}`, `#recordList .rec[data-id="${id}"]`);
  await open("photos", '#recordList .rec[data-id="w"]', "#editTxPhotosBtn", "#receiptViewerGrid img");
  await page.click("#filterBtn");
  await view(page, "budget");
  await open("a budget", '.budget-row[data-category-id="w"]', "#editCategoryBtn");
  await open("an odd budget", '.budget-row[data-category-id="odd4"]', "#editCategoryBtn");
  await view(page, "wallets");
  for (const id of ["w", "odd5"]) await open(`wallet ${id}`, `#walletList .rec[data-id="${id}"]`, "#editWalletBtn");
  await open("a transfer", '#walletList .rec[data-id="w"]', '#walletRecords [data-action="open-transfer"]');
  await view(page, "subscriptions");
  await open("a subscription", "#subShowCancelled", '[data-action="reactivate-sub"][data-id="endless"]');
  await view(page, "goals");
  await open("a goal", '[data-action="toggle-history"][data-id="w"]', '[data-action="open-contribute"][data-id="w"]');
  await view(page, "targets");
  await open("a target", '[data-action="edit-target"][data-id="odd5"]');
  await view(page, "stats"); await settle(page, 200);
  await open("a day", '[data-date="2026-10-30"]');
  await open("a category in the statistics", ".spend-row");
  await view(page, "record");
  await page.fill("#txNote", `"'><img`); await settle(page, 400);
  await open("a template", '#templateChips [data-action="apply-template"][data-id="w"]');
  await view(page, "settings");
  await open("inviting is not for members", "#haveCodeBtn");
  await page.click("#exportPdfBtn"); await settle(page, 200); await page.keyboard.press("Escape");
  await page.click("#assistantBtn"); await page.fill("#assistantInput", "how much this month"); await page.click("#assistantSendBtn"); await settle(page, 300);
  const state = await page.evaluate(() => ({ pwned: window.__pwned, images: document.querySelectorAll('img[src="x"]').length, scripts: [...document.querySelectorAll("body script")].filter((s) => /pwned/.test(s.textContent)).length, handlers: document.querySelectorAll("[onerror]").length }));
  check("nothing ran, nothing got into the page", !state.pwned && !state.images && !state.scripts && !state.handlers, JSON.stringify(state));
  check("all windows were opened", opened.length === 22, `${opened.length}: ${opened.join()}`);
  check("no NaN, undefined or [object Object]", !/NaN|undefined|\[object|Infinity/.test(await page.evaluate(() => document.body.innerText)));
}];
app("a book full of traps: nothing of it runs, and every page works", ...traps("en"));
app("a book full of traps, in Chinese", ...traps("zh"));

app("the longest name fits, on the smallest iPhone", { seed: [...mine, ...hers, ...inHers.slice(0, 2), [U + "books/mei", { name: "W".repeat(40), code: "x" }]], local: known("mei"), width: 320 }, async (page, check) => {
  const fits = () => page.evaluate(() => [document.documentElement.scrollWidth, innerWidth, document.querySelector(".app-header").offsetHeight, document.getElementById("bookName").offsetWidth]);
  const [wide, width, high, name] = await fits();
  check("the header", wide <= width && high < 70 && name > 20, `${wide} ${width} ${high} ${name}`);
  for (const [what, where, button] of [["the settings", "settings"], ["the records", "records"], ["a record", "records", '.rec[data-id="h1"]'], ["the window", "settings", "#haveCodeBtn"]]) {
    await view(page, where); if (button) await page.click(button); await settle(page, 300);
    const [wide, width] = await fits();
    check(what, wide <= width, `${wide} > ${width}`);
    await page.keyboard.press("Escape");
  }
  await page.click("#menuBtn"); await settle(page, 400);
  const box = await page.locator("#sidebar").evaluate((el) => [el.scrollWidth, el.clientWidth]);
  check("the menu", box[0] <= box[1], box.join(" > "));
});
