import { test } from "node:test";
import assert from "node:assert/strict";
import { readStatement } from "../js/statement.js";
import { readCsv } from "../js/statement-rows.js";
import { readAmount, readDate } from "../js/statement-words.js";
import { itemsOf, kindOf, textOf } from "../js/statement-file.js";

const today = "2024-11-20";
/** What was read, a line each: "2024-10-01 -12.50 KFC". */
const lines = ({ rows }) => rows.map((r) => `${r.dateISO} ${r.type === "expense" ? "-" : "+"}${r.amount.toFixed(2)} ${r.text}`);
const csv = (text) => readStatement({ sheets: [readCsv(text)] }, { today });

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
  const all = { "1,234.56": [1234.56, 0], "RM12.50": [12.5, 0], "-12.50": [12.5, -1], "12.50-": [12.5, -1], "(12.50)": [12.5, -1], "- RM 12.50": [12.5, -1], "+3000.00": [3000, 1], "500.00CR": [500, 1], "500.00 DR": [500, -1], "¥32.50": [32.5, 0], "1.234,56": [1234.56, 0], "-12,50": [12.5, -1], ".50": [0.5, 0], ".35+": [0.35, 1], "-12.50 MYR": [12.5, -1], "12/10": null, KFC: null, "": null };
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
  assert.deepEqual([read.adds, read.certain, read.closing, read.heads.length], [true, true, { amount: 3978.6, dateISO: "2024-10-03" }, 1]);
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

test("a row whose columns nearly touch, so that it comes in one piece, is cut where the columns start", () => {
  const names = [60, [30, "Date"], [75, "Status"], [113, "Transaction Type"], [200, "Reference"], [283, "Description"], [430, "Amount (RM)"], [500, "Wallet Balance"]];
  const read = pdf(page(names,
    [80, [30, "8/10/24"], [75, "Success DuitNow Receive"], [200, "0110171234567890 LIM MEE LING"], [430, "RM5.00"], [500, "RM55.00"]],
    [100, [30, "7/10/24"], [75, "Success"], [113, "Payment"], [200, "202410071234"], [283, "KFC KLCC"], [430, "RM10.00"], [500, "RM50.00"]],
    [120, [30, "6/10/24"], [75, "Success"], [113, "Payment"], [200, "202410061234"], [283, "TEALIVE SS15"], [430, "RM12.00"], [500, "RM60.00"]]));
  assert.deepEqual(lines(read), ["2024-10-06 -12.00 TEALIVE SS15", "2024-10-07 -10.00 KFC KLCC", "2024-10-08 +5.00 LIM MEE LING"]);
});

test("two accounts in one file are told apart", () => {
  const names = (y) => [y, [40, "Date"], [120, "Description"], [300, "Debit"], [380, "Credit"], [460, "Balance"]];
  const read = pdf(page(names(100), [115, [40, "01/10/2024"], [120, "KFC"], [330, ">12.50"], [500, ">87.50"]], [130, [40, "02/10/2024"], [120, "GRAB"], [330, ">7.50"], [500, ">80.00"]],
    names(200), [215, [40, "01/10/2024"], [120, "TRANSFER"], [410, ">500.00"], [500, ">2,500.00"]], [230, [40, "03/10/2024"], [120, "RENT"], [330, ">900.00"], [500, ">1,600.00"]]));
  assert.deepEqual([read.heads.length, read.adds, read.closing], [2, true, null]);
  assert.deepEqual(read.rows.map((r) => `${r.text} ${r.account}`), ["KFC 0", "TRANSFER 1", "GRAB 0", "RENT 1"]);
});

test("a date that can't be read isn't taken from the line above", () => {
  const read = pdf(page([100, [40, "Date"], [120, "Description"], [300, "Debit"], [380, "Credit"], [460, "Balance"]],
    [115, [40, "01/10/2024"], [120, "KFC"], [330, ">12.50"], [500, ">87.50"]], [130, [40, "0?/1?/2024"], [120, "GRAB"], [330, ">7.50"], [500, ">80.00"]]));
  assert.deepEqual([lines(read), read.adds], [["2024-10-01 -12.50 KFC"], false]);
});

// ── Layouts that were read wrongly once ─────────────────────────────────────

const DAY = (n) => `${String(n).padStart(2, "0")}/10/2024`;
/** The rows of a table on a page: [day, text, amount] or [day, text, amount, more], what was left after each at the right. */
const table = (y, names, rows, { before = 1000, out = 390, into = 470, left = 555, step = 12 } = {}) => {
  let has = before;
  return [[y, ...names], ...rows.map(([day, text, amount, ...more], i) => {
    has = Math.round((has + amount) * 100) / 100;
    return [y + 14 + i * step, [40, DAY(day)], [120, text], [amount < 0 ? out : into, `>${Math.abs(amount).toFixed(2)}`], ...(left ? [[left, `>${has.toFixed(2)}`]] : []), ...more];
  })];
};
const BANK = [[40, "Date"], [120, "Description"], [390, ">Debit"], [470, ">Credit"], [555, ">Balance"]];
const THREE = [[1, "KFC KLCC", -12.5], [2, "SALARY ACME", 3000], [3, "GRAB RIDES", -8.9]];
const READ = ["2024-10-01 -12.50 KFC KLCC", "2024-10-02 +3000.00 SALARY ACME", "2024-10-03 -8.90 GRAB RIDES"];

test("words that columns are called by may stand in the first row, too", () => {
  const names = [100, [30, "Date"], [85, "Status"], [130, "Transaction Type"], [225, "Reference"], [285, "Description"], [385, "Details"], [450, "Amount (RM)"], [520, "Wallet Balance"]];
  const row = (y, day, text, details, amount, left) => [y, [30, DAY(day)], [85, "Success"], [130, "Payment"], [225, "2024100512"], [285, text], ...(details ? [[385, details]] : []), [450, `RM${amount}`], [520, `RM${left}`]];
  for (const [text, details] of [["TEALIVE SS15", "QR Payment"], ["Toll Payment", "PLUS"], ["Cash Deposit", "7-Eleven"], ["Refund", "Payment"], ["Reload", "Credit Card"]]) {
    const read = pdf(page(names, row(114, 9, text, details, "10.00", "20.00"), row(126, 8, "KFC KLCC", "", "12.50", "30.00"), row(138, 7, "PARKING", "", "5.00", "42.50")));
    assert.deepEqual([lines(read).map((line) => line.slice(0, 17)), read.adds], [["2024-10-07 -5.00 ", "2024-10-08 -12.50", "2024-10-09 -10.00"], true], text);
    assert.ok(read.rows[2].said.includes(text) && read.rows[2].said.includes(details), read.rows[2].said);
  }
  const cr = pdf(page([40, [40, "CREDIT CARD STATEMENT"]], [100, [40, "Date"], [120, "Description"], [480, ">Amount (RM)"]],
    [114, [40, DAY(5)], [120, "PAYMENT - THANK YOU"], [480, ">500.00"], [500, "CR"]], [126, [40, DAY(6)], [120, "KFC KLCC"], [480, ">12.50"]]));
  assert.deepEqual(lines(cr), ["2024-10-05 +500.00 PAYMENT - THANK YOU", "2024-10-06 -12.50 KFC KLCC"]);
});

