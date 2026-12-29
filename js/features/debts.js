// Debts / Lending feature module: who owes whom, and what was paid back, at once or bit by bit.
// Self-contained: receives a shared `ctx` (live state getters + helpers + firestore)
// from the core (app.js). Reads current state via ctx.* getters; writes go through
// Firestore, and the core's onSnapshot listeners refresh state + re-render.
import { t, setText } from "../i18n.js?v=15"; // query must match app.js so both share one module instance
import { isRealDate, roundMoney } from "../../utils.js?v=15";

export function createDebts(ctx) {
  const { money, icon, escapeHtml, todayISO, normalizeText, parsePositiveAmount, showUndoToast, showConfirmToast, showFormError, saveInBackground, addItem, deleteWithUndo, userCollections, firestore } = ctx;
  const { updateDoc, doc, serverTimestamp, deleteField } = firestore;
  const byId = (id) => document.getElementById(id);
  const pay = { window: byId("paymentModal"), form: byId("paymentForm"), amount: byId("paymentAmount"), left: byId("paymentLeft"), date: byId("paymentDate"), error: byId("paymentError"), remove: byId("deletePaymentBtn") };
  let paying = {}; // what its window is about: { debtId, paymentId }, `paymentId` only for one that is there
  const unfolded = new Set(); // the debts, by id, whose payments are shown

  const debtOf = (id) => ctx.debts.find((d) => d.id === id);

  function renderDebts() {
    const container = document.getElementById("debtsContainer");
    const summary = document.getElementById("debtSummary");
    if (!container) return;

    const showSettled = !!document.getElementById("debtShowSettled")?.checked;

    // Summary (outstanding only)
    const outstanding = ctx.debts.filter(isOpen);
    const owedToMe = outstanding.filter((d) => d.direction === "owed_to_me").reduce((s, d) => s + leftOf(d), 0);
    const iOwe = outstanding.filter((d) => d.direction === "i_owe").reduce((s, d) => s + leftOf(d), 0);
    const net = owedToMe - iOwe;
    if (summary) {
      const netCls = net >= 0 ? "revenue" : "expense";
      summary.innerHTML = `
        <div class="debt-summary-item"><span class="debt-summary-label">${t("Owed to me")}</span><span class="debt-summary-value revenue">${money(owedToMe)}</span></div>
        <div class="debt-summary-item"><span class="debt-summary-label">${t("I owe")}</span><span class="debt-summary-value expense">${money(iOwe)}</span></div>
        <div class="debt-summary-item"><span class="debt-summary-label">${t("Net")}</span><span class="debt-summary-value ${netCls}">${money(net)}</span></div>`;
    }
    if (!pay.window.hidden) showLeft();

    const visible = showSettled ? ctx.debts : outstanding;
    if (visible.length === 0) {
      container.innerHTML = `<div class="muted small">${ctx.noneText("debts", t("No debts to show."))}</div>`;
      return;
    }

    const today = todayISO();
    container.innerHTML = visible.map((d) => {
      const settled = !isOpen(d);
      const isOwedToMe = d.direction === "owed_to_me";
      const dirLabel = isOwedToMe ? t("owes me") : t("I owe");
      const amtCls = isOwedToMe ? "revenue" : "expense";
      const overdue = !settled && d.dueDate && d.dueDate < today;
      const due = d.dueDate
        ? `<span class="debt-due ${overdue ? "overdue" : ""}">${t("Due {date}", { date: escapeHtml(d.dueDate) })}${overdue ? " · " + t("overdue") : ""}</span>`
        : "";
      const note = d.note ? `<span class="debt-note">${escapeHtml(d.note)}</span>` : "";
      return `<div class="debt-card ${settled ? "settled" : ""}">
        <div class="debt-info">
          <div class="debt-name">${escapeHtml(d.person || "?")} <span class="debt-dir">${dirLabel}</span> <span class="debt-amount ${amtCls}">${money(settled ? d.amount || 0 : leftOf(d))}</span></div>
          <div class="debt-meta">${escapeHtml(d.dateISO || "")} ${due} ${note}</div>
          ${paymentsHtml(d, settled)}
        </div>
        <div class="debt-actions">
          ${settled
            ? `<span class="debt-settled-tag">${icon("check", "icon-sm")} ${t("Settled")}</span>
               ${isPaidOff(d) ? "" : `<button class="btn btn-secondary btn-small" type="button" data-action="reopen-debt" data-id="${escapeHtml(d.id)}">${t("Mark unpaid")}</button>`}`
            : `<button class="btn btn-small" type="button" data-action="add-payment" data-id="${escapeHtml(d.id)}">${t("Add payment")}</button>
               <button class="btn btn-secondary btn-small" type="button" data-action="settle-debt" data-id="${escapeHtml(d.id)}">${t("Mark paid")}</button>`}
          <button class="btn btn-danger btn-small" type="button" data-action="delete-debt" data-id="${escapeHtml(d.id)}">${t("Delete")}</button>
        </div>
      </div>`;
    }).join("");
  }

  /** How much of a debt was paid back; tapping that shows each payment, to change or delete. */
  function paymentsHtml(debt, settled) {
    const payments = paymentsOf(debt);
    if (!payments.length) return "";
    const paid = paidOf(debt);
    const sum = settled ? t("{n} payment(s)", { n: payments.length }) : t("{paid} of {amount} paid back", { paid: money(paid), amount: money(debt.amount) });
    const rows = payments.map((p) => `<button class="rec" type="button" data-action="edit-payment" data-id="${escapeHtml(debt.id)}" data-payment="${escapeHtml(p.id)}">
        <span class="rec-text">${escapeHtml(p.dateISO)}</span>
        <span class="rec-side"><span class="rec-amount">${money(p.amount)}</span></span>
      </button>`).join("");
    return `${settled ? "" : `<div class="goal-progress-bar"><div class="goal-progress-fill" style="width:${(paid / debt.amount) * 100}%"></div></div>`}
      <details class="debt-payments" data-id="${escapeHtml(debt.id)}"${unfolded.has(debt.id) ? " open" : ""}><summary>${sum}</summary><div class="rec-group">${rows}</div></details>`;
  }

  function addDebt() {
    const personInput = document.getElementById("debtPerson");
    const directionInput = document.getElementById("debtDirection");
    const amountInput = document.getElementById("debtAmount");
    const noteInput = document.getElementById("debtNote");
    const dueInput = document.getElementById("debtDueDate");
    if (!personInput || !amountInput) return;

    const person = normalizeText(personInput.value);
    const direction = directionInput && directionInput.value === "i_owe" ? "i_owe" : "owed_to_me";
    const amount = parsePositiveAmount(amountInput.value);
    const note = noteInput ? normalizeText(noteInput.value) : "";
    const dueDate = dueInput ? dueInput.value : "";

    if (!person || amount == null || (dueDate && !isRealDate(dueDate))) return;

    addItem(userCollections(ctx.uid).debts, {
      person,
      direction,
      amount,
      note,
      dateISO: todayISO(),
      dueDate,
      status: "outstanding",
    });

    personInput.value = "";
    amountInput.value = "";
    if (noteInput) noteInput.value = "";
    if (dueInput) dueInput.value = "";
    dueInput.closest("details").open = false;
    personInput.focus();
  }

  function setSettled(debtId, settled) {
    const { debts: debtsCol } = userCollections(ctx.uid);
    saveInBackground(updateDoc(doc(debtsCol, debtId), settled
      ? { status: "settled", settledAt: serverTimestamp() }
      : { status: "outstanding", settledAt: deleteField() }));
  }

  function settleDebt(debtId) {
    setSettled(debtId, true);
    showUndoToast({ message: t("Marked as paid. Undo?"), onUndo: () => setSettled(debtId, false) });
  }

  function reopenDebt(debtId) {
    setSettled(debtId, false);
  }

  function deleteDebt(debtId) {
    const { debts: debtsCol } = userCollections(ctx.uid);
    return deleteWithUndo({
      ref: doc(debtsCol, debtId),
      find: () => ctx.debts.find((d) => d.id === debtId),
      question: t("Delete this debt?"),
      done: t("Debt deleted. Undo?"),
    });
  }

  // ── Paid back bit by bit ──────────────────────────────────────────────────

  /** The debt and the payment that the window is about, as they are now. */
  function nowPaying() {
    const debt = debtOf(paying.debtId);
    return { debt, payment: debt && paymentsOf(debt).find((p) => p.id === paying.paymentId) };
  }

  /** What is still owed without the payment in the window: the most it can be. */
  function mostToPay() {
    const { debt, payment } = nowPaying();
    return debt ? leftOf(debt, payment?.id) : 0;
  }

  /** Opens the window for a new payment, or for one that is there. */
  function openPayment(debtId, paymentId) {
    paying = { debtId, paymentId };
    const { debt, payment } = nowPaying();
    if (!debt || (paymentId && !payment)) return;
    const person = debt.person || "?";
    setText(byId("paymentTitle"), () => (debt.direction === "owed_to_me" ? t("{person} paid back", { person }) : t("Paid back to {person}", { person })));
    pay.amount._bankPrefill(payment?.amount ?? 0);
    pay.date.value = payment?.dateISO ?? todayISO();
    pay.remove.hidden = !payment;
    showFormError(undefined, pay.error);
    showLeft();
    pay.window.hidden = false;
    if (!payment || !matchMedia("(pointer: coarse)").matches) pay.amount.focus();
  }

  function closePayment() {
    pay.window.hidden = true;
    pay.amount._bankPrefill(0); // so that Enter pressed twice doesn't take it off twice
  }

  /** Says below the amount what will be left, or as long as there is none, what is owed. */
  function showLeft() {
    const most = mostToPay();
    const amount = parsePositiveAmount(pay.amount.value);
    setText(pay.left, () => (amount == null || amount > most
      ? t("{amount} is still owed.", { amount: money(most) })
      : t("{left} left after this.", { left: money(roundMoney(most - amount)) })));
  }

  /** Writes one payment (or deleteField()). The others stay, also one from another phone that isn't here yet. */
  function setPayment(debtId, id, payment) {
    const { debts: debtsCol } = userCollections(ctx.uid);
    saveInBackground(updateDoc(doc(debtsCol, debtId), { [`payments.${id}`]: payment, updatedAt: serverTimestamp() }));
  }

  function savePayment() {
    if (pay.window.hidden) return;
    const problem = (say, field) => {
      showFormError(say, pay.error);
      field?.focus();
    };
    const { debt, payment } = nowPaying();
    const amount = parsePositiveAmount(pay.amount.value);
    const dateISO = pay.date.value;
    const most = mostToPay();
    if (!debt || (paying.paymentId && !payment)) return problem(() => t("Item not found (it may have been deleted on another device)."));
    if (amount == null) return problem(() => t("Enter an amount greater than 0."), pay.amount);
    if (amount > most) return problem(() => t("Only {amount} is still owed.", { amount: money(most) }), pay.amount);
    if (!isRealDate(dateISO)) return problem(() => t("Pick a date."));
    closePayment();
    if (payment && payment.amount === amount && payment.dateISO === dateISO) return;

    const { id, ...before } = payment ?? { id: doc(userCollections(ctx.uid).debts).id };
    setPayment(debt.id, id, { createdAtISO: new Date().toISOString(), ...before, amount, dateISO });
    const left = roundMoney(most - amount);
    showUndoToast({
      message: left ? t("{amount} taken off, {left} left.", { amount: money(amount), left: money(left) }) : t("{amount} taken off. All paid back.", { amount: money(amount) }),
      onUndo: () => setPayment(debt.id, id, payment ? before : deleteField()),
    });
  }

  async function deletePayment() {
    if (!(await showConfirmToast(t("Delete this payment?")))) return;
    const { debt, payment } = nowPaying();
    closePayment();
    if (!payment) return; // deleted on another device meanwhile
    const { id, ...before } = payment;
    setPayment(debt.id, id, deleteField());
    showUndoToast({ message: t("Payment deleted. Undo?"), onUndo: () => setPayment(debt.id, id, before) });
  }

  function wire() {
    pay.form.addEventListener("submit", (e) => {
      e.preventDefault();
      savePayment();
    });
    pay.form.addEventListener("input", showLeft); // on its way up: the amount field has its digits in place by then
    pay.remove.addEventListener("click", deletePayment);
    byId("debtsContainer").addEventListener("toggle", ({ target }) => {
      if (target.open) unfolded.add(target.dataset.id);
      else unfolded.delete(target.dataset.id);
    }, true);
  }

  return { renderDebts, addDebt, settleDebt, reopenDebt, deleteDebt, openPayment, closePayment, wire };
}

