// Stateless helper functions shared across the app.
// These intentionally have no dependency on app state (DOM, Firebase, globals),
// which makes them easy to test and safe to reuse.

/** Today's date as a YYYY-MM-DD string (local time). */
export function todayISO() {
  return dateObjToISO(new Date());
}

/** Convert a Date object to a YYYY-MM-DD string (local time). */
export function dateObjToISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** The day a YYYY-MM-DD string names, at 00:00 local time. (new Date(iso) would be 00:00 UTC.) */
export function dateFromISO(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Current month as a YYYY-MM string. */
export function currentMonthValue(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/** Start of the week (Monday) at 00:00:00. */
export function startOfWeek(date) {
  const d = new Date(date);
  const day = (d.getDay() + 6) % 7; // Mon=0
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - day);
  return d;
}

/** Return a new Date offset by `days` (can be negative). */
export function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Days from one YYYY-MM-DD date to another. */
export function daysBetween(fromISO, toISO) {
  return Math.round((dateFromISO(toISO) - dateFromISO(fromISO)) / 86400000); // rounded: clocks can change in between
}

/** Debounce a function by `ms` milliseconds. */
export function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

/**
 * Spots the second half of a double tap: tells whether `key` (the button, or the item it
 * acts on) was already tapped within the last `ms` milliseconds.
 */
export function doubleTapGuard(ms = 800) {
  let last;
  let at = -Infinity;
  return (key) => {
    const now = performance.now();
    if (key === last && now - at < ms) return true;
    last = key;
    at = now;
    return false;
  };
}

/**
 * Round a money amount to whole cents. Amounts are stored as decimals, so sums
 * drift by tiny fractions (1.01 + 7.19 + 1.80 = 10.000000000000002); round a
 * total before comparing it with a budget or target. Never returns -0.
 */
export function roundMoney(n) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return v === 0 ? 0 : v;
}

/**
 * How many percent of `whole` an amount is; 0 when there is no whole. Worked out in cents:
 * 29 / 100 * 100 is 28.999999999999996, and 110 / 100 * 100 is 110.00000000000001, so
 * rounded down or up they would show as 28% and 111%.
 */
export function percentOf(amount, whole) {
  const cents = (n) => Math.round(Number(n) * 100);
  return cents(whole) ? (cents(amount) * 100) / cents(whole) : 0;
}

/** What an amount is a day over so many days, rounded down. In cents, too: 531.65 over 31 days is 17.15. */
export function perDay(amount, days) {
  return Math.floor(Math.round(amount * 100) / days) / 100;
}

/**
 * Budget for `monthKey` ("YYYY-MM") from a category's per-month budgets: that
 * month's own entry, otherwise the latest earlier month's (a change carries
 * forward until the next change). null when no month at or before it has one.
 */
export function monthlyBudgetFor(monthlyBudgets, monthKey) {
  if (!monthlyBudgets || typeof monthlyBudgets !== "object") return null;
  let bestKey = null;
  for (const [key, value] of Object.entries(monthlyBudgets)) {
    if (!/^\d{4}-\d{2}$/.test(key) || key > monthKey) continue;
    if (value == null || !Number.isFinite(Number(value))) continue;
    if (bestKey === null || key > bestKey) bestKey = key;
  }
  return bestKey === null ? null : Number(monthlyBudgets[bestKey]);
}

/** Parse a value into a positive amount rounded to 2 decimals, or null. */
export function parsePositiveAmount(value) {
  const cents = Math.round(Number(value) * 100);
  return cents > 0 && cents <= MAX_AMOUNT_CENTS ? cents / 100 : null; // also null when it rounds to nothing (0.004)
}

/**
 * Whether `iso` (YYYY-MM-DD) is a day that exists, between 1900 and 2100. A date field on
 * a computer also accepts years like 20226, which nothing else in the app can handle.
 */
export function isRealDate(iso) {
  const m = typeof iso === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m || Number(m[1]) < 1900 || Number(m[1]) > 2100) return false;
  return dateObjToISO(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) === iso;
}

// ── Amount fields ───────────────────────────────────────────────────────────
// Typed the way a bank app takes them: digits come in from the right, so "1001" is
// 10.01. Whoever types a decimal point gets what they typed: "15." is 15.00 and "15.5"
// is 15.50. A field keeps the keys typed so far; these turn them into an amount.

/** The largest amount an amount field takes: 999,999,999.99, in cents. */
const MAX_AMOUNT_CENTS = 99_999_999_999;

/**
 * `keys` with one more key typed, or unchanged when that key does nothing: a second
 * point, a third decimal, a letter, or a digit that would pass the maximum.
 */
export function addAmountKey(keys, key) {
  const k = key === "。" ? "." : key.normalize("NFKC"); // Chinese keyboards: 。 ． １
  if (!/^[\d.]$/.test(k) || (k === "." && keys.includes(".")) || /\.\d\d$/.test(keys)) return keys;
  const next = (keys + k).replace(/^0+(?=\d)/, "");
  return amountKeysToCents(next) > MAX_AMOUNT_CENTS ? keys : next;
}

