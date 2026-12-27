import {
  initFirebase,
  watchAuth,
  signOutUser,
  signUpWithEmailPassword,
  signInWithEmailPassword,
  signInWithGoogle,
  userCollections,
  firestoreApi,
} from "./firebase.js?v=8";

import {
  todayISO,
  dateObjToISO,
  currentMonthValue,
  startOfWeek,
  startOfMonth,
  startOfYear,
  addDays,
  debounce,
  parsePositiveAmount,
  normalizeText,
  clamp,
  escapeHtml,
  parseTags,
  icon,
  roundMoney,
  monthlyBudgetFor,
  isRealDate,
  addAmountKey,
  amountKeysToCents,
  centsText,
  pastedAmountCents,
  csvCell,
  isComposingKey,
} from "./utils.js?v=8";

import { createDebts } from "./js/features/debts.js?v=4";
import { createSubscriptions } from "./js/features/subscriptions.js?v=4";
import { createGoals } from "./js/features/goals.js?v=5";
import { createTargets } from "./js/features/targets.js?v=4";
import { createTemplates } from "./js/features/templates.js?v=5";
import { createReceipts } from "./js/features/receipts.js?v=5";
import { createRecurring } from "./js/features/recurring.js?v=4";
import { createUpcoming } from "./js/features/upcoming.js?v=4";
import { t, initLang, getLang, setLang, translateDom, locale } from "./js/i18n.js?v=4";
import { parseBackup, exportRecord, cleanCurrencySymbol } from "./js/backup.js?v=2";

const firestore = firestoreApi();
const { deleteDoc, doc, getDoc, setDoc, updateDoc, onSnapshot, orderBy, query, serverTimestamp, batch } = firestore;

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
  quickRepeatSection: null,
  quickRepeatList: null,
  expenseTrend: document.getElementById("expenseTrend"),
  revenueTrend: document.getElementById("revenueTrend"),
  projectionRow: document.getElementById("projectionRow"),
  dailyAvgExpense: document.getElementById("dailyAvgExpense"),
  projectedExpense: document.getElementById("projectedExpense"),
  daysLeft: document.getElementById("daysLeft"),

  assistantFab: document.getElementById("assistantFab"),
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
  insightsContent: document.getElementById("insightsContent"),
  refreshInsightsBtn: document.getElementById("refreshInsightsBtn"),
  currencySymbolInput: document.getElementById("currencySymbolInput"),
};

let ChartJs = null;
let statsChartInstance = null;
let editingCategoryId = null;
let editingTransactionId = null;
let lastUsedCategoryId = (() => {
  try { return localStorage.getItem("accountBook.lastCategory"); } catch { return null; }
})();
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
let unsubSettings = null;
let unsubGoals = null;
let unsubTargets = null;
let unsubRecurring = null;
let unsubTemplates = null;
let unsubDebts = null;
let unsubSubscriptions = null;

// Budget notification tracking (avoid repeat alerts in one session)
let budgetAlertsEnabled = localStorage.getItem("accountBook.budgetAlerts") === "on";
const _notifiedBudgets = new Set();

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
  try {
    localStorage.setItem(THEME_KEY, normalized);
  } catch {
    // ignore storage failures
  }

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

  // Update chart colors to match the theme.
  renderStats();
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch {
    saved = null;
  }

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

function budgetMonthRefDate() {
  const monthValue = els.budgetMonth.value || currentMonthValue();
  const [y, m] = monthValue.split("-").map((x) => Number(x));
  const d = new Date(y, (m || 1) - 1, 1);
  d.setHours(0, 0, 0, 0);
  return d;
}

function budgetReferenceDateForPeriod(budgetPeriod) {
  if (budgetPeriod !== "month" && budgetPeriod !== "year") return null;

  const monthRefDate = budgetMonthRefDate();
  if (budgetPeriod === "year") {
    const yearRefDate = new Date(monthRefDate.getFullYear(), 0, 1);
    yearRefDate.setHours(0, 0, 0, 0);
    return yearRefDate;
  }

  return monthRefDate;
}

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
 * Whether a category's budget applies to the month being viewed. A monthly
 * budget only applies from its start month onward: adding a budget this month
 * leaves earlier months untouched (not shown, not counted), while the current
 * and future months keep it. Yearly/lifetime budgets always apply.
 */
function isBudgetActiveForReference(category, budgetPeriod, referenceDate) {
  if ((budgetPeriod || "month") !== "month") return true;
  const start = budgetStartMonthValue(category);
  if (!start) return true;
  const ref = referenceDate || budgetMonthRefDate();
  return currentMonthValue(ref) >= start;
}

/**
 * Effective budget amount for a category in the period being viewed.
 * Monthly categories carry per-month amounts in `monthlyBudgets` (keyed
 * "YYYY-MM"). A month without its own amount uses the latest earlier month's,
 * so changing October changes October onward but never September. Months
 * before the budget's start month get 0 so a budget added this month doesn't
 * retroactively appear in earlier months. Categories without per-month amounts
 * (and yearly/lifetime budgets) use the base `budget`.
 */
function effectiveBudgetFor(category, budgetPeriod, referenceDate) {
  const base = Number(category?.budget) || 0;
  if ((budgetPeriod || "month") !== "month") return base;
  const map = category?.monthlyBudgets;
  if (map && typeof map === "object") {
    const ref = referenceDate || budgetMonthRefDate();
    // Months earlier than when the budget was first set predate it.
    if (!isBudgetActiveForReference(category, "month", ref)) return 0;
    const amount = monthlyBudgetFor(map, currentMonthValue(ref));
    if (amount != null) return amount;
  }
  return base;
}

function budgetRangeForPeriod(budgetPeriod, referenceDate) {
  if (budgetPeriod === "month") {
    const ref = referenceDate || new Date();
    const start = startOfMonth(ref);
    const endExclusive = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    return {
      start,
      endExclusive,
      periodLabel: t("Monthly"),
      scopeLabel: currentMonthValue(start),
      rangeLabel: `${dateObjToISO(start)} → ${dateObjToISO(addDays(endExclusive, -1))}`,
    };
  }

  if (budgetPeriod === "year") {
    const ref = referenceDate || new Date();
    const start = startOfYear(ref);
    const endExclusive = new Date(start.getFullYear() + 1, 0, 1);
    return {
      start,
      endExclusive,
      periodLabel: t("Yearly"),
      scopeLabel: String(start.getFullYear()),
      rangeLabel: `${dateObjToISO(start)} → ${dateObjToISO(addDays(endExclusive, -1))}`,
    };
  }

  return {
    start: null,
    endExclusive: null,
    periodLabel: t("Lifetime"),
    scopeLabel: t("All time"),
    rangeLabel: t("All records"),
  };
}

function isTransactionInBudgetRange(tx, budgetRange) {
  if (!budgetRange.start || !budgetRange.endExclusive) return true;
  if (!tx?.dateISO) return false;

  const d = new Date(tx.dateISO);
  return d >= budgetRange.start && d < budgetRange.endExclusive;
}

function getBudgetTransactions(categoryId, budgetRange) {
  return transactions
    .filter((tx) => tx.categoryId === categoryId && isTransactionInBudgetRange(tx, budgetRange))
    .sort((a, b) => {
      const ta = a?.dateISO ? new Date(a.dateISO).getTime() : 0;
      const tb = b?.dateISO ? new Date(b.dateISO).getTime() : 0;
      return tb - ta;
    });
}

function setStatsRangeLabel(range, start, endExclusive) {
  if (!els.statsRangeLabel) return;
  const endInclusive = addDays(endExclusive, -1);
  const startISO = dateObjToISO(start);
  const endISO = dateObjToISO(endInclusive);
  const prefix = range === "week" ? t("Week") : range === "month" ? t("Month") : t("Year");
  els.statsRangeLabel.textContent = t("{prefix} range: {start} → {end}", { prefix, start: startISO, end: endISO });
}



async function renderStatsChart(range, start, endExclusive) {
  if (!els.statsChart) return;

  // Lazy-load chart library only when needed.
  let Chart;
  try {
    Chart = await ensureChartJs();
  } catch {
    // If the CDN is blocked, show a friendly message instead of a blank area.
    if (statsChartInstance) {
      statsChartInstance.destroy();
      statsChartInstance = null;
    }
    setStatsChartMessage(t("Chart couldn’t load (network/CDN blocked). Try another network or disable ad-block for this site."));
    return;
  }

  // Aggregate expenses by category
  const categoryTotals = {};
  let totalExpense = 0;

  for (const tx of transactions) {
    const d = new Date(tx.dateISO);
    if (!(d >= start && d < endExclusive)) continue;
    if (tx.type !== "expense") continue;

    const catId = tx.categoryId || "uncategorized";
    categoryTotals[catId] = (categoryTotals[catId] || 0) + tx.amount;
    totalExpense += tx.amount;
  }

  // Prepare data for Chart.js
  const labels = [];
  const dataPoints = [];
  const backgroundColors = [];

  // Helper to get category name
  const getCatName = (id) => {
    if (id === "uncategorized") return t("Uncategorized");
    const c = categories.find((cat) => cat.id === id);
    if (!c) return null; // deleted category – skip
    return c.name || t("Unnamed");
  };

  // Sort categories by amount desc
  const sortedCatIds = Object.keys(categoryTotals).sort(
    (a, b) => categoryTotals[b] - categoryTotals[a]
  );

  // Filter out deleted categories and zero amounts
  const validCatIds = sortedCatIds.filter((id) => {
    const name = getCatName(id);
    return name !== null && categoryTotals[id] > 0;
  });

  if (validCatIds.length === 0 || totalExpense <= 0) {
    if (statsChartInstance) {
      statsChartInstance.destroy();
      statsChartInstance = null;
    }
    setStatsChartMessage(t("No expense data in this range."));
    return;
  }

  const withAlpha = (color, alpha) => {
    const a = Math.max(0, Math.min(1, alpha));
    if (!color) return `rgba(0,0,0,${a})`;
    const c = String(color).trim();
    if (c.startsWith("rgba(")) {
      return c.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^\)]+\)/, `rgba($1,$2,$3,${a})`);
    }
    if (c.startsWith("hsl(")) {
      return c.replace(/^hsl\(([^)]+)\)$/, `hsl($1 / ${a})`);
    }
    if (c.startsWith("rgb(")) {
      return c.replace(/rgb\(([^,]+),([^,]+),([^\)]+)\)/, `rgba($1,$2,$3,${a})`);
    }
    if (c.startsWith("#") && (c.length === 7 || c.length === 4)) {
      const hex = c.length === 4 ? `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}` : c;
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `rgba(${r},${g},${b},${a})`;
    }
    return c;
  };

  // One stable colour per category (not per rank), so a slice keeps its colour
  // as amounts change and every user category stays distinguishable.
  validCatIds.forEach((id) => {
    labels.push(getCatName(id));
    dataPoints.push(Math.round(categoryTotals[id] * 100) / 100);
    backgroundColors.push(withAlpha(categoryColor(id), 0.85));
  });

  const text = cssVar("--text", "rgba(255,255,255,0.92)");
  const border = cssVar("--border", "rgba(255,255,255,0.12)");

  const ctx = els.statsChart.getContext("2d");
  if (!ctx) return;

  const data = {
    labels,
    datasets: [
      {
        data: dataPoints,
        backgroundColor: backgroundColors,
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
            const pct =
              totalExpense > 0 ? Math.round((val / totalExpense) * 100) : 0;
            return `${context.label}: ${money(val)} (${pct}%)`;
          },
        },
      },
    },
  };

  if (statsChartInstance) {
    statsChartInstance.destroy();
  }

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
      const amount = money(totalExpense);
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
    statsChartInstance = null;
    setStatsChartMessage(t("Chart failed to render. Please refresh and try again."));
  }
}

function yearsWithRecords() {
  const set = new Set();
  for (const tx of transactions) {
    const y = Number(String(tx.dateISO || "").slice(0, 4));
    if (Number.isFinite(y)) set.add(y);
  }
  return [...set].sort((a, b) => b - a);
}

function ensureStatsYearOptions() {
  const years = yearsWithRecords();
  const prev = els.statsYear.value;
  els.statsYear.innerHTML = "";

  if (years.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = t("No years yet");
    opt.disabled = true;
    opt.selected = true;
    els.statsYear.appendChild(opt);
    return;
  }

  for (const y of years) {
    const opt = document.createElement("option");
    opt.value = String(y);
    opt.textContent = String(y);
    els.statsYear.appendChild(opt);
  }

  if (prev && years.includes(Number(prev))) {
    els.statsYear.value = prev;
  } else {
    els.statsYear.value = String(years[0]);
  }
}

function renderBudgetScopeLabel() {
  const monthValue = els.budgetMonth.value || currentMonthValue();
  const yearValue = String(budgetMonthRefDate().getFullYear());
  els.budgetScope.textContent = t("Budget month: {month} • Yearly budgets: {year}", { month: monthValue, year: yearValue });
}

function setStatsInputVisibility() {
  const range = els.statsRange.value;
  els.statsDateField.hidden = range !== "week";
  els.statsMonthField.hidden = range !== "month";
  els.statsYearField.hidden = range !== "year";
}

function rangeForUi(range) {
  if (range === "week") {
    const anchorISO = els.statsAnchorDate.value || todayISO();
    const anchor = new Date(anchorISO);
    const start = startOfWeek(anchor);
    return { start, endExclusive: addDays(start, 7) };
  }

  if (range === "month") {
    const monthValue = els.statsMonth.value || currentMonthValue();
    const [y, m] = monthValue.split("-").map((x) => Number(x));
    const start = new Date(y, (m || 1) - 1, 1);
    start.setHours(0, 0, 0, 0);
    return { start, endExclusive: new Date(start.getFullYear(), start.getMonth() + 1, 1) };
  }

  const y = Number(els.statsYear.value);
  const year = Number.isFinite(y) ? y : new Date().getFullYear();
  const start = new Date(year, 0, 1);
  start.setHours(0, 0, 0, 0);
  return { start, endExclusive: new Date(year + 1, 0, 1) };
}

// In-memory state
let uid = null;
let unsubCategories = null;
let unsubTransactions = null;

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
  deleteWithUndo,
  saveTransaction,
  showFormError,
  categoryLabel,
  fillCategorySelect,
  userCollections,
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
const { queuePendingReceipts, removePendingAt, openReceiptViewer, closeReceiptViewer, addReceiptsFromViewer, deleteReceiptFromViewer, openLightbox, closeLightbox } = receipts;
const recurring = createRecurring(ctx);
const { renderRecurringRules, addRecurringRule, deleteRecurringRule, runDueRecurring } = recurring;
const { renderUpcoming } = createUpcoming(ctx);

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

function setAuthError(text) {
  els.authError.textContent = text;
  els.authError.hidden = !text;
}

function setAuthStatus(text) {
  els.authStatus.textContent = text;
  // Phones hide the header label to keep the header on one row; the side menu shows it.
  if (els.sidebarAccount) els.sidebarAccount.textContent = text;
}

