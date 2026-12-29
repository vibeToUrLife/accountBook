// Receipt photos feature module: the photos picked on the Add Record form, and the
// dialog with a record's photos. Each photo is a document in the record's `receipts`
// subcollection; the record itself carries only how many there are (`receiptCount`).
import { t } from "../i18n.js?v=15"; // query must match app.js so both share one module instance
import { photoUrl } from "../clean.js?v=3";

// Photos per write: each is a few hundred KB at most, which keeps a write well under
// Firestore's request size limit.
const PER_WRITE = 8;

export function createReceipts(ctx) {
  const { icon, escapeHtml, showConfirmToast, showFormError, saveInBackground, deletion, userCollections, firestore } = ctx;
  const { collection, doc, getDocs, deleteDoc, updateDoc, onSnapshot, serverTimestamp, increment, batch, query, orderBy } = firestore;

  let pending = []; // on the Add Record form: { url, ready }, url null while it is made smaller
  let shrinking = Promise.resolve(); // one photo at a time: several big ones at once can crash the page on a phone
  let viewer = null; // the open photo dialog: { tx, photos, partial, adding, problem, stop }

  const recordRef = (txId) => doc(userCollections(ctx.uid).transactions, txId);
  const photosOf = (txRef) => collection(txRef, "receipts");

  // Resize to a max dimension and re-encode as JPEG to keep each image well under
  // Firestore's 1MB document limit. Resolves to null for a file that isn't a readable image.
  async function smallDataUrl(file, maxDim = 1000, quality = 0.7) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = url;
      });
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", quality);
    } catch {
      return null;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function shrink(file) {
    const done = shrinking.then(() => smallDataUrl(file));
    shrinking = done;
    return done;
  }

  /**
   * Adds photos (data URLs) to a record. They are written together with the record's
   * count, so the two can't drift apart. Returns the photos' document references.
   */
  function addPhotos(txRef, dataUrls) {
    const refs = [];
    for (let i = 0; i < dataUrls.length; i += PER_WRITE) {
      const part = dataUrls.slice(i, i + PER_WRITE);
      const writes = batch();
      const first = refs.length;
      for (const dataUrl of part) {
        // Photos added together share one server time: the number in front of the id
        // keeps them in order.
        const ref = doc(photosOf(txRef), `${String(refs.length).padStart(3, "0")}_${doc(photosOf(txRef)).id}`);
        writes.set(ref, { dataUrl, createdAt: serverTimestamp() });
        refs.push(ref);
      }
      writes.update(txRef, { receiptCount: increment(part.length), updatedAt: serverTimestamp() });
      saveInBackground(writes.commit(), refs[first]);
    }
    return refs;
  }

  // --- Add Record form: photos waiting for the record ---
  function renderPending() {
    ctx.keepDraft();
    if (pending.length) document.getElementById("txMore").open = true; // a photo that waits is in sight
    document.getElementById("txReceiptPreview").innerHTML = pending.map(({ url }, i) =>
      `<div class="receipt-thumb${url ? "" : " is-loading"}">
        ${url ? `<img src="${url}" alt="${t("Pending photo {n}", { n: i + 1 })}" data-action="view-pending" />` : ""}
        <button type="button" class="receipt-thumb-remove" data-action="remove-pending" data-idx="${i}" title="${t("Remove")}" aria-label="${t("Remove")}">${icon("x", "icon-sm")}</button>
      </div>`
    ).join("");
  }

  function queuePendingReceipts(fileList) {
    showFormError();
    for (const file of Array.from(fileList || [])) {
      const photo = { url: null, ready: null };
      photo.ready = shrink(file).then((url) => {
        photo.url = url;
        if (!url) {
          if (pending.includes(photo)) showFormError(() => t("A photo couldn't be read. Try another one."));
          pending = pending.filter((p) => p !== photo);
        }
        renderPending();
        return url;
      });
      pending.push(photo);
    }
    renderPending();
  }

  /** The photos on the form that are ready, as data URLs. */
  const pendingPhotos = () => pending.map((p) => p.url).filter(Boolean);

  /** Puts photos back on the form, see draft.js. */
  function putBack(dataUrls) {
    pending = dataUrls.map((url) => ({ url, ready: Promise.resolve(url) }));
    renderPending();
  }

  function removePendingAt(idx) {
    pending.splice(idx, 1);
    renderPending();
  }

  /**
   * Hands the photos to the caller, for the record being saved, and empties the form.
   * One still being made smaller comes as a promise of its data URL (null when it can't
   * be read).
   */
  function takePending() {
    const taken = pending.map((p) => p.url || p.ready);
    pending = [];
    renderPending();
    return taken;
  }

  // Delete all photos of a record.
  async function deleteAllForTx(txId) {
    const snap = await getDocs(photosOf(recordRef(txId)));
    for (const d of snap.docs) await deleteDoc(d.ref);
  }

  // --- The dialog with a record's photos ---
  // Follows the photos live, so what was added or deleted shows at once, offline too.
  function openReceiptViewer(txId) {
    closeReceiptViewer();
    const opened = { tx: recordRef(txId), photos: null, partial: true, adding: 0, problem: "", stop: null };
    viewer = opened;
    let counted = false;
    renderViewer();
    document.getElementById("receiptViewerModal").hidden = false;
    opened.stop = onSnapshot(
      query(photosOf(opened.tx), orderBy("createdAt", "asc")),
      { includeMetadataChanges: true },
      (snap) => {
        opened.photos = snap.docs.map((d) => ({ id: d.id, dataUrl: photoUrl(d.data().dataUrl) }));
        opened.partial = snap.metadata.fromCache;
        renderViewer();
        if (counted || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
        // Earlier versions could leave a wrong number on the paperclip.
        counted = true;
        const record = ctx.transactions.find((x) => x.id === txId);
        if (record && (record.receiptCount || 0) !== snap.size) updateDoc(opened.tx, { receiptCount: snap.size, updatedAt: serverTimestamp() }).catch(() => {});
      },
      () => {
        opened.problem = t("Photos couldn't be loaded. Close this and try again.");
        renderViewer();
      }
    );
  }

  function closeReceiptViewer() {
    viewer?.stop?.();
    viewer = null;
    document.getElementById("receiptViewerModal").hidden = true;
  }

  function renderViewer() {
    const { tx, photos, partial, adding, problem } = viewer;
    const grid = document.getElementById("receiptViewerGrid");
    const count = photos ? photos.length : 0;
    const expected = ctx.transactions.find((x) => x.id === tx.id)?.receiptCount || 0;
    const missing = !photos || (partial && count < expected);

    document.getElementById("receiptViewerStatus").textContent =
      problem ||
      (adding ? t("Adding…")
        : missing ? (navigator.onLine === false ? t("Not all photos can be loaded offline. Try again when you're online.") : t("Loading…"))
        : count === 1 ? t("1 photo")
        : count ? t("{n} photos", { n: count }) : "");

    const html = count
      ? photos.map((p) =>
        `<div class="receipt-thumb">
          <img src="${p.dataUrl}" alt="${t("Photo")}" data-action="view-receipt" />
          <button type="button" class="receipt-thumb-remove" data-action="delete-receipt" data-id="${escapeHtml(p.id)}" title="${t("Delete")}" aria-label="${t("Delete")}">${icon("x", "icon-sm")}</button>
        </div>`).join("")
      : missing || problem ? "" : `<div class="muted small">${t("No photos yet. Add some above.")}</div>`;
    if (viewer.shown !== html) grid.innerHTML = viewer.shown = html;
  }

  // Goes on after the dialog is closed or shows another record: these photos belong to
  // the record it was opened for.
  async function addReceiptsFromViewer(fileList) {
    const files = Array.from(fileList || []);
    const target = viewer;
    if (!target || !files.length) return;
    ctx.keepChanged(target.tx.id);
    target.adding++;
    target.problem = "";
    renderViewer();
    const photos = await Promise.all(files.map(shrink));
    target.adding--;
    addPhotos(target.tx, photos.filter(Boolean));
    if (photos.includes(null)) target.problem = t("A photo couldn't be read. Try another one.");
    if (viewer === target) renderViewer();
  }

  async function deleteReceiptFromViewer(photoId) {
    const target = viewer;
    if (!(await showConfirmToast(t("Delete this photo?")))) return;
    if (viewer !== target || !target.photos.some((p) => p.id === photoId)) return;
    target.photos = target.photos.filter((p) => p.id !== photoId);
    renderViewer();
    const writes = deletion(doc(photosOf(target.tx), photoId));
    writes.update(target.tx, { receiptCount: increment(-1), updatedAt: serverTimestamp() });
    saveInBackground(writes.commit());
  }

  function openLightbox(src) {
    document.getElementById("receiptLightboxImg").src = src;
    document.getElementById("receiptLightbox").hidden = false;
  }

  function closeLightbox() {
    document.getElementById("receiptLightbox").hidden = true;
  }

  return {
    smallDataUrl, renderPending, queuePendingReceipts, removePendingAt, pendingPhotos, putBack, takePending, addPhotos, deleteAllForTx,
    openReceiptViewer, closeReceiptViewer, addReceiptsFromViewer, deleteReceiptFromViewer,
    openLightbox, closeLightbox,
  };
}
