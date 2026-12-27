import {
  initFirebase,
  watchAuth,
  signOutUser,
  allChangesSent,
  signUpWithEmailPassword,
  signInWithEmailPassword,
  sendPasswordReset,
  signInWithGoogle,
  userCollections,
  firestoreApi,
} from "./firebase.js?v=11";

import {
  todayISO,
  dateObjToISO,
  currentMonthValue,
  dateFromISO,
  daysBetween,
  debounce,
  parsePositiveAmount,
  normalizeText,
  clamp,
  escapeHtml,
  parseTags,
  icon,
  roundMoney,
  percentOf,
  monthlyBudgetFor,
  isRealDate,
  addAmountKey,
  amountKeysToCents,
  centsText,
  pastedAmountCents,
  csvCell,
  isComposingKey,
  readSetting,
  saveSetting,
  searchable,
} from "./utils.js?v=13";

import { createDebts } from "./js/features/debts.js?v=12";
import { createSubscriptions } from "./js/features/subscriptions.js?v=12";
import { createGoals } from "./js/features/goals.js?v=13";
import { createTargets } from "./js/features/targets.js?v=12";
import { createTemplates } from "./js/features/templates.js?v=13";
import { createReceipts } from "./js/features/receipts.js?v=14";
import { createDraft } from "./js/features/draft.js?v=1";
import { createRecurring } from "./js/features/recurring.js?v=12";
import { createUpcoming } from "./js/features/upcoming.js?v=12";
import { createAssistant } from "./js/features/assistant.js?v=9";
import { createReport } from "./js/features/report.js?v=6";
import { periodOf, periodBefore, recordsIn, sumUp, forecastMonth, forecastSpending } from "./js/totals.js?v=4";
import { t, initLang, getLang, setLang, setText, translateDom, locale } from "./js/i18n.js?v=12";
import { parseBackup, missingContributions, exportRecord, cleanCurrencySymbol } from "./js/backup.js?v=8";
import { readReceipt } from "./js/receipt-text.js?v=2";
import { createFollowRecords } from "./js/follow-records.js?v=1";
import { isIosHomeScreenApp } from "./js/google-signin.js?v=1";

const firestore = firestoreApi();
const { arrayUnion, doc, getDoc, setDoc, updateDoc, onSnapshot, orderBy, query, serverTimestamp, batch } = firestore;

const els = {
  authStatus: document.getElementById("authStatus"),
  txFormError: document.getElementById("txFormError"),
  editTxError: document.getElementById("editTxError"),
  sidebarAccount: document.getElementById("sidebarAccount"),
  themeToggleBtn: document.getElementById("themeToggleBtn"),
  signOutBtn: document.getElementById("signOutBtn"),
  configCard: document.getElementById("configCard"),
  configWarning: document.getElementById("configWarning"),

  authCard: document.getElementById("authCard"),
  authForm: document.getElementById("authForm"),
  authEmail: document.getElementById("authEmail"),
  authPassword: document.getElementById("authPassword"),
  signUpBtn: document.getElementById("signUpBtn"),
  signInBtn: document.getElementById("signInBtn"),
  googleBtn: document.getElementById("googleBtn"),
  forgotPasswordBtn: document.getElementById("forgotPasswordBtn"),
  authNote: document.getElementById("authNote"),
  authError: document.getElementById("authError"),

  appContent: document.getElementById("appContent"),
  appError: document.getElementById("appError"),
  appErrorText: document.getElementById("appErrorText"),
  undoToast: document.getElementById("undoToast"),
  undoText: document.getElementById("undoText"),
  undoBtn: document.getElementById("undoBtn"),
  confirmBackdrop: document.getElementById("confirmBackdrop"),
  confirmToast: document.getElementById("confirmToast"),
  confirmText: document.getElementById("confirmText"),
  confirmYesBtn: document.getElementById("confirmYesBtn"),
  confirmNoBtn: document.getElementById("confirmNoBtn"),

  categoryForm: document.getElementById("categoryForm"),
  categoryName: document.getElementById("categoryName"),
  categoryBudget: document.getElementById("categoryBudget"),
  categoryPeriod: document.getElementById("categoryPeriod"),
  categoryBudgetHint: document.getElementById("categoryBudgetHint"),
  categoryTbody: document.getElementById("categoryTbody"),
  categorySubmitBtn: document.getElementById("categorySubmitBtn"),
  cancelCategoryEdit: document.getElementById("cancelCategoryEdit"),

  budgetMonth: document.getElementById("budgetMonth"),
  budgetScope: document.getElementById("budgetScope"),

  txForm: document.getElementById("txForm"),
  txCategory: document.getElementById("txCategory"),
  txType: document.getElementById("txType"),
  txAmount: document.getElementById("txAmount"),
  txNote: document.getElementById("txNote"),
  txTags: document.getElementById("txTags"),
  txDate: document.getElementById("txDate"),
  txTbody: document.getElementById("txTbody"),
  txSubmitBtn: document.getElementById("txSubmitBtn"),
  saveTemplateBtn: document.getElementById("saveTemplateBtn"),
  templateChipsWrap: document.getElementById("templateChipsWrap"),
  templateChips: document.getElementById("templateChips"),
  templateManageList: document.getElementById("templateManageList"),
  toggleBudgetAlertsBtn: document.getElementById("toggleBudgetAlertsBtn"),
  budgetAlertsStatus: document.getElementById("budgetAlertsStatus"),

  txPageInfo: document.getElementById("txPageInfo"),
  txPrevBtn: document.getElementById("txPrevBtn"),
  txNextBtn: document.getElementById("txNextBtn"),

  searchInput: document.getElementById("searchInput"),
  clearSearchBtn: document.getElementById("clearSearchBtn"),
  exportCsvBtn: document.getElementById("exportCsvBtn"),
  filterDateFrom: document.getElementById("filterDateFrom"),
  filterDateTo: document.getElementById("filterDateTo"),
  filterType: document.getElementById("filterType"),
  filterCategory: document.getElementById("filterCategory"),
  filterMinAmount: document.getElementById("filterMinAmount"),
  filterMaxAmount: document.getElementById("filterMaxAmount"),
  filterTag: document.getElementById("filterTag"),
  clearFiltersBtn: document.getElementById("clearFiltersBtn"),
  filterSummary: document.getElementById("filterSummary"),
  todayBtn: document.getElementById("todayBtn"),
  noteSuggestions: document.getElementById("noteSuggestions"),
  duplicateWarning: document.getElementById("duplicateWarning"),
  expenseTrend: document.getElementById("expenseTrend"),
  revenueTrend: document.getElementById("revenueTrend"),
  projectionRow: document.getElementById("projectionRow"),
  dailyAvgExpense: document.getElementById("dailyAvgExpense"),
  projectedExpense: document.getElementById("projectedExpense"),
  daysLeft: document.getElementById("daysLeft"),

  assistantFab: document.getElementById("assistantFab"),
  assistantBarBtn: document.getElementById("assistantBarBtn"),
  assistantPanel: document.getElementById("assistantPanel"),
  quickAddFab: document.getElementById("quickAddFab"),
  closeAssistant: document.getElementById("closeAssistant"),
  assistantChat: document.getElementById("assistantChat"),
  assistantInput: document.getElementById("assistantInput"),
  assistantMicBtn: document.getElementById("assistantMicBtn"),
  assistantSendBtn: document.getElementById("assistantSendBtn"),

  statsRange: document.getElementById("statsRange"),
  statsDateField: document.getElementById("statsDateField"),
  statsAnchorDate: document.getElementById("statsAnchorDate"),
  statsMonthField: document.getElementById("statsMonthField"),
  statsMonth: document.getElementById("statsMonth"),
  statsYearField: document.getElementById("statsYearField"),
  statsYear: document.getElementById("statsYear"),
  refreshStatsBtn: document.getElementById("refreshStatsBtn"),
  statsRangeLabel: document.getElementById("statsRangeLabel"),
  statsChart: document.getElementById("statsChart"),
  statsChartMessage: document.getElementById("statsChartMessage"),
  totalExpense: document.getElementById("totalExpense"),
  totalRevenue: document.getElementById("totalRevenue"),
  netTotal: document.getElementById("netTotal"),
  statsTbody: document.getElementById("statsTbody"),

  editTxModal: document.getElementById("editTxModal"),
  editTxForm: document.getElementById("editTxForm"),
  editTxCategory: document.getElementById("editTxCategory"),
  editTxType: document.getElementById("editTxType"),
  editTxAmount: document.getElementById("editTxAmount"),
  editTxNote: document.getElementById("editTxNote"),
  editTxTags: document.getElementById("editTxTags"),
  editTxDate: document.getElementById("editTxDate"),
  editTxSaveBtn: document.getElementById("editTxSaveBtn"),
  editTxCancelBtn: document.getElementById("editTxCancelBtn"),
  editTxDeleteBtn: document.getElementById("editTxDeleteBtn"),
  closeEditModal: document.getElementById("closeEditModal"),

  budgetRecordsModal: document.getElementById("budgetRecordsModal"),
  budgetRecordsTitle: document.getElementById("budgetRecordsTitle"),
  budgetRecordsMeta: document.getElementById("budgetRecordsMeta"),
  budgetRecordsSummary: document.getElementById("budgetRecordsSummary"),
  budgetRecordsTbody: document.getElementById("budgetRecordsTbody"),
  closeBudgetRecordsModal: document.getElementById("closeBudgetRecordsModal"),
  budgetRecordsSearch: document.getElementById("budgetRecordsSearch"),
  budgetRecordsPageInfo: document.getElementById("budgetRecordsPageInfo"),
  budgetRecordsPrevBtn: document.getElementById("budgetRecordsPrevBtn"),
  budgetRecordsNextBtn: document.getElementById("budgetRecordsNextBtn"),
  budgetRecordsDateFilter: document.getElementById("budgetRecordsDateFilter"),
  budgetRecordsClearDate: document.getElementById("budgetRecordsClearDate"),

  autoCategorySuggestion: document.getElementById("autoCategorySuggestion"),
  scanReceiptBtn: document.getElementById("scanReceiptBtn"),
  receiptModal: document.getElementById("receiptModal"),
  closeReceiptModal: document.getElementById("closeReceiptModal"),
  receiptVideo: document.getElementById("receiptVideo"),
  receiptCanvas: document.getElementById("receiptCanvas"),
  receiptPreview: document.getElementById("receiptPreview"),
  receiptCameraBtn: document.getElementById("receiptCameraBtn"),
  receiptFileInput: document.getElementById("receiptFileInput"),
  receiptCaptureBtn: document.getElementById("receiptCaptureBtn"),
  receiptStatus: document.getElementById("receiptStatus"),
  receiptResult: document.getElementById("receiptResult"),
  receiptAmountResult: document.getElementById("receiptAmountResult"),
  receiptTextResult: document.getElementById("receiptTextResult"),
  receiptApplyBtn: document.getElementById("receiptApplyBtn"),
  receiptRetryBtn: document.getElementById("receiptRetryBtn"),
  recordsLoading: document.getElementById("recordsLoading"),
  backupStatus: document.getElementById("backupStatus"),
  backupError: document.getElementById("backupError"),
  insightsContent: document.getElementById("insightsContent"),
  refreshInsightsBtn: document.getElementById("refreshInsightsBtn"),
  currencySymbolInput: document.getElementById("currencySymbolInput"),
  targetCurrentAge: document.getElementById("targetCurrentAge"),
};

let ChartJs = null;
let statsChartInstance = null;
let editingCategoryId = null;
let editingTransactionId = null;
let lastUsedCategoryId = readSetting("accountBook.lastCategory");
let openBudgetRecordsCategoryId = "";
let budgetRecordsPage = 1;
let budgetRecordsSearchTerm = "";
let budgetRecordsDateFilter = "";
const BUDGET_RECORDS_PAGE_SIZE = 10;

// User settings
let currencySymbol = "";
let savingsGoals = [];
let targets = [];
let recurringRules = [];
let templates = [];
let debts = [];
let subscriptions = [];

let budgetAlertsEnabled = readSetting("accountBook.budgetAlerts") === "on";

// Chart.js 4.4.1 (UMD build, MIT licence, unmodified from npm) is served from
// this site, so charts don't depend on a CDN and work offline once the service
// worker has the file. It is loaded the first time Statistics or Dashboard opens.
const CHART_JS_URL = "./vendor/chart.umd.js?v=4.4.1";
let chartJsLoading = null;

function loadClassicScript(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => { el.remove(); reject(new Error(`Failed to load ${src}`)); };
    document.head.appendChild(el);
  });
}

function ensureChartJs() {
  if (ChartJs) return Promise.resolve(ChartJs);
  if (!chartJsLoading) {
    chartJsLoading = (async () => {
      if (!globalThis.Chart) {
        try {
          await loadClassicScript(CHART_JS_URL);
        } catch {
          // Same version from a CDN as a last resort (ES module build).
          const mod = await import("https://esm.sh/chart.js@4.4.1");
          const Chart = mod.Chart || mod.default;
          if (mod.registerables && typeof Chart?.register === "function") Chart.register(...mod.registerables);
          return (ChartJs = Chart);
        }
      }
      return (ChartJs = globalThis.Chart); // the UMD build registers all chart types itself
    })().catch((err) => {
      chartJsLoading = null; // allow a retry next time
      throw err;
    });
  }
  return chartJsLoading;
}

function setStatsChartMessage(message) {
  if (!els.statsChartMessage || !els.statsChart) return;
  const msg = (message || "").trim();
  if (!msg) {
    els.statsChartMessage.hidden = true;
    els.statsChart.style.visibility = "visible";
    return;
  }

  els.statsChartMessage.textContent = msg;
  els.statsChartMessage.hidden = false;
  els.statsChart.style.visibility = "hidden";
}

function cssVar(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

const THEME_KEY = "accountBook.theme";

function applyTheme(theme) {
  const normalized = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = normalized;
  saveSetting(THEME_KEY, normalized);

  const isDark = normalized === "dark";
  if (els.themeToggleBtn) {
    els.themeToggleBtn.setAttribute("aria-pressed", String(isDark));
    els.themeToggleBtn.innerHTML = isDark ? icon("sun") : icon("moon");
    els.themeToggleBtn.title = isDark ? t("Switch to light mode") : t("Switch to dark mode");
  }

  // Browser chrome (and the Android status bar) takes the header colour of the active theme.
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    const headerBg = getComputedStyle(document.documentElement).getPropertyValue("--header-bg").trim();
    themeColorMeta.setAttribute("content", headerBg || (isDark ? "#121826" : "#ffffff"));
  }

  // The charts take their colours from the theme.
  renderStats();
  renderTrendChart();
  renderCashflowChart();
}

function initTheme() {
  const saved = readSetting(THEME_KEY);
  if (saved === "dark" || saved === "light") {
    applyTheme(saved);
    return;
  }

  const prefersDark =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(prefersDark ? "dark" : "light");
}

function money(n) {
  return `${currencySymbol}${roundMoney(n).toFixed(2)}`;
}

/* Stable colour derived from a category id, so any number of user categories
   gets a distinct, repeatable colour that stays the same across the stats
   chips, the breakdown donut and the trend chart. */
function categoryColor(id) {
  let hash = 0;
  const key = String(id || "");
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  // Golden-angle steps keep neighbouring hashes far apart on the colour wheel.
  const hue = Math.round(hash * 137.508) % 360;
  const sat = 62 + (hash % 3) * 8;
  const light = 50 + ((hash >> 2) % 3) * 6;
  return `hsl(${hue} ${sat}% ${light}%)`;
}

/**
 * The month a month field holds, or this month. (Where a browser has no month picker, the
 * field is plain text and holds whatever was typed.)
 */
const monthIn = (field) => (/^(19|20)\d\d-(0[1-9]|1[0-2])$/.test(field.value) ? field.value : currentMonthValue());

/** The month chosen on the Budget page, as the date budgets are looked at from. */
const budgetMonthDate = () => dateFromISO(`${monthIn(els.budgetMonth)}-01`);

/**
 * The first month a monthly budget applies to, as a "YYYY-MM" string. Derived
 * from the earliest key in `monthlyBudgets`, i.e. the month the budget was
 * first set. Months before this predate the budget. Returns null for legacy
 * categories with no per-month map (they apply to every month, as before).
 */
