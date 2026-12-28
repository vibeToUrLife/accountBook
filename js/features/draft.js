// The record being typed on Add Record, kept on this device until it is added. An iPhone
// closes a home-screen app in the background whenever it needs the memory; when the app is
// opened again, what was typed and the photos picked for it are still in the form.
import { readSetting, saveSetting, parsePositiveAmount, isRealDate, todayISO } from "../../utils.js?v=14";

// As many photos as fit in this many characters are kept, about ten: localStorage holds
// 5 MB at most, and Firebase needs room in it, too.
const PHOTOS_MAX = 1500000;

/**
 * Whether this is the only page of the app that is open in this browser. With two of them
 * open, the second one would show the same record, and it could be added twice. The page
 * keeps the lock until it is closed.
 */
const isOnlyPage = () => new Promise((resolve) => {
  if (!navigator.locks) return resolve(true); // iOS before 15.4
  navigator.locks.request("accountBook.draft", { ifAvailable: true }, (lock) => {
    resolve(!!lock);
    return lock && new Promise(() => {});
  }).catch(() => resolve(true));
});

export function createDraft(ctx, receipts) {
  const { els } = ctx;
  let key = null; // where the draft is kept; null when it isn't
  let photosKept = []; // the photos kept with it, those that didn't fit included
  let categoryId = null; // the one of the draft put back: the categories may still be on their way

  /** Whether nothing is typed in the form, and no photo picked. */
  const isEmpty = () => parsePositiveAmount(els.txAmount.value) == null && !els.txNote.value.trim() && !els.txTags.value.trim() && !receipts.pendingPhotos().length;

  /** Keeps the form as it is now. Nothing typed, no photo: nothing is kept. */
  function keep() {
    if (!key) return;
    const photos = receipts.pendingPhotos();
    const empty = isEmpty();
    if (empty) categoryId = null;
    saveSetting(key, empty ? null : JSON.stringify({
      categoryId: els.txCategory.value || categoryId,
      type: els.txType.value,
      amount: parsePositiveAmount(els.txAmount.value),
      note: els.txNote.value,
      tags: els.txTags.value,
      walletId: ctx.txWallet.byHand,
      // Not picked: it moves on with the days, as in the form (see fillDefaultDates).
      dateISO: els.txDate.value === todayISO() ? null : els.txDate.value,
    }));

    if (photos.length === photosKept.length && photos.every((url, i) => url === photosKept[i])) return;
    photosKept = photos;
    let room = PHOTOS_MAX;
    const fitting = photos.filter((url) => (room -= url.length) >= 0);
    saveSetting(`${key}.photos`, fitting.length ? JSON.stringify(fitting) : null);
  }

  function read(from) {
    try { return JSON.parse(readSetting(from)); } catch { return null; }
  }

  /** Puts back what was in the form when the app was closed, and keeps the form from now on. */
  async function start() {
    const mine = `accountBook.draft.${ctx.uid}`;
    if (!(await isOnlyPage())) return;
    const draft = read(mine);
    photosKept = read(`${mine}.photos`) || [];
    key = mine;
    const typing = els.txAmount.value || els.txNote.value || els.txTags.value || receipts.pendingPhotos().length;
    if (!draft || typing) return keep();

    categoryId = draft.categoryId;
    if (ctx.categories.some((c) => c.id === categoryId)) els.txCategory.value = categoryId;
    els.txType.value = draft.type === "revenue" ? "revenue" : "expense";
    els.txAmount._bankPrefill(draft.amount || 0);
    els.txNote.value = draft.note || "";
    els.txTags.value = draft.tags || "";
    if (isRealDate(draft.dateISO)) els.txDate.value = draft.dateISO;
    ctx.txWallet.pick(draft.walletId);
    receipts.putBack(photosKept);
    if (draft.tags) els.txMore.open = true;
    ctx.checkForm();
  }

  /** On signing out: nothing of the account stays in a form, in none of the books it uses. */
  function forget() {
    key = null;
    try {
      for (const name of Object.keys(localStorage)) if (name.startsWith("accountBook.draft.")) localStorage.removeItem(name);
    } catch {
      // storage is blocked: there is nothing
    }
  }

  return { start, keep, forget, isEmpty, get categoryId() { return categoryId; } };
}
