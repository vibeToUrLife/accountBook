// The Records page: every record, searched and filtered, as a list by day; and the same
// records as a CSV file.
import { t } from "../i18n.js?v=15"; // query must match app.js so both share one module instance
import { csvCell, debounce, roundMoney } from "../../utils.js?v=15";
import { sumUp } from "../totals.js?v=6";
import { isTagged, searcher } from "./record-list.js?v=3";

const NO_WALLET = "-"; // in the filter

export function createRecordsPage(ctx, { recordList }) {
  const { money, escapeHtml, todayISO, categoryLabel, setAppError, saveFile } = ctx;
  const search = document.getElementById("searchInput");
  const filters = document.getElementById("filterForm"); // from, to, type, category, wallet, person, min, max, tag
  const filterBtn = document.getElementById("filterBtn");
  const list = recordList(document.getElementById("recordList"));
  const field = (name) => filters.elements[name];

  /** The filters that are set, in words. */
  function activeFilters() {
    const { from, to, type, category, wallet, person, min, max, tag } = Object.fromEntries(new FormData(filters));
    return [
      (from || to) && `${from || "…"} → ${to || "…"}`,
      type && (type === "expense" ? t("Expense") : t("Revenue")),
      category,
      wallet && (wallet === NO_WALLET ? t("No wallet") : ctx.walletName({ walletId: wallet })),
      person && ctx.people().find((p) => p.id === person)?.name,
      min && `≥ ${min}`,
      max && `≤ ${max}`,
      tag.trim() && `#${tag.trim().replace(/^#\s*/, "")}`,
    ].filter(Boolean);
  }

  /** Whose record it is, by id: nobody's if the app added it by itself. */
  const addedBy = (tx) => (tx.recurringRuleId ? "" : tx.by || ctx.uid);

  /** The records the page lists, newest first: also what goes into the CSV file. */
  function listed() {
    const { from, to, type, category, wallet, person, min, max, tag } = Object.fromEntries(new FormData(filters));
    const inWallet = (tx) => (wallet === NO_WALLET ? !ctx.walletName(tx) : tx.walletId === wallet);
    const isFound = searcher(search.value, ctx.currencySymbol);
    const least = min === "" ? -Infinity : Number(min);
    const most = max === "" ? Infinity : Number(max);
    const day = (tx) => tx.dateISO || "";
    return ctx.transactions.filter((tx) =>
      (!from || day(tx) >= from) && (!to || day(tx) <= to) &&
      (!type || tx.type === type) && (!category || categoryLabel(tx) === category) && (!wallet || inWallet(tx)) && (!person || addedBy(tx) === person) &&
      tx.amount >= least && tx.amount <= most && (!tag.trim() || isTagged(tx, tag)) && isFound(tx, categoryLabel(tx))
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

  let names = new Map(); // of the categories to filter by, and the first category with each

  /**
   * The categories, wallets and people to filter by. What is chosen stays, unless it was
   * deleted; also a category that has another name now.
   */
  function fillLists() {
    const fill = (name, options, chosen = field(name).value) => {
      field(name).replaceChildren(new Option(t("All"), ""), ...options);
      if (options.some((o) => o.value === chosen)) field(name).value = chosen;
    };
    // By name, as the Statistics add them up: two may share one, and records of a deleted category keep its.
    const before = names;
    names = new Map();
    for (const [name, id] of [...ctx.categories.map((c) => [c.name, c.id]), ...ctx.transactions.map((tx) => [categoryLabel(tx), tx.categoryId])]) if (!names.has(name)) names.set(name, id);
    const { value } = field("category");
    fill("category", [...names.keys()].map((name) => new Option(name, name)), value && !names.has(value) ? ctx.categoryName({ categoryId: before.get(value) }) : value);
    document.getElementById("walletFilter").hidden = !ctx.wallets.length;
    fill("wallet", ctx.wallets.length ? [...ctx.wallets.map((w) => new Option(w.name, w.id)), new Option(t("No wallet"), NO_WALLET)] : []);
    const people = ctx.people();
    document.getElementById("personFilter").hidden = !people.length;
    fill("person", people.map((p) => new Option(p.name, p.id)));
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
    const shared = ctx.people().length > 0 || records.some((tx) => tx.by);
    const nameOf = (tx) => ctx.addedBy(tx) || (addedBy(tx) === ctx.me ? t("Me") : "");
    const csv = [
      [t("Date"), t("Category"), t("Type"), t("Amount"), t("Note"), t("Tags"), ...(wallets ? [t("Wallet")] : []), ...(shared ? [t("Added by")] : [])].join(","),
      ...records.map((tx) => [
        csvCell(tx.dateISO),
        csvCell(categoryLabel(tx)),
        csvCell(tx.type === "expense" ? t("Expense") : t("Revenue")),
        roundMoney(tx.amount).toFixed(2),
        csvCell(tx.note),
        csvCell(Array.isArray(tx.tags) ? tx.tags.join(", ") : ""),
        ...(wallets ? [csvCell(ctx.walletName(tx))] : []),
        ...(shared ? [csvCell(nameOf(tx))] : []),
      ].join(",")),
    ].join("\n");
    saveFile(`account-book-${todayISO()}.csv`, "text/csv", "\uFEFF" + csv);
  }

  function wire() {
    const renderAnew = () => ctx.notUnderFinger(() => render({ anew: true }));
    search.addEventListener("input", debounce(renderAnew, 200));
    filterBtn.addEventListener("click", () => showFilters(filters.hidden));
    filters.addEventListener("input", debounce(renderAnew, 250));
    filters.addEventListener("submit", (e) => {
      e.preventDefault();
      showFilters(false);
    });
    document.getElementById("clearFiltersBtn").addEventListener("click", () => ask({ term: search.value }));
    document.getElementById("exportCsvBtn").addEventListener("click", exportCsv);
  }

  return { render, fillLists, ask, wire };
}
