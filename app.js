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
  onDatabaseError,
  projectId,
} from "./firebase.js?v=12";

import {
  todayISO,
  currentMonthValue,
  debounce,
  parsePositiveAmount,
  normalizeText,
  clamp,
  escapeHtml,
  parseTags,
  icon,
  isShown,
  roundMoney,
  isRealDate,
  addAmountKey,
  amountKeysToCents,
  centsText,
  pastedAmountCents,
  isComposingKey,
  readSetting,
  saveSetting,
  dateFromISO,
  dateObjToISO,
  addDays,
} from "./utils.js?v=15";

import { asChoice } from "./js/choice.js?v=2";
import { cleaned } from "./js/clean.js?v=3";
import { createRecordList } from "./js/features/record-list.js?v=3";
import { createRecordsPage } from "./js/features/records-page.js?v=3";
import { createCategoryPicker } from "./js/features/category-picker.js?v=3";
import { createBudgets } from "./js/features/budgets.js?v=3";
import { createWallets } from "./js/features/wallets.js?v=3";
import { createStatistics } from "./js/features/statistics.js?v=3";
import { createOverview } from "./js/features/overview.js?v=3";
import { createReminders } from "./js/features/reminders.js?v=3";
import { createSharing } from "./js/features/sharing.js?v=3";
import { createDebts } from "./js/features/debts.js?v=15";
import { createSubscriptions } from "./js/features/subscriptions.js?v=16";
import { createGoals } from "./js/features/goals.js?v=16";
import { createTargets } from "./js/features/targets.js?v=15";
import { createTemplates } from "./js/features/templates.js?v=16";
import { createReceipts } from "./js/features/receipts.js?v=17";
import { createDraft } from "./js/features/draft.js?v=3";
import { createRecurring } from "./js/features/recurring.js?v=15";
import { createUpcoming } from "./js/features/upcoming.js?v=15";
import { createAssistant } from "./js/features/assistant.js?v=12";
import { createReport } from "./js/features/report.js?v=9";
import { periodOf } from "./js/totals.js?v=6";
import { t, initLang, getLang, setLang, setText, translateDom } from "./js/i18n.js?v=15";
import { parseBackup, missingContributions, exportRecord, cleanCurrencySymbol } from "./js/backup.js?v=11";
import { readReceipt } from "./js/receipt-text.js?v=2";
import { createFollowRecords } from "./js/follow-records.js?v=3";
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
  menuSignOutBtn: document.getElementById("menuSignOutBtn"),
  tabbar: document.getElementById("tabbar"),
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

  budgetMonth: document.getElementById("budgetMonth"),

  txForm: document.getElementById("txForm"),
  txCategory: document.getElementById("txCategory"),
  txType: document.getElementById("txType"),
  txAmount: document.getElementById("txAmount"),
  txNote: document.getElementById("txNote"),
  txTags: document.getElementById("txTags"),
  txDate: document.getElementById("txDate"),
  txSubmitBtn: document.getElementById("txSubmitBtn"),
  saveTemplateBtn: document.getElementById("saveTemplateBtn"),
  templateChipsWrap: document.getElementById("templateChipsWrap"),
  templateChips: document.getElementById("templateChips"),
  templateManageList: document.getElementById("templateManageList"),
  toggleBudgetAlertsBtn: document.getElementById("toggleBudgetAlertsBtn"),
  budgetAlertsStatus: document.getElementById("budgetAlertsStatus"),

  searchInput: document.getElementById("searchInput"),
  todayBtn: document.getElementById("todayBtn"),
  yesterdayBtn: document.getElementById("yesterdayBtn"),
  txMore: document.getElementById("txMore"),
  noteSuggestions: document.getElementById("noteSuggestions"),
  duplicateWarning: document.getElementById("duplicateWarning"),

  assistantBtn: document.getElementById("assistantBtn"),
  quickAddBtn: document.getElementById("quickAddBtn"),
  assistantPanel: document.getElementById("assistantPanel"),
  closeAssistant: document.getElementById("closeAssistant"),
  assistantChat: document.getElementById("assistantChat"),
  assistantInput: document.getElementById("assistantInput"),
  assistantMicBtn: document.getElementById("assistantMicBtn"),
  assistantSendBtn: document.getElementById("assistantSendBtn"),

  statsAnchorDate: document.getElementById("statsAnchorDate"),
  statsMonth: document.getElementById("statsMonth"),
  statsYear: document.getElementById("statsYear"),

  editTxModal: document.getElementById("editTxModal"),
  editTxForm: document.getElementById("editTxForm"),
  editTxCategory: document.getElementById("editTxCategory"),
  editTxType: document.getElementById("editTxType"),
  editTxAmount: document.getElementById("editTxAmount"),
  editTxNote: document.getElementById("editTxNote"),
  editTxTags: document.getElementById("editTxTags"),
  editTxDate: document.getElementById("editTxDate"),
  editTxSaveBtn: document.getElementById("editTxSaveBtn"),
  editTxPhotosBtn: document.getElementById("editTxPhotosBtn"),
  editTxPhotoCount: document.getElementById("editTxPhotoCount"),
  editTxDeleteBtn: document.getElementById("editTxDeleteBtn"),
  editTxBy: document.getElementById("editTxBy"),
  closeEditModal: document.getElementById("closeEditModal"),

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
  currencySymbolInput: document.getElementById("currencySymbolInput"),
  targetCurrentAge: document.getElementById("targetCurrentAge"),
};

let editingTransactionId = null;
let lastUsedCategoryId = readSetting("accountBook.lastCategory");

// User settings
let currencySymbol = "";
let savingsGoals = [];
let targets = [];
let recurringRules = [];
let templates = [];
let debts = [];
let subscriptions = [];
let wallets = []; // cash, a bank account, a credit card…: see js/wallets.js
let transfers = []; // between two of them, the last added first

let budgetAlertsEnabled = readSetting("accountBook.budgetAlerts") === "on";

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
    if (headerBg) themeColorMeta.setAttribute("content", headerBg); // else what index.html has set
  }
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
  const amount = roundMoney(n);
  return `${amount < 0 ? "-" : ""}${currencySymbol}${Math.abs(amount).toFixed(2)}`;
}

/* Stable colour derived from a category id, so any number of user categories
   gets a distinct, repeatable colour that stays the same wherever it is shown. */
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

// In-memory state
let me = null; // the account that is signed in
let myName = ""; // what it is called, or the first part of its email address
let uid = null; // whose book is on the screen: one's own, or one that is shared (js/features/sharing.js)
let askedBook = null; // the one that the app was opened for, by a reminder

/** @type {Array<{id:string,name:string,budget:number,createdAt:any}>} */
let categories = [];

