// Reads a chat message: records to add ("今天吃鸡饭18块", "lunch 12, coffee 5") or a question
// ("这个月加油花了多少"), in Chinese, English and a mix of both. No DOM and no Firebase, and
// the caller says what day it is, so all of it is unit tested (tests/assistant.test.mjs).
import { addDays, dateFromISO, dateObjToISO, isRealDate, roundMoney, startOfWeek } from "../utils.js?v=15";
import { HAN, categoryAbout, categoryNamedIn, categoryOfGroup, findWord, isCategoryName, knownWords, mainWord } from "./assistant-words.js?v=4";
import { asSearched, askedMoves, asksWhatIsLeft, asksWhatIsOwed, goesWith, isAboutWallet, isBrand, isMoving, movedBetween, paidWith, walletsIn, withoutOwed, withoutPaidIn } from "./assistant-wallets.js?v=2";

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

// "帮我记一下午餐12", "can you add lunch 12?": what the assistant is for anyway, so it says nothing
// about the money. But "add maths", "log cake" and 记录本 are things.
const ASKED_TO = [
  /^(?:请|麻烦你?|你?可以|能不能)?\s*(?:(?:帮我|帮忙|替我|给我)\s*记(?:录|[账帐])?|记(?:录(?![本仪片员])|[账帐](?![本软a])|(?=一?[下笔]))|添加(?!剂)|新增|加(?=一?笔))(?:一?[下笔]|一?[个条](?=支出|开销|开支|记录))?(?:支出|开销|开支|记录)?\s*[:：,，]?\s*/,
  /^(?:(?:please|pls|plz|kindly|ok(?:ay)?|can you|could you|help(?: me)?(?: to)?|i (?:want|need) to)[\s,]+)*(?:add(?![\s-]?(?:on|up|maths?|mathematics)(?![a-z]))|record(?!\s(?:player|store|shop|label|deck|book)s?(?![a-z]))|log(?!\s(?:cake|book)s?(?![a-z]))|key in|(?:note|jot) down)\s+(?:(?:an?|the|this|new|another|my)\s+)*(?:(?:expenses?|spending|record|entry|transaction)(?![a-z])\s*(?:of|for|[:,-])?\s*)?/i,
];
/** What a message asks to be recorded, or null if it doesn't begin like that. */
function toldTo(text) {
  const length = Math.max(...ASKED_TO.map((re) => re.exec(text)?.[0].length ?? 0));
  return length ? text.slice(length).replace(/\s*(?:(?:可以|好)?吗)?\s*[?？]*$/, "") : null;
}

const overlaps = (a, b) => a.start < b.end && b.start < a.end;
const within = (a, b) => a.start >= b.start && a.end <= b.end;
const span = (m) => ({ start: m.index, end: m.index + m[0].length });
/** `s` with spaces for what is in the ranges. */
const without = (s, ranges, by = " ") => ranges.reduce((r, { start, end }) => r.slice(0, start) + by.repeat(end - start) + r.slice(end), s);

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
/** The first day of the month `months` after the one `iso` is in. */
const monthFrom = (iso, months) => dateObjToISO(new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1 + months, 1));
const lastDay = (iso) => plusDays(monthFrom(iso, 1), -1);

const HAN_MONTH = "十[一二]?|[一二三四五六七八九]";
const HAN_DAY = "三十一?|二?十[一二三四五六七八九]?|[一二三四五六七八九]";
const MONTHS = ["jan(?:uary)?", "feb(?:ruary)?", "mar(?:ch)?", "apr(?:il)?", "may", "june?", "july?", "aug(?:ust)?", "sept?(?:ember)?", "oct(?:ober)?", "nov(?:ember)?", "dec(?:ember)?"];
const MONTH_NAME = `(?:${MONTHS.join("|")})`;
const monthOfName = (name) => MONTHS.findIndex((m) => new RegExp(`^${m}$`).test(name)) + 1;
const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

