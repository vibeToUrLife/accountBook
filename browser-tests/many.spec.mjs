// An account with many records: all of them are read once, then only what changed since
// (js/follow-records.js). Same setup as app.spec.mjs; window.__reads counts what listeners
// get from the server.
import { appTests, docs, settle, reopen, view, openRecord, deleteRecord, U, ts, cat } from "./lib.mjs";

const app = appTests();

const TX = U + "transactions";
const DAY = 24 * 60 * 60 * 1000;
const FIRST = Date.parse("2026-01-01T03:00:00Z");
const record = (amount, at, extra = {}) =>
  ({ categoryId: "c1", categoryName: "Food", type: "expense", amount, note: "", dateISO: new Date(at).toISOString().slice(0, 10), createdAt: { __ts: at }, ...extra });
// Four a day, from 1 January to 27 October. (It is 31 October in the tests.)
const RECORDS = Array.from({ length: 1200 }, (_, i) => [`t${i}`, record(1 + (i % 90) / 100, FIRST + Math.floor(i / 4) * DAY)]);
const seed = (records, ...more) => [[U + "settings/preferences", { currencySymbol: "RM" }], cat("c1", "Food"), ...records.map(([id, data]) => [`${TX}/${id}`, data]), ...more];
/** What the app remembers of the last time: everything up to 27 October is on the phone. */
const hereSince = (read) => ({
  "accountBook.recordsHere.u1": JSON.stringify({ since: Date.parse("2026-10-27T00:00:00Z"), read: Date.parse(read) }),
  "accountBook.listsSeen.u1": JSON.stringify({ settings: true, categories: true, transactions: true }),
});

/** The records on the phone, { id: amount }, read from its backup. */
const onPhone = (page) => page.evaluate(async () => {
  const file = new Promise((resolve) => {
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => { URL.createObjectURL = create; blob.text().then(resolve); return create.call(URL, blob); };
  });
  document.getElementById("exportJsonBtn").click();
  const refused = document.getElementById("backupError");
  if (!refused.hidden) throw new Error(refused.textContent);
  return Object.fromEntries(JSON.parse(await file).transactions.map((x) => [x.id, x.amount]));
});
const onServer = async (page) => Object.fromEntries(Object.entries(await docs(page, TX + "/")).map(([id, x]) => [id, x.amount]));
/** What differs between the two, as text; "" when nothing does. */
async function differences(page) {
  const [phone, server] = [await onPhone(page), await onServer(page)];
  return Object.keys({ ...phone, ...server }).filter((id) => phone[id] !== server[id]).map((id) => `${id}: ${phone[id]} on the phone, ${server[id]} on the server`).join("; ");
}
const reads = (page) => page.evaluate((path) => window.__reads[path] || 0, TX);
const otherDevice = (page, path, data) => page.evaluate(([p, d]) => window.__otherDevice(p, d), [U + path, data]);
const now = ts("2026-10-31T02:00:00Z");

app("many records: all of them are read once, then only what changes", { seed: seed(RECORDS) }, async (page, check) => {
  check("the first time all of them", (await reads(page)) >= 1200, `${await reads(page)}`);
  const before = await reads(page);
  await otherDevice(page, "transactions/new", record(50, now.__ts - 1000));
  await otherDevice(page, "transactions/t5", { amount: 60, updatedAt: now });
  await settle(page);
  check("another phone adds one and changes an old one", (await differences(page)) === "" && (await onPhone(page)).new === 50, await differences(page));
  await otherDevice(page, "transactions/t7", null);
  await otherDevice(page, "deleted/t7", { at: now });
  await settle(page);
  check("it deletes an old one", !("t7" in (await onPhone(page))) && (await differences(page)) === "", await differences(page));
  await otherDevice(page, "deleted/t7", null);
  await otherDevice(page, "transactions/t7", { ...RECORDS[7][1], updatedAt: now });
  await settle(page);
  check("and takes that back", (await onPhone(page)).t7 === 1.07 && (await differences(page)) === "", await differences(page));
  check("for that, a few are read", (await reads(page)) - before < 20, `${(await reads(page)) - before}`);

  // Offline: what is done here shows at once, though the server hasn't set its time yet.
  await page.evaluate(() => { window.__OFFLINE = true; window.__notify(); });
  await view(page, "record");
  await page.evaluate(() => document.getElementById("txAmount").focus());
  await page.keyboard.type("1234"); await page.click("#txSubmitBtn"); await settle(page);
  await view(page, "records");
  const rows = () => page.evaluate(() => [...document.querySelectorAll("#recordList .rec")].map((r) => r.innerText.replace(/\s+/g, " ")));
  const nth = (n) => page.evaluate((i) => document.querySelectorAll("#recordList .rec")[i].dataset.id, n);
  check("offline: added", (await rows())[0].includes("12.34"), (await rows())[0]);
  await openRecord(page, await nth(1));
  await page.evaluate(() => { const field = document.getElementById("editTxAmount"); field.focus(); field.select(); });
  await page.keyboard.type("7777"); await page.click("#editTxSaveBtn"); await settle(page);
  check("offline: changed", (await rows()).some((r) => r.includes("77.77")), (await rows()).join(" | "));
  await deleteRecord(page, await nth(0));
  check("offline: deleted", !(await rows()).some((r) => r.includes("12.34")), (await rows())[0]);
  await page.click("#undoBtn"); await settle(page);
  check("offline: Undo", (await rows())[0].includes("12.34"), (await rows())[0]);
  await page.evaluate(() => window.__goOnline()); await settle(page);
  check("back online: the same", (await differences(page)) === "", await differences(page));

  await reopen(page);
  check("the next time only the last day's", (await reads(page)) < 20, `${await reads(page)}`);
  check("and all of them are there", (await differences(page)) === "" && Object.keys(await onPhone(page)).length === 1200, await differences(page));
});