/** The amount typed so far, in cents: "1001" → 1001, "15.5" → 1550. */
export function amountKeysToCents(keys) {
  const [whole, decimals] = keys.split(".");
  if (decimals === undefined) return Number(whole);
  return Number(whole) * 100 + Number((decimals + "00").slice(0, 2));
}

/** Cents as an amount field shows them: 1001 → "10.01". */
export function centsText(cents) {
  const s = String(cents).padStart(3, "0");
  return `${s.slice(0, -2)}.${s.slice(-2)}`;
}

/**
 * An amount pasted from elsewhere ("RM 1,550.75", "1550", "15,50"), in cents; null when
 * there isn't one, or it is more than an amount field takes. Without decimals it means
 * whole ringgit.
 */
export function pastedAmountCents(text) {
  const joined = String(text ?? "").normalize("NFKC").trim().replace(/(\d)[ '](?=\d{3}(?!\d))/g, "$1"); // 1 234.50
  const found = joined.match(/(^\.)?\d[\d.,]*/);
  if (!found) return null;
  const s = found[0].replace(/[.,]+$/, "");
  // The last separator is the decimal one, unless it can only separate thousands:
  // it is used more than once, or is a lone comma before three digits (1,550).
  const at = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  const thousands = at >= 0 && (s.indexOf(s[at]) !== at || (!s.includes(".") && s.length - at === 4));
  const whole = at < 0 || thousands ? s : s.slice(0, at);
  const decimals = at < 0 || thousands ? "" : s.slice(at + 1);
  const cents = Math.round(Number(`${whole.replace(/[.,]/g, "")}.${decimals}`) * 100);
  return cents > 0 && cents <= MAX_AMOUNT_CENTS ? cents : null;
}

/**
 * A cell of a CSV file. Text that starts like a formula gets a leading ', so a
 * spreadsheet shows it instead of running it.
 */
export function csvCell(value) {
  const s = String(value ?? "");
  return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""')}"`;
}

/**
 * Whether a key press belongs to an input method: the Enter that picks a word on a Chinese
 * keyboard, the Escape that closes its word list. (Safari says so only by keyCode 229.)
 */
export function isComposingKey(e) {
  return !!e.isComposing || e.keyCode === 229;
}

/** Text the way a search compares it: ＧＲＡＢ is grab, and an iPhone's ’ is '. */
export function searchable(text) {
  return String(text ?? "").normalize("NFKC").toLowerCase().replace(/[‘’]/g, "'").trim();
}

/** Trim a value to a clean string. */
export function normalizeText(s) {
  return String(s || "").trim();
}

/** Clamp a number between min and max. */
export function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

/** Escape a string for safe insertion into HTML. */
export function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/**
 * Puts `html` into a box. Whether that changed it: the same again does nothing, as a button may
 * be under a finger just then. Who uses the keyboard stays on the same button or field.
 */
export function fillBox(box, html) {
  if (box.filledWith === html) return false;
  const had = document.activeElement;
  const data = box.contains(had) && had.matches(":focus-visible") ? JSON.stringify(had.dataset) : "{}";
  box.filledWith = html;
  box.innerHTML = html;
  if (data !== "{}") [...box.querySelectorAll(had.tagName)].find((el) => JSON.stringify(el.dataset) === data)?.focus({ preventScroll: true });
  return true;
}

/**
 * Whether it is on the page at all. What is in a section that was folded up isn't, although
 * newer browsers still give it a place and a size.
 */
export function isShown(el) {
  return el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0;
}

/**
 * Inline SVG icon markup referencing a #i-<name> sprite symbol in index.html.
 * Use in template strings, e.g. `${icon("wallet")}` or `${icon("x", "icon-sm")}`.
 */
export function icon(name, cls = "") {
  return `<svg class="icon${cls ? " " + cls : ""}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

/**
 * Parse a comma-separated tag string (Chinese commas and semicolons count too) into a
 * clean, de-duplicated array: "#Work, car" is work and car. Drops empties, caps at 8 tags
 * of 20 chars each.
 */
export function parseTags(value) {
  if (!value) return [];
  const seen = new Set();
  const out = [];
  for (const raw of String(value).split(/[,，、;；]/)) {
    const t = raw.trim().replace(/^[#＃]+\s*/, "").toLowerCase().slice(0, 20);
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
      if (out.length >= 8) break;
    }
  }
  return out;
}

/**
 * What this device remembers between launches, as text (null when nothing is). A browser
 * that blocks site data throws at any use of localStorage: then nothing is remembered.
 */
export function readSetting(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

/** Remembers `value` on this device; null forgets the key. */
export function saveSetting(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // blocked (or full): not remembered
  }
}