function budgetStartMonthValue(category) {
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
function isBudgetActive(category, date) {
  const start = budgetStartMonthValue(category);
  return !start || (category.budgetPeriod || "month") !== "month" || currentMonthValue(date) >= start;
}

/**
 * A category's budget in the month of `date`. Monthly categories carry an amount per month
 * in `monthlyBudgets` (keyed "YYYY-MM"). A month without its own uses the latest earlier
 * month's, so changing October changes October onward but never September; before its first
 * month there is no budget (0). Categories saved without amounts per month, and yearly and
 * lifetime budgets, use the base `budget`.
 */
function effectiveBudgetFor(category, date) {
  const base = Number(category.budget) || 0;
  if ((category.budgetPeriod || "month") !== "month") return base;
  if (!isBudgetActive(category, date)) return 0;
  return monthlyBudgetFor(category.monthlyBudgets, currentMonthValue(date)) ?? base;
}

/**
 * Where a category's budget stands in the period that `date` is in: that month, that year
 * or all time (no `period`). Income in the category (a refund) gives back what was spent.
 */
function budgetStatus(category, date) {
  const unit = category.budgetPeriod || "month";
  const period = unit === "lifetime" ? null : periodOf(unit, date);
  const records = recordsIn(period, transactions.filter((tx) => tx.categoryId === category.id));
  const { expense: spent, revenue: income, net } = sumUp(records);
  const budget = effectiveBudgetFor(category, date);
  const used = Math.max(0, roundMoney(spent - income));
  return { category, unit, period, records, spent, income, net, budget, used, pct: percentOf(used, budget), left: roundMoney(budget + net) };
}

/** Every budget, as it stands now: this month's, this year's, or the lifetime one. */
const currentBudgets = () => categories.map((c) => budgetStatus(c, new Date())).filter((b) => b.budget > 0);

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

const LEVEL_ICONS = { warn: "zap", full: "check", over: "warn" };

/**
 * Spending per category, largest first. Records of a deleted category count under the name
 * they were saved with.
 */
function spendingByCategory(records) {
  const byName = new Map();
  for (const tx of records) {
    if (tx.type !== "expense") continue;
    const name = categoryLabel(tx);
    if (!byName.has(name)) {
      byName.set(name, { id: categories.find((c) => c.name === name)?.id ?? tx.categoryId, name, amount: 0 });
    }
    byName.get(name).amount += tx.amount;
  }
  return [...byName.values()].map((c) => ({ ...c, amount: roundMoney(c.amount) })).sort((a, b) => b.amount - a.amount);
}

const amountsByName = (records) => new Map(spendingByCategory(records).map((c) => [c.name, c.amount]));

/** The doughnut: `spending` as spendingByCategory returns it, adding up to `total`. */
async function renderStatsChart(spending, total) {
  const Chart = await ensureChartJs().catch(() => null);
  statsChartInstance?.destroy();
  statsChartInstance = null;
  if (!Chart || !spending.length) {
    setStatsChartMessage(Chart ? t("No expense data in this range.") : t("Chart unavailable."));
    return;
  }

  const text = cssVar("--text", "rgba(255,255,255,0.92)");
  const border = cssVar("--border", "rgba(255,255,255,0.12)");

  const ctx = els.statsChart.getContext("2d");
  if (!ctx) return;

  const data = {
    labels: spending.map((c) => c.name),
    datasets: [
      {
        data: spending.map((c) => c.amount),
        backgroundColor: spending.map((c) => categoryColor(c.id).replace(")", " / 0.85)")),
        borderColor: border,
        borderWidth: 1,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "66%",
    layout: { padding: 4 },
    plugins: {
      // No legend inside the chart: with many categories it took most of the
      // space. The Category Breakdown chips below use the same colours.
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (context) => {
            const val = context.parsed;
            return `${context.label}: ${money(val)} (${Math.round(percentOf(val, total))}%)`;
          },
        },
      },
    },
  };

  // "Total" and the amount in the doughnut's hole, sized from the hole itself
  // so the amount never runs over the ring, whatever the screen size or total.
  const centerTextPlugin = {
    id: "donutCenterText",
    afterDraw(chart) {
      const arc = chart.getDatasetMeta(0)?.data?.[0];
      if (!arc) return;
      const { x, y, innerRadius } = arc.getProps(["x", "y", "innerRadius"], true);
      if (!(innerRadius > 0)) return;
      const c = chart.ctx;
      const amount = money(total);
      const numberFont = (px) => `700 ${px}px 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace`;
      const maxWidth = innerRadius * 1.6; // stays inside the hole with a margin
      let size = Math.min(28, Math.floor(innerRadius * 0.4));
      c.save();
      c.font = numberFont(size);
      while (size > 9 && c.measureText(amount).width > maxWidth) {
        size -= 1;
        c.font = numberFont(size);
      }
      const labelSize = Math.max(10, Math.round(size * 0.5));
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = text;
      c.fillText(amount, x, y + labelSize * 0.6);
      c.font = `600 ${labelSize}px Inter, system-ui, -apple-system, sans-serif`;
      c.globalAlpha = 0.7;
      c.fillText(t("Total"), x, y - size * 0.6);
      c.restore();
    },
  };

  try {
    statsChartInstance = new Chart(ctx, {
      type: "doughnut",
      data,
      options,
      plugins: [centerTextPlugin],
    });
    setStatsChartMessage("");
  } catch {
    setStatsChartMessage(t("Chart unavailable."));
  }
}

/** Fills the year list: this year, and every other year that has records. */
function fillStatsYears() {
  const thisYear = String(new Date().getFullYear());
  const found = new Set([thisYear]);
  for (const tx of transactions) {
    const [, year] = /^((?:19|20)\d\d)-/.exec(tx.dateISO) || [];
    if (year) found.add(year);
  }
  const years = [...found].sort().reverse();
  if (years.join() === [...els.statsYear.options].map((o) => o.value).join()) return;
  const chosen = found.has(els.statsYear.value) ? els.statsYear.value : thisYear;
  els.statsYear.replaceChildren(...years.map((y) => new Option(y, y)));
  els.statsYear.value = chosen;
}

function renderBudgetScopeLabel() {
  const month = monthIn(els.budgetMonth);
  els.budgetScope.textContent = t("Budget month: {month} • Yearly budgets: {year}", { month, year: month.slice(0, 4) });
}

function setStatsInputVisibility() {
  const range = els.statsRange.value;
  els.statsDateField.hidden = range !== "week";
  els.statsMonthField.hidden = range !== "month";
  els.statsYearField.hidden = range !== "year";
}

// In-memory state
let uid = null;

/** @type {Array<{id:string,name:string,budget:number,createdAt:any}>} */
let categories = [];

/** @type {Array<{id:string,categoryId:string,categoryName:string,type:'expense'|'revenue',amount:number,note:string,dateISO:string,createdAt:any}>} */
let transactions = [];

let searchTerm = "";
let activeCategoryId = "";

// ─── Shared context for extracted feature modules ───────────────────────────
// Live getters expose the core's current state without copying; helpers + a
// firestore bag are passed by reference. Modules read ctx.* and write through
// Firestore — the core's onSnapshot listeners refresh state and re-render.
const ctx = {
  get transactions() { return transactions; },
  get categories() { return categories; },
  get debts() { return debts; },
  get subscriptions() { return subscriptions; },
  get savingsGoals() { return savingsGoals; },
  get targets() { return targets; },
  get recurringRules() { return recurringRules; },
  get templates() { return templates; },
  get uid() { return uid; },
  get currencySymbol() { return currencySymbol; },
  get lastUsedCategoryId() { return lastUsedCategoryId; },
  els,
  money,
  icon,
  escapeHtml,
  todayISO,
  normalizeText,
  parsePositiveAmount,
  clamp,
  setAppError,
  friendlyDbError,
  showUndoToast,
  showConfirmToast,
  saveInBackground,
  addItem,
  deletion,
  deleteWithUndo,
  saveFile,
  saveTransaction,
  openEditModal,
  showFormError,
  categoryLabel,
  fillCategorySelect,
  checkForm,
  keepDraft,
  arrived,
  noneText,
  stillLoading,
  userCollections,
  allChangesSent,
  firestore,
  get refresh() { return renderAll; },
};

// Feature modules (extracted from this file incrementally)
const { renderDebts, addDebt, settleDebt, reopenDebt, deleteDebt } = createDebts(ctx);
const { renderSubscriptions, addSubscription, paySubscription, cancelSubscription, reactivateSubscription, deleteSubscription } = createSubscriptions(ctx);
const goals = createGoals(ctx);
const { renderSavingsGoals, addSavingsGoal, deleteSavingsGoal, openContribute, cancelContribute, toggleHistory, captureDraft, submitContribution, deleteContribution } = goals;
const { renderTargets, addTarget, toggleTarget, deleteTarget, editTarget, cancelEditTarget, saveTarget, setCurrentAge, getCurrentAge } = createTargets(ctx);
const { renderTemplates, saveCurrentAsTemplate, applyTemplate, deleteTemplate } = createTemplates(ctx);
const receipts = createReceipts(ctx);
const draft = createDraft(ctx, receipts);
const { queuePendingReceipts, removePendingAt, openReceiptViewer, closeReceiptViewer, addReceiptsFromViewer, deleteReceiptFromViewer, openLightbox, closeLightbox } = receipts;
const recurring = createRecurring(ctx);
const { renderRecurringRules, addRecurringRule, deleteRecurringRule, runDueRecurring } = recurring;
const { renderUpcoming } = createUpcoming(ctx);
const assistant = createAssistant(ctx);
const report = createReport(ctx);
const followRecords = createFollowRecords(ctx);

// Advanced Record List filters
let filters = {
  dateFrom: "",
  dateTo: "",
  type: "",
  category: "",
  minAmount: "",
  maxAmount: "",
  tag: "",
};

const TX_PAGE_SIZE = 10;
let txPage = 1;

function setWarning(text) {
  els.configWarning.textContent = text;
  els.configWarning.hidden = !text;
  if (els.configCard) els.configCard.hidden = !text;
}

/** Shows a message, or hides the last one. `say` returns the text (see setText in i18n.js). */
function showMessage(el, say = () => "", box = el) {
  setText(el, say);
  box.hidden = !el.textContent;
}

function setAuthError(say) {
  showMessage(els.authError, say);
  showMessage(els.authNote);
}

function setAppError(say) {
  showMessage(els.appErrorText, say, els.appError);
}

// Problems with a form show next to its buttons, where the user is looking (the
// page-level error line is off-screen on a phone).
function showFormError(say, el = els.txFormError) {
  showMessage(el, say);
}

function setAuthStatus(text) {
  els.authStatus.textContent = text;
  // Phones hide the header label to keep the header on one row; the side menu shows it.
  if (els.sidebarAccount) els.sidebarAccount.textContent = text;
}

// ─── Undo toast ───
// One at a time, for five seconds. While a form is open the toast would lie over its
// buttons, so it hides with its clock stopped, and comes back when the form closes.
const UNDO_MS = 5000;
const FORM_DIALOGS = ["editTxModal", "receiptModal", "receiptViewerModal"];
let undoToast = null; // { message, onUndo, onExpire, left, since, timer }
const undoQueue = []; // toasts the app raised by itself, waiting for their turn

// Closes the Undo toast. Unless the change was just undone, the toast's
// `onExpire` runs: the change is now final (used to remove a deleted record's
// photos only once Undo is no longer possible).
function clearUndoToast({ undone = false } = {}) {
  const toast = undoToast;
  undoToast = null;
  if (els.undoToast) els.undoToast.hidden = true;
  if (!toast) return;
  clearTimeout(toast.timer);
  if (!undone && toast.onExpire) Promise.resolve().then(toast.onExpire).catch(() => {});
  // Not at once: a tap meant for this toast's Undo mustn't land on the next one's.
  if (undoQueue.length) setTimeout(() => { if (!undoToast && undoQueue.length) openUndoToast(undoQueue.shift()); }, 700);
}

function openUndoToast(toast) {
  clearUndoToast();
  undoToast = { ...toast, left: UNDO_MS, since: 0, timer: null };
  els.undoText.textContent = toast.message;
  syncUndoToast();
}

// Shows the toast, or hides it and stops its clock while a form is open.
function syncUndoToast() {
  if (!undoToast) return;
  const covered = FORM_DIALOGS.some((id) => document.getElementById(id)?.hidden === false);
  if (covered === !undoToast.timer) return;
  els.undoToast.hidden = covered;
  if (covered) {
    clearTimeout(undoToast.timer);
    undoToast.timer = null;
    undoToast.left = Math.max(2000, undoToast.left - (performance.now() - undoToast.since));
  } else {
    undoToast.since = performance.now();
    undoToast.timer = setTimeout(clearUndoToast, undoToast.left);
  }
}

function undoLastChange() {
  const toast = undoToast;
  if (!toast) return;
  clearUndoToast({ undone: true });
  try {
    toast.onUndo();
  } catch (err) {
    saveFailed(err);
  }
}

/**
 * Offers Undo for a change just made. `background`: the app made it by itself (recurring
 * records), so it waits its turn instead of taking the place of the Undo the user may be
 * about to tap.
 */
function showUndoToast({ message, onUndo, onExpire, background = false }) {
  const toast = { message, onUndo, onExpire };
  if (background && undoToast) undoQueue.push(toast);
  else openUndoToast(toast);
}

// ─── "Are you sure?" prompt ───
let answerConfirm = null; // answers the prompt that is open
let askedFrom = null; // where the focus was: after a No it goes back there

function closeConfirm(answer) {
  const resolve = answerConfirm;
  answerConfirm = null;
  els.confirmBackdrop.hidden = true;
  els.confirmToast.hidden = true;
  if (!answer && askedFrom?.isConnected) askedFrom.focus({ preventScroll: true });
  askedFrom = null;
  resolve?.(answer);
}

function clearConfirmToast() {
  closeConfirm(false);
}

/**
 * Asks before something is deleted or replaced; resolves to the answer. Nothing behind
 * the prompt can be tapped meanwhile. `confirmLabel` names the confirm button (default
 * "Delete"); `danger: false` makes it a normal button for actions that don't remove
 * anything.
 */
function showConfirmToast(message, { confirmLabel, danger = true } = {}) {
  clearConfirmToast();
  els.confirmText.textContent = message;
  els.confirmYesBtn.textContent = confirmLabel || t("Delete");
  els.confirmYesBtn.classList.toggle("btn-danger", danger);
  els.confirmBackdrop.hidden = false;
  els.confirmToast.hidden = false;
  askedFrom = document.activeElement;
  els.confirmNoBtn.focus();
  return new Promise((resolve) => { answerConfirm = resolve; });
}

// ─── Saving ───

/**
 * Lets a write finish by itself. Offline it only does once the server has it, which may
 * be hours later, while the screen shows the change at once from the local copy: a form
 * must close or clear without waiting, or its button looks dead and a second tap saves
 * twice. A write the server refuses is undone on screen, and the reason shown.
 *
 * `added` is the new item it adds, if any: see addItem().
 */
function saveInBackground(write, added) {
  write.catch(async (err) => {
    if (added && err.code === "permission-denied" && (await hasArrived(added))) return;
    saveFailed(err);
  });
}

/**
 * Saves a new item in a list, with the time the server gets it, and returns its reference.
 *
 * When the connection drops before the phone hears that a write has arrived, Firebase sends
 * it again later. A new item is refused the second time (isSentAgain() in firestore.rules):
 * it would undo what another device did with it since. Then there is nothing to report.
 */
function addItem(list, data) {
  const ref = doc(list);
  saveInBackground(setDoc(ref, { ...data, createdAt: serverTimestamp() }), ref);
  return ref;
}

/** Whether the server has had this item: it is there, or was deleted since. */
async function hasArrived(ref) {
  const found = await Promise.all([ref, deletionNote(ref)].map((r) => getDoc(r).catch(() => null)));
  return found.some((snap) => snap?.exists());
}

const deletionNote = (ref) => doc(userCollections(uid).deleted, ref.id);

/**
 * A batch of writes that deletes these items, each with a note that it was deleted: without
 * the note, an item would come back when the device it was added on sends it again.
 */
function deletion(...refs) {
  const writes = batch();
  for (const ref of refs) {
    writes.delete(ref);
    writes.set(deletionNote(ref), { at: serverTimestamp() });
  }
  return writes;
}

function saveFailed(err) {
  // "unavailable" isn't about the connection here: the phone's own copy couldn't be written.
  if (err.code === "unavailable" || hasStopped(err)) offerReload();
  else setAppError(() => friendlyDbError(err));
}

// When the storage fails under Firebase (an iPhone can take it away from an app in the
// background) it stops for good: every call throws from then on.
const hasStopped = (err) => String(err?.message).includes("INTERNAL ASSERTION FAILED");
const storageFailed = () => t("This device's storage failed, so the last change may not be saved. Reload the app, then check.");

async function offerReload() {
  if (await showConfirmToast(storageFailed(), { confirmLabel: t("Reload"), danger: false })) location.reload();
}

// Without this, a tap on Record or Delete would then do nothing at all.
function onUncaught({ reason, error }) {
  if (hasStopped(reason ?? error)) offerReload();
}

// An item from a listener as a document to write back. One added while offline has no
// server time yet; stored like that, it would drop out of every list sorted by time.
function restorable({ id, ...item }) {
  const data = stripUndefined(item);
  for (const key of ["createdAt", "updatedAt", "settledAt", "cancelledAt"]) {
    if (data[key] === null) data[key] = serverTimestamp();
  }
  return data;
}

/**
 * Asks `question`, deletes the document `ref` and offers Undo, which writes it back.
 * `find` returns the item as the screen has it. Resolves to whether it was deleted.
 */
async function deleteWithUndo({ ref, find, question, done, onDelete, onUndo, onExpire }) {
  setAppError();
  if (!(await showConfirmToast(question))) return false;
  const item = find();
  if (!item) return false; // deleted on another device meanwhile
  const data = restorable(item);
  onDelete?.();
  saveInBackground(deletion(ref).commit());
  showUndoToast({
    message: done,
    onUndo: () => {
      onUndo?.();
      const writes = batch();
      writes.set(ref, { ...data, updatedAt: serverTimestamp() });
      writes.delete(deletionNote(ref));
      saveInBackground(writes.commit());
    },
    onExpire,
  });
  return true;
}

function stripUndefined(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (Array.isArray(value)) return value.map(stripUndefined);
  if (typeof value !== "object") return value;
  // Keep Firestore Timestamps (and Dates) as they are: copied into a plain map,
  // a restored record's createdAt would no longer sort with the others.
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    const cleaned = stripUndefined(v);
    if (cleaned !== undefined) out[k] = cleaned;
  }
  return out;
}

function friendlyDbError(err) {
  const code = err?.code || "";
  if (code === "permission-denied") {
    return t("Permission denied by Firestore Rules. Check that you’re signed in and that your Firestore rules allow read/write for this user.");
  }
  if (code === "unauthenticated") {
    return t("You’re signed out. Please sign in again.");
  }
  if (code === "unavailable") {
    return t("Firestore is temporarily unavailable (network/offline). Check your connection and try again.");
  }
  if (code === "resource-exhausted") {
    return t("Quota exceeded (resource exhausted). Try again later or check Firebase usage/quota.");
  }
  if (code === "not-found") {
    return t("Item not found (it may have been deleted on another device).");
  }
  if (hasStopped(err)) return storageFailed();
  // Not the error's own text: that is English, and written for developers.
  const reason = code || err?.name;
  return t("Operation failed.") + (reason ? ` (${reason})` : "");
}

/**
 * Fills a form's category list, keeping what is chosen (else the first of `preferredIds`
 * that is there, else the first in the list). An unchanged list is left alone: replacing
 * its options disturbs a picker that is open on an iPhone.
 */
function fillCategorySelect(select, ...preferredIds) {
  if (!select) return;
  const options = categories.length ? categories.map((c) => [c.name, c.id])
    : [[noneText("categories", t("Add a category first")), ""]];
  const filledWith = JSON.stringify(options);
  if (select.dataset.filledWith === filledWith) return;
  select.dataset.filledWith = filledWith;
  const chosen = [select.value, ...preferredIds].find((id) => categories.some((c) => c.id === id));
  select.replaceChildren(...options.map(([name, id]) => new Option(name, id)));
  select.disabled = !categories.length;
  if (chosen) select.value = chosen;
}

function renderCategorySelect() {
  fillCategorySelect(els.txCategory, draft.categoryId, lastUsedCategoryId);
}

const progressColor = { ok: "var(--primary)", warn: "var(--warning)", full: "var(--primary-strong, var(--primary))", over: "var(--danger)" };

function renderCategoriesTable() {
  els.categoryTbody.innerHTML = "";

  if (categories.length === 0) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td colspan="7" class="muted">${noneText("categories", t("No categories yet."))}</td>`;
    els.categoryTbody.appendChild(tr);
    return;
  }

  const date = budgetMonthDate();
  let renderedCount = 0;
  for (const c of categories) {
    // A monthly budget added later shouldn't appear in months before it existed.
    if (!isBudgetActive(c, date)) continue;
    renderedCount += 1;
    const status = budgetStatus(c, date);
    const { unit, budget, spent, income, net, left, pct } = status;
    const { level, text: levelText } = budgetLevel(status);
    const hasBudget = budget > 0;

    const tr = document.createElement("tr");
    tr.dataset.categoryId = c.id;
    tr.classList.add("clickable-row", `budget-${level}`, "budget-card-row");
    tr.tabIndex = 0;
    tr.setAttribute("aria-label", t("{name} budget. Press Enter to view records.", { name: c.name }));
    if (c.id === activeCategoryId) tr.classList.add("selected");

    // Rounded away from 100: "100%" means exactly used up.
    const progressHtml = hasBudget ? `
          <div class="budget-progress-wrap">
            <div class="budget-progress-bar">
              <div class="budget-progress-fill" style="width:${Math.min(pct, 100)}%;background:${progressColor[level]}"></div>
            </div>
            <div class="budget-progress-label">${pct < 100 ? Math.floor(pct) : Math.ceil(pct)}%</div>
          </div>` : '';

    const statsHtml = hasBudget ? `
          <div class="budget-card-stats">
            <div class="budget-stat"><span class="budget-stat-label">${t("Budget")}</span><span class="budget-stat-val">${money(budget)}</span></div>
            <div class="budget-stat"><span class="budget-stat-label">${t("Spent")}</span><span class="budget-stat-val val-negative">${money(spent)}</span></div>
            <div class="budget-stat"><span class="budget-stat-label">${t("Income")}</span><span class="budget-stat-val val-positive">${money(income)}</span></div>
            <div class="budget-stat"><span class="budget-stat-label">${t("Balance")}</span><span class="budget-stat-val ${left > 0 ? 'val-positive' : left < 0 ? 'val-negative' : ''}">${money(left)}</span></div>
          </div>` : `
          <div class="budget-card-stats budget-card-stats-3">
            <div class="budget-stat"><span class="budget-stat-label">${t("Spent")}</span><span class="budget-stat-val val-negative">${money(spent)}</span></div>
            <div class="budget-stat"><span class="budget-stat-label">${t("Income")}</span><span class="budget-stat-val val-positive">${money(income)}</span></div>
            <div class="budget-stat"><span class="budget-stat-label">${t("Net")}</span><span class="budget-stat-val ${net > 0 ? 'val-positive' : net < 0 ? 'val-negative' : ''}">${money(net)}</span></div>
          </div>`;

    tr.innerHTML = `
      <td colspan="7" class="budget-card-cell">
        <div class="budget-card-inner">
          <div class="budget-card-top">
            <div class="budget-card-name">${escapeHtml(c.name)} ${levelText ? `<span class="budget-badge ${level}">${levelText}</span>` : ''}${!hasBudget ? `<span class="budget-badge no-limit">${t("NO LIMIT")}</span>` : ''}</div>
            <div class="budget-card-period">${periodName(unit)}</div>
          </div>
          ${progressHtml}
          ${statsHtml}
          <div class="budget-card-hint muted small">${t("Click card to view records in this budget.")}</div>
          <div class="budget-card-actions">
            <button class="btn btn-small" type="button" data-action="edit-category" data-id="${c.id}">${t("Edit")}</button>
            <button class="btn btn-danger btn-small" type="button" data-action="delete-category" data-id="${c.id}">${t("Delete")}</button>
          </div>
        </div>
      </td>
    `;
    els.categoryTbody.appendChild(tr);
  }

  if (renderedCount === 0) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td colspan="7" class="muted">${t("No budgets for this month yet.")}</td>`;
    els.categoryTbody.appendChild(tr);
  }
}

