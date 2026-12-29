// Categories and their budgets: the Budget page (what is left to spend, of all budgets and of
// each), the window with a budget's records, and the one to add or change a category.
import { t, locale, setText, monthName } from "../i18n.js?v=13"; // query must match app.js so both share one module instance
import { currentMonthValue, dateFromISO, daysBetween, debounce, monthlyBudgetFor, perDay, percentOf, roundMoney, todayISO } from "../../utils.js?v=15";
import { periodOf, recordsIn, sumUp } from "../totals.js?v=6";
import { searcher } from "./record-list.js?v=2";

const UNITS = ["month", "year", "lifetime"];

/**
 * The month a month field holds, or this month. (Where a browser has no month picker, the
 * field is plain text and holds whatever was typed.)
 */
export const monthIn = (field) => (/^(19|20)\d\d-(0[1-9]|1[0-2])$/.test(field.value) ? field.value : currentMonthValue());

/** The month before (`by` -1) or after the one in a month field. */
export function stepMonth(field, by) {
  const [year, month] = monthIn(field).split("-").map(Number);
  field.value = currentMonthValue(new Date(year, month - 1 + by, 1));
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

export function createBudgets(ctx, { recordList }) {
  const { money, escapeHtml, normalizeText, addItem, saveInBackground, deleteWithUndo, userCollections, firestore } = ctx;
  const { doc, updateDoc, serverTimestamp } = firestore;
  const byId = (id) => document.getElementById(id);
  const monthField = byId("budgetMonth");
  const form = { window: byId("categoryModal"), form: byId("categoryForm"), name: byId("categoryName"), budget: byId("categoryBudget"), period: byId("categoryPeriod"), hint: byId("categoryBudgetHint"), remove: byId("deleteCategoryBtn") };
  const open = { window: byId("budgetRecordsModal"), search: byId("budgetRecordsSearch"), date: byId("budgetRecordsDateFilter"), list: recordList(byId("budgetRecordsList"), { alike: true }) };
  let editing = null; // the id of the category in the form; null for a new one
  let asOpened = null; // what the form said then: { name, budget, period }
  let onAdded = null; // told the id of the category the form adds
  let openId = ""; // the category whose records are shown

  // ── Where a budget stands ─────────────────────────────────────────────────

  /** The month chosen on the Budget page, as the date budgets are looked at from. */
  const chosenDate = () => dateFromISO(`${monthIn(monthField)}-01`);

  /**
   * The first month a monthly budget applies to, as a "YYYY-MM" string. Derived
   * from the earliest key in `monthlyBudgets`, i.e. the month the budget was
   * first set. Months before this predate the budget. Returns null for legacy
   * categories with no per-month map (they apply to every month, as before).
   */
  function firstMonth(category) {
    const map = category?.monthlyBudgets;
    if (!map || typeof map !== "object") return null;
    const months = Object.keys(map).filter((k) => /^\d{4}-\d{2}$/.test(k));
    if (!months.length) return null;
    return months.reduce((earliest, m) => (m < earliest ? m : earliest));
  }

  /**
   * Whether a category's budget applies in the month of `date`. A monthly budget applies from
   * the month it was first set, so one added this month doesn't show up in earlier months.
   * Yearly and lifetime budgets always apply.
   */
  function isActive(category, date) {
    const start = firstMonth(category);
    return !start || (category.budgetPeriod || "month") !== "month" || currentMonthValue(date) >= start;
  }

  /**
   * A category's budget in the month of `date`. Monthly categories carry an amount per month
   * in `monthlyBudgets` (keyed "YYYY-MM"). A month without its own uses the latest earlier
   * month's, so changing October changes October onward but never September; before its first
   * month there is no budget (0). Categories saved without amounts per month, and yearly and
   * lifetime budgets, use the base `budget`.
   */
  function amountFor(category, date) {
    const base = Number(category.budget) || 0;
    if ((category.budgetPeriod || "month") !== "month") return base;
    if (!isActive(category, date)) return 0;
    return monthlyBudgetFor(category.monthlyBudgets, currentMonthValue(date)) ?? base;
  }

  /**
   * Where a category's budget stands in the period that `date` is in: that month, that year
   * or all time (no `period`). Income in the category (a refund, or money for it) adds to what
   * is left, so `used` can be below zero.
   */
  function budgetStatus(category, date) {
    const unit = category.budgetPeriod || "month";
    const period = unit === "lifetime" ? null : periodOf(unit, date);
    const records = recordsIn(period, ctx.transactions.filter((tx) => tx.categoryId === category.id));
    const { expense: spent, revenue: income, net } = sumUp(records);
    const budget = amountFor(category, date);
    return { category, unit, period, records, spent, income, ...howMuch(budget, 0 - net) };
  }

  const howMuch = (budget, used) => ({ budget, used, pct: percentOf(Math.max(0, used), budget), left: roundMoney(budget - used) });

  /** Every budget, as it stands now: this month's, this year's, or the lifetime one. */
  const currentBudgets = () => ctx.categories.map((c) => budgetStatus(c, new Date())).filter((b) => b.budget > 0);

  /** The monthly budgets among `budgets`, added up; null when there are none. */
  function monthTotal(budgets) {
    const monthly = budgets.filter((b) => b.unit === "month" && b.budget > 0);
    if (!monthly.length) return null;
    const add = (key) => roundMoney(monthly.reduce((sum, b) => sum + b[key], 0));
    return howMuch(add("budget"), add("used"));
  }

  const periodName = (unit) => (unit === "month" ? t("Monthly") : unit === "year" ? t("Yearly") : t("Lifetime"));

  /** The category's name, with the period unless that is the month, as elsewhere on the Dashboard. */
  const budgetName = ({ category, unit }) => (unit === "month" ? category.name : `${category.name} · ${periodName(unit)}`);

  /** "Over by RM5.00", "Fully used" or "85% used" with the CSS class that goes with it; no text below 80%. */
  function budgetLevel({ budget, used, pct }) {
    if (pct > 100) return { level: "over", text: t("Over by {amount}", { amount: money(used - budget) }) };
    if (pct >= 100) return { level: "full", text: t("Fully used") };
    if (pct >= 80) return { level: "warn", text: t("{pct}% used", { pct: Math.floor(pct) }) };
    return { level: "ok", text: "" };
  }

  // ── The page ──────────────────────────────────────────────────────────────

  // Rounded away from 100: "100%" means exactly used up.
  const percentText = (pct) => `${pct < 100 ? Math.floor(pct) : Math.ceil(pct)}%`;
  const bar = (pct, level) => `<span class="budget-bar ${level}"><i style="width:${Math.min(100, pct)}%"></i></span>`;
  const usedText = ({ budget, used }) => `${used < 0 ? `+${money(-used)}` : money(used)} / ${money(budget)}`; // with a plus: more came in than was spent
  const line = (left, right, cls = "") => `<span class="budget-line ${cls}"><span>${left}</span><span>${right}</span></span>`;

  /** What is left of a budget, and how much of it is used. */
  function standing(status) {
    const { pct } = status;
    const { level, text } = budgetLevel(status);
    const left = pct >= 100 ? text : t("{amount} left", { amount: money(status.left) });
    return { level, left, bar: bar(pct, level), used: usedText(status), percent: percentText(pct) };
  }

  function rowHtml(status) {
    const { category, spent, income, budget } = status;
    const name = `<b class="budget-name">${escapeHtml(category.name)}</b>`;
    if (!(budget > 0)) {
      const sums = [income && `<span class="val-positive">+${money(income)}</span>`, (spent || !income) && `<span>${spent ? "-" : ""}${money(spent)}</span>`].filter(Boolean);
      return `<button type="button" class="budget-row" data-category-id="${escapeHtml(category.id)}">${line(name, `<span class="budget-sums">${sums.join(" ")}</span>`)}</button>`;
    }
    const at = standing(status);
    return `<button type="button" class="budget-row budget-${at.level}" data-category-id="${escapeHtml(category.id)}">
      ${line(name, `<span class="budget-left">${at.left}</span>`)}
      ${at.bar}
      ${line(at.used, at.percent, "muted small")}
    </button>`;
  }

  /** What is left of the monthly budgets, all together. `budgets`: every one there is, also those for a year. */
  function totalHtml(total, date, budgets) {
    const month = periodOf("month", date);
    const today = todayISO();
    const over = total.left < 0;
    const isPast = today > month.to;
    const name = monthName(date);
    const notes = [];
    if (today >= month.from && !isPast && total.left > 0) {
      const days = daysBetween(today, month.to) + 1;
      notes.push(days === 1 ? t("It's the last day of the month.") : t("That is {amount} a day for the {n} days left.", { amount: money(perDay(total.left, days)), n: days }));
    }
    const have = new Set(budgets.filter((b) => b.budget > 0).map((b) => b.category.id));
    const { revenue } = sumUp(recordsIn(month, ctx.transactions).filter((tx) => !have.has(tx.categoryId))); // the rest adds to what is left there
    const free = roundMoney(revenue - total.budget);
    if (revenue > 0 && free) {
      notes.push(free < 0 ? t("Your monthly budgets are {amount} more than the month's income.", { amount: money(-free) })
        : t("{amount} of the month's income isn't in any budget.", { amount: money(free) }));
    }
    const { level } = budgetLevel(total);
    return `<div class="budget-total">
      <span class="muted small">${over ? t("Over budget in {month}", { month: name }) : isPast ? t("Left over in {month}", { month: name }) : t("Left to spend in {month}", { month: name })}</span>
      <strong class="hero-amount${over ? " val-negative" : ""}">${money(Math.abs(total.left))}</strong>
      ${bar(total.pct, level)}
      ${line(usedText(total), percentText(total.pct), "muted small")}
      ${notes.map((note) => `<span class="small budget-note">${note}</span>`).join("")}
    </div>`;
  }

  function render() {
    const date = chosenDate();
    const budgets = ctx.categories.map((c) => budgetStatus(c, date)).filter((b) => isActive(b.category, date) || b.records.length);
    const total = monthTotal(budgets);
    byId("budgetSummary").innerHTML = total ? totalHtml(total, date, budgets) : "";

    const groups = [
      [t("Monthly"), budgets.filter((b) => b.unit === "month" && b.budget > 0)],
      [t("Yearly"), budgets.filter((b) => b.unit === "year" && b.budget > 0)],
      [t("Lifetime"), budgets.filter((b) => b.unit === "lifetime" && b.budget > 0)],
      [t("No limit"), budgets.filter((b) => !(b.budget > 0))],
    ].filter(([, list]) => list.length);
    byId("budgetList").innerHTML = groups.map(([name, list]) => `<section class="budget-group">
        ${groups.length > 1 ? `<h3 class="rec-day-head"><span>${name}</span></h3>` : ""}
        <div class="rec-group">${list.map(rowHtml).join("")}</div>
      </section>`).join("")
      || `<div class="muted rec-none">${ctx.categories.length ? t("No budgets for this month yet.") : ctx.noneText("categories", t("No categories yet. Add the first one, for example Food."))}</div>`;
  }

  // ── A budget's records ────────────────────────────────────────────────────

  function renderRecords({ anew = false } = {}) {
    if (!openId) return;
    const category = ctx.categories.find((c) => c.id === openId);
    if (!category) return closeRecords();

    const status = budgetStatus(category, chosenDate());
    const { unit, period, records, spent, income, budget } = status;
    byId("budgetRecordsTitle").textContent = category.name;
    byId("budgetRecordsMeta").textContent = [
      periodName(unit),
      period ? `${period.from} → ${period.to}` : t("All records"),
      records.length === 1 ? t("1 record") : t("{n} records", { n: records.length }),
    ].join(" · ");
    const at = standing(status);
    const sums = [t("spent {amount}", { amount: money(spent) }), income && t("income {amount}", { amount: money(income) })].filter(Boolean).join(" · ");
    byId("budgetRecordsSummary").innerHTML = budget > 0
      ? `<div class="budget-row budget-${at.level}">${line(`<b class="budget-left">${at.left}</b>`, at.percent)}${at.bar}${line(at.used, income ? sums : "", "muted small")}</div>`
      : `<div class="muted small">${sums}</div>`;

    const term = open.search.value.trim();
    const isFound = searcher(term, ctx.currencySymbol);
    const day = open.date.value;
    byId("budgetRecordsClearDate").hidden = !day;
    byId("budgetRecordsDay").textContent = day ? dateFromISO(day).toLocaleDateString(locale(), { month: "short", day: "numeric" }) : "";
    const found = records.filter((tx) => (!day || tx.dateISO === day) && isFound(tx, tx.dateISO));
    found.sort((a, b) => (a.dateISO < b.dateISO ? 1 : a.dateISO > b.dateISO ? -1 : 0));
    open.list.show(found, { anew, none: term || day ? t("No matching records.") : t("No records in this budget range yet.") });
  }

  /** Opens a budget's records of the month chosen on the page, or `now`: of this month. */
  function openRecords(id, { now = false } = {}) {
    if (!ctx.categories.some((c) => c.id === id)) return;
    if (now) monthField.value = currentMonthValue();
    openId = id;
    open.search.value = open.date.value = "";
    open.window.hidden = false;
    renderRecords({ anew: true });
    open.window.querySelector(".edit-modal").scrollTop = 0;
  }

  function closeRecords() {
    open.window.hidden = true;
    openId = "";
  }

  /** Draws the open window again. A category deleted on another device closes its own. */
  function renderWindows() {
    if (editing && !ctx.categories.some((c) => c.id === editing)) closeForm();
    renderRecords();
  }

  // ── The form ──────────────────────────────────────────────────────────────

  /**
   * Opens the form for the category `id`, or for a new one. `added` is told the new one's id:
   * it is for a record then, so its budget starts this month.
   */
  function openForm(id = null, added = null) {
    const category = ctx.categories.find((c) => c.id === id);
    if (id && !category) return;
    if (added) monthField.value = currentMonthValue();
    editing = category ? id : null;
    onAdded = added;
    form.form.reset();
    if (category) {
      form.name.value = category.name || "";
      form.period.value = category.budgetPeriod || "month";
      fillAmount(category);
      asOpened = { name: form.name.value, budget: form.budget.value, period: form.period.value };
    }
    form.remove.hidden = !category;
    setText(byId("categoryModalTitle"), () => (editing ? t("Edit category") : t("Add category")));
    renderHint();
    form.window.hidden = false;
    // On a touch screen the keyboard would open over the form.
    if (!category || !matchMedia("(pointer: coarse)").matches) form.name.focus();
  }

  function closeForm() {
    form.window.hidden = true;
    form.form.reset(); // so that Enter pressed twice doesn't add the category twice
    editing = null;
    onAdded = null;
  }

  const fillAmount = (category) => { form.budget.value = String(amountFor(category, chosenDate())); };

  /** Shows which month or period the amount in the form applies to. */
  function renderHint() {
    const unit = form.period.value;
    form.hint.textContent =
      unit === "month" ? t("From {month} on. To set another month's amount, choose that month on the Budget page first.", { month: monthIn(monthField) })
      : unit === "year" ? t("Yearly budget applies to the whole year.")
      : t("Lifetime budget applies across all records.");
  }

  /** Adds the category in the form, or saves the change to it. */
  function saveForm() {
    const name = normalizeText(form.name.value);
    const budget = roundMoney(form.budget.value); // left empty: no limit
    const budgetPeriod = form.period.value;
    if (!name || !(budget >= 0) || !UNITS.includes(budgetPeriod)) return;
    const { categories } = userCollections(ctx.uid);
    const month = monthIn(monthField);

    if (!editing) {
      // Monthly budgets are kept per month, so that history stays: the amount applies from
      // the month chosen on the page.
      const ref = addItem(categories, { name, budget, budgetPeriod, ...(budgetPeriod === "month" ? { monthlyBudgets: { [month]: budget } } : {}) });
      onAdded?.(ref.id);
      return closeForm();
    }

    // Only what was changed: the other may have been changed on another phone meanwhile.
    const patch = {};
    if (name !== normalizeText(asOpened.name)) patch.name = name;
    const newBudget = budgetPeriod !== asOpened.period || budget !== roundMoney(asOpened.budget);
    if (newBudget) Object.assign(patch, { budget, budgetPeriod });
    // Store the amount as this month's entry: other months keep theirs, and later months
    // without their own entry carry this one forward (see amountFor). The base `budget` only
    // changes when the category wasn't monthly before, so earlier months stay as they were.
    if (newBudget && budgetPeriod === "month") {
      patch[`monthlyBudgets.${month}`] = budget;
      const before = ctx.categories.find((c) => c.id === editing);
      if (before && (before.budgetPeriod || "month") === "month") {
        delete patch.budget;
        // Saved before per-month budgets existed: keep the old amount for the
        // months between its creation and this one.
        const createdMonth = before.createdAt?.toDate ? currentMonthValue(before.createdAt.toDate()) : null;
        if (firstMonth(before) === null && createdMonth && createdMonth < month) {
          patch[`monthlyBudgets.${createdMonth}`] = Number(before.budget) || 0;
        }
      }
    }
    // An update, unlike a set, can't bring back a category deleted on another device.
    if (Object.keys(patch).length) saveInBackground(updateDoc(doc(categories, editing), { ...patch, updatedAt: serverTimestamp() }));
    closeForm();
  }

  // Deletes the category only: its records stay, under its name.
  function deleteCategory(id) {
    const users = [...ctx.recurringRules, ...ctx.subscriptions.filter((s) => s.status !== "cancelled")]
      .filter((x) => x.categoryId === id)
      .map((x) => x.name || x.note || money(x.amount));
    const question = users.length
      ? t("Delete this category? {items} still use it: they will keep adding records under its name, but no budget will count them.", { items: users.slice(0, 3).join(", ") + (users.length > 3 ? "…" : "") })
      : t("Delete this category? (Transactions in this category are not deleted.)");
    return deleteWithUndo({
      ref: doc(userCollections(ctx.uid).categories, id),
      find: () => ctx.categories.find((c) => c.id === id),
      question,
      done: t("Category deleted. Undo?"),
      onDelete: () => { if (editing === id) closeForm(); },
    });
  }

  /**
   * Before the days move on (see catchUpWithDay in app.js): whether the open form still has
   * the amount of the month so far. If so, the returned function puts in the new month's.
   */
  function beforeNewDay() {
    const category = ctx.categories.find((c) => c.id === editing);
    const untouched = category && form.period.value === "month" && form.budget.value === String(amountFor(category, chosenDate()));
    return () => {
      if (untouched) {
        fillAmount(category);
        asOpened.budget = form.budget.value;
      }
      renderHint();
    };
  }

  function wire() {
    byId("budgetList").addEventListener("click", (e) => {
      const row = e.target.closest("[data-category-id]");
      if (row) openRecords(row.dataset.categoryId);
    });
    byId("budgetPrevMonth").addEventListener("click", () => stepMonth(monthField, -1));
    byId("budgetNextMonth").addEventListener("click", () => stepMonth(monthField, 1));
    monthField.addEventListener("change", () => ctx.notUnderFinger(render));

    const search = () => ctx.notUnderFinger(() => renderRecords({ anew: true }));
    open.search.addEventListener("input", debounce(search, 200));
    open.date.addEventListener("change", search);
    byId("budgetRecordsClearDate").addEventListener("click", () => {
      open.date.value = "";
      renderRecords({ anew: true });
    });
    byId("editCategoryBtn").addEventListener("click", () => openForm(openId));

    byId("addCategoryBtn").addEventListener("click", () => openForm());
    form.period.addEventListener("change", renderHint);
    form.form.addEventListener("submit", (e) => {
      e.preventDefault();
      saveForm();
    });
    form.remove.addEventListener("click", () => { if (editing) deleteCategory(editing); });
  }

  return {
    budgetStatus, currentBudgets, monthTotal, budgetName, budgetLevel, standing,
    render, renderWindows, renderHint, openRecords, closeRecords, openForm, closeForm, beforeNewDay, wire,
  };
}
