// The wallets in a chat message: what something was paid with, money moved between two, and
// how much is left.
process.env.TZ = "Asia/Kuala_Lumpur";

import { test } from "node:test";
import assert from "node:assert/strict";
import { answerQuestion, parseMessage } from "../js/assistant-parser.js";

const TODAY = "2026-10-31"; // a Saturday
const categories = ["Food", "Transport", "Shopping", "Bills", "Salary"].map((name) => ({ id: name, name }));
const wallet = (id, name, kind) => ({ id, name, kind });
const WALLETS = [wallet("cash", "Cash", "cash"), wallet("bank", "Maybank", "bank"), wallet("visa", "CIMB Visa", "card"), wallet("tng", "TNG", "ewallet")];
const CHINESE = [wallet("cash", "现金", "cash"), wallet("bank", "大众银行", "bank"), wallet("visa", "信用卡", "card"), wallet("tng", "Touch 'n Go", "ewallet")];

const parse = (message, wallets = WALLETS) => parseMessage(message, { today: TODAY, categories, wallets });
/** The records in a message: ["12 lunch tng", …], with the wallet last, or "-" if none is named. */
const items = (message, wallets) => {
  const read = parse(message, wallets);
  return read.kind === "records" ? read.items.map((i) => `${i.amount} ${i.note} ${i.walletId ?? "-"}`) : read;
};
const each = (examples, read) => {
  for (const [message, expected] of Object.entries(examples)) assert.deepEqual(read(message), expected, message);
};

test("a wallet's name says what was used to pay, and stays out of the note", () => {
  each({
    "kopi 3.50 TNG": ["3.5 kopi tng"],
    "kopi 3.50 tng": ["3.5 kopi tng"],
    "kopi tng 3.50": ["3.5 kopi tng"],
    "lunch 12 with cash": ["12 lunch cash"],
    "lunch 12 paid by cash": ["12 lunch cash"],
    "petrol 50 on visa": ["50 petrol visa"],
    "petrol 50 by credit card": ["50 petrol visa"],
    "petrol 50 cimb": ["50 petrol visa"],
    "bought shoes 120 using my maybank": ["120 bought shoes bank"],
    "salary 3000 into maybank": ["3000 salary bank"],
    "yesterday dinner 30 cash": ["30 dinner cash"],
    "kopi 3.50 touch n go": ["3.5 kopi tng"],
    "kopi 3.50 e-wallet": ["3.5 kopi tng"],
  }, (m) => items(m));
  each({
    "咖啡3块5 TNG": ["3.5 咖啡 tng"],
    "用现金买菜30": ["30 买菜 cash"],
    "买菜30 现金": ["30 买菜 cash"],
    "午餐12 刷卡": ["12 午餐 visa"],
    "刷卡买鞋 200": ["200 买鞋 visa"],
    "加油50信用卡付": ["50 加油 visa"],
    "晚餐 40 从大众银行扣": ["40 晚餐 bank"],
    "收到工资3000 进大众银行": ["3000 收到工资 bank"],
  }, (m) => items(m, CHINESE));
});

test("a name at the beginning counts, and nothing that was typed gets lost", () => {
  each({
    "TNG kopi 3.50": ["3.5 TNG kopi tng"],
    "TNG: kopi 3.50, toast 4": ["3.5 kopi tng", "4 toast tng"],
    "TNG 5": ["5 TNG tng"],
  }, (m) => items(m));
});

test("what only sounds like a wallet isn't one", () => {
  each({
    "birthday card 10": ["10 birthday card -"],
    "bank charges 5": ["5 bank charges -"],
    "maybank loan 500": ["500 maybank loan -"],
    "visa bill 300 for mum": ["300 visa bill for mum -"],
    "cashback 5": ["5 cashback -"],
    "cashew 12": ["12 cashew -"],
    "pay by card 12": ["12  visa"],
    "by cash 12": ["12  cash"],
  }, (m) => items(m));
  // two of a kind: "cash" or "bank" could be either
  const two = [...WALLETS, wallet("purse", "Purse", "cash")];
  assert.deepEqual(items("lunch 12 cash", two), ["12 lunch cash"]); // the name of one
  assert.deepEqual(items("lunch 12 现金", two), ["12 lunch 现金 -"]);
  assert.deepEqual(items("lunch 12 cimb", [wallet("a", "CIMB Visa", "card"), wallet("b", "CIMB Savings", "bank")]), ["12 lunch cimb -"]);
  assert.deepEqual(items("kopi 3.50 TNG", []), ["3.5 kopi TNG -"]);
});

test("several records: each its own wallet, one at the end of all of them for the rest", () => {
  each({
    "lunch 12 cash, coffee 5 tng": ["12 lunch cash", "5 coffee tng"],
    "lunch 12 cash coffee 5 tng": ["12 lunch cash", "5 coffee tng"],
    "lunch 12, coffee 5 tng": ["12 lunch tng", "5 coffee tng"],
    "lunch 12, coffee 5, cash": ["12 lunch cash", "5 coffee cash"],
    "lunch 12 cash, coffee 5, petrol 50": ["12 lunch cash", "5 coffee -", "50 petrol -"],
  }, (m) => items(m));
  each({ "lunch 12, coffee 5, all by cash": ["12 lunch cash", "5 coffee cash"], "lunch 12, coffee 5 both tng": ["12 lunch tng", "5 coffee tng"] }, (m) => items(m));
  each({ "午餐12，咖啡5，都用现金": ["12 午餐 cash", "5 咖啡 cash"], "午餐12，咖啡5，全部现金": ["12 午餐 cash", "5 咖啡 cash"], "用TNG：早餐5，午餐12": ["5 早餐 tng", "12 午餐 tng"] }, (m) => items(m, CHINESE));
});