test("names at the left of their columns, amounts at the right: with money out only, the balances tell", () => {
  const names = [[40, "Date"], [120, "Description"], [300, "Debit"], [390, "Credit"], [480, "Balance"]];
  const read = pdf(page(...table(100, names, [[1, "KFC KLCC", -12.5], [2, "PETRONAS", -60], [3, "TEALIVE", -8.9]], { out: 382, into: 470 })));
  assert.deepEqual([lines(read), read.adds, read.closing?.amount], [["2024-10-01 -12.50 KFC KLCC", "2024-10-02 -60.00 PETRONAS", "2024-10-03 -8.90 TEALIVE"], true, 918.6]);
});

test("a date column by any name, and money in before money out", () => {
  for (const name of ["Date", "Transaction Time", "Time", "Created At", "Posted On", "Tkh", "时间"]) {
    const rows = `${name},Details,Money In,Money Out,Balance\n01/10/2024 08:00,SALARY,3000.00,,4000.00\n02/10/2024 12:30,KFC,,12.50,3987.50\n03/10/2024 18:00,GRAB,,8.90,3978.60`;
    const is = ["2024-10-01 +3000.00 SALARY", "2024-10-02 -12.50 KFC", "2024-10-03 -8.90 GRAB"];
    assert.deepEqual([lines(csv(rows)), csv(rows).adds], [is, true], name);
    assert.deepEqual(lines(csv(rows.replace(/,[^,]*$/gm, ""))), is, `${name}, without balances`);
  }
});

test("the same amount again and again, the latest first", () => {
  const read = csv("Date,Description,Amount,Balance\n03/10/2024,ALI,500.00,1500.00\n02/10/2024,ALI,500.00,1000.00\n01/10/2024,ALI,500.00,500.00");
  assert.deepEqual(read.rows.map((r) => [r.type, r.sure]), [["expense", false], ["revenue", true], ["revenue", true]], "nothing tells about the first: there may have been 1000.00 before it");
});

test("a payment that names a credit card doesn't make it the statement of one", () => {
  const names = [100, [40, "Date"], [120, "Transaction Type"], [230, "Details"], [470, ">Amount (RM)"], [555, ">Wallet Balance"]];
  const row = (y, day, kind, text, amount, left) => [y, [40, DAY(day)], [120, kind], [230, text], [470, `>RM${amount}`], [555, `>RM${left}`]];
  const read = pdf(page([60, [40, "TNG EWALLET TRANSACTION HISTORY"]], names, row(114, 5, "DuitNow QR", "NASI LEMAK", "8.00", "19.20"), row(126, 3, "Payment", "KFC KLCC", "20.30", "27.20"), row(138, 2, "Payment", "TEALIVE", "12.50", "47.50"), row(150, 1, "Reload", "Credit Card", "50.00", "60.00")));
  assert.deepEqual(read.rows.map((r) => r.type), ["revenue", "expense", "expense", "expense"]);
  assert.equal(read.closing.amount, 19.2);
  assert.deepEqual(read.heads, ["TNG EWALLET TRANSACTION HISTORY"], "nor does what is said about the account have the payments in it");
});

test("lines under the names of the columns that say no more", () => {
  const long = [[1, "TRANSFER TO A/C", -500], [2, "SALE DEBIT", -12.5]];
  for (const under of [[[375, "(RM)"], [455, "(RM)"], [540, "(RM)"]], [[40, "(dd/mm/yy)"]], [[40, "----------"], [120, "-----------"], [360, "-----"]]]) {
    const [names, one, two] = table(100, BANK, long, { step: 40 });
    const down = ([y, ...cells]) => [y + 10, ...cells];
    const read = pdf(page(names, [110, ...under], down(one), [136, [120, "TAN AH KOW"]], [147, [120, "sewa rumah"]], down(two), [176, [120, "KFC KLCC"]], [187, [120, "petang"]]));
    assert.deepEqual(lines(read), ["2024-10-01 -500.00 TRANSFER TO A/C TAN AH KOW sewa rumah", "2024-10-02 -12.50 KFC KLCC petang"], under[0][1]);
  }
});

test("a text that goes on on the next page", () => {
  const top = [40, [40, "MAYBANK STATEMENT OF ACCOUNT"]];
  const foot = (n) => [800, [40, "This is a computer generated statement"], [500, `Page ${n} of 2`]];
  const [names, first] = table(100, BANK, [[1, "TRANSFER TO A/C", -500]]);
  const [, second] = table(100, BANK, [[2, "SALE DEBIT", -12.5]], { before: 500 });
  const read = pdf(page(top, names, first, [126, [120, "TAN AH KOW"]], foot(1)), page(top, names, [114, [120, "sewa rumah"]], [128, ...second.slice(1)], [140, [120, "KFC KLCC"]], foot(2)));
  assert.deepEqual([lines(read), read.adds], [["2024-10-01 -500.00 TRANSFER TO A/C TAN AH KOW sewa rumah", "2024-10-02 -12.50 KFC KLCC"], true]);
});

test("sums below the last transaction, with a name, without one, and with the name above them", () => {
  const sums = [[390, ">21.40"], [470, ">3000.00"]];
  const tails = [[[170, ...sums]], [[170, [120, "PAGE TOTAL"], ...sums]], [[170, [120, "TRANSACTION TURNOVER"], ...sums]], [[170, [300, "Total Withdrawal"], [400, "Total Deposit"]], [182, ...sums]],
    [[170, [120, "NO. OF DEBITS 2"], [390, ">21.40"]], [182, [120, "NO. OF CREDITS 1"], [470, ">3000.00"]]], [[170, [120, "Total deposits protected"], [555, ">250,000.00"]]],
    [[170, [40, "Opening Balance"], [180, "Total Withdrawals"], [300, "Total Deposits"], [440, "Closing Balance"]], [182, [100, ">1,000.00"], [240, ">21.40"], [360, ">3,000.00"], [500, ">3,978.60"]]]];
  for (const tail of tails) {
    const read = pdf(page(...table(100, BANK, THREE), ...tail));
    assert.deepEqual([lines(read), read.adds, read.closing?.amount], [READ, true, 3978.6], JSON.stringify(tail));
  }
  const rows = "Date,Description,Debit,Credit,Balance\n01/10/2024,KFC KLCC,12.50,,987.50\n02/10/2024,SALARY ACME,,3000.00,3987.50\n03/10/2024,GRAB RIDES,8.90,,3978.60";
  for (const tail of [",,21.40,3000.00,", ",TOTAL,21.40,3000.00,3978.60", ",,,,3978.60"]) assert.deepEqual(lines(csv(`${rows}\n${tail}`)), READ, tail);
});

