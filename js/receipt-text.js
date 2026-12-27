// What a scanned receipt says: the amount paid, and a line for the note. Works on the
// text the scanner made of the photo, one line of the receipt per line.

// 28.60, 1,899.00 or 12,50: two decimals. Not a weight (0.512), a rate (6.00%) or a
// piece of a longer number. (No lookbehind: Safari only knows it since iOS 16.4.)
const AMOUNT = /(^|[^\d.,])(\d{1,3}(?:[,.]\d{3})+|\d+)(?:\s?\.\s?|,)(\d{2})(?!\d|\s*%)/g;
// 31.10.2026 14.32 and 2:15 look like amounts too.
const DATE_OR_TIME = /\d{1,4}([./-])\d{1,2}\1\d{2,4}(\s+([01]?\d|2[0-3])[.:][0-5]\d)?|\d{1,2}[.:]\d{2}\s*[ap]\.?m\b/gi;

// Scanners often read O as 0, and L as 1, I or |.
const TOTAL = /T[O0]TA[L1I|]|JUM[L1I|]AH|\bNETT?\b(?!\s*W)|(AMOUNT|AMT|BALANCE)\s+(DUE|PAYABLE)/i;
const OTHER_TOTAL = /SUB|S\/T|QTY|QUANTITY|KUANTITI|SAVING|SAVED|DISC|DISKAUN|EXCL|KECIL|POINT|(T[O0]TA[L1I|]|JUM[L1I|]AH)\W*(SST|GST|TAX|CUKAI|SERVICE|CHANGE)|(SST|GST|TAX)\W*T[O0]TA[L1I|]/i;
const PAYMENT = /\bCASH\b|TUNAI|TENDER|CHANGE|\bBAKI\b|\bPAID\b|VISA|MASTER|AMEX|DEBIT|CREDIT|\b(CARD|KAD|TNG|QR)\b|E-?WALLET|TOUCH\s*.?N|GRABPAY|DUITNOW/i;
const NOT_SPENT = /\bCASH\b|TUNAI|TENDER|CHANGE|\bBAKI\b|BALANCE|\bPAID\b|ROUND|PELARASAN|SAVING|SAVED|DISC|DISKAUN|TAX|SST|GST|CUKAI|POINT/i;

function amountsIn(line) {
  return [...line.replace(DATE_OR_TIME, " ").matchAll(AMOUNT)]
    .map(([, , whole, cents]) => Number(`${whole.replace(/\D/g, "")}.${cents}`))
    .filter((amount) => amount > 0 && amount < 1000000);
}

const largest = (amounts) => (amounts.length ? Math.max(...amounts) : null);

/** The last line that names the total: a rounded one comes after the exact one. */
function totalIn(lines) {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!TOTAL.test(lines[i]) || OTHER_TOTAL.test(lines[i])) continue;
    const own = largest(amountsIn(lines[i]));
    if (own != null) return own;
    // Large print is often read as two lines: "TOTAL", then "RM 28.60".
    const next = lines[i + 1] || "";
    if (/^\W*(RM|MYR)?[\s\d.,*]+$/i.test(next) && amountsIn(next).length) return largest(amountsIn(next));
  }
  return null;
}

function paidIn(lines) {
  // What follows the payment is about something else: change, points, a summary of taxes.
  const payment = lines.findIndex((line) => PAYMENT.test(line) && amountsIn(line).length);
  const total = totalIn(payment < 0 ? lines : lines.slice(0, payment));
  if (total != null) return total;
  // The total is there but can't be read: what was handed over, less the change.
  const last = (words) => lines.filter((line) => words.test(line)).flatMap(amountsIn).pop();
  const paid = last(/\bCASH\b|TUNAI|TENDER/i) - last(/CHANGE|\bBAKI\b/i);
  if (paid > 0) return Math.round(paid * 100) / 100;
  return totalIn(lines) ?? largest(lines.filter((line) => !NOT_SPENT.test(line)).flatMap(amountsIn));
}

/** The first lines that say something: usually the shop. Not the rows of "=" or "*", nor the sums. */
function noteIn(lines) {
  const letters = (line) => (line.replace(/\bRM\b/gi, "").match(/\p{L}/gu) || []).length;
  const isSum = (line) => (TOTAL.test(line) || PAYMENT.test(line)) && amountsIn(line).length;
  return lines.filter((line) => !isSum(line))
    .map((line) => line.replace(/([^\p{L}\p{N}\s])\1{2,}/gu, " ").replace(/\s+/g, " ").trim())
    .filter((line) => letters(line) >= 2)
    .slice(0, 3).join(" ").slice(0, 80).trim();
}

/** `amount` is null and `note` "" when nothing was found. */
export function readReceipt(text) {
  const lines = String(text || "").split("\n").map((line) => line.trim()).filter(Boolean);
  return { amount: paidIn(lines), note: noteIn(lines) };
}