test("the number in a wallet's name is no amount", () => {
  const cards = [wallet("a", "Visa 1234", "card"), wallet("b", "Visa 5678", "card")];
  assert.deepEqual(items("petrol 50 visa 5678", cards), ["50 petrol b"]);
  assert.deepEqual(items("petrol visa 1234 50", cards), ["50 petrol a"]);
});

test("money moved between two wallets is a transfer, not spending", () => {
  const moved = (message, wallets) => {
    const read = parse(message, wallets);
    return read.kind === "transfer" ? `${read.amount} ${read.from ?? "?"} > ${read.to ?? "?"}${read.dateISO === TODAY ? "" : ` ${read.dateISO}`}` : read.kind;
  };
  each({
    "transfer 50 from maybank to tng": "50 bank > tng",
    "transfer 50 to tng from maybank": "50 bank > tng",
    "maybank to tng 50": "50 bank > tng",
    "maybank -> tng 50": "50 bank > tng",
    "reload tng 50": "50 ? > tng",
    "top up tng rm50 from maybank yesterday": "50 bank > tng 2026-10-30",
    "tng reload maybank 50": "50 bank > tng",
    "transfer 50 to tng": "50 ? > tng",
    "withdraw 200": "200 bank > cash",
    "withdraw 200 cash from maybank": "200 bank > cash",
    "maybank atm 200": "200 bank > cash",
    "deposit 500 cash": "500 cash > bank",
    "pay credit card 500": "500 ? > visa",
    "paid visa bill 500 from maybank": "500 bank > visa",
  }, (m) => moved(m));
  each({
    "从大众银行转50到TNG": "50 bank > tng",
    "转50块到TNG": "50 ? > tng",
    "TNG充值50": "50 ? > tng",
    "用大众银行充值TNG 50": "50 bank > tng",
    "取现金200": "200 ? > cash",
    "昨天取钱200": "200 bank > cash 2026-10-30",
    "还信用卡500": "500 ? > visa",
    "用大众银行还信用卡 500": "500 bank > visa",
    "信用卡账单 500": "500 ? > visa",
    "存现金500": "500 cash > bank",
  }, (m) => moved(m, CHINESE));
  // about something else as well: a record
  each({
    "transfer 50 to ali": "records",
    "transfer 50 to ali from maybank": "records",
    "lunch 50 paid credit card": "records",
    "reload hotlink 10 tng": "records",
    "lunch 12 cash": "records",
    "tng 5": "records",
    "transfer tng": "unclear",
  }, (m) => moved(m));
  each({ "转50给妈妈": "records", "取包裹 5": "records", "还朋友 50 现金": "records" }, (m) => moved(m, CHINESE));
  assert.equal(moved("withdraw 200", WALLETS.slice(1)), "records"); // no cash wallet
  assert.equal(moved("reload tng 50", [WALLETS[3]]), "records"); // nowhere it could come from
});

test("asked how much is left, in one wallet or in all", () => {
  const left = (message, wallets) => {
    const read = parse(message, wallets);
    return read.kind === "balance" ? read.walletIds.join("+") || "all" : read.kind;
  };
  each({
    "how much in tng": "tng",
    "how much do I have in maybank?": "bank",
    "tng balance": "tng",
    "how much is left in my TNG?": "tng",
    "tng": "tng",
    "how much do i owe on my credit card": "visa",
    "how much cash do I have left": "cash",
    "how much do I have": "all",
    "how much money do i have left?": "all",
    "what's in my wallets": "all",
    "balance": "all",
    "how much did I spend with tng": "question",
    "how much have I spent this month": "question",
    "how much left this month": "question",
    "how much on food": "question",
    "how much income this month": "question",
  }, (m) => left(m));
  each({
    "TNG还剩多少": "tng",
    "TNG还有多少钱？": "tng",
    "现金还有多少": "cash",
    "信用卡欠多少": "visa",
    "我的钱包里有多少": "all",
    "我还有多少钱": "all",
    "一共还剩多少钱": "all",
    "余额": "all",
    "大众银行余额": "bank",
    "这个月还剩多少": "question",
    "这个月花了多少": "question",
    "信用卡这个月刷了多少": "question",
    "TNG花了多少": "question",
  }, (m) => left(m, CHINESE));
  each({ "how much do I have": "question", "余额多少": "question" }, (m) => left(m, []));
});

test("asked what was spent with a wallet", () => {
  const tx = (walletId, categoryId, amount, dateISO, type = "expense") => ({ walletId, categoryId, amount, dateISO, type, note: "" });
  const transactions = [tx("tng", "Food", 5, "2026-10-30"), tx("tng", "Transport", 7, "2026-10-03"), tx("cash", "Food", 20, "2026-10-02"), tx("tng", "Food", 11, "2026-09-30"), tx("tng", "Salary", 3, "2026-10-04", "revenue")];
  const sum = (message) => {
    const read = parse(message);
    assert.equal(read.kind, "question", message);
    const { expense, count } = answerQuestion(read, { transactions });
    return [read.walletIds?.join("+"), expense, count];
  };
  each({
    "how much did I spend with tng": ["tng", 12, 3],
    "how much did I spend on food with tng this month": ["tng", 5, 1],
    "TNG 上个月花了多少": ["tng", 11, 1],
    "how much on food": [undefined, 25, 2],
    "how much did i pay in cash this month": ["cash", 20, 1],
  }, sum);
});
