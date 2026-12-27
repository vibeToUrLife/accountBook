// Receipts as the scanner (Tesseract) reads them. The first four are its real output for
// photos of receipts laid out like the shops'.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readReceipt } from "../js/receipt-text.js";

const amount = (...lines) => readReceipt(lines.join("\n")).amount;

test("a supermarket, paid in cash: the total, not what was handed over", () => {
  assert.deepEqual(readReceipt(`AEON BIG (M) SDN BHD

(126926-H)

AEON BIG MID VALLEY

SST ID: B16-1808-31043272

31/10/2026 14:32 CASHIER: 0123

MILO ACTIV-GO 1KG 23.90
MAGGI KARI 5S 4.70
TOTAL ITEM(S): 2

SUBTOTAL 28.60
ROUNDING ADJUSTMENT 0.00
TOTAL RM 28.60
CASH RM 50.00
CHANGE RM 21.40
THANK YOU, PLEASE COME AGAIN`), { amount: 28.6, note: "AEON BIG (M) SDN BHD AEON BIG MID VALLEY SST ID: B16-1808-31043272" });
});

test("a total the scanner misread: what was handed over, less the change", () => {
  const receipt = (total) => `99 SPEED MART S/B (519537-X)
03:43PM 575895 31-10-26
4006 MAGI 5'S 79G KARI RM4.70 S
1106 DUTCH LADY 1L RM9.05 Z
TOTAL SALES (INCLUSIVE SST) RM ${total}
CASH RM 20.00
CHANGE RM 2.65
SST SUMMARY AMOUNT (RM) TAX (RM) :
S = 6% 4.43 0.27
Z = 0% 12.65 0.00`;
  assert.equal(readReceipt(receipt("1735")).amount, 17.35);
  assert.equal(readReceipt(receipt("17 .35")).amount, 17.35);
});

test("a mamak: a date and a time with dots are not the amount, Malay words", () => {
  assert.equal(amount("RESTORAN NASI KANDAR PELITA", "Date: 31.10.2026 20.15", "1 x Nasi Kandar Ayam 10.50", "2 x Teh Tarik 4.00", "JUMLAH 14.50", "TUNAI 15.00", "BAKI 0.50"), 14.5);
  assert.equal(amount("KOPITIAM", "31.10.2026 14.32", "NASI LEMAK 9.50"), 9.5);
  assert.equal(amount("JUMLAH ITEM 3", "JUMLAH KECIL 13.00", "JUMLAH BESAR RM12.80", "TUNAI RM20.00", "BAKI RM7.20"), 12.8);
});

test("RM1,000 and more, a discount, and points after the payment", () => {
  assert.equal(amount("SENHENG ELECTRIC (KL) SDN BHD", "SAMSUNG FRIDGE RT38 1,999.00", "DISCOUNT -100.00", "SUB TOTAL 1,899.00", "TOTAL (RM) 1,899.00", "VISA CARD **** 1234 1,899.00", "MEMBER POINTS BALANCE 2,350.00"), 1899);
  assert.equal(amount("TOTAL 1.899,00"), 1899);
  assert.equal(amount("SUBTOTAL 50.00", "VOUCHER 5.00", "TOTAL 45.00"), 45);
});

test("which of several totals", () => {
  assert.equal(amount("TOTAL 28.62", "ROUNDING ADJ -0.02", "NETT TOTAL 28.60", "TUNAI 30.00", "BAKI 1.40"), 28.6);
  assert.equal(amount("TOTAL QTY 3.00", "TOTAL SAVINGS 40.00", "TOTAL (RM) 28.60"), 28.6);
  assert.equal(amount("TOTAL TAX 1.72", "AMOUNT DUE 30.32", "CASH 50.00"), 30.32);
  assert.equal(amount("SUB TOTAL 28.60", "SST 6% 1.72", "TOTAL 30.32", "VISA 30.32", "TAX SUMMARY", "TOTAL 28.60 1.72"), 30.32);
  assert.equal(amount("TOTAL", "RM 28.60", "CASH", "50.00", "CHANGE", "21.40"), 28.6);
  assert.equal(amount("T0TA1 28.60", "CASH 50.00"), 28.6);
  assert.equal(amount("TOTAL 2 ITEMS 28.60", "CASH 50.00"), 28.6);
  assert.equal(amount("ENGINE OIL CHANGE 80.00", "TOTAL 80.00", "CASH 100.00", "CHANGE 20.00"), 80);
});

test("without a total: the largest amount that was spent; no amount: null", () => {
  assert.equal(amount("PETRONAS", "LITRE 24.39 x RM2.05/L", "AMOUNT RM 50.00", "MASTERCARD ****5678"), 50);
  assert.equal(amount("LATTE 14.50", "MUFFIN 9.00", "SST 6.00% 1.41", "CASH 100.00"), 14.5);
  assert.equal(amount("0.512 kg", "Tel 03-2284 1234"), null);
  assert.deepEqual(readReceipt(""), { amount: null, note: "" });
});

test("the note: the first lines that say something, without rows of = or *", () => {
  const { note } = readReceipt(`${"=".repeat(48)}\n**** AEON ****\n12.50\nRM 4.00\nMID VALLEY ------- KL\n${"x ".repeat(80)}`);
  assert.ok(note.startsWith("AEON MID VALLEY KL x x"), note);
  assert.ok(note.length <= 80);
  assert.equal(readReceipt("KEDAI AH HOCK\nBANGSAR\nTOTAL 12.50\nCASH 20.00\nTHANK YOU").note, "KEDAI AH HOCK BANGSAR THANK YOU");
});
