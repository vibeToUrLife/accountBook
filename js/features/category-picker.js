// The category of a record, picked with one tap. With many categories only those used most
// show at first, always in the same order, so that each stays where the finger expects it.
import { t } from "../i18n.js?v=15"; // query must match app.js so both share one module instance
import { addDays, dateFromISO, dateObjToISO } from "../../utils.js?v=15";
import { asChoice, fillChoice } from "../choice.js?v=2";

const SHOWN = 11; // with "More" about four lines on a phone
const DAYS = 90; // how far back counts for "used most"

/** The ids of the `n` categories with the most records from the day `since` on. */
export function usedMost(categories, records, since, n) {
  const uses = new Map(categories.map((c) => [c.id, 0]));
  for (const tx of records) if (tx.dateISO >= since && uses.has(tx.categoryId)) uses.set(tx.categoryId, uses.get(tx.categoryId) + 1);
  return [...uses].sort((a, b) => b[1] - a[1]).slice(0, n).map(([id]) => id);
}

/** `onNew`: called when the button to add a category is tapped; without it there is none. */
export function createCategoryPicker(ctx, box, { onNew } = {}) {
  const { escapeHtml, icon, todayISO } = ctx;
  asChoice(box);
  let wanted = ""; // picked before it was in the list: a category that was only just added
  let chosen = false; // it was picked: should it be deleted, no other takes its place by itself

  function pick(id) {
    chosen = !!id;
    box.value = id;
    wanted = id && box.value !== id ? id : "";
  }

  /** Shows only the most used ones again. */
  const fold = () => box.classList.remove("all");

  /**
   * Draws the buttons. What is picked stays. With `preferred`, the first of those ids that is
   * there is picked if nothing was, or the only category there is. `gone`: a category that was
   * deleted but that the record is still in, as an option. Returns whether something was
   * picked by this.
   */
  function fill({ preferred, gone } = {}) {
    const { categories } = ctx;
    const many = categories.length > SHOWN + 1;
    const since = dateObjToISO(addDays(dateFromISO(todayISO()), -DAYS));
    const shown = new Set(many ? usedMost(categories, ctx.transactions, since, SHOWN) : categories.map((c) => c.id));
    const options = categories.map((c) => ({ value: c.id, text: c.name, colour: ctx.categoryColor(c.id), extra: !shown.has(c.id) }));
    if (gone) options.unshift(gone);

    const more = many ? `<button type="button" class="chip-face chip-more" data-action="all-categories">${t("More")}</button>` : "";
    const add = !onNew ? "" : categories.length || ctx.arrived("categories")
      ? `<button type="button" class="chip-face chip-new" data-action="new-category" title="${escapeHtml(t("Add category"))}" aria-label="${escapeHtml(t("Add category"))}">${icon("plus", "icon-sm")}${categories.length ? "" : `<span>${escapeHtml(t("Add category"))}</span>`}</button>`
      : `<span class="muted small">${escapeHtml(t("Loading…"))}</span>`;
    fillChoice(box, options, more + add);

    const before = box.value;
    if (wanted) pick(wanted);
    else if (!before && !chosen && preferred) box.value = preferred.find((id) => categories.some((c) => c.id === id)) ?? (categories.length === 1 ? categories[0].id : "");
    return box.value !== before;
  }

  box.addEventListener("change", () => { chosen = true; });
  box.addEventListener("click", (e) => {
    const action = e.target.closest("[data-action]")?.dataset.action;
    if (action === "all-categories") {
      box.classList.add("all");
      box.focus(); // not lost with the button
    }
    if (action === "new-category") onNew();
  });

  return { fill, pick, fold };
}
