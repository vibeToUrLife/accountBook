// Wallets: where the money is. The page with what is left in each, the window with what moved
// through one, the forms for a wallet and for a transfer, and the row of wallets to pick from
// in other forms. js/wallets.js does the sums.
import { t, locale, setText } from "../i18n.js?v=15"; // query must match app.js so both share one module instance
import { dateFromISO, isRealDate, roundMoney } from "../../utils.js?v=15";
import { asChoice, fillChoice } from "../choice.js?v=2";
import { KINDS, balancesOf, startingWith, totalOf, walletOfMaker, likelyWallet, likelyEnds, movementsOf } from "../wallets.js?v=2";

const ICONS = { cash: "cash", bank: "landmark", card: "card", ewallet: "phone" };

export function createWallets(ctx, { recordList }) {
  const { money, icon, escapeHtml, todayISO, normalizeText, parsePositiveAmount, addItem, saveInBackground, deletion, deleteWithUndo, showUndoToast, showFormError, userCollections, firestore } = ctx;
  const { doc, updateDoc, serverTimestamp } = firestore;
  const byId = (id) => document.getElementById(id);
  const open = { window: byId("walletModal"), list: recordList(byId("walletRecords"), { wallets: false }) };
  const form = { window: byId("walletFormModal"), form: byId("walletForm"), kind: asChoice(byId("walletKind")), name: byId("walletName"), amount: byId("walletAmount"), error: byId("walletError"), remove: byId("deleteWalletBtn") };
  const move = { window: byId("transferModal"), form: byId("transferForm"), amount: byId("transferAmount"), from: asChoice(byId("transferFrom")), to: asChoice(byId("transferTo")), date: byId("transferDate"), note: byId("transferNote"), error: byId("transferError"), remove: byId("deleteTransferBtn") };
  let openId = ""; // the wallet whose window is open
  let editing = null; // the wallet in the form: { id, name, kind, balance } as it was; null for a new one
  let shownKind = ""; // the kind for which the form has its amount
  let moving = null; // the transfer in the form, or null for a new one
  let ends = {}; // the two wallets picked for it
  let moveStart = {}; // what its form had when it opened

  const walletOf = (id) => ctx.wallets.find((w) => w.id === id);
  const kindName = (kind) => ({ bank: t("Bank account"), card: t("Credit card"), ewallet: t("E-wallet") })[kind] ?? t("Cash");
  const data = () => ({ transactions: ctx.transactions, transfers: ctx.transfers, today: todayISO() });
  const balancesNow = () => balancesOf(ctx.wallets, data());

  /** The name of the wallet a record is in; "" if it is in none. */
  const nameOf = (id) => (id && walletOf(id)?.name) || "";

  /** The wallet for what a rule or a subscription adds, see walletOfMaker(). */
  const walletFor = (item) => (ctx.arrived("wallets") ? walletOfMaker(item, ctx.wallets, ctx.transactions) : item.walletId);

  /** The wallet for any other new record; undefined without wallets. */
  function likely(categoryId) {
    if (justUsed.records === ctx.transactions && justUsed.categoryId === categoryId && (!justUsed.walletId || walletOf(justUsed.walletId))) return justUsed.walletId;
    return likelyWallet(categoryId, ctx.wallets, ctx.transactions);
  }
  let justUsed = {}; // by the record added last, which isn't among the others for another moment
  const used = (categoryId, walletId) => { justUsed = { records: ctx.transactions, categoryId, walletId }; };

  // ── To pick from, in a form ───────────────────────────────────────────────

  /**
   * The wallets as buttons in `row`, which only shows when there are any. Until one is picked
   * by hand it is the likely one for the category that `category`, a field of the form, has.
   */
  function createPicker(row, category) {
    const box = asChoice(row.querySelector("fieldset"));
    let byHand;
    let suggested = {}; // { walletId, categoryId, sure }: for which category, and whether the records were there to tell
    let inUse = false; // something was typed or picked in the form: a record that arrives from another phone changes nothing in it now
    const show = () => {
      const categoryId = category?.value;
      const stays = inUse && suggested.sure && suggested.categoryId === categoryId && (suggested.walletId === "" || walletOf(suggested.walletId));
      if (category && !stays) suggested = { walletId: likely(categoryId), categoryId, sure: ctx.arrived("transactions") };
      box.value = byHand ?? suggested.walletId ?? "";
    };
    const pickedByHand = () => { byHand = box.value; };
    box.addEventListener("input", pickedByHand); // before the form hears of it, and keeps the draft
    box.addEventListener("click", (e) => { if (e.target.matches("input")) pickedByHand(); }); // also the one that was suggested
    row.closest("form").addEventListener("input", () => { inUse = true; }, true);
    return {
      box,
      fill() {
        row.hidden = !ctx.wallets.length;
        fillChoice(box, [...ctx.wallets.map((w) => ({ value: w.id, text: w.name })), { value: "", text: t("None") }]);
        if (byHand && ctx.arrived("wallets") && !walletOf(byHand)) byHand = undefined; // deleted since
        show();
      },
      show,
      pick(id) {
        byHand = id;
        inUse = false;
        show();
      },
      /** The wallet picked, "" for none; undefined while there is nothing to pick from. */
      get value() { return row.hidden ? undefined : box.value; },
      get byHand() { return byHand; },
    };
  }

  /** On the card of a rule or a subscription: the wallet for what it adds. `list`: where it is stored. */
  function selectHtml(list, item) {
    if (!ctx.wallets.length) return "";
    const now = walletFor(item) ?? "";
    const options = [...ctx.wallets, { id: "", name: t("No wallet") }].map(({ id, name }) => `<option value="${escapeHtml(id)}"${id === now ? " selected" : ""}>${escapeHtml(name)}</option>`);
    return `<label class="card-wallet">${icon("wallet", "icon-sm")}<select data-wallet-of="${list}" data-id="${escapeHtml(item.id)}" aria-label="${t("Wallet")}">${options.join("")}</select></label>`;
  }

  // ── The page, and the Dashboard ───────────────────────────────────────────

  /** What a wallet has, and whether that is money owed on a card. */
  function standing(wallet, balance) {
    const owed = wallet.kind === "card" && balance < 0;
    return { owed, amount: money(owed ? -balance : balance), cls: balance < 0 && !owed ? " val-negative" : "" };
  }

  /** What is in these wallets now, or in all of them if none are given: { total, each: [{ name, balance, amount, owed }] }. */
  function left(ids = []) {
    const balances = balancesNow();
    const list = ids.length ? ids.map(walletOf).filter(Boolean) : ctx.wallets;
    return { total: money(totalOf(list, balances).total), each: list.map((w) => ({ name: w.name, balance: balances.get(w.id), ...standing(w, balances.get(w.id)) })) };
  }

  function rowHtml(wallet, balance) {
    const { owed, amount, cls } = standing(wallet, balance);
    const kind = kindName(wallet.kind);
    return `<button type="button" class="rec" data-action="open-wallet" data-id="${escapeHtml(wallet.id)}">
      ${icon(ICONS[wallet.kind] ?? "wallet")}
      <span class="rec-text"><b>${escapeHtml(wallet.name)}</b>${wallet.name === kind ? "" : ` <span class="rec-note">${kind}</span>`}</span>
      <span class="rec-side"><span class="rec-amount${cls}">${amount}</span>${owed ? `<span class="rec-date">${t("owed")}</span>` : ""}</span>
    </button>`;
  }

  function render() {
    const { wallets } = ctx;
    const balances = balancesNow();
    const { total, have, owed } = totalOf(wallets, balances);
    byId("walletSummary").innerHTML = !wallets.length ? "" : `<div class="budget-total">
      <span class="muted small">${t("In all wallets")}</span>
      <strong class="hero-amount${total < 0 ? " val-negative" : ""}">${money(total)}</strong>
      ${owed ? `<span class="small budget-note">${t("You have {have} and owe {owed} on cards.", { have: money(have), owed: money(owed) })}</span>` : ""}
      ${wallets.length > 1 ? `<button type="button" class="btn btn-secondary" data-action="transfer">${icon("swap")}${t("Transfer between wallets")}</button>` : ""}
    </div>`;
    byId("walletList").innerHTML = wallets.length
      ? `<div class="rec-group">${wallets.map((w) => rowHtml(w, balances.get(w.id))).join("")}</div>`
      : `<div class="muted rec-none">${ctx.noneText("wallets", t("Add the places your money is in: cash, a bank account, a credit card, an e-wallet. Then pick one for each record, and you see here what is left in each."))}</div>`;
  }

  /** What is in each wallet, for the Dashboard; hidden without any. */
  function renderTiles() {
    const { wallets } = ctx;
    byId("dashWalletsBox").hidden = !wallets.length;
    if (!wallets.length) return;
    const balances = balancesNow();
    byId("dashWalletsTotal").textContent = money(totalOf(wallets, balances).total);
    byId("dashWallets").innerHTML = wallets.map((w) => {
      const { owed, amount, cls } = standing(w, balances.get(w.id));
      return `<button type="button" class="wallet-tile" data-action="open-wallet" data-id="${escapeHtml(w.id)}">
        <span class="muted small">${escapeHtml(w.name)}${owed ? ` · ${t("owed")}` : ""}</span><b class="${cls}">${amount}</b>
      </button>`;
    }).join("");
  }

  // ── A wallet's window: what moved through it ──────────────────────────────

  function renderWindow({ anew = false } = {}) {
    if (!openId) return;
    const wallet = walletOf(openId);
    if (!wallet) return closeWindow();
    const { owed, amount, cls } = standing(wallet, balancesNow().get(openId));
    byId("walletTitle").textContent = wallet.name;
    byId("walletMeta").textContent = kindName(wallet.kind);
    const since = isRealDate(wallet.since) ? dateFromISO(wallet.since).toLocaleDateString(locale(), { year: "numeric", month: "short", day: "numeric" }) : "";
    byId("walletStanding").innerHTML = `<span class="muted small">${owed ? t("Owed on it now") : t("In it now")}</span>
      <strong class="hero-amount${cls}">${amount}</strong>
      ${since ? `<span class="muted small">${t("Counted from {date}, when you entered the amount. What was before that is in it already.", { date: since })}</span>` : ""}`;
    byId("walletTransferBtn").hidden = ctx.wallets.length < 2;
    open.list.show(movementsOf(openId, data()), { anew, none: ctx.noneText("transactions", t("Nothing in this wallet yet. Pick it when you add a record.")) });
  }

  function openWindow(id) {
    if (!walletOf(id)) return;
    openId = id;
    open.window.hidden = false;
    renderWindow({ anew: true });
    open.window.querySelector(".edit-modal").scrollTop = 0;
  }

  function closeWindow() {
    open.window.hidden = true;
    openId = "";
  }

  /** Draws the open windows again. A wallet or a transfer deleted on another device closes its own. */
  function renderWindows() {
    if (editing && !walletOf(editing.id)) closeForm();
    if (moving && !ctx.transfers.some((x) => x.id === moving.id)) closeTransfer();
    if (!move.window.hidden) fillEnds();
    renderWindow();
  }

  // ── The form of a wallet ──────────────────────────────────────────────────

  function fillKinds() {
    fillChoice(form.kind, KINDS.map((kind) => ({ value: kind, text: kindName(kind) })));
  }

  /** A balance the way the form asks for it: on a card it is what is owed. */
  const inForm = (kind, balance) => (kind === "card" ? 0 - balance : balance).toFixed(2);

  /** What the amount means, and the name it gets if none is typed. */
  function renderKind() {
    const kind = form.kind.value;
    form.name.placeholder = kindName(kind);
    byId("walletAmountLabel").textContent = kind === "card" ? t("What you owe on it now") : t("What is in it now");
    // -85 in the purse is 85 owed on a card, unless another amount was typed.
    if (editing && form.amount.value === inForm(shownKind, editing.balance)) form.amount.value = inForm(kind, editing.balance);
    shownKind = kind;
  }

  function openForm(id = null) {
    const wallet = walletOf(id);
    if (id && !wallet) return;
    form.form.reset();
    fillKinds();
    form.kind.value = wallet?.kind ?? "cash";
    form.name.value = wallet?.name ?? "";
    editing = wallet ? { id, name: wallet.name, kind: wallet.kind, balance: balancesNow().get(id) } : null;
    if (wallet) form.amount.value = inForm(shownKind = wallet.kind, editing.balance);
    form.remove.hidden = !wallet;
    setText(byId("walletFormTitle"), () => (editing ? t("Edit wallet") : t("Add wallet")));
    showFormError(undefined, form.error);
    renderKind();
    form.window.hidden = false;
    // On a touch screen the keyboard would open over the form.
    if (!matchMedia("(pointer: coarse)").matches) form.name.focus();
  }

  function closeForm() {
    form.window.hidden = true;
    form.form.reset(); // so that Enter pressed twice doesn't add the wallet twice
    editing = null;
  }

  function saveForm() {
    if (form.window.hidden) return;
    const kind = form.kind.value;
    const name = normalizeText(form.name.value) || kindName(kind);
    const typed = roundMoney(form.amount.value); // left empty: nothing
    const amount = kind === "card" ? 0 - typed : typed;
    const { wallets } = userCollections(ctx.uid);
    // What there is of today is in the amount: so it has to be there first.
    const isHere = ctx.arrived("transactions") && ctx.arrived("transfers");
    if (!isHere && (!editing || amount !== editing.balance)) return showFormError(ctx.stillLoading, form.error);
    if (!editing) {
      addItem(wallets, { name, kind, ...startingWith(amount, data()) });
      return closeForm();
    }
    // Only what was changed: another device may have changed the rest meanwhile.
    const patch = { ...(name !== editing.name && { name }), ...(kind !== editing.kind && { kind }) };
    if (amount !== editing.balance) Object.assign(patch, startingWith(amount, data()));
    // An update, unlike a set, can't bring back a wallet deleted on another device.
    if (Object.keys(patch).length) saveInBackground(updateDoc(doc(wallets, editing.id), { ...patch, updatedAt: serverTimestamp() }));
    closeForm();
  }

  function deleteWallet({ id }) {
    const makers = [...ctx.recurringRules, ...ctx.subscriptions.filter((s) => s.status !== "cancelled")].filter((x) => walletFor(x) === id);
    const users = [...makers, ...ctx.templates.filter((x) => x.walletId === id)].map((x) => x.name || x.label || x.note || money(x.amount));
    return deleteWithUndo({
      ref: doc(userCollections(ctx.uid).wallets, id),
      find: () => walletOf(id),
      question: users.length
        ? t("Delete this wallet? Its records stay, in no wallet. {items} still use it: what they add will be in no wallet, too.", { items: users.slice(0, 3).join(", ") + (users.length > 3 ? "…" : "") })
        : t("Delete this wallet? Its records stay, in no wallet."),
      done: t("Wallet deleted. Undo?"),
      onDelete: () => {
        closeForm();
        closeWindow();
      },
    });
  }

  // ── The form of a transfer ────────────────────────────────────────────────

  /**
   * Adds a transfer, with a toast to undo it: { ref, values }. `from` and `to` list the wallets
   * it can be, the likeliest first.
   */
  function addTransfer({ from, to, amount, dateISO, note = "", toast = true }) {
    const between = likelyEnds({ from, to }, ctx.wallets, ctx.transfers);
    const values = { fromId: between.from, fromName: nameOf(between.from), toId: between.to, toName: nameOf(between.to), amount, dateISO, note };
    const ref = addItem(userCollections(ctx.uid).transfers, values);
    if (toast) showUndoToast({
      message: t("Moved {amount}: {from} → {to}", { amount: money(amount), from: values.fromName, to: values.toName }),
      adds: [ref],
      onUndo: () => saveInBackground(deletion(ref).commit()),
    });
    return { ref, values };
  }

  /** Opens the form for the transfer `id`, or for a new one, of the wallet `of` if one is open. */
  function openTransfer({ id = null, of = "" } = {}) {
    const transfer = ctx.transfers.find((x) => x.id === id);
    if (id && !transfer) return;
    moving = transfer ?? null;
    ends = transfer ? { from: transfer.fromId, to: transfer.toId } : likelyEnds({ of }, ctx.wallets, ctx.transfers);
    fillEnds();
    move.amount._bankPrefill(transfer?.amount ?? 0);
    move.date.value = transfer?.dateISO ?? todayISO();
    move.note.value = transfer?.note ?? "";
    moveStart = { ...readTransfer(), ...ends };
    move.remove.hidden = !transfer;
    setText(byId("transferTitle"), () => (moving ? t("Edit transfer") : t("Transfer")));
    showFormError(undefined, move.error);
    move.window.hidden = false;
    if (!transfer || !matchMedia("(pointer: coarse)").matches) move.amount.focus();
  }

  /** Shows the wallets to pick from. One that was deleted stays only for the transfer that was in it. */
  function fillEnds() {
    const own = moving ? [{ id: moving.fromId, name: moving.fromName }, { id: moving.toId, name: moving.toName }].filter(({ id }) => id && !walletOf(id)) : [];
    const choices = [...ctx.wallets.map((w) => ({ value: w.id, text: w.name })), ...own.map(({ id, name }) => ({ value: id, text: t("{name} (deleted)", { name }) }))];
    for (const end of ["from", "to"]) {
      if (!choices.some(({ value }) => value === ends[end])) ends[end] = "";
      fillChoice(move[end], choices);
      move[end].value = ends[end];
    }
  }

  const readTransfer = () => ({ amount: parsePositiveAmount(move.amount.value), dateISO: move.date.value, note: normalizeText(move.note.value) });

  function closeTransfer() {
    move.window.hidden = true;
    move.amount._bankPrefill(0); // so that Enter pressed twice doesn't move the money twice
    moving = null;
  }

  /** The same wallet at both ends: the two change places. */
  function onEndPicked(one, other) {
    if (move[one].value === move[other].value) move[other].value = ends[one];
    ends = { from: move.from.value, to: move.to.value };
  }

  function saveTransfer() {
    if (move.window.hidden) return;
    const values = readTransfer();
    const { from, to } = ends;
    const problem = (say, field) => {
      showFormError(say, move.error);
      field?.focus();
    };
    if (values.amount == null) return problem(() => t("Enter an amount greater than 0."), move.amount);
    if (!from || !to || from === to) return problem(() => t("Pick two different wallets."));
    if (!isRealDate(values.dateISO)) return problem(() => t("Pick a date."));
    if (moving) {
      // Only what was changed: another device may have changed the rest meanwhile.
      const patch = Object.fromEntries(Object.entries(values).filter(([field, value]) => value !== moveStart[field]));
      if (from !== moveStart.from || to !== moveStart.to) { // together, so that they stay two
        const name = (id) => nameOf(id) || (id === moving.fromId ? moving.fromName : moving.toName) || "";
        Object.assign(patch, { fromId: from, fromName: name(from), toId: to, toName: name(to) });
      }
      if (Object.keys(patch).length) {
        saveInBackground(updateDoc(doc(userCollections(ctx.uid).transfers, moving.id), { ...patch, updatedAt: serverTimestamp() }));
        ctx.keepChanged(moving.id);
      }
    } else {
      addTransfer({ ...values, from: [from], to: [to] });
    }
    closeTransfer();
  }

  function deleteTransfer({ id }) {
    return deleteWithUndo({
      ref: doc(userCollections(ctx.uid).transfers, id),
      find: () => ctx.transfers.find((x) => x.id === id),
      question: t("Delete this transfer?"),
      done: t("Transfer deleted. Undo?"),
      onDelete: closeTransfer,
    });
  }

  function wire() {
    document.addEventListener("click", (e) => {
      const button = e.target.closest("[data-action]");
      if (button?.dataset.action === "open-wallet") openWindow(button.dataset.id);
      else if (button?.dataset.action === "open-transfer") openTransfer({ id: button.dataset.id });
      else if (button?.dataset.action === "transfer") openTransfer({ of: openId });
    });
    document.addEventListener("change", ({ target }) => {
      const { walletOf: list, id } = target.dataset;
      if (list) saveInBackground(updateDoc(doc(userCollections(ctx.uid)[list], id), { walletId: target.value }));
    });
    byId("addWalletBtn").addEventListener("click", () => openForm());
    byId("editWalletBtn").addEventListener("click", () => openForm(openId));

    form.kind.addEventListener("change", renderKind);
    form.form.addEventListener("submit", (e) => {
      e.preventDefault();
      saveForm();
    });
    form.remove.addEventListener("click", () => { if (editing) deleteWallet(editing); });

    move.from.addEventListener("change", () => onEndPicked("from", "to"));
    move.to.addEventListener("change", () => onEndPicked("to", "from"));
    move.form.addEventListener("submit", (e) => {
      e.preventDefault();
      saveTransfer();
    });
    move.remove.addEventListener("click", () => { if (moving) deleteTransfer(moving); });
  }

  return { get openId() { return openId; }, nameOf, walletFor, likely, used, left, createPicker, selectHtml, render, renderTiles, renderWindows, addTransfer, openTransfer, closeWindow, closeForm, closeTransfer, wire };
}
