// Reads a chat message: records to add ("今天吃鸡饭18块", "lunch 12, coffee 5") or a question
// ("这个月加油花了多少"), in Chinese, English and a mix of both. No DOM and no Firebase, and
// the caller says what day it is, so all of it is unit tested (tests/assistant.test.mjs).
import { addDays, dateFromISO, dateObjToISO, isRealDate, roundMoney, startOfWeek } from "../utils.js?v=12";
import { HAN, categoryNamedIn, categoryOfGroup, findWord, isCategoryName, knownWords, mainWord } from "./assistant-words.js?v=1";

const MAX_AMOUNT = 999_999_999.99; // what an amount field takes

// The message the way the rest of this file reads it: small letters, and full-width
// letters, digits and signs ("１２．５？" → "12.5?") and an iPhone's ’ as plain ones. Every
// character stays in its place, so positions fit the original text.
function normalize(text) {
  const lower = text.toLowerCase();
  return (lower.length === text.length ? lower : text.replace(/[A-Z]/g, (c) => c.toLowerCase()))
    // A Chinese comma separates, unless only thousands can follow it: "房租 1，200".
    .replace(/，/g, (comma, at, all) => (/\d$/.test(all.slice(0, at)) && /^\d{3}(?!\d)\s*(?:块|元|令吉|rm)?\s*(?:$|[，,；;。、])/.test(all.slice(at + 1)) ? "," : "、"))
    .replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, " ")
    .replace(/[‘’]/g, "'")
    .replace(/(\d)(?:,(?=\d\d\s*$)|。(?=\d{1,2}\s*(?:$|块|元|rm|[,，、;\n])))/g, "$1."); // "lunch 12,50", "12。5"
}

// "1. 午餐 12 2. 晚餐 15": the numbers of a list become separators.
function withoutListNumbers(text) {
  if (!/^1[.、)）]\s*[^\d\s]/.test(text)) return text;
  let next = 1;
  return text.replace(/(^|\s)(\d{1,2})([.、)）])(?=\s*[^\d\s])/g, (all, before, number) =>
    (Number(number) === next ? (next++, `${before};${" ".repeat(number.length)}`) : all));
}

const overlaps = (a, b) => a.start < b.end && b.start < a.end;
const within = (a, b) => a.start >= b.start && a.end <= b.end;
const span = (m) => ({ start: m.index, end: m.index + m[0].length });

// ── Numbers ─────────────────────────────────────────────────────────────────

