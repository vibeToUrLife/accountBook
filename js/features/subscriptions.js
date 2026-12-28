// Subscriptions feature module. Awareness tracker + "Pay & Record" (logs an
// expense and rolls the renewal date forward one cycle). Receives the shared
// `ctx` from the core; reads live state via ctx.* and writes through Firestore.
import { t } from "../i18n.js?v=13"; // query must match app.js so both share one module instance
import { daysBetween, isRealDate, doubleTapGuard, fillBox } from "../../utils.js?v=14";

/**
 * The renewal one cycle after `dateISO` (YYYY-MM-DD, local time). The day of
 * month stays on `anchorDay`, the day the subscription renews on, and drops to
 * the month's last day when the month is shorter: Jan 31 → Feb 28 → Mar 31.
 */
export function nextRenewalDate(dateISO, cycle, anchorDay) {
  const [y, m, d] = String(dateISO).split("-").map(Number);
  const day = anchorDay || d;
  const next = new Date(y, m - 1 + (cycle === "year" ? 12 : 1), 1);
  next.setDate(Math.min(day, new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
  const mm = String(next.getMonth() + 1).padStart(2, "0");
  const dd = String(next.getDate()).padStart(2, "0");
  return `${next.getFullYear()}-${mm}-${dd}`;
}

/** Id of the expense recorded for one renewal, so paying it twice writes the same record. */
export function subscriptionPaymentId(subId, renewalISO) {
  return `sub_${subId}_${renewalISO}`;
}

export function createSubscriptions(ctx) {
  const { money, escapeHtml, todayISO, normalizeText, parsePositiveAmount, categoryLabel, showUndoToast, saveInBackground, addItem, deletion, deleteWithUndo, userCollections, firestore } = ctx;
  const { updateDoc, doc, serverTimestamp, deleteField, batch } = firestore;
  const paidTwice = doubleTapGuard();

  const subRef = (subId) => doc(userCollections(ctx.uid).subscriptions, subId);

  function renderSubscriptions() {
    const container = document.getElementById("subsContainer");
    const summary = document.getElementById("subSummary");
    if (!container) return;
    ctx.fillCategorySelect(document.getElementById("subCategory"));
    ctx.subWallet.fill();

    const showCancelled = !!document.getElementById("subShowCancelled")?.checked;
    const active = ctx.subscriptions.filter((s) => s.status !== "cancelled");

    const monthly = active.reduce((sum, s) => sum + (s.cycle === "year" ? (s.amount || 0) / 12 : (s.amount || 0)), 0);
    const yearly = active.reduce((sum, s) => sum + (s.cycle === "year" ? (s.amount || 0) : (s.amount || 0) * 12), 0);
    if (summary) {
      summary.innerHTML = `
        <div class="debt-summary-item"><span class="debt-summary-label">${t("Per month")}</span><span class="debt-summary-value expense">${money(monthly)}</span></div>
        <div class="debt-summary-item"><span class="debt-summary-label">${t("Per year")}</span><span class="debt-summary-value expense">${money(yearly)}</span></div>
        <div class="debt-summary-item"><span class="debt-summary-label">${t("Active")}</span><span class="debt-summary-value">${active.length}</span></div>`;
    }

    const visible = showCancelled ? ctx.subscriptions : active;
    if (visible.length === 0) {
      fillBox(container, `<div class="muted small">${ctx.noneText("subscriptions", t("No subscriptions to show."))}</div>`);
      return;
    }

    const today = todayISO();
    fillBox(container, visible.map((s) => {
      const cancelled = s.status === "cancelled";
      const cycleLabel = s.cycle === "year" ? t("Yearly") : t("Monthly");

      // Due state drives both the label and the Pay button
      const days = s.nextRenewal ? daysBetween(today, s.nextRenewal) : 0;
      const isOverdue = !!s.nextRenewal && days < 0;
      const isDue = !s.nextRenewal || days <= 0; // payable today or past
      let dueClass = "", dueText = "";
      if (s.nextRenewal) {
        if (days < 0) { dueClass = "overdue"; dueText = t("Overdue · {date}", { date: s.nextRenewal }); }
        else if (days === 0) { dueClass = "overdue"; dueText = t("Renews today"); }
        else if (days <= 3) { dueClass = "soon"; dueText = days === 1 ? t("Renews in 1 day") : t("Renews in {n} days", { n: days }); }
        else { dueText = t("Renews {date}", { date: s.nextRenewal }); }
      }
      const payAttrs = isDue
        ? `class="btn btn-small ${isOverdue ? "btn-danger" : ""}"`
        : `class="btn btn-small" disabled title="${t("Already paid — next renewal {date}", { date: escapeHtml(s.nextRenewal || "") })}"`;

      return `<div class="debt-card ${cancelled ? "settled" : ""}">
        <div class="debt-info">
          <div class="debt-name">${escapeHtml(s.name || "?")} <span class="debt-amount expense">${money(s.amount || 0)}</span> <span class="debt-dir">/ ${cycleLabel}</span></div>
          <div class="debt-meta">${escapeHtml(categoryLabel(s))} <span class="debt-due ${dueClass}">${escapeHtml(dueText)}</span></div>
          ${cancelled ? "" : ctx.walletSelect("subscriptions", s)}
        </div>
        <div class="debt-actions">
          ${cancelled
            ? `<span class="debt-settled-tag">${t("Cancelled")}</span>
               <button class="btn btn-secondary btn-small" type="button" data-action="reactivate-sub" data-id="${escapeHtml(s.id)}">${t("Reactivate")}</button>`
            : `<button ${payAttrs} type="button" data-action="pay-sub" data-id="${escapeHtml(s.id)}">${escapeHtml(t("Pay & Record"))}</button>
               <button class="btn btn-secondary btn-small" type="button" data-action="cancel-sub" data-id="${escapeHtml(s.id)}">${t("Cancel subscription")}</button>`}
          <button class="btn btn-danger btn-small" type="button" data-action="delete-sub" data-id="${escapeHtml(s.id)}">${t("Delete")}</button>
        </div>
      </div>`;
    }).join(""));
  }

  function addSubscription() {
    const nameInput = document.getElementById("subName");
    const catInput = document.getElementById("subCategory");
    const amountInput = document.getElementById("subAmount");
    const cycleInput = document.getElementById("subCycle");
    const renewalInput = document.getElementById("subRenewal");
    if (!nameInput || !amountInput) return;

    const name = normalizeText(nameInput.value);
    const categoryId = catInput ? catInput.value : "";
    const amount = parsePositiveAmount(amountInput.value);
    const cycle = cycleInput && cycleInput.value === "year" ? "year" : "month";
    const nextRenewal = renewalInput ? renewalInput.value : "";

    const category = ctx.categories.find((c) => c.id === categoryId);
    if (!name || amount == null || !category || !isRealDate(nextRenewal)) return;

    const walletId = ctx.subWallet.value;
    addItem(userCollections(ctx.uid).subscriptions, {
      name, categoryId, categoryName: category.name, amount, cycle, nextRenewal,
      ...(walletId === undefined ? {} : { walletId }),
      renewalDay: Number(nextRenewal.slice(8, 10)), // keeps Jan 31 → Feb 28 → Mar 31
      status: "active",
    });

    ctx.subWallet.pick(undefined);
    nameInput.value = "";
    amountInput.value = "";
    if (renewalInput) renewalInput.value = "";
    renewalInput.closest("details").open = false;
    nameInput.focus();
  }

  function paySubscription(subId) {
    const sub = ctx.subscriptions.find((s) => s.id === subId);
    if (!sub || sub.status === "cancelled") return;
    // Guard: only payable when due (renewal date is today or past)
    if (sub.nextRenewal && daysBetween(todayISO(), sub.nextRenewal) > 0) return;
    // Several renewals behind, a double tap would pay two of them.
    if (paidTwice(subId)) return;

    const category = ctx.categories.find((c) => c.id === sub.categoryId);
    const note = t("{name} subscription", { name: sub.name });
    const today = todayISO();
    const renewal = isRealDate(sub.nextRenewal) ? sub.nextRenewal : today;
    const renewalDay = Number(sub.renewalDay) || Number(renewal.slice(8, 10));

    // The expense and the new renewal date are written together. The expense id
    // comes from the renewal being paid, so a second tap (before the screen
    // updates) rewrites the same record instead of adding another one.
    const { transactions: txCol } = userCollections(ctx.uid);
    const payment = doc(txCol, subscriptionPaymentId(subId, renewal));
    const walletId = ctx.walletFor(sub);
    const writes = batch();
    writes.set(payment, {
      categoryId: sub.categoryId || "",
      categoryName: category ? category.name : (sub.categoryName || ""),
      type: "expense",
      amount: sub.amount || 0,
      note,
      noteLower: note.toLowerCase(),
      tags: [],
      dateISO: renewal, // the day it was charged, also when recorded days later
      ...(walletId === undefined ? {} : { walletId }),
      ...ctx.author(),
      createdAt: serverTimestamp(),
    });
    writes.update(subRef(subId), {
      nextRenewal: nextRenewalDate(renewal, sub.cycle, renewalDay),
      renewalDay,
      lastPaidISO: today,
    });
    saveInBackground(writes.commit());

    const before = Object.fromEntries(["nextRenewal", "renewalDay", "lastPaidISO"].map((key) => [key, sub[key] ?? deleteField()]));
    const saved = { amount: money(sub.amount || 0), category: sub.name || "?", date: renewal };
    showUndoToast({
      message: renewal === today ? t("Saved {amount} · {category}", saved) : t("Saved {amount} · {category} · {date}", saved),
      adds: [payment],
      onUndo: () => {
        const undo = deletion(payment);
        undo.update(subRef(subId), before);
        saveInBackground(undo.commit());
      },
    });
  }

  function cancelSubscription(subId) {
    saveInBackground(updateDoc(subRef(subId), { status: "cancelled", cancelledAt: serverTimestamp() }));
    showUndoToast({
      message: t("Subscription cancelled. Undo?"),
      onUndo: () => saveInBackground(updateDoc(subRef(subId), { status: "active", cancelledAt: deleteField() })),
    });
  }

  // Back to active from the next renewal on: nothing is owed for the time it was cancelled.
  function reactivateSubscription(subId) {
    const sub = ctx.subscriptions.find((s) => s.id === subId);
    if (!sub) return;
    const today = todayISO();
    let nextRenewal = isRealDate(sub.nextRenewal) ? sub.nextRenewal : today;
    const renewalDay = Number(sub.renewalDay) || Number(nextRenewal.slice(8, 10));
    while (nextRenewal < today) nextRenewal = nextRenewalDate(nextRenewal, sub.cycle, renewalDay);
    saveInBackground(updateDoc(subRef(subId), { status: "active", cancelledAt: deleteField(), nextRenewal, renewalDay }));
  }

  function deleteSubscription(subId) {
    return deleteWithUndo({
      ref: subRef(subId),
      find: () => ctx.subscriptions.find((s) => s.id === subId),
      question: t("Delete this subscription? Payments already recorded stay."),
      done: t("Subscription deleted. Undo?"),
    });
  }

  return { renderSubscriptions, addSubscription, paySubscription, cancelSubscription, reactivateSubscription, deleteSubscription };
}