// ── Pure helpers (unit tested) ──────────────────────────────────────────────
// What was paid back is in a debt's `payments: { [id]: { amount, dateISO, createdAtISO } }`: a
// map, so that two phones can add and change payments at the same time. What is left, and that
// nothing is, comes from them; `status` only says that a debt was marked as paid by hand.

/** The payments of a debt as [{ id, amount, dateISO, createdAtISO }], the latest first. */
export function paymentsOf(debt) {
  const later = (a, b) => (a < b ? 1 : a > b ? -1 : 0);
  return Object.entries(debt.payments ?? {}).map(([id, payment]) => ({ ...payment, id }))
    .sort((a, b) => later(a.dateISO, b.dateISO) || later(a.createdAtISO, b.createdAtISO));
}

/** What was paid back so far, without the payment `except`. */
export const paidOf = (debt, except) => roundMoney(paymentsOf(debt).reduce((sum, p) => (p.id === except ? sum : sum + p.amount), 0));

/** What is still to be paid back; without the payment `except`, if one is named. */
export const leftOf = (debt, except) => Math.max(0, roundMoney(debt.amount - paidOf(debt, except)));

/** Whether the payments come to all that was owed. */
export const isPaidOff = (debt) => paidOf(debt) > 0 && leftOf(debt) === 0;

export const isOpen = (debt) => debt.status !== "settled" && !isPaidOff(debt);
