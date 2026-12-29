// What the assistant makes of a chat message. The examples are the ones it used to get
// wrong, and the ones Help shows.
process.env.TZ = "Asia/Kuala_Lumpur";

import { test } from "node:test";
import assert from "node:assert/strict";
import { answerQuestion, parseMessage } from "../js/assistant-parser.js";

const TODAY = "2026-10-31"; // a Saturday
const categories = (...names) => names.map((name) => ({ id: name, name }));
const ENGLISH = categories("Food", "Transport", "Shopping", "Rent", "Health", "Education", "Salary");
const CHINESE = categories("餐饮", "交通", "购物", "房租", "医疗", "教育", "工资");

const parse = (message, options) => parseMessage(message, { today: TODAY, categories: ENGLISH, ...options });
const records = (message, options) => {
  const result = parse(message, options);
  assert.equal(result.kind, "records", `"${message}" → ${JSON.stringify(result)}`);
  return result.items;
};

// { message: what `read` should make of it }
function each(examples, read) {
  for (const [message, expected] of Object.entries(examples)) assert.deepEqual(read(message), expected, message);
}
const signed = ({ type, amount }) => (type === "revenue" ? amount : -amount);
const only = (message, options) => {
  const items = records(message, options);
  assert.equal(items.length, 1, `"${message}" → ${JSON.stringify(items)}`);
  return items[0];
};

test("what was spent is recorded, however it is said", () => {
  each({
    "今天吃鸡饭18块": [18, "吃鸡饭"],
    "spent 50 on fuel": [50, "fuel"],
    "I spent 12 on lunch": [12, "lunch"],
    "spent rm20 on lunch today": [20, "lunch"],
    "今天午餐花了15块": [15, "午餐"],
    "我今天花了20块吃饭": [20, "吃饭"],
    "用了50块买菜": [50, "买菜"],
    "买菜用了35块6": [35.6, "买菜"],
    "停车花费 5": [5, "停车"],
    "买了几个面包 12": [12, "买了几个面包"],
    "买了几块蛋糕 20": [20, "买了几块蛋糕"],
    "买茶几 200": [200, "买茶几"],
    "检查身体 200": [200, "检查身体"],
    "total wine 88": [88, "total wine"],
    "rent 1,200": [1200, "rent"],
    "lunch 12": [12, "lunch"],
    "lunch cost 12": [12, "lunch"],
    "lunch: 12": [12, "lunch"],
    "lunch = RM12.90": [12.9, "lunch"],
    "买了一杯10块的奶茶": [10, "买了一杯奶茶"],
    "交了两百块电费": [200, "交了电费"],
    "午餐（12）": [12, "午餐"],
  }, (message) => { const { amount, note } = only(message); return [amount, note]; });
});

test("asked to record something: that isn't part of it", () => {
  each({
    "帮我记一下午餐12": [-12, "午餐"],
    "麻烦你帮我记录午餐12块": [-12, "午餐"],
    "记一笔午餐12": [-12, "午餐"],
    "记账 午餐12": [-12, "午餐"],
    "新增支出 午餐12": [-12, "午餐"],
    "可以帮我记午餐12吗？": [-12, "午餐"],
    "记一笔收入 500": [500, "收入"],
    "add lunch 12": [-12, "lunch"],
    "Please record lunch 12": [-12, "lunch"],
    "can you add lunch 12?": [-12, "lunch"],
    "add an expense of 12 for lunch": [-12, "lunch"],
    "record salary 3000": [3000, "salary"],
    // These are things.
    "add maths tuition 100": [-100, "add maths tuition"],
    "add-on 5": [-5, "add-on"],
    "log cake 80": [-80, "log cake"],
    "record player 200": [-200, "record player"],
    "记录本 10": [-10, "记录本"],
    "记账本 10": [-10, "记账本"],
    "记号笔 5": [-5, "记号笔"],
    "加油50": [-50, "加油"],
    "加蛋 1.5": [-1.5, "加蛋"],
  }, (message) => { const item = only(message); return [signed(item), item.note]; });
  assert.equal(parse("add lunch").why, "amount");
  assert.equal(parse("can you add up what i spent on food in 2026?").kind, "question");
  assert.deepEqual(parseMessage("帮我记一下转50去tng", { today: TODAY, wallets: [{ id: "bank", name: "Maybank", kind: "bank" }, { id: "tng", name: "TNG", kind: "ewallet" }] }).items.map((i) => i.type), ["transfer"]);
});

test("amounts in digits, in Chinese and in both", () => {
  each({
    "12块5": 12.5, "18块50": 18.5, "18块05": 18.05, "12块半": 12.5, "12块5毛": 12.5, "35块6": 35.6, "10块5": 10.5, "3块50": 3.5,
    "十八块五": 18.5, "两块五": 2.5, "十二块五毛": 12.5, "三块半": 3.5, "五毛": 0.5, "三点五块": 3.5,
    "18.5块": 18.5, "18块钱": 18, "1,200块": 1200, "１２．５０": 12.5, ".50": 0.5, "RM1,234.50": 1234.5, "$5.90": 5.9, "12rm": 12,
    "50 sen": 0.5, "3 ringgit 50 sen": 3.5, "coffee 5 ringgit 50": 5.5, "5令吉50": 5.5, "50 ringgit": 50, "午餐12。5": 12.5, "lunch 12+3": 15,
    "一百零五块": 105, "一百二": 120, "两百五": 250, "一千零八": 1008, "一万五": 15000, "一万五千": 15000,
    "十万": 100000, "十二万": 120000, "十五万": 150000, "二十万": 200000, "五十万": 500000, "十万零五百": 100500, "一百万": 1000000, "两千万": 20000000,
    "3百": 300, "3千": 3000, "4千": 4000, "1千5": 1500, "2万": 20000, "1.5万": 15000, "10万": 100000,
    "首付10万": 100000, "首付十万": 100000, "二十万 首付": 200000, "买车五十万": 500000, "房租一千二": 1200,
    "salary 3k": 3000, "1.5k bonus": 1500, "rent 1.2k": 1200, "买菜花了三十五": 35, "lunch 12,50": 12.5, "房租 1，200": 1200,
    "早餐四块九十仙": 4.9, "停车一块五十仙": 1.5, "五令吉五十仙 早餐": 5.5, "四块九毛五 早餐": 4.95, "12块50仙": 12.5, "停车5块20分钟": 5, "吃面5块十分好吃": 5,
  }, (message) => only(message).amount);
});

test("so many at a price each are multiplied", () => {
  each({
    "kopi 2 x 2.50": [5, "kopi"],
    "kopi 2x2.50": [5, "kopi"],
    "kopi rm2.50 x 2": [5, "kopi"],
    "movie tickets 2 x 18": [36, "movie tickets"],
    "奶茶 8块 x 3": [24, "奶茶"],
    "bought 3 shirts at 20 each": [60, "bought 3 shirts"],
    "2 nasi lemak 5 each": [10, "2 nasi lemak"],
    "买了3杯奶茶，每杯8块": [24, "买了3杯奶茶，每杯"],
    // Not those
    "2 shirts at 20": [20, "2 shirts"],
    "一杯咖啡5块": [5, "一杯咖啡"],
    "photo 4x6 2.50": [2.5, "photo 4x6"],
    "4x4 tyre 300": [300, "4x4 tyre"],
    "kopi 2x 5": [5, "kopi 2x"],
    "petrol 50 (24.39L x 2.05)": [50, "petrol (24.39L x 2.05)"],
  }, (message) => { const { amount, note } = only(message); return [amount, note]; });
});

