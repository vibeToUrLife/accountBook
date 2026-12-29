// Which way money went, as far as words tell: those above a statement and those of its rows. A
// card's statement counts what is owed, so there the same words may mean the opposite. Pure functions.
import { lettersOf } from "./statement-words.js?v=2";

// ── Whose statement it is ───────────────────────────────────────────────────

const DEBIT_CARD = /(?:my)?debit (?:card|kad)|(?:card|kad) debit/gi;
const CARD = /credit card|kad kredit|card statement|信用卡/i;
const OF_CARD = /card (?:e-?|account )?statement|penyata (?:akaun )?kad|credit limit|had kredit|minimum (?:payment|amount|due)|bayaran minimum|payment due|信用卡.{0,4}(?:[账帳][单單]|[对對][账帳])|最低[还還]款|[还還]款日/i;
const OF_ACCOUNT = /savings|simpanan|current account|akaun semasa|withdraw|pengeluaran|deposit|money (?:in|out)|paid (?:in|out)|e-?wallet|储蓄|活期/i;

/**
 * Whether a statement is one of a credit card: 2 when what stands above it (`head`) says so, 1
 * when a card is only mentioned, 0 when it isn't. "Apply for a credit card today!" stands on that
 * of a savings account, too. `names`: of the columns.
 */
export function cardIn(head, names = "") {
  const text = head.replace(DEBIT_CARD, " ");
  if (OF_ACCOUNT.test(names)) return 0;
  if (OF_CARD.test(text)) return OF_ACCOUNT.test(text) ? 1 : 2;
  return CARD.test(text) && !OF_ACCOUNT.test(text) ? 1 : 0;
}

// ── What a row says ─────────────────────────────────────────────────────────

// "Reload" is money in on an e-wallet's statement, and "TNG RELOAD" money out on a bank's.
const CAME_IN = /\b(?:receiv\w*|(?:transfer|trf|tfr|trsf|duitnow|ibg) (?:from|fr)|refund|cash ?in|cash ?back|earnings?|salary|gaji|dividend?|interest|profit|keuntungan|hibah|credit(?! card)|deposit|reversal)\b|^(?:(?:quick|auto|cash|online)[ -]?)?(?:reload|top ?-?up)\b|收款|退款|充值|收入|利息|工[资資]/i;
const OWN_ACCOUNT = /\b(?:from|fr|to) a\/?c\b/gi; // Maybank: "TRANSFER FR A/C" went out of it, "TRANSFER TO A/C" came in
const WENT_OUT = /\b(?:withdraw\w*|purchases?|sales?|pos|atm|fees?|charges?|caj|bills?|jompay|(?:pay|payment|pymt|paid|transfer|trf|tfr|sent|duitnow) to|bayaran kepada)\b|付款|消[费費]|提[现現]|[转轉]出|手[续續][费費]/i;

const CAME_BACK = /refund|reversal|rebate|cash ?back|waive|(?:credit|\bcr) adj|merchant credit|退款/i;
const THANKS = /thank you|terima kasih|(?:payment|pymt|bayaran)\b.{0,12}\b(?:received|rec'?d|diterima)|[还還]款/i;
const PAYMENT = /payment|\bpymt\b|\bpmt\b|\bpaid\b|bayaran|\bibg\b|\bibft\b|\bgiro\b|autopay/i;
// All else that such a line says. With any other word, it was paid for something with the card:
// ATOME PAYMENT KL, LATE PAYMENT CHARGES, INSTALMENT PAYMENT 3/12.
const ABOUT_IT = new Set(`payment payments pymt pmt pay paid bayaran bayar credit card kad kredit cc visa master mastercard amex bill account akaun auto autopay direct debit giro ibg ibft instant transfer interbank
  online internet mobile app banking bank fpx atm cdm cash cheque chq counter branch kaunter tunai duitnow jompay via by from through at for to your the of on in and made cr ref no
  maybank mu u m mbb mae cimb clicks octo rhb now hong leong hlb hlbb connect public pbe pbb pb ambank amonline uob ocbc hsbc affin alliance bsn citi citibank standard chartered scb aeon islamic rakyat muamalat berhad bhd com my kl kuala lumpur malaysia mys`.split(/\s+/));

/** Whether a row of a card's statement is money that came to it: the bill was paid, or a shop gave it back. */
export const paidToCard = (words) => CAME_BACK.test(words) || THANKS.test(words) || (PAYMENT.test(words) && lettersOf(words).every((word) => ABOUT_IT.has(word)));

/** Which way the words of a row say that money went: 1 in, -1 out, 0 when they don't tell. `card`: as cardIn() has it. */
export function wayOf(said, card) {
  const words = said.replace(OWN_ACCOUNT, " ");
  const cameIn = card === 2 ? paidToCard(words) : CAME_IN.test(words) || (card === 1 && paidToCard(words));
  const wentOut = card !== 2 && WENT_OUT.test(words);
  return cameIn === wentOut ? 0 : cameIn ? 1 : -1;
}

/** How well the directions of rows go with their words: [{ sign, way }]. Most rows of most people are money out. */
export const oddsOf = (rows) => rows.reduce((sum, { sign, way }) => sum + (way ? way * sign * 3 : -sign), 0);