const HAN_DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const HAN_UNITS = { 十: 10, 百: 100, 千: 1000, 万: 1e4, 亿: 1e8 };
const NUMERAL = /[零〇一二两三四五六七八九十百千万亿]/;
const ARABIC = /^(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?|^\.\d+/;

// Words that begin with a numeral: "50百货" isn't fifty hundred, "10块三明治" isn't 10.30.
const NUMERAL_WORDS = /^(?:一(?:起|共|定|样|些|直|切|次|番|点)|二(?:手|维|胡)|三(?:明治|文|星|国|亚|七|层|鲜)|四(?:季|川|方)|五(?:花|金|香|谷|星)|六(?:福|神)|七(?:喜|夕)|八(?:宝|达|爪|珍)|九(?:层|龙)|十(?:全|字|足|分|大)|百(?:货|事|威|香|合|盛|利|佳|胜|家|度|果)|千(?:层|岛|万(?=别|不|要)|禧|里)|万(?:事|圣|金油|能|家|宁|寿|达|国|豪|一|代|佛))/;

/**
 * Reads the number that starts at `i`: "1,200", "十八", "两百五" (250), "10万", "1千5"
 * (1500). Returns { value, end, han, units } or null. `han`: it begins in Chinese;
 * `units`: it has one of 十百千万.
 */
function readNumber(s, i) {
  let total = 0; // what 万 and 亿 have counted
  let section = 0; // what is below them
  let digit = null;
  let unit = 0;
  let zero = false; // "一百零五": the 零 makes the 五 a plain 5, not 50
  let j = i;
  while (j < s.length) {
    const rest = s.slice(j, j + 40);
    if (NUMERAL_WORDS.test(rest)) break;
    const arabic = ARABIC.exec(rest);
    if (arabic) {
      if (digit !== null || (rest[0] === "." && /\d/.test(s[j - 1] || ""))) break;
      digit = Number(arabic[0].replaceAll(",", ""));
      j += arabic[0].length;
    } else if (rest[0] in HAN_DIGITS) {
      if (digit !== null) break; // 二三十
      if (HAN_DIGITS[rest[0]] === 0) zero = true;
      else digit = HAN_DIGITS[rest[0]];
      j++;
    } else if (rest[0] in HAN_UNITS) {
      const size = HAN_UNITS[rest[0]];
      if (digit === null && j > i && rest[0] !== "十" && !(size >= 1e4 && section > 0)) break;
      if (size >= 1e4) {
        total += (section + (digit ?? 0) || 1) * size;
        section = 0;
      } else {
        section += (digit ?? 1) * size;
      }
      digit = null;
      unit = size;
      zero = false;
      j++;
    } else {
      break;
    }
  }
  if (j === i) return null;
  if (digit !== null) {
    // "两百五" is 250 and "一万五" 15000, but "十五" is 15 and "1千50" 1050.
    section += unit >= 100 && !zero && digit < 10 && Number.isInteger(digit) ? digit * (unit / 10) : digit;
  }
  return { value: total + section, end: j, han: HAN.test(s[i]), units: unit > 0 };
}

const numberIn = (text) => readNumber(text, 0).value;

// ── Dates ───────────────────────────────────────────────────────────────────

const plusDays = (iso, days) => dateObjToISO(addDays(dateFromISO(iso), days));
const isoDate = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

const HAN_MONTH = "十[一二]?|[一二三四五六七八九]";
const HAN_DAY = "三十一?|二?十[一二三四五六七八九]?|[一二三四五六七八九]";
const MONTHS = ["jan(?:uary)?", "feb(?:ruary)?", "mar(?:ch)?", "apr(?:il)?", "may", "june?", "july?", "aug(?:ust)?", "sept?(?:ember)?", "oct(?:ober)?", "nov(?:ember)?", "dec(?:ember)?"];
const MONTH_NAME = `(?:${MONTHS.join("|")})`;
const monthOfName = (name) => MONTHS.findIndex((m) => new RegExp(`^${m}$`).test(name)) + 1;
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

// The longest first: 大前天 isn't 前天, "day before yesterday" isn't "yesterday".
const RELATIVE_DAYS = [
  [/大前天/g, -3],
  [/(?:the )?day before yesterday|前天|前晚|前日/g, -2],
  [/yesterday|last night|昨天|昨日|昨晚|昨夜/g, -1],
  [/today|tonight|this (?:morning|afternoon|evening)|今天|今日|今晚|今早/g, 0],
  [/大后天/g, 3],
  [/后天/g, 2],
  [/tomorrow|明天|明日|明晚/g, 1],
];

// What makes the number after a month an amount and not a day: "10月 20块", "3月 5个".
const NOT_A_DAY = /^\s?(?:[\d.%]|块|元|毛|角|令吉|rm|ringgit|k(?![a-z])|千|万|百|个|杯|碗|份|包|瓶|张|次)/;
const NOT_THE_DAY = { 号: /^(?:电池|码|线|楼|店|房|位|球|公路)/, 日: /^(?:本|用|常|元|系|式|料|语|文|租|游|\d|[一二两三四五六七]夜)/ }; // 5号电池, 15日本餐
const HALF = /^(?:1\/2|1\/4|3\/4)\s?(?:kg|kilo|dozen|chicken|ayam|day|hour|只|个|斤|公斤|打|天|鸡)/;

/**
 * The dates in a message, in order: [{ start, end, iso, bad, unsure }]. `bad`: there is no
 * such day (2月30日). `unsure`: it may as well be a month and an amount ("10月 12").
 * Without a year, a record's date is the last one that isn't more than two months ahead
 * (12/25 in November is this year's, 12月30日 in January last year's), and a question
 * (`past`) is never about a day to come.
 */
export function findDates(s, today, { past = false } = {}) {
  const found = [];
  const thisYear = Number(today.slice(0, 4));
  const latest = plusDays(today, past ? 0 : 60);
  const possible = (d, m) => d >= 1 && d <= 31 && m >= 1 && m <= 12;

  const add = (m, iso, unsure = false) => {
    const date = { ...span(m), iso, bad: !isRealDate(iso), unsure };
    if (!found.some((f) => overlaps(f, date))) found.push(date);
  };
  const each = (re, use) => {
    for (const m of s.matchAll(re)) {
      const before = s[m.index - 1] || "";
      const rest = s.slice(m.index + m[0].length);
      if (/\d$/.test(m[0]) && /^\d/.test(rest)) continue; // half of a longer number
      if (/^\d/.test(m[0]) && /[\d.,/-]/.test(before)) continue;
      if (/^[a-z]/.test(m[0]) && /[a-z]/.test(before)) continue;
      if (/[a-z]$/.test(m[0]) && /^[a-z]/.test(rest)) continue; // TGI Fridays
      use(m, rest);
    }
  };
  const yearOf = (text) => ({ 今年: thisYear, 去年: thisYear - 1, 明年: thisYear + 1 })[text] ?? Number(text.length === 2 ? `20${text}` : text);
  const dated = (y, m, d) => isoDate(y ? yearOf(y) : [thisYear + 1, thisYear, thisYear - 1].find((year) => isoDate(year, m, d) <= latest), m, d);

  // 2026-03-05, 2026年3月5日
  each(/(\d{4})\s?[-/.年]\s?(\d{1,2})\s?[-/.月]\s?(\d{1,2})(?:\s?[日号])?/g, (m) => {
    if (Number(m[1]) >= 1900 && Number(m[1]) <= 2100) add(m, dated(m[1], Number(m[2]), Number(m[3])));
  });
  // 5/3/2026: the day first, as in Malaysia, unless only the other way round makes sense
  each(/(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})/g, (m) => {
    const [a, b] = [Number(m[1]), Number(m[3])];
    if (m[4].length === 2 && m[2] !== "/") return;
    add(m, possible(a, b) || !possible(b, a) ? dated(m[4], b, a) : dated(m[4], a, b));
  });
  // 3月5日, 去年十二月三十号
  each(new RegExp(`(?:(\\d{4}|今年|去年|明年)年?的?\\s?)?(\\d{1,2}|${HAN_MONTH})\\s?月\\s?(\\d{1,2}|${HAN_DAY})(\\s?[日号])?`, "g"), (m, rest) => {
    const [month, day] = [numberIn(m[2]), numberIn(m[3])];
    if (!m[4] && (HAN.test(m[3]) || !possible(day, month) || NOT_A_DAY.test(rest))) return;
    add(m, dated(m[1], month, day), !m[4]);
  });
  // 5 March, 5th of March 2026, March 5
  each(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s?(?:of )?(${MONTH_NAME})(?:,?\\s(\\d{4}))?`, "g"), (m) => {
    if (possible(Number(m[1]), 1)) add(m, dated(m[3], monthOfName(m[2]), Number(m[1])), true);
  });
  each(new RegExp(`(${MONTH_NAME})\\s?(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s(\\d{4}))?`, "g"), (m, rest) => {
    if (possible(Number(m[2]), 1) && !NOT_A_DAY.test(rest)) add(m, dated(m[3], monthOfName(m[1]), Number(m[2])), true);
  });
  // 5/3
  each(/(\d{1,2})\/(\d{1,2})(?!\/)/g, (m) => {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if ((!possible(a, b) && !possible(b, a)) || HALF.test(s.slice(m.index))) return;
    add(m, possible(a, b) ? dated(null, b, a) : dated(null, a, b));
  });
  // 5号, 上个月25号, on the 5th. Without a month: this month's, or if that is still to
  // come, last month's when that is nearer (28号 on the 2nd)
  const inMonth = (offset, day) => dateObjToISO(new Date(thisYear, Number(today.slice(5, 7)) - 1 + offset, 1)).slice(0, 8) + String(day).padStart(2, "0");
  const nearest = (m, day) => {
    const [before, now] = [inMonth(-1, day), inMonth(0, day)];
    const sooner = dateFromISO(today) - dateFromISO(before) < dateFromISO(now) - dateFromISO(today);
    add(m, isRealDate(before) && (now > today && (past || sooner) || !isRealDate(now)) ? before : now);
  };
  each(new RegExp(`(?:(上个?月|这个?月|本月)的?\\s?)?(?:(\\d{1,2})\\s?([日号])|(${HAN_DAY})(号))`, "g"), (m, rest) => {
    const day = numberIn(m[2] || m[4]);
    if (!possible(day, 1) || /[第月年]/.test(s[m.index - 1] || "") || NOT_THE_DAY[m[3] || m[5]].test(rest)) return;
    if (m[1]) add(m, inMonth(m[1][0] === "上" ? -1 : 0, day));
    else nearest(m, day);
  });
  each(/on (?:the )?(\d{1,2})(?:st|nd|rd|th)/g, (m) => {
    if (possible(Number(m[1]), 1)) nearest(m, Number(m[1]));
  });
  for (const [re, days] of RELATIVE_DAYS) each(re, (m) => add(m, plusDays(today, days)));
  // 周五: the last one, today included. 上周五: last week's.
  const monday = dateObjToISO(startOfWeek(dateFromISO(today)));
  const lastBefore = (weekday, iso) => plusDays(monday, plusDays(monday, weekday) < iso ? weekday : weekday - 7);
  each(/(上上|上|这|本|下)?个?(?:周|星期|礼拜)([一二三四五六日天])/g, (m, rest) => {
    if (/^[福次个杯回趟顿起]/.test(rest)) return; // 周六福, 每周一次
    const weekday = m[2] === "天" ? 6 : "一二三四五六日".indexOf(m[2]);
    const weeks = { 上上: -2, 上: -1, 这: 0, 本: 0, 下: 1 }[m[1]];
    add(m, m[1] ? plusDays(monday, weekday + 7 * weeks) : lastBefore(weekday, plusDays(today, 1)));
  });
  each(new RegExp(`(?:(last|this|past|next) )?(${WEEKDAYS.join("|")})`, "g"), (m) => {
    const weekday = WEEKDAYS.indexOf(m[2]);
    if (m[1] === "this" || m[1] === "next") add(m, plusDays(monday, weekday + (m[1] === "next" ? 7 : 0)));
    else add(m, lastBefore(weekday, m[1] ? today : plusDays(today, 1)));
  });

  return found.sort((a, b) => a.start - b.start);
}

// Months and years by themselves: "3月水费 50", "2026年车险 1200". Their numbers are no
// amounts, and the words belong to the note.
const MONTHS_AND_YEARS = [
  /(?:20\d\d\s?年\s?)?(?:1[0-2]|0?[1-9])\s?月(?!饼|嫂|子|费(?!用))份?/g,
  /20\d\d\s?年/g,
  new RegExp(`${MONTH_NAME}\\s20\\d\\d(?!\\d)|20\\d\\d\\s${MONTH_NAME}(?![a-z])`, "g"),
];
// "2026 total", "report for 2026"
const YEAR_ASKED = /(?:^|\s)(20\d\d)(?=\s+(?:total|summary|report|spending|expenses?|income)(?![a-z]))|(?:total|summary|report|spending|expenses?|income|in|for|of|year)\s+(?:for |in |of )?(20\d\d)(?![\d.]|\s?(?:年|rm|ringgit))/;
function yearAsked(s) {
  const m = YEAR_ASKED.exec(s);
  if (!m) return null;
  const start = m.index + m[0].lastIndexOf(m[1] || m[2]);
  return { year: Number(m[1] || m[2]), start, end: start + 4 };
}

// ── Amounts ─────────────────────────────────────────────────────────────────

const CURRENCY_BEFORE = /(?:(?:^|[^a-z])(rm|myr|rmb|usd|sgd)|(马币|令吉|人民币|(?:us|s|hk|a)?\$|[¥€£]))\s?:?\s*$/;
const CURRENCY_AFTER = /^\s?(?:多|来)?(块钱|块|元|圆|蚊|令吉|马币|人民币|(?:ringgit|myr|rmb|dollars?|bucks?|usd|sgd)(?![a-z])|rm(?![a-z]|\s?\d)|\$(?!\s?\d))/;
const TEN_SEN_AFTER = /^\s?(?:毛(?![巾衣笔毯线豆孩])钱?|角(?![色度落铁]))/;
const SEN_AFTER = /^\s?(?:仙(?!草|人|女)|(?:sen|cents?)(?![a-z]))/;
// What comes in pieces (块): "两块鸡 15" is two pieces for 15.
const IN_PIECES = /^(?:小|大)?(?:蛋糕|炸鸡|鸡(?!饭|蛋|粥|丝)|牛(?!奶|肉面|杂)|猪|羊|鱼(?!丸|片)|肉(?!骨茶|包)|豆腐|豆干|面包|披萨|pizza|饼|曲奇|巧克力|糖(?!水)|肥皂|香皂|布|地|电池|手表|表|屏|板|石|玉|西瓜|芝士|三明治|cake|chicken)/;

// What a number counts, if not money.
const COUNTED = /^\s?(?:个|杯(?!面|子)|碗(?!面|粿)|份|包(?!子|包)|瓶|张|位|人(?!民币)|只|件|条|双(?!人)|本(?!田|地|月|周|子)|盒(?!饭|子)|箱(?!子)|袋(?!子)|罐(?!头)|盘|串(?!烧)|颗|粒|片|支(?!付|出)|套(?!餐|装)|次|天(?!猫|然|堂)|晚(?!餐|饭|上)|年(?!费|货|糕|夜)|岁|级|楼(?!下|上)|层(?!糕)|点(?!心|数)|分(?!期)|小时|分钟|公里|公斤|斤|克|升(?!级)|米(?!粉|饭|线)|寸|倍|折|期|%|(?:pax|pcs?|pieces?|x(?!\s?\d)|kg|kilos?|g|mg|km|m|cm|mm|ml|l|lit(?:re|er)s?|oz|lbs?|inch(?:es)?|ft|feet|sets|packs?|packets?|box(?:es)?|bottles?|cups?|bowls?|plates?|slices?|pairs?|persons?|people|adults?|kids|child(?:ren)?|tickets?|items?|units?|days?|nights?|hours?|hrs?|mins?|minutes?|weeks?|months?|years?|yrs?|times?|gb|mb|tb|mbps|am|pm|in 1|eleven)(?![a-z]))/;
// "Form 4", "iPhone 15": part of a name if small, and else the least likely amount.
const NUMBERED = /(?:^|[^a-z])(?:form|std|standard|grade|darjah|tingkatan|tahun|term|sem|semester|level|lvl|lv|floor|phase|section|seksyen|chapter|episode|ep|season|vol|volume|version|dorm|hostel|iphone|ipad|galaxy|redmi|ps|xbox|windows|klia|terminal)\.?\s?$/;
const NEVER_AFTER = /(?:^|[^a-z])(?:ron|no)\.?\s?$|[#第初]\s?$/; // RON95, no. 5, 第3
// "15 for 2", "split 4": how many share it, if there is another number.
const SHARED = /(?:^|[^a-z])(?:for|x|by|split|share|of|unit|block|blk|lot|gate|bay|lane|platform|code|pin|under|free)\s?$|[*×/]\s?$/;

// The sen after 块: "12块5" 12.50, "12块50", "12块05", "12块半", "12块5毛". What follows may
// also begin the next thing: "18块5杯", "午餐18块20块晚餐". Returns { sen, end }.
function readSen(s, end) {
  const rest = s.slice(end);
  if (/^半(?![价天年个只])/.test(rest)) return { sen: 50, end: end + 1 };
  let m = /^\s?(\d|[一二三四五六七八九])\s?(?:毛钱?|角)/.exec(rest);
  if (m) return { sen: numberIn(m[1]) * 10, end: end + m[0].length };
  m = /^\s?(\d{1,2})\s?(?:仙|(?:sen|cents?)(?![a-z]))/.exec(rest);
  if (m) return { sen: Number(m[1]), end: end + m[0].length };
  m = /^(?:(\d{1,2})(?![\d.,:%/-]|\s?[a-z])|([一二三四五六七八九]))/.exec(rest);
  const next = m && rest.slice(m[0].length);
  if (!m || NUMERAL_WORDS.test(rest) || NUMERAL.test(next[0] || "") || COUNTED.test(next) || CURRENCY_AFTER.test(next)) return { sen: 0, end };
  return { sen: m[2] ? HAN_DIGITS[m[2]] * 10 : Number(m[1].padEnd(2, "0")), end: end + m[0].length };
}

/**
 * The numbers in a message that can be an amount: [{ start, end, value, rank, priced }].
 * `rank` 3: it has a currency (RM12, 12块); 2: a plain number; 1: only if there is no other
 * ("lunch 15 for 2"). Quantities, model numbers, times and phone numbers are left out, and
 * so are the `taken` ranges (dates). `isKnown` tells whether a word in small letters means
 * something: "lunch12" is lunch for 12, "PS5" no amount.
 */
export function findAmounts(s, { taken = [], today = "", isKnown = () => false } = {}) {
  const found = [];
  let last = 0; // where the number before it ended
  let i = 0;
  while (i < s.length) {
    const date = taken.find((r) => r.start <= i && i < r.end);
    if (date) { i = last = date.end; continue; }
    const word = NUMERAL_WORDS.exec(s.slice(i, i + 4));
    if (word) { i += word[0].length; continue; }
    const number = /[\d.]/.test(s[i]) || NUMERAL.test(s[i]) ? readNumber(s, i) : null;
    if (!number) { i++; continue; }

    const before = s.slice(last, i);
    const prefix = CURRENCY_BEFORE.exec(before);
    if (!prefix) {
      // 7-11, 3-4 pax, 10:30, 012-3456789, 50/50, 3-in-1
      const chain = /^\d+(?:[-/:~]\d+|-(?=in-|eleven|way|seater|day|night|month|year))+/.exec(s.slice(i));
      if (chain) { i = last = i + chain[0].length; continue; }
    }

    let { value, end } = number;
    let rank = prefix ? 3 : 2;
    const start = prefix ? i - (prefix[0].length - prefix[0].indexOf(prefix[1] || prefix[2])) : i;

    const thousand = !number.units && /^(?:k(?![a-z0-9])|\s?thousand(?![a-z]))/.exec(s.slice(end));
    const million = /^\s?million(?![a-z])/.exec(s.slice(end));
    if (thousand || million) {
      value *= million ? 1e6 : 1000;
      end += (thousand || million)[0].length;
    }
    const point = /^点(\d+|[零一二三四五六七八九]+)(?=块|元|令吉)/.exec(s.slice(end)); // 三点五块
    if (point) {
      value += Number(`0.${[...point[1]].map((c) => HAN_DIGITS[c] ?? c).join("")}`);
      end += point[0].length;
    }

    const currency = CURRENCY_AFTER.exec(s.slice(end));
    const tenSen = TEN_SEN_AFTER.exec(s.slice(end));
    const sen = SEN_AFTER.exec(s.slice(end));
    if (currency) {
      rank = 3;
      end += currency[0].length;
      if (/^(?:[块元圆蚊]|令吉)$/.test(currency[1])) {
        const rest = readSen(s, end);
        // 块 also counts pieces, and 一块 means together.
        const next = s.slice(end);
        if (currency[1] === "块" && !prefix && rest.end === end && HAN.test(next[0] || "")) {
          if (value === 1) rank = 0;
          else if (value <= 10 && IN_PIECES.test(next)) rank = 1;
        }
        value += rest.sen / 100;
        end = rest.end;
      } else if (currency[1] === "ringgit") {
        const more = /^\s?(?:and\s)?(\d{1,2})(?:\s?(?:sen|cents?)(?![a-z])|(?=\s*(?:$|[,.;、])))/.exec(s.slice(end)); // 5 ringgit 50
        if (more) { value += Number(more[1]) / 100; end += more[0].length; }
      }
    } else if (tenSen || sen) {
      rank = 3;
      value /= tenSen ? 10 : 100;
      end += (tenSen || sen)[0].length;
    }

    const after = s.slice(end);
    if (rank === 2 && number.han) {
      // Inside a word (千层蛋糕, 七喜) it isn't a number. At the end of a phrase it is, unless
      // it is a single digit that ends a name (张三, 统一), and after 花了 (花了三十打车).
      let run = end;
      while (NUMERAL.test(s[run] || "")) run++;
      const ends = !/[\u3400-\u9fffa-z0-9]/.test(s[end] || "") || (number.units && (after[0] === "的" || (/(?:花|用|付|给|交)了?$/.test(before) && !COUNTED.test(after))));
      if (run > end || !ends || /[第初双]$/.test(before) || (!number.units && HAN.test(s[i - 1] || ""))) rank = 0;
      end = run;
    } else if (rank === 2) {
      const glued = /[a-z]+$/.exec(before)?.[0];
      const joined = /^[a-z]+/.exec(after)?.[0];
      const plain = Number.isInteger(value) && !thousand && !number.units;
      if (NEVER_AFTER.test(before) || /^0\d/.test(s.slice(i)) || COUNTED.test(after)) rank = 0;
      else if (NUMBERED.test(before)) rank = value > 20 ? 1 : 0;
      else if (joined && !isKnown(joined)) rank = 0; // 5G, 2x, 1st
      else if (glued && !isKnown(glued)) rank = glued.length > 2 ? 1 : 0; // PS5
      else if (SHARED.test(before)) rank = 1;
      else if (plain && value <= 10 && /^\s[a-z]+[^su\s]s(?![a-z])/.test(after)) rank = 1; // 2 burgers
      else if (plain && Math.abs(value - Number(today.slice(0, 4))) <= 1) rank = 1; // the year
    }

    if (rank && roundMoney(value) > 0 && value <= MAX_AMOUNT) {
      found.push({ start, end, value: roundMoney(value), rank, priced: rank === 3 || /^\s?(?:on|for)(?![a-z])/.test(after) });
    }
    i = last = end;
  }

  return found.reduce((list, b) => {
    const a = list.at(-1);
    const between = a && s.slice(a.end, b.start);
    if (/^\s*[+加]\s*$/.test(between)) { // "lunch 12+3"
      list.splice(-1, 1, { ...a, end: b.end, value: roundMoney(a.value + b.value), rank: Math.max(a.rank, b.rank), priced: b.priced });
    } else if (/^\sfor\s$/.test(between) && a.value < b.value) { // "3 for 10", not "15 for 2"
      list.splice(-1, 1, { ...b, rank: 2 });
    } else {
      list.push(b);
    }
    return list;
  }, []);
}

// ── What the money was for ──────────────────────────────────────────────────

const AMOUNT = "\u0001"; // stands where an amount was
const EDGES = /^[\s,，.。、!！?？;；:：+&=/-]+|[\s,，.。、!！?？;；:：+&=/-]+$/g;
const LEAD = /^\s*(?:我们?|i|we)?\s*(?:刚刚?|just)?\s*(?:花了|花费|用了|付了|(?:spent|spend|paid(?!\sback)|pay|used)(?![a-z]))\s*/i;
const BEFORE_AMOUNT = /(?:(?:花了|用了|花费了?|花掉了?|付了|用掉了?|支出|一共|总共|合计|大概|大约|差不多|约|[=:：])\s*)+(?=\u0001)/g;
const BEFORE_AMOUNT_EN = /(^|[^a-z])(?:(?:costs?(?: me)?|(?:in )?total|about|around|is|was)\s*)+(?=\u0001)/gi;

/**
 * What a message says the money was for, in the user's own words: `text` in `range`
 * without the `amounts` and `dates` in it, nor the words around them that only say that
 * something was spent.
 */
function noteFrom(text, range, amounts, dates) {
  const removed = [...amounts.map((r) => ({ ...r, by: AMOUNT })), ...dates.map((r) => ({ ...r, by: " " }))]
    .filter((r) => within(r, range))
    .sort((a, b) => a.start - b.start);
  let note = "";
  let at = range.start;
  for (const r of removed) {
    note += text.slice(at, r.start) + r.by;
    at = r.end;
  }
  note = (note + text.slice(at, range.end)).replace(EDGES, "");
  if (range.start > 0) note = note.replace(/^(?:和(?!牛|风)|跟|及|且|还有|以及|而且|并且|然后|接着|再|又|(?:and|then)(?![a-z]))\s*/i, "");
  return note
    .replace(LEAD, "")
    .replace(/^\s*我?[花用付]\s?(?=\u0001)/, "")
    .replace(BEFORE_AMOUNT, "")
    .replace(BEFORE_AMOUNT_EN, "$1")
    .replace(/([\u3400-\u9fff])\u0001(?:\s?的)?(?=[\u3400-\u9fff])/g, "$1") // 买了三百八的鞋子, 交了两百块电费
    .replace(/[(（]\s*\u0001\s*[)）]|\u0001(?:\s?的)?/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^ ?(?:(?:on|for) |的)| (?:on|for|at|in) ?$/gi, "")
    .replace(EDGES, "");
}

// ── Income or expense ───────────────────────────────────────────────────────

const AFTER_TAX = /(?:after|before)[- ]tax|税[后前]/g;
const RECEIVED = /(?:^|[^a-z])(?:refund(?:ed)?(?! to)|rebate|cash\s?back|reimburse\w*|received?|(?:got|get|was|been) paid|paid me|gave me|got (?:rm ?)?\d[\d.,]* (?:ringgit )?from|(?:take[- ]home|overtime|ot|monthly) pay|pay\s?day)(?![a-z])|退(?:款(?!给)|税|钱|回|还|了|货|押金|票)|返现|报销|收到(?!.{0,2}(?:账单|罚单))|收了|收回|入账|到账|进账|[跟向问].{1,6}借|给了?我|还了?钱?给?我|朋友还[了钱]/;
const PAYING = /(?:^|[^a-z])(?:tax(?:es)?|cukai|paid|pay|paying|gave|give|hire[ds]?|hiring|loan|mortgage|repay|bought|buy|spent|spend|donat\w*|overdue)(?![a-z])|税|付(?!宝)|给|请|还(?!有|是|剩|没|要|可|不|好)|贷|买|花[了费掉]|用了|捐|借给|借出|交(?=了|[租费税保学])|缴|[发包送]了?个?.{0,3}红包|发(?!了?(?:工资|薪)).{1,3}(?:工资|薪)|(?:wedding|婚礼|结婚|喜酒).*(?:ang\s?p|红包)/;
const EARNED = /(?:^|[^a-z])(?:salar(?:y|ies)|wages?|paycheck|bonus(?:es)?|dividends?|commission|income|revenue|earn(?:ed|s|ings)?|pension|allowance|ang\s?(?:pao|pau|pow)s?|sold|won(?![- ]?ton)|freelance|part[- ]?time|side (?:job|income|hustle)|interest|profit)(?![a-z])|工资|薪水|薪资|薪金|月薪|出粮|发薪|奖金|花红|股息|分红|佣金|收入|收益|赚|赢|红包|利息|兼职|副业|退休金|养老金|津贴|中了?(?:奖|大奖|彩|马票|万字|4d|toto)|(?:^|[^外])卖(?!场|单)/;

const CAME_BACK = /(?:^|[^a-z])(?:refund|rebate|cash\s?back|reimburse)|退|返现|报销/;

/** "revenue" or "expense", or null when the words don't say. */
function typeOf(s) {
  const text = s.replace(AFTER_TAX, " ");
  if (RECEIVED.test(text)) return "revenue";
  if (PAYING.test(text)) return "expense"; // income tax, 给员工工资, car loan interest
  return EARNED.test(text) ? "revenue" : null;
}

// ── Category ────────────────────────────────────────────────────────────────

/** The category for what `words` are about: for the word that says most, else the next that says as much. */
function categoryAbout(words, categories) {
  const level = Math.max(0, ...words.map((w) => w.level));
  for (let left = words.filter((w) => w.level === level); left.length;) {
    const main = mainWord(left);
    const category = categoryOfGroup(categories, main.group);
    if (category) return category;
    left = left.filter((w) => w !== main);
  }
  return null;
}

/**
 * The category for a record: { id, guessed }. In this order: one named in the message, the
 * one a record with the same note is in, the one that stands for what was bought. Else a
 * guess: the one used last for this type.
 */
function categoryFor(note, type, { categories, transactions, lastCategoryId }) {
  const text = normalize(note);
  const income = categoryOfGroup(categories, "income");
  const usual = type === "expense" ? categories.filter((c) => c !== income) : categories; // income tax isn't Salary
  const has = (id) => usual.some((c) => c.id === id);
  const sure = (id) => ({ id, guessed: false });

  const words = knownWords(text);
  const earned = type === "revenue" && income ? words.filter((w) => w.group === "income") : [];
  const named = categoryNamedIn(text, usual);
  if (named && (!earned.length || earned.some((w) => w.at < named.at + named.length && named.at < w.at + w.length))) return sure(named.category.id);

  const same = text && transactions.find((tx) => tx.type === type && has(tx.categoryId) && normalize(String(tx.note || "")).trim() === text);
  if (same) return sure(same.categoryId);

  // Money that came in is income, unless it came back: "shopee refund" goes to Shopping.
  if (type === "revenue" && income && !CAME_BACK.test(text)) return sure(income.id);
  const known = categoryAbout(words.filter((w) => w.group !== "income"), usual) || (type === "revenue" ? income : null);
  if (known) return sure(known.id);

  const last = transactions.find((tx) => tx.type === type && has(tx.categoryId))?.categoryId;
  return { id: [last, lastCategoryId, usual[0]?.id].find((id) => id && has(id)) ?? categories[0]?.id ?? null, guessed: true };
}

// ── Several records in one message ──────────────────────────────────────────

const SEPARATORS = /[,、;\n。]|\.(?=\s|$)|\s(?:and|then)(?=\s)|而且|并且|还有|以及|和(?!牛|风)|[跟且及&+]/g;
const COMMA = /^[,、;\n。.]$/;
const TOTAL = /^(?:一共|总共|共|合计|总计|总数|(?:in |grand )?total|altogether)$/;

// The likeliest amount; of equals the last one ("dorm 3 rent 400").
const best = (amounts) => amounts.reduce((a, b) => (b.rank >= a.rank ? b : a));

/**
 * Cuts a message into one part per record: [{ start, end, amount }]. A separator only
 * counts between two parts that each have an amount ("fish and chips 15" stays whole).
 * `words(range, amounts)` gives what a range says without them.
 */
function splitRecords(s, amounts, dates, words, isAbout) {
  const top = Math.max(...amounts.map((a) => a.rank));
  const good = top > 1 ? amounts.filter((a) => a.rank > 1) : amounts;
  const cuts = [...s.matchAll(SEPARATORS)].filter((m) => !amounts.some((a) => a.start <= m.index && m.index < a.end));

  const parts = [];
  let waiting = null; // where text without an amount began: it goes with the next amount
  let from = 0;
  let comma = true;
  for (const cut of [...cuts, null]) {
    const end = cut ? cut.index : s.length;
    const own = good.filter((a) => within(a, { start: from, end }));
    if (!own.length) {
      waiting ??= from;
    } else {
      const part = { start: waiting ?? from, end, amounts: own };
      const plain = own.every((a) => !a.priced);
      // "午餐12，咖啡5，一共17": the total isn't one more thing
      const last = own.at(-1);
      if (parts.length && TOTAL.test((s.slice(part.start, last.start) + s.slice(last.end, end)).replace(EDGES, ""))) {
        if (cut) from = cut.index + cut[0].length;
        waiting = null;
        continue;
      }
      // "2 fish", "12 lunch": the number comes first
      part.leading = plain && !words({ start: part.start, end: own[0].start }, []);
      const previous = parts.at(-1);
      if (previous && plain && !words(part, own)) {
        previous.end = end; // "lunch 12, 5": it doesn't say what the 5 is for
      } else if (previous?.leading && !comma && !part.leading) {
        previous.end = end; // "2 fish and chips 30" is one thing
        previous.amounts.push(...own);
      } else {
        parts.push(part);
      }
      waiting = null;
    }
    if (cut) {
      from = cut.index + cut[0].length;
      comma = COMMA.test(cut[0]);
    }
  }
  if (waiting !== null) parts.at(-1).end = s.length;

  return parts.flatMap((part) => splitAmounts(s, part, dates, words, isAbout));
}

/**
 * Several amounts in a row are several records if they carry a currency (午餐18块晚餐20块) or
 * each goes with something known (午餐18晚餐20). Otherwise only the likeliest counts
 * ("iPhone 15 case 49").
 */
function splitAmounts(s, part, dates, words, isAbout) {
  const whole = [{ start: part.start, end: part.end, amount: best(part.amounts) }];
  const marked = part.amounts.filter((a) => a.rank === 3);
  const amounts = marked.length > 1 ? marked : part.amounts;
  if (amounts.length < 2) return whole;

  // Each amount follows its words (午餐18块 晚餐20块) or comes before them (18块午餐 20块晚餐).
  // Where two amounts have nothing between them, the one turns into the other.
  const between = (i) => words({ start: i ? amounts[i - 1].end : part.start, end: i < amounts.length ? amounts[i].start : part.end }, []);
  let turn = 0;
  while (turn < amounts.length && between(turn)) turn++;
  const startOf = (amount) => dates.find((d) => d.end <= amount.start && !s.slice(d.end, amount.start).trim())?.start ?? amount.start;
  const pieces = amounts.map((amount, i) => ({
    start: i === 0 ? part.start : i <= turn ? amounts[i - 1].end : startOf(amount),
    end: i === amounts.length - 1 ? part.end : i < turn ? amount.end : startOf(amounts[i + 1]),
    amount,
  }));
  const texts = pieces.map((p) => words(p, [p.amount]));
  const separate = marked.length > 1 ? texts.filter(Boolean).length > 1 : texts.every((text) => text && isAbout(text));
  return separate ? pieces : whole;
}

function readRecords(text, s, { today, categories, transactions, lastCategoryId }) {
  const isAbout = (words) => {
    const lower = normalize(words);
    return knownWords(lower).some((w) => w.level > 1) || !!categoryNamedIn(lower, categories);
  };
  const year = yearAsked(s);
  const others = MONTHS_AND_YEARS.flatMap((re) => [...s.matchAll(re)].map(span));
  if (year && Math.abs(year.year - Number(today.slice(0, 4))) <= 1) others.push(year);
  let dates = findDates(s, today);
  const amountsBeside = () => findAmounts(s, { taken: [...dates, ...others], today, isKnown: isAbout });
  let amounts = amountsBeside();
  if (!amounts.length && dates.some((d) => d.unsure)) { // "电费 10月 12"
    dates = dates.filter((d) => !d.unsure);
    amounts = amountsBeside();
  }
  if (!amounts.length) return { kind: "unclear", why: "amount" };
  const bad = dates.find((d) => d.bad);
  if (bad) return { kind: "unclear", why: "date", text: text.slice(bad.start, bad.end) };

  const words = (range, taken) => noteFrom(text, range, taken, dates);
  const records = splitRecords(s, amounts, dates, words, isAbout);

  // A date counts for the record it stands in and those after it, until the next one. At
  // the very end of the message it counts for all.
  const closing = dates.find((d) => d.start >= amounts.at(-1).end && !s.slice(d.end).replace(EDGES, ""));
  let date = closing && dates.every((d) => d.iso === closing.iso) ? closing.iso : today;
  let listed = null; // "收到 Alice 50，Bob 30"
  const items = records.map((record, i) => {
    date = dates.find((d) => within(d, record))?.iso ?? date;
    let note = noteFrom(text, record, [record.amount], dates.filter((d) => d.iso === date));
    if (i > 0 && note[0] === "加" && !isAbout(note.slice(0, 2)) && isAbout(note.slice(1))) note = note.slice(1); // 加油50加停车3

    const said = s.slice(record.start, record.end);
    let type = typeOf(said);
    if (type) listed = /收到|收入[:：]|received/.test(said) ? type : null;
    type ??= (!isAbout(note) && listed) || "expense";
    const category = categoryFor(note, type, { categories, transactions, lastCategoryId });
    return { type, amount: record.amount.value, dateISO: date, note: note.slice(0, 80).trim(), categoryId: category.id, guessed: category.guessed };
  });
  return { kind: "records", items };
}

// ── Questions ───────────────────────────────────────────────────────────────

const ASKS = /多少|几多|(?:^|[^十好])几(?:块钱?|钱|元|毛钱?)\s*(?:$|[^\u3400-\u9fff\d\s]|[了啊呀呢吗])|how\s?much|how\s?many|(?:^|[^a-z])(?:what (?:did|do|have|has|was|is|were|are)|what'?s|did i|have i)(?![a-z])|\?|吗\s*$/;
// These ask only in a message without an amount: "这个月支出" does, "停车花费 5" doesn't.
const MAY_ASK = /花了|用了|花费|支出|开销|开支|消费|收入|总|一共|合计|查|看看|什么|(?:^|[^a-z])(?:what|spent|spend|spending|expenses?|total|sum|summary|report|income|earn(?:ed)?|balance|costs?)(?![a-z])/;
const NO_SUCH_PERIOD = /季度|quarter|半年|half[- ]year|周末|weekend/;

/**
 * The time a question is about: { unit, from, to, at } with `at` the ranges of the words
 * that say so; this month if it names none. { unknown } for a time that can't be added up,
 * { bad } for a day there isn't.
 */
function findPeriod(s, today) {
  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const monthOf = (y, m, at) => ({ unit: "month", from: isoDate(y, m, 1), to: dateObjToISO(new Date(y, m, 0)), at });
  const yearOf = (y, at) => ({ unit: "year", from: `${y}-01-01`, to: `${y}-12-31`, at });
  const back = (m) => ({ 上上: 2, 上: 1, last: 1 })[m[1] || m[2]] || 0;

  // The last 7 days, 最近三个月, the past week
  const since = (n, unit, at) => {
    const start = dateFromISO(today);
    if (/^[天日d]/.test(unit)) start.setDate(start.getDate() - n + 1);
    else if (/^[周星礼w]/.test(unit)) start.setDate(start.getDate() - 7 * n + 1);
    else start.setMonth(start.getMonth() - n * (/^[月m]/.test(unit) ? 1 : 12), start.getDate() + 1);
    return { unit: "range", from: dateObjToISO(start), to: today, at };
  };
  let m = /(?:过去|最近|近|last|past)\s?(\d+|[一二两三四五六七八九十]+)\s?个?\s?(天|日|周|星期|礼拜|月|年|(?:day|week|month|year)s?(?![a-z]))/.exec(s);
  if (m) return since(numberIn(m[1]), m[2], [span(m)]);
  m = /past (week|month|year)(?![a-z])/.exec(s);
  if (m) return since(1, m[1], [span(m)]);
  m = NO_SUCH_PERIOD.exec(s);
  if (m) return { unknown: m[0] };

  const dates = findDates(s, today, { past: true });
  const bad = dates.find((d) => d.bad);
  if (bad) return { bad };
  if (dates.length) {
    const [a, b] = dates;
    if (b && /^\s*(?:到|至|-|~|–|to|until|till)\s*$/.test(s.slice(a.end, b.start))) {
      const [from, to] = [a.iso, b.iso].sort();
      return { unit: "range", from, to, at: [{ start: a.start, end: b.end }] };
    }
    return { unit: "day", from: a.iso, to: a.iso, at: [a] };
  }

  m = /(上上|上|这|本)个?\s?(?:周|星期|礼拜)|(last|this) week(?![a-z])/.exec(s);
  if (m) {
    const from = plusDays(dateObjToISO(startOfWeek(dateFromISO(today))), -7 * back(m));
    return { unit: "range", from, to: plusDays(from, 6), at: [span(m)] };
  }
  m = /(上上|上|这|本|当)个?月|(last|this) month(?![a-z])/.exec(s);
  if (m) {
    const first = new Date(year, month - 1 - back(m), 1);
    return monthOf(first.getFullYear(), first.getMonth() + 1, [span(m)]);
  }

  // 9月, 九月, 2025年9月, 9/2025, 2025-09, September 2025. A month still to come is last year's.
  const named = (y, mon, at) => monthOf(y || (mon > month ? year - 1 : year), mon, at);
  m = new RegExp(`(?:(20\\d\\d|今年|去年|前年)年?的?\\s?)?(1[0-2]|0?[1-9]|${HAN_MONTH})\\s?月份?`).exec(s);
  if (m && !/[\d第十个]/.test(s[m.index - 1] || "")) {
    return named({ 今年: year, 去年: year - 1, 前年: year - 2 }[m[1]] ?? Number(m[1] || 0), numberIn(m[2]), [span(m)]);
  }
  m = /(20\d\d)[-/](1[0-2]|0?[1-9])(?!\d)/.exec(s);
  if (m) return named(Number(m[1]), Number(m[2]), [span(m)]);
  m = /(1[0-2]|0?[1-9])\/(20\d\d)/.exec(s);
  if (m) return named(Number(m[2]), Number(m[1]), [span(m)]);
  for (m of s.matchAll(new RegExp(`(?:(20\\d\\d)\\s)?(${MONTH_NAME})(?![a-z])(?:,?\\s(20\\d\\d))?`, "g"))) {
    const before = s.slice(0, m.index);
    const y = Number(m[1] || m[3] || 0);
    if (/[a-z]$/.test(before)) continue;
    if (!y && /^ (?:i|we|be|not|have)(?![a-z])/.test(s.slice(m.index + m[0].length))) continue; // how much may I spend
    return named(y || (/last $/.test(before) ? year - 1 : 0), monthOfName(m[2]), [span(m)]);
  }

  m = /今年|this year(?![a-z])/.exec(s);
  if (m) return yearOf(year, [span(m)]);
  m = /去年|last year(?![a-z])/.exec(s);
  if (m) return yearOf(year - 1, [span(m)]);
  m = /前年/.exec(s);
  if (m) return yearOf(year - 2, [span(m)]);
  m = /(20\d\d)\s?年/.exec(s);
  if (m) return yearOf(Number(m[1]), [span(m)]);
  const asked = yearAsked(s);
  if (asked) return yearOf(asked.year, [asked]);
  m = /一直以来|有史以来|all[- ]time(?![a-z])/.exec(s);
  if (m) return { unit: "all", from: "0000-01-01", to: "9999-12-31", at: [span(m)] };
  m = /最近|近来|recently|lately/.exec(s);
  if (m) return since(30, "days", [span(m)]);
  return monthOf(year, month, []);
}

const INCOME_ASKED = /收入|赚|进账|入账|(?:^|[^a-z])(?:income|earn(?:ed|ings)?|revenue|make|made)(?![a-z])/;
const FILLER_BEFORE = /^(?:早上|上午|中午|下午|晚上|我们?|在|到底|究竟|请问|帮我|告诉我|看看|看一下|查询|查一下|查查|查|一共|总共|花了|花费|花在|用在|用了|买了?|吃了?|喝了?|的)/;
const FILLER_AFTER = /(?:早上|上午|中午|下午|晚上|多少钱?|几多钱?|几(?:块钱?|钱|元)|花了|花费了?|花掉了?|花|用了|用掉了?|用|支出|开销|开支|消费|收入|赚了?|总共|一共|合计|总|共|了|的|上面?|钱|吗|呢|啊|呀|吧|过|都|是|有|也|到底|究竟|什么|我们?)$/;
const FILLER = new Set("what what's whats which how how's much many did do does have has had i i've i'm we we've my our me the a an is was are were been be to of on in at for from by with and so far until now total sum summary report altogether all money cash rm ringgit spend spent spending expense expenses cost costs pay paid pays buy bought use used earn earned make made income revenue tell show give check see please can could may you this that it balance eat ate during month months year time times".split(" "));

/** `s` with the words that every question has blanked out: what is left is what it is about. */
function withoutFiller(s) {
  const blank = (word) => " ".repeat(word.length);
  return s.replace(/[^\s\p{L}\p{N}&'-]/gu, blank).replace(/\S+/g, (word) => {
    let [start, end] = [0, word.length];
    for (let length = -1; length !== end - start;) {
      length = end - start;
      end -= FILLER_AFTER.exec(word.slice(start, end))?.[0].length ?? 0;
      start += FILLER_BEFORE.exec(word.slice(start, end))?.[0].length ?? 0;
    }
    const kept = word.slice(start, end);
    return FILLER.has(kept) ? blank(word) : " ".repeat(start) + kept + " ".repeat(word.length - end);
  });
}

function readQuestion(text, s, { today, categories }) {
  const { unknown, bad, at, ...period } = findPeriod(s, today);
  if (unknown) return { kind: "unclear", why: "period", text: unknown };
  if (bad) return { kind: "unclear", why: "date", text: text.slice(bad.start, bad.end) };
  const rest = at.reduce((r, { start, end }) => r.slice(0, start) + " ".repeat(end - start) + r.slice(end), s);
  const subject = withoutFiller(rest);
  const question = { kind: "question", period, income: INCOME_ASKED.test(rest), about: null };
  const inCategory = (c) => ({ ...question, about: { categoryId: c.id, name: c.name } });

  const named = categoryNamedIn(rest, categories) || categoryNamedIn(subject, categories);
  // "收入" asks for all of it, even with a category of that name.
  if (named && !INCOME_ASKED.test(named.category.name.toLowerCase())) return inCategory(named.category);

  const things = (words) => words.filter((w) => w.level > 1 && !INCOME_ASKED.test(w.word));
  let words = things(knownWords(rest));
  if (!words.length) words = things(knownWords(subject)); // 买药花了多少: 药 ends the phrase only here
  if (words.length) {
    const main = mainWord(words);
    // 加油 is in the category "Petrol", if there is one; a whole kind (交通) in the one for it.
    const own = categoryNamedIn(main.thing.join(" "), categories)?.category;
    const kind = categoryAbout(words, categories);
    if (own || (kind && isCategoryName(main))) return inCategory(own || kind);
    question.about = { word: text.slice(main.at, main.at + main.length), thing: main.thing, categoryId: kind?.id ?? null, name: kind?.name ?? null };
  } else if (subject.trim()) {
    const typed = subject.replace(/\S+/g, (word, start) => text.slice(start, start + word.length)).trim().replace(/\s+/g, " ");
    question.about = { word: typed, thing: null, categoryId: null, name: null };
  } else {
    const verb = categoryAbout(knownWords(rest).filter((w) => w.level === 1), categories); // 这个月吃了多少
    if (verb) return inCategory(verb);
  }
  return question;
}

/**
 * Adds up what a question asks for: { expense, revenue, net, count, by }. `by`: "all",
 * "category" (with its `name`) or "words" (with the `word` the notes were searched for, and
 * `all`, the same sums for everything in that time). When no note has the word, the answer
 * is the whole category it belongs to, with the word as `unsaid`.
 */
export function answerQuestion({ period, income, about }, { transactions, nameOf = (tx) => tx.categoryName || "" }) {
  const inPeriod = transactions.filter((tx) =>
    period.from <= tx.dateISO && tx.dateISO <= period.to && (!income || tx.type === "revenue"));
  const sum = (list) => {
    const of = (type) => roundMoney(list.reduce((total, tx) => total + (tx.type === type ? tx.amount : 0), 0));
    const [expense, revenue] = [of("expense"), of("revenue")];
    return { expense, revenue, net: roundMoney(revenue - expense), count: list.length };
  };
  if (!about) return { ...sum(inPeriod), by: "all" };
  const inCategory = () => sum(inPeriod.filter((tx) => tx.categoryId === about.categoryId));
  if (!about.word) return { ...inCategory(), by: "category", name: about.name };

  const parts = normalize(about.word).split(" ");
  const said = inPeriod.filter((tx) => {
    const text = normalize([tx.note, ...(Array.isArray(tx.tags) ? tx.tags : []), nameOf(tx)].filter(Boolean).join(" | "));
    if (!about.thing) return parts.every((part) => findWord(text, part, { anywhere: true }));
    // 奶茶 isn't 茶, so not only whether one of the words is there
    return about.thing.some((word) => findWord(text, word)) && knownWords(text).some((w) => w.thing === about.thing);
  });
  if (!said.length && about.categoryId) return { ...inCategory(), by: "category", name: about.name, unsaid: about.word };
  return { ...sum(said), by: "words", word: about.word, all: sum(inPeriod) };
}

/**
 * Reads a chat message. `today` is a date (YYYY-MM-DD), `transactions` the records there
 * are, newest first. Returns one of:
 * - { kind: "records", items: [{ type, amount, dateISO, note, categoryId, guessed }] }
 *   (`guessed`: nothing in the message says which category; null when there are none)
 * - { kind: "question", period: { unit, from, to }, income, about }, for answerQuestion
 * - { kind: "unclear", why: "amount" | "date" | "period", text }: nothing to do
 */
export function parseMessage(message, { today, categories = [], transactions = [], lastCategoryId = null }) {
  const text = withoutListNumbers(String(message ?? "").trim().slice(0, 1000));
  const s = normalize(text);
  if (ASKS.test(s)) return readQuestion(text, s, { today, categories });
  const records = readRecords(text, s, { today, categories, transactions, lastCategoryId });
  if (records.why !== "amount") return records;
  const period = findPeriod(s, today);
  const asks = MAY_ASK.test(s) || period.unknown || (period.at?.length && period.unit !== "day");
  return asks ? readQuestion(text, s, { today, categories }) : records;
}
