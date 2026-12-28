import { test } from "node:test";
import assert from "node:assert/strict";
import { readAmount, readCsv, readDate, readStatement } from "../js/statement.js";
import { itemsOf, kindOf, textOf } from "../js/statement-file.js";

const today = "2024-11-20";
/** What was read, a line each: "2024-10-01 -12.50 KFC". */
const lines = ({ rows }) => rows.map((r) => `${r.dateISO} ${r.type === "expense" ? "-" : "+"}${r.amount.toFixed(2)} ${r.text}`);
const csv = (text) => readStatement({ rows: readCsv(text) }, { today });

/**
 * A page of a PDF from lines of [y, [x, text], …]. A text that starts with ">" ends at x, as
 * amounts do. Each letter is 5 wide.
 */
const page = (...rows) => rows.flatMap(([y, ...texts]) => texts.map(([x, said]) => {
  const text = said.replace(/^>/, "");
  return { text, y, x: said === text ? x : x - text.length * 5, width: text.length * 5, size: 9 };
}));
const pdf = (...pages) => readStatement({ pages }, { today });

// ── Amounts and dates ───────────────────────────────────────────────────────

test("amounts in all the ways that statements write them", () => {
  const all = { "1,234.56": [1234.56, 0], "RM12.50": [12.5, 0], "-12.50": [12.5, -1], "12.50-": [12.5, -1], "(12.50)": [12.5, -1], "- RM 12.50": [12.5, -1], "+3000.00": [3000, 1], "500.00CR": [500, 1], "500.00 DR": [500, -1], "¥32.50": [32.5, 0], "1.234,56": [1234.56, 0], "-12,50": [12.5, -1], ".50": null, "12/10": null, KFC: null, "": null };
  for (const [text, is] of Object.entries(all)) {
    const read = readAmount(text);
    assert.deepEqual(read && [read.value, read.sign], is, text);
  }
});

test("dates in all the ways that statements write them", () => {
  const all = { "2024-10-05 12:30": [2024, 10, 5], "05/10/2024": [2024, 10, 5], "05/10/24": [2024, 10, 5], "5 Oct 2024": [2024, 10, 5], "05OCT": [null, 10, 5], "5 Ogos 2024": [2024, 8, 5], "31 Dis": [null, 12, 31], "Oct 5, 2024": [2024, 10, 5], "28/12": [null, 12, 28], "2024年10月5日": [2024, 10, 5], 20241005: [2024, 10, 5], "12.50": null, "99/99/2024": null, KFC: null };
  for (const [text, is] of Object.entries(all)) {
    const read = readDate(text);
    assert.deepEqual(read && [read.y, read.m, read.d], is, text);
  }
});

// ── CSV files ───────────────────────────────────────────────────────────────

test("a CSV file with one amount and the balance; what stands before and after the table doesn't matter", () => {
  const read = csv(`Account Number,1122334455\nStatement Period,01/10/2024 - 31/10/2024\n\nDate,Description,Amount,Balance\n01/10/2024,KFC,-12.50,987.50\n02/10/2024,"SALARY, ""OCT""",+3000.00,3987.50\n03/10/2024,GRAB,-8.90,3978.60\nTotal,,2978.60,`);
  assert.deepEqual(lines(read), ["2024-10-01 -12.50 KFC", '2024-10-02 +3000.00 SALARY, "OCT"', "2024-10-03 -8.90 GRAB"]);
  assert.deepEqual([read.adds, read.certain, read.closing, read.accounts], [true, true, { amount: 3978.6, dateISO: "2024-10-03" }, 1]);
});

test("a column each for money in and out, in any order, in Malay and in Chinese", () => {
  assert.deepEqual(lines(csv("Transaction Date,Transaction Description,Deposit,Withdrawal,Balance\n2024-10-01,TEALIVE,0.00,12.50,87.50\n2024-10-02,REFUND,5.00,0.00,92.50")), ["2024-10-01 -12.50 TEALIVE", "2024-10-02 +5.00 REFUND"]);
  assert.deepEqual(lines(csv("Tarikh,Butiran,Debit (RM),Kredit (RM),Baki (RM)\n01/10/2024,PINDAHAN KE ALI,50.00,,950.00\n02/10/2024,GAJI,,2500.00,3450.00")), ["2024-10-01 -50.00 PINDAHAN KE ALI", "2024-10-02 +2500.00 GAJI"]);
  const wechat = csv("微信支付账单明细\n起始时间：[2024-10-01 00:00:00] 终止时间：[2024-10-31 23:59:59]\n\n交易时间,交易类型,交易对方,商品,收/支,金额(元),当前状态\n2024-10-31 12:30:45,商户消费,麦当劳,餐饮,支出,¥32.50,支付成功\n2024-10-30 08:00:00,微信红包,张三,/,收入,¥8.88,已存入零钱");
  assert.deepEqual(lines(wechat), ["2024-10-30 +8.88 张三", "2024-10-31 -32.50 麦当劳 餐饮"], "the oldest first");
});