test("what a card's statement asks for is no purchase", () => {
  const card = (above, below) => pdf(page([40, [40, "VISA CREDIT CARD STATEMENT"]], [52, [40, "Statement Date 28 Oct 2024"]], [100, [40, "Date"], [120, "Description"], [555, ">Amount (RM)"]],
    ...above, [126, [40, "05/10"], [120, "SHOPEE"], [555, ">45.60"]], [138, [40, "12/10"], [120, "PAYMENT - THANK YOU"], [555, ">500.00CR"]], ...below));
  const is = ["2024-10-05 -45.60 SHOPEE", "2024-10-12 +500.00 PAYMENT - THANK YOU"];
  for (const said of ["YOUR STATEMENT BALANCE", "AMOUNT DUE", "BAKI PENYATA", "BAYARAN MINIMUM", "AVAILABLE CREDIT", "TOTAL DEBIT THIS MONTH", "本期应还款额"]) assert.deepEqual(lines(card([], [[160, [120, said], [555, ">1,234.50"]]])), is, said);
  for (const said of ["YOUR PREVIOUS STATEMENT BALANCE", "BALANCE B/F", "TAN AH KOW 4321-XXXX-XXXX-1234", "上期账单余额"]) assert.deepEqual(lines(card([[114, [120, said], [555, ">1,234.50"]]], [])), is, said);
});

test("another table below or above the transactions", () => {
  const deposits = [[200, [40, "FIXED DEPOSITS"]], [214, [40, "Deposit No"], [150, "Placement Date"], [250, "Maturity Date"], [350, "Rate (% p.a.)"], [555, ">Principal (RM)"]], [228, [40, "1234567890"], [150, "05/06/2024"], [250, "05/06/2025"], [350, "2.85"], [555, ">10,000.00"]]];
  const box = [[50, [40, "Account"], [150, "Type"], [250, "Date"], [390, ">Credit Limit"], [555, ">Balance (RM)"]], [62, [40, "1140-1234-5678"], [150, "SAVINGS"], [250, "31/10/2024"], [390, ">0.00"], [555, ">3,978.60"]]];
  assert.deepEqual(lines(pdf(page(...table(100, BANK, THREE), ...deposits))), READ);
  const read = pdf(page(...box, ...table(100, BANK, THREE)));
  assert.deepEqual([lines(read), read.adds, read.closing?.amount], [READ, true, 3978.6]);
  assert.match(read.heads[0], /1140-1234-5678 SAVINGS/, "and what is in the box above is known");
});

test("the amount on the last line of the text, in the middle of two, or beside the time", () => {
  const names = [100, [40, "Date"], [120, "Transaction Details"], [390, ">Deposit"], [470, ">Withdrawal"], [555, ">Balance"]];
  assert.deepEqual(lines(pdf(page(names, [116, [40, "01 Oct 2024"], [120, "BALANCE BROUGHT FORWARD"], [555, ">1,000.00"]],
    [128, [40, "05 Oct 2024"], [120, "DUITNOW TRANSFER"]], [138, [120, "TAN AH KOW"]], [148, [120, "sewa rumah"], [470, ">500.00"]], [160, [120, "DEBIT CARD PURCHASE"]], [170, [120, "KFC KLCC"], [470, ">12.50"], [555, ">487.50"]],
    [182, [40, "07 Oct 2024"], [120, "SALARY"]], [192, [120, "ACME SDN BHD"], [390, ">3,000.00"], [555, ">3,487.50"]]))),
  ["2024-10-05 -500.00 DUITNOW TRANSFER TAN AH KOW sewa rumah", "2024-10-05 -12.50 KFC KLCC", "2024-10-07 +3000.00 SALARY ACME SDN BHD"]);
  const middle = (y, day, before, after, amount, left) => [[y, [40, DAY(day)], [120, before]], [y + 5, [470, `>${amount}`], [555, `>${left}`]], [y + 10, [120, after]]];
  assert.deepEqual(lines(pdf(page(names, ...middle(116, 5, "TEALIVE SS15", "PETALING JAYA", "12.50", "987.50"), ...middle(142, 6, "KFC KLCC", "MALL", "20.00", "967.50")))), ["2024-10-05 -12.50 TEALIVE SS15 PETALING JAYA", "2024-10-06 -20.00 KFC KLCC MALL"]);
  assert.deepEqual(lines(pdf(page([100, [40, "Date & Time"], [120, "Description"], [470, ">Amount (RM)"], [555, ">Balance (RM)"]],
    [116, [40, "31 Oct 2024"], [120, "TEALIVE SS15"]], [126, [40, "12:30 PM"], [120, "QR Payment"], [470, ">-12.50"], [555, ">987.50"]], [142, [40, "30 Oct 2024"], [120, "KFC KLCC"]], [152, [40, "08:10 AM"], [120, "Card"], [470, ">-20.00"], [555, ">1,000.00"]]))),
  ["2024-10-30 -20.00 KFC KLCC Card", "2024-10-31 -12.50 TEALIVE SS15 QR Payment"]);
});

test("the year, where rows have none", () => {
  const card = (above, ...rows) => lines(pdf(page([40, [40, "CREDIT CARD STATEMENT"]], ...above, [100, [40, "Date"], [75, "Description"], [555, ">Amount (RM)"]], ...rows.map(([day, text, amount], i) => [114 + i * 12, [40, day], [75, text], [555, `>${amount}`]])))).map((line) => line.slice(0, 10));
  const date = [52, [40, "Statement Date 28 Oct 2024"]];
  assert.deepEqual(card([date], ["04 OCT", "99 SPEEDMART 2041", "12.50"], ["06 OCT", "20 SEN COPY SHOP", "8.00"]), ["2024-10-04", "2024-10-06"], "not the number that the shop's name starts with");
  const one = ["05/10", "KFC", "12.50"];
  assert.deepEqual(card([[30, [40, "Effective 1 March 2023, the service tax is 8%."]], [50, [300, "Statement Date"], [420, "Payment Due Date"]], [60, [300, "28 OCT 2024"], [420, "17 NOV 2024"]]], one), ["2024-10-05"], "the date below its name, not one in a notice");
  assert.deepEqual(card([[50, [40, "Period: 01/08/2024 - 31/10/2024"]]], one), ["2024-10-05"], "three months");
  assert.deepEqual(card([[50, [40, "Statement for December 2022"]]], one), ["2022-10-05"], "an old one");
});

