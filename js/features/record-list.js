// Records as a list: a line for each, those of a day together under what the day came to. The
// Records page, a budget's records, a day's records and the Dashboard's latest ones are such
// lists; tapping a record opens it (see [data-action="open-record"] in app.js).
import { t, locale } from "../i18n.js?v=13"; // query must match app.js so both share one module instance
import { addDays, dateFromISO, dateObjToISO, searchable } from "../../utils.js?v=14";
import { sumUp } from "../totals.js?v=5";
import { TRANSFER } from "../wallets.js?v=1";

const ROWS_AT_A_TIME = 60;

/**
 * Whether an amount is the one typed into a search box: "70.14" or "RM70.14" is 70.14, "70"
 * also finds 70.50, and "1,200" is 1200. `symbol` is the currency sign shown with amounts.
 */
export function amountMatches(amount, term, symbol = "") {
  const sign = searchable(symbol);
  let digits = searchable(term).replace(/^[-+−]\s*/, "");
  if (sign && digits.startsWith(sign)) digits = digits.slice(sign.length);
  digits = digits.trim().replace(/^[-+−]/, "").replaceAll(",", "");
  if (!/^\d+(\.\d{0,2})?$/.test(digits)) return false;
  return Number(amount).toFixed(2).startsWith(digits.includes(".") ? digits : `${digits}.`);
}