// Applies the advanced Record List filters (date range, type, category, amount).
function applyAdvancedFilters(list) {
  const { dateFrom, dateTo, type, category, minAmount, maxAmount, tag } = filters;
  const min = minAmount !== "" ? parseFloat(minAmount) : null;
  const max = maxAmount !== "" ? parseFloat(maxAmount) : null;
  const tagTerm = searchable(tag);
  return list.filter((t) => {
    if (dateFrom && t.dateISO < dateFrom) return false;
    if (dateTo && t.dateISO > dateTo) return false;
    if (type && t.type !== type) return false;
    if (category && t.categoryId !== category) return false;
    if (min !== null && !isNaN(min) && t.amount < min) return false;
    if (max !== null && !isNaN(max) && t.amount > max) return false;
    if (tagTerm && ![t.tags].flat().some((x) => searchable(x).includes(tagTerm))) return false;
    return true;
  });
}

function updateFilterSummary() {
  if (!els.filterSummary) return;
  const parts = [];
  if (filters.dateFrom || filters.dateTo) {
    parts.push(`${filters.dateFrom || "…"} → ${filters.dateTo || "…"}`);
  }
  if (filters.type) parts.push(filters.type === "expense" ? t("Expense") : t("Revenue"));
  if (filters.category) {
    const cat = categories.find((c) => c.id === filters.category);
    if (cat) parts.push(cat.name);
  }
  if (filters.minAmount) parts.push(`≥ ${filters.minAmount}`);
  if (filters.maxAmount) parts.push(`≤ ${filters.maxAmount}`);
  if (filters.tag) parts.push(`#${filters.tag}`);
  els.filterSummary.textContent = parts.length ? t("Active: {list}", { list: parts.join(" • ") }) : "";
}

// Keeps the category filter dropdown in sync with the category list.
function renderFilterCategoryOptions() {
  if (!els.filterCategory) return;
  const current = filters.category;
  els.filterCategory.innerHTML =
    `<option value="">${t("All")}</option>` +
    categories
      .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
      .join("");
  // Restore selection if the category still exists.
  if (current && categories.some((c) => c.id === current)) {
    els.filterCategory.value = current;
  } else {
    filters.category = "";
  }
}

// The records the Record List shows, all its pages, newest first (also what CSV export
// writes).
function listedTransactions() {
  const term = searchable(searchTerm);
  let list = transactions;
  if (term) list = list.filter((tx) => [tx.note, categoryLabel(tx), tx.tags].flat().some((text) => searchable(text).includes(term)));
  if (activeCategoryId) list = list.filter((t) => t.categoryId === activeCategoryId);
  const day = (tx) => tx.dateISO || "";
  return applyAdvancedFilters(list).sort((a, b) => (day(a) < day(b) ? 1 : day(a) > day(b) ? -1 : 0));
}

function renderTransactionsTable() {
  /* Preserve min-height to prevent scroll jump when content changes */
  const tableWrap = els.txTbody.closest(".table-wrap");
  if (tableWrap) {
    tableWrap.style.minHeight = tableWrap.offsetHeight + "px";
  }
  els.txTbody.innerHTML = "";

  const term = searchTerm.trim();
  const filtered = listedTransactions();
  updateFilterSummary();

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / TX_PAGE_SIZE));
  txPage = clamp(txPage, 1, totalPages);

  if (els.txPrevBtn) els.txPrevBtn.disabled = txPage <= 1;
  if (els.txNextBtn) els.txNextBtn.disabled = txPage >= totalPages;
  if (els.txPageInfo) {
    const parts = [];
    if (activeCategoryId) {
      const cat = categories.find((c) => c.id === activeCategoryId);
      parts.push(t("Category: {name}", { name: cat?.name || t("(Unknown)") }));
    }
    if (term) parts.push(t('Search: "{term}"', { term }));
    const prefix = parts.length ? `${parts.join(" • ")} — ` : "";

    if (total === 0) {
      els.txPageInfo.textContent = parts.length ? `${prefix}${t("No records.")}` : "";
    } else {
      const start = (txPage - 1) * TX_PAGE_SIZE + 1;
      const end = Math.min(txPage * TX_PAGE_SIZE, total);
      els.txPageInfo.textContent = prefix + t("Showing {start}-{end} of {total} (Page {page}/{pages})", { start, end, total, page: txPage, pages: totalPages });
    }
  }

  if (total === 0) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td colspan="6" class="muted">${noneText("transactions", t("No records found."))}</td>`;
    els.txTbody.appendChild(tr);
    if (tableWrap) requestAnimationFrame(() => { tableWrap.style.minHeight = ""; });
    return;
  }

  const startIndex = (txPage - 1) * TX_PAGE_SIZE;
  const pageItems = filtered.slice(startIndex, startIndex + TX_PAGE_SIZE);

  for (const tx of pageItems) {
    const tr = document.createElement("tr");
    const typeLabel = tx.type === "expense" ? t("Expense") : t("Revenue");
    const tagsHtml = Array.isArray(tx.tags) && tx.tags.length
      ? `<div class="tag-chips">${tx.tags.map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`).join("")}</div>`
      : "";
    tr.innerHTML = `
      <td data-label="${escapeHtml(t("Date"))}">${escapeHtml(tx.dateISO)}</td>
      <td data-label="${escapeHtml(t("Category"))}">${escapeHtml(categoryLabel(tx))}</td>
      <td data-label="${escapeHtml(t("Type"))}">${escapeHtml(typeLabel)}</td>
      <td class="right" data-label="${escapeHtml(t("Amount"))}">${money(tx.amount)}</td>
      <td class="tx-note" data-label="${escapeHtml(t("Note"))}">${escapeHtml(tx.note || "")}${tagsHtml}</td>
      <td>
        <div class="row-actions">
          <button class="btn btn-secondary btn-small" type="button" data-action="receipts-tx" data-id="${tx.id}" title="${t("Photos")}" aria-label="${t("Photos")}">${icon("paperclip", "icon-sm")}${tx.receiptCount ? " " + tx.receiptCount : ""}</button>
          <button class="btn btn-small" type="button" data-action="edit-tx" data-id="${tx.id}">${t("Edit")}</button>
          <button class="btn btn-danger btn-small" type="button" data-action="delete-tx" data-id="${tx.id}">${t("Delete")}</button>
        </div>
      </td>
    `;
    els.txTbody.appendChild(tr);
  }

  /* Release min-height constraint after content is rendered */
  if (tableWrap) {
    requestAnimationFrame(() => { tableWrap.style.minHeight = ""; });
  }
}

// Statistics (and its chart, which needs Chart.js) is drawn only while it is
// on screen; switching to it draws it with the latest data.
function renderStats() {
  if (document.body.dataset.view !== "stats") return;
  const unit = els.statsRange.value;
  const day =
    unit === "week" ? els.statsAnchorDate.value || todayISO()
    : unit === "month" ? `${monthIn(els.statsMonth)}-01`
    : `${els.statsYear.value}-01-01`;
  const period = periodOf(unit, dateFromISO(day));
  const records = recordsIn(period, transactions);
  const { expense, revenue, net } = sumUp(records);
  const before = sumUp(recordsIn(periodBefore(unit, period), transactions));
  const spending = spendingByCategory(records);

  const prefix = unit === "week" ? t("Week") : unit === "month" ? t("Month") : t("Year");
  els.statsRangeLabel.textContent = t("{prefix} range: {start} → {end}", { prefix, start: period.from, end: period.to });
  els.totalExpense.textContent = money(expense);
  els.totalExpense.className = 'stat-value val-negative';
  els.totalRevenue.textContent = money(revenue);
  els.totalRevenue.className = 'stat-value val-positive';
  els.netTotal.textContent = money(net);
  els.netTotal.className = `stat-value ${net > 0 ? 'val-positive' : net < 0 ? 'val-negative' : ''}`;

  renderTrend(els.expenseTrend, expense, before.expense, { upIsGood: false });
  renderTrend(els.revenueTrend, revenue, before.revenue, { upIsGood: true });
  renderProjection(period);

  // Chart updates async (doesn't block the rest of the UI). The chips below it are its legend.
  renderStatsChart(spending, expense);
  els.statsTbody.innerHTML = spending.map((c) => `<div class="stats-cat-chip">
      <span class="cat-dot" style="background:${categoryColor(c.id)}"></span>
      <span class="cat-chip-name">${escapeHtml(c.name)}</span>
      <span class="cat-chip-amount">${money(c.amount)}</span>
    </div>`).join("") || `<div class="muted small">${t("No expense data in this range.")}</div>`;
}

// The launch screen (index.html) stays up until this says the first screen is
// drawn. Only the first call counts.
let appReadySent = false;
function signalAppReady() {
  if (appReadySent) return;
  appReadySent = true;
  document.dispatchEvent(new Event("app-ready"));
}

let renderAllPending = false;
function renderAll() {
  if (renderAllPending) return;
  renderAllPending = true;
  // One redraw per frame: at launch the settings, categories and records
  // listeners report separately, a few milliseconds apart.
  requestAnimationFrame(() => {
    renderAllPending = false;
    renderCategorySelect();
    renderFilterCategoryOptions();
    renderCategoriesTable();
    renderTransactionsTable();
    syncBudgetRecordsModal();
    renderStats();
    renderInsights();
    updateNoteSuggestions();
    renderDashboard();
    sendBudgetAlerts();
    renderSavingsGoals();
    renderTargets();
    renderRecurringRules();
    assistant.renderRecords();
  });
}

// The lists renderAll leaves out: they change only with their own data, the language, the
// day ("Renews today") and the categories' names.
function renderLists() {
  renderDebts();
  renderSubscriptions();
  renderTemplates();
  renderUpcoming();
}

/**
 * The name of an item's category: the one it has now, or, once deleted, the one the item
 * was saved under. (Older versions stored "(Unknown)" itself as a name.)
 */
function categoryLabel({ categoryId, categoryName }) {
  const current = categories.find((c) => c.id === categoryId);
  return current?.name || (categoryName !== "(Unknown)" && categoryName) || t("(Unknown)");
}

const LISTEN_AGAIN_MS = 30000;
const notArrived = new Set(); // the lists that may still have something that isn't here
// Whether there was anything in each list when all of it was last here ({ categories: true,
// debts: false }). Kept on the phone for the next launch: see listen().
const LISTS_SEEN_KEY = "accountBook.listsSeen.";
let listsSeen = {};
let refused = null; // the error, if the server won't let the app read a list at all

/** Whether a list is all here: as the server has it or, offline, as it last had it. */
function arrived(list) {
  return !notArrived.has(list);
}

/** What an empty list says: `text`, or "Loading…" while there may be something in it after all. */
function noneText(list, text) {
  return arrived(list) ? text : t("Loading…");
}

/** Why something that needs a whole list can't be done yet. */
function stillLoading() {
  return refused ? friendlyDbError(refused) : t("Your data is still loading. Try again in a moment.");
}

/**
 * Follows a list (or the settings) for as long as the page is open; signing out starts a new
 * page. Firestore answers from the phone's own copy first. While the server is slow or out of
 * reach, a phone that has no copy yet gets "nothing" that way, or only what was just added on
 * it. So such an answer counts as the whole list only if the server has sent this phone the
 * list before; an empty one, only if the list was empty then.
 *
 * Firestore reconnects by itself, but drops a listener that fails outright: that is
 * reported, and tried again later unless the server refused it.
 */
function listen(list, target, onData, follow = onSnapshot) {
  notArrived.add(list);
  follow(target, { includeMetadataChanges: true }, (snap) => {
    const waiting = !arrived(list);
    const any = snap.docs ? !snap.empty : snap.exists();
    const seen = listsSeen[list];
    if (!snap.metadata.fromCache || (any ? seen !== undefined : seen === false)) notArrived.delete(list);
    if (arrived(list) && seen !== any) {
      listsSeen[list] = any;
      saveSetting(LISTS_SEEN_KEY + uid, JSON.stringify(listsSeen));
    }
    // No news: still waiting for the server, or it only confirmed what is here already.
    if (waiting ? !arrived(list) && !any : snap.docs && !snap.docChanges().length) return;
    onData(snap);
  }, (err) => {
    setAppError(() => friendlyDbError(err));
    signalAppReady(); // nothing more to wait for behind the launch screen
    if (err.code === "permission-denied") refused = err;
    else setTimeout(listen, LISTEN_AGAIN_MS, list, target, onData, follow);
  });
}

/** The records in a snapshot, the last added first. */
function lastAddedFirst(docs) {
  const rows = [];
  for (const d of docs) {
    const tx = { id: d.id, ...d.data() };
    if (tx.createdAt === undefined) continue; // not a record of the app's
    // null: added a moment ago or offline, so the server hasn't set the time yet.
    const at = tx.createdAt ?? d.get("createdAt", { serverTimestamps: "estimate" });
    rows.push({ tx, time: at?.toMillis?.() ?? 0 });
  }
  return rows.sort((a, b) => b.time - a.time).map(({ tx }) => tx);
}

function startListenersForUser(userId) {
  const { categories: categoriesCol, transactions: txCol, settings: settingsCol, savingsGoals: goalsCol, targets: targetsCol, recurring: recurringCol, templates: templatesCol, debts: debtsCol, subscriptions: subsCol } = userCollections(userId);
  try {
    listsSeen = JSON.parse(readSetting(LISTS_SEEN_KEY + userId)) || {};
  } catch {
    listsSeen = {};
  }

  // Listen to user settings (currency, etc.)
  listen("settings", doc(settingsCol, "preferences"), (snap) => {
    const symbol = cleanCurrencySymbol(snap.data()?.currencySymbol); // shown inside HTML by money()
    if (symbol === currencySymbol) return;
    currencySymbol = symbol;
    els.currencySymbolInput.value = symbol;
    renderAll();
    renderLists();
  });

  // Listen to savings goals
  listen("savingsGoals", query(goalsCol, orderBy("createdAt", "asc")), (snap) => {
    savingsGoals = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderSavingsGoals();
  });

  // Listen to life targets
  listen("targets", query(targetsCol, orderBy("createdAt", "asc")), (snap) => {
    targets = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderTargets();
  });

  // Listen to debts / lending ledger
  listen("debts", query(debtsCol, orderBy("createdAt", "desc")), (snap) => {
    debts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderDebts();
    renderUpcoming();
  });

  // Listen to subscriptions
  listen("subscriptions", query(subsCol, orderBy("createdAt", "desc")), (snap) => {
    subscriptions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderSubscriptions();
    renderUpcoming();
  });

  // Listen to recurring rules
  listen("recurring", query(recurringCol, orderBy("createdAt", "asc")), (snap) => {
    recurringRules = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderRecurringRules();
    renderUpcoming();
    recurring.autoRun();
  });

  // Listen to quick templates
  listen("templates", query(templatesCol, orderBy("createdAt", "asc")), (snap) => {
    templates = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderTemplates();
  });

  listen("categories", query(categoriesCol, orderBy("createdAt", "asc")), (snap) => {
    categories = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // The category being edited was deleted on another device.
    if (editingCategoryId && !categories.some((c) => c.id === editingCategoryId)) cancelCategoryEdit();

    if (activeCategoryId && !categories.some((c) => c.id === activeCategoryId)) {
      activeCategoryId = "";
      txPage = 1;
    }

    renderAll();
    renderLists();
    // Add Record is complete now, so the app can be opened (queued after renderAll's
    // frame, so it is drawn when the logo goes). The records may still take a while.
    requestAnimationFrame(signalAppReady);
  });

  // Sorted here rather than by Firestore (orderBy), which then reads the phone's own copy
  // about 8 times slower: 6 s instead of 0.7 s for 6,000 records.
  listen("transactions", txCol, (snap) => {
    transactions = lastAddedFirst(snap.docs);
    els.recordsLoading.hidden = arrived("transactions");

    // The record in the edit form was deleted on another device.
    if (editingTransactionId && !transactions.some((tx) => tx.id === editingTransactionId)) {
      closeEditModal();
      setAppError(() => t("This record was deleted on another device."));
    }

    fillStatsYears();
    checkForm();
    renderAll();
    recurring.autoRun();
  }, followRecords);

  // "Loading…", where the lists will be.
  renderAll();
  renderLists();
}

function setSignedInUi(user) {
  uid = user.uid;
  els.authCard.hidden = true;
  els.appContent.hidden = false;
  els.signOutBtn.disabled = false;
  els.assistantFab.hidden = false;
  els.quickAddFab.hidden = false;
  els.targetCurrentAge.value = getCurrentAge() ?? "";
  setAuthError();
  startListenersForUser(uid);
  draft.start();
  flushReceiptPurges();
}

// Signed out, or another account signed in: a new page, so that nothing of the account
// before is left on screen, in a form or in memory. Hidden until that page is there.
function startOver() {
  document.documentElement.classList.add("leaving");
  location.replace(location.pathname);
}

function friendlyAuthError(err) {
  const code = err?.code || "";
  const msg = String(err?.message || "").toLowerCase();
  if (code === "auth/invalid-credential" || code === "auth/wrong-password") {
    return t("Wrong email or password. If you signed up with Google, use “Continue with Google”.");
  }
  if (code === "auth/user-not-found") return t("No account found for this email.");
  if (code === "auth/invalid-email") return t("This is not a valid email address.");
  if (code === "auth/too-many-requests") return t("Too many attempts. Wait a few minutes, then try again.");
  if (code === "auth/user-disabled") return t("This account has been disabled.");
  if (code === "auth/email-already-in-use") return t("Email already in use. Try signing in.");
  if (code === "auth/weak-password") return t("Password is too weak (min 6 characters).");
  if (code === "auth/popup-closed-by-user") return t("Google sign-in popup was closed.");
  if (code === "auth/redirect-incomplete") return t("Google sign-in didn't finish. Please try again.");
  if (code === "auth/popup-blocked") return t("Google sign-in popup was blocked by the browser. Try again or use a normal browser (Chrome/Safari).");
  if (code === "auth/operation-not-supported-in-this-environment") {
    return t("Google sign-in is not supported in this browser (common in in-app browsers). Open the site in Chrome/Safari and try again.");
  }
  if (code === "auth/network-request-failed") {
    return t("Network request failed. Check your connection, disable VPN/ad blocker, and try again. On mobile, open the site in Chrome/Safari (not an in-app browser) and make sure cookies are allowed.");
  }
  if (msg.includes("requested action is invalid")) {
    return t("Google sign-in failed in this mobile browser. Try opening the site in Chrome/Safari (not an in-app browser), and confirm your domain is added to Firebase Auth → Authorized domains.");
  }
  if (code === "auth/unauthorized-domain") {
    const host = typeof window !== "undefined" ? window.location.host : "";
    const suffix = host ? " " + t("Add this domain in Firebase Console → Authentication → Settings → Authorized domains: {host}", { host }) : " " + t("Add your site domain in Firebase Console → Authentication → Settings → Authorized domains.");
    return t("This domain is not authorized in Firebase Auth.") + suffix;
  }
  if (code === "auth/web-storage-unsupported" || err?.name === "SecurityError") return storageBlockedText();
  const reason = code || err?.name;
  return t("Sign-in failed.") + (reason ? ` (${reason})` : "");
}

const storageBlockedText = () => t("This browser is blocking storage/cookies, so sign-in may not persist. Open this site in Chrome/Safari (not an in-app browser) and try again.");