/** @type {Array<{id:string,categoryId:string,categoryName:string,type:'expense'|'revenue',amount:number,note:string,dateISO:string,createdAt:any}>} */
let transactions = [];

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
  get wallets() { return wallets; },
  get transfers() { return transfers; },
  get uid() { return uid; },
  get me() { return me; },
  get myName() { return myName; },
  get currencySymbol() { return currencySymbol; },
  get projectId() { return projectId(); },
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
  keepChanged,
  showConfirmToast,
  saveInBackground,
  addItem,
  addItems,
  deletion,
  deleteWithUndo,
  saveFile,
  recordOf,
  author: () => sharing.author(),
  addedBy: (tx) => sharing.addedBy(tx),
  people: () => sharing.people(),
  saveTransaction,
  openEditModal,
  showFormError,
  showMessage,
  categoryLabel,
  categoryName,
  categoryColor,
  walletName: ({ walletId }) => walletsPage.nameOf(walletId),
  walletFor: (item) => walletsPage.walletFor(item),
  walletSelect: (list, item) => walletsPage.selectHtml(list, item),
  get txWallet() { return txWallet; }, // the one picked on Add Record
  get recurringWallet() { return recurringWallet; },
  get subWallet() { return subWallet; },
  fillCategorySelect,
  checkForm,
  keepDraft,
  arrived,
  noneText,
  stillLoading,
  userCollections,
  allChangesSent,
  photosSaved,
  startOver,
  storageBlocked: () => storageBlockedText(),
  dialogOnTop: () => dialogOnTop(),
  notUnderFinger,
  firestore,
  get refresh() { return renderAll; },
};

// Feature modules (extracted from this file incrementally)
const debtsPage = createDebts(ctx);
const { renderDebts, addDebt, settleDebt, reopenDebt, deleteDebt } = debtsPage;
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
const reminders = createReminders(ctx);
const sharing = createSharing(ctx);
const { dayName, recordRow, recordList } = createRecordList(ctx);
const recordsPage = createRecordsPage(ctx, { recordList });
const budgets = createBudgets(ctx, { recordList });
const walletsPage = createWallets(ctx, { recordList });
const statistics = createStatistics(ctx, { recordRow, showRecords });
const overview = createOverview(ctx, { budgets, wallets: walletsPage, recordRow, renderUpcoming });
const txCategory = createCategoryPicker(ctx, els.txCategory, {
  onNew: () => budgets.openForm(null, (id) => {
    showFormError(); // it may have asked for one
    txCategory.pick(id);
  }),
});
const editTxCategory = createCategoryPicker(ctx, els.editTxCategory);
const walletRow = (id, category) => walletsPage.createPicker(document.getElementById(id), category);
const txWallet = walletRow("txWalletRow", els.txCategory);
const editTxWallet = walletRow("editTxWalletRow");
const recurringWallet = walletRow("recurringWalletRow", document.getElementById("recurringCategory"));
const subWallet = walletRow("subWalletRow", document.getElementById("subCategory"));
asChoice(els.txType);
asChoice(els.editTxType);
const assistant = createAssistant(ctx, { wallets: walletsPage });
const report = createReport(ctx);
const followRecords = createFollowRecords(ctx);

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
  els.sidebarAccount.textContent = text; // instead of the header's on phones
}

// ─── Undo toast ───
// One at a time, for five seconds. While a form is open the toast would lie over its
// buttons, so it hides with its clock stopped, and comes back when the form closes.
const UNDO_MS = 5000;
const FORM_DIALOGS = ["editTxModal", "categoryModal", "walletFormModal", "transferModal", "paymentModal", "importModal", "sharingModal", "receiptModal", "receiptViewerModal"];
let undoToast = null; // { message, onUndo, onExpire, adds, left, since, timer }
let undoQueue = []; // toasts the app raised by itself, waiting for their turn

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
 * about to tap. `adds`: references of what was added, see keepChanged().
 */
function showUndoToast({ message, onUndo, onExpire, adds = [], background = false }) {
  const toast = { message, onUndo, onExpire, adds };
  if (background && undoToast) undoQueue.push(toast);
  else openUndoToast(toast);
}