test("a number that counts, names or tells the time is not the amount", () => {
  each({
    "2杯咖啡 15": [15, "2杯咖啡"],
    "2杯咖啡十五块": [15, "2杯咖啡"],
    "买了3个包子 6块": [6, "买了3个包子"],
    "2 kopi 5": [5, "2 kopi"],
    "10 eggs 6": [6, "10 eggs"],
    "bought 2 shirts for 80": [80, "bought 2 shirts"],
    "school uniform 2 sets 80": [80, "school uniform 2 sets"],
    "一块蛋糕 12": [12, "一块蛋糕"],
    "两块鸡 15": [15, "两块鸡"],
    "和朋友一块吃饭 50": [50, "和朋友一块吃饭"],
    "lunch 15 for 2": [15, "lunch for 2"],
    "3 for 10 socks": [10, "3 socks"],
    "3-4 pax 60": [60, "3-4 pax"],
    "7-11 snacks 8": [8, "7-11 snacks"],
    "99 speedmart 25": [25, "99 speedmart"],
    "Maxis 5G plan 98": [98, "Maxis 5G plan"],
    "iPhone 15 case 49": [49, "iPhone 15 case"],
    "PS5 game 200": [200, "PS5 game"],
    "RON95 petrol 60": [60, "RON95 petrol"],
    "Form 4 tuition 200": [200, "Form 4 tuition"],
    "term 2 fees 300": [300, "term 2 fees"],
    "dorm 3 rent 400": [400, "dorm 3 rent"],
    "hair perm 150": [150, "hair perm"],
    "grab 5km 12": [12, "grab 5km"],
    "10:30 lunch 12": [12, "10:30 lunch"],
    "0123456789 topup 30": [30, "0123456789 topup"],
    "3天2夜 hotel 500": [500, "3天2夜 hotel"],
    "千层蛋糕 15": [15, "千层蛋糕"],
    "万事达卡年费 50": [50, "万事达卡年费"],
    "百货公司 50": [50, "百货公司"],
    "百事 3": [3, "百事"],
    "七喜 3": [3, "七喜"],
    "10块三明治": [10, "三明治"],
    "10月水费 50": [50, "10月水费"],
    "2026年车险 1200": [1200, "2026年车险"],
    "lunch 25 at 1 utama": [25, "lunch at 1 utama"],
    "groceries 25 at 99 speedmart": [25, "groceries at 99 speedmart"],
    "groceries 25 speedmart": [25, "groceries speedmart"],
    "在99买菜 30": [30, "在99买菜"],
    "snack 8 at 711": [8, "snack at 711"],
    "100 plus 3": [3, "100 plus"],
    "movie 18 hall 5": [18, "movie hall 5"],
    "petrol 50 at pump 3": [50, "petrol at pump 3"],
    "petrol 95 50": [50, "petrol 95"],
    "petrol 95": [95, "petrol"],
    "lunch 60 with 1 friend": [60, "lunch with 1 friend"],
    "dinner 800 with 25 colleagues": [800, "dinner with 25 colleagues"],
    "dinner 60 at 8": [60, "dinner at 8"],
    "lunch 12 at 1230": [12, "lunch at 1230"],
    "kfc 25 2 set": [25, "kfc 2 set"],
    "kfc 25 set": [25, "kfc set"],
    "size 38 shoes 120": [120, "size 38 shoes"],
    "airmax 90 shoes 400": [400, "airmax 90 shoes"],
    "iphone 4999": [4999, "iphone"],
    "table 5 lunch 60": [60, "table 5 lunch"],
    "usj 10 lunch 25": [25, "usj 10 lunch"],
    "grab from 1 utama to ss2 15": [15, "grab from 1 utama to ss2"],
    "shopee 10.10 sale 45.90": [45.9, "shopee 10.10 sale"],
    "lunch 11.11": [11.11, "lunch"],
    "24/7 gym 100": [100, "24/7 gym"],
    "laptop instalment 3/12 250": [250, "laptop instalment 3/12"],
    "分期 3/12 手机 250": [250, "分期 3/12 手机"],
    "laptop for 2050": [2050, "laptop"],
    "rent 2026": [2026, "rent"],
    "insurance 2026 1500": [1500, "insurance 2026"],
  }, (message) => { const { amount, note } = only(message); return [amount, note]; });
});

test("a number in the name of a category is not the amount, unless it is the only one", () => {
  const own = categories("Food", "Renamed 86", "Form 4", "Trip 2027", "Rent 500", "二胎 2");
  each({
    "spent 2342.99 on Renamed 86": [[2342.99, "Renamed 86", "Renamed 86"]],
    "form 4 tuition 120": [[120, "Form 4", "form 4 tuition"]],
    "form 4 50, form 4 20": [[50, "Form 4", "form 4"], [20, "Form 4", "form 4"]],
    "trip 2027 deposit 300": [[300, "Trip 2027", "trip 2027 deposit"]],
    "二胎 2 奶粉 88": [[88, "二胎 2", "二胎 2 奶粉"]],
    "rent 500": [[500, "Rent 500", "rent"]],
    "rent 500 450": [[450, "Rent 500", "rent 500"]],
    "lunch 86, form 4 30": [[86, "Food", "lunch"], [30, "Form 4", "form 4"]],
  }, (message) => records(message, { categories: own }).map(({ amount, categoryId, note }) => [amount, categoryId, note]));
});

test("how many of a dish is not its price", () => {
  each({
    "lunch 2 chicken rice 17": [17, "lunch 2 chicken rice"],
    "tapau 2 nasi lemak 7": [7, "tapau 2 nasi lemak"],
    "打包 2 鸡饭 17": [17, "打包 2 鸡饭"],
    "mamak 2 roti canai 5": [5, "mamak 2 roti canai"],
    "dinner 3 dish 1 soup 45": [45, "dinner 3 dish 1 soup"],
    "bought 10 nasi lemak 8.40": [8.4, "bought 10 nasi lemak"],
    "2 chicken rice, 17": [17, "2 chicken rice"],
    "2 burgers, coffee 15": [15, "2 burgers, coffee"],
    "2 nasi lemak, 3 teh, total 15": [15, "2 nasi lemak, 3 teh"],
    // "for" with the price, or with how many ate
    "bought 2 kopi for 5": [5, "bought 2 kopi"],
    "got 3 roti for 4.50": [4.5, "got 3 roti"],
    "10 eggs for 5": [5, "10 eggs"],
    "2 kopi and roti for 8": [8, "2 kopi and roti"],
    "ordered 4 burger for 32 for dinner": [32, "ordered 4 burger for dinner"],
    "bought cake for 30 from lotus": [30, "bought cake from lotus"],
    "bought dinner for 4, rm60": [60, "bought dinner for 4"],
    "bought cake for 2, 30": [30, "bought cake for 2"],
    "bought tickets for 4 60": [60, "bought tickets for 4"],
  }, (message) => { const { amount, note } = only(message); return [amount, note]; });
  each({
    "kopi 2 roti 3": [[2, "kopi"], [3, "roti"]],
    "lunch 8 snacks 5": [[8, "lunch"], [5, "snacks"]],
    "lunch 4 coffee 2 parking 20": [[4, "lunch"], [2, "coffee"], [20, "parking"]],
    "lunch 2 chicken rice 17 dinner 20": [[17, "lunch 2 chicken rice"], [20, "dinner"]],
    "12 lunch, 5 drinks": [[12, "lunch"], [5, "drinks"]],
    "16 parking and lunch 12": [[16, "parking"], [12, "lunch"]],
    "15 lunch and dinner 20": [[15, "lunch"], [20, "dinner"]],
    "16 lunch and bought shoes for 104": [[16, "lunch"], [104, "bought shoes"]],
    "bought 1 cake for 30, 2 kopi for 6": [[30, "bought 1 cake"], [6, "2 kopi"]],
  }, (message) => records(message).map(({ amount, note }) => [amount, note]));
});

