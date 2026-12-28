// Wallets: where the money is. The page with what is left in each, the window with what moved
// through one, the forms for a wallet and for a transfer, and the row of wallets to pick from
// in other forms. js/wallets.js does the sums.
import { t, locale, setText } from "../i18n.js?v=13"; // query must match app.js so both share one module instance
import { dateFromISO, isRealDate, roundMoney } from "../../utils.js?v=13";
import { asChoice, fillChoice } from "../choice.js?v=1";
import { KINDS, balancesOf, startingWith, totalOf, walletOfCategory, likelyWallet, likelyEnds, movementsOf } from "../wallets.js?v=1";

const ICONS = { cash: "cash", bank: "landmark", card: "card", ewallet: "phone" };

export function createWallets(ctx, { recordList }) {
  const { money, icon, escapeHtml, todayISO, normalizeText, parsePositiveAmount, addItem, saveInBackground, deletion, deleteWithUndo, showUndoToast, showFormError, userCollections, firestore } = ctx;
  const { doc, updateDoc, serverTimestamp } = firestore;
  const byId = (id) => document.getElementById(id);
  const open = { window: byId("walletModal"), list: recordList(byId("walletRecords"), { wallets: false }) };
  const form = { window: byId("walletFormModal"), form: byId("walletForm"), kind: asChoice(byId("walletKind")), name: byId("walletName"), amount: byId("walletAmount"), error: byId("walletError"), remove: byId("deleteWalletBtn") };
  const move = { window: byId("transferModal"), form: byId("transferForm"), amount: byId("transferAmount"), from: asChoice(byId("transferFrom")), to: asChoice(byId("transferTo")), date: byId("transferDate"), note: byId("transferNote"), error: byId("transferError"), remove: byId("deleteTransferBtn") };
  let openId = ""; // the wallet whose window is open
  let editing = null; // the wallet in the form: { id, kind, amount } as it was; null for a new one
  let moving = null; // the transfer in the form, or null for a new one
  let ends = {}; // the two wallets picked for it

  const walletOf = (id) => ctx.wallets.find((w) => w.id === id);
  const kindName = (kind) => ({ bank: t("Bank account"), card: t("Credit card"), ewallet: t("E-wallet") })[kind] ?? t("Cash");
  const data = () => ({ transactions: ctx.transactions, transfers: ctx.transfers, today: todayISO() });
  const balancesNow = () => balancesOf(ctx.wallets, data());

  /** The name of the wallet a record is in; "" if it is in none. */
  const nameOf = (id) => (id && walletOf(id)?.name) || "";

  /** The wallet for a record that nobody looks at before it is added (a rule, a renewal): undefined if nothing tells. */
  const walletFor = ({ walletId, categoryId }) =>
    (walletId === "" || walletOf(walletId) ? walletId : walletOfCategory(categoryId, ctx.wallets, ctx.transactions));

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
   * by hand it is the one that `suggest()` returns.
   */
  function createPicker(row, suggest) {
    const box = asChoice(row.querySelector("fieldset"));
    let byHand;
    const show = () => { box.value = byHand ?? suggest() ?? ""; };
    box.addEventListener("input", () => { byHand = box.value; }); // before the form hears of it, and keeps the draft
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
        show();
      },
      /** The wallet picked, "" for none; undefined without wallets. */
      get value() { return ctx.wallets.length ? box.value : undefined; },
      get byHand() { return byHand; },
    };
  }

  // ── The page, and the Dashboard ───────────────────────────────────────────

  /** What a wallet has, and whether that is money owed on a card. */
  function standing(wallet, balance) {
    const owed = wallet.kind === "card" && balance < 0;
    return { owed, amount: money(owed ? -balance : balance), cls: balance < 0 && !owed ? " val-negative" : "" };
  }

  /** What is in these wallets now, or in all of them if none are given: { total, each: [{ name, amount, owed }] }. */
  function left(ids = []) {
    const balances = balancesNow();
    const list = ids.length ? ids.map(walletOf).filter(Boolean) : ctx.wallets;
    return { total: money(totalOf(list, balances).total), each: list.map((w) => ({ name: w.name, ...standing(w, balances.get(w.id)) })) };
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
      ${since ? `<span class="muted small">${t("What is dated before {date} is part of the amount you entered, so it changes nothing here.", { date: since })}</span>` : ""}`;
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
    renderWindow();
  }

  // ── The form of a wallet ──────────────────────────────────────────────────

  function fillKinds() {
    fillChoice(form.kind, KINDS.map((kind) => ({ value: kind, text: kindName(kind) })));
  }

  /** What the amount means, and the name it gets if none is typed. */
  function renderKind() {
    const kind = form.kind.value;
    form.name.placeholder = kindName(kind);
    byId("walletAmountLabel").textContent = kind === "card" ? t("What you owe on it now") : t("What is in it now");
  }

  function openForm(id = null) {
    const wallet = walletOf(id);
    if (id && !wallet) return;
    form.form.reset();
    fillKinds();
    form.kind.value = wallet?.kind ?? "cash";
    form.name.value = wallet?.name ?? "";
    if (wallet) {
      const balance = balancesNow().get(id);
      form.amount.value = (wallet.kind === "card" ? 0 - balance : balance).toFixed(2);
    }
    editing = wallet ? { id, kind: form.kind.value, amount: form.amount.value } : null;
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
    if (!editing) {
      addItem(wallets, { name, kind, opening: amount, since: todayISO() });
      return closeForm();
    }
    const patch = { name, kind, updatedAt: serverTimestamp() };
    if (form.amount.value !== editing.amount || kind !== editing.kind) {
      if (!ctx.arrived("transactions") || !ctx.arrived("transfers")) return showFormError(ctx.stillLoading, form.error);
      Object.assign(patch, startingWith(amount, editing.id, data()));
    }
    // An update, unlike a set, can't bring back a wallet deleted on another device.
    saveInBackground(updateDoc(doc(wallets, editing.id), patch));
    closeForm();
  }

  function deleteWallet({ id }) {
    return deleteWithUndo({
      ref: doc(userCollections(ctx.uid).wallets, id),
      find: () => walletOf(id),
      question: t("Delete this wallet? Its records stay, in no wallet."),
      done: t("Wallet deleted. Undo?"),
      onDelete: () => {
        closeForm();
        closeWindow();
      },
    });
  }

  // ── The form of a transfer ────────────────────────────────────────────────

  /**
   * Adds a transfer, with a toast to undo it: { ref, values }. An end that isn't given is the
   * most likely one.
   */
  function addTransfer({ from, to, amount, dateISO, note = "" }) {
    const between = likelyEnds({ from, to }, ctx.wallets, ctx.transfers);
    const values = { fromId: between.from, fromName: nameOf(between.from), toId: between.to, toName: nameOf(between.to), amount, dateISO, note };
    const ref = addItem(userCollections(ctx.uid).transfers, values);
    showUndoToast({
      message: t("Moved {amount}: {from} → {to}", { amount: money(amount), from: values.fromName, to: values.toName }),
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
    const gone = (wallet, name) => (wallet && !walletOf(wallet) ? [{ value: wallet, text: t("{name} (deleted)", { name }) }] : []);
    const all = ctx.wallets.map((w) => ({ value: w.id, text: w.name }));
    const deleted = transfer ? [...gone(transfer.fromId, transfer.fromName), ...gone(transfer.toId, transfer.toName)] : [];
    for (const box of [move.from, move.to]) fillChoice(box, [...all, ...deleted]);
    move.from.value = ends.from;
    move.to.value = ends.to;
    move.amount._bankPrefill(transfer?.amount ?? 0);
    move.date.value = transfer?.dateISO ?? todayISO();
    move.note.value = transfer?.note ?? "";
    move.remove.hidden = !transfer;
    setText(byId("transferTitle"), () => (moving ? t("Edit transfer") : t("Transfer")));
    showFormError(undefined, move.error);
    move.window.hidden = false;
    if (!transfer || !matchMedia("(pointer: coarse)").matches) move.amount.focus();
  }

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
    const amount = parsePositiveAmount(move.amount.value);
    const { from, to } = ends;
    const problem = (say, field) => {
      showFormError(say, move.error);
      field?.focus();
    };
    if (amount == null) return problem(() => t("Enter an amount greater than 0."), move.amount);
    if (!from || !to || from === to) return problem(() => t("Pick two different wallets."));
    if (!isRealDate(move.date.value)) return problem(() => t("Pick a date."));
    const values = { amount, dateISO: move.date.value, note: normalizeText(move.note.value) };
    if (moving) {
      const name = (id) => nameOf(id) || (id === moving.fromId ? moving.fromName : id === moving.toId ? moving.toName : "") || "";
      saveInBackground(updateDoc(doc(userCollections(ctx.uid).transfers, moving.id), { ...values, fromId: from, fromName: name(from), toId: to, toName: name(to), updatedAt: serverTimestamp() }));
    } else {
      addTransfer({ ...values, from, to });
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

  return { get openId() { return openId; }, nameOf, walletFor, likely, used, left, createPicker, render, renderTiles, renderWindows, addTransfer, openTransfer, closeWindow, closeForm, closeTransfer, wire };
}