test("rows dated a few days ahead don't make it last year's statement", () => {
  // What was done on a Saturday has the date of the next working day. Around New Year, too.
  const days = (today, ...dates) => readStatement({ sheets: [[["Date", "Description", "Amount"], ...dates.map((date, i) => [date, `SHOP ${"ABC"[i]}`, `-${i + 5}.00`])]] }, { today }).rows.map((row) => row.dateISO);
  assert.deepEqual(days("2026-12-29", "24/12", "28/12", "30/12"), ["2026-12-24", "2026-12-28", "2026-12-30"]);
  assert.deepEqual(days("2026-12-31", "30 Dec", "31 Dec", "04 Jan"), ["2026-12-30", "2026-12-31", "2027-01-04"]);
  assert.deepEqual(days("2027-01-02", "04/01", "31/12", "24/12"), ["2026-12-24", "2026-12-31", "2027-01-04"], "the newest first");
  assert.deepEqual(days("2027-01-10", "30/11", "15/12", "28/12"), ["2026-11-30", "2026-12-15", "2026-12-28"], "months ago");
});

test("CSV files that aren't quite as they should be", () => {
  const rows = (text) => lines(csv(text));
  assert.deepEqual(rows('Date,Description,Amount,Balance\n01/10/2024,KFC,-12.50,987.50\n02/10/2024,LG MONITOR 27" IPS,-600.00,387.50\n03/10/2024,GRAB,-8.90,378.60'), ["2024-10-01 -12.50 KFC", '2024-10-02 -600.00 LG MONITOR 27" IPS', "2024-10-03 -8.90 GRAB"], "a quote in a text");
  assert.deepEqual(rows("Date,Description,Debit,Credit,Balance\n01/10/2024,KFC KLCC,12.50,,987.50\n02/10/2024,SALARY ACME,,3,000.00,3,987.50\n03/10/2024,GRAB RIDES,8.90,,3,978.60"), READ, "a comma in amounts, without quotes");
  assert.deepEqual(rows("Date,Description,Amount (RM),,Balance\n,,Debit,Credit,\n01/10/2024,KFC KLCC,12.50,,987.50\n02/10/2024,SALARY ACME,,3000.00,3987.50\n03/10/2024,GRAB RIDES,8.90,,3978.60"), READ, "names in two lines");
  assert.deepEqual(rows("Account Name,Account Type,Statement Date,Credit Limit,Current Balance\nTAN,VISA,31/10/2024,10000.00,355.60\n\nTransaction Date,Posting Date,Description,Amount\n05/10/2024,06/10/2024,KFC,12.50\n06/10/2024,07/10/2024,GRAB,8.90"), ["2024-10-05 -12.50 KFC", "2024-10-06 -8.90 GRAB"], "a box about the account above");
  assert.deepEqual(rows("Date,Description,Amount\n05/10/2024,KFC,-12.50 MYR\n06/10/2024,GRAB,-8.90 MYR"), ["2024-10-05 -12.50 KFC", "2024-10-06 -8.90 GRAB"], "the currency after the amount");
  for (const name of ["Withdrawal/Deposit", "Debit / Kredit", "Money In/Out", "支出/收入", "收支金额"]) assert.deepEqual(rows(`Date,Description,${name}\n01/10/2024,KFC KLCC,-12.50\n02/10/2024,SALARY ACME,3000.00\n03/10/2024,GRAB RIDES,-8.90`), READ, name);
  for (const text of ["DUITNOW TO ALI BAKI BULAN LEPAS", "TRANSFER AWALUDDIN BAKI SEWA", "上期房租结清"]) assert.deepEqual(rows(`Date,Description,Amount\n01/10/2024,KFC,-12.50\n02/10/2024,${text},-300.00\n03/10/2024,GRAB,-8.90`)[1], `2024-10-02 -300.00 ${text}`, "no balance, but what somebody wrote");
});

test("semicolons or tabs between the columns, and commas in the amounts", () => {
  for (const [name, at] of [["semicolons", ";"], ["tabs", "\t"], ["bars", "|"]]) {
    const rows = [["Opening Balance", "2,000.00"], ["Closing Balance", "4,978.60"], ["Available Balance", "4,978.60"], ["Date", "Description", "Debit", "Credit", "Balance"], ["01/10/2024", "KFC KLCC", "12.50", "", "1,987.50"], ["02/10/2024", "SALARY ACME", "", "3,000.00", "4,987.50"], ["03/10/2024", "GRAB RIDES", "8.90", "", "4,978.60"]];
    assert.deepEqual(lines(csv(rows.map((cells) => cells.join(at)).join("\n"))), READ, name);
  }
});

test("another column before the date", () => {
  for (const [name, one, two] of [["Status", "Completed", "Completed"], ["Reference No", "20241005123456", "20241006123456"], ["No.", "1", "12345"], ["Day", "Mon", "Tue"]]) {
    const read = pdf(page([100, [40, name], [130, "Date"], [220, "Description"], [420, ">Amount (RM)"], [555, ">Balance (RM)"]], [114, [40, one], [130, DAY(5)], [220, "KFC KLCC"], [420, ">-12.50"], [555, ">987.50"]], [128, [40, two], [130, DAY(6)], [220, "SALARY"], [420, ">3,000.00"], [555, ">3,987.50"]]));
    assert.deepEqual([lines(read), read.adds], [["2024-10-05 -12.50 KFC KLCC", "2024-10-06 +3000.00 SALARY"], true], name);
  }
});