test("several things in one message are several records", () => {
  each({
    "lunch 12, coffee 5": [[12, "lunch"], [5, "coffee"]],
    "lunch 12 and coffee 5": [[12, "lunch"], [5, "coffee"]],
    "12 lunch, 5 coffee": [[12, "lunch"], [5, "coffee"]],
    "spent 50 on fuel and 12 on lunch": [[50, "fuel"], [12, "lunch"]],
    "lunch 12 dinner 20": [[12, "lunch"], [20, "dinner"]],
    "鸡饭12块和咖啡5块": [[12, "鸡饭"], [5, "咖啡"]],
    "早餐8，午餐12，晚餐25": [[8, "早餐"], [12, "午餐"], [25, "晚餐"]],
    "午餐12块晚餐20块停车3块": [[12, "午餐"], [20, "晚餐"], [3, "停车"]],
    "午餐18块 20块晚餐": [[18, "午餐"], [20, "晚餐"]],
    "午餐12，200块的鞋": [[12, "午餐"], [200, "鞋"]],
    "加油50加停车3": [[50, "加油"], [3, "停车"]],
    "lunch 12. coffee 5.": [[12, "lunch"], [5, "coffee"]],
    "bus 3, lunch 12": [[3, "bus"], [12, "lunch"]],
    "买了面包，牛奶 15，停车 3": [[15, "买了面包，牛奶"], [3, "停车"]],
    "午餐12，咖啡5，一共17": [[12, "午餐"], [5, "咖啡"]],
    "吃面八块钱然后喝咖啡五块钱": [[8, "吃面"], [5, "喝咖啡"]],
    "1. 午餐 12 2. 晚餐 15": [[12, "午餐"], [15, "晚餐"]],
    "1.午餐12 2.晚餐15": [[12, "午餐"], [15, "晚餐"]],
    // Without a comma, and with things it doesn't know
    "nasi lemak 5.50 milo ais 2.20": [[5.5, "nasi lemak"], [2.2, "milo ais"]],
    "lunch 12 coffee 5 lego 50": [[12, "lunch"], [5, "coffee"], [50, "lego"]],
    "tnb 150 air selangor 30 unifi 129": [[150, "tnb"], [30, "air selangor"], [129, "unifi"]],
    "aeon milk 6.50 bread 4.20 eggs 12": [[6.5, "aeon milk"], [4.2, "bread"], [12, "eggs"]],
    "breakfast 8 groceries 120": [[8, "breakfast"], [120, "groceries"]],
    "玩具103 门票112.55": [[103, "玩具"], [112.55, "门票"]],
    "洗衣98 快递12": [[98, "洗衣"], [12, "快递"]],
    "laundry 12 toys 35.90": [[12, "laundry"], [35.9, "toys"]],
    "zus 12.90 tealive 10.90": [[12.9, "zus"], [10.9, "tealive"]],
    "lunch 15 sst 1": [[15, "lunch"], [1, "sst"]],
    "2份早餐 一份8块 一份10块": [[8, "2份早餐 一份"], [10, "一份"]],
    // Some before their things and some after them, with and without a currency
    "bought skincare for 108, detergent rm90": [[108, "bought skincare"], [90, "detergent"]],
    "add doctor 68\nbought dentist for 97": [[68, "doctor"], [97, "bought dentist"]],
    "29.44 房租 和 RM529 机票": [[29.44, "房租"], [529, "机票"]],
    "6.16 鞋子，还有房租 66块": [[6.16, "鞋子"], [66, "房租"]],
    "20 剪发，还有房租 RM 5285.41": [[20, "剪发"], [5285.41, "房租"]],
    "花了12吃午餐和咖啡5块": [[12, "吃午餐"], [5, "咖啡"]],
    "vet for 86 ringgit + 92 donation": [[86, "vet"], [92, "donation"]],
    "lunch 12+3 coffee": [[12, "lunch"], [3, "coffee"]],
    "看演唱会 RM267。捐款 2,027": [[267, "看演唱会"], [2027, "捐款"]], // no year
    // Each begins as if it were the only one
    "add lunch 12, add coffee 5": [[12, "lunch"], [5, "coffee"]],
    "帮我记午餐12，记一笔网费87块": [[12, "午餐"], [87, "网费"]],
    // What belongs to a number ends with the line, the comma or the date
    "6412块1, 利息433块": [[6412.1, ""], [433, "利息"]],
    "房租23块2，晚餐8块": [[23.2, "房租"], [8, "晚餐"]],
    "for 8588 ringgit\n89.94 milk powder": [[8588, ""], [89.94, "milk powder"]],
    // Each has its price behind a "for"
    "petrol for 60 and parking for 5": [[60, "petrol"], [5, "parking"]],
    "dinner for 45 and drinks for 10": [[45, "dinner"], [10, "drinks"]],
    "bought milk for 8, bread for 4, eggs for 24": [[8, "bought milk"], [4, "bread"], [24, "eggs"]],
    "bought a bag for 80\nlunch for 15": [[80, "bought a bag"], [15, "lunch"]],
  }, (message) => records(message).map(({ amount, note }) => [amount, note]));
});

test("a total is not one more thing; what it came to in the end counts", () => {
  each({
    "午餐12块咖啡5块一共17块": [12, 5],
    "lunch rm12 coffee rm5 total rm17": [12, 5],
    "lunch 12 dinner 20 total 32": [12, 20],
    "一共17，午餐12，咖啡5": [12, 5],
    "午餐12 咖啡5 = 17": [12, 5],
    "午餐12，咖啡5，一共17，停车3": [12, 5, 3],
    "subtotal 30 sst 1.80 total 31.80": [31.8],
    "shoes 100 after discount 80": [80],
    "鞋子原价100，折后80": [80],
    "lunch rm25 now rm20": [20],
    "salary 5000 after tax 4500": [4500],
    "lunch 12, now dinner 20": [12, 20],
    // With or without a comma before it, and with more words
    "lunch 12, coffee 5, total paid 17": [12, 5],
    "lunch 12, coffee 5 total 17": [12, 5],
    "lunch 12 + coffee 5 = 17": [12, 5],
    "午餐12，咖啡5 一共17": [12, 5],
    "milk 7.50, eggs 13, bread 4.20 = 24.70": [7.5, 13, 4.2],
  }, (message) => records(message).map(({ amount }) => amount));
});

