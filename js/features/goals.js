// Savings Goals feature module. Progress comes from the goal's own
// contributions (deposits minus withdrawals), stored on the goal document.
import { t } from "../i18n.js?v=5"; // query must match app.js so both share one module instance
import { isRealDate } from "../../utils.js?v=8";

export function createGoals(ctx) {
  const { money, icon, escapeHtml, todayISO, normalizeText, parsePositiveAmount, showUndoToast, saveInBackground, deleteWithUndo, userCollections, firestore } = ctx;
  const { setDoc, updateDoc, doc, arrayUnion, arrayRemove, serverTimestamp } = firestore;

  // Inline "Add money" form state lives here so a background re-render
  // (a Firestore snapshot) doesn't close the form or wipe what was typed.
  let formOpenId = null;
  let formError = "";
  let draft = null;
  const historyOpen = new Set();
  let historyError = null; // { goalId, text }: why an entry couldn't be removed
  let shown = null; // what the list was last drawn from

  const helpers = { money, escapeHtml, icon };

  function stateFor(goalId) {
    const open = formOpenId === goalId;
    return {
      formOpen: open,
      historyOpen: historyOpen.has(goalId),
      error: open ? formError : "",
      draft: open ? draft : null,
      historyError: historyError?.goalId === goalId ? historyError.text : "",
    };
  }

  function renderSavingsGoals() {
    const container = document.getElementById("goalsContainer");
    if (!container) return;

    const today = todayISO();
    const cards = (state) => ctx.savingsGoals.length === 0
      ? `<div class="muted small">${t("No savings goals yet. Add one above!")}</div>`
      : ctx.savingsGoals.map((g) => goalCardHtml(g, state(g.id), helpers, today)).join("");

    // This runs whenever anything in the app changes. If the goals themselves didn't,
    // leave them alone: a form drawn again loses the keyboard and what is being typed.
    const next = cards((id) => ({ ...stateFor(id), draft: null }));
    if (next === shown) return;
    shown = next;

    const field = container.contains(document.activeElement) ? document.activeElement : null;
    const name = field?.closest(".goal-contrib-form") ? field.name : "";
    const caret = name && field.selectionStart != null ? [field.selectionStart, field.selectionEnd] : null;
    container.innerHTML = cards(stateFor);
    const again = name && container.querySelector(`.goal-contrib-form [name="${name}"]`);
    if (again) {
      again.focus();
      if (caret) again.setSelectionRange(...caret);
    }
  }

  function openContribute(goalId) {
    if (formOpenId !== goalId) {
      formOpenId = goalId;
      formError = "";
      draft = null;
      renderSavingsGoals();
    }
    const input = document.querySelector(`.goal-contrib-form[data-goal-id="${goalId}"] input[name="amount"]`);
    if (input) input.focus();
  }

  function cancelContribute() {
    formOpenId = null;
    formError = "";
    draft = null;
    renderSavingsGoals();
  }

  function toggleHistory(goalId) {
    if (historyOpen.has(goalId)) historyOpen.delete(goalId);
    else historyOpen.add(goalId);
    historyError = null;
    renderSavingsGoals();
  }

  function readForm(form) {
    const data = new FormData(form);
    return {
      amount: data.get("amount") ?? "",
      kind: data.get("kind") === "withdraw" ? "withdraw" : "deposit",
      dateISO: data.get("dateISO") || "",
      note: data.get("note") ?? "",
    };
  }

  // Called on every keystroke in the open form so re-renders keep the values.
  function captureDraft(form) {
    if (form && form.dataset.goalId === formOpenId) draft = readForm(form);
  }

  function newId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  // Entries are added to and removed from the list one at a time, on the server's own
  // copy of it: a deposit made on another device, or while this one was offline, stays.
  // (arrayRemove needs the entry exactly as it is stored.)
  function changeEntries(goalId, contributions) {
    const { savingsGoals: goalsCol } = userCollections(ctx.uid);
    saveInBackground(updateDoc(doc(goalsCol, goalId), { contributions, updatedAt: serverTimestamp() }));
  }
  const addEntry = (goalId, entry) => changeEntries(goalId, arrayUnion(entry));
  const removeEntry = (goalId, entry) => changeEntries(goalId, arrayRemove(entry));

  function submitContribution(form) {
    const goalId = form.dataset.goalId;
    const goal = ctx.savingsGoals.find((g) => g.id === goalId);
    // The form closes the moment it is saved: a second tap has nothing left to save.
    if (!goal || formOpenId !== goalId) return;

    const raw = readForm(form);
    draft = raw;
    const amount = parsePositiveAmount(raw.amount);
    const error = validateContribution(goal, { amount, kind: raw.kind }, money) || (isRealDate(raw.dateISO) ? null : t("Pick a date."));
    if (error) {
      formError = error;
      renderSavingsGoals();
      return;
    }

    const entry = {
      id: newId(),
      amount,
      kind: raw.kind,
      dateISO: raw.dateISO,
      note: normalizeText(raw.note),
      createdAtISO: new Date().toISOString(),
    };
    addEntry(goalId, entry);
    historyError = null;
    cancelContribute(); // closes the form

    showUndoToast({
      message: t(entry.kind === "withdraw" ? "Withdrew {amount} from {goal}." : "Added {amount} to {goal}.", { amount: money(amount), goal: goal.name || t("goal") }),
      onUndo: () => removeEntry(goalId, entry),
    });
  }

  function deleteContribution(goalId, contributionId) {
    const goal = ctx.savingsGoals.find((g) => g.id === goalId);
    const entry = contributionsOf(goal).find((c) => c.id === contributionId);
    if (!entry) return;

    // Without this deposit the goal would have paid out more than was put in, and
    // later deposits would first disappear into the hole.
    if (entry.kind !== "withdraw" && goalSaved(goal) - signedAmount(entry) < -0.004) {
      historyError = { goalId, text: t("Part of this deposit was already withdrawn. Remove that withdrawal first.") };
      renderSavingsGoals();
      return;
    }

    historyError = null;
    removeEntry(goalId, entry);
    showUndoToast({
      message: t("Removed {amount} entry from {goal}.", { amount: money(entry.amount || 0), goal: goal.name || t("goal") }),
      onUndo: () => addEntry(goalId, entry),
    });
  }

  function addSavingsGoal() {
    const nameInput = document.getElementById("goalName");
    const targetInput = document.getElementById("goalTarget");
    const deadlineInput = document.getElementById("goalDeadline");
    if (!nameInput || !targetInput) return;

    const name = normalizeText(nameInput.value);
    const target = parsePositiveAmount(targetInput.value);
    const deadline = deadlineInput ? deadlineInput.value : "";

    if (!name || target == null || (deadline && !isRealDate(deadline))) return;

    const { savingsGoals: goalsCol } = userCollections(ctx.uid);
    saveInBackground(setDoc(doc(goalsCol), { name, target, deadline, contributions: [], createdAt: serverTimestamp() }));

    nameInput.value = "";
    targetInput.value = "";
    if (deadlineInput) deadlineInput.value = "";
  }

  async function deleteSavingsGoal(goalId) {
    const { savingsGoals: goalsCol } = userCollections(ctx.uid);
    const deleted = await deleteWithUndo({
      ref: doc(goalsCol, goalId),
      find: () => ctx.savingsGoals.find((g) => g.id === goalId),
      question: t("Delete this goal and its deposit history?"),
      done: t("Goal deleted. Undo?"),
    });
    if (deleted && formOpenId === goalId) cancelContribute();
  }

  // Sign-out: nothing typed or opened here is left for the next account.
  function reset() {
    historyOpen.clear();
    historyError = null;
    cancelContribute();
  }

  return {
    renderSavingsGoals, addSavingsGoal, deleteSavingsGoal,
    openContribute, cancelContribute, toggleHistory, captureDraft, submitContribution, deleteContribution, reset,
  };
}