test("Wise: the date below its amount, and a history that says OUT and IN", () => {
  const read = pdf(page([60, [40, "MYR statement"]], [72, [40, "1 October 2024 [GMT+08:00] - 31 October 2024 [GMT+08:00]"]], [150, [40, "MYR on 31 October 2024 [GMT+08:00]"], [550, ">1,234.56 MYR"]],
    [180, [40, "Description"], [390, ">Incoming"], [470, ">Outgoing"], [550, ">Amount"]],
    [200, [40, "Card transaction of 23.90 MYR issued by Shopee"], [470, ">-23.90"], [550, ">1,234.56"]], [212, [40, "30 October 2024 Card ending in 1234 Transaction: CARD-1111"]],
    [232, [40, "Received money from LIM BEE"], [390, ">500.00"], [550, ">1,258.46"]], [244, [40, "28 October 2024 Transaction: TRANSFER-2222"]]));
  assert.deepEqual([lines(read).map((line) => line.slice(0, 18)), read.adds, read.closing?.amount], [["2024-10-28 +500.00", "2024-10-30 -23.90 "], true, 1234.56]);
  const history = csv(`ID,Status,Direction,"Created on","Finished on","Source name","Source amount (after fees)","Source currency","Target name","Target amount (after fees)","Target currency",Reference
CARD-1,COMPLETED,OUT,"2024-10-30 12:01:02","2024-10-30 12:01:02","Tan Ah Kow",23.90,MYR,"Shopee",23.90,MYR,
TRANSFER-3,COMPLETED,IN,"2024-10-28 09:00:00","2024-10-28 09:00:00","LIM BEE",500.00,MYR,"Tan Ah Kow",500.00,MYR,
CARD-4,CANCELLED,OUT,"2024-10-27 12:01:02","2024-10-27 12:01:02","Tan Ah Kow",99.00,MYR,"Zalora",99.00,MYR,`);
  assert.deepEqual(lines(history), ["2024-10-28 +500.00 LIM BEE", "2024-10-30 -23.90 Shopee"]);
});

test("a page that is missing is noticed, and isn't another account", () => {
  const [one, two] = [table(100, BANK, [[1, "KFC KLCC", -12.5]]), table(100, BANK, [[16, "SHOPEE", -8]], { before: 788 })];
  const read = pdf(page(...one), page(...two));
  assert.deepEqual([read.heads.length, read.adds, read.closing], [1, false, null]);
  const named = (number, rows) => page([40, [40, `Account No ${number}`]], ...rows);
  assert.equal(pdf(named("1140-1234-5678", one), named("5140-1234-5678", two)).heads.length, 2, "with another number it is one");
});

test("the sheets of an Excel file: an account in each, or notes that say nothing", () => {
  const sheet = (...rows) => [["Date", "Description", "Debit", "Credit", "Balance"], ...rows];
  const [one, two] = [sheet(["01/10/2024", "KFC", "12.50", "", "987.50"], ["02/10/2024", "SALARY", "", "3000.00", "3987.50"]), sheet(["01/10/2024", "SHOPEE", "45.60", "", "954.40"])];
  const read = readStatement({ sheets: [one, two] }, { today });
  assert.deepEqual([read.rows.map((r) => `${r.text} ${r.account}`).sort(), read.adds], [["KFC 0", "SALARY 0", "SHOPEE 1"], true]);
  const notes = Array.from({ length: 9 }, (_, i) => [`${i + 1}.`, "Read this before you call us."]);
  assert.deepEqual(readStatement({ sheets: [notes, two] }, { today }).rows.map((r) => r.text), ["SHOPEE"]);
});

// ── The file itself ─────────────────────────────────────────────────────────

const bytes = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));

// ── Names of columns, and what stands around them ───────────────────────────

const MOVED = [["01/10/2024", "SALARY ACME", 0, 3000], ["02/10/2024", "KFC SS2", 12.5, 0], ["03/10/2024", "GRAB", 8.9, 0]];
const AS_MOVED = ["2024-10-01 +3000.00 SALARY ACME", "2024-10-02 -12.50 KFC SS2", "2024-10-03 -8.90 GRAB"];
/** A CSV file of that, with other `names`, and the balance after each if there is a fifth. */
const moved = (names, { above = "", empty = "" } = {}) => {
  let left = 1000;
  const rows = MOVED.map(([day, text, out, into]) => {
    left += into - out;
    return [day, text, out ? out.toFixed(2) : empty, into ? into.toFixed(2) : empty, ...(names.length > 4 ? [left.toFixed(2)] : [])].join();
  });
  return csv(`${above}${names.join()}\n${rows.join("\n")}\n`);
};

test("a title right above the names of the columns is no part of them", () => {
  const titles = ["DEPOSIT ACCOUNT TRANSACTION HISTORY", "Withdrawals and Deposits", "DEBIT CARD TRANSACTIONS", "Penyata Akaun Simpanan", "Currency,MYR", "Available Balance,MYR", "交易明细"];
  for (const title of titles) for (const above of [`${title}\n`, `${title},,,,\n`]) {
    const read = moved(["Date", "Description", "Debit", "Credit", "Balance"], { above });
    assert.deepEqual([lines(read), read.adds, read.certain], [AS_MOVED, true, true], above);
  }
});

test("two columns with money, by any names", () => {
  const pairs = [["Amount (DR)", "Amount (CR)"], ["DR (RM)", "CR (RM)"], ["Out (RM)", "In (RM)"], ["Amount Out", "Amount In (RM)"], ["Expenses", "Income"], ["Withdrawal (RM)", "Lodgement (RM)"], ["Money Out", "Money In"], ["支出", "收入"]];
  for (const [out, into] of pairs) for (const balance of [[], ["Balance (RM)"]]) for (const empty of balance.length ? ["", "0.00"] : [""]) {
    const read = moved(["Date", "Description", out, into, ...balance], { empty });
    assert.deepEqual([lines(read), read.certain], [AS_MOVED, true], `${out}, ${into}, ${balance}, "${empty}"`);
  }
});

test("a column that isn't known has money in it: it says that something is missing, wherever that row is", () => {
  const rows = ["01/10/2024,SALARY,,3000.00,4000.00", "02/10/2024,KFC,12.50,,3987.50", "03/10/2024,GRAB,8.90,,3978.60"];
  const other = ["01/10/2024,KFC,12.50,,987.50", "02/10/2024,GRAB,8.90,,978.60", "03/10/2024,SALARY,,3000.00,3978.60"];
  for (const list of [rows, other, [...rows].reverse(), [...other].reverse()]) {
    assert.equal(csv(`Date,Description,Debit,Lodged,Balance\n${list.join("\n")}`).adds, false, list[0]);
    for (const end of ["", "\n,Closing Balance,,,3978.60", "\n03/10/2024,Available Balance,,,3900.00"]) assert.equal(csv(`Date,Description,Debit,Credit,Balance\n${list.join("\n")}${list === rows || list === other ? end : ""}`).adds, true, `${list[0]} ${end}`);
  }
});