test("other separators, and a comma before the cents", () => {
  assert.deepEqual(lines(csv("Date;Details;Amount\n01.10.2024;REWE;-1.012,50\n14.10.2024;ALDI;-2,50")), ["2024-10-01 -1012.50 REWE", "2024-10-14 -2.50 ALDI"]);
  assert.deepEqual(lines(csv("Date\tParticulars\tAmount\tDR/CR\n1 Oct 2024\tKFC\t12.50\tDR\n2 Oct 2024\tSALARY\t3,000.00\tCR")), ["2024-10-01 -12.50 KFC", "2024-10-02 +3000.00 SALARY"]);
});

test("a file without names of columns is read by what is in them", () => {
  const read = csv("01/10/2024,KFC,12.50,87.50\n02/10/2024,TOP UP,50.00,137.50\n05/10/2024,GRAB,7.50,130.00");
  assert.deepEqual([lines(read), read.adds], [["2024-10-01 -12.50 KFC", "2024-10-02 +50.00 TOP UP", "2024-10-05 -7.50 GRAB"], true]);
  assert.equal(read.rows[0].sure, false, "nothing before it to compare its balance with");
  assert.equal(read.rows[1].sure, true);
});

test("a card's own file may count purchases up and payments down", () => {
  assert.deepEqual(lines(csv("Date,Description,Amount\n10/25/2024,UNIFI,99.00\n10/13/2024,SHOPEE,45.60\n10/14/2024,GRAB,12.00\n10/15/2024,KFC,22.00\n10/03/2024,PAYMENT RECEIVED - THANK YOU,-500.00")),
    ["2024-10-03 +500.00 PAYMENT RECEIVED - THANK YOU", "2024-10-13 -45.60 SHOPEE", "2024-10-14 -12.00 GRAB", "2024-10-15 -22.00 KFC", "2024-10-25 -99.00 UNIFI"], "and 10/25 says that the month comes first");
});

test("what failed is left out; the category in the file is kept", () => {
  const read = csv("Date,Status,Transaction Type,Description,Amount (RM),Wallet Balance\n31/10/2024,Success,Payment,TEALIVE SS15,RM12.50,RM37.50\n30/10/2024,Failed,Payment,SHOPEE,RM99.00,RM50.00\n30/10/2024,Success,Reload,Quick Reload,RM50.00,RM50.00");
  assert.deepEqual([lines(read), read.adds], [["2024-10-30 +50.00 Quick Reload", "2024-10-31 -12.50 TEALIVE SS15"], true]);
  assert.deepEqual(csv('"Date","Type","Category","Amount","Note"\n"2024-10-05","Expense","Food","12.50","lunch"\n"2024-10-06","Income","Salary","3000.00",""').rows.map((r) => [r.type, r.category, r.text]), [["expense", "Food", "lunch"], ["revenue", "Salary", ""]]);
});

test("an amount that doesn't fit the balance is noticed", () => {
  const read = csv("Date,Description,Debit,Credit,Balance\n01/10/2024,KFC,12.50,,987.50\n02/10/2024,GRAB,8.90,,900.00\n03/10/2024,TEALIVE,10.00,,890.00");
  assert.deepEqual([read.rows.length, read.adds, read.closing], [3, false, null]);
});

test("a file with no transactions gives none", () => {
  for (const text of ["", "a,b,c\n1,2,3", "Hello,\nthis is a letter. 01/02/2024 we met.\nBye", "{\"a\": 1}"]) assert.deepEqual(csv(text).rows, [], text);
});

// ── PDF pages ───────────────────────────────────────────────────────────────

const NAMED = [[126, [60, "TARIKH MASUK"], [170, "BUTIR URUSNIAGA"], [400, "JUMLAH URUSNIAGA"], [500, "BAKI PENYATA"]], [136, [60, "ENTRY DATE"], [170, "TRANSACTION DESCRIPTION"], [400, "TRANSACTION AMOUNT"], [500, "STATEMENT BALANCE"]]];

