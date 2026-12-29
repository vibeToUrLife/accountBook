// Life Targets feature module.
// A checklist timeline of things you want to achieve (not just money) by a
// certain age. Items are sorted into a timeline by their target age; each can
// be ticked off when achieved, edited in place, or removed.
import { t as tr } from "../i18n.js?v=13"; // query must match app.js so both share one module instance
import { readSetting, saveSetting } from "../../utils.js?v=15";
export function createTargets(ctx) {
  const { icon, escapeHtml, normalizeText, saveInBackground, addItem, deleteWithUndo, userCollections, firestore } = ctx;
  const { updateDoc, doc } = firestore;

  // Id of the target being edited inline (null when nothing is being edited).
  let editingId = null;
  let asOpened = null; // what its fields said then: { text, age }
  // In-progress edit values, preserved so a background re-render (e.g. a
  // Firestore snapshot) doesn't wipe what the user has typed.
  let editDraft = null;
  // Id of the target the draft above belongs to. Without this a draft captured
  // from one row could be replayed into a different row's edit form.
  let editDraftId = null;
  let shown = null; // what the list was last drawn from

  // Remembered on this device, for each account its own.
  const ageKey = () => `accountBook.currentAge.${ctx.uid}`;

  function getCurrentAge() {
    // Earlier versions kept one age for the whole device: it is the first account's.
    const shared = readSetting("accountBook.currentAge");
    if (shared !== null) {
      saveSetting("accountBook.currentAge", null);
      saveSetting(ageKey(), shared);
    }
    const age = parseInt(readSetting(ageKey()), 10);
    return age >= 0 ? age : null;
  }

  function setCurrentAge(value) {
    const age = parseInt(value, 10);
    saveSetting(ageKey(), age >= 0 ? String(age) : null);
    renderTargets();
  }

  function yearsLabel(n) {
    return n === 1 ? tr("1 yr") : tr("{n} yrs", { n });
  }

  function renderTargets() {
    const container = document.getElementById("targetsContainer");
    if (!container) return;

    // Preserve any in-progress edit before we rebuild the list, so a snapshot
    // arriving mid-edit doesn't discard what the user has typed. The draft is
    // tagged with the id of the row currently in the DOM, which is not always
    // editingId: when the user jumps straight to another row's Edit button,
    // editingId already points at the new row while the DOM still shows the
    // old one. Tagging keeps the old row's text from leaking into the new form.
    const liveRow = container.querySelector("[data-action='save-target']");
    const liveId = liveRow ? liveRow.dataset.id : null;
    if (liveId != null) {
      const liveText = container.querySelector("[data-edit-text]");
      const liveAge = container.querySelector("[data-edit-age]");
      if (liveText && liveAge) {
        editDraft = { text: liveText.value, age: liveAge.value };
        editDraftId = liveId;
      }
    }

    const summaryEl = document.getElementById("targetSummary");
    const list = [...ctx.targets];

    if (list.length === 0) {
      editingId = null;
      clearDraft();
      shown = null;
      container.innerHTML =
        `<div class="muted small">${ctx.noneText("targets", tr("No targets yet. Add something you want to achieve above!"))}</div>`;
      if (summaryEl) summaryEl.textContent = "";
      return;
    }

    // If the target being edited vanished (e.g. deleted elsewhere), drop the
    // edit state so we don't render a phantom edit row.
    if (editingId != null && !list.some((t) => t.id === editingId)) {
      editingId = null;
      clearDraft();
    }

    // Sort into a timeline: earliest target age first.
    list.sort((a, b) => (a.age || 0) - (b.age || 0) || (a.text || "").localeCompare(b.text || ""));

    const currentAge = getCurrentAge();
    const doneCount = list.filter((t) => t.done).length;
    const rows = (draft) => list.map((t) => (t.id === editingId ? renderEditRow(t, draft) : renderRow(t, currentAge))).join("");

    if (summaryEl) {
      summaryEl.textContent = tr("{done} of {total} achieved", { done: doneCount, total: list.length });
    }

    // This runs whenever anything in the app changes. If the targets themselves didn't,
    // leave the list alone: a row drawn again loses the keyboard and what is being typed.
    const next = rows(null);
    if (next === shown) return;
    shown = next;

    // Only reuse a draft that belongs to the target being edited; anything else would
    // show another row's unsaved text.
    const active = container.contains(document.activeElement) ? document.activeElement : null;
    const field = ["data-edit-text", "data-edit-age"].find((name) => active?.hasAttribute(name));
    const caret = field && active.selectionStart != null ? [active.selectionStart, active.selectionEnd] : null;
    container.innerHTML = rows(editDraftId === editingId ? editDraft : null);
    const again = field && liveId === editingId && container.querySelector(`[${field}]`);
    if (again) {
      again.focus();
      if (caret) again.setSelectionRange(...caret);
    }
  }

  function renderRow(t, currentAge) {
    const age = t.age || 0;
    const done = !!t.done;

    let when = tr("Age {age}", { age });
    let whenClass = "";
    if (done) {
      when = tr("Age {age} · Achieved", { age });
    } else if (currentAge != null) {
      const diff = age - currentAge;
      if (diff > 0) when = tr("Age {age} · in {years}", { age, years: yearsLabel(diff) });
      else if (diff === 0) { when = tr("Age {age} · this year", { age }); whenClass = "due"; }
      else { when = tr("Age {age} · {years} overdue", { age, years: yearsLabel(-diff) }); whenClass = "overdue"; }
    }

    return `<div class="target-item ${done ? "done" : ""}">
      <div class="target-node">${age}</div>
      <div class="target-body">
        <div class="target-text">${escapeHtml(t.text || tr("Untitled"))}</div>
        <div class="target-when ${whenClass}">${when}</div>
      </div>
      <div class="target-actions">
        <button class="target-check ${done ? "checked" : ""}" type="button"
          data-action="toggle-target" data-id="${escapeHtml(t.id)}"
          aria-label="${done ? tr("Mark as not achieved") : tr("Mark as achieved")}"
          title="${done ? tr("Mark as not achieved") : tr("Mark as achieved")}">
          ${done ? icon("check", "icon-sm") : ""}
        </button>
        <button class="btn btn-secondary btn-small" type="button"
          data-action="edit-target" data-id="${escapeHtml(t.id)}"
          aria-label="${tr("Edit target")}" title="${tr("Edit")}">${icon("edit", "icon-sm")}</button>
        <button class="btn btn-danger btn-small" type="button"
          data-action="delete-target" data-id="${escapeHtml(t.id)}">${tr("Delete")}</button>
      </div>
    </div>`;
  }

  function renderEditRow(t, savedDraft) {
    const draft = savedDraft || { text: t.text || "", age: t.age || "" };
    return `<div class="target-item editing">
      <div class="target-node">${t.age || 0}</div>
      <div class="target-body target-edit-body">
        <input class="target-edit-input" type="text" maxlength="80" data-edit-text
          value="${escapeHtml(String(draft.text))}"
          placeholder="${tr("What do you want to achieve?")}" aria-label="${tr("Target description")}" />
        <input class="target-edit-input target-edit-age" type="number" inputmode="numeric" min="1" max="120" step="1"
          data-edit-age value="${escapeHtml(String(draft.age))}"
          placeholder="${tr("Age")}" aria-label="${tr("Target age")}" />
      </div>
      <div class="target-actions">
        <button class="btn btn-small" type="button"
          data-action="save-target" data-id="${escapeHtml(t.id)}">${tr("Save")}</button>
        <button class="btn btn-secondary btn-small" type="button"
          data-action="cancel-target">${tr("Cancel")}</button>
      </div>
    </div>`;
  }

  function addTarget() {
    const textInput = document.getElementById("targetText");
    const ageInput = document.getElementById("targetAge");
    if (!textInput || !ageInput) return;

    const text = normalizeText(textInput.value);
    const age = Math.floor(Number(ageInput.value));

    if (!text || !Number.isFinite(age) || age < 1) return;

    addItem(userCollections(ctx.uid).targets, { text, age, done: false });

    textInput.value = "";
    ageInput.value = "";
    ageInput.closest("details").open = false;
    textInput.focus();
  }

  function clearDraft() {
    editDraft = null;
    editDraftId = null;
  }

  function focusEditInput() {
    const input = document.querySelector("#targetsContainer [data-edit-text]");
    if (input) { input.focus(); input.select(); }
  }

  // Enter edit mode for a target and focus its description field. Moving to
  // another target discards the unsaved draft of the one being left, exactly as
  // Cancel would.
  function editTarget(targetId) {
    if (!ctx.targets.some((t) => t.id === targetId)) return;
    if (editingId === targetId) { focusEditInput(); return; }
    editingId = targetId;
    const { text, age } = ctx.targets.find((t) => t.id === targetId);
    asOpened = { text, age };
    clearDraft();
    renderTargets();
    focusEditInput();
  }

  function cancelEditTarget() {
    editingId = null;
    clearDraft();
    renderTargets();
  }

  function saveTarget(targetId) {
    const container = document.getElementById("targetsContainer");
    if (!container) return;
    const textInput = container.querySelector("[data-edit-text]");
    const ageInput = container.querySelector("[data-edit-age]");
    if (!textInput || !ageInput) return;

    const text = normalizeText(textInput.value);
    const age = Math.floor(Number(ageInput.value));

    // Invalid input: keep editing so the user can fix it.
    if (!text || !Number.isFinite(age) || age < 1) return;

    // Only what was changed: the other may have been changed on another phone meanwhile.
    const changes = Object.fromEntries(Object.entries({ text, age }).filter(([name, value]) => value !== asOpened[name]));
    const local = ctx.targets.find((t) => t.id === targetId);
    if (local) Object.assign(local, changes);
    cancelEditTarget();

    const { targets: targetsCol } = userCollections(ctx.uid);
    if (Object.keys(changes).length) saveInBackground(updateDoc(doc(targetsCol, targetId), changes));
  }

  function toggleTarget(targetId) {
    const target = ctx.targets.find((t) => t.id === targetId);
    if (!target) return;
    const { targets: targetsCol } = userCollections(ctx.uid);
    saveInBackground(updateDoc(doc(targetsCol, targetId), { done: !target.done }));
  }

  function deleteTarget(targetId) {
    const { targets: targetsCol } = userCollections(ctx.uid);
    return deleteWithUndo({
      ref: doc(targetsCol, targetId),
      find: () => ctx.targets.find((t) => t.id === targetId),
      question: tr("Delete this target?"),
      done: tr("Target deleted. Undo?"),
    });
  }

  return {
    renderTargets,
    addTarget,
    toggleTarget,
    deleteTarget,
    editTarget,
    cancelEditTarget,
    saveTarget,
    setCurrentAge,
    getCurrentAge,
  };
}