// ── Pure helpers (unit tested) ──────────────────────────────────────────────
// A goal document carries `contributions: [{ id, amount, kind, dateISO, note, createdAtISO }]`
// where kind is "deposit" or "withdraw". Progress is derived from that list.

function contributionsOf(goal) {
  return Array.isArray(goal?.contributions) ? goal.contributions : [];
}

function signedAmount(c) {
  const amt = Number(c?.amount) || 0;
  return c?.kind === "withdraw" ? -amt : amt;
}

// Deposits minus withdrawals. Below 0 when more was withdrawn than put in (entries from
// two devices, or an import); shown as it is, so later deposits visibly fill the hole.
export function goalSaved(goal) {
  const total = contributionsOf(goal).reduce((sum, c) => sum + signedAmount(c), 0);
  // Round to cents: 10.10 + 10.20 + 9.70 adds up to 29.999999999999996.
  return Math.round(total * 100) / 100 || 0;
}

export function goalProgress(goal) {
  const saved = goalSaved(goal);
  const target = Number(goal?.target) || 0;
  const pct = target > 0 ? Math.max(0, Math.min(100, (saved / target) * 100)) : 0;
  return { saved, target, pct, isDone: target > 0 && saved >= target };
}

// "100.0%" only once the target is reached: RM4998 of RM5000 is 99.9%, not 100.0%.
export function percentLabel({ pct, isDone }) {
  return `${(!isDone && pct >= 99.95 ? 99.9 : pct).toFixed(1)}%`;
}