app("many records: what happened while the app was closed is there, and only that is read", {
  seed: seed(RECORDS.filter(([id]) => id !== "t7" && id !== "sub_s1_2026-10-05").map(([id, data]) => (id === "t5" ? [id, { ...data, amount: 60, updatedAt: ts("2026-10-29T08:00:00Z") }] : [id, data])),
    [TX + "/new", record(50, Date.parse("2026-10-29T08:00:00Z"))],
    [U + "deleted/t7", { at: ts("2026-10-29T08:00:00Z") }],
    // A payment that was taken back and made again has the same id: its note says nothing.
    [TX + "/sub_s1_2026-10-05", record(55, Date.parse("2026-10-29T09:00:00Z"))],
    [U + "deleted/sub_s1_2026-10-05", { at: ts("2026-10-29T08:00:00Z") }]),
  local: hereSince("2026-10-27T10:00:00Z"),
  init: `window.__COPY = { "${TX}": ${JSON.stringify([...RECORDS, ["sub_s1_2026-10-05", record(55, Date.parse("2026-10-05T09:00:00Z"))]])} };`,
}, async (page, check) => {
  check("added, changed, deleted, paid again: as the server has it", (await differences(page)) === "", await differences(page));
  check("a few are read", (await reads(page)) < 20, `${await reads(page)}`);
  const { since, read } = await page.evaluate(() => JSON.parse(localStorage.getItem("accountBook.recordsHere.u1")));
  check("the next time goes on from there", since === Date.parse("2026-10-29T00:00:00Z") && read === Date.parse("2026-10-27T10:00:00Z"), JSON.stringify({ since, read }));
});

// Without its note and without a time, nothing tells the phone of a change.
const WITHOUT_NOTE = { seed: seed(RECORDS.filter(([id]) => id !== "t7")), local: hereSince("2026-10-30T10:00:00Z"), init: `window.__COPY = { "${TX}": ${JSON.stringify(RECORDS)} };` };

app("many records: when they don't add up to what the server has, all of them are read again", WITHOUT_NOTE, async (page, check) => {
  check("first the phone's copy", "t7" in (await onPhone(page)));
  await page.waitForFunction((path) => window.__reads[path] > 1000, TX, { timeout: 10000 });
  await settle(page);
  check("then as the server has it", (await differences(page)) === "", await differences(page));
});

app("many records: once a week all of them are read anyway", { ...WITHOUT_NOTE, local: hereSince("2026-10-23T10:00:00Z") }, async (page, check) => {
  check("read again", (await reads(page)) > 1000 && (await differences(page)) === "", `${await reads(page)} ${await differences(page)}`);
});

// Older rules, say. Each new try would cost a read per record.
app("many records: when the server refuses the short way, all of them are read as usual, and only once", {
  seed: seed(RECORDS), local: hereSince("2026-10-30T10:00:00Z"), init: `window.__LISTEN_ERRORS = { "${U}deleted": "permission-denied" };`,
}, async (page, check, { ctx }) => {
  const usual = async (name, most) => {
    await settle(page, 500);
    const n = await reads(page);
    check(`${name}: read as usual`, n >= 1200 && n < most && (await differences(page)) === "", `${n} ${await differences(page)}`);
    await otherDevice(page, "transactions/t5", { amount: 60 + n / 100, updatedAt: now });
    await settle(page);
    check(`${name}: what another phone changes still arrives`, (await differences(page)) === "", await differences(page));
    check(`${name}: nothing is reported`, await page.evaluate(() => document.getElementById("appError").hidden));
  };
  await usual("the notes", 1300);
  await page.evaluate(() => localStorage.removeItem("accountBook.recordsHere.u1")); await reopen(page);
  await usual("the notes, on a new phone", 2500);
  await ctx.addInitScript(() => { window.__LISTEN_ERRORS = null; window.__TOTALS_ERROR = "failed-precondition"; });
  await reopen(page);
  await usual("the totals", 1300);
  await ctx.addInitScript(() => { window.__TOTALS_ERROR = "unavailable"; });
  await reopen(page); await settle(page, 500);
  check("no connection for them: another time", (await reads(page)) < 20 && (await differences(page)) === "", `${await reads(page)} ${await differences(page)}`);
});