test("a bank's statement: the sign after the amount, more about it on the next lines, and totals", () => {
  const read = pdf(page([60, [380, "STATEMENT DATE : 31/10/24"]], ...NAMED,
    [152, [170, "BEGINNING BALANCE"], [570, ">1,000.00"]],
    [166, [48, "01/10/24"], [170, "PAYMENT VIA MYDEBIT"], [470, ">12.50-"], [570, ">987.50"]], [176, [176, "MCDONALDS-KOTA RAYA"]], [186, [176, "2024100512345678"]],
    [199, [48, "02/10/24"], [170, "TRANSFER TO A/C"], [470, ">3,000.00+"], [570, ">3,987.50"]], [209, [176, "SALARY OCT"]]),
  page(...NAMED, [152, [48, "03/10/24"], [170, "SALE DEBIT"], [470, ">8.90-"], [570, ">3,978.60"]], [162, [176, "GRAB RIDES-EC"]],
    [190, [170, "ENDING BALANCE :"], [570, ">3,978.60"]], [202, [170, "TOTAL DEBIT :"], [570, ">21.40"]],
    [760, [48, "Perhatian / Note"]], [770, [48, "All items will be considered correct."]]));
  assert.deepEqual(lines(read), ["2024-10-01 -12.50 MCDONALDS-KOTA RAYA", "2024-10-02 +3000.00 TRANSFER TO A/C SALARY OCT", "2024-10-03 -8.90 GRAB RIDES-EC"]);
  assert.deepEqual([read.adds, read.closing, read.rows.every((r) => r.sure)], [true, { amount: 3978.6, dateISO: "2024-10-03" }, true]);
  assert.match(read.rows[0].said, /MYDEBIT/, "all of what it says is kept beside the note");
});

test("a card's statement: only the payment is marked, and the dates have no year", () => {
  const read = readStatement({ pages: [page([40, [40, "CREDIT CARD STATEMENT"]], [50, [40, "Statement Date 08 Jan 2024"]],
    [100, [40, "Transaction Date"], [140, "Posting Date"], [230, "Description"], [470, "Amount (RM)"]],
    [115, [230, "PREVIOUS BALANCE"], [530, ">500.00"]],
    [130, [40, "28 DEC"], [140, "30 DEC"], [230, "SHOPEE KUALA LUMPUR MY"], [530, ">45.60"]],
    [145, [40, "03 JAN"], [140, "05 JAN"], [230, "PAYMENT RECEIVED"], [530, ">500.00CR"]],
    [160, [40, "04 JAN"], [140, "05 JAN"], [230, "NEW BALANCE KLCC"], [530, ">310.00"]],
    [175, [230, "NEW BALANCE"], [530, ">355.60"]])] }, { today: "2024-01-20" });
  assert.deepEqual(lines(read), ["2023-12-28 -45.60 SHOPEE", "2024-01-03 +500.00 PAYMENT RECEIVED", "2024-01-04 -310.00 NEW BALANCE KLCC"], "a shop called New Balance isn't the new balance");
});

test("amounts under names that stand to their left, and the latest first", () => {
  const read = pdf(page([100, [40, "Date"], [120, "Details"], [300, "Withdrawal"], [380, "Deposit"], [460, "Balance"]],
    [120, [40, "05 Oct 2024"], [120, "GRAB"], [370, ">7.50"], [530, ">80.00"]],
    [135, [40, "02 Oct 2024"], [120, "REFUND LAZADA"], [445, ">50.00"], [530, ">87.50"]],
    [150, [40, "01 Oct 2024"], [120, "KFC"], [370, ">12.50"], [530, ">37.50"]]));
  assert.deepEqual([lines(read), read.adds, read.closing], [["2024-10-01 -12.50 KFC", "2024-10-02 +50.00 REFUND LAZADA", "2024-10-05 -7.50 GRAB"], true, { amount: 80, dateISO: "2024-10-05" }]);
});