function setAppError(text) {
  const msg = String(text || "").trim();
  els.appErrorText.textContent = msg;
  els.appError.hidden = !msg;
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
    setAppError(friendlyDbError(err));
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

function closeConfirm(answer) {
  const resolve = answerConfirm;
  answerConfirm = null;
  els.confirmBackdrop.hidden = true;
  els.confirmToast.hidden = true;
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
  els.confirmNoBtn.focus();
  return new Promise((resolve) => { answerConfirm = resolve; });
}

// ─── Saving ───

/**
 * Lets a write finish by itself. Offline it only does once the server has it, which may
 * be hours later, while the screen shows the change at once from the local copy: a form
 * must close or clear without waiting, or its button looks dead and a second tap saves
 * twice. A write the server refuses is undone on screen, and the reason shown.
 */
function saveInBackground(write) {
  write.catch((err) => setAppError(friendlyDbError(err)));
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
  setAppError("");
  if (!(await showConfirmToast(question))) return false;
  const item = find();
  if (!item) return false; // deleted on another device meanwhile
  const data = restorable(item);
  onDelete?.();
  saveInBackground(deleteDoc(ref));
  showUndoToast({
    message: done,
    onUndo: () => {
      onUndo?.();
      saveInBackground(setDoc(ref, data));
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
    return t("Item not found (it may have been deleted in another tab).");
  }
  return err?.message || t("Operation failed.");
}

function computeCategoryTotals(categoryId, budgetPeriod, referenceDate) {
  let spent = 0;
  let income = 0;

  const budgetRange = budgetRangeForPeriod(budgetPeriod, referenceDate);

  for (const tx of transactions) {
    if (tx.categoryId !== categoryId) continue;
    if (!isTransactionInBudgetRange(tx, budgetRange)) continue;

    if (tx.type === "expense") spent += tx.amount;
    else income += tx.amount;
  }
  spent = roundMoney(spent);
  income = roundMoney(income);
  return { spent, income, balance: roundMoney(income - spent), budgetRange };
}

/**
 * How much of a budget is used: spending minus income in the same category
 * (refunds), never below 0. This matches Balance = budget + income − spent, so
 * a card can't show a positive balance and "Over by" at the same time.
 */
function budgetUsed(spent, income) {
  return Math.max(0, roundMoney(spent - income));
}

/**
 * Fills a form's category list, keeping what is chosen (else `preferredId`, else the
 * first). An unchanged list is left alone: replacing its options disturbs a picker that
 * is open on an iPhone.
 */
function fillCategorySelect(select, preferredId) {
  if (!select) return;
  const options = categories.length ? categories.map((c) => [c.name, c.id]) : [[t("Add a category first"), ""]];
  const filledWith = JSON.stringify(options);
  if (select.dataset.filledWith === filledWith) return;
  select.dataset.filledWith = filledWith;
  const chosen = [select.value, preferredId].find((id) => categories.some((c) => c.id === id));
  select.replaceChildren(...options.map(([name, id]) => new Option(name, id)));
  select.disabled = !categories.length;
  if (chosen) select.value = chosen;
}

function renderCategorySelect() {
  fillCategorySelect(els.txCategory, lastUsedCategoryId);
}

function renderCategoriesTable() {
  els.categoryTbody.innerHTML = "";

  if (categories.length === 0) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td colspan="7" class="muted">${t("No categories yet.")}</td>`;
    els.categoryTbody.appendChild(tr);
    return;
  }

  let renderedCount = 0;
  for (const c of categories) {
    const period = c.budgetPeriod || "month";
    const referenceDate = budgetReferenceDateForPeriod(period);
    // A monthly budget added later shouldn't appear in months before it existed.
    if (!isBudgetActiveForReference(c, period, referenceDate)) continue;
    renderedCount += 1;
    const { spent, income, balance } = computeCategoryTotals(
      c.id,
      period,
      referenceDate
    );
    const budgetAmount = effectiveBudgetFor(c, period, referenceDate);
    const effectiveBudgetBalance = roundMoney(budgetAmount + balance);
    const used = budgetUsed(spent, income);

    const periodLabel =
      period === "month"
        ? t("Monthly")
        : period === "year"
          ? t("Yearly")
          : t("Lifetime");

    const hasBudget = budgetAmount > 0;
    // Raw (uncapped) percentage so we can tell "fully used" (=100%) apart from "over" (>100%).
    const rawUsedPct = hasBudget ? (used / (budgetAmount || 1)) * 100 : 0;
    const budgetUsedPct = Math.min(rawUsedPct, 100); // for the progress bar width
    const overAmount = roundMoney(used - budgetAmount);
    let statusClass = 'budget-ok';
    let statusLabel = '';
    if (hasBudget && used > 0) {
      if (rawUsedPct > 100) {
        statusClass = 'budget-over';
        statusLabel = `<span class="budget-badge over">${t("Over by {amount}", { amount: money(overAmount) })}</span>`;
      } else if (rawUsedPct >= 100) {
        statusClass = 'budget-full';
        statusLabel = `<span class="budget-badge full">${t("Fully used")}</span>`;
      } else if (rawUsedPct >= 80) {
        statusClass = 'budget-warn';
        statusLabel = `<span class="budget-badge warn">${t("{pct}% used", { pct: Math.round(rawUsedPct) })}</span>`;
      }
    }

    const progressColor = rawUsedPct > 100 ? 'var(--danger)' : rawUsedPct >= 100 ? 'var(--primary-strong, var(--primary))' : rawUsedPct >= 80 ? 'var(--warning)' : 'var(--primary)';
    const pctDisplay = hasBudget ? Math.round(rawUsedPct) : 0;
    const net = balance;

    const tr = document.createElement("tr");
    tr.dataset.categoryId = c.id;
    tr.classList.add("clickable-row", statusClass, "budget-card-row");
    tr.tabIndex = 0;
    tr.setAttribute("aria-label", t("{name} budget. Press Enter to view records.", { name: c.name }));
    if (c.id === activeCategoryId) tr.classList.add("selected");

    const progressHtml = hasBudget ? `
          <div class="budget-progress-wrap">
            <div class="budget-progress-bar">
              <div class="budget-progress-fill" style="width:${Math.round(budgetUsedPct)}%;background:${progressColor}"></div>
            </div>
            <div class="budget-progress-label">${pctDisplay}%</div>
          </div>` : '';

    const statsHtml = hasBudget ? `
          <div class="budget-card-stats">
            <div class="budget-stat"><span class="budget-stat-label">${t("Budget")}</span><span class="budget-stat-val">${money(budgetAmount)}</span></div>
            <div class="budget-stat"><span class="budget-stat-label">${t("Spent")}</span><span class="budget-stat-val val-negative">${money(spent)}</span></div>
            <div class="budget-stat"><span class="budget-stat-label">${t("Income")}</span><span class="budget-stat-val val-positive">${money(income)}</span></div>
            <div class="budget-stat"><span class="budget-stat-label">${t("Balance")}</span><span class="budget-stat-val ${effectiveBudgetBalance > 0 ? 'val-positive' : effectiveBudgetBalance < 0 ? 'val-negative' : ''}">${money(effectiveBudgetBalance)}</span></div>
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
            <div class="budget-card-name">${escapeHtml(c.name)} ${statusLabel}${!hasBudget ? `<span class="budget-badge no-limit">${t("NO LIMIT")}</span>` : ''}</div>
            <div class="budget-card-period">${escapeHtml(periodLabel)}</div>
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
  const tagTerm = (tag || "").trim().toLowerCase();
  return list.filter((t) => {
    if (dateFrom && t.dateISO < dateFrom) return false;
    if (dateTo && t.dateISO > dateTo) return false;
    if (type && t.type !== type) return false;
    if (category && t.categoryId !== category) return false;
    if (min !== null && !isNaN(min) && t.amount < min) return false;
    if (max !== null && !isNaN(max) && t.amount > max) return false;
    if (tagTerm && !(Array.isArray(t.tags) && t.tags.some((x) => x.includes(tagTerm)))) return false;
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
  const term = searchTerm.trim().toLowerCase();
  let list = transactions;
  if (term) {
    list = list.filter((t) =>
      (t.note || "").toLowerCase().includes(term) ||
      categoryLabel(t).toLowerCase().includes(term) ||
      (Array.isArray(t.tags) && t.tags.some((x) => x.includes(term)))
    );
  }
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

  const term = searchTerm.trim().toLowerCase();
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
    tr.innerHTML = `<td colspan="6" class="muted">${t("No records found.")}</td>`;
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
      <td data-label="${escapeHtml(t("Note"))}">${escapeHtml(tx.note || "")}${tagsHtml}</td>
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
  const range = els.statsRange.value;
  const { start, endExclusive } = rangeForUi(range);

  setStatsRangeLabel(range, start, endExclusive);
  // Chart updates async (doesn't block the rest of the UI).
  renderStatsChart(range, start, endExclusive);

  const byCategory = new Map();
  let totalExpense = 0;
  let totalRevenue = 0;

  for (const tx of transactions) {
    const d = new Date(tx.dateISO);
    if (!(d >= start && d < endExclusive)) continue;

    const entry = byCategory.get(tx.categoryId) || {
      categoryId: tx.categoryId || "uncategorized",
      categoryName: categoryLabel(tx),
      expense: 0,
      revenue: 0,
    };

    if (tx.type === "expense") {
      entry.expense += tx.amount;
      totalExpense += tx.amount;
    } else {
      entry.revenue += tx.amount;
      totalRevenue += tx.amount;
    }

    byCategory.set(tx.categoryId, entry);
  }

  els.totalExpense.textContent = money(totalExpense);
  els.totalExpense.className = 'stat-value val-negative';
  els.totalRevenue.textContent = money(totalRevenue);
  els.totalRevenue.className = 'stat-value val-positive';
  const net = totalRevenue - totalExpense;
  els.netTotal.textContent = money(net);
  els.netTotal.className = `stat-value ${net > 0 ? 'val-positive' : net < 0 ? 'val-negative' : ''}`;

  renderTrend(range, start, endExclusive);
  renderProjection(range, start, endExclusive);

  els.statsTbody.innerHTML = "";

  const rows = [...byCategory.values()].sort((a, b) => {
    const netA = a.revenue - a.expense;
    const netB = b.revenue - b.expense;
    return Math.abs(netB) - Math.abs(netA);
  });

  if (rows.length === 0) {
    els.statsTbody.innerHTML = `<div class="muted small">${t("No records in this range.")}</div>`;
    return;
  }

  rows.forEach((r) => {
    const dotColor = categoryColor(r.categoryId);
    const netVal = r.revenue - r.expense;
    const chip = document.createElement("div");
    chip.className = "stats-cat-chip";
    chip.innerHTML = `
      <span class="cat-dot" style="background:${dotColor}"></span>
      <span class="cat-chip-name">${escapeHtml(r.categoryName)}</span>
      <span class="cat-chip-amount">${money(r.expense)}</span>
    `;
    els.statsTbody.appendChild(chip);
  });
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
    updateNoteSuggestions();
    renderQuickRepeat();
    renderDashboard();
    renderSavingsGoals();
    renderTargets();
    renderRecurringRules();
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

async function startListenersForUser(userId) {
  const { categories: categoriesCol, transactions: txCol, settings: settingsCol, savingsGoals: goalsCol, targets: targetsCol, recurring: recurringCol, debts: debtsCol, subscriptions: subsCol } = userCollections(userId);

  if (unsubCategories) unsubCategories();
  if (unsubTransactions) unsubTransactions();
  if (unsubSettings) unsubSettings();
  if (unsubGoals) unsubGoals();
  if (unsubTargets) unsubTargets();
  if (unsubRecurring) unsubRecurring();
  if (unsubDebts) unsubDebts();
  if (unsubSubscriptions) unsubSubscriptions();

  // Listen to user settings (currency, etc.)
  unsubSettings = onSnapshot(doc(settingsCol, "preferences"), (snap) => {
    if (snap.exists()) {
      const data = snap.data();
      currencySymbol = cleanCurrencySymbol(data.currencySymbol); // shown inside HTML by money()
      if (els.currencySymbolInput) els.currencySymbolInput.value = currencySymbol;
    }
    renderAll();
    renderLists();
  });

  // Listen to savings goals
  unsubGoals = onSnapshot(query(goalsCol, orderBy("createdAt", "asc")), (snap) => {
    savingsGoals = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderSavingsGoals();
  });

  // Listen to life targets
  unsubTargets = onSnapshot(query(targetsCol, orderBy("createdAt", "asc")), (snap) => {
    targets = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderTargets();
  });

  // Listen to debts / lending ledger
  unsubDebts = onSnapshot(query(debtsCol, orderBy("createdAt", "desc")), (snap) => {
    debts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderDebts();
    renderUpcoming();
  });

  // Listen to subscriptions
  unsubSubscriptions = onSnapshot(query(subsCol, orderBy("createdAt", "desc")), (snap) => {
    subscriptions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderSubscriptions();
    renderUpcoming();
  });

  // Listen to recurring rules
  unsubRecurring = onSnapshot(query(recurringCol, orderBy("createdAt", "asc")), (snap) => {
    recurringRules = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    recurring.markRecurringLoaded();
    renderRecurringRules();
    renderUpcoming();
    recurring.autoRun();
  });

  // Listen to quick templates
  const { templates: templatesCol } = userCollections(userId);
  if (unsubTemplates) unsubTemplates();
  unsubTemplates = onSnapshot(query(templatesCol, orderBy("createdAt", "asc")), (snap) => {
    templates = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderTemplates();
  });

  unsubCategories = onSnapshot(query(categoriesCol, orderBy("createdAt", "asc")), (snap) => {
    categories = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // The category being edited was deleted on another device.
    if (editingCategoryId && !categories.some((c) => c.id === editingCategoryId)) cancelCategoryEdit();

    if (activeCategoryId && !categories.some((c) => c.id === activeCategoryId)) {
      activeCategoryId = "";
      txPage = 1;
    }

    renderAll();
    renderLists();
  });

  unsubTransactions = onSnapshot(query(txCol, orderBy("createdAt", "desc")), (snap) => {
    transactions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // The record in the edit form was deleted on another device.
    if (editingTransactionId && !transactions.some((tx) => tx.id === editingTransactionId)) {
      closeEditModal();
      setAppError(t("This record was deleted on another device."));
    }

    ensureStatsYearOptions();
    renderBudgetScopeLabel();
    renderAll();
    // Queued after renderAll's frame, so the records are drawn when the logo goes.
    requestAnimationFrame(signalAppReady);
    recurring.markTransactionsLoaded();
    recurring.autoRun();
  });
}

function stopListeners() {
  if (unsubCategories) unsubCategories();
  if (unsubTransactions) unsubTransactions();
  if (unsubSettings) unsubSettings();
  if (unsubGoals) unsubGoals();
  if (unsubTargets) unsubTargets();
  if (unsubRecurring) unsubRecurring();
  if (unsubTemplates) unsubTemplates();
  if (unsubDebts) unsubDebts();
  if (unsubSubscriptions) unsubSubscriptions();
  unsubCategories = null;
  unsubTransactions = null;
  unsubSettings = null;
  unsubGoals = null;
  unsubTargets = null;
  unsubRecurring = null;
  unsubTemplates = null;
  unsubDebts = null;
  unsubSubscriptions = null;
}

function setSignedOutUi() {
  uid = null;
  stopListeners();
  categories = [];
  transactions = [];
  savingsGoals = [];
  targets = [];
  recurringRules = [];
  templates = [];
  debts = [];
  subscriptions = [];
  currencySymbol = "";
  recurring.reset();
  activeCategoryId = "";
  txPage = 1;
  setAppError("");
  undoQueue.length = 0;
  clearUndoToast();
  closeEditModal(); // and any open prompt
  closeReceiptModal();
  receipts.reset();
  goals.reset();
  ensureStatsYearOptions();
  renderBudgetScopeLabel();
  els.appContent.hidden = true;
  els.authCard.hidden = false;
  els.signOutBtn.disabled = true;
  if (els.assistantFab) els.assistantFab.hidden = true;
  if (els.assistantPanel) els.assistantPanel.hidden = true;
  if (els.quickAddFab) els.quickAddFab.hidden = true;
  syncFabLayout();
}

/**
 * Keep the two floating action buttons from overlapping. The Quick-Add FAB
 * normally stacks above the assistant FAB; it only drops to the bottom slot
 * (".solo") when the assistant FAB is actually hidden.
 */
function syncFabLayout() {
  if (!els.quickAddFab) return;
  const assistantVisible = !!(els.assistantFab && !els.assistantFab.hidden);
  els.quickAddFab.classList.toggle("solo", !assistantVisible);
}

async function setSignedInUi(user) {
  uid = user.uid;
  els.authCard.hidden = true;
  els.appContent.hidden = false;
  els.signOutBtn.disabled = false;
  if (els.assistantFab) els.assistantFab.hidden = false;
  if (els.quickAddFab) els.quickAddFab.hidden = false;
  syncFabLayout();
  setAuthError("");
  setAppError("");
  await startListenersForUser(uid);
  flushReceiptPurges();
}

function friendlyAuthError(err) {
  const code = err?.code || "";
  const msg = String(err?.message || "").toLowerCase();
  if (code === "auth/invalid-credential") return t("Wrong email or password.");
  if (code === "auth/user-not-found") return t("No account found for this email.");
  if (code === "auth/wrong-password") return t("Wrong email or password.");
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
  return err?.message || t("Sign-in failed.");
}

async function withAuthButtonsDisabled(fn) {
  els.signUpBtn.disabled = true;
  els.signInBtn.disabled = true;
  els.googleBtn.disabled = true;
  try {
    await fn();
  } finally {
    els.signUpBtn.disabled = false;
    els.signInBtn.disabled = false;
    els.googleBtn.disabled = false;
  }
}

function addCategory() {
  const name = normalizeText(els.categoryName.value);
  const budget = Number(els.categoryBudget.value);
  const budgetPeriod = els.categoryPeriod.value;

  if (!name) return;
  if (!Number.isFinite(budget) || budget < 0) return;
  if (!["month", "year", "lifetime"].includes(budgetPeriod)) return;

  const { categories: categoriesCol } = userCollections(uid);

  const roundedBudget = Math.round(budget * 100) / 100;
  const docData = {
    name,
    budget: roundedBudget,
    budgetPeriod,
    createdAt: serverTimestamp(),
  };
  // Monthly budgets are stored per-month so history is preserved: the amount
  // entered applies to the currently-selected Budget month.
  if (budgetPeriod === "month") {
    const monthValue = els.budgetMonth.value || currentMonthValue();
    docData.monthlyBudgets = { [monthValue]: roundedBudget };
  }
  saveInBackground(setDoc(doc(categoriesCol), docData));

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
    const monthValue = els.budgetMonth.value || currentMonthValue();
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
  els.categoryBudget.value = String(effectiveBudgetFor(c, period, budgetReferenceDateForPeriod(period)));
  els.categoryPeriod.value = period;
  if (els.categorySubmitBtn) els.categorySubmitBtn.textContent = t("Save");
  if (els.cancelCategoryEdit) els.cancelCategoryEdit.hidden = false;
  updateCategoryBudgetHint();
  els.categoryName.focus();
}

function cancelCategoryEdit() {
  editingCategoryId = null;
  els.categoryForm.reset();
  if (els.categorySubmitBtn) els.categorySubmitBtn.textContent = t("Add category");
  if (els.cancelCategoryEdit) els.cancelCategoryEdit.hidden = true;
  updateCategoryBudgetHint();
}

/** Shows which month/period the Budget input currently applies to. */
function updateCategoryBudgetHint() {
  if (!els.categoryBudgetHint) return;
  const period = els.categoryPeriod ? els.categoryPeriod.value : "month";
  if (period === "month") {
    const monthValue = els.budgetMonth.value || currentMonthValue();
    els.categoryBudgetHint.textContent =
      t("Budget applies to {month}. Change “Budget month” below to set a different amount for another month.", { month: monthValue });
  } else if (period === "year") {
    els.categoryBudgetHint.textContent = t("Yearly budget applies to the whole year.");
  } else {
    els.categoryBudgetHint.textContent = t("Lifetime budget applies across all records.");
  }
}

/** When editing a monthly category, reload the Budget input for the selected month. */
function refreshEditingBudgetField() {
  if (!editingCategoryId) return;
  if (!els.categoryPeriod || els.categoryPeriod.value !== "month") return;
  const c = categories.find((x) => x.id === editingCategoryId);
  if (!c) return;
  els.categoryBudget.value = String(effectiveBudgetFor(c, "month", budgetMonthRefDate()));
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
  try { localStorage.setItem(LAST_CATEGORY_KEY, categoryId); } catch { /* storage blocked */ }
}

// Problems with a form show next to its buttons, where the user is looking (the
// page-level error line is off-screen on a phone).
function showFormError(message, el = els.txFormError) {
  el.textContent = message || "";
  el.hidden = !message;
}

// Remove records just added (Undo on the "Saved" toast).
function undoNewRecords(refs) {
  const writes = batch();
  for (const ref of refs) writes.delete(ref);
  saveInBackground(writes.commit());
}

/**
 * Write a new record (and its photos, see receipts.takePending) without waiting for the
 * server. Offline, the write is queued and the app shows the record from its local copy
 * right away, so the form is ready for the next one. Unless `toast: false`, shows
 * "Saved … · Undo". Returns the new record's document reference.
 */
function saveTransaction({ categoryId, type, amount, note = "", tags = [], dateISO, photos = [], toast = true }) {
  const categoryName = categories.find((c) => c.id === categoryId)?.name || "";
  const { transactions: txCol } = userCollections(uid);
  const ref = doc(txCol);
  saveInBackground(setDoc(ref, {
    categoryId,
    categoryName,
    type,
    amount,
    note,
    noteLower: note.toLowerCase(),
    tags,
    dateISO,
    receiptCount: 0, // goes up with each photo
    createdAt: serverTimestamp(),
  }));

  // Photos still being made smaller follow when they are ready.
  const owner = uid;
  let undone = false;
  const photoRefs = receipts.addPhotos(ref, photos.filter((p) => typeof p === "string"));
  for (const photo of photos.filter((p) => typeof p !== "string")) {
    photo.then((dataUrl) => {
      if (dataUrl && !undone && uid === owner) photoRefs.push(...receipts.addPhotos(ref, [dataUrl]));
    });
  }

  rememberCategory(categoryId);
  if (toast) {
    showUndoToast({
      message: t("Saved {amount} · {category}", { amount: money(amount), category: categoryName }),
      onUndo: () => {
        undone = true;
        undoNewRecords([...photoRefs, ref]);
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

  if (!categoryId) return showFormError(categories.length ? t("Pick a category.") : t("Add a category first"));
  if (type !== "expense" && type !== "revenue") return;
  if (amount == null) {
    showFormError(t("Enter an amount greater than 0."));
    els.txAmount.focus();
    return;
  }
  if (!isRealDate(dateISO)) return showFormError(t("Pick a date."));

  saveTransaction({ categoryId, type, amount, note, tags, dateISO, photos: receipts.takePending() });
  recordedAt = performance.now();

  els.txAmount._bankPrefill(0);
  els.txNote.value = "";
  els.txTags.value = "";
  if (els.duplicateWarning) els.duplicateWarning.hidden = true;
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
  showFormError("", els.editTxError);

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

  const period = category.budgetPeriod || "month";
  const referenceDate = budgetReferenceDateForPeriod(period);
  const { spent, income, balance, budgetRange } = computeCategoryTotals(
    category.id,
    period,
    referenceDate
  );
  const budgetAmount = effectiveBudgetFor(category, period, referenceDate);
  const effectiveBudgetBalance = budgetAmount + balance;
  const allBudgetTransactions = getBudgetTransactions(category.id, budgetRange);
  const recordLabel = allBudgetTransactions.length === 1 ? t("1 record") : t("{n} records", { n: allBudgetTransactions.length });
  const hasBudget = budgetAmount > 0;
  const summaryValue = hasBudget ? effectiveBudgetBalance : balance;
  const summaryItems = [
    {
      label: t("Budget"),
      value: hasBudget ? money(budgetAmount) : t("No limit"),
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
  els.budgetRecordsMeta.textContent = `${budgetRange.periodLabel} • ${budgetRange.rangeLabel} • ${recordLabel}`;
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

  // Filter by search term and date
  const term = budgetRecordsSearchTerm.toLowerCase();
  const dateFilter = budgetRecordsDateFilter;
  const filtered = allBudgetTransactions.filter((tx) => {
    if (term) {
      const note = (tx.note || "").toLowerCase();
      const date = (tx.dateISO || "").toLowerCase();
      if (!note.includes(term) && !date.includes(term)) return false;
    }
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
    showFormError(t("Enter an amount greater than 0."), els.editTxError);
    els.editTxAmount.focus();
    return;
  }
  if (!isRealDate(values.dateISO)) return showFormError(t("Pick a date."), els.editTxError);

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
    const list = JSON.parse(localStorage.getItem(RECEIPT_PURGE_KEY) || "[]");
    return Array.isArray(list) ? list.filter((e) => e && typeof e.uid === "string" && typeof e.txId === "string") : [];
  } catch {
    return [];
  }
}

function writeReceiptPurges(list) {
  try {
    if (list.length) localStorage.setItem(RECEIPT_PURGE_KEY, JSON.stringify(list));
    else localStorage.removeItem(RECEIPT_PURGE_KEY);
  } catch {
    // storage blocked: photos are then only removed while the app stays open
  }
}

function forgetReceiptPurge(ownerUid, txId) {
  writeReceiptPurges(readReceiptPurges().filter((e) => !(e.uid === ownerUid && e.txId === txId)));
}

// Delete a record's photos if the record is still gone (Undo, or another
// device, may have brought it back).
async function purgeReceipts(ownerUid, txId) {
  if (!ownerUid || ownerUid !== uid) return; // signed out / other account: retried later
  if (navigator.onLine === false) return; // offline queries only see cached photos
  try {
    const { transactions: txCol } = userCollections(ownerUid);
    const snap = await getDoc(doc(txCol, txId));
    if (!snap.exists()) await receipts.deleteAllForTx(txId);
    forgetReceiptPurge(ownerUid, txId);
  } catch {
    // stays queued; retried at the next start
  }
}

async function flushReceiptPurges() {
  for (const e of readReceiptPurges()) {
    if (e.uid === uid) await purgeReceipts(e.uid, e.txId);
  }
}

// Deletes a record once the user confirms, with Undo for a few seconds; its photos go
// when Undo expires (or at the next start, see flushReceiptPurges).
function deleteRecord(id) {
  const owner = uid;
  return deleteWithUndo({
    ref: doc(userCollections(owner).transactions, id),
    find: () => transactions.find((t) => t.id === id),
    question: t("Delete this record?"),
    done: t("Record deleted. Undo?"),
    onDelete: () => {
      if (editingTransactionId === id) closeEditModal();
      forgetReceiptPurge(owner, id);
      writeReceiptPurges([...readReceiptPurges(), { uid: owner, txId: id }]);
    },
    // Same id, so the photos (not deleted yet) belong to it again.
    onUndo: () => forgetReceiptPurge(owner, id),
    onExpire: () => purgeReceipts(owner, id),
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

function renderQuickRepeat() {
  /* Quick repeat removed */
  return;
}

function computeTrend(range, start, endExclusive) {
  // Calculate the previous period of same length
  const durationMs = endExclusive.getTime() - start.getTime();
  const prevStart = new Date(start.getTime() - durationMs);
  const prevEnd = start;

  let curExp = 0, curRev = 0, prevExp = 0, prevRev = 0;
  for (const tx of transactions) {
    const d = new Date(tx.dateISO);
    if (d >= start && d < endExclusive) {
      if (tx.type === "expense") curExp += tx.amount;
      else curRev += tx.amount;
    } else if (d >= prevStart && d < prevEnd) {
      if (tx.type === "expense") prevExp += tx.amount;
      else prevRev += tx.amount;
    }
  }
  return { curExp: roundMoney(curExp), curRev: roundMoney(curRev), prevExp: roundMoney(prevExp), prevRev: roundMoney(prevRev) };
}

function renderTrend(range, start, endExclusive) {
  if (!els.expenseTrend || !els.revenueTrend) return;
  const { curExp, curRev, prevExp, prevRev } = computeTrend(range, start, endExclusive);

  const formatTrend = (cur, prev) => {
    if (prev === 0 && cur === 0) return { text: "", cls: "" };
    if (prev === 0) return { text: `↑ ${t("new")}`, cls: "trend-up" };
    const pct = ((cur - prev) / prev) * 100;
    const arrow = pct > 0 ? "↑" : pct < 0 ? "↓" : "→";
    return {
      text: t("{arrow} {pct}% vs prev", { arrow, pct: Math.abs(pct).toFixed(0) }),
      cls: pct > 0 ? "trend-up" : pct < 0 ? "trend-down" : "",
    };
  };

  const expT = formatTrend(curExp, prevExp);
  els.expenseTrend.textContent = expT.text;
  els.expenseTrend.className = `trend-label muted small ${expT.cls}`;

  // For revenue, up is good (flip colors)
  const revT = formatTrend(curRev, prevRev);
  els.revenueTrend.textContent = revT.text;
  els.revenueTrend.className = `trend-label muted small ${revT.cls === "trend-up" ? "trend-down" : revT.cls === "trend-down" ? "trend-up" : ""}`;
}

function renderProjection(range, start, endExclusive) {
  if (!els.projectionRow) return;
  // Only show projection for monthly range and current month
  if (range !== "month") {
    els.projectionRow.hidden = true;
    return;
  }
  const now = new Date();
  const isCurrentMonth = start.getFullYear() === now.getFullYear() && start.getMonth() === now.getMonth();
  if (!isCurrentMonth) {
    els.projectionRow.hidden = true;
    return;
  }
  els.projectionRow.hidden = false;

  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const remaining = daysInMonth - dayOfMonth;

  let totalExp = 0;
  for (const tx of transactions) {
    const d = new Date(tx.dateISO);
    if (d >= start && d < endExclusive && tx.type === "expense") {
      totalExp += tx.amount;
    }
  }

  const dailyAvg = dayOfMonth > 0 ? totalExp / dayOfMonth : 0;
  const projected = totalExp + dailyAvg * remaining;

  if (els.dailyAvgExpense) els.dailyAvgExpense.textContent = money(dailyAvg);
  if (els.projectedExpense) els.projectedExpense.textContent = `~${money(projected)}`;
  if (els.daysLeft) els.daysLeft.textContent = t("{n} days", { n: remaining });
}

/* =============================================
   BILINGUAL NLP ASSISTANT ENGINE
   Chinese + English + Mixed (Manglish)
   ============================================= */

// --- Chinese number parser ---
function parseChinese(text) {
  const digits = { 零:0,〇:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9 };
  const units = { 十:10,百:100,千:1000,万:10000,亿:100000000 };

  // Simple shorthand like "两百五" = 250, "一百二" = 120
  let s = text.replace(/块|元|令吉|ringgit/gi, "").trim();
  if (!s) return NaN;

  // If it's already a plain number, return it
  const plain = parseFloat(s);
  if (!isNaN(plain) && /^[\d.]+$/.test(s)) return plain;

  // Mixed: "18块" already stripped to "18"
  const mixed = parseFloat(s);
  if (!isNaN(mixed) && /^\d/.test(s)) return mixed;

  let result = 0;
  let current = 0;
  let lastUnit = 1;
  let zeroAfterUnit = false; // "一百零五": the 零 makes the 五 a plain 5, not 50

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (digits[ch] !== undefined) {
      current = digits[ch];
      if (digits[ch] === 0) zeroAfterUnit = true;
    } else if (units[ch] !== undefined) {
      const u = units[ch];
      zeroAfterUnit = false;
      if (u >= 10000) {
        result = (result + (current || 1)) * u;
        current = 0;
        lastUnit = u;
      } else {
        if (current === 0 && u === 10 && result === 0) current = 1;
        result += (current || 1) * u;
        current = 0;
        lastUnit = u;
      }
    }
  }

  // Trailing digit shorthand: "两百五" → current=5, lastUnit=100 → 5 * 10 = 50
  if (current > 0) {
    if (lastUnit >= 100 && current < 10 && !zeroAfterUnit) {
      result += current * (lastUnit / 10);
    } else {
      result += current;
    }
  }

  return result || NaN;
}

// "1,200" → "1200": a comma between digits is a thousands separator, not a
// break between two items ("lunch 12, coffee 5" keeps its comma).
function joinThousands(text) {
  return String(text || "").replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
}

// Dates written in a message ("3月5日", "3/5", "2026-03-05"); taken out before
// reading the amount so "3月5日 加油 50" isn't read as RM3.
const DATE_TEXT_RE = /\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\s*月\s*\d{1,2}\s*[日号]?|\d{1,2}[/-]\d{1,2}(?![\d.])/g;

// What a chat message says the money was for, in the user's own words: the
// text without dates, amounts, currency words and filler ("today", "spent", 花了).
function noteFromText(text) {
  return String(text || "")
    .replace(DATE_TEXT_RE, " ")
    .replace(/(?:rm|myr|\$)\s*\d[\d.]*/gi, " ")
    .replace(/\d+(?:\.\d+)?\s*(?:块钱|块|元|令吉|ringgit|dollars?|rm)?/gi, " ")
    .replace(/[零〇一二两三四五六七八九十百千万亿]+\s*(?:块钱|块|元|令吉)/g, " ")
    .replace(/今天|昨天|前天|今日|昨日|花了|用了|付了|\b(?:today|yesterday|spent|spend|paid|pay|on)\b/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,，.。!！?？;；:：、-]+|[\s,，.。!！?？;；:：、-]+$/g, "")
    .slice(0, 80);
}

function extractAmount(text) {
  text = joinThousands(text).replace(DATE_TEXT_RE, " ");
  // Try patterns: "18.5", "RM18.5", "$18.5", "18块5", "18.5块"
  const rmMatch = text.match(/(?:rm|RM|MYR|myr)\s*([\d,.]+)/);
  if (rmMatch) return parseFloat(rmMatch[1].replace(/,/g, ""));

  const numMatch = text.match(/([\d]+\.[\d]+|[\d]+)/);
  const chineseAmount = parseChinese(text);

  if (numMatch && !isNaN(chineseAmount)) {
    // Prefer the explicitly parsed number
    return Math.max(parseFloat(numMatch[0]), chineseAmount) || parseFloat(numMatch[0]);
  }
  if (numMatch) return parseFloat(numMatch[0]);
  if (!isNaN(chineseAmount) && chineseAmount > 0) return chineseAmount;
  return null;
}

// --- Category mapping ---
const CATEGORY_MAP = [
  // Food
  { keys: ["food","eat","meal","makan","lunch","dinner","breakfast","吃","饭","餐","鸡饭","chicken rice","nasi","面","mee","粉","饮料","drink","kopi","coffee","tea","茶","奶茶","boba","snack","零食","外卖","takeaway","bento","便当","burger","pizza","sushi","火锅","hotpot","bakery","面包","蛋糕","cake","supper","宵夜"], cat: "food" },
  // Fuel / Transport
  { keys: ["fuel","gas","petrol","diesel","油","打油","加油","transport","grab","taxi","uber","parking","停车","toll","过路费","bus","train","火车","巴士","地铁","mrt","lrt"], cat: "fuel" },
  // Shopping
  { keys: ["shop","shopping","购物","买","buy","bought","淘宝","taobao","shopee","lazada","amazon","mall","商场"], cat: "shopping" },
  // Daily / Groceries
  { keys: ["grocery","groceries","daily","日常","杂货","超市","supermarket","market","菜","蔬菜","水果","fruit"], cat: "daily" },
  // Entertainment
  { keys: ["entertainment","movie","电影","game","游戏","karaoke","ktv","concert","演唱会","bar","pub","club","娱乐"], cat: "entertainment" },
  // Bills / Utilities
  { keys: ["bill","utility","utilities","电费","水费","网费","电话费","phone","internet","wifi","subscription","订阅","netflix","spotify"], cat: "bills" },
  // Rental / Housing
  { keys: ["rent","rental","房租","住房","housing","mortgage","贷款"], cat: "rental" },
  // Health / Medical
  { keys: ["health","medical","doctor","hospital","药","medicine","clinic","诊所","医院","牙","dental"], cat: "health" },
  // Education
  { keys: ["education","school","学费","tuition","book","书","course","课程","学习"], cat: "education" },
  // Salary / Income
  { keys: ["salary","工资","薪水","income","收入","bonus","奖金","freelance","兼职","dividend","利息","interest"], cat: "salary" },
];

/* The user's own category names win over the built-in keyword map, so a
   category like "Pets" or "旅游" is recognised even though no keyword covers
   it. Returns the matched category name (findCategoryByNlp resolves it). */
function detectUserCategoryName(lower) {
  let best = null;
  let bestLen = 0;
  for (const c of categories) {
    const name = String(c.name || "").trim().toLowerCase();
    // 1-character names are too easy to hit by accident inside a sentence.
    if (name.length < 2) continue;
    if (lower.includes(name) && name.length > bestLen) {
      best = c.name;
      bestLen = name.length;
    }
  }
  return best;
}

function detectCategory(text) {
  const lower = text.toLowerCase();

  const own = detectUserCategoryName(lower);
  if (own) return own;

  // Fallback: keyword map, resolved against the user's categories later.
  let best = null;
  let bestScore = 0;
  for (const group of CATEGORY_MAP) {
    for (const key of group.keys) {
      if (lower.includes(key) && key.length > bestScore) {
        best = group.cat;
        bestScore = key.length;
      }
    }
  }
  return best;
}

// --- Item name extraction ---
const ITEM_MAP = {
  "鸡饭": "chicken rice", "chicken rice": "chicken rice",
  "nasi lemak": "nasi lemak", "nasi goreng": "nasi goreng",
  "炒饭": "fried rice", "fried rice": "fried rice",
  "面": "noodle", "mee": "noodle", "noodle": "noodle",
  "粉": "noodle",
  "kopi": "coffee", "咖啡": "coffee", "coffee": "coffee",
  "奶茶": "milk tea", "boba": "boba tea",
  "茶": "tea", "tea": "tea",
  "burger": "burger", "汉堡": "burger",
  "pizza": "pizza", "披萨": "pizza",
  "sushi": "sushi", "寿司": "sushi",
  "便当": "bento", "bento": "bento",
  "面包": "bread", "bread": "bread",
  "蛋糕": "cake", "cake": "cake",
  "打油": "fuel", "加油": "fuel", "petrol": "fuel", "fuel": "fuel",
  "parking": "parking", "停车": "parking",
  "lotus": "lotus", "莲花": "lotus",
};

function detectItemName(text) {
  const lower = text.toLowerCase();
  let best = null;
  let bestLen = 0;
  for (const [key, val] of Object.entries(ITEM_MAP)) {
    if (lower.includes(key) && key.length > bestLen) {
      best = val;
      bestLen = key.length;
    }
  }
  return best;
}

// --- Date extraction ---
function extractDate(text) {
  const lower = text.toLowerCase();
  const now = new Date();

  if (/今天|today|今日/.test(lower)) return todayISO();
  if (/昨天|yesterday|昨日/.test(lower)) return dateObjToISO(addDays(now, -1));
  if (/前天|day before/.test(lower)) return dateObjToISO(addDays(now, -2));

  // "2月26" or "2/26" or "02-26"
  const dateMatch = lower.match(/(\d{1,2})[月/\-](\d{1,2})/);
  if (dateMatch) {
    const m = parseInt(dateMatch[1]);
    const d = parseInt(dateMatch[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${now.getFullYear()}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  return null; // Will default to today
}

// --- Month extraction ---
function extractMonth(text) {
  const lower = text.toLowerCase();

  if (/这个月|this month|本月|当月/.test(lower)) return "current";
  if (/上个月|last month|上月/.test(lower)) return "last";

  const mMatch = lower.match(/(\d{1,2})\s*月/);
  if (mMatch) return parseInt(mMatch[1]);

  const engMatch = lower.match(/(?:month|月)\s*(\d{1,2})/);
  if (engMatch) return parseInt(engMatch[1]);

  return null;
}

// --- Intent detection ---
function detectIntent(text) {
  const lower = text.toLowerCase();

  // Query intents (check first, since they overlap with keywords)
  const isQuery = /多少|how much|spent|花了|用了|花费|总共|total|查|查询|几|what|多少钱|summary|report/.test(lower);

  if (isQuery) {
    const month = extractMonth(lower);
    const category = detectCategory(lower);
    const itemName = detectItemName(lower);

    if (itemName && !category) {
      return { intent: "query_item", item_name: itemName, month: month || "current" };
    }
    if (category) {
      return { intent: "query_category", category, month: month || "current" };
    }
    return { intent: "query_total", month: month || "current" };
  }

  // Income intents
  const isIncome = /收入|income|salary|薪水|工资|bonus|奖金|earned|赚|入账|revenue/.test(lower);
  if (isIncome) return { intent: "add_income" };

  // Default: add expense
  return { intent: "add_expense" };
}

// --- Parse multiple transactions from one sentence ---
function parseMultipleTransactions(text) {
  const raw = joinThousands(String(text || "").trim());
  if (!raw) return null;

  const base = detectIntent(raw);
  
  // Query intents don't batch
  if (base.intent && base.intent.startsWith("query_")) {
    return [parseNaturalInput(raw)];
  }

  // For add_expense/add_income, split on common delimiters and try to extract multiple items
  const delimiters = /\s*(?:,|，|\band\b|且|还有|以及|、|;|；)\s*/i;
  const segments = raw.split(delimiters).filter(s => s.trim());

  if (segments.length === 1) {
    // Single transaction
    return [parseNaturalInput(raw)];
  }

  // Try to parse multiple transactions
  const results = [];
  for (const segment of segments) {
    const parsed = parseNaturalInput(segment);
    // Only add if we got an amount (query intents or amounts without value are skipped)
    if (parsed && parsed.amount && parsed.amount > 0) {
      results.push(parsed);
    }
  }

  // If we successfully parsed multiple items with amounts, return them
  if (results.length > 1) {
    return results;
  }

  // Otherwise fall back to single parse of whole text
  return [parseNaturalInput(raw)];
}

// --- Main NLP parser (single transaction) ---
function parseNaturalInput(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;

  const base = detectIntent(raw);
  const amount = extractAmount(raw);
  const category = base.category || detectCategory(raw);
  const itemName = base.item_name || detectItemName(raw);
  const date = extractDate(raw);
  const month = base.month || extractMonth(raw);

  const result = { ...base, text: raw };

  if (amount != null && amount > 0) result.amount = Math.round(amount * 100) / 100;
  if (category) result.category = category;
  if (itemName) result.item_name = itemName;
  if (date) result.date = date;
  if (month) result.month = month;

  return result;
}

// --- Execute parsed intent ---
function resolveMonth(monthVal) {
  const now = new Date();
  if (monthVal === "current") {
    return {
      month: now.getMonth() + 1,
      year: now.getFullYear(),
      label: currentMonthValue(),
    };
  }
  if (monthVal === "last") {
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return {
      month: prev.getMonth() + 1,
      year: prev.getFullYear(),
      label: `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`,
    };
  }
  if (typeof monthVal === "number" && monthVal >= 1 && monthVal <= 12) {
    return {
      month: monthVal,
      year: now.getFullYear(),
      label: `${now.getFullYear()}-${String(monthVal).padStart(2, "0")}`,
    };
  }
  return { month: now.getMonth() + 1, year: now.getFullYear(), label: currentMonthValue() };
}

function queryTransactions(parsed) {
  const r = resolveMonth(parsed.month);
  const start = new Date(r.year, r.month - 1, 1);
  const end = new Date(r.year, r.month, 1);

  let filtered = transactions.filter((tx) => {
    const d = new Date(tx.dateISO);
    return d >= start && d < end;
  });

  if (parsed.intent === "query_category" && parsed.category) {
    const catLower = parsed.category.toLowerCase();
    // Find matching categories by name or our mapped name
    const matchingCatIds = new Set();
    for (const c of categories) {
      const cName = c.name.toLowerCase();
      if (cName.includes(catLower) || catLower.includes(cName)) {
        matchingCatIds.add(c.id);
      }
    }
    // Also match via CATEGORY_MAP
    const mapGroup = CATEGORY_MAP.find((g) => g.cat === catLower);
    if (mapGroup) {
      for (const c of categories) {
        const cName = c.name.toLowerCase();
        if (mapGroup.keys.some((k) => cName.includes(k) || k.includes(cName))) {
          matchingCatIds.add(c.id);
        }
      }
    }
    if (matchingCatIds.size > 0) {
      filtered = filtered.filter((tx) => matchingCatIds.has(tx.categoryId));
    } else {
      // Try note matching as fallback
      filtered = filtered.filter((tx) =>
        (tx.note || "").toLowerCase().includes(catLower) ||
        categoryLabel(tx).toLowerCase().includes(catLower)
      );
    }
  }

  if (parsed.intent === "query_item" && parsed.item_name) {
    const itemLower = parsed.item_name.toLowerCase();
    // Also check original Chinese text
    const originalKeys = Object.entries(ITEM_MAP)
      .filter(([, v]) => v === parsed.item_name)
      .map(([k]) => k.toLowerCase());

    filtered = filtered.filter((tx) => {
      const note = (tx.note || "").toLowerCase();
      const cat = categoryLabel(tx).toLowerCase();
      return note.includes(itemLower) || cat.includes(itemLower) ||
        originalKeys.some((k) => note.includes(k));
    });
  }

  let totalExpense = 0;
  let totalRevenue = 0;
  for (const tx of filtered) {
    if (tx.type === "expense") totalExpense += tx.amount;
    else totalRevenue += tx.amount;
  }

  return {
    count: filtered.length,
    totalExpense: Math.round(totalExpense * 100) / 100,
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    net: Math.round((totalRevenue - totalExpense) * 100) / 100,
    monthLabel: r.label,
  };
}

function findCategoryByNlp(catName) {
  if (!catName) return null;
  const lower = catName.toLowerCase();

  // Direct name match
  for (const c of categories) {
    if (c.name.toLowerCase() === lower) return c;
  }

  // Partial match
  for (const c of categories) {
    const cName = c.name.toLowerCase();
    if (cName.includes(lower) || lower.includes(cName)) return c;
  }

  // Map-based match
  const mapGroup = CATEGORY_MAP.find((g) => g.cat === lower);
  if (mapGroup) {
    for (const c of categories) {
      const cName = c.name.toLowerCase();
      if (mapGroup.keys.some((k) => cName.includes(k) || k.includes(cName))) return c;
    }
  }

  return null;
}

async function executeAssistantIntent(parsed) {
  if (!uid) return { ok: false, message: t("Please sign in first.") };
  if (!parsed) return { ok: false, message: t("I didn't understand that. Try again?") };

  const intent = parsed.intent;

  // --- Queries ---
  if (intent === "query_total" || intent === "query_category" || intent === "query_item" || intent === "query_month" || intent === "query_custom") {
    const result = queryTransactions(parsed);
    let label = "";
    if (intent === "query_category") {
      label = t("{category} spending", { category: parsed.category || t("all") });
    } else if (intent === "query_item") {
      label = t('"{item}" spending', { item: parsed.item_name });
    } else {
      label = t("total");
    }
    return {
      ok: true,
      type: "query",
      message: t("{label} for {month}", { label, month: result.monthLabel }),
      expense: result.totalExpense,
      revenue: result.totalRevenue,
      net: result.net,
      count: result.count,
    };
  }

  // --- Add expense / income ---
  if (intent === "add_expense" || intent === "add_income") {
    if (!parsed.amount || parsed.amount <= 0) {
      return { ok: false, message: t("I couldn't detect the amount. Please include a number.") };
    }

    const type = intent === "add_income" ? "revenue" : "expense";
    const cat = findCategoryByNlp(parsed.category);
    if (!cat && categories.length === 0) {
      return { ok: false, message: t("No categories yet. Please add a category first.") };
    }

    const categoryId = cat ? cat.id : categories[0].id;
    const categoryName = cat ? cat.name : categories[0].name;
    const dateISO = parsed.date || todayISO();
    // The user's own words rather than a translation: "今天吃鸡饭18块" keeps
    // "吃鸡饭", so searching 鸡饭 finds the record later.
    const note = noteFromText(parsed.text || "");

    // The chat shows one "Saved … · Undo" toast for the whole message.
    const ref = saveTransaction({ categoryId, type, amount: parsed.amount, note, dateISO, toast: false });

    const typeLabel = type === "expense" ? t("Expense") : t("Income");
    return {
      ok: true,
      type: "add",
      ref,
      amount: parsed.amount,
      categoryName,
      message: t("{type} recorded!", { type: typeLabel }),
      detail: `${categoryName} · ${money(parsed.amount)} · ${dateISO}${note ? " · " + note : ""}`,
    };
  }

  return { ok: false, message: t("I'm not sure what to do. Try saying something like '今天吃鸡饭18块' or 'spent 50 on fuel'.") };
}

// --- Chat UI helpers ---
function addChatBubble(type, html) {
  if (!els.assistantChat) return;
  const div = document.createElement("div");
  div.className = `chat-bubble ${type === "user" ? "chat-user" : "chat-bot"}`;
  div.innerHTML = html;
  els.assistantChat.appendChild(div);
  els.assistantChat.scrollTop = els.assistantChat.scrollHeight;
}

function addThinking() {
  if (!els.assistantChat) return null;
  const div = document.createElement("div");
  div.className = "chat-thinking";
  div.textContent = t("Thinking...");
  els.assistantChat.appendChild(div);
  els.assistantChat.scrollTop = els.assistantChat.scrollHeight;
  return div;
}

function formatQueryResult(result) {
  let html = `<span>${icon("chart", "icon-sm")} ${escapeHtml(result.message)}</span>`;
  html += `<span class="chat-amount">${t("{amount} expense", { amount: money(result.expense) })}</span>`;
  if (result.revenue > 0) {
    html += `<span class="chat-detail">${t("Revenue: {revenue} · Net: {net}", { revenue: money(result.revenue), net: money(result.net) })}</span>`;
  }
  html += `<span class="chat-detail">${t("{n} record(s) found", { n: result.count })}</span>`;
  return html;
}

function formatAddResult(result) {
  let html = `<span class="chat-success">${icon("check", "icon-sm")} ${escapeHtml(result.message)}</span>`;
  html += `<span class="chat-detail">${escapeHtml(result.detail)}</span>`;
  return html;
}

function formatBatchAddResult(results, errors) {
  let html = `<span class="chat-success">${icon("check", "icon-sm")} ${t("{n} transaction(s) recorded!", { n: results.length })}</span>`;
  
  // Show each transaction
  for (const r of results) {
    html += `<span class="chat-detail">• ${escapeHtml(r.detail)}</span>`;
  }
  
  // Show any errors
  if (errors && errors.length > 0) {
    html += `<span class="chat-detail" style="color:var(--warning);">${icon("warn", "icon-sm")} ${t("{n} failed: {error}", { n: errors.length, error: escapeHtml(errors[0]) })}</span>`;
  }
  
  return html;
}

// One "Saved" toast for everything a chat message added; Undo removes them all.
function offerUndoForAssistant(results) {
  const added = results.filter((r) => r && r.ok && r.ref);
  if (!added.length) return;
  showUndoToast({
    message: added.length === 1
      ? t("Saved {amount} · {category}", { amount: money(added[0].amount), category: added[0].categoryName })
      : t("Saved {n} records.", { n: added.length }),
    onUndo: () => undoNewRecords(added.map((r) => r.ref)),
  });
}

async function handleAssistantMessage(text) {
  const raw = text.trim();
  if (!raw) return;

  addChatBubble("user", escapeHtml(raw));
  const thinking = addThinking();

  try {
    const parsedList = parseMultipleTransactions(raw);
    
    // Handle single transaction case (queries)
    if (parsedList.length === 1 && parsedList[0].intent.startsWith("query_")) {
      const result = await executeAssistantIntent(parsedList[0]);
      if (thinking) thinking.remove();

      if (!result.ok) {
        addChatBubble("bot", `<span>${escapeHtml(result.message)}</span>`);
        return;
      }
      if (result.type === "query") {
        addChatBubble("bot", formatQueryResult(result));
      }
      return;
    }

    // Handle batch add (add_expense / add_income)
    if (parsedList.length > 0 && (parsedList[0].intent === "add_expense" || parsedList[0].intent === "add_income")) {
      const results = [];
      const errors = [];

      for (const parsed of parsedList) {
        try {
          const result = await executeAssistantIntent(parsed);
          if (result.ok) {
            results.push(result);
          } else {
            errors.push(result.message);
          }
        } catch (err) {
          errors.push(friendlyDbError(err));
        }
      }

      if (thinking) thinking.remove();
      offerUndoForAssistant(results);

      if (results.length === 0 && errors.length > 0) {
        addChatBubble("bot", `<span>${icon("x-circle", "icon-sm")} ${escapeHtml(errors[0])}</span>`);
        return;
      }

      if (results.length > 1) {
        // Batch result
        addChatBubble("bot", formatBatchAddResult(results, errors));
      } else if (results.length === 1) {
        // Single result
        addChatBubble("bot", formatAddResult(results[0]));
      }
      return;
    }

    // Fallback to single parse
    const result = await executeAssistantIntent(parsedList[0]);
    if (thinking) thinking.remove();

    if (!result.ok) {
      addChatBubble("bot", `<span>${escapeHtml(result.message)}</span>`);
      return;
    }

    if (result.type === "query") {
      addChatBubble("bot", formatQueryResult(result));
    } else if (result.type === "add") {
      offerUndoForAssistant([result]);
      addChatBubble("bot", formatAddResult(result));
    }
  } catch (err) {
    if (thinking) thinking.remove();
    addChatBubble("bot", `<span>${icon("x-circle", "icon-sm")} ${t("Error: {message}", { message: escapeHtml(friendlyDbError(err)) })}</span>`);
  }
}

// --- Web Speech API ---
let speechRecognition = null;
let isListening = false;

function initSpeechRecognition() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;

  const rec = new SR();
  rec.continuous = false;
  rec.interimResults = false;
  rec.lang = getLang() === "zh" ? "zh-CN" : "en-US";

  rec.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    if (els.assistantInput) els.assistantInput.value = transcript;
    handleAssistantMessage(transcript);
    stopListening();
  };

  rec.onerror = (event) => {
    stopListening();
    if (event.error === "no-speech") {
      addChatBubble("bot", `<span>${icon("mic", "icon-sm")} ${t("No speech detected. Please try again.")}</span>`);
    } else if (event.error === "not-allowed") {
      addChatBubble("bot", `<span>${icon("mic", "icon-sm")} ${t("Microphone access denied. Please allow mic permission.")}</span>`);
    }
  };

  rec.onend = () => {
    stopListening();
  };

  return rec;
}

function startListening() {
  if (!speechRecognition) {
    speechRecognition = initSpeechRecognition();
  }
  if (!speechRecognition) {
    addChatBubble("bot", `<span>${icon("mic", "icon-sm")} ${t("Speech recognition not supported in this browser. Use Chrome for best results.")}</span>`);
    return;
  }
  try {
    // Listen in the interface language (it may have changed since the first use).
    speechRecognition.lang = getLang() === "zh" ? "zh-CN" : "en-US";
    speechRecognition.start();
    isListening = true;
    if (els.assistantMicBtn) els.assistantMicBtn.classList.add("listening");
  } catch {
    // Already started
  }
}

function stopListening() {
  isListening = false;
  if (els.assistantMicBtn) els.assistantMicBtn.classList.remove("listening");
  try {
    if (speechRecognition) speechRecognition.stop();
  } catch {
    // ignore
  }
}

function toggleAssistantPanel(show) {
  if (!els.assistantPanel || !els.assistantFab) return;
  const visible = show !== undefined ? show : els.assistantPanel.hidden;
  els.assistantPanel.hidden = !visible;
  els.assistantFab.hidden = visible;
  if (visible && els.assistantInput) {
    els.assistantInput.focus();
  }
  if (!visible) {
    stopListening();
  }
}

function wireAssistantEvents() {
  if (els.assistantFab) {
    els.assistantFab.addEventListener("click", () => toggleAssistantPanel(true));
  }
  if (els.closeAssistant) {
    els.closeAssistant.addEventListener("click", () => toggleAssistantPanel(false));
  }
  if (els.assistantSendBtn) {
    els.assistantSendBtn.addEventListener("click", () => {
      const val = els.assistantInput?.value || "";
      if (val.trim()) {
        handleAssistantMessage(val);
        els.assistantInput.value = "";
      }
    });
  }
  if (els.assistantInput) {
    els.assistantInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !isComposingKey(e)) {
        e.preventDefault();
        const val = els.assistantInput.value || "";
        if (val.trim()) {
          handleAssistantMessage(val);
          els.assistantInput.value = "";
        }
      }
    });
  }
  if (els.assistantMicBtn) {
    els.assistantMicBtn.addEventListener("click", () => {
      if (isListening) {
        stopListening();
      } else {
        startListening();
      }
    });
  }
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
    els.autoCategorySuggestion.hidden = true;
  };
}

/* ─── Spending Insights ─── */
function generateInsights() {
  if (!els.insightsContent) return;
  if (transactions.length === 0) {
    els.insightsContent.innerHTML = `<div class="muted">${t("Add some records to see insights.")}</div>`;
    return;
  }

  const now = new Date();
  const thisMonth = currentMonthValue(now);
  const lastMonth = currentMonthValue(new Date(now.getFullYear(), now.getMonth() - 1, 1));

  // Current month transactions
  const curMonthTxs = transactions.filter((t) => t.dateISO && t.dateISO.substring(0, 7) === thisMonth);
  const prevMonthTxs = transactions.filter((t) => t.dateISO && t.dateISO.substring(0, 7) === lastMonth);

  let curExpense = 0, curRevenue = 0, prevExpense = 0, prevRevenue = 0;
  const catSpend = new Map();

  for (const tx of curMonthTxs) {
    if (tx.type === "expense") {
      curExpense += tx.amount;
      catSpend.set(categoryLabel(tx), (catSpend.get(categoryLabel(tx)) || 0) + tx.amount);
    } else {
      curRevenue += tx.amount;
    }
  }
  for (const tx of prevMonthTxs) {
    if (tx.type === "expense") prevExpense += tx.amount;
    else prevRevenue += tx.amount;
  }
  curExpense = roundMoney(curExpense);
  curRevenue = roundMoney(curRevenue);
  prevExpense = roundMoney(prevExpense);
  prevRevenue = roundMoney(prevRevenue);

  const cards = [];
  const netCur = curRevenue - curExpense;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dayOfMonth = now.getDate();
  const dailyAvg = dayOfMonth > 0 ? curExpense / dayOfMonth : 0;
  const projected = dailyAvg * daysInMonth;
  const monthName = now.toLocaleDateString(locale(), { month: "long" });

  // 1. Friendly headline
  let heroSub, heroIcon;
  if (curExpense === 0 && curRevenue === 0) {
    heroSub = t("Nothing logged this month yet — add a record to get started!");
    heroIcon = "edit";
  } else if (netCur >= 0) {
    heroSub = t("You're up {amount} so far — nice going!", { amount: `<b class="insight-good">${money(netCur)}</b>` });
    heroIcon = "up";
  } else {
    heroSub = t("You've spent {amount} more than you earned this month.", { amount: `<b class="insight-warn">${money(-netCur)}</b>` });
    heroIcon = "down";
  }
  cards.push(`<div class="insight-hero">
    <div class="insight-hero-emoji">${icon(heroIcon)}</div>
    <div>
      <div class="insight-hero-title">${t("Your {month} so far", { month: escapeHtml(monthName) })}</div>
      <div class="insight-hero-sub">${heroSub}</div>
    </div>
  </div>`);

  // Nothing more to show if the month is empty
  if (curExpense === 0 && curRevenue === 0) {
    els.insightsContent.innerHTML = cards.join("");
    return;
  }

  // 2. Overview tiles
  const projLine = (dayOfMonth < daysInMonth && curExpense > 0)
    ? `<div class="insight-line muted small">${icon("up", "icon-sm")} ${t("On track to spend about {projected} by month-end (≈ {daily}/day).", { projected: `<b>${money(projected)}</b>`, daily: money(dailyAvg) })}</div>`
    : "";
  cards.push(`<div class="insight-card">
    <div class="insight-tiles">
      <div class="insight-tile"><span class="insight-tile-label">${icon("down", "icon-sm")} ${t("Spent")}</span><span class="insight-tile-value insight-warn">${money(curExpense)}</span></div>
      <div class="insight-tile"><span class="insight-tile-label">${icon("up", "icon-sm")} ${t("Earned")}</span><span class="insight-tile-value insight-good">${money(curRevenue)}</span></div>
      <div class="insight-tile"><span class="insight-tile-label">${icon("gem", "icon-sm")} ${t("Net")}</span><span class="insight-tile-value ${netCur >= 0 ? 'insight-good' : 'insight-warn'}">${money(netCur)}</span></div>
    </div>
    ${projLine}
  </div>`);

  // 3. vs Last month — compact chips
  if (prevExpense > 0 || prevRevenue > 0) {
    const chip = (label, change, higherIsBad) => {
      const flat = Math.abs(change) < 0.05;
      const up = change > 0;
      const arrow = flat ? "→" : up ? "↑" : "↓";
      const cls = flat ? "" : (up !== higherIsBad ? "insight-good" : "insight-warn");
      const word = flat ? t("about the same") : t(up ? "{pct}% more" : "{pct}% less", { pct: Math.abs(change).toFixed(0) });
      return `<div class="insight-chip ${cls}"><span class="insight-chip-arrow">${arrow}</span> ${label} ${word}</div>`;
    };
    const expChange = prevExpense > 0 ? ((curExpense - prevExpense) / prevExpense * 100) : 0;
    const revChange = prevRevenue > 0 ? ((curRevenue - prevRevenue) / prevRevenue * 100) : 0;
    cards.push(`<div class="insight-card">
      <h4>${icon("up", "icon-sm")} ${t("Compared to last month")}</h4>
      <div class="insight-chips">
        ${chip(t("spending"), expChange, true)}
        ${chip(t("income"), revChange, false)}
      </div>
    </div>`);
  }

  // 4. Where your money went — bars
  if (catSpend.size > 0) {
    const sorted = [...catSpend.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const maxAmount = sorted[0][1] || 1;
    const bars = sorted.map(([name, amount]) => {
      const pctTotal = curExpense > 0 ? Math.round(amount / curExpense * 100) : 0;
      const barW = Math.round(amount / maxAmount * 100);
      return `<div class="insight-bar-row">
        <div class="insight-bar-head"><span>${escapeHtml(name)}</span><span class="muted">${money(amount)} · ${pctTotal}%</span></div>
        <div class="insight-bar-track"><div class="insight-bar-fill" style="width:${barW}%"></div></div>
      </div>`;
    }).join("");
    cards.push(`<div class="insight-card">
      <h4>${icon("trophy", "icon-sm")} ${t("Where your money went")}</h4>
      <div class="insight-bars">${bars}</div>
    </div>`);
  }

  // 5. Budgets to watch — progress rows
  const budgetAlerts = [];
  const thisMonthRef = new Date(now.getFullYear(), now.getMonth(), 1);
  for (const cat of categories) {
    if ((cat.budgetPeriod || "month") !== "month") continue;
    const budgetAmount = effectiveBudgetFor(cat, "month", thisMonthRef);
    if (!budgetAmount || budgetAmount <= 0) continue;
    const catTxs = curMonthTxs.filter((t) => t.categoryId === cat.id);
    const spent = budgetUsed(
      catTxs.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0),
      catTxs.filter((t) => t.type !== "expense").reduce((s, t) => s + t.amount, 0)
    );
    const pct = (spent / budgetAmount) * 100;
    if (pct >= 80) budgetAlerts.push({ name: cat.name, spent, budget: budgetAmount, pct });
  }
  if (budgetAlerts.length > 0) {
    const rows = budgetAlerts.map((a) => {
      const over = a.pct > 100;
      const badge = over ? `${icon("warn", "icon-sm")} ${t("Over by {amount}", { amount: money(a.spent - a.budget) })}` : a.pct >= 100 ? `${icon("check", "icon-sm")} ${t("Fully used")}` : `${icon("zap", "icon-sm")} ${a.pct.toFixed(0)}%`;
      return `<div class="insight-bar-row">
        <div class="insight-bar-head"><span>${escapeHtml(a.name)}</span><span class="${over ? 'insight-warn' : 'insight-highlight'}">${badge}</span></div>
        <div class="insight-bar-track"><div class="insight-bar-fill ${over ? 'over' : ''}" style="width:${Math.min(100, a.pct)}%"></div></div>
      </div>`;
    }).join("");
    cards.push(`<div class="insight-card">
      <h4>${icon("warn", "icon-sm")} ${t("Budgets to watch")}</h4>
      <div class="insight-bars">${rows}</div>
    </div>`);
  }

  // 6. Habit — one friendly line
  const weekday = { total: 0, count: 0 };
  const weekend = { total: 0, count: 0 };
  for (const tx of curMonthTxs) {
    if (tx.type !== "expense") continue;
    const day = new Date(tx.dateISO).getDay();
    const bucket = (day === 0 || day === 6) ? weekend : weekday;
    bucket.total += tx.amount;
    bucket.count++;
  }
  if (weekday.count > 0 && weekend.count > 0) {
    const wdAvg = weekday.total / weekday.count;
    const weAvg = weekend.total / weekend.count;
    const moreWeekend = weAvg > wdAvg;
    cards.push(`<div class="insight-card">
      <h4>${icon("calendar", "icon-sm")} ${t("Your habit")}</h4>
      <div class="insight-line">${t("You spend more on {days} — about {avg} per transaction vs {other}.", { days: `<strong>${t(moreWeekend ? "weekends" : "weekdays")}</strong>`, avg: `<b class="insight-highlight">${money(moreWeekend ? weAvg : wdAvg)}</b>`, other: money(moreWeekend ? wdAvg : weAvg) })}</div>
    </div>`);
  }

  els.insightsContent.innerHTML = cards.join("");
}

/* ─── Receipt OCR Scan ─── */
let receiptStream = null;
let cameraStart = 0; // tells a camera that is still starting from the one wanted now
let TesseractWorker = null;
let receiptExtractedAmount = null;
let receiptExtractedText = "";

async function ensureTesseract() {
  if (TesseractWorker) return TesseractWorker;
  if (els.receiptStatus) els.receiptStatus.textContent = t("Loading OCR engine…");

  // Load Tesseract.js via script tag if not already loaded
  if (!globalThis.Tesseract) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
      script.onload = resolve;
      script.onerror = () => reject(new Error("Failed to load Tesseract.js"));
      document.head.appendChild(script);
    });
  }

  const worker = await globalThis.Tesseract.createWorker("eng");
  TesseractWorker = worker;
  if (els.receiptStatus) els.receiptStatus.textContent = "";
  return worker;
}

function stopReceiptCamera() {
  cameraStart++;
  receiptStream?.getTracks().forEach((track) => track.stop());
  receiptStream = null;
  if (els.receiptVideo) els.receiptVideo.hidden = true;
  if (els.receiptCaptureBtn) els.receiptCaptureBtn.hidden = true;
}

function openReceiptModal() {
  if (els.receiptModal) els.receiptModal.hidden = false;
  if (els.receiptResult) els.receiptResult.hidden = true;
  if (els.receiptPreview) els.receiptPreview.hidden = true;
  if (els.receiptStatus) els.receiptStatus.textContent = "";
  receiptExtractedAmount = null;
  receiptExtractedText = "";
}

function closeReceiptModal() {
  stopReceiptCamera();
  if (els.receiptModal) els.receiptModal.hidden = true;
  if (els.receiptResult) els.receiptResult.hidden = true;
  if (els.receiptPreview) els.receiptPreview.hidden = true;
}

async function startReceiptCamera() {
  stopReceiptCamera();
  const start = cameraStart;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
    });
    // The dialog was closed, or the button tapped again, while the camera started.
    if (start !== cameraStart) return stream.getTracks().forEach((track) => track.stop());
    receiptStream = stream;
    els.receiptVideo.srcObject = receiptStream;
    els.receiptVideo.hidden = false;
    els.receiptCaptureBtn.hidden = false;
    if (els.receiptStatus) els.receiptStatus.textContent = t("Point camera at receipt and tap Capture.");
  } catch {
    if (start === cameraStart && els.receiptStatus) els.receiptStatus.textContent = t("Camera not available. Try uploading an image instead.");
  }
}

function captureFromVideo() {
  const video = els.receiptVideo;
  const canvas = els.receiptCanvas;
  if (!video || !canvas) return null;
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0);
  stopReceiptCamera();
  return canvas;
}

async function processReceiptImage(imageSource) {
  if (els.receiptStatus) els.receiptStatus.textContent = t("Analyzing receipt…");
  if (els.receiptResult) els.receiptResult.hidden = true;

  try {
    const worker = await ensureTesseract();
    const { data } = await worker.recognize(imageSource);
    const fullText = data.text || "";

    // Extract amounts — look for currency patterns
    const amountRegex = /(?:RM|MYR|USD|\$|€|£|¥)?\s*(\d{1,}[.,]\d{2})\b/gi;
    const amounts = [];
    let match;
    while ((match = amountRegex.exec(fullText)) !== null) {
      const val = parseFloat(match[1].replace(",", "."));
      if (val > 0 && val < 1000000) amounts.push(val);
    }

    // Also try plain number patterns like "12.50" on their own lines
    if (amounts.length === 0) {
      const lineAmounts = fullText.split("\n").map((l) => l.trim()).filter((l) => /^\d+[.,]\d{2}$/.test(l));
      for (const la of lineAmounts) {
        const val = parseFloat(la.replace(",", "."));
        if (val > 0) amounts.push(val);
      }
    }

    // Pick the largest amount as "total"
    const bestAmount = amounts.length > 0 ? Math.max(...amounts) : null;
    receiptExtractedAmount = bestAmount;

    // Clean the text for note — take first meaningful non-number line
    const lines = fullText.split("\n").map((l) => l.trim()).filter((l) => l.length > 2);
    const noteLines = lines.filter((l) => !/^\d+[.,]\d{2}$/.test(l)).slice(0, 3);
    receiptExtractedText = noteLines.join(" ").substring(0, 80);

    if (els.receiptAmountResult) els.receiptAmountResult.textContent = bestAmount != null ? money(bestAmount) : t("Not detected");
    if (els.receiptTextResult) els.receiptTextResult.textContent = receiptExtractedText || t("Not detected");
    if (els.receiptResult) els.receiptResult.hidden = false;
    if (els.receiptStatus) els.receiptStatus.textContent = t("Done! Review the extracted data below.");
  } catch (err) {
    if (els.receiptStatus) els.receiptStatus.textContent = t("OCR failed: {message}", { message: err.message || t("Unknown error") });
  }
}

function applyReceiptToForm() {
  if (receiptExtractedAmount != null) {
    if (els.txAmount._bankPrefill) els.txAmount._bankPrefill(receiptExtractedAmount);
    else els.txAmount.value = String(receiptExtractedAmount);
  }
  if (receiptExtractedText) {
    els.txNote.value = receiptExtractedText;
    updateAutoCategorySuggestion();
  }
  closeReceiptModal();
}

/* ─── Dashboard ─── */
function renderDashboard() {
  const now = new Date();
  const thisMonth = currentMonthValue(now);
  const monthTxs = transactions.filter((t) => t.dateISO && t.dateISO.substring(0, 7) === thisMonth);

  let expense = 0, revenue = 0;
  for (const tx of monthTxs) {
    if (tx.type === "expense") expense += tx.amount;
    else revenue += tx.amount;
  }

  const dashExpense = document.getElementById("dashExpense");
  const dashRevenue = document.getElementById("dashRevenue");
  const dashNet = document.getElementById("dashNet");
  const dashCount = document.getElementById("dashCount");

  if (dashExpense) dashExpense.textContent = money(expense);
  if (dashRevenue) dashRevenue.textContent = money(revenue);
  if (dashNet) {
    const net = revenue - expense;
    dashNet.textContent = money(net);
    dashNet.style.color = net >= 0 ? "var(--success)" : "var(--danger)";
  }
  if (dashCount) dashCount.textContent = String(transactions.length);

  // Salary allocation: this month's income − monthly category budgets
  const thisMonthRef = new Date(now.getFullYear(), now.getMonth(), 1);
  const budgetedMonthly = categories.reduce((sum, c) => {
    if ((c.budgetPeriod || "month") !== "month") return sum;
    const amt = effectiveBudgetFor(c, "month", thisMonthRef);
    return amt > 0 ? sum + amt : sum;
  }, 0);
  const remaining = revenue - budgetedMonthly;
  const allocIncome = document.getElementById("allocIncome");
  const allocBudgeted = document.getElementById("allocBudgeted");
  const allocRemaining = document.getElementById("allocRemaining");
  const allocBar = document.getElementById("allocBar");
  const allocNote = document.getElementById("allocNote");

  if (allocIncome) allocIncome.textContent = money(revenue);
  if (allocBudgeted) allocBudgeted.textContent = money(budgetedMonthly);
  if (allocRemaining) {
    allocRemaining.textContent = money(remaining);
    allocRemaining.style.color = remaining >= 0 ? "var(--success)" : "var(--danger)";
  }
  if (allocBar) {
    const pct = revenue > 0
      ? Math.min((budgetedMonthly / revenue) * 100, 100)
      : (budgetedMonthly > 0 ? 100 : 0);
    allocBar.style.width = pct + "%";
    allocBar.classList.toggle("over", remaining < 0);
  }
  if (allocNote) {
    if (revenue <= 0) {
      allocNote.textContent = t("No income recorded this month yet.");
    } else if (remaining < 0) {
      allocNote.textContent = t("Over-allocated by {amount} — your monthly budgets exceed this month's income.", { amount: money(-remaining) });
    } else {
      const pctBudgeted = Math.round((budgetedMonthly / revenue) * 100);
      allocNote.textContent = t("{pct}% of income budgeted — {amount} still unallocated.", { pct: pctBudgeted, amount: money(remaining) });
    }
  }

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

  // Budget alerts (with run-rate forecasting for the current month)
  const dashAlerts = document.getElementById("dashBudgetAlerts");
  if (dashAlerts) {
    const monthRef = budgetMonthRefDate();
    const now = new Date();
    const isCurrentMonth =
      monthRef.getFullYear() === now.getFullYear() &&
      monthRef.getMonth() === now.getMonth();
    const dayOfMonth = now.getDate();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

    const alerts = [];
    const forecasts = [];
    for (const cat of categories) {
      const period = cat.budgetPeriod || "month";
      if (period !== "month") continue;
      const budgetAmount = effectiveBudgetFor(cat, period, monthRef);
      if (!budgetAmount || budgetAmount <= 0) continue;
      const totals = computeCategoryTotals(cat.id, period, monthRef);
      const spent = budgetUsed(totals.spent, totals.income);
      const pct = (spent / budgetAmount) * 100;

      if (pct >= 80) {
        const label = pct > 100
          ? `${icon("warn", "icon-sm")} ${t("Over by {amount}", { amount: money(spent - budgetAmount) })}`
          : pct >= 100 ? `${icon("check", "icon-sm")} ${t("Fully used")}` : `${icon("zap", "icon-sm")} ${t("{pct}% used", { pct: Math.round(pct) })}`;
        alerts.push(`<div class="dash-alert-item">${escapeHtml(cat.name)}: ${money(spent)} / ${money(budgetAmount)} — ${label}</div>`);

        // Browser notification (deduped per category + month + threshold)
        const monthKey = currentMonthValue(monthRef);
        if (pct > 100) {
          notifyBudget(t("Budget exceeded"), t("{name}: {spent} / {budget} — over by {over}", { name: cat.name, spent: money(spent), budget: money(budgetAmount), over: money(spent - budgetAmount) }), `${cat.id}:${monthKey}:over`);
        } else {
          notifyBudget(t("Budget warning"), t("{name}: {pct}% of budget used ({spent} / {budget})", { name: cat.name, pct: Math.round(pct), spent: money(spent), budget: money(budgetAmount) }), `${cat.id}:${monthKey}:80`);
        }
      }

      // Forecast: project month-end spend from the current daily run-rate.
      if (isCurrentMonth && dayOfMonth > 0 && spent > 0 && pct < 100) {
        const dailyRate = spent / dayOfMonth;
        const projected = dailyRate * daysInMonth;
        if (projected > budgetAmount) {
          const crossDay = Math.ceil(budgetAmount / dailyRate);
          const dayText = crossDay <= daysInMonth ? t("around day {day}", { day: crossDay }) : t("after month-end");
          forecasts.push(
            `<div class="dash-alert-item dash-forecast-item">${icon("activity", "icon-sm")} ${t("{name}: at this rate you'll spend ~{projected} (budget {budget}) — likely exceed {when}.", { name: escapeHtml(cat.name), projected: money(projected), budget: money(budgetAmount), when: dayText })}</div>`
          );
        }
      }
    }

    const html = [...alerts, ...forecasts];
    dashAlerts.innerHTML = html.length > 0 ? html.join("") : `<div class="muted small">${icon("check", "icon-sm")} ${t("All budgets are on track.")}</div>`;
  }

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

  const now = new Date();
  const thisMonth = currentMonthValue(now);
  const lastMonth = currentMonthValue(new Date(now.getFullYear(), now.getMonth() - 1, 1));

  const agg = (month) => {
    let expense = 0, income = 0;
    const byCat = {};
    for (const t of transactions) {
      if (!t.dateISO || t.dateISO.substring(0, 7) !== month) continue;
      if (t.type === "expense") {
        expense += t.amount;
        byCat[t.categoryId] = (byCat[t.categoryId] || 0) + t.amount;
      } else {
        income += t.amount;
      }
    }
    for (const id of Object.keys(byCat)) byCat[id] = roundMoney(byCat[id]);
    return { expense: roundMoney(expense), income: roundMoney(income), byCat };
  };

  const cur = agg(thisMonth);
  const prev = agg(lastMonth);

  if (!cur.expense && !cur.income && !prev.expense && !prev.income) {
    summary.innerHTML = `<div class="muted small">${t("Not enough data to compare yet.")}</div>`;
    if (catsEl) catsEl.innerHTML = "";
    return;
  }

  // higherIsBad: for expense, an increase is "bad" (red); for income it's "good" (green)
  const deltaRow = (label, curVal, prevVal, higherIsBad) => {
    const diff = curVal - prevVal;
    const pct = prevVal > 0 ? Math.round((diff / prevVal) * 100) : (curVal > 0 ? 100 : 0);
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

  summary.innerHTML =
    deltaRow(t("Expense"), cur.expense, prev.expense, true) +
    deltaRow(t("Income"), cur.income, prev.income, false);

  // Biggest per-category expense changes
  const catIds = new Set([...Object.keys(cur.byCat), ...Object.keys(prev.byCat)]);
  const changes = [];
  for (const id of catIds) {
    const c = cur.byCat[id] || 0;
    const p = prev.byCat[id] || 0;
    const diff = c - p;
    if (diff === 0) continue;
    const cat = categories.find((x) => x.id === id);
    changes.push({ name: cat ? cat.name : t("Uncategorized"), p, diff });
  }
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
        const pct = x.p > 0 ? ` (${sign}${Math.round((x.diff / x.p) * 100)}%)` : "";
        return `<div class="mom-cat-row">
          <span>${escapeHtml(x.name)}</span>
          <span class="mom-delta ${cls}">${arrow} ${sign}${money(x.diff)}${pct}</span>
        </div>`;
      }).join("");
    }
  }
}