function isoToDate(iso) {
  return new Date(iso + "T00:00:00");
}

// Calendar months from today until the deadline; a partial month counts as one.
function monthsUntil(todayISO, deadlineISO) {
  const a = isoToDate(todayISO);
  const b = isoToDate(deadlineISO);
  if (b <= a) return 0;
  let whole = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) whole -= 1;
  // Same day `whole` months later, or that month's last day (Oct 31 + 1 → Nov 30,
  // not Dec 1, which would make Oct 31 → Dec 1 count as a single month).
  const anchor = new Date(a.getFullYear(), a.getMonth() + whole, 1);
  anchor.setDate(Math.min(a.getDate(), new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate()));
  return whole + (b > anchor ? 1 : 0);
}

// Amount to put aside each month to reach the target by the deadline.
// null without a deadline, 0 once reached, the whole remainder if overdue.
export function monthlyNeeded(goal, todayISO) {
  if (!goal?.deadline) return null;
  const { saved, target } = goalProgress(goal);
  const remaining = target - saved;
  if (remaining <= 0) return 0;
  const months = Math.max(1, monthsUntil(todayISO, goal.deadline));
  return remaining / months;
}

export function sortedContributions(list) {
  return (Array.isArray(list) ? list.slice() : []).sort((a, b) => {
    if (a.dateISO !== b.dateISO) return a.dateISO < b.dateISO ? 1 : -1;
    const ca = a.createdAtISO || "";
    const cb = b.createdAtISO || "";
    return ca < cb ? 1 : ca > cb ? -1 : 0;
  });
}

// Returns an error message, or null when the entry can be saved.
export function validateContribution(goal, { amount, kind }, money = (n) => String(n)) {
  if (amount == null || !(amount > 0)) return t("Enter an amount greater than 0.");
  if (kind === "withdraw") {
    const saved = Math.max(0, goalSaved(goal));
    if (amount > saved) return t("You can only withdraw up to {amount}.", { amount: money(saved) });
  }
  return null;
}

function contributionFormHtml(goal, state, { escapeHtml }, todayISO) {
  const draft = state.draft || {};
  const kind = draft.kind === "withdraw" ? "withdraw" : "deposit";
  const dateISO = draft.dateISO || todayISO;
  const error = state.error ? `<div class="goal-form-error">${escapeHtml(state.error)}</div>` : "";
  return `<form class="goal-contrib-form" data-goal-id="${escapeHtml(goal.id)}" autocomplete="off">
    <div class="goal-contrib-hint muted small">${t("Deposit adds money to this goal. Withdraw takes money out. This does not change your records or budgets.")}</div>
    <div class="goal-contrib-fields">
      <label class="field inline-sm">
        <span>${t("Type")}</span>
        <select name="kind">
          <option value="deposit"${kind === "deposit" ? " selected" : ""}>${t("Deposit")}</option>
          <option value="withdraw"${kind === "withdraw" ? " selected" : ""}>${t("Withdraw")}</option>
        </select>
      </label>
      <label class="field inline-sm">
        <span>${t("Amount")}</span>
        <input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00" required value="${escapeHtml(draft.amount ?? "")}" />
      </label>
      <label class="field inline-sm">
        <span>${t("Date")}</span>
        <input name="dateISO" type="date" min="1900-01-01" max="2100-12-31" required value="${escapeHtml(dateISO)}" />
      </label>
      <label class="field inline-sm">
        <span>${t("Note")}</span>
        <input name="note" type="text" maxlength="60" placeholder="${t("Optional, e.g. bonus")}" value="${escapeHtml(draft.note ?? "")}" />
      </label>
    </div>
    <div class="goal-contrib-actions">
      <button class="btn btn-small" type="submit">${t("Save")}</button>
      <button class="btn btn-secondary btn-small" type="button" data-action="cancel-contribute" data-id="${escapeHtml(goal.id)}">${t("Cancel")}</button>
    </div>
    ${error}
  </form>`;
}

