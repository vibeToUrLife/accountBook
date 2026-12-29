// Quick Templates feature module. Reads/writes the form via ctx.els.
import { t as tr } from "../i18n.js?v=13"; // query must match app.js so both share one module instance
import { isRealDate, doubleTapGuard } from "../../utils.js?v=15";

export function createTemplates(ctx) {
  const { els, money, escapeHtml, todayISO, normalizeText, parsePositiveAmount, categoryLabel, showFormError, showUndoToast, saveInBackground, addItem, deletion, deleteWithUndo, userCollections, firestore } = ctx;
  const { doc } = firestore;
  const tappedTwice = doubleTapGuard();

  function renderTemplates() {
    // Chips on the Add Record screen
    if (els.templateChips && els.templateChipsWrap) {
      if (!ctx.templates.length) {
        els.templateChips.innerHTML = "";
        els.templateChipsWrap.hidden = true;
      } else {
        els.templateChipsWrap.hidden = false;
        els.templateChips.innerHTML = ctx.templates.map((t) =>
          `<button type="button" class="template-chip" data-action="apply-template" data-id="${escapeHtml(t.id)}">${escapeHtml(t.label || t.note || t.categoryName || tr("Template"))}</button>`
        ).join("");
      }
    }

    // Management list in Settings
    if (els.templateManageList) {
      if (!ctx.templates.length) {
        els.templateManageList.innerHTML = `<div class="muted small">${ctx.noneText("templates", tr("No templates yet."))}</div>`;
      } else {
        els.templateManageList.innerHTML = ctx.templates.map((t) => {
          const typeLabel = t.type === "revenue" ? tr("Revenue") : tr("Expense");
          const amt = t.amount ? money(t.amount) : "";
          return `<div class="template-manage-item">
            <span class="template-manage-info">${escapeHtml(t.label || t.note || tr("Template"))} — ${escapeHtml(categoryLabel(t))} · ${typeLabel}${amt ? " · " + amt : ""}</span>
            <button type="button" class="btn btn-danger btn-small" data-action="delete-template" data-id="${escapeHtml(t.id)}">${tr("Delete")}</button>
          </div>`;
        }).join("");
      }
    }
  }

  function saveCurrentAsTemplate() {
    if (tappedTwice("save")) return;
    const category = ctx.categories.find((c) => c.id === els.txCategory.value);
    if (!category) return showFormError(() => tr("Pick a category before saving a template."));

    const type = els.txType.value === "revenue" ? "revenue" : "expense";
    const amount = parsePositiveAmount(els.txAmount.value) || 0;
    const note = normalizeText(els.txNote.value);
    const walletId = ctx.txWallet.value;
    if (ctx.templates.some((x) => x.categoryId === category.id && x.type === type && (x.amount || 0) === amount && (x.note || "") === note && x.walletId === walletId)) {
      return showFormError(() => tr("You already have this template."));
    }
    showFormError();

    const ref = addItem(userCollections(ctx.uid).templates, {
      label: (note || category.name).slice(0, 40),
      categoryId: category.id,
      categoryName: category.name,
      type,
      amount,
      note,
      ...(walletId === undefined ? {} : { walletId }),
    });
    showUndoToast({ message: tr("Template saved."), onUndo: () => saveInBackground(deletion(ref).commit()) });
  }

  // A template with an amount is recorded in one tap (the "Saved" toast offers
  // Undo), on the date in the form. One without an amount fills the form so the
  // amount can be typed.
  function applyTemplate(id) {
    const t = ctx.templates.find((x) => x.id === id);
    if (!t) return;
    const hasCategory = ctx.categories.some((c) => c.id === t.categoryId);
    const dateISO = isRealDate(els.txDate.value) ? els.txDate.value : todayISO();
    const type = t.type === "revenue" ? "revenue" : "expense";
    const walletId = t.walletId && ctx.arrived("wallets") && !ctx.walletName(t) ? "" : t.walletId; // in none if its wallet was deleted, undefined for the usual one
    if (hasCategory && t.amount > 0) {
      if (tappedTwice(id)) return;
      ctx.saveTransaction({ categoryId: t.categoryId, type, amount: t.amount, note: t.note || "", dateISO, walletId });
      return;
    }
    // Its category was deleted: ask, rather than record it under whatever was selected.
    els.txCategory.value = hasCategory ? t.categoryId : "";
    showFormError(() => (hasCategory ? "" : tr("This template's category was deleted. Pick a category.")));
    els.txType.value = type;
    // What it doesn't say stays as it was typed.
    if (t.amount) els.txAmount._bankPrefill(t.amount);
    if (t.note) els.txNote.value = t.note;
    els.txDate.value = dateISO;
    ctx.txWallet.pick(walletId);
    ctx.checkForm();
    (hasCategory ? els.txAmount : els.txCategory).focus();
  }

  function deleteTemplate(id) {
    return deleteWithUndo({
      ref: doc(userCollections(ctx.uid).templates, id),
      find: () => ctx.templates.find((x) => x.id === id),
      question: tr("Delete this template?"),
      done: tr("Template deleted. Undo?"),
    });
  }

  return { renderTemplates, saveCurrentAsTemplate, applyTemplate, deleteTemplate };
}