test("one thing stays one record", () => {
  each({
    "sandwich 8": [8, "sandwich"],
    "fish and chips 15": [15, "fish and chips"],
    "2 fish and chips 30": [30, "2 fish and chips"],
    "2 coffees and 3 teas 25": [25, "2 coffees and 3 teas"],
    "和牛 100": [100, "和牛"],
    "H&M 80": [80, "H&M"],
    "买了面包，牛奶，一共15": [15, "买了面包，牛奶"],
    "18块5杯": [18, "5杯"],
    "lunch 12+3": [15, "lunch"],
    "lunch 12+3 tax": [15, "lunch tax"],
    "花了1块买面包": [1, "买面包"],
    "添加剂 12": [12, "添加剂"],
    // For so many people
    "team lunch for 25, 600": [600, "team lunch for 25"],
    "wedding dinner for 200, rm20000": [20000, "wedding dinner for 200"],
    "dinner 6 ppl 240": [240, "dinner 6 ppl"],
    // So many of each, and one price for all
    "2 nasi lemak and 1 teh 9": [9, "2 nasi lemak and 1 teh"],
    "breakfast 2 roti canai and 1 teh 5.50": [5.5, "breakfast 2 roti canai and 1 teh"],
    "lunch 2 burgers and 1 coke 25": [25, "lunch 2 burgers and 1 coke"],
    "2 nasi lemak, 3 teh 15": [15, "2 nasi lemak, 3 teh"],
  }, (message) => { const { amount, note } = only(message); return [amount, note]; });
});

test("what came in is income, what went out is an expense", () => {
  each({
    "工资 5000": 5000, "发工资了 4500": 4500, "salary 3000": 3000, "bonus 500": 500, "dividend 200": 200, "利息 12.5": 12.5, "兼职 800": 800,
    "salary after tax 3000": 3000, "税后工资 3000": 3000, "got paid 3000": 3000, "收到付款 500": 500, "earned 50": 50, "received 50 from Ali": 50,
    "refund 30": 30, "退款 衣服 50": 50, "tax refund 300": 300, "退税 300": 300, "cashback 5": 5, "ang pao 50": 50, "收到红包 100": 100,
    "妈妈给我 200": 200, "Ali 还我 50": 50, "sold old phone 500": 500, "收入 3000": 3000, "支付宝收入 50": 50,
    "退了衣服 50": 50, "跟朋友借了200": 200, "中万字 500": 500, "I got 50 from my brother": 50,
    "income tax 500": -500, "car loan interest 300": -300, "贷款利息 500": -500, "hire freelance designer 500": -500, "给员工工资 1500": -1500,
    "paid salary to maid 1500": -1500, "给妈妈 200": -200, "还 Ali 50": -50, "给红包 50": -50, "发红包 50": -50, "外卖 25": -25, "won ton mee 8": -8,
    "买彩票 20": -20, "退烧药 15": -15, "got lunch from mcd 12": -12, "借给朋友 200": -200,
    // To or for somebody, not to me
    "给我妈500": -500, "转给我妈500": -500, "还我朋友 50": -50, "还钱给我爸 300": -300, "借给我朋友 200": -200, "给我孩子买奶粉 60": -60, "给我的猫买猫粮 50": -50,
    "给我三哥 100": -100, "给我三百": 300, "妈妈给我的零用钱 50": 50, "我妈给我500": 500, "阿明还钱给我 50": 50, "还我的信用卡 500": -500,
    "妈妈给我买菜钱 200": 200, "妈妈给我买了鞋 200": -200, "跟我妈借了200": 200, "阿明跟我借了200": -200, "朋友向我借了200": -200, "阿明借我200": 200,
    "mum sent me 200": 200, "transfer to mum 500": -500, "ang pow from boss 50": 50, "ang pow for wedding 100": -100, "ang pow to niece 20": -20,
    "派红包200": -200, "过年派红包500": -500, "封红包200": -200, "塞红包50": -50, "sent angpow 200": -200, "giving angpow 200": -200, "老板派红包100": 100,
    // Given, or given back
    "ali pay me 50": 50, "ali pay me back 50": 50, "ali return me 50": 50, "got back 30 from ali": 30, "deposit returned 500": 500, "borrowed 200 from ali": 200,
    "returned 50 to ali": -50, "阿明转我50": 50, "阿明付我50": 50, "收房租1200": 1200, "公交3微信": -3,
    // A bill, wages for somebody, interest to pay
    "收到水电费账单 120": -120, "received tnb bill 150": -150, "收到客户付款 500": 500, "maid salary 1500": -1500, "女佣工资 1500": -1500, "salary for maid 1500": -1500,
    "credit card interest 50": -50, "信用卡利息 50": -50, "fd interest 200": 200, "payday 3000": 3000, "payday lunch 15": -15, "gaji 3000": 3000,
    "salary for december 5000": 5000, "加班费200": 200, "年终奖5000": 5000, "双薪5000": 5000, "hibah 1.20": 1.2, "bonus to ali 50": -50,
    // 卖 in other words
    "卖掉旧手机 300": 300, "卖车 20000": 20000, "早餐烧卖 6.5": -6.5, "小卖部 零食 5": -5, "专卖店 鞋 200": -200, "大卖场 买菜 80": -80, "贩卖机 3": -3,
  }, (message) => signed(only(message)));

  const income = (message) => records(message).map(signed);
  assert.deepEqual(income("salary 3000, rent 1200"), [3000, -1200]);
  assert.deepEqual(income("工资3000，给妈妈500"), [3000, -500]);
  assert.deepEqual(income("收到 Alice 50，Bob 30"), [50, 30]);
  assert.deepEqual(income("收到奖金 500，玩具 55"), [500, -55], "a list of who paid, not of what came in");
  assert.deepEqual(income("received bonus 500, toys 55"), [500, -55]);
  for (const said of ["refund today 50", "rm50 refund today", "refund to me 50"]) assert.deepEqual(income(said), [50], said);
  assert.deepEqual(income("refund to ali 50"), [-50]);

  // An expense never goes under Salary, and income without a word for it does.
  for (const message of ["income tax 500", "car loan interest 300", "hire freelance designer 500"]) {
    assert.notEqual(only(message).categoryId, "Salary", message);
  }
  for (const message of ["bonus 500", "dividend 200", "妈妈给我 200", "房租收入 1200", "卖掉旧手机 300"]) {
    assert.equal(only(message, { categories: [...ENGLISH.slice(0, -1), ...CHINESE] }).categoryId, "工资", message);
  }
});

