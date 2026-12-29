// Imports the statement of a bank, a card or an e-wallet: the window that shows what is in the
// file. What is recorded already is left out, the others get the category they most likely have,
// and nothing is saved before the button at the end. Loaded by app.js when a file is picked.
import { t, locale } from "../i18n.js?v=15"; // query must match app.js so both share one module instance
import { dateFromISO, doubleTapGuard, readSetting, saveSetting } from "../../utils.js?v=15";
import { asChoice, fillChoice } from "../choice.js?v=2";
import { balancesOf, startingWith } from "../wallets.js?v=2";
import { openStatement } from "../statement-file.js?v=2";
import { readStatement } from "../statement.js?v=2";
import { alreadyThere, categoryFor, keysOf, learnFrom, movedWithin, otherWallet, walletOfStatement, wordsOf } from "../statement-records.js?v=2";

const LAST_WALLET_KEY = "accountBook.importWallet";
const MOST = 3000; // each one is a write, and the database takes 20,000 a day
const ROWS_AT_A_TIME = 60;
const HERE = ["transactions", "categories", "wallets", "transfers"]; // what the rows are compared with

/** `newCategory(added)` opens the form for a category, and `added` gets its id. */
export function createImport(ctx, { newCategory }) {
  const { money, icon, escapeHtml, todayISO, arrived, stillLoading, categoryLabel, walletName, recordOf, addItems, saveInBackground, deletion, showUndoToast, showConfirmToast, showMessage, userCollections, firestore } = ctx;
  const { doc, updateDoc, serverTimestamp, deleteField, batch } = firestore;
  const byId = (id) => document.getElementById(id);
  const dialog = byId("importModal");
  const body = byId("importBody");

  let turn = 0; // goes up with every file opened or closed: what a slow one still brings is dropped
  let givePassword = null; // takes the password that is being asked for
  let file = null;
  let found = null; // what readStatement() made of it
  let wanted = ""; // the wallet whose window it was opened from
  // The accounts in the file, mostly one: [{ n, rows, walletId }], and the one shown. A row also
  // has `pick`, what it is ("c:" and a category's id, "w:" and that of the wallet it was moved to
  // or from, "" if nothing tells), and `by` whom: "hand", "shop" (picked for another one from the
  // same shop), "all" (for all that had none), or "" if it is a guess; `on`, whether it is added,
  // and `ticked` by hand; `there`, what it is recorded as already; and the `group` it is listed in.
  let parts = [];
  let part = null;
  let seen = {}; // the lists that this was worked out with
  let asked = false; // "Add" was tapped while some had no category
  const addedTwice = doubleTapGuard(); // the next account has its button at the same place

  const walletOf = (id) => ctx.wallets.find((w) => w.id === id);
  const toAdd = () => part.rows.filter((row) => row.on);
  const unknown = () => toAdd().filter((row) => !row.pick);
  const day = (iso) => dateFromISO(iso).toLocaleDateString(locale(), { month: "short", day: "numeric", ...(iso.slice(0, 4) === todayISO().slice(0, 4) ? {} : { year: "numeric" }) });

  // ── Opening a file ────────────────────────────────────────────────────────

  /** Shows what is in the file `picked`, which is of the wallet `walletId` if that is known. */
  async function open(picked, walletId = "") {
    const mine = ++turn;
    [file, wanted, found, parts, part] = [picked, walletId, null, [], null];
    byId("importMeta").textContent = file.name;
    dialog.hidden = false;
    say(t("Reading the file…"));
    try {
      const onPage = (n, of) => {
        if (mine !== turn) throw new Error("closed"); // no need to read on
        say(t("Reading page {n} of {of}…", { n, of }));
      };
      const content = await openStatement(file, { askPassword, onPage });
      if (mine !== turn) return;
      if (!content) return close();
      const read = readStatement(content, { today: todayISO() });
      if (!read.rows.length) return showProblem({ code: "nothing" });
      if (read.rows.length > MOST) return showProblem({ code: "too-many", n: read.rows.length });
      found = read;
      start();
    } catch (err) {
      if (!err.code) console.error("Reading the statement failed:", err);
      if (mine === turn) showProblem(err);
    }
  }

  /** One line, while there is nothing else to show. */
  function say(text) {
    let line = body.querySelector(".import-wait");
    if (!line) {
      body.innerHTML = `<div class="import-wait muted" role="status"></div>`;
      line = body.firstElementChild;
    }
    line.textContent = text;
  }

  function showProblem({ code, n }) {
    const text = {
      "old-excel": t("This is an old Excel file, or a locked one. Open it, save it as CSV and choose that."),
      picture: t("This is a picture. Choose the statement as PDF or CSV."),
      "no-text": t("This PDF only has pictures of the pages, so there is nothing to read in it. Download the statement from your bank's app or website."),
      "no-reader": t("The app couldn't load what it needs to read a PDF. Check your connection and try again. On an old phone, choose the statement as CSV."),
      nothing: t("The app found no transactions in this file. Choose the statement itself or the transaction history, as PDF, CSV or Excel."),
      "too-many": t("There are {n} transactions in this file, and {most} is the most for one go. Get the statement for a shorter time.", { n, most: MOST }),
    }[code] ?? t("This file can't be read. Download it from your bank again, or choose it as CSV.");
    const { accept } = document.querySelector("[data-statement]");
    body.innerHTML = `<div class="callout callout-warning" role="alert">${escapeHtml(text)}</div>
      <label class="btn btn-secondary file-btn">${icon("file-text")}<span>${t("Choose another file")}</span><input class="sr-only" type="file" data-statement accept="${escapeHtml(accept)}" /></label>`;
  }

  /** Resolves to what is typed, or to null when the window is closed instead. */
  function askPassword(again) {
    // Not a password field: the phone would offer to keep it as the one for this app.
    body.innerHTML = `<form class="stack">
      <div>${t("This file is locked. Type its password: the bank says what it is, often your IC number or your birthday.")}</div>
      <label class="field"><span>${t("Password of the file")}</span><input name="password" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" required /></label>
      ${again ? `<div class="form-error small" role="alert">${t("That isn't the password of this file.")}</div>` : ""}
      <button class="btn" type="submit">${t("Open")}</button>
      <div class="muted small">${t("It is only used on this device to open the file, and not saved.")}</div>
    </form>`;
    const form = body.firstElementChild;
    form.password.focus();
    return new Promise((resolve) => {
      givePassword = resolve;
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const { value } = form.password;
        givePassword = null;
        say(t("Reading the file…"));
        resolve(value);
      });
    });
  }

  function close() {
    dialog.hidden = true;
    turn++;
    givePassword?.(null);
    [givePassword, file, found, parts, part] = [null, null, null, [], null];
    atEnd.disconnect();
    body.innerHTML = "";
  }

  /** The ×, Escape and a tap beside the window: asks first if something was picked by hand. */
  async function leave() {
    if (parts.some(({ rows }) => rows.some((row) => row.by || row.ticked))) {
      const mine = turn;
      const sure = await showConfirmToast(t("Close without adding these?"), { confirmLabel: t("Close"), danger: false });
      if (!sure || mine !== turn) return;
    }
    close();
  }

  // ── What the rows are ─────────────────────────────────────────────────────

  /** Shows the statement, once everything it is compared with is here. */
  function start() {
    if (!HERE.every(arrived)) return say(stillLoading());
    // Each account goes into its own wallet. Without wallets there is one list.
    const rowsOf = (n) => found.rows.filter((row) => !ctx.wallets.length || row.account === n);
    const accounts = ctx.wallets.length ? [...new Set(found.rows.map((row) => row.account))] : [0];
    // The wallet it was opened from is that of the account with the most in it.
    const main = walletOf(wanted) ? accounts.reduce((a, b) => (rowsOf(b).length > rowsOf(a).length ? b : a)) : null;
    for (const n of accounts) {
      const free = ctx.wallets.filter((w) => w.id !== wanted && !parts.some((other) => other.walletId === w.id));
      parts.push({
        n,
        rows: rowsOf(n).map((row) => ({ ...row, pick: "", by: "", on: true, ticked: false })),
        walletId: n === main ? wanted : walletOfStatement({ head: `${found.heads[n]} ${file.name}`, others: !!main || parts.length > 0 }, { wallets: free, last: readSetting(LAST_WALLET_KEY) }),
      });
    }
    show(parts[0]);
  }

  function show(one) {
    part = one;
    asked = false;
    guess();
    draw({ anew: true });
  }

  /**
   * Finds what is there already, and what the others are, except where the user said it. `again`:
   * nor where it says something already, which the user may have looked at.
   */
  function guess({ again = false } = {}) {
    const { rows, walletId } = part;
    const { transactions, categories, wallets, transfers } = ctx;
    seen = { transactions, categories, wallets, transfers };
    const keys = keysOf(rows);
    const learned = learnFrom(transactions, categories);
    const guesses = new Map(rows.map((row) => {
      const other = otherWallet(row, { walletId, wallets, transfers });
      const category = other ? null : categoryFor(row, { categories, learned });
      return [row, other ? `w:${other}` : category ? `c:${category}` : ""];
    }));
    const guessOf = (row) => guesses.get(row);
    const there = alreadyThere(rows, { keys, transactions, transfers, wallets, walletId, guessOf });
    const within = wallets.length ? new Set() : movedWithin(rows);
    const isThere = (pick) => (pick.startsWith("w:") ? walletId && pick.slice(2) !== walletId && walletOf(pick.slice(2)) : categories.some((c) => c.id === pick.slice(2)));
    rows.forEach((row, i) => {
      row.key = keys[i];
      row.there = there.get(i) ?? (within.has(i) ? {} : null);
      if (!row.ticked) row.on = !row.there;
      if (!isThere(row.pick) || (!row.by && !again)) Object.assign(row, { by: "", pick: guessOf(row) });
      // A row stays where it is listed when it gets its category.
      if (row.there) row.group = "there";
      else if (!row.group || row.group === "there") row.group = row.pick ? "ready" : "open";
    });
  }

  /** Something in the account changed while the window is open. */
  function changed() {
    if (!found || (part && HERE.every((list) => seen[list] === ctx[list]))) return;
    if (!part) return start(); // it was waiting for the lists
    for (const one of parts) if (one.walletId && !walletOf(one.walletId)) one.walletId = "";
    guess({ again: true });
    draw();
  }

  // ── The window ────────────────────────────────────────────────────────────

  const groupsOf = () => ["open", "ready", "there"].map((name) => ({ name, list: part.rows.filter((row) => row.group === name) })).filter(({ list }) => list.length);

  /** Draws all of it, as far as it was drawn before; `anew`: from the top. */
  function draw({ anew = false } = {}) {
    const { rows, walletId } = part;
    const window = dialog.querySelector(".edit-modal");
    const before = anew ? { top: 0, rows: 0, there: false } : { top: window.scrollTop, rows: drawn, there: !!body.querySelector("[data-group=there]")?.open };
    const sum = (type) => money(rows.reduce((all, row) => all + (row.type === type ? row.amount : 0), 0));
    byId("importMeta").textContent = [file.name, t("{n} records", { n: rows.length }), `${day(rows[0].dateISO)} – ${day(rows[rows.length - 1].dateISO)}`].join(" · ");
    body.innerHTML = `
      <div class="form-rows">
        ${parts.length > 1 ? `<div class="form-row"><span>${t("Account")}</span><fieldset id="importAccount" class="chips" aria-label="${t("Account")}"></fieldset></div>` : ""}
        ${ctx.wallets.length ? `<div class="form-row"><span>${t("Wallet")}</span><fieldset id="importWallet" class="chips" aria-label="${t("Wallet")}"></fieldset></div>` : ""}
        <div class="form-row import-sums"><span>${t("Out")} <b>-${sum("expense")}</b></span><span>${t("In")} <b class="val-positive">+${sum("revenue")}</b></span></div>
      </div>
      ${checkHtml()}
      <div id="importBalance" hidden></div>
      ${groupsOf().map((group) => groupHtml(group, before.there)).join("")}
      <div class="rec-end" hidden></div>
      <div class="import-foot">
        <div id="importError" class="form-error small" role="alert" hidden></div>
        <button id="importAddBtn" class="btn" type="button" data-action="add"></button>
      </div>`;
    const choice = (id, options, value) => {
      const box = asChoice(byId(id));
      fillChoice(box, options);
      box.value = value;
    };
    if (parts.length > 1) choice("importAccount", parts.map(({ n }) => ({ value: String(n), text: String(n + 1) })), String(part.n));
    if (ctx.wallets.length) choice("importWallet", [...ctx.wallets.map((w) => ({ value: w.id, text: w.name })), { value: "", text: t("None") }], walletId);
    drawn = 0;
    drawRows(Math.max(before.rows, ROWS_AT_A_TIME));
    window.scrollTop = before.top;
  }

  /** Whether the file itself says that all of this is right, and what of it isn't in the list. */
  function checkHtml() {
    const line = (good, html) => `<div class="import-check${good ? " good" : ""}">${icon(good ? "check" : "warn")}<span>${html}</span></div>`;
    const { adds, certain, leftOut } = found;
    const list = leftOut.slice(0, 5).map(({ text, amount }) => `${escapeHtml(text)} ${money(amount)}`).join(", ") + (leftOut.length > 5 ? " …" : "");
    return [
      adds ? line(true, t("Every amount fits the balances in the statement."))
        : adds === false ? line(false, t("Not every amount fits the balances in the statement. Compare these with it before you add them."))
          : certain ? "" : line(false, `${t("Look at the signs: - is money that went out, + is money that came in.")} <button type="button" class="link-btn" data-action="swap-all">${t("Swap them all")}</button>`),
      list && line(false, t("Not in the list, since the statement prints no date beside them: {list}. If these aren't sums, add them yourself.", { list })),
    ].join("");
  }

  function groupHtml({ name, list }, opened) {
    if (name === "there") {
      return `<details class="import-group" data-group="there"${opened ? " open" : ""}><summary>${t("Recorded already")} <span class="count-badge">${list.length}</span></summary>
        <div id="importMoved" class="muted small" hidden></div><div class="rec-group"></div></details>`;
    }
    const all = t("The same for all of these");
    return `<section class="import-group" data-group="${name}">
      <h4 class="rec-day-head"><span>${name === "open" ? t("Which category?") : t("Ready")}</span>${name === "open" ? `<span id="importLeft"></span>` : ""}</h4>
      ${name === "open" && list.length > 2 ? `<select id="importRest" aria-label="${all}">${optionsHtml({ pick: "" }, all)}</select>` : ""}
      <div class="rec-group"></div>
    </section>`;
  }

  /** What a row may be: a category, or with its `type` also moved to or from another wallet. */
  function optionsHtml({ pick, type }, none = t("Pick a category.")) {
    const option = (value, text) => `<option value="${escapeHtml(value)}"${value === pick ? " selected" : ""}>${escapeHtml(text)}</option>`;
    const others = type && part.walletId ? ctx.wallets.filter((w) => w.id !== part.walletId) : [];
    return `<option value="" disabled${pick ? "" : " selected"}>${escapeHtml(none)}</option>
      ${ctx.categories.map((c) => option(`c:${c.id}`, c.name)).join("")}
      ${option("new", `+ ${t("Add category")}`)}
      ${others.length ? `<optgroup label="${escapeHtml(t("Transfer between wallets"))}">${others.map((w) => option(`w:${w.id}`, type === "expense" ? t("To {wallet}", { wallet: w.name }) : t("From {wallet}", { wallet: w.name }))).join("")}</optgroup>` : ""}`;
  }

  function rowHtml(row) {
    const name = row.text || row.said || "—";
    const amount = `${row.type === "expense" ? "-" : "+"}${money(row.amount)}`;
    const cls = `rec-amount${row.type === "expense" ? "" : " val-positive"}`;
    return `<div class="import-row" data-row="${part.rows.indexOf(row)}">
      <label class="import-tick"><input type="checkbox" aria-label="${escapeHtml(t("Add {name}", { name }))}" /></label>
      <b class="rec-text">${escapeHtml(name)}</b>
      ${row.sure ? `<span class="${cls}">${amount}</span>` : `<button type="button" class="${cls} import-swap" data-action="swap" title="${t("Out or in?")}">${icon("swap", "icon-sm")}${amount}</button>`}
      <span class="import-what">
        <span class="rec-date">${escapeHtml(day(row.dateISO))}</span>
        ${row.there ? `<span class="rec-date import-there">${escapeHtml(placeOf(row))}</span>` : ""}
        <select aria-label="${escapeHtml(t("Category of {name}", { name }))}">${optionsHtml(row)}</select>
      </span>
    </div>`;
  }

  /** Where a row is recorded already, as text. */
  function placeOf(row) {
    const { tx, transfer } = row.there;
    if (!tx && !transfer) return t("Moved between the accounts in this file");
    const end = (id, name) => walletName({ walletId: id }) || name || "?";
    const is = tx ? [categoryLabel(tx), tx.note, tx.walletId !== part.walletId && walletName(tx)] : [`${end(transfer.fromId, transfer.fromName)} → ${end(transfer.toId, transfer.toName)}`];
    const { dateISO } = tx ?? transfer;
    return `= ${[dateISO !== row.dateISO && day(dateISO), ...is].filter(Boolean).join(" · ")}`;
  }

  // The rows are drawn a few at a time, more when the end comes into sight: a year of an
  // e-wallet is a long list. Those that are there already only once their group is opened.
  let drawn = 0;
  const atEnd = new IntersectionObserver((sights) => { if (part && sights.some((s) => s.isIntersecting)) drawRows(); });
  function drawRows(count = ROWS_AT_A_TIME) {
    const box = (name) => body.querySelector(`[data-group=${name}]`);
    const list = groupsOf().filter(({ name }) => name !== "there" || box(name).open || drawn > 0 && box(name).querySelector(".import-row")).flatMap((group) => group.list);
    const html = {};
    for (const row of list.slice(drawn, drawn + count)) html[row.group] = (html[row.group] ?? "") + rowHtml(row);
    for (const name in html) box(name).querySelector(".rec-group").insertAdjacentHTML("beforeend", html[name]);
    drawn = Math.min(drawn + count, list.length);
    const end = body.querySelector(".rec-end");
    atEnd.disconnect();
    end.hidden = drawn === list.length;
    if (!end.hidden) atEnd.observe(end); // looked at anew: it may still be in sight
    update();
  }

  /** Shows what was picked in the rows that are drawn, and what comes of all of them. */
  function update() {
    for (const el of body.querySelectorAll(".import-row")) {
      const row = part.rows[el.dataset.row];
      const select = el.querySelector("select");
      el.classList.toggle("on", row.on);
      el.classList.toggle("missing", asked && row.on && !row.pick);
      el.querySelector("input").checked = row.on;
      select.disabled = !row.on;
      if (select.value !== row.pick) select.value = row.pick;
    }
    const [n, left] = [toAdd().length, unknown().length];
    if (byId("importLeft")) byId("importLeft").textContent = left ? t("{n} left", { n: left }) : "";
    const moved = made().changes.filter(({ moves }) => moves).length;
    byId("importAddBtn").textContent = n ? t("Add {n} records", { n }) : moved ? t("Save") : t("Done");
    if (byId("importMoved")) showMessage(byId("importMoved"), () => (moved ? t("{n} of these get the wallet {wallet}, where the statement is from.", { n: moved, wallet: walletName(part) }) : ""));
    showMessage(byId("importError"), asked && left ? () => t("{n} have no category yet. Pick one, or take the tick away.", { n: left }) : undefined);
    showBalance();
  }

  // ── What the wallet then has ──────────────────────────────────────────────

  /**
   * How the wallet at the end of the statement compares with it: what it `would` have, what the
   * statement `says`, and the `start` it needs for that (see startingWith()). Null if that can't
   * be told.
   */
  function compared({ records, transfers, changes }) {
    const wallet = walletOf(part.walletId);
    if (!wallet || !found.closing || found.closing.dateISO < (wallet.since || "")) return null;
    const set = new Map(changes.map((change) => [change.item, change.set]));
    const changed = (list) => list.map((item) => (set.has(item) ? { ...item, ...set.get(item) } : item));
    const data = { transactions: [...changed(ctx.transactions), ...records], transfers: [...changed(ctx.transfers), ...transfers], today: found.closing.dateISO };
    const { amount: says, dateISO } = found.closing;
    return { wallet, says, would: balancesOf([wallet], data).get(wallet.id), start: startingWith(says, { transactions: ctx.transactions, transfers: ctx.transfers, today: dateISO }) };
  }

  function showBalance() {
    const box = byId("importBalance");
    const is = compared(made());
    box.hidden = !is;
    if (!is) return;
    const about = { wallet: escapeHtml(is.wallet.name), amount: money(is.says), date: escapeHtml(day(found.closing.dateISO)), would: money(is.would) };
    const fits = is.says === is.would;
    box.className = `import-check${fits ? " good" : ""}`;
    box.innerHTML = fits
      ? `${icon("check")}<span>${t("{wallet} then has {amount} on {date}, as in the statement.", about)}</span>`
      : `<label><input id="importSetBalance" type="checkbox"${byId("importSetBalance")?.checked ? " checked" : ""} /><span>${t("{wallet} would have {would} on {date}, but the statement says {amount}. Change it to that.", about)}</span></label>`;
  }

  // ── Adding them ───────────────────────────────────────────────────────────

  const nameOf = (id) => walletName({ walletId: id });

  /**
   * What the ticked rows become, and the `changes` to what is there already, [{ item, list, set,
   * moves }]: it is remembered which row it is, so that it isn't taken for another one, too. If
   * it `moves`, it was in no wallet or in another one, and comes into this one.
   */
  function made() {
    const { walletId } = part;
    const [records, transfers, changes] = [[], [], []];
    for (const { pick, type, amount, dateISO, text: note, key } of toAdd()) {
      const id = pick.slice(2);
      if (pick.startsWith("w:")) {
        const [fromId, toId] = type === "expense" ? [walletId, id] : [id, walletId];
        transfers.push({ fromId, fromName: nameOf(fromId), toId, toName: nameOf(toId), amount, dateISO, note, [type === "expense" ? "fromKey" : "toKey"]: key });
      } else {
        records.push({ ...recordOf({ categoryId: id, type, amount, note, dateISO, walletId: ctx.wallets.length ? walletId : undefined }), bankKey: key });
      }
    }
    for (const { on, there, type, key } of part.rows) {
      const { tx, transfer } = (!on && there) || {};
      const item = tx ?? transfer;
      if (!item) continue;
      const [end, other] = type === "expense" ? ["from", "to"] : ["to", "from"];
      const moves = !!walletId && (tx ? tx.walletId !== walletId : ![transfer[`${end}Id`], transfer[`${other}Id`]].includes(walletId));
      const set = {
        ...(moves && (tx ? { walletId } : { [`${end}Id`]: walletId, [`${end}Name`]: nameOf(walletId) })),
        ...(tx ? !tx.bankKey && !tx.matchKey && { matchKey: key } : !transfer[`${end}Key`] && { [`${end}Key`]: key }),
      };
      if (Object.keys(set).length) changes.push({ item, list: tx ? "transactions" : "transfers", set, moves });
    }
    return { records, transfers, changes };
  }

  function add() {
    if (!part) return;
    const [missing] = unknown();
    if (missing) {
      asked = true;
      update();
      body.querySelector(`[data-row="${part.rows.indexOf(missing)}"]`)?.scrollIntoView({ block: "center" });
      return;
    }
    if (addedTwice(turn)) return;
    const lists = userCollections(ctx.uid);
    const all = made();
    const { changes } = all;
    const change = byId("importSetBalance")?.checked ? compared(all) : null;
    const refs = addItems([...all.records.map((data) => ({ list: lists.transactions, data })), ...all.transfers.map((data) => ({ list: lists.transfers, data }))]);
    const setStart = ({ opening, since, counted = deleteField() }) =>
      saveInBackground(updateDoc(doc(lists.wallets, change.wallet.id), { opening, since, counted, updatedAt: serverTimestamp() }));
    const setAll = (valueOf) => {
      for (let i = 0; i < changes.length; i += 200) {
        const writes = batch();
        for (const { item, list, set } of changes.slice(i, i + 200)) {
          const values = Object.fromEntries(Object.keys(set).map((key) => [key, valueOf(item, set, key)]));
          writes.update(doc(lists[list], item.id), { ...values, updatedAt: serverTimestamp() });
        }
        saveInBackground(writes.commit());
      }
    };
    if (change) { // what was added is in the statement's amount, too
      const added = [...all.records, ...all.transfers].map(({ dateISO }, i) => ({ dateISO, id: refs[i].id }));
      setStart({ ...change.start, counted: [...change.start.counted, ...added.filter((x) => x.dateISO === change.start.since).map((x) => x.id)] });
    }
    setAll((_, set, key) => set[key]);
    saveSetting(LAST_WALLET_KEY, part.walletId);

    parts = parts.filter((one) => one !== part);
    if (parts.length) show(parts[0]);
    else close();
    const n = refs.length || changes.filter(({ moves }) => moves).length;
    if (!n && !change) return;
    showUndoToast({
      message: n ? t("Saved {n} records.", { n }) : t("Saved."),
      adds: refs,
      onUndo: () => {
        for (let i = 0; i < refs.length; i += 200) saveInBackground(deletion(...refs.slice(i, i + 200)).commit());
        if (change) setStart(change.wallet);
        setAll((item, _, key) => item[key] ?? deleteField());
      },
    });
  }

  // ── Picking ───────────────────────────────────────────────────────────────

  const rowOf = (el) => part.rows[el.closest(".import-row").dataset.row];
  const shopOf = (row) => `${row.type} ${wordsOf(row.said).join(" ") || row.text}`;

  /** Makes a row what the user says, and with it the others from the same shop. */
  function pickFor(row, pick) {
    for (const other of part.rows) if (other.by !== "hand" && shopOf(other) === shopOf(row)) Object.assign(other, { pick, by: "shop" });
    Object.assign(row, { pick, by: "hand" });
    update();
  }

  /** The same for all that had no category, except those picked by hand. */
  function pickRest(pick) {
    for (const row of part.rows) if (row.group === "open" && ["", "all"].includes(row.by)) Object.assign(row, { pick, by: "all" });
    update();
  }

  body.addEventListener("change", ({ target }) => {
    if (!part || target.id === "importSetBalance") return;
    if (target.name === "importAccount") return show(parts.find(({ n }) => String(n) === target.value));
    if (target.name === "importWallet") {
      part.walletId = target.value;
      for (const row of part.rows) if (!row.by) row.group = ""; // what is a guess is listed anew
      guess();
      return draw();
    }
    if (target.type === "checkbox") {
      Object.assign(rowOf(target), { on: target.checked, ticked: true });
      return update();
    }
    const { value } = target;
    const row = target.id === "importRest" ? null : rowOf(target);
    const give = (pick) => (row ? pickFor(row, pick) : pickRest(pick));
    if (!row) target.value = "";
    if (value !== "new") return give(value);
    update(); // shows what it was until there is a new one
    newCategory((id) => give(`c:${id}`));
  });

  body.addEventListener("click", ({ target }) => {
    const button = target.closest("[data-action]");
    if (!part || !button) return;
    const { action } = button.dataset;
    if (action === "add") return add();
    for (const row of action === "swap" ? [rowOf(button)] : part.rows) row.type = row.type === "expense" ? "revenue" : "expense";
    guess();
    draw();
  });

  body.addEventListener("toggle", ({ target }) => { if (part && target.open && !target.querySelector(".import-row")) drawRows(); }, true);

  return { open, leave, close, changed };
}
