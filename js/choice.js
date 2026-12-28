// One of a few, picked with a single tap: radio buttons drawn as buttons. For the rest of the
// app the box around them works like a <select>: it has a `value`, "change" comes from it, and
// a value that isn't there leaves nothing picked.
import { escapeHtml, fillBox } from "../utils.js?v=14";

export function asChoice(box) {
  const buttons = () => [...box.querySelectorAll("input[type=radio]")];
  Object.defineProperty(box, "value", {
    get: () => buttons().find((b) => b.checked)?.value ?? "",
    set: (value) => { for (const b of buttons()) b.checked = b.value === value; },
  });
  box.focus = () => (buttons().find((b) => b.checked) ?? buttons()[0])?.focus();
  return box;
}

/**
 * Puts `options` ([{ value, text, colour, extra }]) into the box, and `end` (HTML) after them,
 * keeping what is picked. An `extra` one only shows when it is picked, or when the box has the
 * class "all".
 */
export function fillChoice(box, options, end = "") {
  const html = options.map(({ value, text, colour, extra }) => `<label class="chip${extra ? " extra" : ""}">
      <input type="radio" name="${box.id}" value="${escapeHtml(value)}" />
      <span class="chip-face">${colour ? `<i class="cat-dot" style="background:${colour}"></i>` : ""}<span>${escapeHtml(text)}</span></span>
    </label>`).join("") + end;
  const picked = box.value;
  if (fillBox(box, html)) box.value = picked;
}