const dates = (options) => (message) => records(message, options).map((item) => item.dateISO);
test("dates: relative, with the day first, and in words", () => {
  each({
    "lunch 12": ["2026-10-31"],
    "今天午餐 12": ["2026-10-31"],
    "昨天午餐 12": ["2026-10-30"],
    "昨晚吃火锅 120": ["2026-10-30"],
    "last night hotpot 120": ["2026-10-30"],
    "前天 午餐 12": ["2026-10-29"],
    "the day before yesterday lunch 12": ["2026-10-29"],
    "大前天 午餐 12": ["2026-10-28"],
    "3月5日 加油 50": ["2026-03-05"],
    "三月五号 午餐 12": ["2026-03-05"],
    "2026年3月5日 午餐 12": ["2026-03-05"],
    "2026-03-05 lunch 12": ["2026-03-05"],
    "5/3/2026 lunch 12": ["2026-03-05"],
    "5/3 lunch 12": ["2026-03-05"],
    "25/12 gift 100": ["2026-12-25"],
    "12/25 gift 100": ["2026-12-25"],
    "lunch 12 on 5 March": ["2026-03-05"],
    "March 5th lunch 12": ["2026-03-05"],
    "去年12月30日 午餐 12": ["2025-12-30"],
    "5号 房租 1200": ["2026-10-05"],
    "上个月25号 晚餐 50": ["2026-09-25"],
    "周五晚餐 50": ["2026-10-30"],
    "上周五晚餐 50": ["2026-10-23"],
    "monday lunch 12": ["2026-10-26"],
    "3 days ago lunch 12": ["2026-10-28"],
    "两天前 午餐 12": ["2026-10-29"],
    "2个星期前 午餐 12": ["2026-10-17"],
    "1个月前 鞋子 120": ["2026-09-30"],
    "ytd lunch 12": ["2026-10-30"],
    "yesterday's lunch 12": ["2026-10-30"],
    "1号房租1200": ["2026-10-01"],
    "5号房贷 1500": ["2026-10-05"],
    "5号店租 1500": ["2026-10-05"],
    "gift 100 3/12": ["2026-12-03"],
    "lunch 12 yesterday night": ["2026-10-30"],
    "3天前面包 8块": ["2026-10-28"],
    "帮我记一下周三午餐12": ["2026-10-28"],
    "下周三 订金 12": ["2026-11-04"],
    "5号桌子 65块": ["2026-10-05"],
    // Between a day and an amount
    "oct 5 lunch 12": ["2026-10-05"],
    "lunch oct 5 rm87": ["2026-10-05"],
    "lunch oct 5 12": ["2026-10-05"],
    "on october 2 1006 rent": ["2026-10-02"],
    "rent oct 5 2025.50": ["2026-10-05"],
    "insurance rm8 oct 5": ["2026-10-05"],
    "10月5号花了七十二块买洗衣粉": ["2026-10-05"],
    "5/10付了九十块保费": ["2026-10-05"],
    "insurance 9540rm 5 oct": ["2026-10-05"],
    "insurance 9540rm 3 days ago": ["2026-10-28"],
    "rent 5 oct 2025 800": ["2025-10-05"],
    "电话费 RM6816 9月30日": ["2026-09-30"],
    "房租 2000 9月30日": ["2026-09-30"],
    "2025 9月30日 房租 2000": ["2025-09-30"],
    // Not dates
    "24/7 gym 100": ["2026-10-31"],
    "laptop instalment 3/12 250": ["2026-10-31"],
    "两年前买的手机 修理 200": ["2026-10-31"],
    "7-11 snacks 8": ["2026-10-31"],
    "3-4 pax 60": ["2026-10-31"],
    "1/2 chicken 15": ["2026-10-31"],
    "5号电池 12": ["2026-10-31"],
    "TGI Fridays 80": ["2026-10-31"],
    "3日2夜 旅行 500": ["2026-10-31"],
    "15日本餐": ["2026-10-31"],
    "5号桌 65块": ["2026-10-31"],
    "cake dec 25.50": ["2026-10-31"],
    "eggs 5.29. vet RM 2089.25. 6,970 gift": ["2026-10-31", "2026-10-31", "2026-10-31"],
  }, dates());
  assert.deepEqual([parse("rent 5 oct 2025").kind, parse("rent 5 oct 2025").why], ["unclear", "amount"]); // a day, and no amount
});

test("a date counts for what it stands with, and for all when it says so", () => {
  each({
    "rent 189 on oct 5\noct 5 toll 7.20": ["2026-10-05", "2026-10-05"],
    "早餐8,10月5号午餐12": ["2026-10-31", "2026-10-05"], // no space behind the comma
    "午餐12,3天前晚餐20": ["2026-10-31", "2026-10-28"],
    "lunch 12,5 oct dinner 20": ["2026-10-31", "2026-10-05"],
    "昨天午餐12，晚餐20": ["2026-10-30", "2026-10-30"],
    "昨天，午餐12，晚餐20": ["2026-10-30", "2026-10-30"],
    "dinner 30 yesterday, parking 5": ["2026-10-30", "2026-10-30"],
    "lunch 12, coffee 5 yesterday": ["2026-10-30", "2026-10-30"],
    "午餐12，昨天晚餐20": ["2026-10-31", "2026-10-30"],
    "今天早餐8块，午餐12块，昨天晚餐25块": ["2026-10-31", "2026-10-31", "2026-10-30"],
    // Behind the amounts, without a comma
    "lunch 20 yesterday dinner 30 today": ["2026-10-30", "2026-10-31"],
    "午餐20昨天晚餐30今天": ["2026-10-30", "2026-10-31"],
    "lunch 20 yesterday dinner 30": ["2026-10-31", "2026-10-30"],
  }, dates());
});

test("a day without a year is the nearest that makes sense", () => {
  each({
    "12月30日 午饭 12": ["2026-12-30"],
    "30/12 dinner 50": ["2026-12-30"],
    "1月1日 午饭 12": ["2027-01-01"],
    "28号 晚餐 50": ["2026-12-28"],
    "昨晚 晚餐 50": ["2027-01-01"],
  }, dates({ today: "2027-01-02" }));
  each({
    "12/25 礼物 100": ["2026-12-25"],
    "12月30日 房租 1200": ["2026-12-30"],
    "25号 房租 1200": ["2026-11-25"],
  }, dates({ today: "2026-11-20" }));
});

test("from one day to another: the first of them, and no amount", () => {
  each({
    "hotel 800 from 24 to 26 dec": [800, "hotel", "2026-12-24"],
    "hotel 24-26 dec 800": [800, "hotel", "2026-12-24"],
    "hotel 800 from 28 dec to 2 jan": [800, "hotel", "2026-12-28"],
    "酒店800 12月24日到26日": [800, "酒店", "2026-12-24"],
    "24号到26号酒店800": [800, "酒店", "2026-10-24"],
    "lunch 12 - 26 oct": [12, "lunch", "2026-10-26"],
  }, (message) => { const { amount, note, dateISO } = only(message); return [amount, note, dateISO]; });
});

test("a number like a year beside a month is one only if it may be this one", () => {
  each({
    "rent 1 dec 2000": [2000, "rent", "2026-12-01"],
    "insurance 15 dec 2000": [2000, "insurance", "2026-12-15"],
    "salary 28 nov 2000": [2000, "salary", "2026-11-28"],
    "salary nov 2000": [2000, "salary nov", TODAY],
    "rent dec 2025 1200": [1200, "rent dec 2025", TODAY],
    "rent 1 dec 2025 1200": [1200, "rent", "2025-12-01"],
  }, (message) => { const { amount, note, dateISO } = only(message); return [amount, note, dateISO]; });
  assert.equal(parse("salary nov 2025").kind, "question");
  assert.equal(parse("report nov 2015").period.from, "2015-11-01");
});