const plainTag = (tag) => searchable(tag).replace(/^#\s*/, "");

/** Whether one of a record's tags has what was typed in it, with or without a #. */
export const isTagged = (tx, typed) => [tx.tags ?? []].flat().some((tag) => plainTag(tag).includes(plainTag(typed)));

/**
 * What finds records by what was typed into a search box: a function for a record and whatever
 * text goes with it. Looks at the note, that text, the tags and the amount; "#work" only at tags.
 */
export function searcher(typed, symbol) {
  const term = searchable(typed);
  if (!term) return () => true;
  if (/^#./.test(term)) return (tx) => isTagged(tx, term);
  return (tx, ...more) => [tx.note, ...more].some((text) => searchable(text).includes(term)) || isTagged(tx, term) || amountMatches(tx.amount, term, symbol);
}

/** The records of a day together: [{ dateISO, records, expense, revenue }], in the order given. */
export function groupByDay(records) {
  const days = new Map();
  for (const tx of records) {
    const day = tx.dateISO || "";
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(tx);
  }
  return [...days].map(([dateISO, list]) => ({ dateISO, records: list, ...sumUp(list) }));
}

export function createRecordList(ctx) {
  const { money, icon, escapeHtml, todayISO, categoryLabel, categoryColor } = ctx;

  /** "Today · Sat, Oct 31", and with the year for a day of another one. `short`: "Today", "Oct 28". */
  function dayName(dateISO, { short = false } = {}) {
    if (!dateISO) return t("No date");
    const today = todayISO();
    const near = dateISO === today ? t("Today") : dateISO === dateObjToISO(addDays(dateFromISO(today), -1)) ? t("Yesterday") : "";
    if (short && near) return near;
    const date = dateFromISO(dateISO).toLocaleDateString(locale(), {
      month: "short", day: "numeric",
      ...(!short && { weekday: "short" }),
      ...(dateISO.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }),
    });
    return near ? `${near} · ${date}` : date;
  }

  const signed = (tx) => `<span class="rec-amount${tx.type === "expense" ? "" : " val-positive"}">${tx.type === "expense" ? "-" : "+"}${money(tx.amount)}</span>`;

  /** A transfer, as the wallet whose list this is sees it (see movementsOf() in js/wallets.js). */
  function transferRow({ id, type, amount, note, other }) {
    const name = escapeHtml(ctx.walletName({ walletId: other.id }) || other.name || "");
    return `<button type="button" class="rec" data-action="open-transfer" data-id="${escapeHtml(id)}">
      ${icon("swap", "icon-sm")}
      <span class="rec-text"><b>${type === "expense" ? t("To {wallet}", { wallet: name }) : t("From {wallet}", { wallet: name })}</b>${note ? ` <span class="rec-note">${escapeHtml(note)}</span>` : ""}</span>
      <span class="rec-side">${signed({ type, amount })}</span>
    </button>`;
  }

  /**
   * One record as a line that opens it. `dated`: with its day, for a list that isn't grouped.
   * `alike`: all of one category, so the note says more than the category's name. `wallets`:
   * whether to name the wallet it is in. In a shared book it also says who added it.
   */
  function recordRow(tx, { dated = false, alike = false, wallets = !dated } = {}) {
    if (tx[TRANSFER]) return transferRow(tx);
    const more = [ctx.addedBy(tx), wallets && ctx.walletName(tx)].filter(Boolean).join(" · ");
    const tags = Array.isArray(tx.tags) ? tx.tags : [];
    const photos = Number(tx.receiptCount) || 0;
    const note = escapeHtml(tx.note || "");
    const category = `<b>${escapeHtml(categoryLabel(tx))}</b>`;
    const text = !note ? category : alike ? note : `${category} <span class="rec-note">${note}</span>`;
    return `<button type="button" class="rec" data-action="open-record" data-id="${escapeHtml(tx.id)}">
      ${alike ? "" : `<i class="cat-dot" style="background:${categoryColor(tx.categoryId)}"></i>`}
      <span class="rec-text">${text}${tags.map((tag) => ` <span class="tag-chip">${escapeHtml(tag)}</span>`).join("")}</span>
      ${photos ? `<span class="rec-photos" title="${t("Photos")}">${icon("paperclip", "icon-sm")}${photos > 1 ? photos : ""}</span>` : ""}
      <span class="rec-side">${signed(tx)}${dated ? `<span class="rec-date">${escapeHtml(dayName(tx.dateISO))}</span>` : ""}${more ? `<span class="rec-date rec-more">${escapeHtml(more)}</span>` : ""}</span>
    </button>`;
  }

  function dayHtml({ dateISO, records, expense, revenue }, options) {
    const sums = [revenue && `<span class="val-positive">+${money(revenue)}</span>`, expense && `<span>-${money(expense)}</span>`].filter(Boolean);
    return `<section class="rec-day" data-day="${escapeHtml(dateISO)}">
      <h3 class="rec-day-head"><span>${escapeHtml(dayName(dateISO))}</span><span class="rec-day-sum">${sums.join(" ")}</span></h3>
      <div class="rec-group">${records.map((tx) => recordRow(tx, options)).join("")}</div>
    </section>`;
  }

  /**
   * Makes `box` a list of records by day, each as recordRow() draws it with `options`. It draws
   * the first days, and more of them when its end comes into sight: a list can hold thousands
   * of records.
   */
  function recordList(box, options) {
    box.innerHTML = `<div class="rec-days"></div><div class="rec-end" hidden></div>`;
    const [list, end] = box.children;
    let days = [];
    let drawn = 0; // days on the page so far

    const atEnd = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) add(ROWS_AT_A_TIME); });

    /** Draws `rows` more, in whole days, and all days down to `last` (ISO). */
    function add(rows, last = null) {
      let html = "";
      for (let n = 0; drawn < days.length && (n < rows || (last && days[drawn].dateISO >= last)); drawn++) {
        html += dayHtml(days[drawn], options);
        n += days[drawn].records.length;
      }
      list.insertAdjacentHTML("beforeend", html);
      atEnd.disconnect();
      end.hidden = drawn === days.length;
      if (!end.hidden) atEnd.observe(end); // looked at anew: it may still be in sight
    }

    return {
      /**
       * Shows `records`, newest first, or `none` (HTML) when there are none. Drawn again after
       * a change it stays as long as it was; `anew`: other records are listed, from the top.
       */
      show(records, { none = "", anew = false } = {}) {
        const last = anew ? null : days[drawn - 1]?.dateISO;
        days = groupByDay(records);
        drawn = 0;
        list.innerHTML = days.length ? "" : `<div class="muted rec-none">${none}</div>`;
        add(ROWS_AT_A_TIME, last);
      },
    };
  }

  return { dayName, recordRow, recordList };
}
