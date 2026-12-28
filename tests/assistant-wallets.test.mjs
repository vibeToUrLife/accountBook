// The wallets in a chat message: what something was paid with, money moved between two, and
// how much is left.
process.env.TZ = "Asia/Kuala_Lumpur";

import { test } from "node:test";
import assert from "node:assert/strict";
import { answerQuestion, parseMessage } from "../js/assistant-parser.js";
import { likelyEnds } from "../js/wallets.js";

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
/** The same with money that was moved: "50 bank > tng (parking)", and "+50 …" for income. */
const read = (message, wallets = WALLETS, transfers = []) => {
  const found = parse(message, wallets);
  if (found.kind !== "records") return found.kind === "unclear" ? `unclear ${found.why}` : found.kind;
  return found.items.map((i) => {
    const day = i.dateISO === TODAY ? "" : ` ${i.dateISO}`;
    if (i.type !== "transfer") return `${i.type === "revenue" ? "+" : ""}${i.amount} ${i.note} ${i.walletId ?? "-"}${day}`;
    const { from, to } = likelyEnds(i, wallets, transfers);
    return `${i.amount} ${from} > ${to}${i.note ? ` (${i.note})` : ""}${day}`;
  }).join(", ");
};
const each = (examples, read) => {
  for (const [message, expected] of Object.entries(examples)) assert.deepEqual(read(message), expected, message);
};