test("a day that doesn't exist is asked about, not saved", () => {
  each({
    "2月30 lunch 12": "2月30",
    "2/30 lunch 12": "2/30",
    "31/4 lunch 12": "31/4",
    "30/2/2026 lunch 12": "30/2/2026",
    "2月30日花了多少": "2月30日",
  }, (message) => { const { kind, why, text } = parse(message); assert.deepEqual([kind, why], ["unclear", "date"], message); return text; });
});

const categoryOf = (options) => (message) => { const { categoryId, guessed } = only(message, options); return guessed ? `${categoryId}?` : categoryId; };
test("categories: Chinese and English words find either kind of name", () => {
  each({
    "加油 60": "交通", "grab 15": "交通", "停车 5": "交通", "诊所 80": "医疗", "看病 80": "医疗", "买药花了30": "医疗", "学费 500": "教育",
    "吃饭 20": "餐饮", "mcd 15": "餐饮", "板面 8": "餐饮", "鸡饭 12": "餐饮", "shopee 80": "购物", "买衣服 80": "购物", "rent 1200": "房租",
    "医院停车 5": "交通", "lunch at hospital 12": "餐饮", "交通费 20": "交通", "salary 3000": "工资", "买菜 45": "餐饮",
  }, categoryOf({ categories: CHINESE }));
  each({
    "加油 60": "Transport", "加了一百块油": "Transport", "shopee refund 50": "Shopping", "午餐 12": "Food", "看医生 60": "Health", "补习 200": "Education", "工资 3000": "Salary", "petrol 50": "Transport",
  }, categoryOf());
  each({
    "petrol 50": "Petrol & Toll", "加油 50": "Petrol & Toll", "loan 800": "Car Loan", "lunch 12": "Eating Out", "买菜 45": "Groceries",
    "movie 30": "🎬 Movies", "dog food 60": "Pets / 宠物", "宠物 60": "Pets / 宠物",
  }, categoryOf({ categories: categories("Eating Out", "Car Loan", "Groceries", "🎬 Movies", "Petrol & Toll", "Pets / 宠物") }));
});

test("categories: food for a cat isn't for Food if there is a category for pets", () => {
  each({ "cat food 60": "Pets", "cat food for the cat 60": "Pets", "food 60": "Food", "猫粮 60": "Pets" }, categoryOf({ categories: categories("Food", "Pets") }));
  each({ "cat food 60": "Food" }, categoryOf({ categories: categories("Food", "Transport") }));
  each({ "milk powder 60": "Milk", "milk 6": "Milk" }, categoryOf({ categories: categories("Food", "Milk", "Family") }));
});

test("categories: a name inside another word doesn't count", () => {
  each({
    "petrol 50": "Transport", "taxi 15": "Transport", "parents 500": "Parents", "rent 1200": "Rent", "pets 30": "Pet", "tax 500": "Tax",
  }, categoryOf({ categories: categories("Pet", "Tax", "Parents", "Rent", "Transport") }));
});

test("categories: learned from the same note, or else the one used last, said to be a guess", () => {
  const transactions = [
    { type: "expense", note: "Zus", categoryId: "Food" },
    { type: "expense", note: "lego", categoryId: "Kids" },
    { type: "revenue", note: "lego", categoryId: "Salary" },
  ];
  const options = { categories: categories("Fun", "Food", "Kids", "Salary"), transactions };
  each({ "Lego 300": "Kids", "zus 12": "Food", "warhammer 12": "Food?", "sold lego 300": "Salary" }, categoryOf(options));
  assert.equal(only("warhammer 12", { categories: options.categories, lastCategoryId: "Kids" }).categoryId, "Kids");
  assert.equal(only("warhammer 12", { categories: options.categories }).categoryId, "Fun");
  assert.equal(only("lunch 12", { categories: [] }).categoryId, null);
});

const asks = (options) => (message) => {
  const { kind, period, income, about } = parse(message, options);
  assert.equal(kind, "question", message);
  return [period.from, period.to, ...(about ? [about.word || `(${about.name})`] : []), ...(income ? ["income"] : [])];
};
const [MONTH, OCTOBER] = [["2026-10-01", "2026-10-31"], ["2026-10-01", "2026-10-31"]];
test("questions: the time they are about", () => {
  each({
    "今天花了多少": ["2026-10-31", "2026-10-31"],
    "what did I spend yesterday": ["2026-10-30", "2026-10-30"],
    "10月5日花了多少": ["2026-10-05", "2026-10-05"],
    "12月30日花了多少": ["2025-12-30", "2025-12-30"],
    "10月1日到10月15日花了多少": ["2026-10-01", "2026-10-15"],
    "这周花了多少": ["2026-10-26", "2026-11-01"],
    "how much did I spend last week": ["2026-10-19", "2026-10-25"],
    "last 7 days": ["2026-10-25", "2026-10-31"],
    "最近三个月花了多少": ["2026-08-01", "2026-10-31"],
    "这个月花了多少": MONTH,
    "summary": MONTH,
    "本月支出": MONTH,
    "上个月花了多少": ["2026-09-01", "2026-09-30"],
    "9月花了多少": ["2026-09-01", "2026-09-30"],
    "九月花了多少": ["2026-09-01", "2026-09-30"],
    "how much in September": ["2026-09-01", "2026-09-30"],
    "march total": ["2026-03-01", "2026-03-31"],
    "how much in may": ["2026-05-01", "2026-05-31"],
    "how much may I spend": MONTH,
    "how much in june not on rent": ["2026-06-01", "2026-06-30"],
    "how much in may not including rent": ["2026-05-01", "2026-05-31"],
    "目前3月花了多少": ["2026-03-01", "2026-03-31"], // not 前3月
    "12月 total": ["2025-12-01", "2025-12-31"], // still to come this year
    "2025年9月花了多少": ["2025-09-01", "2025-09-30"],
    "今年花了多少": ["2026-01-01", "2026-12-31"],
    "how much in 2025": ["2025-01-01", "2025-12-31"],
    "去年花了多少": ["2025-01-01", "2025-12-31"],
    "all time total": ["0000-01-01", "9999-12-31"],
    "report for 2024": ["2024-01-01", "2024-12-31"],
    "2024 total": ["2024-01-01", "2024-12-31"],
    "2 weeks ago how much": ["2026-10-12", "2026-10-18"],
    "3个月前花了多少": ["2026-07-01", "2026-07-31"],
    "3天前花了多少": ["2026-10-28", "2026-10-28"],
    "how much in march last year": ["2025-03-01", "2025-03-31"],
    "how much last march": ["2026-03-01", "2026-03-31"],
    "how much last oct": ["2025-10-01", "2025-10-31"],
    "这个月还剩多少钱": MONTH,
    "上个星期一共花了多少钱": ["2026-10-19", "2026-10-25"], // 一共, not 星期一
    "本周一共花了多少": ["2026-10-26", "2026-11-01"],
    "周一共花了多少": ["2026-10-26", "2026-10-26"],
    "这个月目前晚上花了多少": ["2026-10-01", "2026-10-31"], // not 前晚
    "hello, 你好 how much this week": ["2026-10-26", "2026-11-01"],
    // Without "how much", if the only numbers are those of the time
    "total spending on feb 2": ["2026-02-02", "2026-02-02"],
    "my expenses from 12 to 15 may": ["2026-05-12", "2026-05-15"],
    "total income from may 12 to 15": ["2026-05-12", "2026-05-15", "income"],
    "my expenses in 2025-11": ["2025-11-01", "2025-11-30"],
    "2026-10-05 may total": ["2026-10-05", "2026-10-05"], // no span of days in there
  }, asks());
  each({ "12月花了多少": ["2026-12-01", "2026-12-31"], "1月花了多少": ["2027-01-01", "2027-01-31"] }, asks({ today: "2027-01-02" }));
  assert.deepEqual(parse("这个季度花了多少"), { kind: "unclear", why: "period", text: "季度" });
});