test("what it was for, in a column by any name", () => {
  for (const name of ["Info", "Counterparty", "Nama Peniaga", "Shop", "交易详情", "Recipient Reference"]) assert.deepEqual(lines(moved(["Date", name, "Debit", "Credit"])), AS_MOVED, name);
  assert.deepEqual(lines(csv("Date,Type,Branch,Amount\n01/10/2024,KFC SS2,PETALING JAYA,-12.50\n02/10/2024,GRAB,KLANG,-8.90")), ["2024-10-01 -12.50 KFC SS2", "2024-10-02 -8.90 GRAB"], "but not the place, if the kind says more");
});

test("names over two lines on a page, and a title or the account close above them", () => {
  const rows = [
    [160, [40, "01/10/2024"], [110, "SALARY ACME"], [400, ">3,000.00"], [560, ">4,000.00"]], [175, [40, "02/10/2024"], [110, "KFC SS2"], [480, ">12.50"], [560, ">3,987.50"]], [190, [40, "03/10/2024"], [110, "GRAB"], [480, ">8.90"], [560, ">3,978.60"]]];
  const names = {
    "each over two lines": [[120, [40, "Date"], [110, "Transaction"], [360, "Money"], [440, "Money"], [520, "Closing"]], [131, [110, "details"], [360, "in (RM)"], [440, "out (RM)"], [520, "balance (RM)"]]],
    "some over two lines, half a line apart": [[120, [360, "Money"], [440, "Money"]], [125.5, [40, "Date"], [110, "Details"], [520, "Balance"]], [131, [360, "in"], [440, "out"]]],
    "the account above": [[110, [40, "Savings Account"], [200, "Account number 123-456789-025"], [520, "MYR"]], [125, [40, "Date"], [110, "Transaction details"], [360, "Deposit"], [440, "Withdrawal"], [520, "Balance"]]],
    "a title in the middle": [[110, [230, "Penyata Akaun Simpanan"]], [125, [40, "Tarikh / Date"], [110, "Butiran / Details"], [360, "Kredit"], [440, "Debit"], [520, "Baki"]]],
    "in two languages": [[120, [40, "Date"], [110, "Particulars"], [360, "Deposit"], [440, "Withdrawal"], [520, "Balance"]], [131, [40, "Tarikh"], [110, "Butiran"], [360, "Kredit"], [440, "Debit"], [520, "Baki"]]],
    "the noun first, as in Malay": [[120, [360, "Amaun"], [440, "Amaun"], [520, "Baki"]], [131, [40, "Tarikh"], [110, "Diskripsi"], [360, "Kredit"], [440, "Debit"], [520, "Penyata"]]],
    "in two languages, each over two lines": [[98, [40, "Entry"], [360, "Deposit"]], [109, [40, "Date"], [360, "(RM)"]], [120, [40, "Tarikh"], [110, "Details"], [360, "Simpanan"], [520, "Balance"]], [131, [40, "Masuk"], [110, "Butiran"], [360, "(RM)"], [440, "Debit"], [520, "Baki"]]],
    "one of them in the line between": [[120, [40, "Tarikh"], [360, "Kredit"], [440, "Wang"], [520, "Baki"]], [125.5, [110, "Butiran Transaksi"]], [131, [40, "Transaksi"], [360, "(RM)"], [440, "Keluar"], [520, "Semasa"]]],
  };
  for (const [label, above] of Object.entries(names)) {
    const read = pdf(page([60, [40, "SOME BANK BERHAD"]], ...above, ...rows));
    assert.deepEqual([lines(read), read.adds], [AS_MOVED, true], label);
  }
});

test("beside the date, or where it isn't printed: the number of a line, of a cheque, the time", () => {
  const moved = [["2,987.50", "KFC SS2", "", "12.50"], ["5,987.50", "SALARY ACME", "3,000.00", ""], ["5,978.60", "GRAB", "", "8.90"], ["5,900.00", "TNB BILL", "", "78.60"]];
  const is = ["2024-10-01 -12.50 KFC SS2", "2024-10-01 +3000.00 SALARY ACME", "2024-10-02 -8.90 GRAB", "2024-10-02 -78.60 TNB BILL"];
  const rows = (first, x = 110) => moved.map(([left, said, come, gone], i) => [150 + i * 15, ...first(i), [x, said], ...(come ? [[400, `>${come}`]] : []), ...(gone ? [[480, `>${gone}`]] : []), [560, `>${left}`]]);
  const names = (...first) => [130, ...first, [370, "Kredit"], [450, "Debit"], [530, "Baki"]];
  const cheque = pdf(page(names([40, "Tarikh"], [75, "No Cek"], [120, "Butiran"]), ...rows((i) => [...(i % 2 ? [] : [[40, i ? "02 Oct" : "01 Oct"]]), [78, ["280484", "311069", "150199", "021024"][i]]], 120)));
  assert.deepEqual(lines(cheque).map((line) => line.replace(/ \d{6}\b/, "")), is, "280484 is no day");
  for (const no of ["Bil.", "No."]) assert.deepEqual(lines(pdf(page(names([40, no], [56, "Tarikh"], [110, "Butiran"]), ...rows((i) => [[40, `${i + 1}`], ...(i % 2 ? [] : [[56, i ? "02/10/2024" : "01/10/2024"]])])))), is, no);
  const time = page([124.5, [40, "Tarikh"]], names([75, "Masa"], [110, "Butiran"]), [135.5, [40, "Masuk"]], ...rows((i) => [[40, i > 1 ? "02/10/24" : "01/10/24"], [82, `0${i + 1}:20`]]));
  assert.deepEqual(lines(pdf(time)), is, "a date beside the time");
});

test("a dash in the column that is empty is no minus of what stands beside it", () => {
  const read = pdf(page([100, [40, "Date"], [110, "Details"], [370, "Withdrawal"], [446, "Credit"], [505, "Balance"]],
    [120, [40, "01/10/2024"], [110, "KFC SS2"], [438, ">12.50"], [500, ">-"], [570, ">987.50"]], [135, [40, "02/10/2024"], [110, "SALARY ACME"], [438, ">-"], [500, ">3,000.00"], [570, ">3,987.50"]], [150, [40, "03/10/2024"], [110, "GRAB"], [438, ">8.90"], [500, ">-"], [570, ">3,978.60"]]));
  assert.deepEqual([lines(read), read.adds], [["2024-10-01 -12.50 KFC SS2", "2024-10-02 +3000.00 SALARY ACME", "2024-10-03 -8.90 GRAB"], true]);
});

test("a column in Chinese that says whether it came in", () => {
  // The latest first, on one day and of the same amount: only that column tells.
  for (const name of ["借贷", "借/贷标志", "收支"]) assert.deepEqual(lines(csv(`日期,摘要,交易金额,${name},账户余额\n02/10/2024,午餐,10,借,980\n02/10/2024,停车费,10,借,990`)), ["2024-10-02 -10.00 午餐", "2024-10-02 -10.00 停车费"], name);
});