test("an e-wallet's history, with the date in the middle of what is said", () => {
  const row = (y, date, before, after, amount, balance) => [[y - 9, [200, before]], [y, [40, date], [110, "Success"], [450, `>RM${amount}`], [540, `>RM${balance}`]], [y + 9, [200, after]]];
  const read = pdf(page([100, [40, "Date"], [110, "Status"], [200, "Details"], [400, "Amount (RM)"], [480, "Wallet Balance"]],
    ...row(130, "31/10/2024", "TEALIVE", "SS15", "12.50", "37.50"), ...row(170, "30/10/2024", "Quick Reload", "via GO+", "50.00", "50.00"), ...row(210, "29/10/2024", "KFC", "KLCC", "8.00", "0.00")));
  assert.deepEqual(lines(read), ["2024-10-29 -8.00 KFC KLCC", "2024-10-30 +50.00 Quick Reload via GO+", "2024-10-31 -12.50 TEALIVE SS15"]);
});

test("two accounts in one file are told apart", () => {
  const names = (y) => [y, [40, "Date"], [120, "Description"], [300, "Debit"], [380, "Credit"], [460, "Balance"]];
  const read = pdf(page(names(100), [115, [40, "01/10/2024"], [120, "KFC"], [330, ">12.50"], [500, ">87.50"]], [130, [40, "02/10/2024"], [120, "GRAB"], [330, ">7.50"], [500, ">80.00"]],
    names(200), [215, [40, "01/10/2024"], [120, "TRANSFER"], [410, ">500.00"], [500, ">2,500.00"]], [230, [40, "03/10/2024"], [120, "RENT"], [330, ">900.00"], [500, ">1,600.00"]]));
  assert.deepEqual([read.accounts, read.adds, read.closing], [2, true, null]);
  assert.deepEqual(read.rows.map((r) => `${r.text} ${r.account}`), ["KFC 0", "TRANSFER 1", "GRAB 0", "RENT 1"]);
});

test("a date that can't be read isn't taken from the line above", () => {
  const read = pdf(page([100, [40, "Date"], [120, "Description"], [300, "Debit"], [380, "Credit"], [460, "Balance"]],
    [115, [40, "01/10/2024"], [120, "KFC"], [330, ">12.50"], [500, ">87.50"]], [130, [40, "0?/1?/2024"], [120, "GRAB"], [330, ">7.50"], [500, ">80.00"]]));
  assert.deepEqual([lines(read), read.adds], [["2024-10-01 -12.50 KFC"], false]);
});

// ── The file itself ─────────────────────────────────────────────────────────

const bytes = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));

test("what a file is, by how it starts and not by its name", () => {
  const all = { "%PDF-1.7\n": "pdf", "\n\n%PDF-1.4": "pdf", "PK\x03\x04\x14": "excel", "\xd0\xcf\x11\xe0\xa1": "old-excel", "\xff\xd8\xff\xe0": "picture", "\x89PNG\r\n": "picture", "\0\0\0\x18ftypheic": "picture", "<html><table>": "page", "  <!DOCTYPE html>": "page", "Date,Amount\n": "text", "": "text" };
  for (const [start, kind] of Object.entries(all)) assert.equal(kindOf(bytes(start)), kind, JSON.stringify(start));
});

test("a text file in Unicode, in Chinese and from Windows", () => {
  assert.equal(textOf(new TextEncoder().encode("\ufeff日期,金额")), "日期,金额");
  assert.equal(textOf(Uint8Array.of(0xff, 0xfe, 0xe5, 0x65, 0x1f, 0x67)), "日期");
  assert.equal(textOf(Uint8Array.of(0xc8, 0xd5, 0xc6, 0xda, 0x2c, 0x31)), "日期,1", "GB 18030, as Alipay saves it");
  assert.equal(textOf(bytes("CAF\xc9,1")), "CAFÉ,1");
});

test("text on a page that is stored on its side is found where it is seen; a mark across it is left out", () => {
  const item = (str, transform) => ({ str, width: 20, height: 9, transform });
  const upright = itemsOf({ items: [item("KFC", [9, 0, 0, 9, 40, 700]), item("COPY", [6, 6, -6, 6, 200, 400]), item(" ", [9, 0, 0, 9, 60, 700])] }, { transform: [1, 0, 0, -1, 0, 842] });
  assert.deepEqual(upright.map(({ text, x, y }) => [text, x, y]), [["KFC", 40, 142]]);
  const turned = itemsOf({ items: [item("KFC", [0, 9, -9, 0, 142, 40])] }, { transform: [0, 1, 1, 0, 0, 0] });
  assert.deepEqual(turned.map(({ text, x, y }) => [text, x, y]), [["KFC", 40, 142]]);
});
