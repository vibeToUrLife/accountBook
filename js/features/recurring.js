// Recurring Transactions feature module. The core's listeners call autoRun(), and the app
// calls it again on a new day and when it comes back to the foreground or online.
//
// Each rule remembers the last month it was recorded for (`lastPostedMonth`,
// "YYYY-MM"). A run records every month after that whose day has arrived, so a
// month is never skipped because the app wasn't opened on the day, and a rule
// on the 31st lands on the last day of shorter months. The record for one month
// has a fixed id, written inside a transaction that first checks the server, so
// two tabs or devices never record the same month twice.
import { t, setText } from "../i18n.js?v=13"; // query must match app.js so both share one module instance
import { fillBox } from "../../utils.js?v=14";
import { cleaned } from "../clean.js?v=1";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;
const pad2 = (n) => String(n).padStart(2, "0");

/** The month after a "YYYY-MM" one. */
export function monthAfter(monthKey) {
  let [y, m] = monthKey.split("-").map(Number);
  m += 1;
  if (m > 12) { m = 1; y += 1; }
  return `${y}-${pad2(m)}`;
}

/** Id of the record a rule makes for one month. */
export function recurringTxId(ruleId, monthKey) {
  return `rec_${ruleId}_${monthKey}`;
}

/**
 * The first month that may still be owed: the month after the last recorded
 * one, else the month the rule starts in. Rules saved before the app tracked
 * this (no lastPostedMonth, no startISO) start in the current month.
 */
export function firstOpenMonth(rule, today) {
  if (MONTH_RE.test(rule.lastPostedMonth || "")) return monthAfter(rule.lastPostedMonth);
  if (DATE_RE.test(rule.startISO || "")) return rule.startISO.slice(0, 7);
  return today.slice(0, 7);
}

/** The date a rule falls on in a month: its day, or the last one of a shorter month (31 → Feb 28). */
export function occurrenceDate(rule, monthKey) {
  const day = Math.min(31, Math.max(1, parseInt(rule.dayOfMonth, 10) || 1));
  const [y, m] = monthKey.split("-").map(Number);
  return `${monthKey}-${pad2(Math.min(day, new Date(y, m, 0).getDate()))}`;
}

/**
 * Dates a "day N of every month" rule is owed for: from firstOpenMonth up to
 * today, oldest first, as { monthKey, dateISO }. Nothing before the rule's startISO
 * counts. At most `max` per run; the rest follow on the next run.
 */
export function dueOccurrences(rule, today, max = 12) {
  const start = DATE_RE.test(rule.startISO || "") ? rule.startISO : "";
  const lastMonth = today.slice(0, 7);
  const out = [];
  for (let key = firstOpenMonth(rule, today); key <= lastMonth && out.length < max; key = monthAfter(key)) {
    const dateISO = occurrenceDate(rule, key);
    if (dateISO > today || (start && dateISO < start)) continue;
    out.push({ monthKey: key, dateISO });
  }
  return out;
}

/**
 * Whether that date already has this rule's record: its own, or one that was entered by
 * hand (or by an older version of the app) with the same date, category, amount and note.
 * A record that belongs to another rule or a subscription doesn't count, and one entered
 * by hand stands in for one rule only: of two identical rules (two phone lines at the
 * same price), the second still makes its own record. `rules` are all the rules, oldest
 * first.
 */
export function alreadyRecorded(rule, { monthKey, dateISO }, transactions, rules = [rule]) {
  const cents = (v) => Math.round(Number(v) * 100);
  const matches = (x) =>
    x.categoryId === rule.categoryId && cents(x.amount) === cents(rule.amount) && (x.note || "") === (rule.note || "");
  const onDay = transactions.filter((t) => t.dateISO === dateISO && matches(t));
  const hasOwn = (r) =>
    onDay.some((t) => t.recurringRuleId === r.id) || transactions.some((t) => t.id === recurringTxId(r.id, monthKey));
  if (hasOwn(rule)) return true;

  // A deleted rule's record counts as entered by hand: the rule may have been set up again.
  const ruleIds = new Set(rules.map((r) => r.id));
  const ruleOf = (t) => t.recurringRuleId || /^rec_(.+)_\d{4}-\d{2}$/.exec(t.id)?.[1];
  const spare = onDay.filter((t) => (ruleOf(t) ? !ruleIds.has(ruleOf(t)) : !String(t.id).startsWith("sub_"))).length;

  const older = rules.slice(0, Math.max(0, rules.findIndex((r) => r.id === rule.id)));
  const olderTwins = older.filter((r) =>
    matches(r) && occurrenceDate(r, monthKey) === dateISO && !(r.startISO > dateISO) && !hasOwn(r)
  ).length;
  return spare > olderTwins;
}