/* ─── Category Trends Chart ─── */
/* Series are built from the signed-in user's own categories — nothing is
   hardcoded. Every category the user owns can be toggled on the chart, and the
   selection is remembered locally. */
const TREND_SELECTION_KEY = "accountBook.trendCategories";
const TREND_UNCATEGORIZED = "__uncategorized__";
const TREND_MAX_DEFAULT = 5;
let trendSelectedCatIds = null;

function loadTrendSelection() {
  if (trendSelectedCatIds) return trendSelectedCatIds;
  try {
    const raw = localStorage.getItem(TREND_SELECTION_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    trendSelectedCatIds = Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : null;
  } catch {
    trendSelectedCatIds = null;
  }
  return trendSelectedCatIds;
}

function saveTrendSelection(ids) {
  trendSelectedCatIds = ids;
  try {
    localStorage.setItem(TREND_SELECTION_KEY, JSON.stringify(ids));
  } catch {
    /* storage unavailable — selection stays in memory only */
  }
}

function trendMonths() {
  const now = new Date();
  const months = [];
  for (let i = 5; i >= 0; i--) {
    months.push(currentMonthValue(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  }
  return months;
}

/* The user's categories, ordered by spending in the window. Expenses whose
   category was deleted are grouped under "Uncategorized" instead of dropped. */
function trendCategoryOptions(months) {
  const known = new Set(categories.map((c) => c.id));
  const totals = new Map();
  for (const tx of transactions) {
    if (tx.type !== "expense") continue;
    const m = tx.dateISO ? tx.dateISO.substring(0, 7) : "";
    if (!months.includes(m)) continue;
    const key = known.has(tx.categoryId) ? tx.categoryId : TREND_UNCATEGORIZED;
    totals.set(key, (totals.get(key) || 0) + tx.amount);
  }

  const options = categories.map((c) => ({ id: c.id, name: c.name, total: totals.get(c.id) || 0 }));
  if (totals.has(TREND_UNCATEGORIZED)) {
    options.push({ id: TREND_UNCATEGORIZED, name: t("Uncategorized"), total: totals.get(TREND_UNCATEGORIZED) });
  }
  options.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return options;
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
  const spent = options.filter((o) => o.total > 0);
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
      <span class="trend-chip-amount">${money(o.total)}</span>
    </button>`;
  }).join("");
}

async function renderTrendChart() {
  if (document.body.dataset.view !== "dashboard") return; // drawn when Dashboard opens
  const canvas = document.getElementById("trendChart");
  const msgEl = document.getElementById("trendChartMessage");
  if (!canvas) return;

  const showMessage = (text) => {
    if (msgEl) { msgEl.textContent = text; msgEl.hidden = false; }
    canvas.style.visibility = "hidden";
    if (window._trendChart) { window._trendChart.destroy(); window._trendChart = null; }
  };

  const months = trendMonths();
  const options = trendCategoryOptions(months);

  if (!options.length) {
    renderTrendCategoryPicker(options, []);
    showMessage(t("Add a category to see trends."));
    return;
  }
  if (!options.some((o) => o.total > 0)) {
    renderTrendCategoryPicker(options, []);
    showMessage(t("No expenses in the last 6 months."));
    return;
  }

  const selected = resolveTrendSelection(options);
  renderTrendCategoryPicker(options, selected);

  if (!selected.length) {
    showMessage(t("Select at least one category to see its trend."));
    return;
  }

  try {
    const Chart = await ensureChartJs();
    const known = new Set(categories.map((c) => c.id));
    const nameById = new Map(options.map((o) => [o.id, o.name]));

    const datasets = selected.map((catId) => {
      const data = months.map((m) => transactions.reduce((sum, t) => {
        if (t.type !== "expense" || !t.dateISO || t.dateISO.substring(0, 7) !== m) return sum;
        const key = known.has(t.categoryId) ? t.categoryId : TREND_UNCATEGORIZED;
        return key === catId ? sum + t.amount : sum;
      }, 0));
      const color = categoryColor(catId);
      return {
        label: nameById.get(catId) || t("(Unknown)"),
        data,
        borderColor: color,
        backgroundColor: color,
        fill: false,
        tension: 0.3,
      };
    });

    if (window._trendChart) window._trendChart.destroy();
    window._trendChart = new Chart(canvas, {
      type: "line",
      data: { labels: months, datasets },
      options: {
        responsive: true,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: {
          y: { beginAtZero: true, ticks: { font: { size: 10 } } },
          x: { ticks: { font: { size: 10 } } },
        },
      },
    });

    if (msgEl) msgEl.hidden = true;
    canvas.style.visibility = "visible";
  } catch (err) {
    showMessage(t("Chart unavailable."));
  }
}

function toggleTrendCategory(catId) {
  const months = trendMonths();
  const options = trendCategoryOptions(months);
  const current = resolveTrendSelection(options);
  const next = current.includes(catId) ? current.filter((id) => id !== catId) : [...current, catId];
  saveTrendSelection(next);
  renderTrendChart();
}

/* ─── Quick Templates ─── */
/* ─── Quick Templates → extracted to js/features/templates.js (createTemplates) ─── */

/* ─── Cashflow Chart (income vs expense, last 6 months) ─── */
async function renderCashflowChart() {
  if (document.body.dataset.view !== "dashboard") return; // drawn when Dashboard opens
  const canvas = document.getElementById("cashflowChart");
  const msgEl = document.getElementById("cashflowChartMessage");
  if (!canvas) return;

  if (transactions.length === 0) {
    if (msgEl) { msgEl.textContent = t("No data yet."); msgEl.hidden = false; }
    canvas.style.visibility = "hidden";
    return;
  }

  try {
    const Chart = await ensureChartJs();
    const now = new Date();
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push(currentMonthValue(d));
    }

    const income = months.map((m) =>
      transactions.filter((t) => t.type === "revenue" && t.dateISO && t.dateISO.substring(0, 7) === m)
        .reduce((s, t) => s + t.amount, 0));
    const expense = months.map((m) =>
      transactions.filter((t) => t.type === "expense" && t.dateISO && t.dateISO.substring(0, 7) === m)
        .reduce((s, t) => s + t.amount, 0));

    if (window._cashflowChart) window._cashflowChart.destroy();
    window._cashflowChart = new Chart(canvas, {
      type: "bar",
      data: {
        labels: months,
        datasets: [
          { label: t("Income"), data: income, backgroundColor: "#22c55eaa", borderColor: "#22c55e", borderWidth: 1 },
          { label: t("Expense"), data: expense, backgroundColor: "#e54360aa", borderColor: "#e54360", borderWidth: 1 },
        ],
      },
      options: {
        responsive: true,
        plugins: { legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
        scales: {
          y: { beginAtZero: true, ticks: { font: { size: 10 } } },
          x: { ticks: { font: { size: 10 } } },
        },
      },
    });

    if (msgEl) msgEl.hidden = true;
    canvas.style.visibility = "visible";
  } catch (err) {
    if (msgEl) { msgEl.textContent = t("Chart unavailable."); msgEl.hidden = false; }
  }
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
  let expense = 0, income = 0;
  for (const t of dayTxs) {
    if (t.type === "expense") expense += t.amount;
    else income += t.amount;
  }

  if (title) title.innerHTML = `${icon("calendar")} ${escapeHtml(dateISO)}`;
  if (summary) {
    summary.innerHTML = `
      <span class="day-detail-stat"><span class="muted small">${t("Expense")}</span><b class="mom-delta expense">${money(expense)}</b></span>
      <span class="day-detail-stat"><span class="muted small">${t("Income")}</span><b class="mom-delta revenue">${money(income)}</b></span>
      <span class="day-detail-stat"><span class="muted small">${t("Net")}</span><b>${money(income - expense)}</b></span>`;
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
function notifyBudget(title, body, key) {
  if (!budgetAlertsEnabled) return;
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  if (_notifiedBudgets.has(key)) return;
  _notifiedBudgets.add(key);
  // An iPhone home-screen app can only show notifications through its service
  // worker (new Notification() isn't supported there); browsers without a
  // worker fall back to the page API.
  const options = { body, tag: key, icon: "./icons/icon-192.png" };
  const fallback = () => { try { new Notification(title, options); } catch { /* unsupported */ } };
  const worker = navigator.serviceWorker && navigator.serviceWorker.getRegistration
    ? navigator.serviceWorker.getRegistration()
    : Promise.resolve(null);
  worker
    .then((reg) => (reg && typeof reg.showNotification === "function" ? reg.showNotification(title, options) : fallback()))
    .catch(fallback);
}

async function toggleBudgetAlerts() {
  if (typeof Notification === "undefined") {
    if (els.budgetAlertsStatus) els.budgetAlertsStatus.textContent = t("Notifications not supported on this device.");
    return;
  }
  if (!budgetAlertsEnabled) {
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      budgetAlertsEnabled = true;
      localStorage.setItem("accountBook.budgetAlerts", "on");
    } else {
      if (els.budgetAlertsStatus) els.budgetAlertsStatus.textContent = t("Permission denied. Enable notifications in your browser settings.");
      return;
    }
  } else {
    budgetAlertsEnabled = false;
    localStorage.setItem("accountBook.budgetAlerts", "off");
  }
  updateBudgetAlertsUi();
}

function updateBudgetAlertsUi() {
  if (els.toggleBudgetAlertsBtn) {
    els.toggleBudgetAlertsBtn.textContent = budgetAlertsEnabled ? t("Disable Budget Alerts") : t("Enable Budget Alerts");
  }
  if (els.budgetAlertsStatus) {
    els.budgetAlertsStatus.textContent = budgetAlertsEnabled ? t("On — you'll be alerted at 80% and over budget.") : t("Off");
  }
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
function exportDataAsJson() {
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

  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `accountbook-backup-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function importDataFromJson(file) {
  const statusEl = document.getElementById("importStatus");
  if (!file) return;
  const setStatus = (iconName, message) => {
    if (statusEl) statusEl.innerHTML = `${icon(iconName, "icon-sm")} ${escapeHtml(message)}`;
  };

  try {
    if (statusEl) statusEl.textContent = t("Reading file…");
    const cols = userCollections(uid);
    const parsed = parseBackup(JSON.parse(await file.text()), {
      today: todayISO(),
      newId: () => doc(cols.transactions).id,
    });
    if (!parsed) {
      setStatus("x-circle", t("Invalid backup file format."));
      return;
    }
    if (statusEl) statusEl.textContent = "";
    const ok = await showConfirmToast(t("Restore this backup? Its records replace the same records in your account; nothing else is deleted."), { confirmLabel: t("Restore"), danger: false });
    if (!ok) return;
    if (statusEl) statusEl.textContent = t("Importing…");

    // Records keep their ids from the file, so they link to their categories
    // again and a second import overwrites instead of duplicating. `merge`
    // keeps fields the file doesn't carry (such as a record's photo count).
    // Up to 450 writes per batch (Firestore allows 500).
    const groups = [
      [cols.categories, parsed.categories],
      [cols.transactions, parsed.transactions],
      [cols.savingsGoals, parsed.savingsGoals],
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
      writes.set(ref, data, { merge: true });
      if (++pending === 450) {
        commits.push(writes.commit());
        writes = batch();
        pending = 0;
      }
    };
    for (const [col, records] of groups) {
      for (const r of records) put(doc(col, r.id), { ...r.data, createdAt: r.createdAt || serverTimestamp() });
    }
    if (parsed.currencySymbol != null) put(doc(cols.settings, "preferences"), { currencySymbol: parsed.currencySymbol });
    if (pending) commits.push(writes.commit());

    let message = t("Imported {categories} categories, {transactions} transactions, {goals} goals, {recurring} recurring rules, {debts} debts, {subscriptions} subscriptions.", {
      categories: parsed.categories.length,
      transactions: parsed.transactions.length,
      goals: parsed.savingsGoals.length,
      recurring: parsed.recurringRules.length,
      debts: parsed.debts.length,
      subscriptions: parsed.subscriptions.length,
    });
    if (parsed.skipped) message += " " + t("Skipped {n} invalid entries.", { n: parsed.skipped });
    // The app already shows the imported data (local copy); offline, the
    // commits complete once the connection is back.
    setStatus("check", message);
    Promise.all(commits).catch((err) => setStatus("x-circle", t("Import failed: {message}", { message: friendlyDbError(err) })));
  } catch (err) {
    setStatus("x-circle", t("Import failed: {message}", { message: err?.message || t("Unknown error") }));
  }
}

/* ─── PDF Report ─── */
async function generatePdfReport() {
  const monthInput = document.getElementById("pdfReportMonth");
  if (!monthInput || !monthInput.value) return;
  const month = monthInput.value; // "YYYY-MM"

  const monthTxs = transactions.filter((t) => t.dateISO && t.dateISO.substring(0, 7) === month);
  if (monthTxs.length === 0) {
    setAppError(t("No transactions found for {month}", { month }));
    return;
  }

  let totalExp = 0, totalRev = 0;
  for (const tx of monthTxs) {
    if (tx.type === "expense") totalExp += tx.amount;
    else totalRev += tx.amount;
  }

  // Generate printable HTML
  const rows = monthTxs.map((tx) =>
    `<tr><td>${escapeHtml(tx.dateISO)}</td><td>${escapeHtml(categoryLabel(tx))}</td><td>${tx.type === "expense" ? t("Expense") : t("Revenue")}</td><td style="text-align:right">${money(tx.amount)}</td><td>${escapeHtml(tx.note || "")}</td></tr>`
  ).join("");

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${t("Report {month}", { month })}</title>
<style>
body{font-family:Arial,sans-serif;margin:40px;color:#2d2640;}
h1{font-size:22px;margin-bottom:4px;}
.sub{color:#666;font-size:13px;margin-bottom:20px;}
table{width:100%;border-collapse:collapse;font-size:13px;}
th,td{border:1px solid #ddd;padding:8px 10px;text-align:left;}
th{background:#f4f1fb;font-weight:700;}
.summary{margin-bottom:20px;display:flex;gap:30px;}
.summary div{font-size:14px;}
.summary strong{font-size:18px;}
@media print{body{margin:20px;}}
</style></head><body>
<h1>💰 ${t("Account Book — Monthly Report")}</h1>
<div class="sub">${month}</div>
<div class="summary">
<div>${t("Expense")}: <strong style="color:#e54360">${money(totalExp)}</strong></div>
<div>${t("Revenue")}: <strong style="color:#22c55e">${money(totalRev)}</strong></div>
<div>${t("Net")}: <strong>${money(totalRev - totalExp)}</strong></div>
</div>
<table><thead><tr><th>${t("Date")}</th><th>${t("Category")}</th><th>${t("Type")}</th><th>${t("Amount")}</th><th>${t("Note")}</th></tr></thead><tbody>${rows}</tbody></table>
<div style="margin-top:20px;color:#999;font-size:11px;">${t("Generated on {date}", { date: new Date().toLocaleString(locale()) })}</div>
</body></html>`;

  const printWin = window.open("", "_blank");
  if (printWin) {
    printWin.document.write(html);
    printWin.document.close();
    setTimeout(() => printWin.print(), 500);
  }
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
    setTimeout(() => { sidebarOverlay.hidden = true; }, 300);
  }

  function switchView(viewName) {
    clearConfirmToast(); // a prompt belongs to the screen that asked
    recurring.showRunStatus("");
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

    // Auto-generate insights when navigating to that view
    if (viewName === "insights") {
      generateInsights();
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
  syncFabLayout();
  document.addEventListener("keydown", (e) => {
    // Not from behind an open dialog or prompt.
    if (answerConfirm || document.querySelector(".edit-modal-overlay:not([hidden]), .receipt-lightbox:not([hidden])")) return;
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
    setAppError("");
    els.signOutBtn.disabled = true;
    try {
      await signOutUser();
    } catch (e) {
      setAppError(friendlyDbError(e));
      els.signOutBtn.disabled = false;
    }
  });

  els.signUpBtn.addEventListener("click", async () => {
    setAuthError("");
    const email = normalizeText(els.authEmail.value);
    const password = String(els.authPassword.value || "");
    if (!email || !password) {
      setAuthError(t("Please enter email and password."));
      return;
    }
    await withAuthButtonsDisabled(async () => {
      try {
        await signUpWithEmailPassword(email, password);
      } catch (e) {
        setAuthError(friendlyAuthError(e));
      }
    });
  });

  els.signInBtn.addEventListener("click", async () => {
    setAuthError("");
    const email = normalizeText(els.authEmail.value);
    const password = String(els.authPassword.value || "");
    if (!email || !password) {
      setAuthError(t("Please enter email and password."));
      return;
    }
    await withAuthButtonsDisabled(async () => {
      try {
        await signInWithEmailPassword(email, password);
      } catch (e) {
        setAuthError(friendlyAuthError(e));
      }
    });
  });

  els.googleBtn.addEventListener("click", async () => {
    setAuthError("");
    await withAuthButtonsDisabled(async () => {
      try {
        await signInWithGoogle();
      } catch (e) {
        setAuthError(friendlyAuthError(e));
      }
    });
  });

  els.categoryForm.addEventListener("submit", (e) => {
    e.preventDefault();
    setAppError("");
    if (editingCategoryId) updateCategory();
    else addCategory();
  });

  /* Track scrolling so we don't fire button clicks during scroll */
  let _catScrolling = false;
  els.categoryTbody.addEventListener("touchstart", () => { _catScrolling = false; }, { passive: true });
  els.categoryTbody.addEventListener("touchmove", () => { _catScrolling = true; }, { passive: true });

  els.categoryTbody.addEventListener("click", (e) => {
    if (_catScrolling) { _catScrolling = false; return; }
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
    setAppError("");
    showFormError("");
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
      setAppError("");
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

  // Duplicate detection on form input changes
  const dupFields = [els.txCategory, els.txType, els.txAmount, els.txDate];
  for (const field of dupFields) {
    if (field) field.addEventListener("change", checkDuplicate);
  }
  if (els.txAmount) els.txAmount.addEventListener("input", debounce(checkDuplicate, 300));

  // Auto-categorization on note input
  if (els.txNote) {
    els.txNote.addEventListener("input", debounce(updateAutoCategorySuggestion, 300));
  }

  // Receipt scan
  if (els.scanReceiptBtn) {
    els.scanReceiptBtn.addEventListener("click", openReceiptModal);
  }
  if (els.closeReceiptModal) {
    els.closeReceiptModal.addEventListener("click", closeReceiptModal);
  }
  if (els.receiptModal) {
    els.receiptModal.addEventListener("click", (e) => {
      if (e.target === els.receiptModal) closeReceiptModal();
    });
  }
  if (els.receiptCameraBtn) {
    els.receiptCameraBtn.addEventListener("click", startReceiptCamera);
  }
  if (els.receiptFileInput) {
    els.receiptFileInput.addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      if (els.receiptPreview) {
        els.receiptPreview.src = url;
        els.receiptPreview.hidden = false;
      }
      stopReceiptCamera();
      await processReceiptImage(file);
      els.receiptFileInput.value = "";
    });
  }
  if (els.receiptCaptureBtn) {
    els.receiptCaptureBtn.addEventListener("click", async () => {
      const canvas = captureFromVideo();
      if (!canvas) return;
      if (els.receiptPreview) {
        els.receiptPreview.src = canvas.toDataURL("image/png");
        els.receiptPreview.hidden = false;
      }
      await processReceiptImage(canvas);
    });
  }
  if (els.receiptApplyBtn) {
    els.receiptApplyBtn.addEventListener("click", applyReceiptToForm);
  }
  if (els.receiptRetryBtn) {
    els.receiptRetryBtn.addEventListener("click", () => {
      if (els.receiptResult) els.receiptResult.hidden = true;
      if (els.receiptPreview) els.receiptPreview.hidden = true;
      if (els.receiptStatus) els.receiptStatus.textContent = "";
    });
  }

  // Insights
  if (els.refreshInsightsBtn) {
    els.refreshInsightsBtn.addEventListener("click", generateInsights);
  }

  // Quick-fill Today button
  if (els.todayBtn) {
    els.todayBtn.addEventListener("click", () => {
      els.txDate.value = todayISO();
    });
  }

  // Export CSV
  if (els.exportCsvBtn) {
    els.exportCsvBtn.addEventListener("click", () => {
      const data = listedTransactions();
      if (data.length === 0) {
        setAppError(t("No records to export."));
        return;
      }
      setAppError("");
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
      const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `account-book-${todayISO()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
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
      try { localStorage.setItem(TIP_KEY, "1"); } catch { /* storage blocked */ }
      firstRunTip.hidden = true;
    };
    let dismissed = false;
    try { dismissed = localStorage.getItem(TIP_KEY) === "1"; } catch { /* storage blocked */ }
    firstRunTip.hidden = dismissed;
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
  const targetCurrentAge = document.getElementById("targetCurrentAge");
  if (targetCurrentAge) {
    const savedAge = getCurrentAge();
    if (savedAge != null) targetCurrentAge.value = String(savedAge);
    targetCurrentAge.addEventListener("input", (e) => setCurrentAge(e.target.value));
  }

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
      addReceiptsFromViewer(e.target.files);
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

  // ── PDF Report ──
  const exportPdfBtn = document.getElementById("exportPdfBtn");
  if (exportPdfBtn) {
    exportPdfBtn.addEventListener("click", generatePdfReport);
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
  document.getElementById("closeAppError").addEventListener("click", () => setAppError(""));
  els.undoBtn.addEventListener("click", undoLastChange);
  const formDialogs = new MutationObserver(syncUndoToast);
  for (const id of FORM_DIALOGS) formDialogs.observe(document.getElementById(id), { attributes: true, attributeFilter: ["hidden"] });

  els.confirmYesBtn.addEventListener("click", () => closeConfirm(true));
  els.confirmNoBtn.addEventListener("click", clearConfirmToast);
  els.confirmBackdrop.addEventListener("click", clearConfirmToast);

  // Escape closes what is on top, one thing at a time. (While a Chinese keyboard's word
  // list is open, Escape only closes that.)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !isComposingKey(e) && !e.defaultPrevented) closeTopmost();
  });
}

function closeTopmost() {
  const open = (id) => document.getElementById(id)?.hidden === false;
  if (answerConfirm) clearConfirmToast();
  else if (open("receiptLightbox")) closeLightbox();
  else if (open("editTxModal")) closeEditModal(); // it can sit over a budget's records
  else if (open("receiptViewerModal")) closeReceiptViewer();
  else if (open("receiptModal")) closeReceiptModal();
  else if (open("dayDetailModal")) closeDayDetail();
  else if (open("budgetRecordsModal")) closeBudgetRecordsModal();
  else if (open("assistantPanel")) toggleAssistantPanel(false);
  else if (editingCategoryId) cancelCategoryEdit();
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
  ensureStatsYearOptions();
  if (uid) {
    setAuthStatus(t("Signed in: {label}", { label: authUserLabel || t("Signed in") }));
    renderAll();
    renderLists();
    generateInsights();
    renderTrendChart();
    renderCashflowChart();
  } else if (authUserLabel === "") {
    setAuthStatus(t("Signed out"));
  }
}

// Date fields start as "today" / "this month". Called again when the app
// returns to the foreground: a field still holding the previous default moves
// to the new day, while a date the user picked stays. Returns true when the
// day changed since the last call.
let filledDay = "";
let filledMonth = "";
function fillDefaultDates() {
  const day = todayISO();
  const month = currentMonthValue();
  const moveDay = (el) => { if (el && (!filledDay || el.value === filledDay)) el.value = day; };
  const moveMonth = (el) => { if (el && (!filledMonth || el.value === filledMonth)) el.value = month; };
  moveDay(els.txDate);
  moveDay(els.statsAnchorDate);
  moveMonth(els.statsMonth);
  moveMonth(els.budgetMonth);
  const changed = filledDay !== "" && filledDay !== day;
  filledDay = day;
  filledMonth = month;
  return changed;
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
  ensureStatsYearOptions();

  renderBudgetScopeLabel();
  updateCategoryBudgetHint();

  wireEvents();
  wireAssistantEvents();

  // An iPhone home-screen app is usually resumed rather than reloaded, so catch
  // up when it comes back: move stale default dates to the new day and record
  // recurring transactions that came due meanwhile.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (fillDefaultDates()) {
      renderBudgetScopeLabel();
      updateCategoryBudgetHint();
      if (uid) {
        renderAll();
        renderLists();
      }
    }
    recurring.autoRun({ force: true });
  });
  window.addEventListener("online", () => recurring.autoRun({ force: true }));

  startupStage("Firebase");
  const init = await initFirebase();
  if (!init.ok) {
    setWarning(init.reason);
    setAuthStatus(t("Firebase not configured"));
    signalAppReady();
    return;
  }

  if (init.redirectError) {
    setAuthError(friendlyAuthError(init.redirectError));
  }

  if (init.persistenceMode === "memory") {
    // In-memory persistence means auth state is lost on full page reload/redirect.
    // This commonly happens in in-app browsers or when storage/cookies are blocked.
    setAuthError(
      t("This browser is blocking storage/cookies, so sign-in may not persist. Open this site in Chrome/Safari (not an in-app browser) and try again.")
    );
  }

  setWarning("");
  setAuthStatus(t("Checking session…"));
  startupStage("sign-in check");

  watchAuth(async (user) => {
    if (!user) {
      authUserLabel = "";
      setAuthStatus(t("Signed out"));
      setSignedOutUi();
      signalAppReady();
      return;
    }

    const label = user.email || user.displayName || t("Signed in");
    authUserLabel = label;
    setAuthStatus(t("Signed in: {label}", { label }));
    await setSignedInUi(user);
  });
}

main();