test("questions: from one time to another, and up to now", () => {
  each({
    "8月到10月花了多少": ["2026-08-01", "2026-10-31"],
    "how much from august to october": ["2026-08-01", "2026-10-31"],
    "aug - oct total": ["2026-08-01", "2026-10-31"],
    "11月到2月花了多少": ["2025-11-01", "2026-02-28"],
    "10月到12月花了多少": ["2025-10-01", "2025-12-31"], // December is still to come this year
    "2025年8月到10月花了多少": ["2025-08-01", "2025-10-31"],
    "from august to october 2025": ["2025-08-01", "2025-10-31"],
    "nov 2025 to jan 2026 total": ["2025-11-01", "2026-01-31"],
    "2024到2025花了多少": ["2024-01-01", "2025-12-31"],
    "10月5日到10日花了多少": ["2026-10-05", "2026-10-10"],
    "9月1日到10日花了多少": ["2026-09-01", "2026-09-10"],
    "how much 5-10 oct": ["2026-10-05", "2026-10-10"],
    "how much from oct 5 to 10": ["2026-10-05", "2026-10-10"],
    "5/10到10/10花了多少": ["2026-10-05", "2026-10-10"],
    "周一到周五花了多少": ["2026-10-26", "2026-10-30"],
    "8月和9月花了多少": ["2026-08-01", "2026-09-30"],
    "昨天和今天花了多少": ["2026-10-30", "2026-10-31"],
    "how much have I spent since august": ["2026-08-01", "2026-10-31"],
    "从8月到现在花了多少": ["2026-08-01", "2026-10-31"],
    "how much since 5 oct": ["2026-10-05", "2026-10-31"],
    "从1号到今天花了多少": ["2026-10-01", "2026-10-31"],
    "how much between august and october": ["2026-08-01", "2026-10-31"],
    "今年到目前为止花了多少": ["2026-01-01", "2026-10-31"],
  }, asks());
  // Days still to come are last year's; a span that has begun ends after it began.
  each({
    "4月19号到22号花了多少": ["2025-04-19", "2025-04-22"],
    "how much from apr 19 to 22": ["2025-04-19", "2025-04-22"],
    "4月12号至4月19号花了多少": ["2026-04-12", "2026-04-19"],
    "3月25日到4月20日花了多少": ["2026-03-25", "2026-04-20"],
    "12月25日到1月5日花了多少": ["2025-12-25", "2026-01-05"],
  }, asks({ today: "2026-04-16" }));
  // On a Wednesday, Friday is still to come.
  assert.deepEqual(asks({ today: "2026-10-28" })("周一到周五花了多少"), ["2026-10-26", "2026-10-28"]);
  for (const message of ["how much in q3", "6月和8月花了多少", "8月之前花了多少", "how much before august", "最近几天花了多少", "last few days total"]) {
    assert.deepEqual([parse(message).kind, parse(message).why], ["unclear", "period"], message);
  }
});

test("questions: what they are about", () => {
  each({
    "这个月加油花了多少": [...OCTOBER, "加油"],
    "这个月奶茶花了多少": [...OCTOBER, "奶茶"],
    "昨天午餐多少": ["2026-10-30", "2026-10-30", "午餐"],
    "鸡饭几块钱": [...OCTOBER, "鸡饭"],
    "how much on petrol this month": [...OCTOBER, "petrol"],
    "how much did I spend on Lego last month": ["2026-09-01", "2026-09-30", "Lego"],
    "这个月上海小笼包花了多少钱": [...OCTOBER, "上海小笼包"],
    "这个月买乐高花了多少": [...OCTOBER, "乐高"],
    "这个月花了多少钱在乐高": [...OCTOBER, "乐高"],
    "我想知道乐高在这个月花了多少": [...OCTOBER, "乐高"],
    "这个月乐高总计": [...OCTOBER, "乐高"],
    "交通花了多少": [...OCTOBER, "(交通)"],
    "how much rent this month": [...OCTOBER, "(房租)"],
    "how much on food": [...OCTOBER, "(餐饮)"],
    "这个月吃了多少": [...OCTOBER, "(餐饮)"],
    "food this month": [...OCTOBER, "(餐饮)"],
    "这个月收入多少": [...OCTOBER, "income"],
    "how much did I earn this month": [...OCTOBER, "income"],
    "how much did I make": [...OCTOBER, "income"],
    "工资多少": [...OCTOBER, "(工资)"],
    "我这个月到底花了多少钱啊": OCTOBER,
    "show me my October spending": OCTOBER,
  }, asks({ categories: CHINESE }));
  assert.deepEqual(asks({ categories: categories("Parents", "Rent") })("how much rent"), [...OCTOBER, "(Rent)"]);
  assert.deepEqual(asks({ categories: categories("Car", "Petrol") })("这个月加油花了多少"), [...OCTOBER, "(Petrol)"]);
  each({
    // Several categories are added up.
    "how much on food and transport": [...OCTOBER, "(Food + Transport)"],
    "how much on fish and chips": [...OCTOBER, "fish"],
    // More than the name of a category
    "phone bill this month": [...OCTOBER, "phone bill"],
    "how much on dog food": [...OCTOBER, "dog food"],
    "how much on bills": [...OCTOBER, "(Bills)"],
    // Income, or not
    "how much did I get paid this month": [...OCTOBER, "income"],
    "how much did i spend on make up": [...OCTOBER, "make up"],
    "how much income tax": [...OCTOBER, "income tax"],
    "这个月收入和支出多少": OCTOBER,
    // What kind of bill, or food
    "how much electricity bill": [...OCTOBER, "electricity"],
    "how much tnb bill": [...OCTOBER, "tnb"],
    "how much on food for lunch": [...OCTOBER, "lunch"],
    // Several things, not only categories
    "how much for parking and toll": [...OCTOBER, "(parking + toll)"],
    "petrol and food this month how much": [...OCTOBER, "(petrol + Food)"],
    "停车和过路费多少": [...OCTOBER, "(停车 + 过路费)"],
    "停车加过路费多少": [...OCTOBER, "(停车 + 过路费)"],
    "加油加停车多少": [...OCTOBER, "(加油 + 停车)"],
    "how much on mac and cheese": [...OCTOBER, "mac cheese"],
  }, asks({ categories: categories("Food", "Transport", "Bills") }));
});