function historyHtml(goal, error, { money, escapeHtml }) {
  const list = sortedContributions(goal.contributions);
  if (list.length === 0) return `<div class="goal-history muted small">${t('No deposits yet. Tap "Add money" to put money into this goal.')}</div>`;
  const rows = list.map((c) => {
    const isWithdraw = c.kind === "withdraw";
    const cls = isWithdraw ? "expense" : "revenue";
    const sign = isWithdraw ? "-" : "+";
    const note = c.note ? ` · ${escapeHtml(c.note)}` : "";
    return `<div class="goal-history-item">
      <span class="goal-history-meta">${escapeHtml(c.dateISO || "")} · ${t(c.kind === "withdraw" ? "Withdraw" : "Deposit")}${note}</span>
      <span class="goal-history-amount ${cls}">${sign}${money(c.amount || 0)}</span>
      <button class="btn btn-danger btn-small" type="button" data-action="delete-contribution" data-goal-id="${escapeHtml(goal.id)}" data-id="${escapeHtml(c.id)}" title="${t("Remove this entry from the goal")}">${t("Remove")}</button>
    </div>`;
  }).join("");
  const problem = error ? `<div class="goal-form-error" role="alert">${escapeHtml(error)}</div>` : "";
  return `<div class="goal-history"><div class="goal-history-title">${t("Deposit history")}</div>${problem}${rows}</div>`;
}

// What it takes to reach the target by the deadline, or what is left once it's here.
function planText(goal, today, money) {
  const needed = monthlyNeeded(goal, today);
  if (needed == null || needed <= 0) return "";
  const { saved, target } = goalProgress(goal);
  if (goal.deadline < today) return t("The deadline has passed — {amount} still to go.", { amount: money(target - saved) });
  if (goal.deadline === today) return t("Due today — {amount} still to go.", { amount: money(target - saved) });
  const months = Math.max(1, monthsUntil(today, goal.deadline));
  return t("Save {amount} per month to reach it by the deadline ({months} left).", { amount: money(needed), months: months === 1 ? t("1 month") : t("{n} months", { n: months }) });
}

// One goal card. `state` = { formOpen, historyOpen, error, draft, historyError } for this goal.
export function goalCardHtml(goal, state = {}, helpers, todayISO) {
  const { money, escapeHtml, icon } = helpers;
  const progress = goalProgress(goal);
  const { saved, target, pct, isDone } = progress;
  const count = contributionsOf(goal).length;
  const deadline = goal.deadline ? t("Due: {date}", { date: escapeHtml(goal.deadline) }) : t("No deadline");

  const plan = planText(goal, todayISO, money);
  const planLine = plan ? `<div class="goal-plan muted small">${escapeHtml(plan)}</div>` : "";
  const doneTag = isDone ? `<span class="goal-done-tag">${icon("check", "icon-sm")} ${t("Reached")}</span>` : "";

  return `<div class="goal-card" data-goal-id="${escapeHtml(goal.id)}">
    <div class="goal-card-header">
      <h4>${icon("target", "icon-sm")} ${escapeHtml(goal.name || t("Untitled"))} ${doneTag}</h4>
      <span class="goal-deadline">${deadline}</span>
    </div>
    <div class="goal-progress-bar">
      <div class="goal-progress-fill ${isDone ? "done" : ""}" style="width:${pct}%"></div>
    </div>
    <div class="goal-stats">
      <span>${t("Saved {saved} of {target}", { saved: money(saved), target: money(target) })}</span>
      <span class="goal-pct">${percentLabel(progress)}</span>
    </div>
    ${planLine}
    <div class="goal-actions">
      <button class="btn btn-small" type="button" data-action="open-contribute" data-id="${escapeHtml(goal.id)}" title="${t("Record a deposit or withdrawal for this goal")}">${icon("plus", "icon-sm")} ${t("Add money")}</button>
      <button class="btn btn-secondary btn-small" type="button" data-action="toggle-history" data-id="${escapeHtml(goal.id)}" aria-expanded="${state.historyOpen ? "true" : "false"}" title="${t("Show every deposit and withdrawal")}">${t("History ({n})", { n: count })}</button>
      <button class="btn btn-danger btn-small" type="button" data-action="delete-goal" data-id="${escapeHtml(goal.id)}" title="${t("Delete this goal and its history")}">${t("Delete goal")}</button>
    </div>
    ${state.formOpen ? contributionFormHtml(goal, state, helpers, todayISO) : ""}
    ${state.historyOpen ? historyHtml(goal, state.historyError, helpers) : ""}
  </div>`;
}
