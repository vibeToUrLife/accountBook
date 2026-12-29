// Upcoming feature module. Gathers everything that is about to fall due
// (subscription renewals, debt due dates, recurring rules) into one sorted
// list for the dashboard. `computeUpcoming` is pure so it can be unit tested.
import { t, locale } from "../i18n.js?v=15"; // query must match app.js so both share one module instance
import { addDays, dateFromISO, dateObjToISO, daysBetween } from "../../utils.js?v=15";
import { alreadyRecorded, monthAfter, occurrenceDate } from "./recurring.js?v=15";
import { isOpen, leftOf } from "./debts.js?v=15";

// The next date a rule falls on that isn't recorded yet: this month's, or next month's
// once that has passed or is done (see recurring.js).
function nextRecurringDate(rule, today, transactions, rules) {
  const monthKey = today.slice(0, 7);
  const dateISO = occurrenceDate(rule, monthKey);
  const done = rule.lastPostedMonth >= monthKey || alreadyRecorded(rule, { monthKey, dateISO }, transactions, rules);
  return dateISO < today || done ? occurrenceDate(rule, monthAfter(monthKey)) : dateISO;
}

export function computeUpcoming({ subscriptions = [], debts = [], recurringRules = [], transactions = [], today, horizonDays = 14 }) {
  const horizonEnd = dateObjToISO(addDays(dateFromISO(today), horizonDays));
  const items = [];

  for (const s of subscriptions) {
    if (s.status === "cancelled") continue;
    if (!s.nextRenewal || s.nextRenewal > horizonEnd) continue;
    items.push({
      kind: "subscription",
      id: s.id,
      label: s.name || "Subscription",
      dateISO: s.nextRenewal,
      amount: s.amount || 0,
      direction: "out",
      overdue: s.nextRenewal < today,
      view: "subscriptions",
    });
  }

  for (const d of debts) {
    if (!isOpen(d)) continue;
    if (!d.dueDate || d.dueDate > horizonEnd) continue;
    items.push({
      kind: "debt",
      id: d.id,
      label: d.person || "Debt",
      dateISO: d.dueDate,
      amount: leftOf(d),
      direction: d.direction === "owed_to_me" ? "in" : "out",
      overdue: d.dueDate < today,
      view: "debts",
    });
  }

  for (const r of recurringRules) {
    const dateISO = nextRecurringDate(r, today, transactions, recurringRules);
    if (dateISO > horizonEnd) continue;
    items.push({
      kind: "recurring",
      id: r.id,
      label: r.note || r.categoryName || "Recurring",
      dateISO,
      amount: r.amount || 0,
      direction: r.type === "revenue" ? "in" : "out",
      overdue: false,
      view: "recurring",
    });
  }

  for (const item of items) item.daysFromToday = daysBetween(today, item.dateISO);

  items.sort((a, b) => (a.dateISO < b.dateISO ? -1 : a.dateISO > b.dateISO ? 1 : a.label.localeCompare(b.label)));

  const totalToPay = items.filter((i) => i.direction === "out").reduce((sum, i) => sum + i.amount, 0);
  const totalToReceive = items.filter((i) => i.direction === "in").reduce((sum, i) => sum + i.amount, 0);
  return { items, totalToPay, totalToReceive, horizonDays };
}

// Plain-language description of what kind of item a row is, and which way the money goes.
function kindLabel({ kind, direction }) {
  if (kind === "subscription") return t("Subscription renewal");
  if (kind === "debt") return direction === "in" ? t("Owes you") : t("You owe");
  return direction === "in" ? t("Recurring income") : t("Recurring bill");
}

function relativeDayText(days) {
  if (days === 0) return t("Today");
  if (days === 1) return t("Tomorrow");
  if (days === -1) return t("1 day overdue");
  if (days < 0) return t("{n} days overdue", { n: -days });
  return t("in {n} days", { n: days });
}

// Renders the dashboard "Upcoming" section from a computeUpcoming() result.
// Pure: DOM-free so it can be unit tested; helpers come from the core.
export function upcomingHtml(result, { money, escapeHtml, icon }) {
  const { items, totalToPay, totalToReceive, horizonDays = 14 } = result;
  if (items.length === 0) {
    return `<div class="muted small upcoming-sums">${icon("check", "icon-sm")} ${t("Nothing due in the next {n} days.", { n: horizonDays })}</div>`;
  }
  const sums = [
    totalToPay && `<span>${t("To pay")} <b>${money(totalToPay)}</b></span>`,
    totalToReceive && `<span>${t("To receive")} <b class="val-positive">${money(totalToReceive)}</b></span>`,
  ].filter(Boolean);

  const rows = items.map((item) => {
    const isIn = item.direction === "in";
    const date = dateFromISO(item.dateISO).toLocaleDateString(locale(), { month: "short", day: "numeric" });
    return `<button type="button" class="rec${item.overdue ? " overdue" : ""}" data-action="open-upcoming" data-view="${escapeHtml(item.view)}" data-id="${escapeHtml(item.id)}">
      <span class="rec-text"><b>${escapeHtml(item.label)}</b> <span class="rec-note">${escapeHtml(kindLabel(item))}</span></span>
      <span class="rec-side"><span class="rec-amount${isIn ? " val-positive" : ""}">${isIn ? "+" : "-"}${money(item.amount)}</span><span class="rec-date">${escapeHtml(date)} · ${escapeHtml(relativeDayText(item.daysFromToday))}</span></span>
    </button>`;
  }).join("");

  return `<div class="small upcoming-sums">${sums.join("")}</div>${rows}`;
}

// DOM wrapper used by the dashboard. Reads live state from the shared ctx.
export function createUpcoming(ctx) {
  const { money, escapeHtml, icon, todayISO, categoryLabel } = ctx;

  function renderUpcoming() {
    const container = document.getElementById("dashUpcoming");
    if (!container) return;
    const result = computeUpcoming({
      subscriptions: ctx.subscriptions,
      debts: ctx.debts,
      recurringRules: ctx.recurringRules.map((r) => ({ ...r, categoryName: categoryLabel(r) })),
      transactions: ctx.transactions,
      today: todayISO(),
    });
    container.innerHTML = result.items.length || ["subscriptions", "debts", "recurring"].every(ctx.arrived)
      ? upcomingHtml(result, { money, escapeHtml, icon })
      : `<div class="muted small upcoming-sums">${t("Loading…")}</div>`;
  }

  return { renderUpcoming };
}