test("questions: words that say nothing about what is asked", () => {
  each(Object.fromEntries([
    "how much i spend this month already", "this month how much ah", "pls tell me how much i spent", "show me this month's total", "list my expenses this month",
    "about how much did i spend", "how much roughly this month", "how much on everything", "did i spend anything this month",
    "这个月已经花了多少", "这个月大概花了多少", "到目前为止这个月花了多少", "这个月花了多少啦", "目前为止花了多少", "这个月已经花了多少钱了", "我还花了多少",
  ].map((message) => [message, OCTOBER])), asks({ categories: ENGLISH }));
  assert.deepEqual(asks({ categories: ENGLISH })("这个月吃东西花了多少"), [...OCTOBER, "(Food)"]);
  assert.deepEqual(asks({ categories: ENGLISH })("how much on hand cream"), [...OCTOBER, "hand cream"]);
});

test("an iPhone's ’ is read like '", () => {
  for (const text of ["What’s my spending this month?", "what's my spending this month?", "How’s my spending this month?"]) {
    assert.equal(parseMessage(text, { today: "2026-10-31" }).about, null, text);
  }
  const transactions = [{ type: "expense", amount: 20, note: "McDonald's", dateISO: "2026-10-30" }, { type: "expense", amount: 5, note: "bus", dateISO: "2026-10-30" }];
  assert.equal(answerQuestion(parseMessage("how much at McDonald’s", { today: "2026-10-31" }), { transactions }).expense, 20);
  assert.equal(parseMessage("McDonald’s 25", { today: "2026-10-31", categories: [{ id: "c1", name: "Food" }] }).items[0].note, "McDonald’s", "the note stays as typed");
});

test("answers count the days of the period, by date", () => {
  const transactions = [
    { type: "expense", amount: 1000, dateISO: "2026-11-01", categoryId: "Food", note: "" },
    { type: "expense", amount: 10.1, dateISO: "2026-10-31", categoryId: "Food", note: "奶茶" },
    { type: "expense", amount: 5.2, dateISO: "2026-10-15", categoryId: "Food", note: "tea" },
    { type: "expense", amount: 50, dateISO: "2026-10-02", categoryId: "Transport", note: "Shell" },
    { type: "expense", amount: 8, dateISO: "2026-10-01", categoryId: "Food", note: "Bubble tea with Ali" },
    { type: "revenue", amount: 3000, dateISO: "2026-10-01", categoryId: "Salary", note: "salary" },
    { type: "expense", amount: 2000, dateISO: "2026-09-30", categoryId: "Food", note: "奶茶" },
  ];
  const answer = (message) => answerQuestion(parse(message), { transactions });

  assert.deepEqual(answer("这个月花了多少"), { expense: 73.3, revenue: 3000, net: 2926.7, count: 5, by: "all" });
  assert.deepEqual(answer("9月花了多少"), { expense: 2000, revenue: 0, net: -2000, count: 1, by: "all" });
  assert.deepEqual(answer("今天花了多少"), { expense: 10.1, revenue: 0, net: -10.1, count: 1, by: "all" });
  assert.deepEqual(answer("how much on food"), { expense: 23.3, revenue: 0, net: -23.3, count: 3, by: "category", name: "Food" });
  // 奶茶 finds "bubble tea" and not "tea", and says what was searched for.
  const all = { expense: 73.3, revenue: 3000, net: 2926.7, count: 5 };
  assert.deepEqual(answer("这个月奶茶花了多少"), { expense: 18.1, revenue: 0, net: -18.1, count: 2, by: "words", word: "奶茶", all });
  assert.deepEqual(answer("how much with ali"), { expense: 8, revenue: 0, net: -8, count: 1, by: "words", word: "ali", all });
  // No note mentions petrol: the category it belongs to, and that no note does.
  assert.deepEqual(answer("这个月加油花了多少"), { expense: 50, revenue: 0, net: -50, count: 1, by: "category", name: "Transport", unsaid: "加油" });
  assert.deepEqual(answer("这个月乐高花了多少"), { expense: 0, revenue: 0, net: 0, count: 0, by: "words", word: "乐高", all });
  // Two categories together; and a note with more than the name of one.
  assert.deepEqual(answer("how much on food and transport"), { expense: 73.3, revenue: 0, net: -73.3, count: 4, by: "category", name: "Food + Transport" });
  const party = [{ type: "expense", amount: 90, dateISO: "2026-10-10", categoryId: "Food", note: "Birthday food" }, ...transactions];
  const about = (message) => { const { expense, by } = answerQuestion(parse(message, { transactions: party }), { transactions: party }); return [expense, by]; };
  assert.deepEqual(about("how much on birthday food"), [90, "words"]);
  assert.deepEqual(about("how much on christmas food"), [113.3, "category"]); // no note says that
  // What is said besides the category narrows it down, if a record there says it.
  assert.deepEqual(about("how much on food with ali"), [8, "words"]);
  assert.deepEqual(about("how much did bob spend on food"), [113.3, "category"]);
  // Several things: each record once, and what no note mentions is said.
  const { expense, unknown } = answer("how much on food, bubble tea and parking");
  assert.deepEqual([expense, unknown], [23.3, ["parking"]]);
  // Everything but something
  const but = (message) => { const { expense, leftOut, unknown, name } = answer(message); return [expense, leftOut, unknown, ...(name ? [name] : [])]; };
  each({
    "how much without food this month": [50, "Food", []],
    "how much except food and transport": [0, "Food + Transport", []],
    "without food how much did i spend": [50, "Food", []],
    "how much on food without bubble tea": [5.2, "bubble tea", [], "Food"],
    "how much without lego": [73.3, "lego", ["lego"]],
    "除了奶茶这个月花了多少": [55.2, "奶茶", []],
    "除奶茶外花了多少": [55.2, "奶茶", []],
    "这个月不算奶茶花了多少": [55.2, "奶茶", []],
    "除了奶茶我还花了多少": [55.2, "奶茶", []],
  }, but);
  assert.equal(answer("除夕花了多少").word, "除夕");
  assert.equal(answer("how much is salary minus transport this month").net, 2950);
  // Income asked for: only that is counted.
  assert.deepEqual(answer("这个月收入多少"), { expense: 0, revenue: 3000, net: 3000, count: 1, by: "all" });
});

test("questions: what was spent on a day, with nothing else in the message", () => {
  for (const message of ["5 oct spending", "oct 5 expenses", "total 5 oct", "spent 5 oct", "oct 5 food expenses", "spending on 5 oct"]) {
    const { kind, period } = parse(message);
    assert.deepEqual([kind, period?.from, period?.to], ["question", "2026-10-05", "2026-10-05"], message);
  }
  for (const message of ["lunch cost 5 oct", "spending 5 ringgit", "5 oct spending 20"]) assert.equal(parse(message).kind, "records", message);
});

test("a message with nothing to record or answer says what is missing", () => {
  for (const message of ["", "hello", "谢谢", "今天吃鸡饭", "lunch", "lunch 0", "午餐十几块", "99999999999 lunch", null]) {
    assert.deepEqual(parse(message), { kind: "unclear", why: "amount" }, String(message));
  }
});

test("a very long message is read quickly", () => {
  const start = performance.now();
  records("鸡饭 12，".repeat(5000));
  parse("9".repeat(5000));
  parse(`${"a ".repeat(5000)}?`);
  parse(`how much ${"8月到10月,".repeat(500)}`);
  parse(`how much ${"a and b, ".repeat(500)}`);
  assert.ok(performance.now() - start < 1500);
});