test("a wallet's name says what was used to pay, and stays out of the note", () => {
  each({
    "kopi 3.50 TNG": ["3.5 kopi tng"],
    "kopi 3.50 tng": ["3.5 kopi tng"],
    "kopi tng 3.50": ["3.5 kopi tng"],
    "用TNG帮我记午餐12": ["12 午餐 tng"],
    "bought cat food for $39 cash on 5/10": ["39 bought cat food cash"],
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
  each({ "lunch 12 for mum": ["12 lunch for mum -"], "house rent 900": ["900 house rent -"] }, (m) => items(m, [...WALLETS, wallet("house", "Savings for house", "bank")]));
  assert.deepEqual(items("kopi 3.50 TNG", []), ["3.5 kopi TNG -"]);
});

test("two of a kind: the one used last, else the first", () => {
  const two = [...WALLETS, wallet("purse", "Purse", "cash")];
  const cimb = [wallet("a", "CIMB Visa", "card"), wallet("b", "CIMB Savings", "bank")];
  each({ "lunch 12 cash": ["12 lunch cash"], "lunch 12 现金": ["12 lunch cash"], "lunch 12 purse": ["12 lunch purse"] }, (m) => items(m, two));
  each({ "lunch 12 cimb": ["12 lunch a"], "lunch 12 cimb savings": ["12 lunch b"], "lunch 12 cimb visa card": ["12 lunch a"] }, (m) => items(m, cimb));
  const used = parseMessage("lunch 12 cimb", { today: TODAY, categories, wallets: cimb, transactions: [{ walletId: "b" }, { walletId: "a" }] });
  assert.equal(used.items[0].walletId, "b");
});

test("a wallet named after a shop, or with several words", () => {
  const pay = [...WALLETS, wallet("pay", "Grab Pay", "ewallet"), wallet("shopee", "ShopeePay", "ewallet")];
  each({
    "grab 15 tng": "15 grab tng",
    "grab 15 cash": "15 grab cash",
    "grab 15": "15 grab -",
    "lunch 12 grab pay": "12 lunch pay",
    "lunch 12 grabpay": "12 lunch pay",
    "reload grab pay 50": "50 bank > pay",
    "shopee 35 tng": "35 shopee tng",
    "shopee 35 shopee pay": "35 shopee shopee",
    "lunch 12 tng ewallet": "12 lunch tng",
    "parking 5 tng card": "5 parking tng",
    "petrol 50 maybank debit card": "50 petrol bank",
  }, (m) => read(m, pay));
  each({ "grab 15 cash": "15 grab cash", "lunch 12 grab": "12 lunch grab" }, (m) => read(m, [...WALLETS, wallet("grab", "Grab", "ewallet")]));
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

test("a wallet's name doesn't say whether money came in: lunch from the salary account is spending", () => {
  const own = [wallet("cash", "现金", "cash"), wallet("salary", "工资卡", "bank"), wallet("pay", "Big Pay", "card")];
  each({
    "午餐12 工资卡": "12 午餐 salary",
    "午餐12用工资卡": "12 午餐 salary",
    "工资卡 午餐12": "12 工资卡 午餐 salary",
    "工资3000 工资卡": "+3000 工资 salary",
    "转50去工资卡": "50 cash > salary",
    "salary 3000 big pay": "+3000 salary pay",
    "lunch 12 big pay": "12 lunch pay",
    "dividend 50 to big pay": "+50 dividend pay",
  }, (m) => read(m, own));
  each({
    "cash back 5": "+5 cash back -",
    "cash back 5 tng": "+5 cash back tng",
    "got paid 500 to maybank": "+500 got paid bank",
    "angpao 50 to tng": "+50 angpao tng",
    "red packet 50 to tng": "+50 red packet tng",
    "red packet for nephew 20 tng": "20 red packet for nephew tng",
  }, (m) => read(m));
});

test("a deposit that is paid is spending, one that goes into the bank is not", () => {
  each({
    "deposit 500 maybank": "500 cash > bank",
    "deposit 500 to maybank": "500 cash > bank",
    "rental deposit 500 maybank": "500 rental deposit bank",
    "venue deposit 500 maybank": "500 venue deposit bank",
    "pay deposit 500 maybank": "500 deposit bank",
    "fixed deposit 5000 maybank": "5000 fixed deposit bank",
    "refund deposit 500 maybank": "+500 refund deposit bank",
    "mum deposit 500 maybank": "+500 mum deposit bank",
    "ali deposit 500 to maybank": "+500 ali deposit bank",
  }, (m) => read(m));
});

test("money moved between two wallets is a transfer, not spending", () => {
  each({
    "transfer 50 from maybank to tng": "50 bank > tng",
    "transfer 50 to tng from maybank": "50 bank > tng",
    "maybank to tng 50": "50 bank > tng",
    "maybank -> tng 50": "50 bank > tng",
    "maybank 50 to tng": "50 bank > tng",
    "reload tng 50": "50 bank > tng",
    "top up tng rm50 from maybank yesterday": "50 bank > tng 2026-10-30",
    "tng reload maybank 50": "50 bank > tng",
    "transfer 50 to tng": "50 bank > tng",
    "tng to maybank 50": "50 tng > bank",
    "withdraw 200": "200 bank > cash",
    "withdraw 200 cash from maybank": "200 bank > cash",
    "withdraw 50 from tng": "50 tng > bank",
    "maybank atm 200": "200 bank > cash",
    "deposit 500 cash": "500 cash > bank",
    "pay credit card 500": "500 bank > visa",
    "paid visa bill 500 from maybank": "500 bank > visa",
    "paid credit card 500 cash": "500 cash > visa",
    "transfer 1000 to pay credit card": "1000 bank > visa",
  }, (m) => read(m));
  each({
    "从大众银行转50到TNG": "50 bank > tng",
    "转50块到TNG": "50 bank > tng",
    "TNG充值50": "50 bank > tng",
    "给tng充50": "50 bank > tng",
    "用大众银行充值TNG 50": "50 bank > tng",
    "刷卡充值tng 50": "50 visa > tng",
    "取现金200": "200 bank > cash",
    "昨天取钱200": "200 bank > cash 2026-10-30",
    "去银行取了300": "300 bank > cash",
    "还信用卡500": "500 bank > visa",
    "用大众银行还信用卡 500": "500 bank > visa",
    "信用卡账单 500": "500 bank > visa",
    "存现金500": "500 cash > bank",
    "把300块存进银行": "300 cash > bank",
    "tng提现50": "50 tng > bank",
  }, (m) => read(m, CHINESE));
});

test("a transfer stays one with a few more words, and keeps what it was for as its note", () => {
  each({
    "please transfer 50 from maybank to tng": "50 bank > tng",
    "Transfer 50 from Maybank to TNG, please.": "50 bank > tng",
    "transfer 50 to tng account": "50 bank > tng",
    "transfer 50 to tng wallet just now": "50 bank > tng",
    "just transfer 50 to my tng": "50 bank > tng",
    "auto reload tng 50": "50 bank > tng",
    "put 50 into tng": "50 bank > tng",
    "reload tng card 50": "50 bank > tng",
    "pay visa card 500": "500 bank > visa",
    "repay visa 500": "500 bank > visa",
    "took out 200 cash": "200 bank > cash",
    "went to atm withdraw 300": "300 bank > cash",
    "bank in 500 to maybank": "500 cash > bank",
    "bank in 500 cash": "500 cash > bank",
    "transfer 50 to tng for parking": "50 bank > tng (parking)",
    "reload tng 50 at 7-11": "50 bank > tng (7-11)",
    "7-11 reload tng 50": "50 bank > tng (7-11)",
    "withdraw 200 from maybank for rent": "200 bank > cash (rent)",
    "帮我转50去tng": "50 bank > tng",
    "刚才转50去tng": "50 bank > tng",
    "早上充值tng 50": "50 bank > tng",
    "转50到tng钱包": "50 bank > tng",
    "从maybank户口转50到tng": "50 bank > tng",
    "转50到tng 停车用": "50 bank > tng (停车)",
    "交信用卡账单500": "500 bank > visa",
    "从maybank拿200现金": "200 bank > cash",
  }, (m) => read(m));
});

test("cash from a machine, and other ways to say that money was moved", () => {
  each({
    "按钱200": "200 bank > cash",
    "按了200现金": "200 bank > cash",
    "从maybank按200": "200 bank > cash",
    "去提款机拿200": "200 bank > cash",
    "在atm提款200": "200 bank > cash",
    "按摩 100": "100 按摩 -",
    "按揭 1500 maybank": "1500 按揭 bank",
    "转50过tng": "50 bank > tng",
    "转50去tng那边": "50 bank > tng",
    "通过tng付停车50": "50 停车 tng",
  }, (m) => read(m));
});

test("the way it goes, and which wallet pays when only one is named", () => {
  each({
    "reload 50 maybank": "50 bank > tng",
    "reload 50 visa": "50 visa > tng",
    "reload 10 cash": "10 cash > tng",
    "withdraw 200 to maybank": "200 tng > bank",
    "提现200到maybank": "200 tng > bank",
  }, (m) => read(m));
  const banks = [WALLETS[0], WALLETS[1], wallet("cimb", "CIMB", "bank"), WALLETS[3]];
  const last = [{ fromId: "cimb", toId: "cash" }, { fromId: "cash", toId: "cimb" }];
  each({ "withdraw 200": "200 bank > cash", "deposit 50 cash": "50 cash > bank" }, (m) => read(m, banks));
  each({ "withdraw 200": "200 cimb > cash", "取钱200": "200 cimb > cash", "deposit 50 cash": "50 cash > cimb", "withdraw 200 maybank": "200 bank > cash" }, (m) => read(m, banks, last));
  const accounts = [wallet("saving", "Maybank Savings", "bank"), wallet("current", "Maybank Current", "bank"), WALLETS[3]];
  each({ "transfer 50 from maybank to tng": "50 saving > tng", "transfer 50 from savings to current": "50 saving > current", "transfer 50 to maybank current": "50 saving > current" }, (m) => read(m, accounts));
});

test("several in one message, spending and transfers", () => {
  each({
    "withdraw 200, reload tng 50": "200 bank > cash, 50 bank > tng",
    "withdraw 200 reload tng 50": "200 bank > cash, 50 bank > tng",
    "lunch 12 cash, reload tng 50": "12 lunch cash, 50 bank > tng",
    "reload tng 50, lunch 12 tng": "50 bank > tng, 12 lunch tng",
    "午餐12，转50去tng": "12 午餐 -, 50 bank > tng",
    "昨天取钱200，充tng 50": "200 bank > cash 2026-10-30, 50 bank > tng 2026-10-30",
    "transfer 50 from tng to maybank fee 1": "50 tng > bank, 1 fee -",
  }, (m) => read(m));
});

test("paying somebody, or with a wallet, is spending; what comes from somebody is income", () => {
  each({
    "transfer 50 to ali": "50 transfer to ali -",
    "transfer 50 to ali from maybank": "50 transfer to ali bank",
    "transfer 50 from maybank to ali": "50 transfer to ali bank",
    "transfer 50 to mum's tng": "50 transfer to mum's tng -",
    "lunch 50 paid credit card": "50 lunch paid visa",
    "bill 50 visa": "50 bill visa",
    "信用卡付账单50": "50 账单 visa",
    "reload hotlink 10 tng": "10 reload hotlink tng",
    "reload 10 using tng": "10 reload tng",
    "手机充值30 tng": "30 手机充值 tng",
    "deposit 500": "500 deposit -",
    "atm fee 1": "1 atm fee -",
    "lunch 12 cash": "12 lunch cash",
    "ali transfer 50 to my tng": "+50 ali transfer tng",
    "mum bank in 200": "+200 mum bank in bank", // paid in, to Maybank
    "transfer 50 from ali to my tng": "+50 transfer from ali tng",
    "salary 3000 into maybank": "+3000 salary bank",
    "refund 20 to tng": "+20 refund tng",
    "妈妈转200到maybank": "+200 妈妈转 bank",
    "transfer tng": "unclear amount",
  }, (m) => read(m));
  each({ "转50给妈妈": "50 转给妈妈 -", "取包裹 5": "5 取包裹 -", "还朋友 50 现金": "50 还朋友 cash" }, (m) => read(m, CHINESE));
});

test("money that can't come from anywhere: the wallet is missing", () => {
  assert.equal(read("reload tng 50", [WALLETS[3]]), "unclear wallet");
  assert.equal(read("deposit 500 to maybank", WALLETS.slice(1)), "unclear wallet");
  assert.equal(read("lunch 12 tng", [WALLETS[3]]), "12 lunch tng");
  assert.match(read("withdraw 200", WALLETS.slice(1)), /^200 .*bank$/); // no wallet for the cash: it is spent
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
    "how much do i have right now": "all",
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
    "我现在有多少钱": "all",
    "目前还剩多少钱": "all",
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

test("asked how much was moved", () => {
  const moved = (message, wallets) => {
    const { kind, from, to, period } = parse(message, wallets);
    return kind === "moved" ? `${from?.join("+") ?? "any"} > ${to?.join("+") ?? "any"} ${period.from.slice(0, 7)}` : kind;
  };
  each({
    "how much did i reload tng this month": "any > tng 2026-10",
    "how much i top up tng last month": "any > tng 2026-09",
    "how much did i withdraw this month": "any > cash 2026-10",
    "how much did i transfer from maybank to tng this month": "bank > tng 2026-10",
    "how much did i transfer from maybank this month": "bank > any 2026-10",
    "how much did i pay my credit card this month": "any > visa 2026-10",
    "how much did i pay with my credit card this month": "question",
    "how much did i transfer to ali": "question",
    "how much did I spend with tng": "question",
  }, (m) => moved(m));
  each({ "这个月tng充值多少": "any > tng 2026-10", "上个月tng充了多少钱": "any > tng 2026-09", "这个月取了多少钱": "any > cash 2026-10", "这个月还了多少信用卡": "any > visa 2026-10", "这个月充值多少": "question" }, (m) => moved(m, CHINESE));
  assert.equal(moved("how much did i reload tng this month", []), "question");
});

test("asked how much is owed, with wallets or without", () => {
  const owed = (wallets) => (message) => {
    const { kind, toMe, who } = parse(message, wallets);
    return kind === "owed" ? `${toMe ? "to me" : "by me"} ${who}`.trim() : kind;
  };
  for (const wallets of [WALLETS, []]) {
    each({
      "how much do i owe": "by me",
      "what do I still owe?": "by me",
      "how much do i owe Ali": "by me Ali",
      "who owes me money": "to me",
      "how much am i owed": "to me",
      "how much does Ali owe me": "to me Ali",
      "我欠多少钱": "by me",
      "欠多少": "by me",
      "谁欠我钱": "to me",
      "阿明欠我多少": "to me 阿明",
    }, owed(wallets));
  }
  assert.equal(owed(WALLETS)("how much do i owe on my credit card"), "balance");
});