/** Something just added was changed by hand: an Undo that would delete it is no longer offered. */
function keepChanged(id) {
  const adds = (toast) => toast?.adds.some((ref) => ref.id === id);
  undoQueue = undoQueue.filter((toast) => !adds(toast));
  if (adds(undoToast)) clearUndoToast();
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

/**
 * Saves many new items, [{ list, data }], the oldest first, and returns their references.
 *
 * Each batch is refused as a whole when it is sent again, as one new item is. Only its last
 * item sees to that, by having the server's time as `createdAt`: the rules look up an item
 * that does, and may look up 20 for one batch.
 */
function addItems(items) {
  const refs = items.map(({ list }) => doc(list));
  const now = Date.now();
  for (let i = 0; i < items.length; i += 100) {
    const writes = batch();
    const end = Math.min(i + 100, items.length) - 1;
    for (let j = i; j <= end; j++) {
      const times = j === end ? { createdAt: serverTimestamp() } : { createdAt: new Date(now - (items.length - j) * 1000), updatedAt: serverTimestamp() };
      writes.set(refs[j], { ...items[j].data, ...times });
    }
    saveInBackground(writes.commit(), refs[end]);
  }
  return refs;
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

let asking = false; // one failure can be heard of twice

async function offerReload() {
  if (asking) return;
  asking = true;
  if (await showConfirmToast(storageFailed(), { confirmLabel: t("Reload"), danger: false })) location.reload();
  asking = false;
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
  if (!item) { // deleted on another device meanwhile
    clearUndoToast(); // the Undo that may still be there is for something else
    return false;
  }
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

/** The categories to tap on Add Record, and in the edit form if it is open. */
function renderCategoryPicker() {
  if (txCategory.fill({ preferred: [draft.categoryId, lastUsedCategoryId] })) checkForm();
  if (editedRecord) renderEditCategories();
}

/** Once its category was deleted, a record can still be edited without moving it to another budget. */
function renderEditCategories() {
  const value = editedRecord.categoryId || "";
  const name = categoryLabel(editedRecord);
  const gone = !categories.some((c) => c.id === value);
  editTxCategory.fill({ gone: gone ? { value, text: arrived("categories") ? t("{name} (deleted)", { name }) : name } : undefined });
}

// The launch screen (index.html) stays up until this says the first screen is
// drawn. Only the first call counts.
let appReadySent = false;
function signalAppReady() {
  if (appReadySent) return;
  appReadySent = true;
  document.dispatchEvent(new Event("app-ready"));
}

// ─── Pages ───
// What a page made of the records shows is drawn when it opens and, as long as it is on the
// screen, whenever something changed.
const PAGES = {
  records: () => recordsPage.render(),
  budget: () => budgets.render(),
  wallets: () => walletsPage.render(),
  stats: () => statistics.render(),
  dashboard: () => overview.render(),
  goals: () => renderSavingsGoals(),
  targets: () => renderTargets(),
  recurring: () => renderRecurringRules(),
  debts: () => renderDebts(),
  subscriptions: () => renderSubscriptions(),
  settings: () => { reminders.render(); sharing.render(); },
};
const drawPage = () => PAGES[document.body.dataset.view]?.();

const isPage = (name) => [...document.querySelectorAll(".view-section")].some((section) => section.dataset.view === name);

function openView(name) {
  for (const [id, close] of DIALOGS) if (!document.getElementById(id).hidden) close(); // they belong to the page they were opened from
  recurring.showRunStatus(() => "");
  document.body.dataset.view = name; // CSS and drawPage() go by it
  for (const section of document.querySelectorAll(".view-section")) section.classList.toggle("active", section.dataset.view === name);
  for (const button of document.querySelectorAll(".sidebar-item, .tab")) {
    button.classList.toggle("active", button.dataset.view === name);
    if (button.dataset.view === name) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  if (!isWide()) showSidebar(false); // it covers the page there
  window.scrollTo(0, 0);
  if (name === "record") backToToday();
  drawPage();
}

const isWide = () => window.innerWidth >= 980; // as in styles.css: the menu has its own place then

function showSidebar(shown) {
  document.body.classList.toggle("sidebar-collapsed", !shown); // on wide screens
  const sidebar = document.getElementById("sidebar");
  const overlay = document.getElementById("sidebarOverlay");
  const open = shown && !isWide();
  sidebar.classList.toggle("open", open);
  overlay.classList.toggle("open", open);
  if (open) overlay.hidden = false;
  else setTimeout(() => { overlay.hidden = !sidebar.classList.contains("open"); }, 300); // once it has faded
}

/** Add Record, with the amount ready to be typed. */
function openAddRecord() {
  openView("record");
  els.txAmount.focus(); // at once: an iPhone only opens its keyboard while the tap is handled
}

/** The Records page with only what is asked for, see ask() in records-page.js. */
function showRecords(wanted) {
  openView("records");
  recordsPage.ask(wanted);
}

// A button that is drawn anew while a finger is on it never hears of the tap. So what arrives
// just then waits until the tap is over, see wireEvents(); a second at most. (Also what a field
// brings about when it is left: that happens as the finger goes down somewhere else.)
let waiting = null; // what waits, while a finger is down
function notUnderFinger(fn) {
  if (waiting) waiting.push(fn);
  else fn();
}

function fingerIsUp() {
  const all = waiting ?? [];
  waiting = null;
  for (const fn of all) {
    try {
      fn();
    } catch (err) {
      setTimeout(() => { throw err; }); // the others still get their turn
    }
  }
}

let renderAllPending = false;
function renderAll() {
  if (renderAllPending) return;
  renderAllPending = true;
  // One redraw per frame: at launch the settings, categories and records
  // listeners report separately, a few milliseconds apart.
  requestAnimationFrame(() => notUnderFinger(() => {
    renderAllPending = false;
    renderCategoryPicker();
    for (const picker of [txWallet, recurringWallet, subWallet]) picker.fill();
    if (editingTransactionId && editTxWallet.value === undefined) { // the wallets came after it was opened
      editTxWallet.fill();
      editFormStart.walletId = editTxWallet.value;
    }
    recordsPage.fillLists();
    drawPage();
    if (namesOfDeleted() !== deletedAsShown) renderLists();
    budgets.renderWindows();
    walletsPage.renderWindows();
    statementImport?.changed();
    statistics.renderDay();
    renderPhotoCount();
    updateNoteSuggestions();
    sendBudgetAlerts();
    assistant.renderRecords();
  }));
}

// Lists that change only with their own data, the language, the day ("Renews today") and the
// categories' names; those of deleted ones are in the records.
let deletedAsShown = "[]";
function renderLists() {
  deletedAsShown = namesOfDeleted();
  renderDebts();
  renderSubscriptions();
  renderSavingsGoals();
  renderTargets();
  renderRecurringRules();
  renderTemplates();
  renderUpcoming();
}

let named = {}; // the lists that categoryName() has the names from, and `names` by category id

/**
 * The name of an item's category: the one it has now, or, once deleted, the one it had when
 * the last record was added to it; "" if nothing tells. (Older versions stored "(Unknown)"
 * itself as a name.)
 */
function categoryName({ categoryId, categoryName: own }) {
  if (named.categories !== categories || named.transactions !== transactions) {
    const names = new Map();
    for (const [id, name] of [...categories.map((c) => [c.id, c.name]), ...transactions.map((tx) => [tx.categoryId, tx.categoryName])]) {
      if (id && name && name !== "(Unknown)" && !names.has(id)) names.set(id, name);
    }
    named = { categories, transactions, names };
  }
  return named.names.get(categoryId) || (own !== "(Unknown)" && own) || "";
}

/** The same, to be shown. */
function categoryLabel(item) {
  return categoryName(item) || t("(Unknown)");
}

/** What categoryName() knows only from records, as text. */
function namesOfDeleted() {
  categoryName({});
  return JSON.stringify([...named.names].filter(([id]) => !categories.some((c) => c.id === id)));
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
  follow(target, { includeMetadataChanges: true }, (snap) => notUnderFinger(() => {
    const awaited = !arrived(list);
    const any = snap.docs ? !snap.empty : snap.exists();
    const seen = listsSeen[list];
    if (!snap.metadata.fromCache || (any ? seen !== undefined : seen === false)) notArrived.delete(list);
    if (arrived(list) && seen !== any) {
      listsSeen[list] = any;
      saveSetting(LISTS_SEEN_KEY + uid, JSON.stringify(listsSeen));
    }
    // No news: still waiting for the server, or it only confirmed what is here already.
    if (awaited ? !arrived(list) && !any : snap.docs && !snap.docChanges().length) return;
    onData(snap);
  }), async (err) => {
    signalAppReady(); // nothing more to wait for behind the launch screen
    if (err.code !== "permission-denied") setTimeout(listen, LISTEN_AGAIN_MS, list, target, onData, follow);
    else if (await sharing.takenOut()) return; // of somebody else's book: one's own opens instead
    else refused = err;
    setAppError(() => friendlyDbError(err));
  });
}

/** The items in the snapshot of a list. */
const items = (list, { docs }) => docs.map((d) => cleaned(list, d.id, d.data()));

/** The records in a snapshot, the last added first. */
function lastAddedFirst(docs) {
  const rows = [];
  for (const d of docs) {
    const tx = cleaned("transactions", d.id, d.data());
    if (tx.createdAt === undefined) continue; // not a record of the app's
    // null: added a moment ago or offline, so the server hasn't set the time yet.
    const at = tx.createdAt ?? d.get("createdAt", { serverTimestamps: "estimate" });
    rows.push({ tx, time: at?.toMillis?.() ?? 0 });
  }
  return rows.sort((a, b) => b.time - a.time).map(({ tx }) => tx);
}

function startListenersForUser(userId) {
  const { categories: categoriesCol, transactions: txCol, settings: settingsCol, savingsGoals: goalsCol, targets: targetsCol, recurring: recurringCol, templates: templatesCol, debts: debtsCol, subscriptions: subsCol, wallets: walletsCol, transfers: transfersCol, members: membersCol } = userCollections(userId);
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
    for (const el of document.querySelectorAll("[data-currency]")) el.textContent = symbol;
    renderAll();
    renderLists();
  });

  listen("books", userCollections(me).books, sharing.onBooks);
  listen("members", membersCol, sharing.onMembers);

  // Listen to savings goals
  listen("savingsGoals", query(goalsCol, orderBy("createdAt", "asc")), (snap) => {
    savingsGoals = items("savingsGoals", snap);
    renderSavingsGoals();
  });

  // Listen to life targets
  listen("targets", query(targetsCol, orderBy("createdAt", "asc")), (snap) => {
    targets = items("targets", snap);
    renderTargets();
  });

  // Listen to debts / lending ledger
  listen("debts", query(debtsCol, orderBy("createdAt", "desc")), (snap) => {
    debts = items("debts", snap);
    renderDebts();
    renderUpcoming();
    reminders.render();
  });

  // Listen to subscriptions
  listen("subscriptions", query(subsCol, orderBy("createdAt", "desc")), (snap) => {
    subscriptions = items("subscriptions", snap);
    renderSubscriptions();
    renderUpcoming();
    reminders.render();
  });

  // Listen to recurring rules
  listen("recurring", query(recurringCol, orderBy("createdAt", "asc")), (snap) => {
    recurringRules = items("recurring", snap);
    renderRecurringRules();
    renderUpcoming();
    recurring.autoRun();
  });

  // Listen to quick templates
  listen("templates", query(templatesCol, orderBy("createdAt", "asc")), (snap) => {
    templates = items("templates", snap);
    renderTemplates();
  });

  // Before the categories: Add Record needs both.
  listen("wallets", query(walletsCol, orderBy("createdAt", "asc")), (snap) => {
    wallets = items("wallets", snap);
    renderAll();
    renderLists();
    recurring.autoRun();
  });

  listen("transfers", query(transfersCol, orderBy("createdAt", "desc")), (snap) => {
    transfers = items("transfers", snap);
    renderAll();
  });

  listen("categories", query(categoriesCol, orderBy("createdAt", "asc")), (snap) => {
    categories = items("categories", snap);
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

    statistics.fillYears();
    checkForm();
    renderAll();
    renderRecurringRules(); // their cards show which wallet their last record is in
    renderSubscriptions();
    recurring.autoRun();
  }, followRecords);

  // "Loading…", where the lists will be.
  renderAll();
  renderLists();
}

function setSignedInUi(user) {
  me = user.uid;
  myName = normalizeText(user.displayName || user.email?.split("@")[0] || "").slice(0, 40);
  uid = sharing.begin(me, askedBook);
  els.authCard.hidden = true;
  els.appContent.hidden = false;
  els.signOutBtn.disabled = els.menuSignOutBtn.disabled = false;
  els.assistantBtn.hidden = els.quickAddBtn.hidden = els.tabbar.hidden = false;
  els.targetCurrentAge.value = getCurrentAge() ?? "";
  setAuthError();
  startListenersForUser(uid);
  draft.start();
  reminders.start();
  sharing.start();
  flushReceiptPurges();
}

// Signed out, another account signed in, or another book opened: a new page, so that nothing
// of the one before is left on screen, in a form or in memory. Hidden until that page is there.
function startOver(view) {
  document.documentElement.classList.add("leaving");
  location.replace(location.pathname + (view ? `?view=${view}` : ""));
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

// Remembered across launches so the form opens on the category used last.
const LAST_CATEGORY_KEY = "accountBook.lastCategory";
function rememberCategory(categoryId) {
  lastUsedCategoryId = categoryId;
  saveSetting(LAST_CATEGORY_KEY, categoryId);
}

// Photos of saved records that are still being made smaller. Leaving the page waits for them.
let photosAdded = Promise.resolve();
function photosOnTheirWay(added) {
  photosAdded = Promise.all([photosAdded, added]);
}
function photosSaved() {
  return Promise.race([photosAdded.catch(() => {}), new Promise((resolve) => setTimeout(resolve, 10000))]);
}

/** A record as it is saved. Without wallets there is no `walletId`; "" is in none of them. */
function recordOf({ categoryId, type, amount, note = "", tags = [], dateISO, walletId }) {
  return {
    categoryId,
    categoryName: categories.find((c) => c.id === categoryId)?.name || "",
    type,
    amount,
    note,
    noteLower: note.toLowerCase(),
    tags,
    dateISO,
    ...(walletId === undefined ? {} : { walletId }),
    ...sharing.author(),
    receiptCount: 0, // goes up with each photo
  };
}

/**
 * Write a new record (and its photos, see receipts.takePending) without waiting for the
 * server. Offline, the write is queued and the app shows the record from its local copy
 * right away, so the form is ready for the next one. Unless `toast: false`, shows
 * "Saved … · Undo". Without a `walletId` it goes to the wallet such records usually go to.
 * Returns the new record's document reference.
 */
function saveTransaction({ categoryId, type, amount, note = "", tags = [], dateISO, walletId = walletsPage.likely(categoryId), photos = [], toast = true }) {
  const record = recordOf({ categoryId, type, amount, note, tags, dateISO, walletId });
  const ref = addItem(userCollections(uid).transactions, record);

  // Photos still being made smaller follow when they are ready.
  let undone = false;
  const photoRefs = receipts.addPhotos(ref, photos.filter((p) => typeof p === "string"));
  for (const photo of photos.filter((p) => typeof p !== "string")) {
    photosOnTheirWay(photo.then((dataUrl) => {
      if (dataUrl && !undone) photoRefs.push(...receipts.addPhotos(ref, [dataUrl]));
    }));
  }

  rememberCategory(categoryId);
  walletsPage.used(categoryId, walletId);
  if (dateISO === els.txDate.value) dayPickedAt = Date.now(); // the day stays for the next one
  if (toast) {
    const saved = { amount: money(amount), category: [record.categoryName, walletsPage.nameOf(walletId)].filter(Boolean).join(" · "), date: dayName(dateISO, { short: true }) };
    showUndoToast({
      message: dateISO === todayISO() ? t("Saved {amount} · {category}", saved) : t("Saved {amount} · {category} · {date}", saved),
      adds: [ref],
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

  // From the top of the form down.
  if (amount == null) {
    showFormError(() => t("Enter an amount greater than 0."));
    els.txAmount.focus();
    return;
  }
  if (!categoryId) {
    return showFormError(() => (categories.length ? t("Pick a category.") : arrived("categories") ? t("Add a category first") : stillLoading()));
  }
  if (type !== "expense" && type !== "revenue") return;
  if (!isRealDate(dateISO)) return showFormError(() => t("Pick a date."));

  saveTransaction({ categoryId, type, amount, note, tags, dateISO, walletId: txWallet.value, photos: receipts.takePending() });
  recordedAt = performance.now();

  els.txType.value = "expense";
  els.txAmount._bankPrefill(0);
  els.txNote.value = "";
  els.txTags.value = "";
  els.txMore.open = false;
  txCategory.fold();
  txWallet.pick(undefined);
  checkForm();
  // Ready for the next one. On a phone only if its keyboard is up already: it would cover
  // half the screen, and most of the time there is no next one.
  if (!isTouch() || /^(text|search)$/.test(document.activeElement?.type)) els.txAmount.focus();
}

const isTouch = () => matchMedia("(pointer: coarse)").matches;

/** The field that is typed in, if any: a phone's keyboard is there for it. */
function typedIn() {
  const el = document.activeElement;
  return el?.matches("input:not([type=radio], [type=checkbox]), textarea") ? el : null;
}

/** Scrolls a window just so far that the field that is typed in isn't cut off, nor under the row with Save. */
function keepInSight() {
  const field = typedIn();
  const dialog = field?.closest(".edit-modal");
  if (!dialog) return;
  const { top, bottom } = (field.closest(".form-row") ?? field).getBoundingClientRect();
  const inside = dialog.getBoundingClientRect();
  const end = inside.bottom - (dialog.querySelector(".form-actions, .import-foot")?.offsetHeight ?? 0);
  if (bottom + 12 > end) dialog.scrollTop += bottom + 12 - end;
  else if (top - 12 < inside.top) dialog.scrollTop -= inside.top - (top - 12);
}

// Whoever enters what yesterday cost adds several records, so the day picked for one stays for
// the next. Ten minutes after the last one the form is back to today, unless something is typed in it.
const DAY_STAYS_MS = 10 * 60 * 1000;
let dayPickedAt = 0;

function pickDay(dateISO) {
  if (dateISO) els.txDate.value = dateISO;
  dayPickedAt = Date.now();
  checkForm();
}

function backToToday() {
  if (els.txDate.value === todayISO() || Date.now() - dayPickedAt < DAY_STAYS_MS || !draft.isEmpty()) return;
  els.txDate.value = todayISO();
  checkForm();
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
    walletId: editTxWallet.value,
  };
}

function openEditModal(id) {
  const tx = transactions.find((t) => t.id === id);
  if (!tx) return;
  clearConfirmToast();
  editingTransactionId = id;
  editedRecord = tx;

  editTxCategory.fold();
  renderEditCategories();
  els.editTxCategory.value = tx.categoryId || "";
  els.editTxType.value = tx.type === "expense" ? "expense" : "revenue";
  els.editTxAmount._bankPrefill(tx.amount);
  els.editTxNote.value = tx.note || "";
  els.editTxTags.value = Array.isArray(tx.tags) ? tx.tags.join(", ") : "";
  els.editTxDate.value = tx.dateISO || todayISO();
  editTxWallet.pick(tx.walletId);
  editTxWallet.fill();
  const by = sharing.addedBy(tx);
  showMessage(els.editTxBy, by ? () => t("Added by {name}", { name: by }) : undefined);
  editFormStart = readEditForm();
  showFormError(undefined, els.editTxError);

  renderPhotoCount();
  els.editTxModal.hidden = false;
  // On a touch screen the keyboard would open over Save and Delete.
  if (!isTouch()) els.editTxAmount.focus();
}

/** How many photos the record in the edit form has: it changes while its photos are open. */
function renderPhotoCount() {
  const count = transactions.find((tx) => tx.id === editingTransactionId)?.receiptCount || 0;
  els.editTxPhotoCount.textContent = count || "";
  els.editTxPhotoCount.hidden = !count;
}

function closeEditModal() {
  els.editTxModal.hidden = true;
  editingTransactionId = null;
  editedRecord = null;
  clearConfirmToast();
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
  if (!values.categoryId && editedRecord.categoryId) return showFormError(() => t("Pick a category."), els.editTxError); // the one picked was deleted meanwhile

  // What the user changed, and anything stored differently from what the form showed. (A
  // record without a wallet, or in one that was deleted, stays as it is.)
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const changes = {};
  for (const [key, value] of Object.entries(values)) {
    if (!same(value, editFormStart[key]) || (key !== "walletId" && !same(value, editedRecord[key]))) changes[key] = value;
  }
  if (Object.keys(changes).length) {
    if ("categoryId" in changes) changes.categoryName = categories.find((c) => c.id === values.categoryId)?.name || editedRecord.categoryName || "";
    if ("note" in changes) changes.noteLower = values.note.toLowerCase();
    const { transactions: txCol } = userCollections(uid);
    // An update, unlike a set, can't bring back a record deleted on another device.
    saveInBackground(updateDoc(doc(txCol, editingTransactionId), { ...changes, updatedAt: serverTimestamp() }));
    keepChanged(editingTransactionId);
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
  // Most recent transactions first, take unique notes (max 50). Nobody types what banks write.
  for (const tx of transactions) {
    const n = tx.bankKey ? "" : (tx.note || "").trim();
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

  els.autoCategorySuggestion.innerHTML = `${icon("bulb", "icon-sm")}<span>${t("Usually {name}: tap to use it", { name: `<b>${escapeHtml(suggestion.name)}</b>` })}</span>`;
  els.autoCategorySuggestion.hidden = false;
  els.autoCategorySuggestion.onclick = () => {
    txCategory.pick(suggestion.id);
    checkForm();
  };
}

/** Beside the date: a button for the day it most likely is instead. */
function updateDayButtons() {
  const today = els.txDate.value === todayISO();
  els.todayBtn.hidden = today;
  els.yesterdayBtn.hidden = !today;
}

// What Add Record says about the record in it: the wallet it most likely goes to, that there
// is one like it already, and the category its note usually goes with. The app calls this
// wherever it fills in the form.
function checkForm() {
  txWallet.show();
  checkDuplicate();
  updateAutoCategorySuggestion();
  updateDayButtons();
  keepDraft();
}

function keepDraft() {
  draft.keep();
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
  for (const b of budgets.currentBudgets()) {
    if (b.pct < 80) continue;
    const over = b.pct > 100;
    const key = [b.period?.from ?? "always", over ? "over" : "80%", b.budget, b.category.id].join(" ");
    if (alertsSent.includes(key)) continue;
    alertsSent = [...alertsSent.filter((k) => running.includes(k.split(" ")[0])), key];
    saveSetting(ALERTS_SENT_KEY, alertsSent.join("\n"));
    const amounts = { name: budgets.budgetName(b), spent: money(b.used), budget: money(b.budget) };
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

/** Whether everything that a backup has is here. */
const allHere = () => [...notArrived].every((list) => ["books", "members"].includes(list));

function exportDataAsJson() {
  // What hasn't arrived yet would be missing from the file.
  const problem = allHere() ? undefined : stillLoading;
  showMessage(els.backupStatus);
  showMessage(els.backupError, problem);
  if (problem) return;

  const data = {
    exportDate: new Date().toISOString(),
    book: sharing.owner(), // added all records that don't say who did
    categories: categories.map(exportRecord),
    transactions: transactions.map(exportRecord),
    savingsGoals: savingsGoals.map(exportRecord),
    targets: targets.map(exportRecord),
    recurringRules: recurringRules.map(exportRecord),
    debts: debts.map(exportRecord),
    subscriptions: subscriptions.map(exportRecord),
    templates: templates.map(exportRecord),
    wallets: wallets.map(exportRecord),
    transfers: transfers.map(exportRecord),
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
    parsed = parseBackup(JSON.parse(await file.text()), { today: todayISO(), newId: () => doc(cols.transactions).id, into: uid, me: sharing.self() });
  } catch (err) {
    console.warn("Not a backup:", err);
  }
  if (!parsed) return fail(() => t("This file isn't a backup of the Account Book."));

  const ok = await showConfirmToast(t("Restore this backup? Its records replace the same records in this book; nothing else is deleted. Receipt photos aren't in a backup."), { confirmLabel: t("Restore"), danger: false });
  if (!ok) return;
  if (!allHere()) return fail(stillLoading); // the account's own deposits are needed below

  // Records keep their ids from the file, so they link to their categories again and a
  // second import overwrites instead of duplicating. What the file has replaces what is
  // there; fields it doesn't have stay (such as a record's photo count), and so do the
  // deposits made since: a goal's are one list. The payments of a debt are written one by one.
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
    [cols.wallets, parsed.wallets],
    [cols.transfers, parsed.transfers],
  ];
  const commits = [];
  let writes = batch();
  let pending = 0;
  const put = (ref, data) => {
    const fields = Object.keys(data).flatMap((field) => (field === "payments" ? Object.keys(data.payments).map((id) => `payments.${id}`) : field));
    writes.set(ref, data, { mergeFields: fields });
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

// ─── Bank statements ───
let statementImport = null; // js/features/import.js: most launches do without it

/** Shows what is in the statement of a bank, to add it. `walletId`: the wallet it is for, if known. */
async function importStatement(file, walletId) {
  setAppError();
  try {
    statementImport ??= (await import("./js/features/import.js?v=3")).createImport(ctx, { newCategory: (added) => budgets.openForm(null, added) });
  } catch (err) {
    console.error("The import couldn't be loaded:", err);
    return setAppError(() => t("Couldn't load this part of the app. Check your connection and try again."));
  }
  statementImport.open(file, walletId);
}

function leaveImport() {
  return statementImport?.leave();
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
  document.getElementById("menuBtn").addEventListener("click", () => {
    showSidebar(isWide() ? document.body.classList.contains("sidebar-collapsed") : true);
  });
  document.getElementById("closeSidebar").addEventListener("click", () => showSidebar(false));
  document.getElementById("sidebarOverlay").addEventListener("click", () => showSidebar(false));
  for (const button of document.querySelectorAll(".sidebar-item, .tab")) {
    button.addEventListener("click", () => (button.dataset.view === "record" ? openAddRecord() : openView(button.dataset.view)));
  }
  els.quickAddBtn.addEventListener("click", openAddRecord);
  // A reminder was tapped while the app is open (sw.js).
  navigator.serviceWorker?.addEventListener("message", ({ data }) => {
    if (isPage(data?.view) && !dialogOnTop() && !sharing.openAsked(data)) openView(data.view);
  });

  // On a keyboard: N for a new record, / to search.
  document.addEventListener("keydown", (e) => {
    if (dialogOnTop() || els.appContent.hidden) return; // not from behind it, and only when signed in
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) && e.target.type !== "radio";
    if (typing || e.target?.isContentEditable || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "n" || e.key === "N") {
      e.preventDefault();
      openAddRecord();
    } else if (e.key === "/") {
      e.preventDefault();
      openView("records");
      els.searchInput.focus();
    }
  });

  // Opened by a reminder: /?view=debts, and &book= if it is about one of several books.
  const asked = Object.fromEntries(new URLSearchParams(location.search));
  if (asked.view) history.replaceState(null, "", location.pathname + location.hash);
  openView(isPage(asked.view) ? asked.view : "record");
  askedBook = asked.book;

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

  const signOut = async () => {
    if (!isWide()) showSidebar(false);
    setAppError();
    els.signOutBtn.disabled = els.menuSignOutBtn.disabled = true;
    try {
      await photosSaved();
      const sent = await allChangesSent(1500).catch(() => true);
      const leave = sent || (await showConfirmToast(
        t("Some changes haven't reached the server yet. If you sign out now, they are only sent once you sign in again on this device."),
        { confirmLabel: t("Sign out") }
      ));
      if (leave) {
        draft.forget();
        await reminders.leave();
        await signOutUser();
      }
    } catch (e) {
      setAppError(() => friendlyDbError(e));
    }
    els.signOutBtn.disabled = els.menuSignOutBtn.disabled = false;
  };
  els.signOutBtn.addEventListener("click", signOut);
  els.menuSignOutBtn.addEventListener("click", signOut);

  // Sign in is the form's submit button: Enter, or Go on a phone's keyboard, signs in.
  els.authForm.addEventListener("submit", (e) => {
    e.preventDefault();
    withEmail(signInWithEmailPassword);
  });
  els.signUpBtn.addEventListener("click", () => withEmail(signUpWithEmailPassword));
  els.googleBtn.addEventListener("click", () => tryToSignIn(signInWithGoogle));
  els.forgotPasswordBtn.addEventListener("click", forgotPassword);

  els.txForm.addEventListener("submit", (e) => {
    e.preventDefault();
    setAppError();
    showFormError();
    addTransaction();
  });
  // Safari keeps the Enter in a field with suggestions for its list of them, shown or not:
  // no keypress follows, and the form isn't sent. If nothing was picked from the list
  // either, the record is saved as the key is let go.
  let entered = null; // the note at the time Enter was pressed
  els.txNote.addEventListener("keydown", (e) => { entered = e.key === "Enter" && !isComposingKey(e) ? els.txNote.value : null; });
  els.txNote.addEventListener("keypress", () => { entered = null; });
  els.txNote.addEventListener("keyup", (e) => {
    if (e.key === "Enter" && entered === els.txNote.value) els.txSubmitBtn.click();
    entered = null;
  });

  // A record in any list: tapping it opens it, over the window the list may be in.
  document.addEventListener("click", (e) => {
    const row = e.target.closest("[data-action='open-record']");
    if (row) openEditModal(row.dataset.id);
  });
  reminders.wire();
  sharing.wire();
  recordsPage.wire();
  budgets.wire();
  walletsPage.wire();
  debtsPage.wire();
  statistics.wire();
  document.getElementById("dashBudgetAlerts").addEventListener("click", (e) => {
    const alert = e.target.closest("[data-action='open-budget']");
    if (alert) budgets.openRecords(alert.dataset.id, { now: true });
  });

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

  // The windows: × closes one, and so does a tap beside it.
  for (const [id, close, button] of [
    ["editTxModal", closeEditModal, "closeEditModal"],
    ["budgetRecordsModal", budgets.closeRecords, "closeBudgetRecordsModal"],
    ["categoryModal", budgets.closeForm, "closeCategoryModal"],
    ["dayDetailModal", statistics.closeDay, "closeDayDetail"],
    ["walletModal", walletsPage.closeWindow, "closeWalletModal"],
    ["walletFormModal", walletsPage.closeForm, "closeWalletForm"],
    ["transferModal", walletsPage.closeTransfer, "closeTransfer"],
    ["paymentModal", debtsPage.closePayment, "closePayment"],
    ["importModal", leaveImport, "closeImportModal"],
    ["sharingModal", sharing.close, "closeSharingModal"],
  ]) {
    document.getElementById(button).addEventListener("click", close);
    document.getElementById(id).addEventListener("click", (e) => { if (e.target.id === id) close(); });
  }

  // In the edit form. Delete asks first; once confirmed the form closes, the record goes and
  // Undo is offered.
  els.editTxDeleteBtn.addEventListener("click", () => deleteRecord(editingTransactionId));
  els.editTxPhotosBtn.addEventListener("click", () => openReceiptViewer(editingTransactionId));
  if (els.editTxForm) {
    els.editTxForm.addEventListener("submit", (e) => {
      e.preventDefault();
      setAppError();
      saveEditModal();
    });
  }

  // Bank/TNG-style amount inputs
  if (els.txAmount) initBankAmountInput(els.txAmount);
  if (els.editTxAmount) initBankAmountInput(els.editTxAmount);
  for (const id of ["transferAmount", "paymentAmount"]) initBankAmountInput(document.getElementById(id));

  // Duplicate detection and auto-categorization
  for (const field of [els.txCategory, els.txType, els.txAmount]) field.addEventListener("change", checkForm);
  els.txDate.addEventListener("change", () => pickDay());
  for (const [id, picker] of [["recurringCategory", recurringWallet], ["subCategory", subWallet]]) document.getElementById(id).addEventListener("change", picker.show);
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

  els.todayBtn.addEventListener("click", () => pickDay(todayISO()));
  els.yesterdayBtn.addEventListener("click", () => pickDay(dateObjToISO(addDays(dateFromISO(todayISO()), -1))));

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
      if (btn && btn.dataset.view) openView(btn.dataset.view);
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
    const { helpTopic, scrollTo } = btn.dataset;
    openView(btn.dataset.openView);
    if (btn.id === "allRecordsBtn") recordsPage.ask(); // whatever was searched for there
    if (helpTopic || scrollTo) {
      // Land on the matching card once the view has switched.
      setTimeout(() => {
        const target = document.getElementById(scrollTo ?? `help-${helpTopic}`);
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
      const { action, id, payment } = btn.dataset;
      if (action === "settle-debt") settleDebt(id);
      else if (action === "add-payment" || action === "edit-payment") debtsPage.openPayment(id, payment);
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
  // In Settings, in a wallet's window and in the import's own (another file).
  document.addEventListener("change", ({ target }) => {
    if (!target.matches("[data-statement]") || !target.files.length) return;
    const [file] = target.files;
    target.value = ""; // so that the same file can be picked again
    importStatement(file, target.closest("#walletModal") ? walletsPage.openId : "");
  });
  const importJsonInput = document.getElementById("importJsonInput");
  if (importJsonInput) {
    importJsonInput.addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (file) importDataFromJson(file);
      importJsonInput.value = "";
    });
  }

  // The on-screen keyboard covers the lower part of the page without making it smaller, and
  // an iPhone may push the page up to show a field. CSS is told how much is covered and how
  // much is pushed out at the top: windows, Save and the Undo toast stay above the keyboard.
  const seen = window.visualViewport;
  if (seen) {
    // As high as what is fixed to the screen, windows for instance. (In a home-screen app
    // innerHeight isn't always, once the keyboard is there.)
    const whole = document.body.appendChild(document.createElement("div"));
    whole.style.cssText = "position: fixed; inset: 0; visibility: hidden; pointer-events: none";
    const measure = () => {
      // Without a field to type in there is no keyboard, whatever iOS 26 goes on reporting of the last one.
      const isUp = Math.abs(seen.scale - 1) < 0.01 && typedIn();
      const pushed = isUp ? Math.max(0, seen.offsetTop) : 0;
      const covered = isUp ? Math.max(0, whole.offsetHeight - seen.height - pushed) : 0;
      for (const [name, px] of [["--keyboard", covered], ["--pushed", pushed]]) {
        const value = `${Math.round(px)}px`;
        if (document.documentElement.style.getPropertyValue(name) !== value) document.documentElement.style.setProperty(name, value);
      }
    };
    // Its events may come before the numbers are right, or not at all: from each of them, and
    // from when a field is entered or left, the numbers are followed for a second. But a tap on
    // Save closes the keyboard before it is a click: until then Save stays where the finger is.
    let until = 0;
    let frame = 0;
    let isNew = false; // the field: just entered
    const follow = () => {
      if (!waiting) {
        measure();
        if (isNew) keepInSight();
        isNew = false;
      }
      frame = waiting || performance.now() < until ? requestAnimationFrame(follow) : 0;
    };
    const start = ({ type }) => {
      isNew ||= type === "focusin";
      until = performance.now() + 1000;
      frame ||= requestAnimationFrame(follow);
    };
    for (const type of ["resize", "scroll"]) seen.addEventListener(type, start);
    for (const type of ["focusin", "focusout"]) document.addEventListener(type, start);
  }
  // The keyboard makes a high window lower: what is typed in stays in sight, and so does the
  // end of the chat above it.
  const lower = new ResizeObserver(() => {
    keepInSight();
    if (typedIn() === els.assistantInput) els.assistantChat.scrollTop = els.assistantChat.scrollHeight;
  });
  for (const el of [els.assistantChat, ...document.querySelectorAll(".edit-modal")]) lower.observe(el);

  // ── Errors, Undo toast and "Are you sure?" prompt ──
  document.getElementById("closeAppError").addEventListener("click", () => setAppError());
  els.undoBtn.addEventListener("click", undoLastChange);
  const formDialogs = new MutationObserver(syncUndoToast);
  for (const id of FORM_DIALOGS) formDialogs.observe(document.getElementById(id), { attributes: true, attributeFilter: ["hidden"] });

  // A name of nothing but spaces is none: the browser says that the field has to be filled in.
  document.addEventListener("submit", (e) => {
    const blank = [...e.target.elements].find((el) => el.required && el.type === "text" && el.value && !el.value.trim());
    if (!blank) return;
    e.preventDefault();
    e.stopPropagation();
    blank.value = "";
    e.target.reportValidity();
  }, true);

  // The first tap of a quick double tap can open or close a window, lead to another page, or
  // move what is below it. The second one isn't meant for what is under the finger then: the
  // next record in the list behind the window, "Undo" right after "Delete", or "Cancel" of the
  // subscription that moved up when the form for a new one was saved and closed. How quick it
  // was is told by when the finger came down: the first tap may have kept a slow phone busy.
  let down;
  document.addEventListener("pointerdown", (e) => { down = e.timeStamp; }, true);
  let tap = { at: -Infinity, x: 0, y: 0, el: document.body };
  let changed = false; // since that tap
  const surroundings = new MutationObserver((changes) => {
    if (changes.some(({ target }) => target.id !== "undoToast" || !target.hidden)) changed = true; // Undo goes by itself, too
  });
  for (const id of [...DIALOGS.map(([id]) => id), "assistantPanel", "undoToast"]) surroundings.observe(document.getElementById(id), { attributes: true, attributeFilter: ["hidden"] });
  surroundings.observe(document.getElementById("sidebar"), { attributes: true, attributeFilter: ["class"] });
  surroundings.observe(document.body, { attributes: true, attributeFilter: ["data-view"] });
  const isMeant = () => { tap.at = -Infinity; }; // the next one, whoever types or presses Escape in between
  const isStillThere = ({ el, x, y }) => {
    const box = el.getBoundingClientRect();
    return isShown(el) && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
  };
  document.addEventListener("input", (e) => { if (e.isTrusted && e.inputType) isMeant(); }, true);
  document.addEventListener("click", (e) => {
    if (!e.isTrusted) return; // the app's own
    if (e.target === tap.el.control) return; // what a tap on a label does to its field
    const at = (e.detail > 0 && down) || e.timeStamp; // a key's click has no finger, no place, and 0 here
    const again = at - tap.at < 400 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 20
      && (changed || (e.detail > 0 && !isStillThere(tap)));
    tap = { at, x: e.clientX, y: e.clientY, el: e.target.closest("label, button, a, summary, input, select, textarea") ?? e.target };
    if (again) {
      e.preventDefault();
      e.stopImmediatePropagation();
    } else {
      changed = false;
    }
  }, true);

  // See notUnderFinger(). The click comes a little after the finger's going up.
  let over;
  const isOverIn = (ms) => { clearTimeout(over); over = setTimeout(fingerIsUp, ms); };
  document.addEventListener("pointerdown", () => { waiting ??= []; isOverIn(1000); }, true);
  for (const end of ["pointerup", "pointercancel"]) document.addEventListener(end, () => isOverIn(150), true);
  document.addEventListener("click", () => isOverIn(0), true);

  els.confirmYesBtn.addEventListener("click", () => closeConfirm(true));
  els.confirmNoBtn.addEventListener("click", clearConfirmToast);
  els.confirmBackdrop.addEventListener("click", clearConfirmToast);

  // Where the focus was when it moved into the dialog on top: Escape brings it back there.
  document.addEventListener("focusin", (e) => {
    const [id] = dialogOnTop() ?? [];
    const dialog = id && document.getElementById(id);
    if (e.relatedTarget && dialog?.contains(e.target) && !dialog.contains(e.relatedTarget)) focusBefore[id] = e.relatedTarget;
  });
  document.addEventListener("keydown", (e) => {
    // Escape closes what is on top, one thing at a time. (While a Chinese keyboard's word
    // list is open, it only closes that.)
    if (e.key === "Escape" && !isComposingKey(e) && !e.defaultPrevented) {
      isMeant();
      closeTopmost();
    }
    if (e.key === "Tab") keepFocusInDialog(e);
  });
}

// ─── Dialogs ───
const DIALOGS = [ // what lies on top first
  ["confirmToast", clearConfirmToast],
  ["report", report.close],
  ["receiptLightbox", closeLightbox],
  ["receiptViewerModal", closeReceiptViewer], // the photos of the record in the edit form
  ["editTxModal", closeEditModal], // a record of a budget, a day or a wallet
  ["categoryModal", budgets.closeForm],
  ["transferModal", walletsPage.closeTransfer],
  ["paymentModal", debtsPage.closePayment],
  ["walletFormModal", walletsPage.closeForm],
  ["importModal", leaveImport],
  ["sharingModal", sharing.close],
  ["receiptModal", closeReceiptModal],
  ["dayDetailModal", statistics.closeDay],
  ["budgetRecordsModal", budgets.closeRecords],
  ["walletModal", walletsPage.closeWindow],
];
const dialogOnTop = () => DIALOGS.find(([id]) => !document.getElementById(id).hidden);
const focusBefore = {}; // where the focus was when it moved into a dialog, by the dialog's id

function closeTopmost() {
  const [id, close] = dialogOnTop() ?? [];
  if (id) {
    close();
    if (!document.getElementById(id).hidden) return; // it asks first
    if (focusBefore[id]?.isConnected) focusBefore[id].focus({ preventScroll: true });
    delete focusBefore[id];
  } else if (!els.assistantPanel.hidden) assistant.toggle(false);
}

/** Tab goes round inside the dialog on top, not to the page behind it. */
function keepFocusInDialog(e) {
  const [id] = dialogOnTop() ?? [];
  if (!id) return;
  const dialog = document.getElementById(id);
  const stops = [...dialog.querySelectorAll("button, input, select, textarea, [tabindex='0']")].filter((el) => !el.disabled && isShown(el) &&
    // Of a group of radio buttons only the picked one is a stop.
    (el.type !== "radio" || el.checked || !dialog.querySelector(`input[name="${el.name}"]:checked`)));
  const at = document.activeElement;
  if (dialog.contains(at) && at !== (e.shiftKey ? stops[0] : stops[stops.length - 1])) return;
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
  budgets.renderHint();
  updateBudgetAlertsUi();
  reminders.languageChanged();
  updateAutoCategorySuggestion();
  receipts.renderPending();
  if (uid) {
    setAuthStatus(t("Signed in: {label}", { label: authUserLabel || t("Signed in") }));
    sharing.render();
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
  statistics.fillYears();
  move(els.statsYear, filledMonth.slice(0, 4), month.slice(0, 4));
  const changed = filledDay !== "" && filledDay !== day;
  filledDay = day;
  filledMonth = month;
  return changed;
}

/** On a new day, moves the default dates on and draws again what depends on the date. */
function catchUpWithDay() {
  const moveBudgetForm = budgets.beforeNewDay();
  if (!fillDefaultDates()) return;
  moveBudgetForm();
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
  backToToday();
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
  updateDayButtons();
  wireEvents();
  assistant.wire();
  report.wire();

  // An iPhone home-screen app is usually resumed rather than reloaded, so catch up when it
  // comes back: with the day, and with recurring transactions that came due meanwhile.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    catchUpWithDay();
    backToToday();
    updateBudgetAlertsUi(); // allowed or not in the phone's settings meanwhile
    reminders.resumed();
    recurring.autoRun({ force: true });
  });
  everyMinute();
  window.addEventListener("online", () => recurring.autoRun({ force: true }));
  onDatabaseError((error) => onUncaught({ error }));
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
    if (me) {
      if (user?.uid !== me) startOver();
      return;
    }
    if (!user) {
      reminders.signedOut();
      sharing.signedOut();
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