test("the date is printed once a day, and the opening balance without one", () => {
  const names = [100, [40, "Date"], [110, "Details"], [400, "Out"], [470, "In"], [540, "Balance"]];
  const read = pdf(page(names, [115, [110, "Opening balance"], [560, ">1,000.00"]], [130, [40, "01/10/2024"], [110, "KFC SS2"], [420, ">12.50"]], [145, [110, "GRAB"], [420, ">8.90"], [560, ">978.60"]],
    [160, [40, "02/10/2024"], [110, "SALARY ACME"], [490, ">3,000.00"], [560, ">3,978.60"]], [175, [40, "03/10/2024"], [110, "TNB BILL"], [420, ">60.00"]], [190, [110, "SHELL SS2"], [420, ">40.00"], [560, ">3,878.60"]]));
  assert.deepEqual([lines(read), read.adds], [["2024-10-01 -12.50 KFC SS2", "2024-10-01 -8.90 GRAB", "2024-10-02 +3000.00 SALARY ACME", "2024-10-03 -60.00 TNB BILL", "2024-10-03 -40.00 SHELL SS2"], true]);
});

test("the date is printed once a day, and only the last day has more than one: what stands below it is named", () => {
  const card = (...below) => pdf(page([60, [40, "CREDIT CARD STATEMENT"]], [100, [40, "Date"], [120, "Description"], [555, ">Amount (RM)"]], [114, [40, "05/10/2024"], [120, "SHOPEE"], [555, ">45.60"]],
    [126, [40, "12/10/2024"], [120, "GUARDIAN KLCC"], [555, ">72.28"]], ...below));
  const read = card([138, [120, "CASH WITHDRAWAL"], [555, ">71.86"]], [150, [120, "KFC SS2"], [555, ">12.50"]], [174, [120, "MINIMUM PAYMENT"], [555, ">50.00"]], [186, [120, "TOTAL"], [555, ">202.24"]]);
  assert.deepEqual([lines(read), read.leftOut], [["2024-10-05 -45.60 SHOPEE", "2024-10-12 -72.28 GUARDIAN KLCC"], [{ text: "CASH WITHDRAWAL", amount: 71.86 }, { text: "KFC SS2", amount: 12.5 }]]);
  for (const said of ["YOUR STATEMENT BALANCE", "AMOUNT DUE", "BAKI PENYATA", "AVAILABLE CREDIT", "SUB-TOTAL", "合计", "本期应还款额"]) assert.deepEqual(card([150, [120, said], [555, ">1,234.50"]]).leftOut, [], said);
  assert.deepEqual(csv("Date,Description,Amount\n01/10/2024,KFC,-12.50\n02/10/2024,GRAB,-8.90\n,TOTAL,-21.40").leftOut, []);
});

test("the day of the purchase, rather than the one it was booked on", () => {
  for (const names of ["Post Date,Trans Date", "Posting Date,Trans. Date", "Posting Date,Transaction Date"]) assert.deepEqual(lines(csv(`${names},Description,Amount\n01/11/2024,30/10/2024,KFC,-12.50\n03/11/2024,31/10/2024,GRAB,-8.90`)), ["2024-10-30 -12.50 KFC", "2024-10-31 -8.90 GRAB"], names);
});

test("dates as six digits, in Chinese without a year, and with 2nd", () => {
  for (const days of [["011024", "021024"], ["10月1日", "10月2日"], ["1st Oct 2024", "2nd Oct 2024"], ["1 Oct '24", "2 Oct '24"]]) {
    assert.deepEqual(lines(csv(`Date,Description,Amount\n${days[0]},KFC,-12.50\n${days[1]},GRAB,-8.90`)), ["2024-10-01 -12.50 KFC", "2024-10-02 -8.90 GRAB"], days[0]);
    assert.deepEqual(lines(pdf(page([100, [40, "Date"], [120, "Description"], [480, "Amount"]], [115, [40, days[0]], [120, "KFC"], [510, ">12.50-"]], [130, [40, days[1]], [120, "GRAB"], [510, ">8.90-"]]))), ["2024-10-01 -12.50 KFC", "2024-10-02 -8.90 GRAB"], days[0]);
  }
  assert.equal(readDate("011024"), null, "it may be any number where no name says that it is a date");
});

test("a web page or an Excel file may have spaces and line breaks around each text", () => {
  const cells = (row) => row.split(",").map((text) => `\n      ${text}\u00a0\n    `);
  const read = readStatement({ sheets: [["Date,Description,Debit,Credit,Balance", "01/10/2024,KFC,12.50,,987.50", "02/10/2024,GRAB,8.90,,978.60"].map(cells)] }, { today });
  assert.deepEqual([lines(read), read.adds], [["2024-10-01 -12.50 KFC", "2024-10-02 -8.90 GRAB"], true]);
});

test("the note is without what all payments start with, but a fee stays what it is", () => {
  const notes = { "DuitNow QR POS Payment, KFC SS2": "KFC SS2", "SALE DEBIT GRAB KUALA LUMPUR MY": "GRAB", "DEBIT CARD ANNUAL FEE": "DEBIT CARD ANNUAL FEE", "DEBIT ADVICE ATM INTERBANK FEE": "DEBIT ADVICE ATM INTERBANK FEE" };
  for (const [said, note] of Object.entries(notes)) assert.equal(csv(`Date,Description,Amount\n01/10/2024,"${said}",-1.00`).rows[0].text, note);
});

// ── A card's statement, or not ──────────────────────────────────────────────

const SAVINGS = [
  [120, [40, "Date"], [110, "Details"], [400, "Debit"], [470, "Credit"], [540, "Balance"]], [135, [40, "01/10/2024"], [110, "KFC SS2"], [420, ">12.50"], [560, ">987.50"]],
  [150, [40, "02/10/2024"], [110, "SALARY ACME"], [490, ">3,000.00"], [560, ">3,987.50"]], [165, [40, "03/10/2024"], [110, "GRAB"], [420, ">8.90"], [560, ">3,978.60"]]];

test("an advert for a credit card on the statement of a savings account", () => {
  for (const advert of ["Apply for a credit card today!", "Pay your credit card bill online. Credit limit up to RM50,000", "申请信用卡"]) {
    const read = pdf(page([60, [40, "SOME BANK BERHAD"], [300, "SAVINGS ACCOUNT"]], [75, [40, advert]], ...SAVINGS));
    assert.deepEqual([lines(read), read.adds, read.closing?.amount], [["2024-10-01 -12.50 KFC SS2", "2024-10-02 +3000.00 SALARY ACME", "2024-10-03 -8.90 GRAB"], true, 3978.6], advert);
  }
});

