// The Records page: every record, searched and filtered, as a list by day; and the same
// records as a CSV file.
import { t } from "../i18n.js?v=13"; // query must match app.js so both share one module instance
import { csvCell, debounce, roundMoney, searchable } from "../../utils.js?v=13";
import { sumUp } from "../totals.js?v=4";
import { amountMatches } from "./record-list.js?v=1";

const NO_WALLET = "-"; // in the filter

export function createRecordsPage(ctx, { recordList }) {
  const { money, escapeHtml, todayISO, categoryLabel, setAppError, saveFile } = ctx;
  const search = document.getElementById("searchInput");
  const filters = document.getElementById("filterForm"); // from, to, type, category, wallet, min, max, tag
  const filterBtn = document.getElementById("filterBtn");
  const list = recordList(document.getElementById("recordList"));
  const field = (name) => filters.elements[name];

  /** The filters that are set, in words. */
  function activeFilters() {
    const { from, to, type, category, wallet, min, max, tag } = Object.fromEntries(new FormData(filters));
    return [
      (from || to) && `${from || "…"} → ${to || "…"}`,
      type && (type === "expense" ? t("Expense") : t("Revenue")),
      category && ctx.categories.find((c) => c.id === category)?.name,
      wallet && (wallet === NO_WALLET ? t("No wallet") : ctx.walletName({ walletId: wallet })),
      min && `≥ ${min}`,
      max && `≤ ${max}`,
      tag.trim() && `#${tag.trim()}`,
    ].filter(Boolean);
  }

  /** The records the page lists, newest first: also what goes into the CSV file. */
  function listed() {
    const { from, to, type, category, wallet, min, max, tag } = Object.fromEntries(new FormData(filters));
    const inWallet = (tx) => (wallet === NO_WALLET ? !ctx.walletName(tx) : tx.walletId === wallet);
    const term = searchable(search.value);
    const tagTerm = searchable(tag);
    const least = min === "" ? -Infinity : Number(min);
    const most = max === "" ? Infinity : Number(max);
    const day = (tx) => tx.dateISO || "";
    return ctx.transactions.filter((tx) =>
      (!from || day(tx) >= from) && (!to || day(tx) <= to) &&
      (!type || tx.type === type) && (!category || tx.categoryId === category) && (!wallet || inWallet(tx)) &&
      tx.amount >= least && tx.amount <= most &&
      (!tagTerm || [tx.tags].flat().some((x) => searchable(x).includes(tagTerm))) &&
      (!term || [tx.note, categoryLabel(tx), tx.tags].flat().some((text) => searchable(text).includes(term)) || amountMatches(tx.amount, term, ctx.currencySymbol))
    ).sort((a, b) => (day(a) < day(b) ? 1 : day(a) > day(b) ? -1 : 0));
  }

  /** Draws the page. `anew`: other records are asked for, so the list starts from the top. */
  function render({ anew = false } = {}) {
    const records = listed();
    const set = activeFilters();
    const term = search.value.trim();
    const count = document.getElementById("filterCount");
    count.textContent = set.length || "";
    count.hidden = !set.length;

    const { expense, revenue } = sumUp(records);
    const found = [
      records.length === 1 ? t("1 record") : t("{n} records", { n: records.length }),
      expense && t("spent {amount}", { amount: money(expense) }),
      revenue && t("income {amount}", { amount: money(revenue) }),
    ].filter(Boolean).join(" · ");
    document.getElementById("recordsFound").textContent = records.length ? found : "";
    document.getElementById("filterSummary").textContent = set.join(" · ");
    document.getElementById("clearFiltersBtn").hidden = !set.length;

    list.show(records, {
      anew,
      none: ctx.noneText("transactions", escapeHtml(term || set.length ? t("No records found.") : t("No records yet."))),
    });
  }

  /** The categories and wallets to filter by. What is chosen stays, unless it was deleted. */
  function fillLists() {
    const fill = (name, options) => {
      const chosen = field(name).value;
      field(name).replaceChildren(new Option(t("All"), ""), ...options);
      if (options.some((o) => o.value === chosen)) field(name).value = chosen;
    };
    fill("category", ctx.categories.map((c) => new Option(c.name, c.id)));
    document.getElementById("walletFilter").hidden = !ctx.wallets.length;
    fill("wallet", ctx.wallets.length ? [...ctx.wallets.map((w) => new Option(w.name, w.id)), new Option(t("No wallet"), NO_WALLET)] : []);
  }

  const showFilters = (shown) => {
    filters.hidden = !shown;
    filterBtn.setAttribute("aria-expanded", String(shown));
  };

  /** Lists what `values` ask for ({ term, category, type, from, to, … }) and nothing else. */
  function ask({ term = "", ...values } = {}) {
    search.value = term;
    filters.reset();
    for (const [name, value] of Object.entries(values)) if (value) field(name).value = value;
    showFilters(false);
    render({ anew: true });
  }

  function exportCsv() {
    const records = listed();
    const problem = !ctx.arrived("transactions") ? ctx.stillLoading : records.length === 0 ? () => t("No records to export.") : undefined;
    setAppError(problem);
    if (problem) return;
    const wallets = ctx.wallets.length > 0;
    const csv = [
      [t("Date"), t("Category"), t("Type"), t("Amount"), t("Note"), t("Tags"), ...(wallets ? [t("Wallet")] : [])].join(","),
      ...records.map((tx) => [
        csvCell(tx.dateISO),
        csvCell(categoryLabel(tx)),
        csvCell(tx.type === "expense" ? t("Expense") : t("Revenue")),
        roundMoney(tx.amount).toFixed(2),
        csvCell(tx.note),
        csvCell(Array.isArray(tx.tags) ? tx.tags.join(", ") : ""),
        ...(wallets ? [csvCell(ctx.walletName(tx))] : []),
      ].join(",")),
    ].join("\n");
    saveFile(`account-book-${todayISO()}.csv`, "text/csv", "\uFEFF" + csv);
  }

  function wire() {
    search.addEventListener("input", debounce(() => render({ anew: true }), 200));
    filterBtn.addEventListener("click", () => showFilters(filters.hidden));
    filters.addEventListener("input", debounce(() => render({ anew: true }), 250));
    filters.addEventListener("submit", (e) => {
      e.preventDefault();
      showFilters(false);
    });
    document.getElementById("clearFiltersBtn").addEventListener("click", () => ask({ term: search.value }));
    document.getElementById("exportCsvBtn").addEventListener("click", exportCsv);
  }

  return { render, fillLists, ask, wire };
}
