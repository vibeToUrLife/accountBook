// The Dashboard: this month in one card, then what needs attention, what falls due soon and
// the latest records. Looking back is what the Statistics page is for.
import { t, monthName } from "../i18n.js?v=13"; // query must match app.js so both share one module instance
import { dateObjToISO, daysBetween } from "../../utils.js?v=14";
import { forecastMonth, periodOf, recordsIn, sumUp } from "../totals.js?v=5";

const LEVEL_ICONS = { warn: "zap", full: "check", over: "warn" };
const LATEST = 6;

export function createOverview(ctx, { budgets, wallets, recordRow, renderUpcoming }) {
  const { money, icon, escapeHtml } = ctx;
  const byId = (id) => document.getElementById(id);

  /** What the month has cost and brought in, and what is left of its budgets. */
  function monthHtml(now) {
    const month = periodOf("month", now);
    const { expense, revenue, net } = sumUp(recordsIn(month, ctx.transactions));
    const total = budgets.monthTotal(budgets.currentBudgets());
    let left = "";
    if (total) {
      const days = daysBetween(dateObjToISO(now), month.to) + 1;
      const { level, bar } = budgets.standing(total);
      const text = total.left < 0 ? t("Over budget by {amount}", { amount: money(-total.left) }) : t("{amount} left in your budgets", { amount: money(total.left) });
      const daily = total.left > 0 && days > 1 ? t("{amount} a day", { amount: money(Math.floor((total.left / days) * 100) / 100) }) : "";
      left = `<button type="button" class="budget-row budget-${level}" data-open-view="budget">
        <span class="budget-line"><span class="budget-left">${text}</span><span class="muted small">${daily}</span></span>${bar}
      </button>`;
    }
    return `<div class="month-card">
      <span class="muted small">${t("Spent in {month}", { month: monthName(now) })}</span>
      <strong class="hero-amount" id="dashExpense">${money(expense)}</strong>
      <div class="month-sums">
        <span><span class="muted small">${t("Income")}</span><b class="val-positive" id="dashRevenue">${money(revenue)}</b></span>
        <span><span class="muted small">${t("Net")}</span><b id="dashNet"${net < 0 ? ' class="val-negative"' : ""}>${money(net)}</b></span>
      </div>
      ${left}
    </div>`;
  }

  /** Budgets that are nearly used up or over, then the monthly ones that are heading there. */
  function alertsHtml(now) {
    const current = budgets.currentBudgets();
    const rows = current.filter((b) => b.pct >= 80).map((b) => {
      const { level, text } = budgets.budgetLevel(b);
      return { id: b.category.id, level, iconName: LEVEL_ICONS[level], name: budgets.budgetName(b), text, detail: `${money(b.used)} / ${money(b.budget)}` };
    });
    for (const b of current) {
      if (b.unit !== "month" || b.pct >= 100) continue;
      const totals = forecastMonth(b.records, dateObjToISO(now));
      const projected = totals[totals.length - 1];
      if (projected <= b.budget) continue;
      const day = now.getDate() + totals.findIndex((total) => total > b.budget);
      rows.push({
        id: b.category.id, level: "forecast", iconName: "activity", name: b.category.name,
        text: t("over around day {day}", { day }),
        detail: t("at this rate ~{projected} of {budget}", { projected: money(projected), budget: money(b.budget) }),
      });
    }
    return rows.map(({ id, level, iconName, name, text, detail }) => `<button type="button" class="rec alert-${level}" data-action="open-budget" data-id="${escapeHtml(id)}">
        ${icon(iconName, "icon-sm")}
        <span class="rec-text"><b>${escapeHtml(name)}</b> <span class="rec-note">${detail}</span></span>
        <span class="rec-side"><span class="rec-amount">${text}</span></span>
      </button>`).join("");
  }

  function render() {
    const now = new Date();
    byId("dashMonth").innerHTML = monthHtml(now);
    wallets.renderTiles();

    const alerts = alertsHtml(now);
    byId("dashAlertsBox").hidden = !alerts;
    byId("dashBudgetAlerts").innerHTML = alerts;

    renderUpcoming();

    const latest = ctx.transactions.slice(0, LATEST);
    byId("dashRecentTx").innerHTML = latest.map((tx) => recordRow(tx, { dated: true })).join("")
      || `<div class="muted rec-none">${ctx.noneText("transactions", t("No records yet."))}</div>`;
  }

  return { render };
}