export function createRecurring(ctx) {
  const { money, escapeHtml, todayISO, normalizeText, parsePositiveAmount, clamp, categoryLabel, friendlyDbError, showUndoToast, saveInBackground, addItem, deletion, deleteWithUndo, userCollections, firestore } = ctx;
  const { doc, serverTimestamp, batch, runTransaction } = firestore;

  let running = null; // the run under way (a promise)
  let retryAfter = 0; // after a failed run (usually offline), wait before trying again

  // The records tell which months were already recorded by hand.
  const loaded = () => ["recurring", "transactions", "wallets"].every(ctx.arrived);

  function renderRecurringRules() {
    const container = document.getElementById("recurringContainer");
    if (!container) return;
    ctx.fillCategorySelect(document.getElementById("recurringCategory"));
    ctx.recurringWallet.fill();

    if (ctx.recurringRules.length === 0) {
      fillBox(container, `<div class="muted small">${ctx.noneText("recurring", t("No recurring rules yet."))}</div>`);
      return;
    }

    fillBox(container, ctx.recurringRules.map((r) => {
      const typeLabel = r.type === "expense" ? t("Expense") : t("Revenue");
      return `<div class="recurring-card">
        <div class="recurring-info">
          <div class="recurring-name">${escapeHtml(categoryLabel(r))} — ${escapeHtml(r.note || "")}</div>
          <div class="recurring-detail">${[typeLabel, money(r.amount), t("Day {day} each month", { day: clamp(parseInt(r.dayOfMonth, 10) || 1, 1, 31) })].join(" · ")}</div>
          ${ctx.walletSelect("recurring", r)}
        </div>
        <button class="btn btn-danger btn-small" type="button" data-action="delete-recurring" data-id="${escapeHtml(r.id)}">${t("Delete")}</button>
      </div>`;
    }).join(""));
  }

  function addRecurringRule() {
    const catSelect = document.getElementById("recurringCategory");
    const typeSelect = document.getElementById("recurringType");
    const amountInput = document.getElementById("recurringAmount");
    const noteInput = document.getElementById("recurringNote");
    const dayInput = document.getElementById("recurringDay");

    if (!catSelect || !amountInput || !dayInput) return;

    const category = ctx.categories.find((c) => c.id === catSelect.value);
    const type = typeSelect ? typeSelect.value : "expense";
    const amount = parsePositiveAmount(amountInput.value);
    const note = normalizeText(noteInput ? noteInput.value : "");
    const dayOfMonth = clamp(parseInt(dayInput.value, 10) || 1, 1, 31);

    if (!category || amount == null) return;

    // startISO: a rule only owes days from today on (a day-5 rule added on the
    // 20th first records next month's 5th; one added on its own day records today).
    const walletId = ctx.recurringWallet.value;
    addItem(userCollections(ctx.uid).recurring, {
      categoryId: category.id, categoryName: category.name, type, amount, note, dayOfMonth, startISO: todayISO(),
      ...(walletId === undefined ? {} : { walletId }),
    });
    ctx.recurringWallet.pick(undefined);

    amountInput.value = "";
    if (noteInput) noteInput.value = "";
    dayInput.value = "";
    dayInput.closest("details").open = false;
  }

  // Undo puts the rule back as it was, with the last month it was recorded for, so no
  // month is recorded twice or left out.
  function deleteRecurringRule(ruleId) {
    return deleteWithUndo({
      ref: doc(userCollections(ctx.uid).recurring, ruleId),
      find: () => ctx.recurringRules.find((r) => r.id === ruleId),
      question: t("Delete this recurring rule? Records it already added stay."),
      done: t("Recurring rule deleted. Undo?"),
    });
  }

  // Record what one rule owes. The rule and the month records are read from
  // the server inside a transaction, so a stale local copy (another device
  // already recorded the month) can't produce a second record. Resolves to the
  // records created, as document references.
  function catchUpRule(localRule, today) {
    const { recurring: recurringCol, transactions: txCol } = userCollections(ctx.uid);
    const ruleRef = doc(recurringCol, localRule.id);
    return runTransaction(async (tr) => {
      const ruleSnap = await tr.get(ruleRef);
      if (!ruleSnap.exists()) return [];
      const rule = cleaned("recurring", localRule.id, ruleSnap.data());
      const due = dueOccurrences(rule, today);
      if (!due.length) return [];
      const owed = due.filter((o) => !alreadyRecorded(rule, o, ctx.transactions, ctx.recurringRules));
      const refs = owed.map((o) => doc(txCol, recurringTxId(rule.id, o.monthKey)));
      const snaps = [];
      for (const ref of refs) snaps.push(await tr.get(ref)); // every read before any write
      const category = ctx.categories.find((c) => c.id === rule.categoryId);
      const note = rule.note.slice(0, 500); // as long as the database takes
      const walletId = ctx.walletFor(rule);
      const created = [];
      owed.forEach((o, i) => {
        if (snaps[i].exists()) return;
        tr.set(refs[i], {
          categoryId: rule.categoryId,
          categoryName: category ? category.name : (rule.categoryName || ""),
          type: rule.type === "revenue" ? "revenue" : "expense",
          amount: rule.amount,
          note,
          noteLower: note.toLowerCase(),
          tags: [],
          dateISO: o.dateISO,
          ...(walletId === undefined ? {} : { walletId }),
          recurringRuleId: rule.id,
          createdAt: serverTimestamp(),
        });
        created.push(refs[i]);
      });
      const patch = { lastPostedMonth: due[due.length - 1].monthKey };
      if (!rule.startISO) patch.startISO = `${today.slice(0, 7)}-01`;
      tr.update(ruleRef, patch);
      return created;
    });
  }

  // Records every month the rules owe (see dueOccurrences); with nothing owed it writes
  // nothing. Resolves to the number of records added; fails when the server can't be
  // reached, or refused one, which doesn't keep the other rules from theirs.
  // `background`: the app started it, not the user.
  async function recordDue(background) {
    const today = todayISO();
    const rules = ctx.recurringRules;

    // Rules saved before catch-up existed get a start date the first time they
    // are seen, so this month stays owed even if the app isn't opened on the day.
    const unmarked = rules.filter((r) => !r.startISO && !r.lastPostedMonth && !dueOccurrences(r, today).length);
    if (unmarked.length) {
      const { recurring: recurringCol } = userCollections(ctx.uid);
      const writes = batch();
      for (const r of unmarked) writes.update(doc(recurringCol, r.id), { startISO: `${today.slice(0, 7)}-01` });
      writes.commit().catch(() => {});
    }

    const created = [];
    let failed;
    for (const rule of rules) {
      if (!(rule.amount > 0) || !dueOccurrences(rule, today).length) continue; // there is no record of nothing
      try {
        created.push(...(await catchUpRule(rule, today)));
      } catch (err) {
        failed ??= err;
        if (!["permission-denied", "invalid-argument"].includes(err.code)) break; // no server: the next would fail, too
      }
    }
    // Undo removes the records just added. The rule stays marked as recorded for those
    // months, so they aren't added back on the next run.
    if (created.length) {
      showUndoToast({
        background,
        message: background
          ? t("Auto-added {n} recurring transaction(s).", { n: created.length })
          : t("Added {n} recurring transaction(s).", { n: created.length }),
        adds: created,
        onUndo: () => saveInBackground(deletion(...created).commit()),
      });
    }
    if (failed) throw failed;
    return created.length;
  }

  function run(background) {
    running = recordDue(background).finally(() => { running = null; });
    return running;
  }

  /**
   * Catches up by itself; cheap and safe to call whenever data changes. After a failed run
   * (transactions need the server) it waits a minute, unless `force`: the app just came
   * back online or to the foreground.
   */
  function autoRun({ force = false } = {}) {
    if (!ctx.uid || !loaded() || running) return;
    if (!force && Date.now() < retryAfter) return;
    run(true).then(() => { retryAfter = 0; }, () => { retryAfter = Date.now() + 60000; });
  }

  // The result shows beside the button: the top of the page is out of sight from there.
  function showRunStatus(say) {
    const el = document.getElementById("recurringStatus");
    setText(el, say);
    if (el.textContent) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  async function runDueRecurring() {
    if (!loaded()) return showRunStatus(ctx.stillLoading);
    if (!ctx.recurringRules.length) return showRunStatus(() => t("No recurring rules yet."));
    const btn = document.getElementById("runRecurringBtn");
    btn.disabled = true;
    showRunStatus(() => t("Working…"));
    try {
      await running?.catch(() => {}); // one the app started by itself
      const added = await run(false);
      showRunStatus(() => (added
        ? t("Added {n} recurring transaction(s).", { n: added })
        : t("All recurring transactions are recorded up to today.")));
    } catch (err) {
      showRunStatus(() => friendlyDbError(err));
    } finally {
      btn.disabled = false;
    }
  }

  return {
    renderRecurringRules, addRecurringRule, deleteRecurringRule, runDueRecurring, showRunStatus,
    autoRun,
  };
}
