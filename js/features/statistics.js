// The Statistics page, for a week, a month or a year: what came in and went out beside the
// periods before it, where the money went, and for a month what each day cost.
import { t, locale, monthName } from "../i18n.js?v=14"; // query must match app.js so both share one module instance
import { addDays, dateFromISO, dateObjToISO, daysBetween, percentOf, roundMoney } from "../../utils.js?v=15";
import { forecastSpending, periodBefore, periodOf, recordsIn, sumUp } from "../totals.js?v=6";
import { asChoice } from "../choice.js?v=2";
import { monthIn, stepMonth } from "./budgets.js?v=2";

const PERIODS = 6; // how many stand side by side

/**
 * How dark a day of the calendar is, 1 to 4, by what was spent on it: measured against a usual
 * day (the one in the middle), so that the day the rent is paid doesn't make all others pale.
 * `amounts` are those of the days with spending; returns a function for one of them.
 */
export function heatLevels(amounts) {
  const sorted = [...amounts].sort((a, b) => a - b);
  const usual = sorted[Math.floor((sorted.length - 1) / 2)] || 0;
  return (amount) => (!(amount > 0) ? 0 : amount > usual * 2 ? 4 : amount > usual ? 3 : amount > usual / 2 ? 2 : 1);
}

export function createStatistics(ctx, { recordRow, showRecords }) {
  const { money, icon, escapeHtml, todayISO, categoryLabel } = ctx;
  const byId = (id) => document.getElementById(id);
  const range = asChoice(byId("statsRange"));
  const fields = { week: byId("statsAnchorDate"), month: byId("statsMonth"), year: byId("statsYear") };
  let openCategory = null; // the name of the category that shows its own months

  // ── Categories ────────────────────────────────────────────────────────────

  /**
   * Spending per category, largest first: [{ id, name, amount, count }]. Records of a deleted
   * category count under the name they were saved with.
   */
  function spendingByCategory(records) {
    const byName = new Map();
    for (const tx of records) {
      if (tx.type !== "expense") continue;
      const name = categoryLabel(tx);
      if (!byName.has(name)) byName.set(name, { id: ctx.categories.find((c) => c.name === name)?.id ?? tx.categoryId, name, amount: 0, count: 0 });
      const category = byName.get(name);
      category.amount += tx.amount;
      category.count++;
    }
    const list = [...byName.values()].map((c) => ({ ...c, amount: roundMoney(c.amount) }));
    return list.sort((a, b) => b.amount - a.amount);
  }

  // ── The period ────────────────────────────────────────────────────────────

  /** The day the chosen period is found by. */
  function chosenDay() {
    if (range.value === "week") return fields.week.value || todayISO();
    return range.value === "month" ? `${monthIn(fields.month)}-01` : `${fields.year.value}-01-01`;
  }

  /** The years there are records of, this one and the one chosen: `chosen`, or as it is. */
  function fillYears(chosen = fields.year.value) {
    const found = new Set([String(new Date().getFullYear())]);
    if (/^(19|20)\d\d$/.test(chosen)) found.add(chosen);
    for (const tx of ctx.transactions) {
      const [, year] = /^((?:19|20)\d\d)-/.exec(tx.dateISO) || [];
      if (year) found.add(year);
    }
    const years = [...found].sort().reverse();
    if (years.join() !== [...fields.year.options].map((o) => o.value).join()) fields.year.replaceChildren(...years.map((y) => new Option(y, y)));
    if (found.has(chosen)) fields.year.value = chosen;
  }

  function showFields() {
    for (const [unit, field] of Object.entries(fields)) field.hidden = unit !== range.value;
  }

  /** Goes to the period that `day` is in. */
  function goTo(day) {
    if (range.value === "week") fields.week.value = day;
    else if (range.value === "month") fields.month.value = day.slice(0, 7);
    else fillYears(day.slice(0, 4));
    render();
  }

  function step(by) {
    if (range.value === "month") return stepMonth(fields.month, by);
    const day = dateFromISO(chosenDay());
    goTo(range.value === "week" ? dateObjToISO(addDays(day, 7 * by)) : `${day.getFullYear() + by}-01-01`);
  }

  /** "Oct", "10月", "Oct 26" for a week, "2026" for a year. */
  function shortName(unit, { from }) {
    if (unit === "year") return from.slice(0, 4);
    return dateFromISO(from).toLocaleDateString(locale(), unit === "month" ? { month: "short" } : { month: "numeric", day: "numeric" });
  }

  function longName(unit, period) {
    if (unit === "year") return period.from.slice(0, 4);
    if (unit === "month") return monthName(dateFromISO(period.from));
    const day = (iso) => dateFromISO(iso).toLocaleDateString(locale(), { month: "short", day: "numeric" });
    return `${day(period.from)} – ${day(period.to)}`;
  }

  /**
   * The chosen period and those before it, up to now where the chosen one is among the latest.
   * None from before the first record.
   */
  function periodsBeside(unit, chosen) {
    const upTo = (last) => {
      const list = [last];
      while (list.length < PERIODS) list.unshift(periodBefore(unit, list[0]));
      return list;
    };
    const latest = upTo(periodOf(unit, dateFromISO(todayISO())));
    const list = latest.some((p) => p.from === chosen.from) ? latest : upTo(chosen);
    const first = ctx.transactions.reduce((min, tx) => (tx.dateISO && tx.dateISO < min ? tx.dateISO : min), "9999");
    return list.filter((p) => p.to >= first || p.from === chosen.from);
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  /** Columns side by side, a group for each period: tapping one goes to it. `bars`: [{ cls, value }] */
  function columnsHtml(unit, groups) {
    const top = Math.max(...groups.flatMap((g) => g.bars.map((b) => b.value)), 0);
    if (!top) return "";
    return `<div class="columns"><span class="columns-top muted">${money(top)}</span>${groups.map(({ period, chosen, label, bars }) =>
      `<button type="button" class="column${chosen ? " chosen" : ""}" data-from="${period.from}" aria-label="${escapeHtml(label)}"${chosen ? ' aria-current="true"' : ""}>
        <span class="column-bars">${bars.map(({ cls, value }) => `<i class="${cls}" style="height:${value > 0 ? Math.max(2, percentOf(value, top)) : 0}%"></i>`).join("")}</span>
        <span class="column-name">${escapeHtml(shortName(unit, period))}</span>
      </button>`).join("")}</div>`;
  }

  /** "↑ 12%" with the colour that goes with it; "" when there was nothing before. */
  function change(now, before, { upIsGood = false } = {}) {
    if (!before) return "";
    const pct = Math.round(percentOf(now - before, before));
    const cls = !pct ? "" : (pct > 0) === upIsGood ? "trend-down" : "trend-up";
    return `<span class="${cls}">${pct > 0 ? "↑" : pct < 0 ? "↓" : "→"} ${Math.abs(pct)}%</span>`;
  }

  /** The numbers beside `id` have one size, in which the longest fits on a line (styles.css, .stat-row). */
  function fitRow(id) {
    const row = byId(id).closest(".stat-row");
    row.style.setProperty("--chars", Math.max(...[...row.querySelectorAll("b")].map((b) => b.textContent.length)));
  }

  function renderTotals(unit, period, sums, before) {
    const { expense, revenue, net } = sums;
    byId("totalExpense").textContent = money(expense);
    byId("totalRevenue").textContent = money(revenue);
    byId("netTotal").textContent = money(net);
    byId("netTotal").className = `stat-value${net < 0 ? " val-negative" : ""}`;
    fitRow("netTotal");
    byId("expenseTrend").innerHTML = change(expense, before.expense);
    byId("revenueTrend").innerHTML = change(revenue, before.revenue, { upIsGood: true });
    byId("statsCompared").hidden = !before.expense && !before.revenue;
    byId("statsCompared").textContent =
      unit === "week" ? t("Percentages compare with the week before.")
      : unit === "month" ? t("Percentages compare with the month before.")
      : t("Percentages compare with the year before.");
  }

  /** Where this month is heading; only shown for the current month. */
  function renderProjection(period) {
    const today = todayISO();
    const month = periodOf("month", dateFromISO(today));
    const row = byId("projectionRow");
    row.hidden = period.from !== month.from || period.to !== month.to;
    if (row.hidden) return;
    const soFar = sumUp(recordsIn({ from: month.from, to: today }, ctx.transactions)).expense;
    const daysLeft = daysBetween(today, month.to);
    byId("dailyAvgExpense").textContent = money(soFar / dateFromISO(today).getDate());
    byId("projectedExpense").textContent = `~${money(forecastSpending(ctx.transactions, today))}`;
    byId("daysLeft").textContent = daysLeft === 1 ? t("1 day") : t("{n} days", { n: daysLeft });
    fitRow("daysLeft");
  }

  function renderPeriods(unit, chosen) {
    const groups = periodsBeside(unit, chosen).map((period) => {
      const { expense, revenue } = sumUp(recordsIn(period, ctx.transactions));
      return {
        period,
        chosen: period.from === chosen.from,
        label: `${longName(unit, period)}: ${t("spent {amount}", { amount: money(expense) })}, ${t("income {amount}", { amount: money(revenue) })}`,
        bars: [{ cls: "bar-out", value: expense }, { cls: "bar-in", value: revenue }],
      };
    });
    const html = groups.length > 1 ? columnsHtml(unit, groups) : "";
    byId("statsPeriods").innerHTML = html;
    byId("statsPeriodsBox").hidden = !html;
  }

  function renderCategories(unit, period, records, total, recordsBefore) {
    const spending = spendingByCategory(records);
    const before = new Map(spendingByCategory(recordsBefore).map((c) => [c.name, c.amount]));
    if (!spending.some((c) => c.name === openCategory)) openCategory = null;
    byId("statsTbody").innerHTML = spending.map((c) => {
      const isOpen = c.name === openCategory;
      return `<div class="spend${isOpen ? " open" : ""}" data-name="${escapeHtml(c.name)}">
        <button type="button" class="spend-row" aria-expanded="${isOpen}">
          <span class="budget-line"><b>${escapeHtml(c.name)}</b><span class="spend-amount">${money(c.amount)}</span></span>
          <span class="budget-bar"><i style="width:${Math.max(1, percentOf(c.amount, spending[0].amount))}%"></i></span>
          <span class="budget-line muted small"><span>${Math.round(percentOf(c.amount, total))}%</span><span>${before.size ? change(c.amount, before.get(c.name)) || t("new") : ""}</span></span>
        </button>
        ${isOpen ? categoryDetail(unit, period, c) : ""}
      </div>`;
    }).join("") || `<div class="muted small">${ctx.noneText("transactions", t("No expense data in this range."))}</div>`;
  }

  /** What opens below a category: the same category in the periods before, and its records. */
  function categoryDetail(unit, chosen, { name, count }) {
    const groups = periodsBeside(unit, chosen).map((period) => {
      const value = roundMoney(recordsIn(period, ctx.transactions).reduce((sum, tx) => (tx.type === "expense" && categoryLabel(tx) === name ? sum + tx.amount : sum), 0));
      return { period, chosen: period.from === chosen.from, label: `${longName(unit, period)}: ${money(value)}`, bars: [{ cls: "bar-out", value }] };
    });
    return `<div class="spend-detail">
      ${groups.length > 1 ? columnsHtml(unit, groups) : ""}
      <button type="button" class="link-btn" data-action="show-category">${count === 1 ? t("See the record") : t("See the {n} records", { n: count })}</button>
    </div>`;
  }

  /** The month as a calendar: what each day cost. */
  function renderCalendar(unit, month, records) {
    const box = byId("statsCalendarBox");
    box.hidden = unit !== "month" || !records.some((tx) => tx.type === "expense");
    if (box.hidden) return;
    const byDay = new Map();
    for (const tx of records) if (tx.type === "expense") byDay.set(tx.dateISO, (byDay.get(tx.dateISO) || 0) + tx.amount);
    const level = heatLevels(byDay.values());
    const today = todayISO();
    // Up to four characters: "12", "9999", "15k", "1.2M", "340M"
    const short = (amount) => {
      if (amount < 9999.5) return amount > 0 ? String(Math.max(1, Math.round(amount))) : "";
      if (amount < 999500) return `${Math.round(amount / 1e3)}k`;
      const [n, unit] = amount < 999.5e6 ? [amount / 1e6, "M"] : [amount / 1e9, "B"];
      return `${n < 9.95 ? n.toFixed(1) : Math.round(n)}${unit}`;
    };

    const cells = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<span class="heat-weekday">${t(d)}</span>`);
    for (let i = (dateFromISO(month.from).getDay() + 6) % 7; i > 0; i--) cells.push("<span></span>");
    for (let day = 1; day <= Number(month.to.slice(8)); day++) {
      const iso = `${month.from.slice(0, 8)}${String(day).padStart(2, "0")}`;
      const spent = roundMoney(byDay.get(iso));
      cells.push(`<button type="button" class="heat-day heat-${level(spent)}${iso > today ? " later" : ""}${iso === today ? " today" : ""}" data-date="${iso}" aria-label="${escapeHtml(`${iso}: ${money(spent)}`)}"><span>${day}</span><b>${short(spent)}</b></button>`);
    }
    byId("heatmapCalendar").innerHTML = cells.join("");
  }

  /** Whether more goes out on weekdays or at weekends, per record. */
  function renderHabit(unit, records) {
    const average = (weekend) => {
      const amounts = records.filter((tx) => tx.type === "expense" && [0, 6].includes(dateFromISO(tx.dateISO).getDay()) === weekend).map((tx) => tx.amount);
      return amounts.length ? roundMoney(amounts.reduce((sum, a) => sum + a, 0) / amounts.length) : 0;
    };
    const weekdays = average(false);
    const weekends = average(true);
    const box = byId("statsHabit");
    box.hidden = unit === "week" || !weekdays || !weekends || weekdays === weekends;
    if (box.hidden) return;
    box.innerHTML = `${icon("bulb", "icon-sm")} <span>${t("On average you spend {weekdays} at a time on weekdays, and {weekends} at weekends.", { weekdays: `<b>${money(weekdays)}</b>`, weekends: `<b>${money(weekends)}</b>` })}</span>`;
  }

  // ── A day of the calendar ─────────────────────────────────────────────────

  let shownDay = ""; // whose records are open

  function renderDay() {
    if (!shownDay) return;
    const records = ctx.transactions.filter((tx) => tx.dateISO === shownDay);
    const { expense, revenue } = sumUp(records);
    byId("dayDetailTitle").textContent = dateFromISO(shownDay).toLocaleDateString(locale(), { year: "numeric", month: "long", day: "numeric", weekday: "short" });
    byId("dayDetailSummary").textContent = [
      expense && t("spent {amount}", { amount: money(expense) }),
      revenue && t("income {amount}", { amount: money(revenue) }),
    ].filter(Boolean).join(" · ");
    byId("dayDetailList").innerHTML = records.map((tx) => recordRow(tx)).join("") || `<div class="muted rec-none">${t("No records on this day.")}</div>`;
  }

  function openDay(iso) {
    shownDay = iso;
    renderDay();
    byId("dayDetailModal").hidden = false;
  }

  function closeDay() {
    shownDay = "";
    byId("dayDetailModal").hidden = true;
  }

  // ── The page ──────────────────────────────────────────────────────────────

  function render() {
    showFields();
    const unit = range.value;
    const period = periodOf(unit, dateFromISO(chosenDay()));
    const records = recordsIn(period, ctx.transactions);
    const recordsBefore = recordsIn(periodBefore(unit, period), ctx.transactions);
    const sums = sumUp(records);

    byId("statsRangeLabel").textContent = unit === "week" ? longName(unit, period) : "";
    renderTotals(unit, period, sums, sumUp(recordsBefore));
    renderProjection(period);
    renderPeriods(unit, period);
    renderCategories(unit, period, records, sums.expense, recordsBefore);
    renderCalendar(unit, period, records);
    renderHabit(unit, records);
  }

  function wire() {
    range.addEventListener("change", render);
    for (const field of [fields.week, fields.month]) field.addEventListener("change", () => ctx.notUnderFinger(render));
    fields.year.addEventListener("change", render);
    byId("statsPrev").addEventListener("click", () => step(-1));
    byId("statsNext").addEventListener("click", () => step(1));
    byId("statsPeriods").addEventListener("click", (e) => {
      const column = e.target.closest("[data-from]");
      if (column) goTo(column.dataset.from);
    });
    byId("statsTbody").addEventListener("click", (e) => {
      const name = e.target.closest("[data-name]")?.dataset.name;
      const column = e.target.closest("[data-from]");
      if (name === undefined) return;
      if (column) return goTo(column.dataset.from);
      if (e.target.closest("[data-action='show-category']")) {
        const { from, to } = periodOf(range.value, dateFromISO(chosenDay()));
        return showRecords({ from, to, type: "expense", category: name });
      }
      openCategory = openCategory === name ? null : name;
      render();
    });
    byId("heatmapCalendar").addEventListener("click", (e) => {
      const day = e.target.closest("[data-date]");
      if (day) openDay(day.dataset.date);
    });
  }

  return { render, fillYears, renderDay, closeDay, wire };
}