// The longest first: 大前天 isn't 前天, "day before yesterday" isn't "yesterday".
const RELATIVE_DAYS = [
  [/大前天/g, -3],
  [/(?:the )?day before yesterday(?:'s)?|前天|前晚|前日/g, -2],
  [/(?:yesterday(?: (?:morning|afternoon|evening|night))?|last night)(?:'s)?|ytd|ystd|yest|yday|昨天|昨日|昨晚|昨夜/g, -1],
  [/(?:today|tonight|this (?:morning|afternoon|evening))(?:'s)?|今天|今日|今晚|今早/g, 0],
  [/大后天/g, 3],
  [/后天/g, 2],
  [/tomorrow(?:'s)?|tmrw?|明天|明日|明晚/g, 1],
];

// "3 days", 两个星期, "a month": how long ago, or how long the time asked about is.
const COUNT_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
const SPAN = `(\\d{1,3}|[一两二三四五六七八九十]{1,3}|${Object.keys(COUNT_WORDS).join("|")})\\s?个?\\s?(天|日|周|星期|礼拜|月|年|(?:day|week|month|year)s?(?![a-z]))`;
const AGO = `(?!(?:\\d+|[一二三四五六七八九十]+)月)${SPAN}\\s?(?:以前|之前|前(?!台|往|面(?![包粉条膜食]))|ago)`; // 5月前 is before May
/** What SPAN found: { n, unit } with a unit of day, week, month or year. */
const spanOf = ([, n, unit]) => ({
  n: COUNT_WORDS[n] ?? numberIn(n),
  unit: { 天: "day", 日: "day", 周: "week", 星期: "week", 礼拜: "week", 月: "month", 年: "year" }[unit] ?? unit.replace(/s$/, ""),
});
/** The day that is so long before `iso`; the last of the month when that is shorter. */
function dayBefore(iso, { n, unit }) {
  if (unit === "day" || unit === "week") return plusDays(iso, -n * (unit === "day" ? 1 : 7));
  const last = lastDay(monthFrom(iso, -n * (unit === "month" ? 1 : 12)));
  return iso.slice(8) < last.slice(8) ? last.slice(0, 8) + iso.slice(8) : last;
}

// What makes the number after a month an amount and not a day: "10月 20块", "3月 5个", but not "oct 5 rm87".
const NOT_A_DAY = /^(?:\d|\.\d|\s?(?:%|块|元|毛|角|令吉|rm(?!\s?\d)|ringgit|k(?![a-z])|千|万|百|个|杯|碗|份|包|瓶|张|次))/;
const NOT_THE_DAY = { 号: /^(?:电池|码|线|楼|店(?!租)|房(?!租|贷|东|子)|位|桌(?!子)|球|公路)/, 日: /^(?:本|用|常|元|系|式|料|语|文|租|游|\d|[一二两三四五六七]夜)/ }; // 5号电池, 15日本餐
const NOT_THE_MONTH = /^(?:(?:1\/2|1\/4|3\/4)\s?(?:kg|kilo|dozen|chicken|ayam|day|hour|只|个|斤|公斤|打|天|鸡)|24\/7\s?(?:gym|fitness|mart|store|shop|clinic|klinik)|\d+\/\d+\s?(?:instal|ansuran|期))/;
const INSTALMENT = /(?:instal\w*|ansuran|分期(?:付款)?|第)\s?$/; // "laptop instalment 3/12"

/**
 * The dates in a message, in order: [{ start, end, iso, bad, unsure, loose }]. `bad`: there is
 * no such day (2月30日). `unsure`: it may as well be a month and an amount ("10月 12").
 * `loose`: only the day of the month or of the week is said, so it is the one nearest.
 * Without a year, a record's date is the last one that isn't more than two months ahead
 * (12/25 in November is this year's, 12月30日 in January last year's), and a question
 * (`past`) is never about a day to come.
 */
export function findDates(said, today, { past = false } = {}) {
  const s = said.replace(/\n/g, "|"); // no day over two lines: "rent 189 on oct 5", "oct 5 toll 7"
  const found = [];
  const thisYear = Number(today.slice(0, 4));
  const latest = plusDays(today, past ? 0 : 60);
  const possible = (d, m) => d >= 1 && d <= 31 && m >= 1 && m <= 12;

  const add = (m, iso, { unsure = false, loose = false } = {}) => {
    const date = { ...span(m), iso, bad: !isRealDate(iso), unsure, loose };
    if (!found.some((f) => overlaps(f, date))) found.push(date);
  };
  const each = (re, use) => {
    for (const m of s.matchAll(re)) {
      const before = s[m.index - 1] || "";
      const rest = s.slice(m.index + m[0].length);
      if (/\d$/.test(m[0]) && /^\d/.test(rest)) continue; // half of a longer number
      if (/^\d/.test(m[0]) && /[\d./-]/.test(before)) continue; // behind a comma it is a day: 早餐8,10月5号午餐12
      if (/^[a-z]/.test(m[0]) && /[a-z]/.test(before)) continue;
      if (/[a-z]$/.test(m[0]) && /^[a-z]/.test(rest)) continue; // TGI Fridays
      if (m[0][0] === "前" && /[目以之提]/.test(before)) continue; // 目前晚餐
      use(m, rest);
    }
  };
  const yearOf = (text) => ({ 今年: thisYear, 去年: thisYear - 1, 明年: thisYear + 1 })[text] ?? Number(text.length === 2 ? `20${text}` : text);
  const dated = (y, m, d) => isoDate(y ? yearOf(y) : [thisYear + 1, thisYear, thisYear - 1].find((year) => isoDate(year, m, d) <= latest), m, d);

  // "rm8 oct 5", but not "12rm 8 oct"
  const isPriced = (at) => CURRENCY_BEFORE.test(s.slice(0, at)) && !/\d\s?(?:[a-z]+|\$|[^\sa-z\d]+)\s*$/.test(s.slice(0, at));
  // Whether four digits beside a day are its year. In what is to be recorded they can as well
  // be the amount: "rent 5 oct 1200", "房租 rm2000 9月30日".
  const isYear = (digits, at) => Math.abs(Number(digits) - thisYear) <= (past ? 50 : 5)
    && !isPriced(at) && !NOT_A_DAY.test(s.slice(at + digits.length));

  // "hotel 800 from 24 to 26 dec", 12月24日到26日: the first of these days
  for (const [re, read] of past ? [] : DAYS_OF_MONTH) {
    each(new RegExp(`(?:from\\s)?(?:${re.source})`, "g"), (m) => {
      const [year, month, first, last] = read(m);
      if (/\s[-–~]|[-–~]\s/.test(m[0]) || !possible(Number(first), 1) || !possible(Number(last), Number(month))) return; // "lunch 12 - 26 dec" is lunch for 12
      const end = dated(year, Number(month), Number(last));
      add(m, (Number(first) > Number(last) ? monthFrom(end, -1) : end).slice(0, 8) + String(first).padStart(2, "0"), { unsure: true });
    });
  }
  // 2026-03-05, 2026年3月5日
  each(/(\d{4})(?:\s?[-/年]\s?|\.)(\d{1,2})(?:\s?[-/月]\s?|\.)(\d{1,2})(?:\s?[日号])?/g, (m) => {
    if (Number(m[1]) >= 1900 && Number(m[1]) <= 2100) add(m, dated(m[1], Number(m[2]), Number(m[3])));
  });
  // 5/3/2026: the day first, as in Malaysia, unless only the other way round makes sense
  each(/(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})/g, (m) => {
    const [a, b] = [Number(m[1]), Number(m[3])];
    if (m[4].length === 2 && m[2] !== "/") return;
    add(m, possible(a, b) || !possible(b, a) ? dated(m[4], b, a) : dated(m[4], a, b));
  });
  // 3月5日, 去年十二月三十号
  each(new RegExp(`((\\d{4}|今年|去年|明年)(年?)的?\\s?)?(\\d{1,2}|${HAN_MONTH})\\s?月\\s?(\\d{1,2}|${HAN_DAY})(\\s?[日号])?`, "g"), (m, rest) => {
    const [month, day] = [numberIn(m[4]), numberIn(m[5])];
    if (!m[6] && (HAN.test(m[5]) || !possible(day, month) || NOT_A_DAY.test(rest))) return;
    const isAmount = /^\d/.test(m[2] || "") && !m[3] && !isYear(m[2], m.index);
    add(isAmount ? { 0: m[0].slice(m[1].length), index: m.index + m[1].length } : m, dated(isAmount ? null : m[2], month, day), { unsure: !m[6] });
  });
  // 5 March, 5th of March 2026, March 5
  const addWithYear = (m, month, day) => {
    const year = m[3] && isYear(m[3], m.index + m[0].length - 4) ? m[3] : null;
    add(year || !m[3] ? m : { 0: m[0].replace(/,?\s\d{4}$/, ""), index: m.index }, dated(year, month, day), { unsure: !year && !/(?:^|[^a-z])on (?:the )?$/.test(s.slice(0, m.index)) });
  };
  each(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s?(?:of )?(${MONTH_NAME})(?:,?\\s(\\d{4}))?`, "g"), (m) => {
    if (possible(Number(m[1]), 1) && !isPriced(m.index)) addWithYear(m, monthOfName(m[2]), Number(m[1]));
  });
  each(new RegExp(`(${MONTH_NAME})\\s?(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s(\\d{4}))?`, "g"), (m, rest) => {
    if (possible(Number(m[2]), 1) && (m[3] || !NOT_A_DAY.test(rest))) addWithYear(m, monthOfName(m[1]), Number(m[2]));
  });
  // 5/3
  each(/(\d{1,2})\/(\d{1,2})(?!\/)/g, (m) => {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if ((!possible(a, b) && !possible(b, a)) || NOT_THE_MONTH.test(s.slice(m.index)) || INSTALMENT.test(s.slice(0, m.index))) return;
    add(m, possible(a, b) ? dated(null, b, a) : dated(null, a, b));
  });
  // 5号, 上个月25号, on the 5th. Without a month: this month's, or if that is still to
  // come, last month's when that is nearer (28号 on the 2nd)
  const inMonth = (offset, day) => monthFrom(today, offset).slice(0, 8) + String(day).padStart(2, "0");
  const nearest = (m, day) => {
    const [before, now] = [inMonth(-1, day), inMonth(0, day)];
    const sooner = dateFromISO(today) - dateFromISO(before) < dateFromISO(now) - dateFromISO(today);
    add(m, isRealDate(before) && (now > today && (past || sooner) || !isRealDate(now)) ? before : now, { loose: true });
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
  // 3 days ago, 两个星期前; but not what was bought long ago (两年前买的手机)
  each(new RegExp(AGO, "g"), (m, rest) => {
    const span = spanOf(m);
    if (span.unit !== "year" && !/^\s?买的/.test(rest)) add(m, dayBefore(today, span));
  });
  for (const [re, days] of RELATIVE_DAYS) each(re, (m) => add(m, plusDays(today, days)));
  // 周五: the last one, today included. 上周五: last week's.
  const monday = dateObjToISO(startOfWeek(dateFromISO(today)));
  const lastBefore = (weekday, iso) => plusDays(monday, plusDays(monday, weekday) < iso ? weekday : weekday - 7);
  each(/(上上|上|这|本|下)?个?(?:周|星期|礼拜)([一二三四五六日天])/g, (m, rest) => {
    if (/^[福次个杯回趟顿起]/.test(rest) || (m[1] && m[2] === "一" && rest[0] === "共")) return; // 周六福, 每周一次, 上个星期一共
    const weekday = m[2] === "天" ? 6 : "一二三四五六日".indexOf(m[2]);
    const weeks = { 上上: -2, 上: -1, 这: 0, 本: 0, 下: 1 }[m[1]];
    if (m[1] && !(m[1] === "下" && s[m.index - 1] === "一")) add(m, plusDays(monday, weekday + 7 * weeks)); // but 记一下周三
    else add(m, lastBefore(weekday, plusDays(today, 1)), { loose: true });
  });
  each(new RegExp(`(?:(last|this|past|next) )?(${WEEKDAYS.join("|")})`, "g"), (m) => {
    const weekday = WEEKDAYS.indexOf(m[2]);
    if (m[1] === "this" || m[1] === "next") add(m, plusDays(monday, weekday + (m[1] === "next" ? 7 : 0)));
    else add(m, lastBefore(weekday, m[1] ? today : plusDays(today, 1)), { loose: !m[1] });
  });

  found.sort((a, b) => a.start - b.start);
  if (past) return found;
  // "from 28 dec to 2 jan", 24号到26号: the first of these days
  return found.reduce((list, d) => {
    const first = list.at(-1);
    if (first && /^\s?(?:to|until|till|[-–~到至])\s?$/.test(s.slice(first.end, d.start))) {
      const from = /(?:^|\s)(from\s)$/.exec(s.slice(0, first.start));
      Object.assign(first, { start: first.start - (from?.[1].length ?? 0), end: d.end });
    } else {
      list.push(d);
    }
    return list;
  }, []);
}

// Months and years by themselves: "3月水费 50", "2026年车险 1200". Their numbers are no
// amounts, and the words belong to the note.
const MONTHS_AND_YEARS = [
  /(?:20\d\d\s?年\s?)?(?:1[0-2]|0?[1-9])\s?月(?!饼|嫂|子|费(?!用))份?/g,
  /20\d\d\s?年/g,
  new RegExp(`${MONTH_NAME}\\s20\\d\\d(?!\\d)|20\\d\\d\\s${MONTH_NAME}(?![a-z])`, "g"),
];
// "2026 total", "report for 2024", "how much in 2025"
const REPORT = "total|summary|report|spending|expenses?|income";
const YEAR_ASKED = new RegExp(`(?:^|\\s)(20\\d\\d)(?=\\s+(?:${REPORT})(?![a-z]))|(?:(${REPORT})|in|for|of|year)\\s+(?:for |in |of )?(20\\d\\d)(?![\\d.]|\\s?(?:年|rm|ringgit))`);
function yearAsked(s) {
  const m = YEAR_ASKED.exec(s);
  if (!m) return null;
  const start = m.index + m[0].lastIndexOf(m[1] || m[3]);
  return { year: Number(m[1] || m[3]), start, end: start + 4, report: !!(m[1] || m[2]) };
}

// ── Amounts ─────────────────────────────────────────────────────────────────

const CURRENCY_BEFORE = /(?:(?:^|[^a-z])(rm|myr|rmb|usd|sgd)|(马币|令吉|人民币|(?:us|s|hk|a)?\$|[¥€£]))\s?:?\s*$/;
const CURRENCY_AFTER = /^\s?(?:多|来)?(块钱|块|元|圆|蚊|令吉|马币|人民币|(?:ringgit|myr|rmb|dollars?|bucks?|usd|sgd)(?![a-z])|rm(?![a-z]|\s?\d)|\$(?!\s?\d))/;
const TEN_SEN_AFTER = /^\s?(?:毛(?![巾衣笔毯线豆孩])钱?|角(?![色度落铁]))/;
const SEN_AFTER = /^\s?(?:仙(?!草|人|女)|(?:sen|cents?)(?![a-z]))/;
// What comes in pieces (块): "两块鸡 15" is two pieces for 15.
const IN_PIECES = /^(?:小|大)?(?:蛋糕|炸鸡|鸡(?!饭|蛋|粥|丝)|牛(?!奶|肉面|杂)|猪|羊|鱼(?!丸|片)|肉(?!骨茶|包)|豆腐|豆干|面包|披萨|pizza|饼|曲奇|巧克力|糖(?!水)|肥皂|香皂|布|地|电池|手表|表|屏|板|石|玉|西瓜|芝士|三明治|cake|chicken)/;

// Shops with a number for a name.
const NAMED = /^(?:1 ?utama(?![a-z])|99 ?speed ?mart|7 11(?!\.?\d))/;
// What a number counts, if not money.
const COUNTED = /^\s?(?:个|杯(?!面|子)|碗(?!面|粿)|份|包(?!子|包)|瓶|张|位|人(?!民币)|只|件|条|双(?!人)|本(?!田|地|月|周|子)|盒(?!饭|子)|箱(?!子)|袋(?!子)|罐(?!头)|盘|串(?!烧)|颗|粒|片|支(?!付|出)|套(?!餐|装)|次|天(?!猫|然|堂)|晚(?!餐|饭|上)|年(?!费|货|糕|夜)|岁|级|楼(?!下|上)|层(?!糕)|点(?!心|数)|分(?!期)|小时|分钟|公里|公斤|斤|克|升(?!级)|米(?!粉|饭|线)|寸|倍|折|期|%|(?:pax|ppl|pcs?|pieces?|x(?!\s?\d)|kg|kilos?|g|mg|km|m|cm|mm|ml|l|lit(?:re|er)s?|oz|lbs?|inch(?:es)?|ft|feet|sets|packs?|packets?|box(?:es)?|bottles?|cups?|bowls?|plates?|slices?|pairs?|persons?|people|adults?|kids|child(?:ren)?|tickets?|items?|units?|days?|nights?|hours?|hrs?|mins?|minutes?|weeks?|months?|years?|yrs?|times?|gb|mb|tb|mbps|am|pm|in 1|eleven)(?![a-z]))/;
// These may stand after the price as well: "kfc 25 set".
const PERHAPS_COUNTED = /^\s(?:set|bungkus|biji|pkts?|orang|friends?|colleagues?|classmates?|cousins?|others?)(?![a-z])/;
const PLURAL = /^\s(?!groceries)[a-z]+[^su\s]s(?![a-z])/; // 2 burgers
// "Form 4", "size 38": part of a name if small, and else the least likely amount.
const NUMBERED = /(?:^|[^a-z])(?:form|std|standard|grade|darjah|tingkatan|tahun|term|sem|semester|level|lvl|lv|floor|phase|section|seksyen|chapter|episode|ep|season|vol|volume|version|size|saiz|step|windows|klia|terminal)\.?\s?$/;
const MODEL = /(?:^|[^a-z])(?:dorm|hostel|iphone|ipad|galaxy|redmi|ps|xbox)\s?$/; // iPhone 15, but iPhone 4999
const NEVER_AFTER = /(?:^|[^a-z])(?:ron|no)\.?\s?$|[#第初]\s?$/; // RON95, no. 5, 第3
const PETROL = /(?:^|[^a-z])(?:petrol|unleaded|primax|v-?power)\s?$|(?:[打加入]油|汽油)\s?$/; // petrol 95
// "15 for 2", "split 4": how many share it, if there is another number.
const SHARED = /(?:^|[^a-z])(?:for|on|x|by|split|share|of|unit|block|blk|lot|gate|bay|lane|platform|code|pin|under|free)\s?$|[*×/]\s?$/;
// "bought skincare for 108, detergent rm90": what it cost, but in "bought dinner for 4, rm60" how many ate.
const BOUGHT_FOR = /(?:^|[^a-z])(?:bought|buy|got|get|sold|sell|paid|purchased?|ordered)(?![a-z])(?!.*(?:ticket|friend|people|person)).*[a-z]\sfor\s?$/;
const SO_MANY_FOR = /^\s(?!(?:and|then|with|at|from|to|on|in|for|by)\s)(?:(?!\s(?:bought|paid|spent|got|add)\s)[^,.;、。+&=])+\sfor\s?(?:rm|\$)?\s?$/; // "2 kopi for 5", not "lunch 5 and parking for 8"
const SPENT = /(?:(?:花|用|付)[了掉]|(?:^|[^a-z])(?:spen[dt]|paid|pay))\s?$/; // 花了12吃午餐和咖啡5块: no twelve of them
const AFTER_FOR = /(?:^|[^a-z])for\s?$/;
const isPriceFor = (before, value) => AFTER_FOR.test(before) && (value > 20 || !Number.isInteger(value) || (BOUGHT_FOR.test(before) && !lastKnown(before)?.meal));
// "hall 5", "with 3 friends", "ss 15": a place or people, if small and there is another number.
const BESIDE = /(?:^|[^a-z])(?:from|to|with|w|hall|table|pump|counter|zone|seat|row|basement|set|jalan|jln|lorong|lrg|ss|usj)\.?\s?$/;
const SHOP = /(?:(?:^|[^a-z])(?:at|from|in|near|to)|[在去到])\s?$/; // at 711, 在99

// "2 x 2.50", "RM8 x 3", "3杯 x 8": so many times. Not a size (4x6, 2 x 4 ft).
const TIMES = /^(?:\s?(?:pcs?|pax|sets?|个|杯|碗|份|包|瓶|张|盒|件))?(\s?)([x×*])(\s?)(rm\s?)?(\d+(?:\.\d+)?)(?:\s?(?:块钱?|元|令吉|rm(?![a-z])))?(?![\d.]|\s?(?:cm|mm|m|ft|feet|inch|in|kg|g|ml|l)(?![a-z])|[a-z])/;
// "3 shirts at 20 each", "买了3杯奶茶，每杯8块": how many, up to the price of one.
const EACH = [
  /(?:^|[,;\n]|(?:^|[^a-z])(?:bought|buy|got|get|order(?:ed)?|tapau))\s*(\d{1,2})\s[a-z][^\d,;\n]*?\s(?=(?:rm\s?)?\d+(?:\.\d{1,2})?\s?each(?![a-z]))/g,
  /(\d{1,2}|[一两二三四五六七八九十]{1,2})([个杯碗份包瓶张只件条双本盒袋罐串颗粒片套])(?!人)[^\d一二两三四五六七八九十百千]*?(?:每|一)\2\s?(?=(?:rm\s?)?[\d一两二三四五六七八九十])(?!.*一\2\s?[\d一两二三四五六七八九十])/g,
];

// The sen after 块: "12块5" 12.50, "12块50", "12块05", "12块半", "12块5毛", "四块九十仙". What
// follows may also begin the next thing: "18块5杯", "午餐18块20块晚餐". Returns { sen, end }.
function readSen(s, end) {
  const rest = s.slice(end);
  if (/^半(?![价天年个只])/.test(rest)) return { sen: 50, end: end + 1 };
  let m = /^\s?(\d|[一二三四五六七八九])\s?(?:毛钱?|角)(?:([五5])(?:[分仙]|(?![\u3400-\u9fff\d])))?/.exec(rest);
  if (m) return { sen: numberIn(m[1]) * 10 + (m[2] ? 5 : 0), end: end + m[0].length };
  m = /^\s?(\d{1,2}|[二三四五六七八九]?十[一二三四五六七八九]?)\s?(?:仙|分(?![钟期之])|(?:sen|cents?)(?![a-z]))/.exec(!/^十分/.test(rest) && rest)
    || /^([二三四五六七八九]十[一二三四五六七八九]?)(?![\u3400-\u9fff\d])/.exec(rest);
  if (m) return { sen: numberIn(m[1]), end: end + m[0].length };
  m = /^(?:(\d{1,2})(?![\d:%/-]|[.,]\d|\s?[a-z])|([一二三四五六七八九]))/.exec(rest);
  const next = m && rest.slice(m[0].length);
  if (!m || NUMERAL_WORDS.test(rest) || NUMERAL.test(next[0] || "") || COUNTED.test(next) || CURRENCY_AFTER.test(next)) return { sen: 0, end };
  return { sen: m[2] ? HAN_DIGITS[m[2]] * 10 : Number(m[1].padEnd(2, "0")), end: end + m[0].length };
}

// What follows an amount in words that is paid from a wallet, or put into one: 房租一千二从Maybank扣. Not 三十到五十.
const SPENT_FROM = /^(?:[从用刷付扣]|[进到去存转入汇](?![\d零一二两三四五六七八九十百千万]))/;

/**
 * The numbers in a message that can be an amount: [{ start, end, value, rank, priced, plain,
 * plural, exact, isFor, spent }]. `rank` 3: it has a currency (RM12, 12块); 2: a number; 1.5: only if there
 * is no other for the same thing ("petrol 95 shell 50"); 1: only if there is no other at all
 * ("lunch 15 for 2"). Quantities, model numbers, times and phone numbers are left out, and
 * so are the `taken` ranges (dates). `isKnown` tells whether a word in small letters means
 * something: "lunch12" is lunch for 12, "PS5" no amount. `plain`: whole, without a currency;
 * `plural`: more than one of something may follow it (2 burgers); `exact`: written with sen;
 * `isFor`: after "for", so a price or how many share it.
 */
function findAmounts(said, { taken, today, isKnown }) {
  const found = [];
  const each = EACH.flatMap((re) => [...said.matchAll(re)]).map((m) => ({ end: m.index + m[0].length, times: numberIn(m[1]) }));
  // No number goes with one in a date ("12rm 3 days ago") or on the next line.
  const s = without(said, taken, WALL).replace(/\n/g, ";");
  let last = 0; // where the number before it ended
  let i = 0;
  while (i < s.length) {
    const date = taken.find((r) => r.start <= i && i < r.end);
    if (date) { i = last = date.end; continue; }
    const word = NUMERAL_WORDS.exec(s.slice(i, i + 4));
    if (word) { i += word[0].length; continue; }
    const named = !/[a-z\d.]/.test(s[i - 1] || "") && NAMED.exec(s.slice(i, i + 14));
    if (named) { i = last = i + named[0].length; continue; }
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
          if (value === 1 && !SPENT.test(before)) rank = 0;
          else if (value <= 10 && IN_PIECES.test(next)) rank = 1;
        }
        value += rest.sen / 100;
        end = rest.end;
      } else if (currency[1] === "ringgit") {
        const more = /^\s?(?:and\s)?(\d{1,2})(?:\s?(?:sen|cents?)(?![a-z])|(?=\s*(?:$|[,.;、](?!\d))))/.exec(s.slice(end)); // 5 ringgit 50
        if (more) { value += Number(more[1]) / 100; end += more[0].length; }
      }
    } else if (tenSen || sen) {
      rank = 3;
      value /= tenSen ? 10 : 100;
      end += (tenSen || sen)[0].length;
    }

    const typed = s.slice(i, number.end);
    const exact = /\.\d\d$/.test(typed);
    const times = TIMES.exec(s.slice(end));
    const product = times && (rank === 3 || times[2] !== "x" || times[1] || (!times[3] && /\./.test(typed + times[5])));
    if (product) {
      value *= Number(times[5]);
      end += times[0].length;
      if (times[4]) rank = 3;
    }
    const one = each.find((m) => m.end === start);
    if (one) {
      value *= one.times;
      end += /^\s?each/.exec(s.slice(end))?.[0].length ?? 0;
    }

    const after = s.slice(end);
    const plain = !product && !one && rank === 2 && Number.isInteger(value) && !typed.includes(".") && !thousand && !number.units;
    const small = plain && value <= 20;
    const isFor = plain && AFTER_FOR.test(before);
    let plural = false;
    if (product || one) {
      // sure to be a price
    } else if (rank === 2 && number.han) {
      // Inside a word (千层蛋糕, 七喜) it isn't a number. At the end of a phrase it is, unless
      // it is a single digit that ends a name (张三, 统一), and after 花了 (花了三十打车).
      let run = end;
      while (NUMERAL.test(s[run] || "")) run++;
      const ends = !/[\u3400-\u9fffa-z0-9]/.test(s[end] || "") || (number.units && (after[0] === "的" || SPENT_FROM.test(after) || (/(?:花|用|付|给|交)了?$/.test(before) && !COUNTED.test(after))));
      if (run > end || !ends || typed === "两" || /[第初双]$/.test(before) || (!number.units && HAN.test(s[i - 1] || ""))) rank = 0;
      end = run;
    } else if (rank === 2) {
      const glued = /[a-z]+$/.exec(before)?.[0];
      const joined = /^[a-z]+/.exec(after)?.[0];
      const beside = found.at(-1)?.end === last && /^\s*at\s*$/.test(before) && found.at(-1).value;
      plural = plain && value <= 10 && PLURAL.test(after);
      if (NEVER_AFTER.test(before) || /^0\d/.test(typed) || COUNTED.test(after)) rank = 0;
      else if (NUMBERED.test(before)) rank = value > 20 ? 1 : 0;
      else if (small && MODEL.test(before)) rank = 0;
      else if (joined && !isKnown(joined)) rank = 0; // 5G, 2x, 1st
      else if (glued && !isKnown(glued)) rank = glued.length > 2 ? 1.5 : 0; // lego50, ss2
      else if (!plural && isPriceFor(before, value)) rank = 1.5;
      else if (plural || SHARED.test(before) || PERHAPS_COUNTED.test(after) || (small && BESIDE.test(before))) rank = 1;
      else if ((value === 99 || value === 711) && SHOP.test(before)) rank = 1;
      else if (beside > value || (beside > 10 && /^(?:[01]\d|2[0-3])[0-5]\d$/.test(typed))) rank = 1; // dinner 60 at 8, lunch 12 at 1230
      else if (plain && !typed.includes(",") && Math.abs(value - Number(today.slice(0, 4))) <= 1) rank = 1; // the year
      else if (plain && [95, 97, 100].includes(value) && PETROL.test(before)) rank = 1.5;
      else if (/^(\d|1[0-2])\.\1$/.test(typed) && (/(?:shopee|lazada|taobao|双)\s?$/.test(before) || /^\s?(?:sale|deals?|promo|大促|特价)/.test(after))) rank = 1.5; // 11.11 sale
    }

    if (rank && roundMoney(value) > 0 && value <= MAX_AMOUNT) {
      const priced = rank === 3 || /^\s?(?:on|for)(?![a-z])/.test(after);
      found.push({ start, end, value: roundMoney(value), rank, priced, plain, plural, exact, isFor, spent: SPENT.test(before) });
    }
    i = last = end;
  }

  const amounts = found.reduce((list, b, i) => {
    const a = list.at(-1);
    const between = a && s.slice(a.end, b.start);
    const next = s.slice(b.end, found[i + 1]?.start);
    const twoThings = () => isKnown(s.slice(list.at(-2)?.end ?? 0, a.start)) && isKnown(next) && !EXTRA.test(next);
    if (/^\s*[+加]\s*$/.test(between) && !twoThings()) { // "lunch 12+3", not "vet 86 + 92 donation"
      list.splice(-1, 1, { ...a, end: b.end, value: roundMoney(a.value + b.value), rank: Math.max(a.rank, b.rank), priced: b.priced, plain: false });
    } else if (/^\sfor\s$/.test(between) && a.value < b.value) { // "3 for 10", not "15 for 2"
      list.splice(-1, 1, { ...b, rank: 2 });
    } else if (SO_MANY_FOR.test(between) && !a.priced && saysHowMany(a, between) && (a.value < b.value || a.plural || BOUGHT.test(s.slice(0, a.start))) && (b.rank === 3 || !/^\s?(?!(?:for|at|from|in|on|with|and|by|to)(?![a-z]))[a-z]/.test(next))) {
      list.splice(-1, 1, { ...a, rank: Math.min(a.rank, 1) }, { ...b, rank: Math.max(b.rank, 2) });
    } else {
      list.push(b);
    }
    return list;
  }, []);
  // "petrol for 60 and parking for 5": where one "for" says a price, so does the next with a thing of its own.
  if (amounts.some((a) => a.isFor && a.rank === 1.5)) {
    amounts.forEach((a, i) => {
      const [own, next] = [s.slice(amounts[i - 1]?.end ?? 0, a.start), amounts[i + 1] && s.slice(a.end, amounts[i + 1].start)];
      if (a.isFor && a.rank === 1 && saysAThing(own, isKnown) && (next === undefined || saysAThing(next, isKnown))) a.rank = 1.5;
    });
  }
  return amounts;
}

/** Whether what stands before an amount is a thing of its own: ", parking for", but not " for" or " at mcd for". */
function saysAThing(text, isKnown) {
  const words = text.replace(/(?:^|[^a-z])(?:for|and|then|rm)(?![a-z])/g, " ");
  return /\p{L}/u.test(words) && (/^\s*(?:[,;.、。&+]|(?:and|then)(?![a-z]))/.test(text) || (isKnown(words) && !/^\s*(?:at|with|in|on|from|near|by)(?![a-z])/.test(words)));
}

// ── What the money was for ──────────────────────────────────────────────────

const AMOUNT = "\u0001"; // stands where an amount was
const WALL = "\u0002"; // and this where a date was
const EDGES = /^[\s,，.。、!！?？;；:：+&=/-]+|[\s,，.。、!！?？;；:：+&=/-]+$/g;
const LEAD = /^\s*(?:我们?|i|we)?\s*(?:刚刚?|just)?\s*(?:花了|花费|用了|付了|(?:spent|spend|paid(?!\sback)|pay|used)(?![a-z]))\s*/i;
const BEFORE_AMOUNT = /(?:(?:花了|用了|花费了?|花掉了?|付了|用掉了?|支出|一共|总共|合计|大概|大约|差不多|约|[=:：])\s*)+(?=\u0001)/g;
const BEFORE_AMOUNT_EN = /(^|[^a-z])(?:(?:costs?(?: me)?|(?:in )?total|about|around|is|was|for|at)\s*)+(?=\u0001)/gi;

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
  if (range.end < text.trimEnd().length) note = note.replace(/(?:\s+and|\s*(?:[和跟及]|还有|以及))$/i, "");
  return note
    .replace(LEAD, "")
    .replace(/^\s*我?[花用付]\s?(?=\u0001)/, "")
    .replace(BEFORE_AMOUNT, "")
    .replace(BEFORE_AMOUNT_EN, "$1")
    .replace(/([\u3400-\u9fff])\u0001(?:\s?的)?(?=[\u3400-\u9fff])/g, "$1") // 买了三百八的鞋子, 交了两百块电费
    .replace(/[(（][\s\u0001]*[)）]|\u0001(?:\s?的)?/g, " ")
    .replace(/^\s*[(（]([^)）]*)$|^([^(（]*)[)）]\s*$/, "$1$2") // "total 17 (lunch 12, coffee 5)"
    .replace(/\s+/g, " ")
    .replace(/^ ?(?:(?:on|for) |的)/i, "")
    .replace(/(\bbank(?:ed)? in)?(?:(?:^| )(?:on|for|at|in))* ?$/i, "$1") // "mum bank in 200" says what it is
    .replace(EDGES, "");
}

// ── Income or expense ───────────────────────────────────────────────────────

const AFTER_TAX = /(?:after|before)[- ]tax|税[后前]/g;
// Whom the money was for in 给我妈, 还我朋友, 给我的猫: nobody gave or returned it to "me".
const SOMEBODY = "\\s?(?:的\\s?)?(?:[妈爸爹娘哥姐弟妹嫂婆爷叔姨舅姑伯婶侄甥孙岳女孩猫狗]|儿子?|老[婆公爸妈师]|男[友朋]|朋友|同[学事]|外[婆公甥孙]|公公|奶奶|小(?:孩|弟|妹|姨|舅|姑|叔)|[大二三四][哥姐嫂弟妹伯叔舅姨姑]|家(?!用)|房东|员工|工人|学生|客户|阿|表|堂|干[妈爸儿女]|父|母|太太|先生|丈夫|媳妇|宝|自己|邻居|亲戚|宠物|手机|车(?![钱费]))";
const RECEIVED = new RegExp("(?:^|[^a-z])(?:refund(?:ed)?(?! to (?!m[ey](?![a-z])))|rebate|cash\\s?back|reimburse\\w*|received?(?!.{0,20}(?:bill|invoice|saman|summons))|(?:got|get|was|been) paid|(?:(?:re)?pa(?:id|ys?)|g[ai]ve[sn]?|sen[dt]s?|transfer(?:red|s)?|return(?:ed|s)?|lent) me|got back (?:my |the )?(?:rm ?)?(?:\\d|deposit|money|cash|change|loan)|got (?:my |the )?(?:deposit|money|cash|loan) back|deposit (?:was |is |got )?(?:returned|back(?! (?:in|to|into)(?![a-z])))|returned (?:my|the) deposit|got (?:rm ?)?\\d[\\d.,]* (?:ringgit )?from|(?:take[- ]home|overtime|ot|monthly) pay)(?![a-z])"
  + "|退(?:款(?!给)|税|钱|回|还|了|货|押金|票)|返现|报销|收到(?!.{0,8}(?:账单|罚单|saman|bill))|收了|收回|入账|到账|进账|[跟向问](?!我\\s?借).{1,6}借"
  + `|给了?我(?!${SOMEBODY}|\\s?买(?!菜?.{0,2}钱))|还了?钱?给?我(?!${SOMEBODY}|\\s?(?:的\\s?)?(?:欠|信用|[卡房贷债]))|借了?我(?!${SOMEBODY})|(?:[转付汇打]了?[账帐钱]?|[转付汇打还交]给)我(?=\\s*(?:$|[\\d零一二两三四五六七八九十百千,，.。了钱]|rm))`
  + "|(?:^|[\\s,，。;；、\\d我又刚经]|[今昨前]天)收(?:房租|租金?|钱|款(?![机码])|学费|[押定订]金|利息|工钱|尾款|货款)");
// Who else gives, pays or returns something: the business that pays, and people.
const PAYERS = "(?:boss|company|employer|client|customer|buyer|tenant)s?";
const PEOPLE = "(?:parents?|m[ou]m(?:my)?|mother|dad(?:dy)?|father|grandma|grandpa|aunt(?:y|ie)?|uncle|in-?laws?|husband|hubby|wife|sis(?:ter)?|bro(?:ther)?|cousin|friend|neighbou?r)s?";
const HAN_PAYERS = "(?:老板|公司|雇主|客户|顾客|买家|[租房]客)";
const HAN_PEOPLE = "(?:老[公婆]|朋友|同[事学]|亲戚|长辈|邻居|爸妈|父母|爹|娘|爸爸?|妈妈?|公公|婆婆|[外家][公婆]|爷爷|奶奶|[岳伯][父母]|伯伯|大伯|干[爹妈]|叔叔?|舅舅?|[姑姨]妈|姑姑?|婶婶?|哥哥|姐姐|弟弟|妹妹|[大二三表堂]?[哥姐弟妹]|[大二嫂]?嫂|阿[\\u3400-\\u9fff]|小(?![学费店孩吃贩时号米车巴区组])[\\u3400-\\u9fff])";
const A_GIFT = "(?:(?:ang\\s?(?:pao|pau|pow)|red packet)s?(?![a-z])|红包|利是)";
const ENDS = "(?=\\s*(?:$|[\\d零一二两三四五六七八九十百千,，.。钱款]|rm|房租|租金|[押定订]金|尾款|货款))";
/** Somebody gives it to the user: "boss gave angpow 100", 老板派红包100, 阿明还50, "tenant paid 1200". */
const FROM_SOMEBODY = new RegExp(`(?:^|[^a-z])(?:my )?(?:(?:${PAYERS}|${PEOPLE}) (?:just |already |has |have |also )*(?:(?:g[ai]ve[sn]?|sen[dt]s?) (?:me )?(?:an? |some )?${A_GIFT}(?!.* (?:for|to) (?!me(?![a-z])))|repaid|repays?|(?:paid|pays?) back)`
  + `|${PAYERS} (?:just |already |has |have |also )*(?:(?:g[ai]ve[sn]?|paid|pays|sent) (?:me )?(?:an? |the |my |some )?(?:bonus|salary|commission|allowance|overtime|ot|claims?)(?![a-z])|paid(?=\\s*(?:$|\\d|rm|(?:the |his |her |their )?(?:rent|deposit|balance)(?![a-z])))))`
  + `|(?:^|[\\s,，。;；]|[今昨前]天|[过新]年|我的?)(?:(?:${HAN_PAYERS}|${HAN_PEOPLE})(?:今年|刚刚?|又|也|已经?|们)*(?:[派发包封塞送给]了?(?:我)?(?:.{0,2}个)?.{0,3}(?:红包|利是)(?!.{0,3}给(?!我))|[转汇还]了?${ENDS})`
  + `|${HAN_PAYERS}(?:今年|刚刚?|又|也|已经?|们)*(?:[付交]了?${ENDS}|[给付发]了?我?(?:工资|薪水|奖金|花红|加班费|年终奖|双薪|津贴|佣金)))`);
const BORROWED = /(?:^|[^a-z])borrow(?:ed|s)?(?![a-z]).* from (?!me(?![a-z]))|^\s*(?:i |we |just )*borrow(?:ed)? (?:rm ?)?\d(?!.* from me)/;
const PAYING = /(?:^|[^a-z])(?:tax(?:es)?|cukai|paid|pay|paying|gave|give|hire[ds]?|hiring|loan|mortgage|repay|bought|buy|spent|spend|donat\w*|overdue|(?:maid|helper|cleaner|nanny|babysitter|staff|worker|employee)s?(?:'s?)? (?:salary|salaries|wages?|bonus|allowance)|(?:salary|salaries|wages?|bonus|allowance)s? (?:for(?! (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|this|last|the month|my work))|to(?! my))|(?:credit card|cc|late|overdue).{0,12} interest|interest (?:charge[sd]?|on credit|on card))(?![a-z])|(?:ang\s?(?:pao|pau|pow)|red packet)s?(?![a-z]).* (?:for|to) (?!\s|$|me(?![a-z]))|税|付(?!宝)|给|请|还(?!有|是|剩|没|要|可|不|好)|贷|买|花[了费掉]|用了|捐|借给|借出|[跟向问]我\s?借|信用卡.{0,4}利息|卡债|(?:女佣|佣人|保姆|员工|工人|钟点工|帮佣)的?(?:工资|薪|奖金|花红)|交(?=了|[租费税保学])|缴|[发包送派封塞]了?个?.{0,3}红包|发(?!了?(?:工资|薪)).{1,3}(?:工资|薪)|(?:wedding|婚礼|结婚|喜酒).*(?:ang\s?p|red packet|红包)/;
const GIVING = new RegExp(`(?:^|[^a-z])(?:g[ia]ve[sn]?|giving|sen[dt]s?|sending|gift(?:ed)?)(?: out)? (?!me(?![a-z]))(?:\\S+ ){0,2}?${A_GIFT}`);
const EARNED = /(?:^|[^a-z])(?:salar(?:y|ies)|gaji|wages?|paycheck|bonus(?:es)?|dividends?|commission|hibah|income|revenue|(?:overtime|ot)(?=\s*(?:$|[\d,.]|rm|claims?|allowance))|earn(?:ed|s|ings)?|pension|allowance|(?:ang\s?(?:pao|pau|pow)|red packet)s?|sold|won(?![- ]?ton)|freelance|part[- ]?time|side (?:job|income|hustle)|interest|profit)(?![a-z])|^\W*(?:(?:rm\s?)?[\d.,]+\s*)?pay\s?day(?!\s*[a-z]{3})|工资|薪水|薪资|薪金|月薪|双薪|[十0-9]三薪|加班费|年终奖|全勤奖|出粮|发薪|奖金|花红|股息|分红|佣金|收入|收益|赚|赢|红包|利息|兼职|副业|退休金|养老金|津贴|中了?(?:奖|大奖|彩|马票|万字|4d|toto)|(?:^|[^外烧小专大热特甩义售贩叫买])卖(?![场单部店家点相机])/;

const CAME_BACK = /(?:^|[^a-z])(?:refund|rebate|cash\s?back|reimburse)|退|返现|报销/;

/** "revenue" or "expense", or null when the words don't say. */
function typeOf(s) {
  const text = s.replace(AFTER_TAX, " ");
  if ([FROM_SOMEBODY, RECEIVED, BORROWED].some((said) => said.test(text))) return "revenue";
  if (PAYING.test(text) || GIVING.test(text)) return "expense"; // income tax, 给员工工资, car loan interest
  return EARNED.test(text) ? "revenue" : null;
}

// ── Category ────────────────────────────────────────────────────────────────

/** Whether a category stands for a whole kind of things, by its name: Food does, but not Milk. */
const isKindOf = (category, categories) => knownWords(normalize(category.name)).some((w) => isCategoryName(w) && categoryOfGroup(categories, w.group) === category);

/**
 * The category for a record: { id, guessed }. In this order: one named in the message, the
 * one a record with the same note is in, the one that stands for what was bought. Else a
 * guess: the one used last for this type. `about`: the note without the wallet it was paid
 * with ("tng tea" is tea).
 */
function categoryFor(note, about, type, { categories, transactions, lastCategoryId }) {
  const text = normalize(about);
  const income = categoryOfGroup(categories, "income");
  const usual = type === "expense" ? categories.filter((c) => c !== income) : categories; // income tax isn't Salary
  const has = (id) => usual.some((c) => c.id === id);
  const sure = (id) => ({ id, guessed: false });

  const words = knownWords(text);
  const earned = type === "revenue" && income ? words.filter((w) => w.group === "income") : [];
  const named = categoryNamedIn(text, usual);
  if (named && (!earned.length || earned.some((w) => w.at < named.at + named.length && named.at < w.at + w.length))) {
    // "cat food" isn't for Food if there is a category for pets.
    const more = words.find((w) => w.level > 2 && w.length > named.length && w.at <= named.at && w.at + w.length >= named.at + named.length);
    const kind = more && isKindOf(named.category, usual) && categoryOfGroup(usual, more.group);
    return sure((kind || named.category).id);
  }

  const same = note && transactions.find((tx) => tx.type === type && has(tx.categoryId) && normalize(String(tx.note || "")).trim() === normalize(note));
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
const TOTAL = /^(?:一共|总共|共|总|合计|总计|总数|总额|加起来|(?:in |grand )?total|jumlah|altogether)\s?(?:是|为|is)?$/;
// What stands before the sum of what was said: 17 in "lunch 12 + coffee 5 = 17", "so total paid 17", 一共花了17.
const SUM_BEFORE = new RegExp("(?:(?:^|[\\s,，.。;；、]+)(?:(?:so|then|i|we|spent|spend|paid|pay)\\s+)+|[\\s,，.。;；、]*(?:我们?|[是就都]|花了|用了|付了|全部|所有)*)\\s*"
  + "(?:=|\\b(?:(?:in |grand )?total|jumlah|altogether|all together)\\b|一共|总共|合计|总计|总数|总额|加起来|全部|所有|(?:^|[\\s,，.。;；、])[共总])"
  + "(?:\\s|\\b(?:is|are|was|paid|pay|spent|costs?|bill|price|amount)\\b|[=:：是为要就]|花了|用了|付了)*$");
const SEPARATED = /^\s*[,，.。;；、]/;
const ALONE = /^(?:\s|\b(?:paid|pay|by|with|using|via|from|on|in)\b|[用付刷从])*(?:$|[,，.。;；、\n])/;
// "shoes 100, after discount 80", "原价100现在80": what it came to in the end.
const IN_THE_END = /^(?:(?:but |and )?(?:after(?: (?:discount|disc|tax|[sg]st|voucher|rebate|promo))?|now|nett?|finally|discounted)(?![a-z])|折后|打折后?|优惠后?|减后|税后|现在|实付)/;
// "16 lunch and bought shoes for 104": a new sentence, not "2 fish and chips 30".
const BEGINS_ANEW = /^\s*(?:(?:i|we|then|also|please)\s+)*(?:add|bought|buy|got|paid|pay|spent|spend)(?![a-z])|^\s*(?:又|再|然后|我)*(?:买|付|花[了掉]|交了|帮我记|记一)/;
// What comes on top is small, and yet a price: "lunch 15 sst 1".
const EXTRA = /(?:^|[^a-z])(?:[sg]st|tax|service charge|delivery|shipping|postage|tips?|surcharge|fees?)(?![a-z])|运费|小费|服务费|手续费|税/;
// What a number of things follows: 2 in "bought 2 pizza 30". "tapau 12 kopi 5" has two prices.
const BOUGHT = /(?:^|[^a-z])(?:bought|buy|order(?:ed)?)\s?$|买了?\s?$/;
const TOOK = /(?:^|[^a-z])(?:tapau|bungkus|take\s?away|ate|eat|makan)\s?$|(?:打包|外带|点了?|吃了?|喝了?|叫了?)\s?$/;

// The likeliest amount; of equals the last one ("dorm 3 rent 400").
const best = (amounts) => amounts.reduce((a, b) => (b.rank >= a.rank ? b : a));
/** Whether a price is what the one before it came to in the end: "now dinner 20" isn't. */
const endsUp = (text, isAbout) => IN_THE_END.test(text) && !isAbout(text.replace(IN_THE_END, ""));
const sumOf = (list) => roundMoney(list.reduce((sum, { amount }) => sum + amount.value, 0));

/**
 * Where a message says again what the amounts in it come to: ", total 17" in "lunch 12, coffee
 * 5, total 17 cash", and 一共17 before or after 午餐12，咖啡5. That is no record of its own, and
 * neither is a total with something on top (", total 18.50"). `s`: without wallets and dates.
 */
function sumsIn(s, amounts) {
  const found = [];
  const isBill = /sub[- ]?total|小计/.test(s); // "subtotal 30 sst 1.80 total 31.80" is one
  let [all, since] = [0, 0];
  amounts.forEach((a, i) => {
    const from = i ? amounts[i - 1].end : 0;
    const words = SUM_BEFORE.exec(s.slice(from, a.start));
    const before = words && !(isBill && !SEPARATED.test(words[0])) ? words : null;
    const isAlone = before && SEPARATED.test(before[0]) && ALONE.test(s.slice(a.end)) && amounts.slice(0, i).some((b) => !b.plain || b.value > 10); // "2 nasi lemak, 3 teh, total 15"
    const isSum = before && (i ? [all, since].includes(a.value) || (i > 1 && isAlone)
      : amounts.length > 2 && !s.slice(0, before.index).replace(EDGES, "") && a.value === roundMoney(amounts.slice(1).reduce((sum, b) => sum + b.value, 0)));
    if (isSum) {
      found.push({ start: from + before.index, end: a.end });
      since = 0;
    } else {
      [all, since] = [roundMoney(all + a.value), roundMoney(since + a.value)];
    }
  });
  return found;
}

/** The known word that ends last in `text`, of those that name a thing or a place. */
const lastKnown = (text) => knownWords(text).filter((w) => w.level > 1)
  .reduce((last, w) => (last && last.at + last.length >= w.at + w.length ? last : w), null);

/**
 * The amounts from `start` on, without those that say how many of something: "lunch 2 chicken
 * rice 17", "tapau 3 nasi lemak 2 teh 25". They follow a meal, a place or "bought", a dish
 * follows them, and what comes next is a price for so many. The other way round, 8 is a
 * price in "lunch 8 snacks 5".
 */
function withoutCounts(s, start, amounts, isAbout) {
  const ranks = amounts.map((a) => a.rank);
  const before = (i) => s.slice(i ? amounts[i - 1].end : start, amounts[i].start).trim();
  const isDish = (text, any) => {
    const known = lastKnown(text);
    return text && !/^(?:(?:at|with|for|from|to|on|in|by|via)(?![a-z])|[@在去跟和给])/.test(text) && !known?.meal && (any || !known || known.group === "food" || known.group === "groceries");
  };
  for (let i = 0; i < amounts.length; i++) {
    const said = before(i);
    const known = lastKnown(said);
    const next = amounts[i + 1];
    if (amounts[i].plural && known && amounts[i].value > 4 && !(next?.value >= 3 * amounts[i].value)) ranks[i] = 2;
    // "airmax 90 shoes 400": an unknown name before what it is a name of
    if (next && amounts[i].plain && said && !isAbout(said) && next.value > amounts[i].value && lastKnown(before(i + 1))?.group === "shopping") ranks[i] = Math.min(ranks[i], 1.5);

    const bought = BOUGHT.test(said);
    const took = bought || TOOK.test(said);
    if (!took && !(known && (known.meal || known.level === 2 || isCategoryName({ word: known.word, group: "food" })))) continue;
    let count = 0;
    let j = i;
    while (j < amounts.length - 1 && amounts[j].plain && amounts[j].value <= (took ? 10 : 4) && isDish(before(j + 1), bought)) count += amounts[j++].value;
    if (j === i || ranks[j] < 2 || amounts[j].value < count * (bought ? 0 : took ? 1.2 : 2)) continue;
    ranks.fill(1, i, j);
    i = j;
  }
  return amounts.map((a, i) => (a.rank === ranks[i] ? a : { ...a, rank: ranks[i] }));
}

const AND = /(?:[,，、&+和跟]|(?:^|\s)(?:and|n))\s*$/;

/**
 * The amounts without those that say how many in a list with one price at its end: "2 nasi
 * lemak and 1 teh 9". "5 parking and 2 kopi 6" and "kopi 2, 3 roti 5" are none.
 */
function withoutLists(s, amounts) {
  const ranks = amounts.map((a) => a.rank);
  const after = (i) => s.slice(amounts[i].end, amounts[i + 1].start);
  const isCount = (i) => {
    const thing = after(i).replace(AND, "").trim();
    const [known] = knownWords(thing).filter((w) => w.level > 1).sort((a, b) => a.at - b.at);
    return thing && amounts[i].plain && !amounts[i].spent && amounts[i].value <= 10 && (!known || (!known.meal && ["food", "groceries", "shopping"].includes(known.group)));
  };
  for (let i = 0; i < amounts.length - 2; i++) {
    let j = i;
    while (j < amounts.length - 2 && isCount(j) && AND.test(after(j))) j++;
    if (j === i || !isCount(j) || /[,，、;；。&+]|\s(?:and|then)\s/.test(after(j))) continue;
    const before = lastKnown(s.slice(i ? amounts[i - 1].end : 0, amounts[i].start));
    const [price, count] = [amounts[j + 1], amounts.slice(i, j + 1).reduce((sum, a) => sum + a.value, 0)];
    if ((before && !before.meal && before.level !== 2) || price.value < (price.plain ? 1.2 : 1) * count) continue;
    ranks.fill(1, i, j + 1);
    i = j;
  }
  return amounts.map((a, i) => (a.rank === ranks[i] ? a : { ...a, rank: ranks[i] }));
}

/** Whether a number before `text` says how many: 2 in "2 fish and chips", but not 16 in "16 parking and lunch". */
function saysHowMany({ value, plain, plural, spent }, text) {
  if (!plain || spent || value > 20) return false;
  const [first] = knownWords(text).filter((w) => w.level > 1).sort((a, b) => a.at - b.at);
  return value <= 4 || plural || !first || (!first.meal && (first.group === "food" || first.group === "groceries"));
}

/**
 * Cuts a message into one part per record: [{ start, end, amount }]. A separator only
 * counts between two parts that each have an amount ("fish and chips 15" stays whole).
 * `words(range, amounts)` gives what a range says without them, and `unnamed` is `s` without
 * the names of wallets. `saysHow(range)`: whether it only says how something was paid; then
 * that was the thing before it.
 */
function splitRecords(s, amounts, dates, words, isAbout, unnamed, saysHow) {
  const least = Math.max(...amounts.map((a) => a.rank)) > 1 ? 1.5 : 1;
  const likely = (list) => (list.some((a) => a.rank >= 2) ? list.filter((a) => a.rank >= 2) : list.filter((a) => a.rank >= least));
  const cuts = [...s.matchAll(SEPARATORS)].filter((m) => !amounts.some((a) => a.start <= m.index && m.index < a.end));
  const textOf = (range, own) => (unnamed.slice(range.start, own.start) + unnamed.slice(own.end, range.end)).replace(EDGES, "");

  let parts = [];
  let waiting = null; // where text without an amount began: it goes with the next amount
  let from = 0;
  let comma = true;
  for (const cut of [...cuts, null]) {
    const end = cut ? cut.index : s.length;
    const inside = withoutCounts(s, from, amounts.filter((a) => within(a, { start: from, end })), isAbout);
    let own = likely(inside);
    const isLeading = (list) => !words({ start: waiting ?? from, end: list[0].start }, []);
    // "12 lunch, 5 drinks": as the first one, so not five of them
    if (!own.length && inside.length === 1 && inside[0].plural && parts[0]?.leading && isLeading(inside)) own = inside;
    if (!own.length && waiting === null && parts.length && saysHow({ start: from, end })) {
      parts.at(-1).end = end; // "午餐12，用TNG付的，咖啡5"
    } else if (!own.length) {
      waiting ??= from;
    } else {
      const part = { start: waiting ?? from, end, amounts: own };
      const plain = own.every((a) => !a.priced);
      const previous = parts.at(-1);
      const [text, last] = [words(part, own), previous?.amounts.at(-1)];
      // "2 fish", "12 lunch": the number comes first
      part.leading = plain && isLeading(own);
      if (previous && TOTAL.test(textOf(part, own.at(-1)))) {
        // "午餐12，咖啡5，一共17": the total isn't one more thing, but in "2 nasi lemak, 3 teh, total 15" all there is
        const counts = parts.every((p) => p.leading && p.amounts.every((a) => a.plain && a.value <= 10));
        if (counts && parts.reduce((sum, p) => sum + p.amounts[0].value, 0) !== own.at(-1).value) parts = [{ ...part, start: parts[0].start }];
      } else if (previous && endsUp(text, isAbout)) {
        Object.assign(previous, { end, amounts: own });
      } else if (previous && !text && last.plain && (last.value <= 10 || last.isFor) && own[0].value >= 2 * last.value && (last.rank < 2 || words({ start: last.end, end: previous.end }, []))) {
        const together = withoutCounts(s, previous.start, [...previous.amounts, ...own], isAbout);
        Object.assign(previous, { end, amounts: likely(together) }); // "2 chicken rice, 17", "bought cake for 2, 17", "team lunch for 25, 600"
      } else if (previous && plain && !text) {
        previous.end = end; // "lunch 12, 5": it doesn't say what the 5 is for
      } else if (previous?.leading && !comma && !part.leading && !BEGINS_ANEW.test(s.slice(part.start, end))
        && last.value < own.at(-1).value && previous.amounts.every((a) => saysHowMany(a, s.slice(last.end, previous.end)))) {
        previous.end = end; // "2 fish and chips 30" is one thing, "16 parking and lunch 20" are two
        previous.amounts.push(...own);
      } else {
        parts.push(part);
      }
      waiting = null;
    }
    if (cut) {
      comma = COMMA.test(cut[0]) || (comma && from > 0 && !s.slice(from, cut.index).trim()); // "，还有" is one, too
      from = cut.index + cut[0].length;
    }
  }
  if (waiting !== null) parts.at(-1).end = s.length;

  const records = parts.flatMap((part) => splitAmounts(s, part, dates, words, isAbout));
  // "一共17，午餐12，咖啡5"
  const [first, ...rest] = records;
  return rest.length && TOTAL.test(textOf(first, first.amount)) && sumOf(rest) === first.amount.value ? rest : records;
}

/**
 * Several amounts in a row are several records if they carry a currency (午餐18块晚餐20块) or
 * go with things that are known (午餐18晚餐20). Otherwise only the likeliest counts
 * ("iPhone 15 case 49").
 */
function splitAmounts(s, part, dates, words, isAbout) {
  const whole = (amount = best(part.amounts)) => [{ start: part.start, end: part.end, amount }];
  const marked = part.amounts.filter((a) => a.rank === 3);
  const amounts = marked.length > 1 ? marked : part.amounts;
  if (amounts.length < 2) return whole();

  // Each amount follows its words (午餐18块 晚餐20块) or comes before them (18块午餐 20块晚餐).
  // Where two amounts have nothing between them, the one turns into the other.
  const between = (i) => words({ start: i ? amounts[i - 1].end : part.start, end: i < amounts.length ? amounts[i].start : part.end }, []);
  let turn = 0;
  while (turn < amounts.length && between(turn)) turn++;
  const startOf = (amount) => dates.find((d) => d.end <= amount.start && !s.slice(d.end, amount.start).trim())?.start ?? amount.start;
  let pieces = amounts.map((amount, i) => {
    const start = i === 0 ? part.start : i <= turn ? amounts[i - 1].end : startOf(amount);
    const end = i === amounts.length - 1 ? part.end : i < turn ? amount.end : startOf(amounts[i + 1]);
    return { start, end, amount, text: words({ start, end }, [amount]), raw: s.slice(start, amount.start) + s.slice(amount.end, end) };
  });

  // "lunch 12 coffee 5 total 17"
  const isTotal = ({ raw }) => TOTAL.test(raw.replace(EDGES, "")) || /^\s*=\s*$/.test(raw);
  const total = pieces.length > 2 && [pieces.at(-1), pieces[0]].find(isTotal);
  if (total) {
    pieces = pieces.filter((p) => p !== total);
    const counts = marked.length < 2 && sumOf(pieces) !== total.amount.value; // how many, not how much
    if (counts || pieces.some((p) => /^(?:sub[- ]?total|小计)$/.test(normalize(p.text)))) return whole(total.amount);
  }
  const paid = pieces.slice(1).find((p) => endsUp(p.text, isAbout));
  if (paid) return whole(paid.amount);

  const known = (p) => isAbout(p.text) || EXTRA.test(p.text);
  const unknown = pieces.filter((p) => !known(p));
  const separate = marked.length > 1
    ? pieces.filter((p) => p.text).length > 1
    : pieces.every((p) => p.text) && (pieces.every((p) => p.amount.exact)
      // One that isn't known may be counted (3 dish 45), but not the last one
      || (unknown.length < pieces.length && unknown.every((p) => p === pieces.at(-1) || !p.amount.plain || p.amount.value > 4)));
  return separate ? pieces : whole(total?.amount);
}

/**
 * The wallets each record was paid with, as { paid, said }. A wallet's name counts at the end
 * of what is said for a record ("kopi 3.50 tng"), at its beginning, right after the amount
 * ("lunch 12 cash with ali"), and with a "by" or 用 anywhere. Before or after everything else
 * it counts for every record that names none.
 * `paid`: a list for each, mostly of one ("lunch 12 maybank" may be one of two).
 * `said`: what stands for it in the message and so doesn't belong in a note. (A name alone
 * does if there is nothing else: "grab 15".) `used`: the names that count.
 */
function walletsOf(s, records, named, words) {
  const paid = records.map(() => undefined);
  const sure = records.map(() => false);
  const said = [];
  const used = [];
  let all;
  for (const name of named) {
    const record = records.find((r) => within(name, r));
    if (!record) continue;
    const by = paidWith(s, name);
    const nothing = (start, end) => !words({ start, end }, [record.amount]).replace(/[()（）]/g, "").trim();
    const last = nothing(name.end, record.end);
    const isOther = isAboutWallet(s, name); // Grab in "lunch 12 grab food"
    const first = name.level > 2 && !isOther && nothing(record.start, name.start);
    const next = (name.level > 2 || isBrand(name.word)) && !isOther && record.amount.end <= name.start && !/[^\s(（]/.test(s.slice(record.amount.end, name.start));
    if (!by && (name.level < 2 || !(last || first || next))) continue;

    const i = records.indexOf(record);
    if (!by && sure[i]) continue; // "transfer 50 from maybank to ali tng"
    [paid[i], sure[i]] = [name.wallets, !!by];
    used.push(name);
    const { start, end } = by ?? name;
    if (by || last || next || /^\s*:/.test(s.slice(end))) said.push({ start, end, by: !!by });
    if (!s.slice(end).replace(EDGES, "")) all = name.wallets;
    else if (!s.slice(0, start).replace(EDGES, "")) all ??= name.wallets;
  }
  return { paid: paid.map((list) => list ?? all), said, used };
}

const INTO_IT = /(?:(^|[^a-z])(?:in)?to(?:\s+(?:my|the))?|[到进入])\s*$/; // "bonus 500 to maybank" is no bonus that is paid to somebody

/** Whether all that a text says is known: "bonus", but not "alice". */
function isAllKnown(text) {
  const lower = normalize(text);
  const known = knownWords(lower).filter((w) => w.level > 1).map((w) => ({ start: w.at, end: w.at + w.length }));
  return known.length > 0 && !/[\p{L}\p{N}]/u.test(without(lower, known));
}

/** Where a category with a number in its name stands ("Form 4", "Trip 2027"). */
function numbersInNames(s, categories) {
  const found = [];
  for (const { name } of categories) {
    const word = normalize(String(name || "")).trim();
    if (!/\d/.test(word) || !/[^\d\s.,]/.test(word)) continue; // "50" could be a price
    let from = 0;
    for (let hit; (hit = findWord(s.slice(from), word));) {
      const [start, end] = [from + hit.at, from + hit.at + hit.length];
      if (!/[\d.]$/.test(s.slice(0, start)) && !/^\.?\d/.test(s.slice(end))) found.push({ start, end }); // not in "Form 40"
      from = end;
    }
  }
  return found;
}

function readRecords(text, s, { today, categories, transactions, lastCategoryId, wallets, named }) {
  const isAbout = (words) => {
    const lower = normalize(words);
    return knownWords(lower).some((w) => w.level > 1) || !!categoryNamedIn(lower, categories) || (wallets.length > 0 && isMoving(lower));
  };
  const year = yearAsked(s);
  // "rent dec 2025", but "rent 1 dec 2000" is what was paid
  const isYear = (y) => Math.abs(y - today.slice(0, 4)) <= (MAY_ASK.test(s) ? 15 : 5);
  const others = MONTHS_AND_YEARS.flatMap((re) => [...s.matchAll(re)].filter((m) => /年|月/.test(m[0]) || isYear(/20\d\d/.exec(m[0])[0])).map(span));
  // "laptop for 2050" has a price, "report for 2024" a year.
  const ago = year && Number(today.slice(0, 4)) - year.year;
  if (year && (Math.abs(ago) <= 1 || (year.report && ago > 0 && ago < 15))) others.push(year);
  let dates = findDates(s, today);
  // The number in the name of a wallet or a category is no amount, unless it's the only one: "rent 500" for "Rent 500".
  let unnamed = without(s, named);
  const numbers = numbersInNames(unnamed, categories);
  const amountsIn = (said) => findAmounts(said, { taken: [...dates, ...others], today, isKnown: isAbout });
  const amountsBeside = () => {
    const besideNames = numbers.length ? amountsIn(without(unnamed, numbers)) : [];
    return besideNames.length ? besideNames : amountsIn(unnamed);
  };
  let amounts = amountsBeside();
  if (!amounts.length && dates.some((d) => d.unsure)) { // "电费 10月 12"
    dates = dates.filter((d) => !d.unsure);
    amounts = amountsBeside();
  }
  if (!amounts.length) return { kind: "unclear", why: "amount" };
  const bad = dates.find((d) => d.bad);
  if (bad) return { kind: "unclear", why: "date", text: text.slice(bad.start, bad.end) };

  const sums = sumsIn(without(unnamed, dates), amounts);
  amounts = amounts.filter((a) => !sums.some((sum) => within(a, sum)));
  [text, s, unnamed] = [text, s, unnamed].map((said) => without(said, sums));

  const words = (range, taken) => noteFrom(text, range, taken, dates);
  const saysHow = (range) => {
    const names = named.filter((n) => within(n, range));
    const besides = without(s, names.map((n) => paidWith(s, n) ?? n)).slice(range.start, range.end);
    return names.length > 0 && !/:\s*$/.test(besides) && !/[\p{L}\p{N}]/u.test(besides.replace(/[都是也全的了]|(?:^|[^a-z])(?:paid|it|was|all|both|just|also)(?![a-z])/g, " "));
  };
  const records = splitRecords(s, withoutLists(s, amounts), dates, words, isAbout, unnamed, saysHow);
  records.forEach((r, i) => { // "lunch 12 tng coffee 5", "transfer 50 from tng to maybank fee 1"
    const next = records[i + 1];
    for (const n of next && r.end === next.start ? named : []) {
      const between = s.slice(r.end, n.start);
      const isThing = isAbout(s.slice(n.start, n.end)) && !words({ start: n.end, end: next.end }, [next.amount]); // Grab in "lunch 12 grab 15"
      const isLeft = between.trim() || (!isAboutWallet(s, n) && !isThing);
      if (n.start >= r.end && n.end <= next.amount.start && goesWith(between) && isLeft) r.end = next.start = n.end;
    }
  });

  // "lunch 20 yesterday dinner 30 today": there the days come after the amounts.
  const dayAfter = (r) => dates.find((d) => d.start >= r.amount.end && !s.slice(r.amount.end, d.start).trim());
  const areAfter = records.length > 1 && records.every(dayAfter);
  records.forEach((r, i) => {
    const [next, day] = [records[i + 1], dayAfter(r)];
    if (next && day?.start >= r.end && r.end === next.start && (areAfter || dates.some((d) => d !== day && within(d, next)))) r.end = next.start = day.end;
  });

  // Money moved between wallets is neither spending nor income.
  const rest = without(s, [...dates, ...amounts, ...named]);
  let moves = records.map((r) => {
    const only = amounts.filter((a) => within(a, r)).length === 1;
    return wallets.length > 0 && only ? movedBetween(s, r, { named: named.filter((n) => within(n, r)), rest, wallets, isIncome: typeOf(unnamed.slice(r.start, r.end)) === "revenue" }) : null;
  });
  if (moves.some((move) => move?.missing)) return { kind: "unclear", why: "wallet" };
  const theirs = moves.flatMap((move) => move?.theirs ?? []);
  moves = moves.map((move) => (move?.theirs ? null : move));
  const moving = named.filter((n) => records.some((r, i) => moves[i] && within(n, r)));
  const { paid, said, used } = walletsOf(s, records, named.filter((n) => !moving.includes(n) && !theirs.includes(n)), words);
  const names = [...said, ...moving.map((n) => paidWith(s, n) ?? n)];
  const ids = (list) => list.map((w) => w.id);
  const lastUsed = (list) => (list.length > 1 && transactions.find((tx) => ids(list).includes(tx.walletId))?.walletId) || list[0].id;

  // A date counts for the record it stands in and those after it, until the next one. At
  // the very end of the message it counts for all.
  const closing = dates.find((d) => d.start >= amounts.at(-1).end && !s.slice(d.end).replace(EDGES, ""));
  let date = closing && dates.every((d) => d.iso === closing.iso) ? closing.iso : today;
  let listed = null; // "收到 Alice 50，Bob 30"
  const items = records.map((record, i) => {
    date = dates.find((d) => within(d, record))?.iso ?? date;
    const move = moves[i];
    if (move?.from && move.to) {
      const note = move.note ? noteFrom(text, move.note, [record.amount], [...dates, ...named]) : "";
      return { type: "transfer", amount: record.amount.value, dateISO: date, note: note.slice(0, 80).trim(), from: ids(move.from), to: ids(move.to) };
    }
    const noteWithout = (said) => noteFrom(text, record, [record.amount], [...dates.filter((d) => d.iso === date), ...said]);
    let note = noteWithout(names) || noteWithout(names.filter((r) => r.by));
    note = toldTo(note) || note; // "lunch 12, add coffee 5", 用TNG帮我记午餐12
    if (i > 0 && note[0] === "加" && !isAbout(note.slice(0, 2)) && isAbout(note.slice(1))) note = note.slice(1); // 加油50加停车3

    const said = without(s, used.map((n) => ({ ...n, start: s.slice(0, n.start).replace(INTO_IT, "$1").length }))).slice(record.start, record.end); // "lunch 12 salary account" isn't earned
    let type = typeOf(said);
    if (type) listed = /收到|收入[:：]|received/.test(said) && !isAllKnown(note.replace(/收到|收入[:：]?|received/gi, " ")) ? type : null;
    if (move) type = move.from ? "expense" : "revenue"; // taken out, or somebody paid it in
    type ??= (!isAbout(note) && listed) || "expense";
    const category = categoryFor(note, noteWithout([...names, ...used]) || note, type, { categories, transactions, lastCategoryId });
    const own = move ? move.from ?? move.to : paid[i];
    return {
      type, amount: record.amount.value, dateISO: date, note: note.slice(0, 80).trim(), categoryId: category.id, guessed: category.guessed,
      ...(own && { walletId: lastUsed(own) }),
    };
  });
  return { kind: "records", items };
}

// ── Questions ───────────────────────────────────────────────────────────────

const ASKS = /多少|几多|(?:^|[^十好])几(?:块钱?|钱|元|毛钱?)\s*(?:$|[^\u3400-\u9fff\d\s]|[了啊呀呢吗])|how\s?much|how\s?many|(?:^|[^a-z])(?:what (?:did|do|have|has|was|is|were|are)|what'?s|did i|have i|who (?:still )?owes?)(?![a-z])|谁.{0,2}欠|\?|吗\s*$/;
// These ask only in a message without an amount: "这个月支出" does, "停车花费 5" doesn't.
const MAY_ASK = /花了|用了|花费|支出|开销|开支|消费|收入|总|一共|合计|查|看看|什么|(?:^|[^a-z])(?:what|spent|spend|spending|expenses?|total|sum|summary|report|income|earn(?:ed)?|balance|left|remaining|costs?|ow(?:ed?s?|ing)|debts?)(?![a-z])|欠|剩/;
const NO_SUCH_PERIOD = /季度|第[一二三四1-4]季|quarter|(?:^|[^a-z])q[1-4](?![a-z\d])|半年|half[- ]year|周末|weekend|几个?(?:天|周|星期|礼拜|月)|(?:few|couple of) (?:day|week|month)s?/;
const LATELY = new RegExp(`(?:过去|最近|近|前|上|这|(?:last|past|previous|recent)\\s)\\s?${SPAN}`);
const MONTH_IN_WORDS = new RegExp(`(?:(20\\d\\d|今年|去年|前年)年?的?\\s?)?(1[0-2]|0?[1-9]|${HAN_MONTH})\\s?月份?`);
const YEAR_SAID = "20\\d\\d|(?:last|this) year";
const MONTH_BY_NAME = new RegExp(`(?:(${YEAR_SAID})\\s)?(${MONTH_NAME})(?![a-z])(?:,?\\s(${YEAR_SAID}))?`, "g");
// 10月5日到10日, 5-10 oct, oct 5 to 10
const DAYS_OF_MONTH = [
  [/(?:(20\d\d)年)?(1[0-2]|0?[1-9])月(\d{1,2})[日号]?\s?(?:到|至|[-–~])\s?(\d{1,2})[日号]/, (m) => [m[1], numberIn(m[2]), m[3], m[4]]],
  [new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s?(?:to|until|till|[-–~])\\s?(\\d{1,2})(?:st|nd|rd|th)?\\s?(?:of )?(${MONTH_NAME})(?![a-z])(?:\\s(20\\d\\d))?`), (m) => [m[4], monthOfName(m[3]), m[1], m[2]]],
  [new RegExp(`(${MONTH_NAME})\\s(\\d{1,2})(?:st|nd|rd|th)?\\s?(?:to|until|till|[-–~])\\s?(\\d{1,2})(?:st|nd|rd|th)?(?!\\d|\\s?(?:${MONTH_NAME}))(?:,?\\s(20\\d\\d))?`), (m) => [m[4], monthOfName(m[1]), m[2], m[3]]],
];

/**
 * The time a question is about: { unit, from, to, at } with `at` the ranges of the words
 * that say so; this month if it names none. { unknown } for a time that can't be added up,
 * { bad } for a day there isn't.
 */
function findPeriod(words, today) {
  const s = words.replace(/目前(?=\s?[\d一二两三四五六七八九十])/g, "  "); // 目前3月 aren't the last three months (前3月)
  return someDaysOfMonth(s, today) || fromOneToAnother(s, today) || upToNow(s, today);
}

/** 10月5日到10日, "5-10 oct"; or null. */
function someDaysOfMonth(s, today) {
  for (const [re, read] of DAYS_OF_MONTH) {
    const m = re.exec(s);
    if (!m) continue;
    if (/[\d./-]$/.test(s.slice(0, m.index))) continue; // 2026-10-05
    const [year, month, ...days] = read(m);
    const inYear = (y) => days.map((day) => isoDate(y, month, Number(day)));
    let [from, to] = inYear(year || today.slice(0, 4));
    if (!year && from > today) [from, to] = inYear(today.slice(0, 4) - 1); // still to come: last year's
    if (!isRealDate(from) || !isRealDate(to)) return { bad: span(m) };
    if (from > to) [from, to] = [to, from];
    return { unit: "range", from, to, at: [span(m)] };
  }
  return null;
}

/** 8月到10月, "from august to october", 昨天和今天; or null. */
function fromOneToAnother(s, today) {
  for (const m of s.matchAll(/\s*(?:(到|至|[-–~]|(?:to|until|till)(?![a-z]))|和|跟|与|及|[&,、+]|and(?![a-z]))\s*/g)) {
    const [left, next] = [s.slice(0, m.index), m.index + m[0].length];
    if (m[0] === "-" && /20\d\d-\d\d?$/.test(left)) continue; // 2026-10-05
    const years = [/(?:^|\D)(20\d\d)\s?年?$/.exec(left), /^()(20\d\d)\s?年?(?![\d月./-])/.exec(s.slice(next))]; // 2024到2025
    const [a, b] = years.every(Boolean)
      ? [yearOf(years[0][1], [{ start: years[0].index + years[0][0].indexOf("20"), end: m.index }]), yearOf(years[1][2], [{ start: next, end: next + years[1][0].length }])]
      : [onePeriod(left, today), onePeriod(" ".repeat(next) + s.slice(next), today)];
    if (a.at?.at(-1)?.end !== m.index || b.at?.[0]?.start !== next) continue;

    const [, between] = /(?:从|自|(between)|from)?\s*$/.exec(s.slice(0, a.at[0].start));
    const isRange = m[1] || between || /^\s*之间/.test(s.slice(b.at.at(-1).end));
    const at = { start: a.at[0].start, end: b.at.at(-1).end };
    let [from, to] = [a.from, b.to];
    if (a.unit === "month" && b.unit === "month") { // one without a year is in the year of the other
      if (a.dated && !b.dated) to = lastDay(isoDate(from.slice(0, 4) - (to.slice(5) < from.slice(5) ? -1 : 0), Number(to.slice(5, 7)), 1));
      else if (!a.dated && from > to) from = monthFrom(from, -12);
    }
    if (!isRange) { // 上个月和这个月, but not 6月和8月
      if (plusDays(to, 1) !== b.from && plusDays(a.to, 1) !== b.from && plusDays(b.to, 1) !== a.from) return { unknown: s.slice(at.start, at.end) };
      [from, to] = [a.from, b.from].sort()[0] === a.from ? [a.from, b.to] : [b.from, a.to];
    } else if (from > to) {
      const later = isoDate(Number(to.slice(0, 4)) + 1, Number(to.slice(5, 7)), Number(to.slice(8)));
      if (b.loose && from <= today) to = today; // 周一到周五, asked on a Wednesday
      else if (b.unit === "day" && to.slice(0, 4) < from.slice(0, 4) && isRealDate(later) && later > from) to = later; // 10月25日到11月5日, on the 28th
      else [from, to] = [b.from, a.to];
    }
    return { unit: "range", from, to, at: [at] };
  }
  return null;
}

/** The time named, up to now if it says since when: "since august", 从8月到现在. */
function upToNow(s, today) {
  const period = onePeriod(s, today);
  if (!period.at?.length) return period;
  const [start, end] = [period.at[0].start, period.at.at(-1).end];
  const before = /(?:(since|从|自从?)|(before))\s*$/.exec(s.slice(0, start));
  const after = /^\s*(?:((?:到|至)?(?:现在|目前|如今|今)(?:为止)?|以来|开始|起|(?:until|till|up to|to)\s(?:now|date)(?![a-z]))|(以前|之前))/.exec(s.slice(end));
  if (!before && !after) return period;
  const at = { start: before ? before.index : start, end: end + (after?.[0].length ?? 0) };
  if (before?.[2] || after?.[2]) return { unknown: s.slice(at.start, at.end).trim() }; // 8月之前
  return { unit: "range", from: period.from, to: period.from > today ? period.to : today, at: [at] };
}

const yearOf = (y, at) => ({ unit: "year", from: `${y}-01-01`, to: `${y}-12-31`, at });

/** The one time that is named, or this month without `at`. */
function onePeriod(s, today) {
  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const monthOf = (first, at, dated = true) => ({ unit: "month", from: first, to: lastDay(first), at, dated });
  const weekOf = (iso, at) => {
    const from = dateObjToISO(startOfWeek(dateFromISO(iso)));
    return { unit: "range", from, to: plusDays(from, 6), at };
  };
  const back = (m) => ({ 上上: 2, 上: 1, last: 1 })[m[1] || m[2]] || 0;

  let m = new RegExp(AGO).exec(s);
  if (m && spanOf(m).unit !== "day") {
    const { n, unit } = spanOf(m);
    if (unit === "week") return weekOf(plusDays(today, -7 * n), [span(m)]);
    return unit === "month" ? monthOf(monthFrom(today, -n), [span(m)]) : yearOf(year - n, [span(m)]);
  }
  // The last 7 days, 最近三个月, the past week
  const since = (length, at) => ({ unit: "range", from: plusDays(dayBefore(today, length), 1), to: today, at });
  m = LATELY.exec(s) || /past ()(week|month|year)(?![a-z])/.exec(s);
  if (m && m[1] && !spanOf(m).n) return { unknown: m[0] }; // the last 0 days
  if (m) return since(m[1] ? spanOf(m) : { n: 1, unit: m[2] }, [span(m)]);
  m = NO_SUCH_PERIOD.exec(s);
  if (m) return { unknown: m[0] };

  const dates = findDates(s, today, { past: true });
  const bad = dates.find((d) => d.bad);
  if (bad) return { bad };
  if (dates.length) {
    const [{ iso, loose, start, end }] = dates;
    return { unit: "day", from: iso, to: iso, at: [{ start, end }], loose };
  }

  m = /(上上|上|这|本)个?\s?(?:周|星期|礼拜)|(last|this) week(?![a-z])/.exec(s);
  if (m) return weekOf(plusDays(today, -7 * back(m)), [span(m)]);
  m = /(上上|上|这|本|当)个?月|(last|this) month(?![a-z])/.exec(s);
  if (m) return monthOf(monthFrom(today, -back(m)), [span(m)]);

  // 9月, 九月, 2025年9月, 9/2025, 2025-09, September 2025. A month still to come is last year's.
  const named = (y, mon, at) => monthOf(isoDate(y || (mon > month ? year - 1 : year), mon, 1), at, !!y);
  m = MONTH_IN_WORDS.exec(s);
  if (m && !/[\d第十个]/.test(s[m.index - 1] || "")) {
    return named({ 今年: year, 去年: year - 1, 前年: year - 2 }[m[1]] ?? Number(m[1] || 0), numberIn(m[2]), [span(m)]);
  }
  m = /(20\d\d)[-/](1[0-2]|0?[1-9])(?!\d)/.exec(s);
  if (m) return named(Number(m[1]), Number(m[2]), [span(m)]);
  m = /(1[0-2]|0?[1-9])\/(20\d\d)/.exec(s);
  if (m) return named(Number(m[2]), Number(m[1]), [span(m)]);
  for (m of s.matchAll(MONTH_BY_NAME)) {
    const before = s.slice(0, m.index);
    if (/[a-z]$/.test(before)) continue;
    const mon = monthOfName(m[2]);
    const said = m[1] || m[3];
    const y = { "last year": year - 1, "this year": year }[said] ?? Number(said || 0);
    if (!y && mon === 5 && /^ (?:i|we|be|not(?! (?:by|in|with|from|using|including|counting)(?![a-z]))|have)(?![a-z])/.test(s.slice(m.index + m[0].length))) continue; // how much may I spend
    const last = /last $/.test(before); // the one before this month, if it is the same
    const { start, end } = span(m);
    return named(y || (last && mon === month ? year - 1 : 0), mon, [{ start: last ? start - 5 : start, end }]);
  }

  m = /今年|this year(?![a-z])|year[- ]to[- ]date/.exec(s);
  if (m) return yearOf(year, [span(m)]);
  m = /去年|last year(?![a-z])/.exec(s);
  if (m) return yearOf(year - 1, [span(m)]);
  m = /前年/.exec(s);
  if (m) return yearOf(year - 2, [span(m)]);
  m = /(20\d\d)\s?年|(?:from|since|从|自)\s?(20\d\d)(?!\d)/.exec(s);
  if (m) return yearOf(Number(m[1] || m[2]), [{ start: m.index + m[0].indexOf(m[1] || m[2]), end: m.index + m[0].length }]);
  const asked = yearAsked(s);
  if (asked) return yearOf(asked.year, [asked]);
  m = /一直以来|有史以来|all[- ]time(?![a-z])/.exec(s);
  if (m) return { unit: "all", from: "0000-01-01", to: "9999-12-31", at: [span(m)] };
  m = /最近|近来|recently|lately/.exec(s);
  if (m) return since({ n: 30, unit: "day" }, [span(m)]);
  return monthOf(monthFrom(today, 0), []);
}

const INCOME_ASKED = /收入|赚|进账|入账|(?:^|[^a-z])(?:income(?! tax)|earn(?:ed|ings)?|revenue|make(?![ -]?up)|made|(?:get|got|been|was i) paid)(?![a-z])/;
const SPENDING_ASKED = /花|支出|开销|开支|消费|(?:^|[^a-z])(?:spen[dt]|spending|expenses?)(?![a-z])/;
const FILLER_BEFORE = /^(?:[和跟与及从自]|(?:到)?(?:目前|现在)(?:为止)?|截[至止]|已经?|大概|大约|差不多|其实|实际上?|具体|你好|之间|早上|上午|中午|下午|晚上|我们?|在|还(?=$|[花用买吃喝])|花(?=[多几])|多少钱?|几多钱?|到底|究竟|请问|想(?:知道|问|看)|帮我|告诉我|看看|看一下|查询|查一下|查查|查|一共|总共|花了|花费|花在|用在|用了|买了?|吃了?|喝了?|的)/;
const FILLER_AFTER = /(?:(?:到)?(?:目前|现在)(?:为止)?|为止|已经?|大概|大约|差不多|其实|实际上?|具体|左右|东西|[啦咯喔哦嘛]|早上|上午|中午|下午|晚上|多少钱?|几多钱?|几(?:块钱?|钱|元)|花了|花费了?|花掉了?|花|用了|用掉了?|用|支出|开销|开支|消费|收入|赚了?|总共|一共|合计|总计|总|共|了|的|在|上面?|钱|吗|呢|啊|呀|吧|过|都|是|有|也|和|跟|与|及|到底|究竟|什么|还?剩下?|余额|结余|从|我们?)$/;
const FILLER = new Set("hi hey hello ok okay pls plz lah la leh lor already currently right just only exactly about roughly approximately actually overall altogether again list some any everything anything most 's what what's whats which how how's much many did do does have has had i i've i'm we we've my our me the a an is was are were been be to of on in at for from by with and so far until now total sum summary report altogether all money cash rm ringgit between left remaining spend spent spending expense expenses cost costs pay paid pays get got buy bought use used earn earned make made income revenue tell show give check see please can could may you this that it balance eat ate during month months year time times".split(" "));

// The "ah" of "today how much ah" isn't the one of Ah Meng, nor is a "hand cream" cash in hand.
const FILLER_AT_END = /(^|\s)(?:ah|(?:in|on)\shand)(?=\s\s|\s*$)/g;

/** `s` with the words that every question has blanked out: what is left is what it is about. */
function withoutFiller(s) {
  const blank = (word) => " ".repeat(word.length);
  return s.replace(/[^\s\p{L}\p{N}&'-]/gu, blank).replace(FILLER_AT_END, blank).replace(/\S+/g, (word) => {
    let [start, end] = [0, word.length];
    for (let length = -1; length !== end - start;) {
      length = end - start;
      end -= FILLER_AFTER.exec(word.slice(start, end))?.[0].length ?? 0;
      start += FILLER_BEFORE.exec(word.slice(start, end))?.[0].length ?? 0;
    }
    const kept = word.slice(start, end);
    return FILLER.has(kept) ? blank(word) : " ".repeat(start) + kept + " ".repeat(word.length - end);
  }).replace(FILLER_AT_END, blank);
}

function readQuestion(text, s, { today, categories, transactions, wallets, named }) {
  const { unknown, bad, at, ...period } = findPeriod(s, today);
  if (unknown) return { kind: "unclear", why: "period", text: unknown };
  if (bad) return { kind: "unclear", why: "date", text: text.slice(bad.start, bad.end) };
  const asked = named.filter((n) => n.level > 1 || paidWith(s, n));
  const idsOf = (names) => [...new Set(names.flatMap((n) => n.wallets.map((w) => w.id)))];
  const notWith = asked.map((n) => ({ n, start: NOT_WITH.exec(without(s, asked).slice(0, n.start))?.index })).filter(({ start }) => start != null);
  const leftOut = notWith.map(({ n }) => n);
  const [walletIds, notWalletIds] = [idsOf(asked.filter((n) => !leftOut.includes(n))), idsOf(leftOut)];
  const rest = without(s, [...at, ...asked.map((n) => paidWith(s, n) ?? n), ...notWith.map(({ n, start }) => ({ start, end: n.end }))]);
  const income = INCOME_ASKED.test(rest) && !SPENDING_ASKED.test(rest);
  const owed = !asked.length && !income && asksWhatIsOwed(rest);
  if (owed) return { kind: "owed", ...owed, who: asTyped(text, withoutFiller(withoutOwed(rest))) };
  if (wallets.length && !income) {
    const nothingSaid = !withoutFiller(rest.replace(/(^|[^a-z])(?:owed?|(?:right )?now|currently|wallets?)(?![a-z])|钱包|里面?|还|现在|目前|手[上头]/g, "$1 ")).trim();
    const nothingElse = nothingSaid && !at.length;
    const isNow = nothingElse || (nothingSaid && period.unit === "day" && period.from === today);
    if (asksWhatIsLeft(without(s, asked), { named: asked.length > 0, nothingElse, isNow })) {
      const others = wallets.map((w) => w.id).filter((id) => !notWalletIds.includes(id));
      return { kind: "balance", walletIds: notWalletIds.length && !walletIds.length ? others : walletIds };
    }
  }
  const moved = wallets.length > 0 && !income && askedMoves(s, { named: asked, rest: withoutFiller(without(s, [...at, ...asked])), wallets });
  if (moved) return { kind: "moved", period, from: moved.from?.map((w) => w.id), to: moved.to?.map((w) => w.id) };
  return aboutRecords(text, rest, { categories, transactions }, { kind: "question", period, income, about: null, ...(walletIds.length && { walletIds }), ...(notWalletIds.length && { notWalletIds }) });
}

/** "total from 1 to 4 may", "expenses in 2027-11": whether the only numbers are those of the time asked about. */
function asksAboutDays(text, s, context) {
  if (!MAY_ASK.test(s)) return false;
  const { at, unit } = findPeriod(s, context.today);
  if (!at?.length || readRecords(text, without(s, at), context).why !== "amount") return false;
  if (/\d\D+\d/.test(s.slice(at[0].start, at.at(-1).end))) return true;
  // "5 oct spending", "oct 5 food expenses", but "lunch cost 5 oct" says what the 5 was for
  const rest = withoutFiller(without(s, [...at, ...context.named.map((n) => paidWith(s, n) ?? n)]));
  const name = categoryNamedIn(rest, context.categories);
  return unit === "day" && !/[\p{L}\p{N}]/u.test(name ? without(rest, [{ start: name.at, end: name.at + name.length }]) : rest);
}

/** What is left of `words` with the rest blanked out, the way it was typed in `text`. */
const asTyped = (text, words) => words.replace(/\S+/g, (word, start) => text.slice(start, start + word.length)).trim().replace(/\s+/g, " ");

/** Whether the note, the tags or the category's name of a record say `word` (`thing`: all the words for it). */
function mentions(tx, { word, thing }, nameOf = () => "") {
  const text = normalize([tx.note, ...(Array.isArray(tx.tags) ? tx.tags : []), nameOf(tx)].filter(Boolean).join(" | "));
  if (!thing) return normalize(word).split(" ").every((part) => findWord(text, part, { anywhere: true }));
  // 奶茶 isn't 茶, so not only whether one of the words is there
  return thing.some((w) => findWord(text, w)) && knownWords(text).some((w) => w.thing === thing);
}

/** What `rest` of a question is about: a category, or what the notes say. Null for everything. */
function aboutOne(text, rest, { categories, transactions }) {
  const subject = withoutFiller(rest);
  const inCategory = (category) => ({ categoryIds: [category.id], name: category.name });
  const searching = (word, thing, category) => ({ word, thing, categoryIds: category ? [category.id] : [], name: category?.name ?? null });
  const typed = (w) => text.slice(w.at, w.at + w.length);
  const phraseIn = (words) => words.trim().replace(/\s+/g, " ");

  const things = (words) => words.filter((w) => w.level > 1 && !INCOME_ASKED.test(w.word));
  const inName = categoryNamedIn(rest, categories) || categoryNamedIn(subject, categories);
  // "收入" asks for all of it, even with a category of that name.
  if (inName && !INCOME_ASKED.test(inName.category.name.toLowerCase())) {
    // "phone bill", "electricity bill" and "birthday food" say more than the names of Bills and Food.
    const [from, to] = [inName.at, inName.at + inName.length];
    const known = things(knownWords(rest));
    const more = known.find((w) => w.at <= from && w.at + w.length >= to && w.length > inName.length)
      || known.find((w) => (w.at + w.length <= from || w.at >= to) && !isCategoryName(w) && categoryOfGroup(categories, w.group) === inName.category);
    if (more) return searching(typed(more), more.thing, inName.category);
    const phrase = phraseIn(subject);
    if (phrase.length > inName.length && transactions.some((tx) => normalize(String(tx.note || "")).includes(phrase))) return searching(phrase, null, inName.category);
    // "food with ali": the records for food that mention Ali, if there are any
    const others = phraseIn(without(subject, [{ start: from, end: to }]));
    const inside = { ...searching(others, null, inName.category), inside: true };
    const isSaid = (others.length > 2 || HAN.test(others)) && transactions.some((tx) => tx.categoryId === inName.category.id && mentions(tx, inside));
    return isSaid ? inside : inCategory(inName.category);
  }

  let words = things(knownWords(rest));
  if (!words.length) words = things(knownWords(subject)); // 买药花了多少: 药 ends the phrase only here
  if (words.length) {
    const main = mainWord(words);
    // 加油 is in the category "Petrol", if there is one; a whole kind (交通) in the one for it.
    const own = main.thing.map((word) => ({ word, hit: categoryNamedIn(word, categories) })).find(({ word, hit }) => hit?.length === word.length);
    const kind = categoryAbout(words, categories);
    if (own || (kind && isCategoryName(main))) return inCategory(own?.hit.category || kind);
    return searching(typed(main), main.thing, kind);
  }
  if (subject.trim()) return searching(asTyped(text, subject), null, null);
  const verb = categoryAbout(knownWords(rest).filter((w) => w.level === 1), categories); // 这个月吃了多少
  return verb ? inCategory(verb) : null;
}

/** The same for several things: "parking and toll", "petrol and food" are { any: [about, …], name }. */
function aboutAll(text, rest, context) {
  const cuts = [...rest.matchAll(/\s(?:and|&|n|plus)\s|[&,，、+和跟与及]|加(?![油班])/g)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
  const parts = [...cuts, { start: rest.length }].map((cut, i) => ({ start: cuts[i - 1]?.end ?? 0, end: cut.start }));
  const each = parts.map((part) => aboutOne(text, without(rest, [{ start: 0, end: part.start }, { start: part.end, end: rest.length }]), context)).filter(Boolean);
  const different = each.filter((a, i) => each.findIndex((b) => JSON.stringify(b) === JSON.stringify(a)) === i);
  if (different.length < 2 || !different.every((about) => about.thing || !about.word)) return aboutOne(text, rest, context);
  const name = different.map((about) => about.word || about.name).join(" + ");
  return different.some((about) => about.word) ? { any: different, name } : { categoryIds: different.flatMap((about) => about.categoryIds), name };
}

// "without rent", 除了房租, 不算房租
const LEAVING_OUT = /(?:^|[^a-z])(?:without|exclud(?:es?|ing)|except(?:\sfor)?|other\sthan|apart\sfrom|aside\sfrom|besides|not\s(?:counting|including|on|for)|(?:but|and)\snot|minus)(?![a-z])|除[了去掉开]|除(?=[^\s夕草湿虫]{1,8}外)|不(?:算|包括|包含|含|计)|没算|扣[除掉]|撇开|去掉|减[去掉]/;
const NOT_WITH = new RegExp(`(?:${LEAVING_OUT.source}|(?:^|[^a-z])not(?![a-z])|不是?(?=用)|不(?=从)|非)(?:\\s|[,，、&和跟或用从以]|(?:and|or|by|in|with|from|using|the|my)(?![a-z]))*$`);
const MINUS = /minus|扣|减/; // "salary minus rent" asks for the two together
// Where that ends, if the question goes on: "without rent, how much…", 除了房租我还花了…
const GOES_ON = /[,，]|(?:以外|之外|外)(?=\s|[,，]|$)|(?:^|\s)(?:how|what|did|do|i|we|my|the|this|total|spen[dt]|is|was)(?=\s|$)|一共|总共|我|还(?!钱|款|债|贷)|花(?!生|菜|茶|店|呗)|多少|几多/;
const THE_REST = /其[他它余]的?|别的|(?:^|[^a-z])(?:else|(?:the\s)?(?:rest|others?))(?![a-z])/g;

/** The `question` with the records it is `about` (null: all), and those it leaves out. */
function aboutRecords(text, rest, context, question) {
  const but = LEAVING_OUT.exec(rest);
  if (!but) return { ...question, about: aboutAll(text, rest, context) };
  const [start, end] = [but.index, but.index + but[0].length];
  const from = end + /^\s*(?:(?:for|the|my|our|all|any)\s|我们?的?)*\s*/.exec(rest.slice(end))[0].length;
  const on = GOES_ON.exec(rest.slice(from));
  const to = on ? from + on.index : rest.length;
  const after = on ? to + (/^(?:以外|之外|外)/.exec(on[0])?.[0].length ?? 0) : to;
  const blank = (word) => " ".repeat(word.length);
  const others = without(rest, [{ start, end: after }]).replace(THE_REST, blank);
  const about = aboutAll(text, others, context);
  if (about && MINUS.test(but[0])) return { ...question, about: aboutAll(text, `${rest.slice(0, start)},${blank(rest.slice(start + 1, end))}${rest.slice(end)}`, context) };
  const leftOut = aboutAll(text, without(rest, [{ start: 0, end: from }, { start: to, end: rest.length }]), context);
  return { ...question, about, ...(leftOut && { without: leftOut }) };
}

/**
 * Adds up what a question asks for: { expense, revenue, net, count, by }. `by`: "all",
 * "category" (with its `name`) or "words" (with the `word` the notes were searched for, the
 * `name` of the category if only that was searched, and `all`, the same sums for everything
 * in that time). When no note has the word, the answer is the whole category it belongs to,
 * with the word as `unsaid`. `leftOut`: the name of what doesn't count, if the question says
 * so. `unknown`: the words no note has, of several.
 */
export function answerQuestion({ period, income, about, without: butNot, walletIds, notWalletIds }, { transactions, nameOf = (tx) => tx.categoryName || "" }) {
  const inPeriod = transactions.filter((tx) =>
    period.from <= tx.dateISO && tx.dateISO <= period.to && (!income || tx.type === "revenue")
    && (!walletIds || walletIds.includes(tx.walletId)) && !notWalletIds?.includes(tx.walletId));
  const inCategory = ({ categoryIds }) => inPeriod.filter((tx) => categoryIds.includes(tx.categoryId));
  const matching = (one) => {
    if (!one.word) return inCategory(one);
    return (one.inside ? inCategory(one) : inPeriod).filter((tx) => mentions(tx, one, nameOf));
  };

  const except = butNot ? (butNot.any ?? [butNot]).map((one) => ({ one, list: matching(one) })) : [];
  const sum = (list) => {
    const counted = list.filter((tx) => !except.some((e) => e.list.includes(tx)));
    const of = (type) => roundMoney(counted.reduce((total, tx) => total + (tx.type === type ? tx.amount : 0), 0));
    const [expense, revenue] = [of("expense"), of("revenue")];
    return { expense, revenue, net: roundMoney(revenue - expense), count: counted.length };
  };
  const unheard = (list) => list.filter(({ one, list: found }) => one.word && !found.length).map(({ one }) => one.word);
  const more = butNot ? { leftOut: butNot.word || butNot.name, unknown: unheard(except) } : {};

  if (!about) return { ...sum(inPeriod), by: "all", ...more };
  const each = (about.any ?? [about]).map((one) => ({ one, list: matching(one) }));
  const found = inPeriod.filter((tx) => each.some(({ list }) => list.includes(tx)));
  const names = [...new Set(each.map(({ one }) => one.name).filter(Boolean))].join(" + ");
  if (!found.length && names && each.every(({ one }) => one.word)) {
    const whole = each.flatMap(({ one }) => inCategory(one));
    return { ...sum(inPeriod.filter((tx) => whole.includes(tx))), by: "category", name: names, unsaid: each.map(({ one }) => one.word).join(" + "), ...more };
  }
  if (about.word) return { ...sum(found), by: "words", word: about.word, ...(about.inside && { name: about.name }), all: sum(inPeriod), ...more };
  return { ...sum(found), by: "category", name: about.name, ...more, ...(about.any && { unknown: [...(more.unknown ?? []), ...unheard(each)] }) };
}

/**
 * Reads a chat message. `today` is a date (YYYY-MM-DD), `transactions` the records there
 * are, newest first, and `wallets` the user's. Returns one of:
 * - { kind: "records", items: [{ type, amount, dateISO, note, categoryId, guessed, walletId }] }
 *   (`guessed`: nothing in the message says which category; null when there are none.
 *   `walletId` only if a wallet is named). Money moved between two wallets is an item, too:
 *   { type: "transfer", amount, dateISO, note, from, to }, with the ids of the wallets it can
 *   be at each end, the likeliest first
 * - { kind: "question", period: { unit, from, to }, income, about, without, walletIds,
 *   notWalletIds }, for answerQuestion (`walletIds` only if it is about certain wallets;
 *   `without` and `notWalletIds` only if something is to be left out)
 * - { kind: "balance", walletIds }: how much is left in them, or in all if there are none
 * - { kind: "moved", period, from, to }: how much was moved between these wallets, given by
 *   their ids; either is undefined if any will do
 * - { kind: "owed", toMe, who }: what is still owed, by the user or `toMe`; `who` is whom the
 *   question names, or ""
 * - { kind: "unclear", why: "amount" | "date" | "period" | "wallet", text }: nothing to do.
 *   "wallet": money was moved, but there is none it could come from
 */
export function parseMessage(message, about) {
  const said = String(message ?? "").trim().slice(0, 1000);
  const told = toldTo(said);
  const done = told && read(told, about);
  return done && done.why !== "amount" ? done : read(said, about);
}

function read(said, { today, categories = [], transactions = [], wallets = [], lastCategoryId = null }) {
  const text = withoutListNumbers(said);
  const s = normalize(text);
  const own = asSearched(wallets, (name) => normalize(name).trim());
  const context = { today, categories, transactions, lastCategoryId, wallets: own, named: walletsIn(withoutPaidIn(s), own) };
  if (ASKS.test(s) || asksAboutDays(text, s, context)) return readQuestion(text, s, context);
  const found = readRecords(text, s, context);
  if (found.why !== "amount") return found;
  const period = findPeriod(s, today);
  const asks = MAY_ASK.test(s) || period.unknown || (period.at?.length && period.unit !== "day")
    || (own.length && (/余额|结余|剩|钱包|wallet/.test(s) || (context.named.length && !without(s, context.named).replace(EDGES, "")))); // "tng"
  return asks ? readQuestion(text, s, context) : found;
}