test("a card's own file whose signs are right stays as it is", () => {
  const head = "Credit Card Transactions\nCard Number,4567 XXXX XXXX 9012\n\nDate,Description,Amount\n";
  assert.deepEqual(lines(csv(`${head}01/10/2024,KFC,-12.50\n02/10/2024,ATOME PAYMENT KL,-45.00\n03/10/2024,PAYMENT - THANK YOU,500.00`)), ["2024-10-01 -12.50 KFC", "2024-10-02 -45.00 ATOME PAYMENT KL", "2024-10-03 +500.00 PAYMENT - THANK YOU"]);
  assert.deepEqual(lines(csv(`${head}01/10/2024,KFC,-12.50\n03/10/2024,PAYMENT - THANK YOU,500.00`)), ["2024-10-01 -12.50 KFC", "2024-10-03 +500.00 PAYMENT - THANK YOU"]);
  assert.deepEqual(lines(csv(`${head}01/10/2024,KFC,12.50\n02/10/2024,LATE PAYMENT CHARGES,10.00\n03/10/2024,PAYMENT - THANK YOU,-500.00`)), ["2024-10-01 -12.50 KFC", "2024-10-02 -10.00 LATE PAYMENT CHARGES", "2024-10-03 +500.00 PAYMENT - THANK YOU"], "turned round, where all are the other way");
});

test("a month in which nothing was paid to the card: the late fee is no payment", () => {
  for (const fee of ["LATE PAYMENT CHARGES", "CAJ BAYARAN LEWAT", "0% INSTALMENT PAYMENT PLAN 02/06", "ATOME PAYMENT KL"]) {
    const read = pdf(page([60, [40, "CREDIT CARD STATEMENT"]], [75, [40, "Minimum Payment"], [200, "50.00"]], [120, [40, "Trans Date"], [120, "Description"], [480, "Amount (RM)"]], [135, [40, "01/10/2024"], [120, "KFC SS2"], [530, ">12.50"]], [150, [40, "02/10/2024"], [120, fee], [530, ">10.00"]]));
    assert.deepEqual(read.rows.map((r) => r.type), ["expense", "expense"], fee);
  }
});

test("Maybank's transfers from the account went out of it", () => {
  assert.deepEqual(lines(csv("Date,Description,Amount\n01/10/2024,TRANSFER FR A/C ALI,50.00\n02/10/2024,REFUND SHOPEE,5.00")).map((line) => line.slice(11, 12)), ["-", "+"]);
});

test("a box about points or rebates below the transactions of a card", () => {
  const card = [[60, [40, "CREDIT CARD STATEMENT"]], [120, [40, "TRX DATE"], [110, "POST DATE"], [190, "DESCRIPTION"], [480, "AMOUNT (RM)"]], [135, [40, "01 OCT"], [110, "02 OCT"], [190, "KFC SS2"], [535, ">12.50"]], [150, [40, "03 OCT"], [110, "04 OCT"], [190, "PAYMENT - THANK YOU"], [535, ">500.00CR"]]];
  const sums = [[180, [190, "STATEMENT BALANCE"], [535, ">124.15"]]];
  const box = [[230, [40, "CASH REBATE SUMMARY"]], [245, [40, "Opening Balance"], [190, "Earned"], [310, "Redeemed"], [430, "Closing Balance"]], [260, [70, "12.30"], [195, "2.10"], [315, "0.00"], [460, "14.40"]]];
  for (const rest of [box, [...sums, ...box]]) {
    const read = pdf(page(...card, ...rest));
    assert.deepEqual([lines(read), read.adds], [["2024-10-01 -12.50 KFC SS2", "2024-10-03 +500.00 PAYMENT - THANK YOU"], null]);
  }
});

test("what a file is, by how it starts and not by its name", () => {
  const all = { "%PDF-1.7\n": "pdf", "\n\n%PDF-1.4": "pdf", "PK\x03\x04\x14": "excel", "\xd0\xcf\x11\xe0\xa1": "old-excel", "\xff\xd8\xff\xe0": "picture", "\x89PNG\r\n": "picture", "\0\0\0\x18ftypheic": "picture", "<html><table>": "page", "  <!DOCTYPE html>": "page", "Date,Amount\n": "text", "": "text",
    '<?xml version="1.0"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet">': "excel-xml", "Workbook,Date\n": "text" };
  for (const [start, kind] of Object.entries(all)) assert.equal(kindOf(bytes(start)), kind, JSON.stringify(start));
});

test("a text file in Unicode, in Chinese and from Windows", () => {
  assert.equal(textOf(new TextEncoder().encode("\ufeff日期,金额")), "日期,金额");
  assert.equal(textOf(Uint8Array.of(0xff, 0xfe, 0xe5, 0x65, 0x1f, 0x67)), "日期");
  assert.equal(textOf(Uint8Array.of(0xc8, 0xd5, 0xc6, 0xda, 0x2c, 0x31)), "日期,1", "GB 18030, as Alipay saves it");
  assert.equal(textOf(bytes("CAF\xc9,1")), "CAFÉ,1");
  for (const [mark, big] of [[[], 0], [[], 1], [[0xff, 0xfe], 0], [[0xfe, 0xff], 1]]) {
    const pairs = [..."Date,Amount"].flatMap((c) => (big ? [0, c.charCodeAt(0)] : [c.charCodeAt(0), 0]));
    assert.equal(textOf(Uint8Array.from([...mark, ...pairs])).replace("\ufeff", ""), "Date,Amount", "UTF-16, also without the mark at its start");
  }
});

test("text on a page that is stored on its side is found where it is seen; a mark across it is left out", () => {
  const item = (str, transform) => ({ str, width: 20, height: 9, transform });
  const upright = itemsOf({ items: [item("KFC", [9, 0, 0, 9, 40, 700]), item("COPY", [6, 6, -6, 6, 200, 400]), item(" ", [9, 0, 0, 9, 60, 700])] }, { transform: [1, 0, 0, -1, 0, 842] });
  assert.deepEqual(upright.map(({ text, x, y }) => [text, x, y]), [["KFC", 40, 142]]);
  const turned = itemsOf({ items: [item("KFC", [0, 9, -9, 0, 142, 40])] }, { transform: [0, 1, 1, 0, 0, 0] });
  assert.deepEqual(turned.map(({ text, x, y }) => [text, x, y]), [["KFC", 40, 142]]);
});