/** Runs one way of signing in, with the buttons off meanwhile; says so if it fails. */
async function tryToSignIn(signIn) {
  const buttons = [els.signUpBtn, els.signInBtn, els.googleBtn, els.forgotPasswordBtn];
  setAuthError();
  buttons.forEach((button) => { button.disabled = true; });
  try {
    await signIn();
  } catch (e) {
    setAuthError(() => friendlyAuthError(e));
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

function withEmail(signIn) {
  const email = normalizeText(els.authEmail.value);
  const password = els.authPassword.value;
  if (!email || !password) setAuthError(() => t("Please enter email and password."));
  else tryToSignIn(() => signIn(email, password));
}

function forgotPassword() {
  const email = normalizeText(els.authEmail.value);
  if (!email) {
    setAuthError(() => t("Type your email first."));
    els.authEmail.focus();
    return;
  }
  tryToSignIn(async () => {
    await sendPasswordReset(email, document.documentElement.lang).catch((err) => {
      // The answer is the same for every address: who has an account here is private.
      if (err?.code !== "auth/user-not-found") throw err;
    });
    showMessage(els.authNote, () => t("If {email} has an account here, a link to choose a new password is on its way. If it doesn't arrive, look in the spam folder.", { email }));
  });
}

function addCategory() {
  const name = normalizeText(els.categoryName.value);
  const budget = Number(els.categoryBudget.value);
  const budgetPeriod = els.categoryPeriod.value;

  if (!name) return;
  if (!Number.isFinite(budget) || budget < 0) return;
  if (!["month", "year", "lifetime"].includes(budgetPeriod)) return;

  const roundedBudget = Math.round(budget * 100) / 100;
  const docData = {
    name,
    budget: roundedBudget,
    budgetPeriod,
  };
  // Monthly budgets are stored per-month so history is preserved: the amount
  // entered applies to the currently-selected Budget month.
  if (budgetPeriod === "month") {
    docData.monthlyBudgets = { [monthIn(els.budgetMonth)]: roundedBudget };
  }
  addItem(userCollections(uid).categories, docData);

  els.categoryName.value = "";
  els.categoryBudget.value = "";
  els.categoryName.focus();
}

function updateCategory() {
  const name = normalizeText(els.categoryName.value);
  const budget = Number(els.categoryBudget.value);
  const budgetPeriod = els.categoryPeriod.value;
  if (!name) return;
  if (!Number.isFinite(budget) || budget < 0) return;
  if (!["month", "year", "lifetime"].includes(budgetPeriod)) return;

  const { categories: categoriesCol } = userCollections(uid);
  const roundedBudget = Math.round(budget * 100) / 100;
  const patch = {
    name,
    budget: roundedBudget,
    budgetPeriod,
    updatedAt: serverTimestamp(),
  };
  // Store the amount as this month's entry: other months keep theirs, and later months
  // without their own entry carry this one forward (see effectiveBudgetFor). The base
  // `budget` only changes when the category wasn't monthly before, so earlier months
  // stay as they were.
  if (budgetPeriod === "month") {
    const monthValue = monthIn(els.budgetMonth);
    patch[`monthlyBudgets.${monthValue}`] = roundedBudget;
    const before = categories.find((x) => x.id === editingCategoryId);
    if (before && (before.budgetPeriod || "month") === "month") {
      delete patch.budget;
      // Saved before per-month budgets existed: keep the old amount for the
      // months between its creation and this one.
      const hasMonths = budgetStartMonthValue(before) !== null;
      const createdMonth = before.createdAt?.toDate ? currentMonthValue(before.createdAt.toDate()) : null;
      if (!hasMonths && createdMonth && createdMonth < monthValue) {
        patch[`monthlyBudgets.${createdMonth}`] = Number(before.budget) || 0;
      }
    }
  }
  // An update, unlike a set, can't bring back a category deleted on another device.
  saveInBackground(updateDoc(doc(categoriesCol, editingCategoryId), patch));
  cancelCategoryEdit();
}

function startCategoryEdit(id) {
  const c = categories.find((x) => x.id === id);
  if (!c) return;
  editingCategoryId = id;
  const period = c.budgetPeriod || "month";
  els.categoryName.value = c.name || "";
  // Prefill with the budget effective for the currently-selected month, so
  // editing a monthly category reflects that specific month's amount.
  els.categoryBudget.value = String(effectiveBudgetFor(c, budgetMonthDate()));
  els.categoryPeriod.value = period;
  setText(els.categorySubmitBtn, () => t("Save"));
  if (els.cancelCategoryEdit) els.cancelCategoryEdit.hidden = false;
  updateCategoryBudgetHint();
  els.categoryName.focus();
}

function cancelCategoryEdit() {
  editingCategoryId = null;
  els.categoryForm.reset();
  setText(els.categorySubmitBtn, () => t("Add category"));
  if (els.cancelCategoryEdit) els.cancelCategoryEdit.hidden = true;
  updateCategoryBudgetHint();
}

/** Shows which month/period the Budget input currently applies to. */
function updateCategoryBudgetHint() {
  if (!els.categoryBudgetHint) return;
  const period = els.categoryPeriod ? els.categoryPeriod.value : "month";
  if (period === "month") {
    els.categoryBudgetHint.textContent =
      t("Budget applies to {month}. Change “Budget month” below to set a different amount for another month.", { month: monthIn(els.budgetMonth) });
  } else if (period === "year") {
    els.categoryBudgetHint.textContent = t("Yearly budget applies to the whole year.");
  } else {
    els.categoryBudgetHint.textContent = t("Lifetime budget applies across all records.");
  }
}

/** When editing a monthly category, reload the Budget input for the selected month. */
function refreshEditingBudgetField() {
  const c = categories.find((x) => x.id === editingCategoryId);
  if (!c || (c.budgetPeriod || "month") !== "month" || els.categoryPeriod.value !== "month") return;
  els.categoryBudget.value = String(effectiveBudgetFor(c, budgetMonthDate()));
}

// Deletes the category only: its records stay, under its name.
function deleteCategory(id) {
  const users = [...recurringRules, ...subscriptions.filter((s) => s.status !== "cancelled")]
    .filter((x) => x.categoryId === id)
    .map((x) => x.name || x.note || money(x.amount));
  const question = users.length
    ? t("Delete this category? {items} still use it: they will keep adding records under its name, but no budget will count them.", { items: users.slice(0, 3).join(", ") + (users.length > 3 ? "…" : "") })
    : t("Delete this category? (Transactions in this category are not deleted.)");
  return deleteWithUndo({
    ref: doc(userCollections(uid).categories, id),
    find: () => categories.find((c) => c.id === id),
    question,
    done: t("Category deleted. Undo?"),
    onDelete: () => { if (editingCategoryId === id) cancelCategoryEdit(); },
  });
}

// Remembered across launches so the form opens on the category used last.
const LAST_CATEGORY_KEY = "accountBook.lastCategory";
function rememberCategory(categoryId) {
  lastUsedCategoryId = categoryId;
  saveSetting(LAST_CATEGORY_KEY, categoryId);
}

// Photos of saved records that are still being made smaller. Signing out waits for them.
let photosAdded = Promise.resolve();
function photosOnTheirWay(added) {
  photosAdded = Promise.all([photosAdded, added]);
}

/**
 * Write a new record (and its photos, see receipts.takePending) without waiting for the
 * server. Offline, the write is queued and the app shows the record from its local copy
 * right away, so the form is ready for the next one. Unless `toast: false`, shows
 * "Saved … · Undo". Returns the new record's document reference.
 */
function saveTransaction({ categoryId, type, amount, note = "", tags = [], dateISO, photos = [], toast = true }) {
  const categoryName = categories.find((c) => c.id === categoryId)?.name || "";
  const ref = addItem(userCollections(uid).transactions, {
    categoryId,
    categoryName,
    type,
    amount,
    note,
    noteLower: note.toLowerCase(),
    tags,
    dateISO,
    receiptCount: 0, // goes up with each photo
  });

  // Photos still being made smaller follow when they are ready.
  let undone = false;
  const photoRefs = receipts.addPhotos(ref, photos.filter((p) => typeof p === "string"));
  for (const photo of photos.filter((p) => typeof p !== "string")) {
    photosOnTheirWay(photo.then((dataUrl) => {
      if (dataUrl && !undone) photoRefs.push(...receipts.addPhotos(ref, [dataUrl]));
    }));
  }

  rememberCategory(categoryId);
  if (toast) {
    showUndoToast({
      message: t("Saved {amount} · {category}", { amount: money(amount), category: categoryName }),
      onUndo: () => {
        undone = true;
        saveInBackground(deletion(...photoRefs, ref).commit());
      },
    });
  }
  return ref;
}

let recordedAt = -Infinity;

function addTransaction() {
  const categoryId = els.txCategory.value;
  const type = els.txType.value;
  const amount = parsePositiveAmount(els.txAmount.value);
  const note = normalizeText(els.txNote.value);
  const tags = parseTags(els.txTags.value);
  const dateISO = els.txDate.value;

  // The second half of a double tap: the first one saved the record and emptied the form.
  if (amount == null && performance.now() - recordedAt < 600) return;

  if (!categoryId) {
    return showFormError(() => (categories.length ? t("Pick a category.") : arrived("categories") ? t("Add a category first") : stillLoading()));
  }
  if (type !== "expense" && type !== "revenue") return;
  if (amount == null) {
    showFormError(() => t("Enter an amount greater than 0."));
    els.txAmount.focus();
    return;
  }
  if (!isRealDate(dateISO)) return showFormError(() => t("Pick a date."));

  saveTransaction({ categoryId, type, amount, note, tags, dateISO, photos: receipts.takePending() });
  recordedAt = performance.now();

  els.txAmount._bankPrefill(0);
  els.txNote.value = "";
  els.txTags.value = "";
  checkForm();
  els.txAmount.focus();
}

// The record in the edit form, and the form's values when it opened. Only what was
// changed is saved, so the same record edited on another device meanwhile keeps that edit.
let editedRecord = null;
let editFormStart = null;

function readEditForm() {
  return {
    categoryId: els.editTxCategory.value,
    type: els.editTxType.value,
    amount: parsePositiveAmount(els.editTxAmount.value),
    note: normalizeText(els.editTxNote.value),
    tags: parseTags(els.editTxTags.value),
    dateISO: els.editTxDate.value,
  };
}

function openEditModal(id) {
  const tx = transactions.find((t) => t.id === id);
  if (!tx) return;
  clearConfirmToast();
  editingTransactionId = id;
  editedRecord = tx;

  const options = categories.map((c) => new Option(c.name, c.id));
  // Its category was deleted: it stays in the list, so the rest can be edited without
  // moving the record to another budget.
  if (!categories.some((c) => c.id === tx.categoryId)) {
    options.unshift(new Option(t("{name} (deleted)", { name: categoryLabel(tx) }), tx.categoryId || ""));
  }
  els.editTxCategory.replaceChildren(...options);

  els.editTxCategory.value = tx.categoryId || "";
  els.editTxType.value = tx.type === "expense" ? "expense" : "revenue";
  els.editTxAmount._bankPrefill(tx.amount);
  els.editTxNote.value = tx.note || "";
  els.editTxTags.value = Array.isArray(tx.tags) ? tx.tags.join(", ") : "";
  els.editTxDate.value = tx.dateISO || todayISO();
  editFormStart = readEditForm();
  showFormError(undefined, els.editTxError);

  els.editTxModal.hidden = false;
  // On a touch screen the keyboard would open over Save and Delete.
  if (!matchMedia("(pointer: coarse)").matches) els.editTxAmount.focus();
}

function closeEditModal() {
  els.editTxModal.hidden = true;
  editingTransactionId = null;
  editedRecord = null;
  clearConfirmToast();
}

function renderBudgetRecordsModal(category) {
  if (
    !els.budgetRecordsTitle ||
    !els.budgetRecordsMeta ||
    !els.budgetRecordsSummary ||
    !els.budgetRecordsTbody
  ) {
    return;
  }

  const { unit, period, records, spent, income, net, budget, left } = budgetStatus(category, budgetMonthDate());
  const recordLabel = records.length === 1 ? t("1 record") : t("{n} records", { n: records.length });
  const hasBudget = budget > 0;
  const summaryValue = hasBudget ? left : net;
  const summaryItems = [
    {
      label: t("Budget"),
      value: hasBudget ? money(budget) : t("No limit"),
      className: "",
    },
    {
      label: t("Spent"),
      value: money(spent),
      className: "val-negative",
    },
    {
      label: t("Income"),
      value: money(income),
      className: "val-positive",
    },
    {
      label: hasBudget ? t("Balance") : t("Net"),
      value: money(summaryValue),
      className: summaryValue > 0 ? "val-positive" : summaryValue < 0 ? "val-negative" : "",
    },
  ];

  els.budgetRecordsTitle.textContent = t("{name} Records", { name: category.name });
  els.budgetRecordsMeta.textContent = `${periodName(unit)} • ${period ? `${period.from} → ${period.to}` : t("All records")} • ${recordLabel}`;
  els.budgetRecordsSummary.innerHTML = `
    <div class="budget-card-stats">
      ${summaryItems
        .map(
          (item) => `
            <div class="budget-stat budget-records-stat">
              <span class="budget-stat-label">${escapeHtml(item.label)}</span>
              <span class="budget-stat-val ${item.className}">${escapeHtml(item.value)}</span>
            </div>
          `
        )
        .join("")}
    </div>
  `;

  // Newest first, filtered by search term and date
  const term = searchable(budgetRecordsSearchTerm);
  const dateFilter = budgetRecordsDateFilter;
  const newestFirst = [...records].sort((a, b) => (a.dateISO < b.dateISO ? 1 : a.dateISO > b.dateISO ? -1 : 0));
  const filtered = newestFirst.filter((tx) => {
    if (term && ![tx.note, tx.dateISO].some((text) => searchable(text).includes(term))) return false;
    if (dateFilter && tx.dateISO !== dateFilter) return false;
    return true;
  });

  // Pagination
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / BUDGET_RECORDS_PAGE_SIZE));
  budgetRecordsPage = clamp(budgetRecordsPage, 1, totalPages);

  if (els.budgetRecordsPrevBtn) els.budgetRecordsPrevBtn.disabled = budgetRecordsPage <= 1;
  if (els.budgetRecordsNextBtn) els.budgetRecordsNextBtn.disabled = budgetRecordsPage >= totalPages;
  if (els.budgetRecordsPageInfo) {
    if (total === 0) {
      const hint = term || dateFilter ? t("No matching records.") : "";
      els.budgetRecordsPageInfo.textContent = hint;
    } else {
      const start = (budgetRecordsPage - 1) * BUDGET_RECORDS_PAGE_SIZE + 1;
      const end = Math.min(budgetRecordsPage * BUDGET_RECORDS_PAGE_SIZE, total);
      const filters = [];
      if (term) filters.push(`"${budgetRecordsSearchTerm}"`);
      if (dateFilter) filters.push(dateFilter);
      const filterInfo = filters.length ? ` • ${t("Filter")}: ${filters.join(", ")}` : "";
      els.budgetRecordsPageInfo.textContent = t("Showing {start}-{end} of {total} (Page {page}/{pages})", { start, end, total, page: budgetRecordsPage, pages: totalPages }) + filterInfo;
    }
  }

  els.budgetRecordsTbody.innerHTML = "";

  if (total === 0) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td colspan="5" class="muted">${term || dateFilter ? t("No matching records.") : t("No records in this budget range yet.")}</td>`;
    els.budgetRecordsTbody.appendChild(tr);
    return;
  }

  const startIndex = (budgetRecordsPage - 1) * BUDGET_RECORDS_PAGE_SIZE;
  const pageItems = filtered.slice(startIndex, startIndex + BUDGET_RECORDS_PAGE_SIZE);

  for (const tx of pageItems) {
    const tr = document.createElement("tr");
    const typeLabel = tx.type === "expense" ? t("Expense") : t("Revenue");
    const amountClass = tx.type === "expense" ? "val-negative" : "val-positive";
    // Tapping the record opens its edit form (Save / Delete there).
    tr.className = "clickable-row";
    tr.dataset.id = tx.id;
    tr.tabIndex = 0;

    tr.innerHTML = `
      <td data-label="${escapeHtml(t("Date"))}">${escapeHtml(tx.dateISO || "")}</td>
      <td data-label="${escapeHtml(t("Type"))}">${escapeHtml(typeLabel)}</td>
      <td class="right ${amountClass}" data-label="${escapeHtml(t("Amount"))}">${escapeHtml(money(tx.amount))}</td>
      <td data-label="${escapeHtml(t("Note"))}">${escapeHtml(tx.note || "")}</td>
      <td class="row-go" aria-hidden="true">${icon("edit", "icon-sm")}</td>
    `;
    els.budgetRecordsTbody.appendChild(tr);
  }
}

function openBudgetRecordsModal(categoryId) {
  if (!els.budgetRecordsModal) return;

  const category = categories.find((c) => c.id === categoryId);
  if (!category) return;

  openBudgetRecordsCategoryId = categoryId;
  budgetRecordsPage = 1;
  budgetRecordsSearchTerm = "";
  budgetRecordsDateFilter = "";
  if (els.budgetRecordsSearch) els.budgetRecordsSearch.value = "";
  if (els.budgetRecordsDateFilter) els.budgetRecordsDateFilter.value = "";
  renderBudgetRecordsModal(category);
  els.budgetRecordsModal.hidden = false;
}

function closeBudgetRecordsModal() {
  if (els.budgetRecordsModal) els.budgetRecordsModal.hidden = true;
  openBudgetRecordsCategoryId = "";
  budgetRecordsSearchTerm = "";
  budgetRecordsDateFilter = "";
  budgetRecordsPage = 1;
  if (els.budgetRecordsSearch) els.budgetRecordsSearch.value = "";
  if (els.budgetRecordsDateFilter) els.budgetRecordsDateFilter.value = "";
}

function syncBudgetRecordsModal() {
  if (!els.budgetRecordsModal || els.budgetRecordsModal.hidden || !openBudgetRecordsCategoryId) return;

  const category = categories.find((c) => c.id === openBudgetRecordsCategoryId);
  if (!category) {
    closeBudgetRecordsModal();
    return;
  }

  renderBudgetRecordsModal(category);
}

function saveEditModal() {
  if (!editingTransactionId) return;
  const values = readEditForm();
  if (values.amount == null) {
    showFormError(() => t("Enter an amount greater than 0."), els.editTxError);
    els.editTxAmount.focus();
    return;
  }
  if (!isRealDate(values.dateISO)) return showFormError(() => t("Pick a date."), els.editTxError);

  // What the user changed, and anything stored differently from what the form showed.
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const changes = {};
  for (const [key, value] of Object.entries(values)) {
    if (!same(value, editFormStart[key]) || !same(value, editedRecord[key])) changes[key] = value;
  }
  if (Object.keys(changes).length) {
    if ("categoryId" in changes) changes.categoryName = categories.find((c) => c.id === values.categoryId)?.name || editedRecord.categoryName || "";
    if ("note" in changes) changes.noteLower = values.note.toLowerCase();
    const { transactions: txCol } = userCollections(uid);
    // An update, unlike a set, can't bring back a record deleted on another device.
    saveInBackground(updateDoc(doc(txCol, editingTransactionId), { ...changes, updatedAt: serverTimestamp() }));
  }
  closeEditModal();
}

// ─── Photos of deleted records ───
// A record's photos live in a subcollection that deleting the record leaves
// behind. They are removed once the record's Undo window has closed, so Undo
// brings the photos back too. Pending removals are kept in localStorage in case
// the app is closed first, and retried at the next start.
const RECEIPT_PURGE_KEY = "accountBook.receiptPurge";

function readReceiptPurges() {
  try {
    const list = JSON.parse(readSetting(RECEIPT_PURGE_KEY) || "[]");
    return Array.isArray(list) ? list.filter((e) => e && typeof e.uid === "string" && typeof e.txId === "string") : [];
  } catch {
    return [];
  }
}

function writeReceiptPurges(list) {
  saveSetting(RECEIPT_PURGE_KEY, list.length ? JSON.stringify(list) : null);
}

function forgetReceiptPurge(txId) {
  writeReceiptPurges(readReceiptPurges().filter((e) => !(e.uid === uid && e.txId === txId)));
}

// Delete a record's photos if the record is still gone (Undo, or another
// device, may have brought it back).
async function purgeReceipts(txId) {
  if (navigator.onLine === false) return; // offline queries only see cached photos
  try {
    const { transactions: txCol } = userCollections(uid);
    const snap = await getDoc(doc(txCol, txId));
    if (!snap.exists()) await receipts.deleteAllForTx(txId);
    forgetReceiptPurge(txId);
  } catch {
    // stays queued; retried at the next start
  }
}

async function flushReceiptPurges() {
  for (const e of readReceiptPurges()) {
    if (e.uid === uid) await purgeReceipts(e.txId);
  }
}

// Deletes a record once the user confirms, with Undo for a few seconds; its photos go
// when Undo expires (or at the next start, see flushReceiptPurges).
function deleteRecord(id) {
  return deleteWithUndo({
    ref: doc(userCollections(uid).transactions, id),
    find: () => transactions.find((t) => t.id === id),
    question: t("Delete this record?"),
    done: t("Record deleted. Undo?"),
    onDelete: () => {
      if (editingTransactionId === id) closeEditModal();
      forgetReceiptPurge(id);
      writeReceiptPurges([...readReceiptPurges(), { uid, txId: id }]);
    },
    // Same id, so the photos (not deleted yet) belong to it again.
    onUndo: () => forgetReceiptPurge(id),
    onExpire: () => purgeReceipts(id),
  });
}

function updateNoteSuggestions() {
  if (!els.noteSuggestions) return;
  const seen = new Set();
  const opts = [];
  // Most recent transactions first, take unique notes (max 50)
  for (const tx of transactions) {
    const n = (tx.note || "").trim();
    if (!n || seen.has(n.toLowerCase())) continue;
    seen.add(n.toLowerCase());
    opts.push(n);
    if (opts.length >= 50) break;
  }
  els.noteSuggestions.innerHTML = "";
  for (const text of opts) {
    const opt = document.createElement("option");
    opt.value = text;
    els.noteSuggestions.appendChild(opt);
  }
}

/** "↑ 20% vs prev" next to a total: compared with the week, month or year before. */
function renderTrend(el, now, before, { upIsGood }) {
  const change = before ? Math.round(percentOf(now - before, before)) : Math.sign(now);
  const arrow = change > 0 ? "↑" : change < 0 ? "↓" : "→";
  el.textContent = before ? t("{arrow} {pct}% vs prev", { arrow, pct: Math.abs(change) }) : now ? `${arrow} ${t("new")}` : "";
  el.className = `trend-label muted small ${!change ? "" : (change > 0) === upIsGood ? "trend-down" : "trend-up"}`;
}

/** Where this month is heading; only shown for the current month. */
function renderProjection(period) {
  const today = todayISO();
  const month = periodOf("month", dateFromISO(today));
  els.projectionRow.hidden = period.from !== month.from || period.to !== month.to;
  if (els.projectionRow.hidden) return;

  const soFar = sumUp(recordsIn({ from: month.from, to: today }, transactions)).expense;
  const daysLeft = daysBetween(today, month.to);
  els.dailyAvgExpense.textContent = money(soFar / dateFromISO(today).getDate());
  els.projectedExpense.textContent = `~${money(forecastSpending(transactions, today))}`;
  els.daysLeft.textContent = daysLeft === 1 ? t("1 day") : t("{n} days", { n: daysLeft });
}

function checkDuplicate() {
  if (!els.duplicateWarning) return;
  const categoryId = els.txCategory.value;
  const amount = parsePositiveAmount(els.txAmount.value);
  const dateISO = els.txDate.value;
  if (!categoryId || !amount || !dateISO) {
    els.duplicateWarning.hidden = true;
    return;
  }
  const isDup = transactions.some(
    (t) => t.categoryId === categoryId && t.amount === amount && t.dateISO === dateISO
  );
  els.duplicateWarning.hidden = !isDup;
}

/* ─── Smart Auto-Categorization ─── */
// Learns the note → category mapping from past transactions, weighting recent
// records and exact-token matches more heavily so suggestions improve over time.
function suggestCategoryFromNote(noteText) {
  const text = (noteText || "").trim().toLowerCase();
  if (!text || text.length < 2) return null;

  const inputWords = text.split(/\s+/).filter((w) => w.length >= 2);
  const now = Date.now();
  const HALF_LIFE_DAYS = 60; // recent habits matter more than old ones

  const scores = new Map();
  let totalScore = 0;

  for (const tx of transactions) {
    const txNote = (tx.note || "").trim().toLowerCase();
    if (!txNote) continue;

    // Recency weight: decays toward ~0.5 after HALF_LIFE_DAYS.
    const txTime = tx.dateISO ? new Date(tx.dateISO).getTime() : now;
    const ageDays = Math.max(0, (now - txTime) / 86400000);
    const recency = Math.pow(0.5, ageDays / HALF_LIFE_DAYS); // 1 → 0

    let match = 0;
    if (txNote === text) {
      match = 5; // identical note: strongest signal
    } else if (txNote.includes(text) || text.includes(txNote)) {
      match = 3; // substring match
    } else {
      const noteWords = txNote.split(/\s+/);
      const overlap = inputWords.filter((w) =>
        noteWords.some((nw) => nw === w || nw.includes(w) || w.includes(nw))
      );
      if (overlap.length > 0) match = overlap.length;
    }
    if (match === 0) continue;

    const weighted = match * (0.5 + recency); // base + recency boost
    scores.set(tx.categoryId, (scores.get(tx.categoryId) || 0) + weighted);
    totalScore += weighted;
  }

  if (scores.size === 0 || totalScore === 0) return null;

  let bestId = null;
  let bestScore = 0;
  for (const [catId, score] of scores) {
    if (score > bestScore) {
      bestScore = score;
      bestId = catId;
    }
  }
  if (!bestId) return null;

  // Only suggest when reasonably confident (best option dominates the rest).
  const confidence = bestScore / totalScore;
  if (confidence < 0.5) return null;

  const cat = categories.find((c) => c.id === bestId);
  return cat ? { id: cat.id, name: cat.name, score: bestScore, confidence } : null;
}

function updateAutoCategorySuggestion() {
  if (!els.autoCategorySuggestion) return;
  const noteText = els.txNote.value;
  const currentCat = els.txCategory.value;
  const suggestion = suggestCategoryFromNote(noteText);

  if (!suggestion || suggestion.id === currentCat) {
    els.autoCategorySuggestion.hidden = true;
    return;
  }

  els.autoCategorySuggestion.innerHTML = `${icon("bulb", "icon-sm")} ${t("Suggest: {name} ({pct}% match — click to apply)", { name: escapeHtml(suggestion.name), pct: Math.round(suggestion.confidence * 100) })}`;
  els.autoCategorySuggestion.hidden = false;
  els.autoCategorySuggestion.onclick = () => {
    els.txCategory.value = suggestion.id;
    checkForm();
  };
}

// What Add Record says about the record in it: that there is one like it already, and the
// category its note usually goes with. The app calls this wherever it fills in the form.
function checkForm() {
  checkDuplicate();
  updateAutoCategorySuggestion();
  keepDraft();
}

function keepDraft() {
  draft.keep();
}

/* ─── Spending Insights ─── */
function renderInsights() {
  if (document.body.dataset.view !== "insights") return;
  if (transactions.length === 0) {
    els.insightsContent.innerHTML = `<div class="muted">${t("Add some records to see insights.")}</div>`;
    return;
  }

  const now = new Date();
  const month = periodOf("month", now);
  const records = recordsIn(month, transactions);
  const { expense, revenue, net } = sumUp(records);
  const before = sumUp(recordsIn(periodBefore("month", month), transactions));
  const cards = [];

  // 1. Friendly headline
  let heroSub, heroIcon;
  if (expense === 0 && revenue === 0) {
    heroSub = t("Nothing logged this month yet — add a record to get started!");
    heroIcon = "edit";
  } else if (net >= 0) {
    heroSub = t("You're up {amount} so far — nice going!", { amount: `<b class="insight-good">${money(net)}</b>` });
    heroIcon = "up";
  } else {
    heroSub = t("You've spent {amount} more than you earned this month.", { amount: `<b class="insight-warn">${money(-net)}</b>` });
    heroIcon = "down";
  }
  cards.push(`<div class="insight-hero">
    <div class="insight-hero-emoji">${icon(heroIcon)}</div>
    <div>
      <div class="insight-hero-title">${t("Your {month} so far", { month: now.toLocaleDateString(locale(), { month: "long" }) })}</div>
      <div class="insight-hero-sub">${heroSub}</div>
    </div>
  </div>`);

  // Nothing more to show if the month is empty
  if (expense === 0 && revenue === 0) {
    els.insightsContent.innerHTML = cards.join("");
    return;
  }

  // 2. Overview tiles
  const today = dateObjToISO(now);
  const soFar = sumUp(records.filter((tx) => tx.dateISO <= today)).expense;
  const projLine = today < month.to && soFar > 0
    ? `<div class="insight-line muted small">${icon("up", "icon-sm")} ${t("On track to spend about {projected} by month-end ({daily} a day so far).", { projected: `<b>${money(forecastSpending(records, today))}</b>`, daily: money(soFar / now.getDate()) })}</div>`
    : "";
  cards.push(`<div class="insight-card">
    <div class="insight-tiles">
      <div class="insight-tile"><span class="insight-tile-label">${icon("down", "icon-sm")} ${t("Spent")}</span><span class="insight-tile-value insight-warn">${money(expense)}</span></div>
      <div class="insight-tile"><span class="insight-tile-label">${icon("up", "icon-sm")} ${t("Earned")}</span><span class="insight-tile-value insight-good">${money(revenue)}</span></div>
      <div class="insight-tile"><span class="insight-tile-label">${icon("gem", "icon-sm")} ${t("Net")}</span><span class="insight-tile-value ${net >= 0 ? 'insight-good' : 'insight-warn'}">${money(net)}</span></div>
    </div>
    ${projLine}
  </div>`);

  // 3. vs Last month — compact chips
  if (before.expense > 0 || before.revenue > 0) {
    const chip = (label, current, previous, higherIsBad) => {
      if (!current && !previous) return "";
      const change = previous ? Math.round(percentOf(current - previous, previous)) : Math.sign(current);
      const arrow = change === 0 ? "→" : change > 0 ? "↑" : "↓";
      const cls = change === 0 ? "" : (change > 0) !== higherIsBad ? "insight-good" : "insight-warn";
      const word = !previous ? t("(none last month)") : change === 0 ? t("about the same") : t(change > 0 ? "{pct}% more" : "{pct}% less", { pct: Math.abs(change) });
      return `<div class="insight-chip ${cls}"><span class="insight-chip-arrow">${arrow}</span> ${label} ${word}</div>`;
    };
    cards.push(`<div class="insight-card">
      <h4>${icon("up", "icon-sm")} ${t("Compared to last month")}</h4>
      <div class="insight-chips">
        ${chip(t("spending"), expense, before.expense, true)}
        ${chip(t("income"), revenue, before.revenue, false)}
      </div>
    </div>`);
  }

  // 4. Where your money went — bars
  const spending = spendingByCategory(records);
  if (spending.length > 0) {
    const bars = spending.slice(0, 5).map(({ name, amount }) => `<div class="insight-bar-row">
        <div class="insight-bar-head"><span>${escapeHtml(name)}</span><span class="muted">${money(amount)} · ${Math.round(percentOf(amount, expense))}%</span></div>
        <div class="insight-bar-track"><div class="insight-bar-fill" style="width:${Math.round(percentOf(amount, spending[0].amount))}%"></div></div>
      </div>`).join("");
    cards.push(`<div class="insight-card">
      <h4>${icon("trophy", "icon-sm")} ${t("Where your money went")}</h4>
      <div class="insight-bars">${bars}</div>
    </div>`);
  }

  // 5. Budgets to watch — progress rows
  const toWatch = currentBudgets().filter((b) => b.pct >= 80);
  if (toWatch.length > 0) {
    const rows = toWatch.map((b) => {
      const { level, text } = budgetLevel(b);
      return `<div class="insight-bar-row">
        <div class="insight-bar-head"><span>${escapeHtml(budgetName(b))}</span><span class="${level === "over" ? 'insight-warn' : 'insight-highlight'}">${icon(LEVEL_ICONS[level], "icon-sm")} ${text}</span></div>
        <div class="insight-bar-track"><div class="insight-bar-fill ${level === "over" ? 'over' : ''}" style="width:${Math.min(100, b.pct)}%"></div></div>
      </div>`;
    }).join("");
    cards.push(`<div class="insight-card">
      <h4>${icon("warn", "icon-sm")} ${t("Budgets to watch")}</h4>
      <div class="insight-bars">${rows}</div>
    </div>`);
  }

  // 6. Habit — one friendly line
  const average = (isWeekend) => {
    const amounts = records.filter((tx) => tx.type === "expense" && [0, 6].includes(dateFromISO(tx.dateISO).getDay()) === isWeekend).map((tx) => tx.amount);
    return amounts.length ? roundMoney(amounts.reduce((sum, a) => sum + a, 0) / amounts.length) : 0;
  };
  const weekdays = average(false);
  const weekends = average(true);
  if (weekdays && weekends && weekdays !== weekends) {
    const moreWeekend = weekends > weekdays;
    cards.push(`<div class="insight-card">
      <h4>${icon("calendar", "icon-sm")} ${t("Your habit")}</h4>
      <div class="insight-line">${t("You spend more on {days} — about {avg} per transaction vs {other}.", { days: `<strong>${moreWeekend ? t("weekends") : t("weekdays")}</strong>`, avg: `<b class="insight-highlight">${money(Math.max(weekdays, weekends))}</b>`, other: money(Math.min(weekdays, weekends)) })}</div>
    </div>`);
  }

  els.insightsContent.innerHTML = cards.join("");
}

/* ─── Receipt OCR Scan ─── */
let receiptStream = null;
let cameraStart = 0; // tells a camera that is still starting from the one wanted now
let receiptScan = 0; // the same for a photo that is still being read
let receiptReader = null; // promise of the text recognition, loaded at the first scan
let receiptFound = null; // { amount, note } from the last photo

/** Tesseract.js, from the internet: its script, then some MB for the engine and English. */
function loadReceiptReader() {
  receiptReader ??= (async () => {
    if (!globalThis.Tesseract) await loadClassicScript("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js");
    // A language file that can't be downloaded is only reported to errorHandler.
    return new Promise((resolve, reject) => {
      globalThis.Tesseract.createWorker("eng", 1, { errorHandler: reject }).then(resolve, reject);
    });
  })().catch((err) => {
    receiptReader = null; // the next scan tries again
    throw err;
  });
  return receiptReader;
}

function stopReceiptCamera() {
  cameraStart++;
  receiptStream?.getTracks().forEach((track) => track.stop());
  receiptStream = null;
  if (els.receiptVideo) els.receiptVideo.hidden = true;
  if (els.receiptCaptureBtn) els.receiptCaptureBtn.hidden = true;
}

/** An empty dialog: no camera, no photo, no result. A photo still being read is dropped. */
function clearReceiptScan() {
  stopReceiptCamera();
  receiptScan++;
  receiptFound = null;
  els.receiptPreview.hidden = true;
  els.receiptResult.hidden = true;
  showMessage(els.receiptStatus);
}

function openReceiptModal() {
  clearReceiptScan();
  els.receiptModal.hidden = false;
}

function closeReceiptModal() {
  clearReceiptScan();
  els.receiptModal.hidden = true;
}

async function startReceiptCamera() {
  clearReceiptScan();
  const start = cameraStart;
  try {
    // Without a wanted size, cameras give 640 × 480: too little to read small print.
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    // The dialog was closed, or the button tapped again, while the camera started.
    if (start !== cameraStart) return stream.getTracks().forEach((track) => track.stop());
    receiptStream = stream;
    els.receiptVideo.srcObject = receiptStream;
    els.receiptVideo.hidden = false;
    els.receiptCaptureBtn.hidden = false;
    showMessage(els.receiptStatus, () => t("Point camera at receipt and tap Capture."));
  } catch {
    if (start === cameraStart) showMessage(els.receiptStatus, () => t("Camera not available. Try uploading an image instead."));
  }
}

function captureFromVideo() {
  const { receiptVideo: video, receiptCanvas: canvas } = els;
  if (!video.videoWidth) return; // no picture yet
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0);
  scanReceipt(canvas.toDataURL("image/jpeg", 0.9));
}

/** Reads the amount and a note off a photo: a data URL or a promise of one, null when it can't be read. */
async function scanReceipt(photo) {
  clearReceiptScan();
  const scan = receiptScan;
  // Only the photo wanted now may show something: the dialog may be closed, or have another one.
  const say = (text) => scan === receiptScan && showMessage(els.receiptStatus, text);
  const unreadable = () => say(() => t("The photo couldn't be read. Try another one."));

  const dataUrl = await photo;
  if (scan !== receiptScan) return;
  if (!dataUrl) return unreadable();
  els.receiptPreview.src = dataUrl;
  els.receiptPreview.hidden = false;

  say(() => t("Loading OCR engine…"));
  let reader;
  try {
    reader = await loadReceiptReader();
  } catch {
    return say(() => t("The scanner couldn't be loaded. It needs an internet connection the first time."));
  }
  say(() => t("Analyzing receipt…"));
  let text;
  try {
    ({ data: { text } } = await reader.recognize(dataUrl));
  } catch {
    receiptReader = null; // it may be out of memory: the next scan starts a new one
    reader.terminate();
    return unreadable();
  }
  if (scan !== receiptScan) return;
  const { amount, note } = (receiptFound = readReceipt(text));
  if (amount == null && !note) return unreadable();
  setText(els.receiptAmountResult, () => (amount != null ? money(amount) : t("Not detected")));
  setText(els.receiptTextResult, () => note || t("Not detected"));
  els.receiptResult.hidden = false;
  say(() => t("Done! Review the extracted data below."));
}

function applyReceiptToForm() {
  const { amount, note } = receiptFound;
  if (amount != null) els.txAmount._bankPrefill(amount);
  if (note) els.txNote.value = note;
  checkForm();
  closeReceiptModal();
}

/* ─── Dashboard ─── */
function renderDashboard() {
  const now = new Date();
  const month = periodOf("month", now);
  const { expense, revenue, net } = sumUp(recordsIn(month, transactions));
  const show = (id, amount) => {
    const el = document.getElementById(id);
    el.textContent = money(amount);
    return el;
  };
  const balanceColor = (amount) => (amount >= 0 ? "var(--success)" : "var(--danger)");

  show("dashExpense", expense);
  show("dashRevenue", revenue);
  show("dashNet", net).style.color = balanceColor(net);
  document.getElementById("dashCount").textContent = String(transactions.length);

  // Salary allocation: this month's income − monthly category budgets
  const budgets = currentBudgets();
  const budgeted = roundMoney(budgets.reduce((sum, b) => (b.unit === "month" ? sum + b.budget : sum), 0));
  const remaining = roundMoney(revenue - budgeted);
  show("allocIncome", revenue);
  show("allocBudgeted", budgeted);
  show("allocRemaining", remaining).style.color = balanceColor(remaining);

  const allocBar = document.getElementById("allocBar");
  allocBar.style.width = `${revenue > 0 ? Math.min(percentOf(budgeted, revenue), 100) : budgeted > 0 ? 100 : 0}%`;
  allocBar.classList.toggle("over", remaining < 0);
  document.getElementById("allocNote").textContent =
    revenue <= 0 ? t("No income recorded this month yet.")
    : remaining < 0 ? t("Over-allocated by {amount} — your monthly budgets exceed this month's income.", { amount: money(-remaining) })
    : t("{pct}% of income budgeted — {amount} still unallocated.", { pct: Math.floor(percentOf(budgeted, revenue)), amount: money(remaining) });

  // Recent transactions (last 5)
  const dashRecent = document.getElementById("dashRecentTx");
  if (dashRecent) {
    const recent = transactions.slice(0, 5);
    if (recent.length === 0) {
      dashRecent.innerHTML = `<div class="muted small">${t("No recent transactions.")}</div>`;
    } else {
      dashRecent.innerHTML = recent.map((tx) => {
        const cls = tx.type === "expense" ? "expense" : "revenue";
        const sign = tx.type === "expense" ? "-" : "+";
        return `<div class="dash-recent-item">
          <span>${escapeHtml(tx.dateISO)}</span>
          <span class="dash-tx-note">${escapeHtml(categoryLabel(tx))} ${escapeHtml(tx.note || "")}</span>
          <span class="dash-tx-amount ${cls}">${sign}${money(tx.amount)}</span>
        </div>`;
      }).join("");
    }
  }

  // Budget alerts, then the monthly budgets that are heading over
  const today = dateObjToISO(now);
  const lines = budgets.filter((b) => b.pct >= 80).map((b) => {
    const { level, text } = budgetLevel(b);
    return `<div class="dash-alert-item">${escapeHtml(budgetName(b))}: ${money(b.used)} / ${money(b.budget)} — ${icon(LEVEL_ICONS[level], "icon-sm")} ${text}</div>`;
  });
  for (const b of budgets) {
    if (b.unit !== "month" || b.pct >= 100) continue;
    const totals = forecastMonth(b.records, today);
    const projected = totals[totals.length - 1];
    if (projected <= b.budget) continue;
    const day = now.getDate() + totals.findIndex((total) => total > b.budget);
    lines.push(`<div class="dash-alert-item dash-forecast-item">${icon("activity", "icon-sm")} ${t("{name}: at this rate you'll spend ~{projected} (budget {budget}) — likely over around day {day}.", { name: escapeHtml(b.category.name), projected: money(projected), budget: money(b.budget), day })}</div>`);
  }
  document.getElementById("dashBudgetAlerts").innerHTML = lines.join("") || `<div class="muted small">${icon("check", "icon-sm")} ${t("All budgets are on track.")}</div>`;

  renderUpcoming();
  renderHeatmapCalendar();
  renderMonthComparison();

  // Keep the trend chart in sync when categories or transactions change while
  // the dashboard is on screen.
  const dashSection = document.querySelector('.view-section[data-view="dashboard"]');
  if (dashSection && dashSection.classList.contains("active")) {
    renderTrendChart();
    renderCashflowChart();
  }
}

function renderMonthComparison() {
  const summary = document.getElementById("momSummary");
  const catsEl = document.getElementById("momCategories");
  if (!summary) return;

  const month = periodOf("month", new Date());
  const current = recordsIn(month, transactions);
  const previous = recordsIn(periodBefore("month", month), transactions);
  if (!current.length && !previous.length) {
    summary.innerHTML = `<div class="muted small">${t("Not enough data to compare yet.")}</div>`;
    if (catsEl) catsEl.innerHTML = "";
    return;
  }

  // higherIsBad: for expense, an increase is "bad" (red); for income it's "good" (green)
  const deltaRow = (label, curVal, prevVal, higherIsBad) => {
    const diff = roundMoney(curVal - prevVal);
    const pct = prevVal > 0 ? Math.round(percentOf(diff, prevVal)) : (curVal > 0 ? 100 : 0);
    const flat = diff === 0;
    const up = diff > 0;
    const arrow = flat ? "→" : up ? "↑" : "↓";
    const cls = flat ? "" : (up !== higherIsBad ? "revenue" : "expense");
    const sign = diff > 0 ? "+" : "";
    return `<div class="mom-row">
      <span class="mom-label">${label}</span>
      <span class="mom-vals">${money(curVal)} <span class="muted small">${t("vs")} ${money(prevVal)}</span></span>
      <span class="mom-delta ${cls}">${arrow} ${sign}${money(diff)}${prevVal > 0 ? ` (${sign}${pct}%)` : ""}</span>
    </div>`;
  };

  const now = sumUp(current);
  const before = sumUp(previous);
  summary.innerHTML =
    deltaRow(t("Expense"), now.expense, before.expense, true) +
    deltaRow(t("Income"), now.revenue, before.revenue, false);

  // Biggest per-category expense changes
  const nowBy = amountsByName(current);
  const beforeBy = amountsByName(previous);
  const changes = [...new Set([...nowBy.keys(), ...beforeBy.keys()])].map((name) => {
    const p = beforeBy.get(name) || 0;
    return { name, p, diff: roundMoney((nowBy.get(name) || 0) - p) };
  }).filter((c) => c.diff !== 0);
  changes.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  const top = changes.slice(0, 4);

  if (catsEl) {
    if (!top.length) {
      catsEl.innerHTML = `<div class="muted small">${t("No category changes vs last month.")}</div>`;
    } else {
      catsEl.innerHTML = `<div class="mom-cat-title muted small">${t("Biggest category changes")}</div>` + top.map((x) => {
        const up = x.diff > 0;
        const arrow = up ? "↑" : "↓";
        const cls = up ? "expense" : "revenue";
        const sign = up ? "+" : "";
        const pct = x.p > 0 ? ` (${sign}${Math.round(percentOf(x.diff, x.p))}%)` : "";
        return `<div class="mom-cat-row">
          <span>${escapeHtml(x.name)}</span>
          <span class="mom-delta ${cls}">${arrow} ${sign}${money(x.diff)}${pct}</span>
        </div>`;
      }).join("");
    }
  }
}

/* ─── Dashboard charts: the last six months ─── */
const dashCharts = {};

/** The last six months, this one included. */
function lastSixMonths() {
  const months = [periodOf("month", new Date())];
  while (months.length < 6) months.unshift(periodBefore("month", months[0]));
  return months;
}

/** Draws a chart in the theme's colours, or shows a `message` in its place. */
async function drawDashChart(id, { type, months, datasets, message }) {
  const Chart = await ensureChartJs().catch(() => null); // for a message too: so the last call wins
  const canvas = document.getElementById(id);
  const messageEl = document.getElementById(`${id}Message`);
  const text = message || (Chart ? "" : t("Chart unavailable."));
  messageEl.textContent = text;
  messageEl.hidden = !text;
  canvas.style.visibility = text ? "hidden" : "visible";
  dashCharts[id]?.destroy();
  dashCharts[id] = null;
  if (text) return;

  Chart.defaults.color = cssVar("--muted", "#697586");
  Chart.defaults.borderColor = cssVar("--border", "#e4e7ec");
  const axis = { ticks: { font: { size: 10 } } };
  dashCharts[id] = new Chart(canvas, {
    type,
    data: { labels: months.map((m) => m.from.slice(0, 7)), datasets },
    options: {
      responsive: true,
      plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
      scales: { x: axis, y: { ...axis, beginAtZero: true } },
    },
  });
}

/* Category trends: a line for each category picked above the chart. The choice is remembered
   on this device. */
const TREND_SELECTION_KEY = "accountBook.trendCategories";
const TREND_MAX_DEFAULT = 5;
let trendSelectedCatIds = null;

function loadTrendSelection() {
  if (trendSelectedCatIds) return trendSelectedCatIds;
  try {
    const raw = readSetting(TREND_SELECTION_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    trendSelectedCatIds = Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : null;
  } catch {
    trendSelectedCatIds = null;
  }
  return trendSelectedCatIds;
}

function saveTrendSelection(ids) {
  trendSelectedCatIds = ids;
  saveSetting(TREND_SELECTION_KEY, JSON.stringify(ids));
}

/** What can be picked: categories with spending in these months, largest first, then the rest. */
function trendCategoryOptions(months) {
  const spent = spendingByCategory(recordsIn({ from: months[0].from, to: months[months.length - 1].to }, transactions));
  const rest = categories
    .filter((c) => !spent.some((s) => s.name === c.name))
    .map((c) => ({ id: c.id, name: c.name, amount: 0 }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [...spent, ...rest];
}

function resolveTrendSelection(options) {
  const available = new Set(options.map((o) => o.id));
  const saved = loadTrendSelection();
  if (saved) {
    // An explicitly emptied selection is respected; a stale one (categories
    // renamed away or deleted) falls back to the defaults below.
    if (!saved.length) return [];
    const kept = saved.filter((id) => available.has(id));
    if (kept.length) return kept;
  }
  const spent = options.filter((o) => o.amount > 0);
  return (spent.length ? spent : options).slice(0, TREND_MAX_DEFAULT).map((o) => o.id);
}

function renderTrendCategoryPicker(options, selected) {
  const wrap = document.getElementById("trendCategoryPicker");
  if (!wrap) return;
  if (!options.length) {
    wrap.innerHTML = "";
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  const chosen = new Set(selected);
  wrap.innerHTML = options.map((o) => {
    const on = chosen.has(o.id);
    return `<button type="button" class="trend-chip${on ? " active" : ""}" data-cat-id="${escapeHtml(o.id)}" aria-pressed="${on}">
      <span class="cat-dot" style="background:${on ? categoryColor(o.id) : "var(--border)"}"></span>
      <span class="trend-chip-name">${escapeHtml(o.name)}</span>
      <span class="trend-chip-amount">${money(o.amount)}</span>
    </button>`;
  }).join("");
}

function renderTrendChart() {
  if (document.body.dataset.view !== "dashboard") return; // drawn when Dashboard opens
  const months = lastSixMonths();
  const options = trendCategoryOptions(months);
  const anySpending = options.some((o) => o.amount > 0);
  const selected = anySpending ? resolveTrendSelection(options) : [];
  renderTrendCategoryPicker(options, selected);

  const byMonth = months.map((m) => amountsByName(recordsIn(m, transactions)));
  drawDashChart("trendChart", {
    type: "line",
    months,
    message:
      !options.length ? t("Add a category to see trends.")
      : !anySpending ? t("No expenses in the last 6 months.")
      : !selected.length ? t("Select at least one category to see its trend.")
      : "",
    datasets: options.filter((o) => selected.includes(o.id)).map(({ id, name }) => {
      const color = categoryColor(id);
      return { label: name, data: byMonth.map((amounts) => amounts.get(name) || 0), borderColor: color, backgroundColor: color, fill: false, tension: 0.3 };
    }),
  });
}

function toggleTrendCategory(catId) {
  const current = resolveTrendSelection(trendCategoryOptions(lastSixMonths()));
  const next = current.includes(catId) ? current.filter((id) => id !== catId) : [...current, catId];
  saveTrendSelection(next);
  renderTrendChart();
}

/* Income and expense per month. */
function renderCashflowChart() {
  if (document.body.dataset.view !== "dashboard") return; // drawn when Dashboard opens
  const months = lastSixMonths();
  const totals = months.map((m) => sumUp(recordsIn(m, transactions)));
  const bars = (label, data, color) => ({ label, data, backgroundColor: `${color}aa`, borderColor: color, borderWidth: 1 });
  drawDashChart("cashflowChart", {
    type: "bar",
    months,
    message: transactions.length ? "" : t("No data yet."),
    datasets: [
      bars(t("Income"), totals.map((m) => m.revenue), "#22c55e"),
      bars(t("Expense"), totals.map((m) => m.expense), "#e54360"),
    ],
  });
}

/* ─── Spending Heatmap Calendar (current month) ─── */
function renderHeatmapCalendar() {
  const wrap = document.getElementById("heatmapCalendar");
  if (!wrap) return;

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const monthKey = currentMonthValue(now);
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const byDay = new Map();
  let maxSpend = 0;
  for (const tx of transactions) {
    if (tx.type !== "expense" || !tx.dateISO) continue;
    if (tx.dateISO.substring(0, 7) !== monthKey) continue;
    const day = Number(tx.dateISO.substring(8, 10));
    const v = (byDay.get(day) || 0) + tx.amount;
    byDay.set(day, v);
    if (v > maxSpend) maxSpend = v;
  }

  const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => t(d));
  let html = dayNames.map((d) => `<div class="heatmap-dayname">${d}</div>`).join("");

  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  for (let i = 0; i < firstWeekday; i++) html += '<div class="heatmap-cell heatmap-empty"></div>';

  for (let day = 1; day <= daysInMonth; day++) {
    const spend = byDay.get(day) || 0;
    const intensity = maxSpend > 0 ? spend / maxSpend : 0;
    let level = 0;
    if (spend > 0) level = intensity > 0.66 ? 3 : intensity > 0.33 ? 2 : 1;
    const dateISO = `${monthKey}-${String(day).padStart(2, "0")}`;
    const title = spend > 0 ? t("{date}: {amount} — tap for details", { date: dateISO, amount: money(spend) }) : t("{date} — tap for details", { date: dateISO });
    html += `<div class="heatmap-cell heatmap-l${level} heatmap-clickable" data-date="${dateISO}" title="${escapeHtml(title)}"><span class="heatmap-daynum">${day}</span></div>`;
  }

  wrap.innerHTML = html;
}

function openDayDetail(dateISO) {
  const modal = document.getElementById("dayDetailModal");
  const title = document.getElementById("dayDetailTitle");
  const summary = document.getElementById("dayDetailSummary");
  const list = document.getElementById("dayDetailList");
  if (!modal) return;

  const dayTxs = transactions.filter((t) => t.dateISO === dateISO);
  const { expense, revenue: income, net } = sumUp(dayTxs);

  if (title) title.innerHTML = `${icon("calendar")} ${escapeHtml(dateISO)}`;
  if (summary) {
    summary.innerHTML = `
      <span class="day-detail-stat"><span class="muted small">${t("Expense")}</span><b class="mom-delta expense">${money(expense)}</b></span>
      <span class="day-detail-stat"><span class="muted small">${t("Income")}</span><b class="mom-delta revenue">${money(income)}</b></span>
      <span class="day-detail-stat"><span class="muted small">${t("Net")}</span><b>${money(net)}</b></span>`;
  }
  if (list) {
    if (!dayTxs.length) {
      list.innerHTML = `<div class="muted small">${t("No transactions on this day.")}</div>`;
    } else {
      list.innerHTML = dayTxs.map((t) => {
        const exp = t.type === "expense";
        return `<div class="day-detail-item">
          <span class="day-detail-cat">${escapeHtml(categoryLabel(t))}${t.note ? ` <span class="muted small">${escapeHtml(t.note)}</span>` : ""}</span>
          <span class="mom-delta ${exp ? "expense" : "revenue"}">${exp ? "-" : "+"}${money(t.amount)}</span>
        </div>`;
      }).join("");
    }
  }
  modal.hidden = false;
}

function closeDayDetail() {
  const modal = document.getElementById("dayDetailModal");
  if (modal) modal.hidden = true;
}

/* ─── Budget browser notifications ─── */
const ALERTS_SENT_KEY = "accountBook.budgetAlertsSent";
let alertsSent = (readSetting(ALERTS_SENT_KEY) || "").split("\n");

/**
 * Notifies when a budget reaches 80% and again when it is over: once per period and amount
 * on this device, also across launches.
 */
function sendBudgetAlerts() {
  if (!alertsOn()) return;
  const now = new Date();
  const running = [periodOf("month", now).from, periodOf("year", now).from, "always"];
  for (const b of currentBudgets()) {
    if (b.pct < 80) continue;
    const over = b.pct > 100;
    const key = [b.period?.from ?? "always", over ? "over" : "80%", b.budget, b.category.id].join(" ");
    if (alertsSent.includes(key)) continue;
    alertsSent = [...alertsSent.filter((k) => running.includes(k.split(" ")[0])), key];
    saveSetting(ALERTS_SENT_KEY, alertsSent.join("\n"));
    const amounts = { name: budgetName(b), spent: money(b.used), budget: money(b.budget) };
    if (over) notify(t("Budget exceeded"), t("{name}: {spent} / {budget} — over by {over}", { ...amounts, over: money(b.used - b.budget) }), key);
    else notify(t("Budget warning"), t("{name}: {pct}% of budget used ({spent} / {budget})", { ...amounts, pct: Math.floor(b.pct) }), key);
  }
}

/** Shows a notification; one with the same `tag` takes its place. */
function notify(title, body, tag) {
  // An iPhone home-screen app can only show notifications through its service
  // worker (new Notification() isn't supported there); browsers without a
  // worker fall back to the page API.
  const options = { body, tag, icon: "./icons/icon-192.png" };
  const fallback = () => { try { new Notification(title, options); } catch { /* unsupported */ } };
  const worker = navigator.serviceWorker && navigator.serviceWorker.getRegistration
    ? navigator.serviceWorker.getRegistration()
    : Promise.resolve(null);
  worker
    .then((reg) => (reg && typeof reg.showNotification === "function" ? reg.showNotification(title, options) : fallback()))
    .catch(fallback);
}

/** Whether alerts are switched on, and the device lets the app show them. */
function alertsOn() {
  return budgetAlertsEnabled && typeof Notification !== "undefined" && Notification.permission === "granted";
}

async function toggleBudgetAlerts() {
  if (alertsOn()) {
    budgetAlertsEnabled = false;
    saveSetting("accountBook.budgetAlerts", "off");
  } else if (typeof Notification !== "undefined" && (await Notification.requestPermission()) === "granted") {
    budgetAlertsEnabled = true;
    saveSetting("accountBook.budgetAlerts", "on");
    sendBudgetAlerts();
  }
  updateBudgetAlertsUi();
}

function updateBudgetAlertsUi() {
  els.toggleBudgetAlertsBtn.textContent = alertsOn() ? t("Disable Budget Alerts") : t("Enable Budget Alerts");
  els.budgetAlertsStatus.textContent =
    alertsOn() ? t("On — you'll be alerted at 80% and over budget.")
    : typeof Notification === "undefined" ? t("Notifications not supported on this device.")
    : Notification.permission === "denied" ? t("Permission denied. Enable notifications in your browser settings.")
    : t("Off");
}

/* ─── Savings Goals ─── */
/* ─── Savings Goals → extracted to js/features/goals.js (createGoals) ─── */

/* ─── Debts / Lending → extracted to js/features/debts.js (createDebts) ─── */

/* ─── Subscriptions → extracted to js/features/subscriptions.js (createSubscriptions) ─── */

/* ─── Receipt Photos → extracted to js/features/receipts.js (createReceipts) ─── */

/* ─── Recurring Transactions → extracted to js/features/recurring.js (createRecurring) ─── */

/* ─── Settings: Currency ─── */
// The settings listener then shows it before every amount.
function saveCurrencySymbol() {
  const symbol = cleanCurrencySymbol(els.currencySymbolInput.value);
  const { settings: settingsCol } = userCollections(uid);
  saveInBackground(setDoc(doc(settingsCol, "preferences"), { currencySymbol: symbol }, { merge: true }));
}

/* ─── Data Export/Import ─── */
/** Hands a file to the user: to download, or in the iPhone's home-screen app to share. */
async function saveFile(name, type, content) {
  const file = new File([content], name, { type });
  // A download there shows the file over the app, without a way back. The share sheet
  // has "Save to Files".
  if (isIosHomeScreenApp() && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (err) {
      if (["AbortError", "InvalidStateError"].includes(err.name)) return; // closed, or still open
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000); // Safari reads it only after the click
}

function exportDataAsJson() {
  // What hasn't arrived yet would be missing from the file.
  const problem = notArrived.size ? stillLoading : undefined;
  showMessage(els.backupStatus);
  showMessage(els.backupError, problem);
  if (problem) return;

  const data = {
    exportDate: new Date().toISOString(),
    categories: categories.map(exportRecord),
    transactions: transactions.map(exportRecord),
    savingsGoals: savingsGoals.map(exportRecord),
    targets: targets.map(exportRecord),
    recurringRules: recurringRules.map(exportRecord),
    debts: debts.map(exportRecord),
    subscriptions: subscriptions.map(exportRecord),
    templates: templates.map(exportRecord),
    settings: { currencySymbol },
  };
  saveFile(`accountbook-backup-${todayISO()}.json`, "application/json", JSON.stringify(data, null, 2));
}

async function importDataFromJson(file) {
  const cols = userCollections(uid);
  const fail = (say) => {
    showMessage(els.backupStatus);
    showMessage(els.backupError, say);
  };
  fail(); // clears what the last one said
  let parsed = null;
  try {
    parsed = parseBackup(JSON.parse(await file.text()), { today: todayISO(), newId: () => doc(cols.transactions).id });
  } catch (err) {
    console.warn("Not a backup:", err);
  }
  if (!parsed) return fail(() => t("This file isn't a backup of the Account Book."));

  const ok = await showConfirmToast(t("Restore this backup? Its records replace the same records in your account; nothing else is deleted. Receipt photos aren't in a backup."), { confirmLabel: t("Restore"), danger: false });
  if (!ok) return;
  if (notArrived.size) return fail(stillLoading); // the account's own deposits are needed below

  // Records keep their ids from the file, so they link to their categories again and a
  // second import overwrites instead of duplicating. What the file has replaces what is
  // there; fields it doesn't have stay (such as a record's photo count), and so do the
  // deposits made since: a goal's are one list.
  const goals = parsed.savingsGoals.map((goal) => {
    const here = savingsGoals.find((g) => g.id === goal.id);
    if (!here) return goal;
    const { contributions, ...data } = goal.data;
    const missing = missingContributions(contributions, here.contributions);
    return { ...goal, data: missing.length ? { ...data, contributions: arrayUnion(...missing) } : data };
  });
  // Up to 450 writes per batch (Firestore allows 500).
  const groups = [
    [cols.categories, parsed.categories],
    [cols.transactions, parsed.transactions],
    [cols.savingsGoals, goals],
    [cols.targets, parsed.targets],
    [cols.recurring, parsed.recurringRules],
    [cols.debts, parsed.debts],
    [cols.subscriptions, parsed.subscriptions],
    [cols.templates, parsed.templates],
  ];
  const commits = [];
  let writes = batch();
  let pending = 0;
  const put = (ref, data) => {
    writes.set(ref, data, { mergeFields: Object.keys(data) });
    if (++pending === 450) {
      commits.push(writes.commit());
      writes = batch();
      pending = 0;
    }
  };
  for (const [col, records] of groups) {
    // Not the server's time, which is for new items: see addItem(). So it is `updatedAt` that
    // tells other phones of a restored record: see js/follow-records.js.
    const changed = col === cols.transactions ? { updatedAt: serverTimestamp() } : {};
    for (const r of records) put(doc(col, r.id), { ...r.data, createdAt: r.createdAt || new Date(), ...changed });
  }
  if (parsed.currencySymbol != null) put(doc(cols.settings, "preferences"), { currencySymbol: parsed.currencySymbol });
  if (pending) commits.push(writes.commit());

  // The app already shows the imported data (local copy); offline, the commits complete
  // once the connection is back.
  showMessage(els.backupStatus, () => {
    const message = t("Imported {categories} categories, {transactions} transactions, {goals} goals, {recurring} recurring rules, {debts} debts, {subscriptions} subscriptions.", {
      categories: parsed.categories.length,
      transactions: parsed.transactions.length,
      goals: parsed.savingsGoals.length,
      recurring: parsed.recurringRules.length,
      debts: parsed.debts.length,
      subscriptions: parsed.subscriptions.length,
    });
    return parsed.skipped ? `${message} ${t("Skipped {n} invalid entries.", { n: parsed.skipped })}` : message;
  });
  Promise.all(commits).catch((err) => fail(() => t("Not everything in the backup was saved. {message} You can import the file again: nothing is added twice.", { message: friendlyDbError(err) })));
}

/** Scroll to top of the page for pagination UX */
function scrollToRecordList() {
  if (window.scrollY < 10) return; /* Already at top, skip */
  setTimeout(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, 50);
}

/**
 * An amount field typed like a bank app's: "1001" shows 10.01, "15.5" shows 15.50 (see
 * addAmountKey). `_bankPrefill(amount)` fills it from a stored amount.
 */
function initBankAmountInput(el) {
  let keys = ""; // what was typed
  let typed = true; // false for a stored or pasted amount: a point after it means nothing
  let shown = "";

  function show() {
    shown = keys ? centsText(amountKeysToCents(keys)) : "";
    if (!keys) typed = true;
    if (el.value === shown) return;
    el.value = shown;
    // The caret stays at the end, where the next digit goes.
    try { el.setSelectionRange(shown.length, shown.length); } catch { /* not in the page */ }
  }

  function setCents(cents) {
    keys = cents > 0 ? String(cents) : "";
    typed = false;
    show();
  }

  // Works from what the input event says was typed rather than from keydown, which phone
  // keyboards don't report (and whose digits can't be held back there).
  el.addEventListener("input", (e) => {
    const added = String(e.inputType || "").startsWith("insert") && e.data ? e.data : "";
    if (added && (el.value === shown + added || el.value === added)) {
      if (el.value === added) { keys = ""; typed = true; } // typed over the old amount
      for (const key of added) {
        if (typed || /\p{Nd}/u.test(key)) keys = addAmountKey(keys, key);
      }
    } else if (e.inputType === "deleteContentBackward" && el.value === shown.slice(0, -1)) {
      keys = keys.slice(0, -1);
    } else if (el.value !== shown) {
      // Changed somewhere in the middle: take the digits that are left, as if typed.
      const digits = el.value.replace(/\D/g, "").replace(/^0+/, "");
      keys = [...digits].reduce(addAmountKey, "");
      typed = false;
    }
    show();
  });

  const paste = (e, text) => {
    e.preventDefault();
    const cents = pastedAmountCents(text);
    if (cents == null) return;
    setCents(cents);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  el.addEventListener("paste", (e) => paste(e, e.clipboardData?.getData("text")));
  el.addEventListener("drop", (e) => paste(e, e.dataTransfer?.getData("text")));

  el._bankPrefill = (amount) => setCents(Math.round(Number(amount) * 100) || 0);
}

function wireEvents() {
  const menuBtn = document.getElementById("menuBtn");
  const sidebar = document.getElementById("sidebar");
  const sidebarOverlay = document.getElementById("sidebarOverlay");
  const closeSidebarBtn = document.getElementById("closeSidebar");
  const sidebarItems = document.querySelectorAll(".sidebar-item");
  const viewSections = document.querySelectorAll(".view-section");

  function openSidebar() {
    if (window.innerWidth >= 980) {
      /* Desktop: toggle collapsed state */
      document.body.classList.toggle("sidebar-collapsed");
      return;
    }
    sidebar.classList.add("open");
    sidebarOverlay.classList.add("open");
    sidebarOverlay.hidden = false;
  }

  function closeSidebar() {
    if (window.innerWidth >= 980) {
      /* Desktop: collapse sidebar */
      document.body.classList.add("sidebar-collapsed");
      return;
    }
    sidebar.classList.remove("open");
    sidebarOverlay.classList.remove("open");
    setTimeout(() => { sidebarOverlay.hidden = !sidebar.classList.contains("open"); }, 300);
  }

  function switchView(viewName) {
    clearConfirmToast(); // a prompt belongs to the screen that asked
    recurring.showRunStatus(() => "");
    // Lets CSS adapt to the screen (e.g. no "+" button on Add Record itself).
    document.body.dataset.view = viewName;
    viewSections.forEach((s) => {
      s.classList.toggle("active", s.dataset.view === viewName);
    });
    sidebarItems.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    /* Close sidebar after navigation on all screen sizes */
    if (window.innerWidth < 980) {
      closeSidebar();
    } else {
      document.body.classList.add("sidebar-collapsed");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (viewName === "insights") {
      renderInsights();
    }
    if (viewName === "stats") {
      renderStats();
    }
    if (viewName === "dashboard") {
      renderDashboard();
      renderTrendChart();
      renderCashflowChart();
    }
    if (viewName === "goals") {
      renderSavingsGoals();
    }
    if (viewName === "targets") {
      renderTargets();
    }
    if (viewName === "recurring") {
      renderRecurringRules();
    }
    if (viewName === "debts") {
      renderDebts();
    }
    if (viewName === "subscriptions") {
      renderSubscriptions();
    }
  }

  if (menuBtn) menuBtn.addEventListener("click", openSidebar);
  if (closeSidebarBtn) {
    closeSidebarBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeSidebar();
    });
  }
  if (sidebarOverlay) sidebarOverlay.addEventListener("click", closeSidebar);

  sidebarItems.forEach((item) => {
    item.addEventListener("click", () => switchView(item.dataset.view));
  });

  /* -- Quick Add floating button + keyboard shortcuts -- */
  function jumpToAddRecord() {
    switchView("record");
    // Focus the amount so the user can start typing immediately.
    setTimeout(() => {
      const field = els.txAmount || els.txNote;
      if (field) field.focus();
    }, 120);
  }
  if (els.quickAddFab) {
    els.quickAddFab.addEventListener("click", jumpToAddRecord);
  }
  document.addEventListener("keydown", (e) => {
    if (dialogOnTop()) return; // not from behind it
    // Ignore when typing in an input/textarea/select or a modifier is held.
    const tag = (e.target && e.target.tagName) || "";
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tag) || e.target?.isContentEditable;
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (els.appContent && els.appContent.hidden) return; // only when signed in
    if (e.key === "n" || e.key === "N") {
      e.preventDefault();
      jumpToAddRecord();
    } else if (e.key === "/") {
      e.preventDefault();
      switchView("records");
      setTimeout(() => els.searchInput && els.searchInput.focus(), 120);
    }
  });

  /* Activate the default view */
  switchView("record");

  /* -- Collapsible sections on mobile -- */
  document.querySelectorAll(".collapsible-toggle").forEach((toggle) => {
    const section = toggle.closest(".collapsible-section");
    if (!section) return;
    const body = section.querySelector(".collapsible-body");
    const chevron = toggle.querySelector(".collapse-chevron");

    const setCollapsed = (collapsed) => {
      if (collapsed) {
        section.classList.add("collapsed");
        toggle.setAttribute("aria-expanded", "false");
        if (chevron) chevron.textContent = "▸";
      } else {
        /* Preserve scroll position so page doesn't jump */
        const prevTop = toggle.getBoundingClientRect().top;
        section.classList.remove("collapsed");
        toggle.setAttribute("aria-expanded", "true");
        if (chevron) chevron.textContent = "▾";
        /* Restore toggle to same visual position */
        const newTop = toggle.getBoundingClientRect().top;
        if (Math.abs(newTop - prevTop) > 2) {
          window.scrollBy(0, newTop - prevTop);
        }
      }
    };

    const doToggle = () => {
      setCollapsed(!section.classList.contains("collapsed"));
    };

    /* Scroll-aware toggle: ignore taps that were really scrolls */
    let _toggleTouchMoved = false;
    let _toggleTouchStartY = 0;
    toggle.addEventListener("touchstart", (e) => {
      _toggleTouchMoved = false;
      _toggleTouchStartY = e.touches[0].clientY;
    }, { passive: true });
    toggle.addEventListener("touchmove", (e) => {
      /* If finger moved more than 10px, it's a scroll, not a tap */
      if (Math.abs(e.touches[0].clientY - _toggleTouchStartY) > 10) {
        _toggleTouchMoved = true;
      }
    }, { passive: true });

    toggle.addEventListener("click", (e) => {
      if (_toggleTouchMoved) { _toggleTouchMoved = false; return; }
      doToggle();
    });
    toggle.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); doToggle(); }
    });

    /* Re-measure when content changes (e.g. new records) */
    if (body) {
      const observer = new MutationObserver(() => {
        /* Update item count badge */
        updateCollapsibleCount(toggle, section);
      });
      observer.observe(body, { childList: true, subtree: true });
    }
  });

  /* Helper: update the count badge on a collapsible toggle */
  function updateCollapsibleCount(toggle, section) {
    const labelEl = toggle.querySelector(".collapsible-label");
    if (!labelEl) return;
    const icon = toggle.dataset.icon || "";
    const label = toggle.dataset.label || "";
    const rows = section.querySelectorAll(".collapsible-body tbody tr");
    /* Don't count empty-state rows */
    const count = Array.from(rows).filter(r => !r.querySelector("td.muted")).length;
    const countBadge = count > 0 ? `<span class="collapsible-count">${count}</span>` : "";
    labelEl.innerHTML = `${icon} ${label} ${countBadge}`;
  }

  if (els.themeToggleBtn) {
    els.themeToggleBtn.addEventListener("click", () => {
      const current = document.documentElement.dataset.theme;
      applyTheme(current === "dark" ? "light" : "dark");
    });
  }

  const langToggleBtn = document.getElementById("langToggleBtn");
  if (langToggleBtn) {
    langToggleBtn.addEventListener("click", () => {
      applyLanguage(getLang() === "zh" ? "en" : "zh");
    });
  }

  els.signOutBtn.addEventListener("click", async () => {
    setAppError();
    els.signOutBtn.disabled = true;
    try {
      await Promise.race([photosAdded.catch(() => {}), new Promise((resolve) => setTimeout(resolve, 10000))]);
      const sent = await allChangesSent(1500).catch(() => true);
      const leave = sent || (await showConfirmToast(
        t("Some changes haven't reached the server yet. If you sign out now, they are only sent once you sign in again on this device."),
        { confirmLabel: t("Sign out") }
      ));
      if (leave) {
        draft.forget();
        await signOutUser();
      }
    } catch (e) {
      setAppError(() => friendlyDbError(e));
    }
    els.signOutBtn.disabled = false;
  });

  // Sign in is the form's submit button: Enter, or Go on a phone's keyboard, signs in.
  els.authForm.addEventListener("submit", (e) => {
    e.preventDefault();
    withEmail(signInWithEmailPassword);
  });
  els.signUpBtn.addEventListener("click", () => withEmail(signUpWithEmailPassword));
  els.googleBtn.addEventListener("click", () => tryToSignIn(signInWithGoogle));
  els.forgotPasswordBtn.addEventListener("click", forgotPassword);

  els.categoryForm.addEventListener("submit", (e) => {
    e.preventDefault();
    setAppError();
    if (editingCategoryId) updateCategory();
    else addCategory();
  });

  els.categoryTbody.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (btn) {
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      if (action === "delete-category") {
        deleteCategory(id);
        return;
      }
      if (action === "edit-category") {
        startCategoryEdit(id);
        return;
      }
    }

    const row = e.target.closest("tr");
    const id = row?.dataset?.categoryId;
    if (!id) return;

    openBudgetRecordsModal(id);
  });

  els.categoryTbody.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target.closest("button")) return;

    const row = e.target.closest("tr[data-category-id]");
    const id = row?.dataset?.categoryId;
    if (!id) return;

    e.preventDefault();
    openBudgetRecordsModal(id);
  });

  els.txForm.addEventListener("submit", (e) => {
    e.preventDefault();
    setAppError();
    showFormError();
    addTransaction();
  });

  els.txTbody.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    if (action === "delete-tx") {
      deleteRecord(id);
      return;
    }
    if (action === "edit-tx") {
      openEditModal(id);
      return;
    }
    if (action === "receipts-tx") {
      openReceiptViewer(id);
      return;
    }
  });

  const debouncedSearch = debounce(() => {
    searchTerm = els.searchInput.value;
    txPage = 1;
    renderTransactionsTable();
  }, 200);
  els.searchInput.addEventListener("input", debouncedSearch);

  els.clearSearchBtn.addEventListener("click", () => {
    els.searchInput.value = "";
    searchTerm = "";
    activeCategoryId = "";
    txPage = 1;
    renderCategoriesTable();
    renderTransactionsTable();
  });

  /* -- Advanced Record List filters -- */
  function syncFiltersFromInputs() {
    filters.dateFrom = els.filterDateFrom ? els.filterDateFrom.value : "";
    filters.dateTo = els.filterDateTo ? els.filterDateTo.value : "";
    filters.type = els.filterType ? els.filterType.value : "";
    filters.category = els.filterCategory ? els.filterCategory.value : "";
    filters.minAmount = els.filterMinAmount ? els.filterMinAmount.value : "";
    filters.maxAmount = els.filterMaxAmount ? els.filterMaxAmount.value : "";
    filters.tag = els.filterTag ? els.filterTag.value : "";
    txPage = 1;
    renderTransactionsTable();
  }
  [
    els.filterDateFrom, els.filterDateTo, els.filterType,
    els.filterCategory, els.filterMinAmount, els.filterMaxAmount,
  ].forEach((el) => {
    if (el) el.addEventListener("change", syncFiltersFromInputs);
  });
  if (els.filterTag) els.filterTag.addEventListener("input", debounce(syncFiltersFromInputs, 250));
  if (els.clearFiltersBtn) {
    els.clearFiltersBtn.addEventListener("click", () => {
      if (els.filterDateFrom) els.filterDateFrom.value = "";
      if (els.filterDateTo) els.filterDateTo.value = "";
      if (els.filterType) els.filterType.value = "";
      if (els.filterCategory) els.filterCategory.value = "";
      if (els.filterMinAmount) els.filterMinAmount.value = "";
      if (els.filterMaxAmount) els.filterMaxAmount.value = "";
      if (els.filterTag) els.filterTag.value = "";
      filters = { dateFrom: "", dateTo: "", type: "", category: "", minAmount: "", maxAmount: "", tag: "" };
      txPage = 1;
      renderTransactionsTable();
    });
  }

  if (els.cancelCategoryEdit) {
    els.cancelCategoryEdit.addEventListener("click", () => {
      cancelCategoryEdit();
    });
  }

  // Quick templates: save current form, apply chip, delete from settings
  if (els.saveTemplateBtn) {
    els.saveTemplateBtn.addEventListener("click", saveCurrentAsTemplate);
  }
  if (els.templateChips) {
    els.templateChips.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action='apply-template']");
      if (btn) applyTemplate(btn.dataset.id);
    });
  }
  if (els.templateManageList) {
    els.templateManageList.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action='delete-template']");
      if (btn) deleteTemplate(btn.dataset.id);
    });
  }

  // Budget alerts toggle
  if (els.toggleBudgetAlertsBtn) {
    els.toggleBudgetAlertsBtn.addEventListener("click", toggleBudgetAlerts);
  }
  updateBudgetAlertsUi();

  // Edit modal event listeners
  if (els.closeEditModal) {
    els.closeEditModal.addEventListener("click", closeEditModal);
  }
  if (els.closeBudgetRecordsModal) {
    els.closeBudgetRecordsModal.addEventListener("click", closeBudgetRecordsModal);
  }
  if (els.editTxCancelBtn) {
    els.editTxCancelBtn.addEventListener("click", closeEditModal);
  }
  if (els.budgetRecordsModal) {
    els.budgetRecordsModal.addEventListener("click", (e) => {
      if (e.target === els.budgetRecordsModal) closeBudgetRecordsModal();
    });
  }
  // A budget's records: tapping one opens the same edit form as the record list, over
  // this list, which stays open and shows the change once saved or deleted.
  if (els.budgetRecordsTbody) {
    els.budgetRecordsTbody.addEventListener("click", (e) => {
      const row = e.target.closest("tr[data-id]");
      if (row) openEditModal(row.dataset.id);
    });
    els.budgetRecordsTbody.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const row = e.target.closest("tr[data-id]");
      if (!row) return;
      e.preventDefault();
      openEditModal(row.dataset.id);
    });
  }
  // Delete in the edit form: asks first; once confirmed the form closes, the record
  // goes and Undo is offered, as in the record list.
  if (els.editTxDeleteBtn) {
    els.editTxDeleteBtn.addEventListener("click", () => {
      if (editingTransactionId) deleteRecord(editingTransactionId);
    });
  }

  // Budget records modal search & pagination
  if (els.budgetRecordsSearch) {
    let budgetSearchTimer;
    els.budgetRecordsSearch.addEventListener("input", () => {
      clearTimeout(budgetSearchTimer);
      budgetSearchTimer = setTimeout(() => {
        budgetRecordsSearchTerm = els.budgetRecordsSearch.value.trim();
        budgetRecordsPage = 1;
        syncBudgetRecordsModal();
      }, 200);
    });
  }
  if (els.budgetRecordsPrevBtn) {
    els.budgetRecordsPrevBtn.addEventListener("click", () => {
      budgetRecordsPage = Math.max(1, budgetRecordsPage - 1);
      syncBudgetRecordsModal();
    });
  }
  if (els.budgetRecordsNextBtn) {
    els.budgetRecordsNextBtn.addEventListener("click", () => {
      budgetRecordsPage += 1;
      syncBudgetRecordsModal();
    });
  }
  if (els.budgetRecordsDateFilter) {
    els.budgetRecordsDateFilter.addEventListener("change", () => {
      budgetRecordsDateFilter = els.budgetRecordsDateFilter.value;
      budgetRecordsPage = 1;
      syncBudgetRecordsModal();
    });
  }
  if (els.budgetRecordsClearDate) {
    els.budgetRecordsClearDate.addEventListener("click", () => {
      budgetRecordsDateFilter = "";
      if (els.budgetRecordsDateFilter) els.budgetRecordsDateFilter.value = "";
      budgetRecordsPage = 1;
      syncBudgetRecordsModal();
    });
  }

  if (els.editTxModal) {
    els.editTxModal.addEventListener("click", (e) => {
      if (e.target === els.editTxModal) closeEditModal();
    });
  }
  if (els.editTxForm) {
    els.editTxForm.addEventListener("submit", (e) => {
      e.preventDefault();
      setAppError();
      saveEditModal();
    });
  }

  if (els.txPrevBtn) {
    els.txPrevBtn.addEventListener("click", () => {
      txPage = Math.max(1, txPage - 1);
      renderTransactionsTable();
      scrollToRecordList();
    });
  }

  if (els.txNextBtn) {
    els.txNextBtn.addEventListener("click", () => {
      txPage = txPage + 1;
      renderTransactionsTable();
      scrollToRecordList();
    });
  }

  els.refreshStatsBtn.addEventListener("click", () => {
    renderStats();
  });

  els.statsRange.addEventListener("change", () => {
    setStatsInputVisibility();
    renderStats();
  });

  els.statsAnchorDate.addEventListener("change", () => {
    renderStats();
  });

  els.statsMonth.addEventListener("change", () => {
    renderStats();
  });

  els.statsYear.addEventListener("change", () => {
    renderStats();
  });

  els.budgetMonth.addEventListener("change", () => {
    renderBudgetScopeLabel();
    renderCategoriesTable();
    syncBudgetRecordsModal();
    updateCategoryBudgetHint();
    refreshEditingBudgetField();
  });

  if (els.categoryPeriod) {
    els.categoryPeriod.addEventListener("change", updateCategoryBudgetHint);
  }

  // Bank/TNG-style amount inputs
  if (els.txAmount) initBankAmountInput(els.txAmount);
  if (els.editTxAmount) initBankAmountInput(els.editTxAmount);

  // Duplicate detection and auto-categorization
  for (const field of [els.txCategory, els.txType, els.txAmount, els.txDate]) field.addEventListener("change", checkForm);
  for (const field of [els.txAmount, els.txNote]) field.addEventListener("input", debounce(checkForm, 300));
  els.txForm.addEventListener("input", keepDraft);

  // Receipt scan
  els.scanReceiptBtn.addEventListener("click", openReceiptModal);
  els.closeReceiptModal.addEventListener("click", closeReceiptModal);
  els.receiptModal.addEventListener("click", (e) => {
    if (e.target === els.receiptModal) closeReceiptModal();
  });
  els.receiptCameraBtn.addEventListener("click", startReceiptCamera);
  els.receiptCaptureBtn.addEventListener("click", captureFromVideo);
  els.receiptFileInput.addEventListener("change", (e) => {
    const [file] = e.target.files;
    e.target.value = ""; // so that the same photo can be picked again
    // A phone's photo has far more pixels than the text needs, and reading it takes that much longer.
    if (file) scanReceipt(receipts.smallDataUrl(file, 2000, 0.85));
  });
  els.receiptApplyBtn.addEventListener("click", applyReceiptToForm);
  els.receiptRetryBtn.addEventListener("click", clearReceiptScan);

  // Insights
  if (els.refreshInsightsBtn) {
    els.refreshInsightsBtn.addEventListener("click", renderInsights);
  }

  // Quick-fill Today button
  if (els.todayBtn) {
    els.todayBtn.addEventListener("click", () => {
      els.txDate.value = todayISO();
      checkForm();
    });
  }

  // Export CSV
  if (els.exportCsvBtn) {
    els.exportCsvBtn.addEventListener("click", () => {
      const data = listedTransactions();
      const problem = !arrived("transactions") ? stillLoading : data.length === 0 ? () => t("No records to export.") : undefined;
      setAppError(problem);
      if (problem) return;
      const csv = [
        [t("Date"), t("Category"), t("Type"), t("Amount"), t("Note"), t("Tags")].join(","),
        ...data.map((tx) => [
          csvCell(tx.dateISO),
          csvCell(categoryLabel(tx)),
          csvCell(tx.type === "expense" ? t("Expense") : t("Revenue")),
          roundMoney(tx.amount).toFixed(2),
          csvCell(tx.note),
          csvCell(Array.isArray(tx.tags) ? tx.tags.join(", ") : ""),
        ].join(",")),
      ].join("\n");
      saveFile(`account-book-${todayISO()}.csv`, "text/csv", "\uFEFF" + csv);
    });
  }

  // ── Savings Goals ──
  const goalForm = document.getElementById("goalForm");
  if (goalForm) {
    goalForm.addEventListener("submit", (e) => {
      e.preventDefault();
      addSavingsGoal();
    });
  }
  const goalsContainer = document.getElementById("goalsContainer");
  if (goalsContainer) {
    goalsContainer.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const { action, id, goalId } = btn.dataset;
      if (action === "delete-goal") deleteSavingsGoal(id);
      else if (action === "open-contribute") openContribute(id);
      else if (action === "cancel-contribute") cancelContribute();
      else if (action === "toggle-history") toggleHistory(id);
      else if (action === "delete-contribution") deleteContribution(goalId, id);
    });
    goalsContainer.addEventListener("submit", (e) => {
      const form = e.target.closest(".goal-contrib-form");
      if (!form) return;
      e.preventDefault();
      submitContribution(form);
    });
    goalsContainer.addEventListener("input", (e) => {
      const form = e.target.closest(".goal-contrib-form");
      if (form) captureDraft(form);
    });
  }

  // ── Dashboard: Upcoming rows open their own view ──
  const dashUpcoming = document.getElementById("dashUpcoming");
  if (dashUpcoming) {
    dashUpcoming.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action='open-upcoming']");
      if (btn && btn.dataset.view) switchView(btn.dataset.view);
    });
  }

  // ── Online / offline indicator (Firestore keeps working from its local cache) ──
  const offlinePill = document.getElementById("offlinePill");
  const updateOnlineStatus = () => {
    if (offlinePill) offlinePill.hidden = navigator.onLine !== false;
  };
  window.addEventListener("online", updateOnlineStatus);
  window.addEventListener("offline", updateOnlineStatus);
  updateOnlineStatus();

  // ── Help & Guide: "What's this?" links and Open buttons anywhere on the page ──
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-open-view]");
    if (!btn) return;
    e.preventDefault();
    const topic = btn.dataset.helpTopic;
    switchView(btn.dataset.openView);
    if (topic) {
      // Land on the matching card once the view has switched.
      setTimeout(() => {
        const target = document.getElementById(`help-${topic}`);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 200);
    }
  });

  // First-run tip on Add Record, shown until dismissed or the guide is opened.
  const firstRunTip = document.getElementById("firstRunTip");
  if (firstRunTip) {
    const TIP_KEY = "accountBook.helpTipDismissed";
    const dismissTip = () => {
      saveSetting(TIP_KEY, "1");
      firstRunTip.hidden = true;
    };
    firstRunTip.hidden = readSetting(TIP_KEY) === "1";
    const gotIt = document.getElementById("dismissFirstRunTip");
    if (gotIt) gotIt.addEventListener("click", dismissTip);
    const openGuide = firstRunTip.querySelector("[data-open-view='help']");
    if (openGuide) openGuide.addEventListener("click", dismissTip);
  }

  // ── Life Targets ──
  const targetForm = document.getElementById("targetForm");
  if (targetForm) {
    targetForm.addEventListener("submit", (e) => {
      e.preventDefault();
      addTarget();
    });
  }
  const targetsContainer = document.getElementById("targetsContainer");
  if (targetsContainer) {
    targetsContainer.addEventListener("click", (e) => {
      const toggleBtn = e.target.closest("[data-action='toggle-target']");
      if (toggleBtn && toggleBtn.dataset.id) { toggleTarget(toggleBtn.dataset.id); return; }
      const editBtn = e.target.closest("[data-action='edit-target']");
      if (editBtn && editBtn.dataset.id) { editTarget(editBtn.dataset.id); return; }
      const saveBtn = e.target.closest("[data-action='save-target']");
      if (saveBtn && saveBtn.dataset.id) { saveTarget(saveBtn.dataset.id); return; }
      const cancelBtn = e.target.closest("[data-action='cancel-target']");
      if (cancelBtn) { cancelEditTarget(); return; }
      const delBtn = e.target.closest("[data-action='delete-target']");
      if (delBtn && delBtn.dataset.id) deleteTarget(delBtn.dataset.id);
    });
    // Enter saves the edit, Escape cancels it.
    targetsContainer.addEventListener("keydown", (e) => {
      const input = e.target.closest("[data-edit-text], [data-edit-age]");
      if (!input || isComposingKey(e)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        const saveBtn = targetsContainer.querySelector("[data-action='save-target']");
        if (saveBtn && saveBtn.dataset.id) saveTarget(saveBtn.dataset.id);
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancelEditTarget();
      }
    });
  }
  els.targetCurrentAge.addEventListener("input", (e) => setCurrentAge(e.target.value));

  // ── Debts / Lending ──
  const debtForm = document.getElementById("debtForm");
  if (debtForm) {
    debtForm.addEventListener("submit", (e) => {
      e.preventDefault();
      addDebt();
    });
  }
  const debtsContainer = document.getElementById("debtsContainer");
  if (debtsContainer) {
    debtsContainer.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const { action, id } = btn.dataset;
      if (action === "settle-debt") settleDebt(id);
      else if (action === "reopen-debt") reopenDebt(id);
      else if (action === "delete-debt") deleteDebt(id);
    });
  }
  const debtShowSettled = document.getElementById("debtShowSettled");
  if (debtShowSettled) {
    debtShowSettled.addEventListener("change", renderDebts);
  }

  // ── Subscriptions ──
  const subForm = document.getElementById("subForm");
  if (subForm) {
    subForm.addEventListener("submit", (e) => {
      e.preventDefault();
      addSubscription();
    });
  }
  const subsContainer = document.getElementById("subsContainer");
  if (subsContainer) {
    subsContainer.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const { action, id } = btn.dataset;
      if (action === "pay-sub") paySubscription(id);
      else if (action === "cancel-sub") cancelSubscription(id);
      else if (action === "reactivate-sub") reactivateSubscription(id);
      else if (action === "delete-sub") deleteSubscription(id);
    });
  }
  const subShowCancelled = document.getElementById("subShowCancelled");
  if (subShowCancelled) {
    subShowCancelled.addEventListener("change", renderSubscriptions);
  }

  // ── Receipt Photos ──
  const txReceiptInput = document.getElementById("txReceiptInput");
  if (txReceiptInput) {
    txReceiptInput.addEventListener("change", (e) => {
      queuePendingReceipts(e.target.files);
      e.target.value = "";
    });
  }
  const txReceiptPreview = document.getElementById("txReceiptPreview");
  if (txReceiptPreview) {
    txReceiptPreview.addEventListener("click", (e) => {
      const removeBtn = e.target.closest("[data-action='remove-pending']");
      if (removeBtn) {
        removePendingAt(Number(removeBtn.dataset.idx));
        return;
      }
      const img = e.target.closest("img[data-action='view-pending']");
      if (img) openLightbox(img.src);
    });
  }
  const closeReceiptViewerBtn = document.getElementById("closeReceiptViewer");
  if (closeReceiptViewerBtn) closeReceiptViewerBtn.addEventListener("click", closeReceiptViewer);
  const receiptViewerModal = document.getElementById("receiptViewerModal");
  if (receiptViewerModal) {
    receiptViewerModal.addEventListener("click", (e) => {
      if (e.target === receiptViewerModal) closeReceiptViewer();
    });
  }
  const receiptViewerAddInput = document.getElementById("receiptViewerAddInput");
  if (receiptViewerAddInput) {
    receiptViewerAddInput.addEventListener("change", (e) => {
      photosOnTheirWay(addReceiptsFromViewer(e.target.files));
      e.target.value = "";
    });
  }
  const receiptViewerGrid = document.getElementById("receiptViewerGrid");
  if (receiptViewerGrid) {
    receiptViewerGrid.addEventListener("click", (e) => {
      const delBtn = e.target.closest("[data-action='delete-receipt']");
      if (delBtn && delBtn.dataset.id) { deleteReceiptFromViewer(delBtn.dataset.id); return; }
      const img = e.target.closest("img[data-action='view-receipt']");
      if (img) openLightbox(img.src);
    });
  }
  const receiptLightbox = document.getElementById("receiptLightbox");
  if (receiptLightbox) receiptLightbox.addEventListener("click", closeLightbox);

  // ── Category trends picker ──
  const trendPicker = document.getElementById("trendCategoryPicker");
  if (trendPicker) {
    trendPicker.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-cat-id]");
      if (chip) toggleTrendCategory(chip.dataset.catId);
    });
  }

  // ── Calendar day detail ──
  const heatmapCalendar = document.getElementById("heatmapCalendar");
  if (heatmapCalendar) {
    heatmapCalendar.addEventListener("click", (e) => {
      const cell = e.target.closest("[data-date]");
      if (cell && cell.dataset.date) openDayDetail(cell.dataset.date);
    });
  }
  const closeDayDetailBtn = document.getElementById("closeDayDetail");
  if (closeDayDetailBtn) closeDayDetailBtn.addEventListener("click", closeDayDetail);
  const dayDetailModal = document.getElementById("dayDetailModal");
  if (dayDetailModal) {
    dayDetailModal.addEventListener("click", (e) => {
      if (e.target === dayDetailModal) closeDayDetail();
    });
  }

  // ── Recurring Transactions ──
  const recurringForm = document.getElementById("recurringForm");
  if (recurringForm) {
    recurringForm.addEventListener("submit", (e) => {
      e.preventDefault();
      addRecurringRule();
    });
  }
  const recurringContainer = document.getElementById("recurringContainer");
  if (recurringContainer) {
    recurringContainer.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action='delete-recurring']");
      if (btn && btn.dataset.id) deleteRecurringRule(btn.dataset.id);
    });
  }
  const runRecurringBtn = document.getElementById("runRecurringBtn");
  if (runRecurringBtn) {
    runRecurringBtn.addEventListener("click", runDueRecurring);
  }

  // ── Settings: Currency ──
  const saveCurrencyBtn = document.getElementById("saveCurrencyBtn");
  if (saveCurrencyBtn) {
    saveCurrencyBtn.addEventListener("click", saveCurrencySymbol);
  }

  // ── Data Export/Import ──
  const exportJsonBtn = document.getElementById("exportJsonBtn");
  if (exportJsonBtn) {
    exportJsonBtn.addEventListener("click", exportDataAsJson);
  }
  const importJsonInput = document.getElementById("importJsonInput");
  if (importJsonInput) {
    importJsonInput.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (file) importDataFromJson(file);
      importJsonInput.value = "";
    });
  }

  // The on-screen keyboard covers the bottom of the page: tells CSS how much of it, so
  // the Undo toast can sit above it.
  const visible = window.visualViewport;
  if (visible) {
    const measure = () => {
      const zoomed = Math.abs(visible.scale - 1) > 0.01;
      const covered = zoomed ? 0 : Math.max(0, window.innerHeight - visible.height - visible.offsetTop);
      document.documentElement.style.setProperty("--keyboard", `${Math.round(covered)}px`);
    };
    visible.addEventListener("resize", measure);
    visible.addEventListener("scroll", measure);
  }

  // ── Errors, Undo toast and "Are you sure?" prompt ──
  document.getElementById("closeAppError").addEventListener("click", () => setAppError());
  els.undoBtn.addEventListener("click", undoLastChange);
  const formDialogs = new MutationObserver(syncUndoToast);
  for (const id of FORM_DIALOGS) formDialogs.observe(document.getElementById(id), { attributes: true, attributeFilter: ["hidden"] });

  els.confirmYesBtn.addEventListener("click", () => closeConfirm(true));
  els.confirmNoBtn.addEventListener("click", clearConfirmToast);
  els.confirmBackdrop.addEventListener("click", clearConfirmToast);

  document.addEventListener("keydown", (e) => {
    // Escape closes what is on top, one thing at a time. (While a Chinese keyboard's word
    // list is open, it only closes that.)
    if (e.key === "Escape" && !isComposingKey(e) && !e.defaultPrevented) closeTopmost();
    if (e.key === "Tab") keepFocusInDialog(e);
  });
}

// ─── Dialogs ───
const DIALOGS = [ // what lies on top first
  ["confirmToast", clearConfirmToast],
  ["report", report.close],
  ["receiptLightbox", closeLightbox],
  ["editTxModal", closeEditModal], // it can sit over a budget's records
  ["receiptViewerModal", closeReceiptViewer],
  ["receiptModal", closeReceiptModal],
  ["dayDetailModal", closeDayDetail],
  ["budgetRecordsModal", closeBudgetRecordsModal],
];
const dialogOnTop = () => DIALOGS.find(([id]) => !document.getElementById(id).hidden);
const focusBefore = {}; // where the focus was when Tab moved into a dialog, by its id

function closeTopmost() {
  const [id, close] = dialogOnTop() ?? [];
  if (id) {
    close();
    if (focusBefore[id]?.isConnected) focusBefore[id].focus({ preventScroll: true });
    delete focusBefore[id];
  } else if (!els.assistantPanel.hidden) assistant.toggle(false);
  else if (editingCategoryId) cancelCategoryEdit();
}

/** Tab goes round inside the dialog on top, not to the page behind it. */
function keepFocusInDialog(e) {
  const [id] = dialogOnTop() ?? [];
  if (!id) return;
  const dialog = document.getElementById(id);
  const stops = [...dialog.querySelectorAll("button, input, select, textarea, [tabindex='0']")].filter((el) => !el.disabled && el.getClientRects().length);
  const at = document.activeElement;
  if (!dialog.contains(at)) focusBefore[id] = at;
  else if (at !== (e.shiftKey ? stops[0] : stops[stops.length - 1])) return;
  e.preventDefault();
  (e.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
}

/* ─── Language (EN / 中文) ─── */
let authUserLabel = null; // remembered so the header status can be re-rendered on language switch

function updateLangToggle() {
  const btn = document.getElementById("langToggleBtn");
  if (!btn) return;
  const zhActive = getLang() === "zh";
  const label = btn.querySelector(".lang-toggle-label");
  if (label) label.textContent = zhActive ? "EN" : "中文";
  btn.title = zhActive ? "Switch to English" : "切换到中文";
  btn.setAttribute("aria-label", btn.title);
}

// Switches every piece of text on the page without a reload: static markup via
// translateDom(), everything else by re-rendering it through t().
function applyLanguage(lang) {
  setLang(lang);
  translateDom();
  updateLangToggle();
  applyTheme(document.documentElement.dataset.theme);
  renderBudgetScopeLabel();
  updateCategoryBudgetHint();
  updateBudgetAlertsUi();
  updateAutoCategorySuggestion();
  receipts.renderPending();
  if (uid) {
    setAuthStatus(t("Signed in: {label}", { label: authUserLabel || t("Signed in") }));
    renderAll();
    renderLists();
  } else if (authUserLabel === "") {
    setAuthStatus(t("Signed out"));
  }
}

// Date fields start as "today" / "this month". Called again on a new day and when the app
// returns to the foreground: a field still holding the previous default moves to the new
// day, while a date the user picked stays. Returns true when the day changed since the
// last call.
let filledDay = "";
let filledMonth = "";
function fillDefaultDates() {
  const day = todayISO();
  const month = currentMonthValue();
  const move = (el, before, now) => { if (!before || !el.value || el.value === before) el.value = now; };
  move(els.txDate, filledDay, day);
  move(els.statsAnchorDate, filledDay, day);
  move(els.statsMonth, filledMonth, month);
  move(els.budgetMonth, filledMonth, month);
  move(document.getElementById("pdfReportMonth"), filledMonth, month);
  fillStatsYears();
  move(els.statsYear, filledMonth.slice(0, 4), month.slice(0, 4));
  const changed = filledDay !== "" && filledDay !== day;
  filledDay = day;
  filledMonth = month;
  return changed;
}

/** On a new day, moves the default dates on and draws again what depends on the date. */
function catchUpWithDay() {
  // The amount in a category's open form, if it is still the one of the month so far.
  const edited = categories.find((c) => c.id === editingCategoryId);
  const untouched = edited && els.categoryBudget.value === String(effectiveBudgetFor(edited, budgetMonthDate()));
  if (!fillDefaultDates()) return;
  if (untouched) refreshEditingBudgetField();
  renderBudgetScopeLabel();
  updateCategoryBudgetHint();
  checkForm();
  if (!uid) return;
  renderAll();
  renderLists();
  recurring.autoRun();
}

// Midnight can pass with the app on the screen. Looked at every minute, as the clock turns:
// a timer set for midnight would be late by as long as the computer slept.
function everyMinute() {
  if (todayISO() !== filledDay) catchUpWithDay();
  setTimeout(everyMinute, 60000 - (Date.now() % 60000));
}

// Where start-up has got to; the launch screen shows it if the app never comes up.
const startupStage = (stage) => { window.__startupStage = stage; };

async function main() {
  startupStage("starting");
  initLang();
  translateDom();
  updateLangToggle();
  initTheme();

  fillDefaultDates();
  setStatsInputVisibility();

  renderBudgetScopeLabel();
  updateCategoryBudgetHint();

  wireEvents();
  assistant.wire();
  report.wire();

  // An iPhone home-screen app is usually resumed rather than reloaded, so catch up when it
  // comes back: with the day, and with recurring transactions that came due meanwhile.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    catchUpWithDay();
    updateBudgetAlertsUi(); // allowed or not in the phone's settings meanwhile
    recurring.autoRun({ force: true });
  });
  everyMinute();
  window.addEventListener("online", () => recurring.autoRun({ force: true }));
  window.addEventListener("error", onUncaught);
  window.addEventListener("unhandledrejection", onUncaught);

  startupStage("Firebase");
  const init = await initFirebase();
  if (!init.ok) {
    setWarning(init.reason);
    setAuthStatus(t("Firebase not configured"));
    signalAppReady();
    return;
  }

  if (init.redirectError) {
    setAuthError(() => friendlyAuthError(init.redirectError));
  }

  if (init.persistenceMode === "memory") {
    // In-memory persistence means auth state is lost on full page reload/redirect.
    // This commonly happens in in-app browsers or when storage/cookies are blocked.
    setAuthError(storageBlockedText);
  }

  setWarning("");
  setAuthStatus(t("Checking session…"));
  startupStage("sign-in check");

  watchAuth((user) => {
    if (uid) {
      if (user?.uid !== uid) startOver();
      return;
    }
    if (!user) {
      authUserLabel = "";
      setAuthStatus(t("Signed out"));
      els.authCard.hidden = false;
      signalAppReady();
      return;
    }

    const label = user.email || user.displayName || t("Signed in");
    authUserLabel = label;
    setAuthStatus(t("Signed in: {label}", { label }));
    setSignedInUi(user);
  });
}

main();
