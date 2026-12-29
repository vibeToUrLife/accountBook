// The words the assistant knows: what people buy or are paid for, in Chinese, English and
// the mix spoken in Malaysia, and which kind of category each belongs to.

// Food bought at a market: groceries, or food for who has no category for those.
const FRESH = [
  "vegetable, 蔬菜, 青菜, 菜",
  "fruit, 水果",
  "apple, 苹果",
  "banana, pisang, 香蕉",
  "durian, 榴莲",
  "meat, 猪肉, 鸡肉, 牛肉, 肉",
  "egg, 鸡蛋",
  "milk, 牛奶, 鲜奶",
  "sauce, sambal, 辣椒酱, 老干妈",
];

const list = (text) => text.split(",").map((word) => word.trim()).filter(Boolean);

/**
 * One kind of category each. `names`: what a category for it may be called. `things`: one
 * line per thing, with the words that mean the same. `meals` are things too, made up of
 * others. `places` say less than a thing does ("hospital parking" is parking), and `verbs`
 * least. A word may be in two: the first there is a category for counts (买菜: groceries,
 * else food).
 */
const GROUPS = {
  groceries: {
    names: "grocery, daily, household, 日常, 日用, 日用品, 杂货, 买菜, 生活用品, 生活",
    things: [
      ...FRESH,
      "cooking oil, 食油, 食用油, 酱油",
      "tissue, 纸巾, 厕纸, 卫生纸",
      "detergent, 洗衣粉, 洗衣液, 洗洁精",
      "toothpaste, 牙膏, 牙刷",
      "shampoo, 洗发水, 沐浴露",
      "laundry, dobi, 洗衣, 干洗",
    ],
    places: "supermarket, 超市, market, pasar, 巴刹, 菜市场, 菜市, aeon, lotus, 莲花, tesco, giant, mydin, speedmart, econsave, jaya grocer, village grocer, 便利店, 7 eleven, kk mart, kk super mart, family mart, hero market, nsk, cold storage, lulu, eco shop",
    verbs: "",
  },
  food: {
    names: "food, meal, dining, eating out, restaurant, f&b, makan, 餐饮, 饮食, 吃饭, 伙食, 食物, 食品, 美食, 三餐, 吃喝, 外食, 餐费, 饭钱",
    meals: [
      "breakfast, 早餐, 早饭, 早点",
      "lunch, 午餐, 午饭, 中餐, 中饭",
      "dinner, 晚餐, 晚饭",
      "supper, 宵夜, 夜宵, 消夜",
      "brunch, 早午餐",
      "tea time, 下午茶",
      "takeaway, takeout, tapau, 外卖, 打包",
      "kfc, 肯德基",
      "mcd, mcdonald, 麦当劳",
      "starbucks, 星巴克",
    ],
    things: [
      "coffee, kopi, zus, 咖啡",
      "milk tea, bubble tea, boba, tealive, chagee, 奶茶",
      "tea, teh, 茶",
      "drink, beverage, 饮料",
      "snack, 零食, 小吃",
      "dim sum, 点心",
      "grab food, food panda",
      "chicken rice, nasi ayam, 鸡饭",
      "nasi lemak, 椰浆饭",
      "nasi goreng, fried rice, 炒饭",
      "nasi, rice, 饭",
      "noodle, mee, laksa, 面",
      "米粉, 河粉, 粿条, kuey teow, 粉",
      "pasta, spaghetti, 意大利面, 意面",
      "ramen, udon, 拉面, 乌冬",
      "curry, kari, 咖喱",
      "steak, 牛排, 牛扒",
      "taco, burrito, kebab, shawarma",
      "tofu, tauhu, 豆腐, 豆花",
      "bread, roti, bakery, 面包",
      "cake, 蛋糕",
      "burger, 汉堡",
      "pizza, 披萨",
      "sushi, 寿司",
      "hotpot, hot pot, steamboat, 火锅",
      "bento, 便当, 盒饭",
      "bbq, 烧烤",
      "dessert, 甜品, 糖水",
      "ice cream, 冰淇淋, 雪糕",
      "bun, pau, 包子, 馒头",
      "dumpling, 饺子, 云吞",
      "porridge, 粥",
      "soup, 汤",
      "chicken, 炸鸡, 鸡排, 鸡",
      "seafood, 海鲜",
      "fish, 鱼",
      "satay, 沙爹",
      "bak kut teh, 肉骨茶",
      "sandwich, 三明治",
      "biscuit, cookie, 饼干",
      "chocolate, 巧克力",
      "mooncake, 月饼",
      "kuih, 糕点",
      "juice, 果汁",
      "beer, wine, 啤酒, 酒",
      "fries, 薯条",
      "套餐, 快餐, 餐",
      "买菜",
      ...FRESH,
    ],
    places: "餐厅, 餐馆, 饭店, cafe, kopitiam, 茶餐室, 食堂, canteen, mamak, restoran, bistro, food court, medan selera, kedai makan, warung, old town, secret recipe, subway, domino, marrybrown, nando, kenny rogers, a&w, baskin robbins, dunkin, gong cha, mixue, luckin, llaollao, haidilao, kyochon, papparich, shopee food",
    verbs: "eat, ate, 吃, 喝",
  },
  transport: {
    names: "transport, transportation, transit, commute, car, vehicle, 交通, 车, 车子, 汽车, 车费, 出行, 通勤, 用车",
    things: [
      "petrol, fuel, gas, gasoline, diesel, 加油, 加了油, 打油, 打了油, 入油, 汽油, 油费, 油钱",
      "grab",
      "taxi, teksi, cab, 的士, 德士, 出租车, 打车",
      "parking, 停车, 泊车",
      "toll, 过路费",
      "touch n go, touch 'n go, tng",
      "bus, 巴士, 公交, 公车",
      "train, ktm, 火车",
      "mrt, lrt, monorail, 地铁, 捷运, 轻轨",
      "car wash, 洗车",
      "car service, car repair, tyre, 修车, 轮胎",
      "road tax, 路税",
      "uber",
      "买车",
    ],
    places: "petrol station, petronas, petron, caltex, shell, 油站, 加油站, 车站, bhp, bhpetrol, setel, rapid kl, prasarana, klia ekspres, plus malaysia, plusmiles, indrive, easybook, redbus, gocar, socar",
    verbs: "",
  },
  shopping: {
    names: "shopping, shop, 购物, 网购, 买东西, 服饰",
    things: [
      "shopee, 虾皮",
      "lazada",
      "taobao, 淘宝",
      "amazon, 亚马逊",
      "apple store, 苹果店", // no fruit
      "clothes, clothing, shirt, dress, pants, 衣服, 裤子, 裙子",
      "shoe, 鞋, 鞋子",
      "bag, 包包, 手提包",
      "furniture, 家具, 茶几, 沙发, 桌子, 书桌, 椅子",
      "rice cooker, 电饭锅, 电饭煲",
      "handphone, 手机",
      "toy, 玩具, 玩偶",
      "glasses, spectacles, 眼镜",
      "umbrella, 雨伞",
      "earphones, headphones, earbuds, 耳机",
      "charger, power bank, 充电线, 充电器, 充电宝",
      "courier, postage, shipping, 快递, 邮费, 运费",
      "laptop, computer, 电脑",
      "tv, television, 电视",
    ],
    places: "mall, 商场, 百货, 百货公司, zalora, shein, temu.com, tiktok shop, aliexpress, carousell, uniqlo, padini, cotton on, mr diy, ikea, daiso, decathlon, parkson, sogo, isetan, harvey norman, senheng",
    verbs: "buy, bought, 买",
  },
  entertainment: {
    names: "entertainment, fun, leisure, hobby, 娱乐, 休闲, 玩乐, 兴趣",
    things: [
      "movie, cinema, gsc, tgv, 电影",
      "game, steam, 游戏",
      "karaoke, ktv, 唱k, 唱歌",
      "concert, 演唱会",
      "entrance ticket, 门票, 入场券",
    ],
    places: "bar, pub, club, 酒吧, 夜店",
    verbs: "",
  },
  bills: {
    names: "bill, utility, subscription, 账单, 水电, 水电费, 缴费, 订阅, 月费",
    things: [
      "electricity, electric bill, tnb, 电费",
      "water bill, air selangor, syabas, 水费",
      "internet, wifi, unifi, 网费, 宽带",
      "phone bill, maxis, celcom, digi, hotlink, u mobile, 电话费, 话费, 手机费",
      "astro",
      "top up, reload, 充值",
      "netflix",
      "spotify",
      "youtube",
      "icloud",
      "subscription, 订阅",
    ],
    places: "tenaga nasional, indah water, celcomdigi, time dotcom, time internet, tune talk, jompay, apple.com, google one, google storage, microsoft, openai, chatgpt, canva, adobe, hotstar, disney plus, iqiyi, viu",
    verbs: "phone",
  },
  housing: {
    names: "rent, rental, housing, house, mortgage, 房租, 租金, 住房, 房贷, 房子, 居住",
    things: [
      "rent, rental, 房租, 租金, 交租",
      "mortgage, house loan, housing loan, 房贷, 供房",
      "maintenance fee, 管理费",
      "买房, 房子",
    ],
    places: "",
    verbs: "",
  },
  loan: {
    names: "loan, debt, installment, 贷款, 还贷, 车贷, 房贷, 分期",
    things: [
      "car loan, 车贷, 供车",
      "loan, 贷款",
      "installment, 分期",
    ],
    places: "ptptn, hire purchase",
    verbs: "",
  },
  health: {
    names: "health, healthcare, medical, medicine, 医疗, 医药, 医药费, 健康, 看病, 保健",
    things: [
      "doctor, 看医生, 医生, 看病",
      "medicine, 药",
      "dentist, dental, 牙医, 看牙, 牙",
      "medical checkup, checkup, 体检, 检查身体, 身体检查",
      "vitamin, supplement, 维他命, 保健品",
      "gym, fitness, yoga, 健身, 瑜伽",
    ],
    places: "hospital, 医院, clinic, klinik, 诊所, pharmacy, farmasi, 药房, 药店, watsons, guardian, alpro, optical, optometrist, owndays",
    verbs: "",
  },
  education: {
    names: "education, school, study, learning, 教育, 学习, 学费, 读书, 学业",
    things: [
      "tuition, 补习",
      "school fee, 学费",
      "book, textbook, 书, 课本",
      "course, 课程, 课",
      "stationery, 文具",
      "exam, 考试",
    ],
    places: "school, 学校, kindergarten, 幼儿园, university, college, 大学, kumon, udemy, coursera, bookstore, bookshop",
    verbs: "class",
  },
  travel: {
    names: "travel, trip, holiday, vacation, 旅行, 旅游, 出游",
    things: [
      "flight, air ticket, airasia, 机票",
      "hotel, airbnb, agoda, 酒店, 住宿, 民宿",
      "tour, 旅行团",
    ],
    places: "airport, 机场, malaysia airlines, batik air, firefly, trip.com, booking.com, klook, traveloka, expedia",
    verbs: "",
  },
  insurance: {
    names: "insurance, takaful, 保险",
    things: ["insurance, takaful, 保险, 保费"],
    places: "prudential, great eastern, allianz, aia, etiqa, zurich, tokio marine, generali, manulife",
    verbs: "",
  },
  tax: {
    names: "tax, 税, 税务",
    things: ["income tax, 所得税", "tax, cukai, 税"],
    places: "lhdn, hasil dalam negeri",
    verbs: "",
  },
  beauty: {
    names: "beauty, grooming, 美容, 美发, 护肤, 打扮",
    things: [
      "haircut, salon, barber, 剪发, 理发, 剪头发, 洗头",
      "skincare, cosmetic, make up, 护肤品, 化妆品, 面膜",
      "manicure, 美甲",
      "hair perm, 烫发, 染发",
    ],
    places: "",
    verbs: "",
  },
  family: {
    names: "family, parents, kids, baby, 家庭, 家用, 父母, 孩子, 小孩, 宝宝",
    things: [
      "parents, 父母, 爸妈, 家用",
      "mum, mom, 妈妈, 老妈, 我妈, 妈",
      "dad, 爸爸, 老爸, 我爸, 爸",
      "milk powder, 奶粉",
      "diaper, 尿片, 尿布",
      "babysitter, nursery, 保姆, 托儿",
    ],
    places: "",
    verbs: "",
  },
  pets: {
    names: "pet, 宠物",
    things: ["pet food, cat food, dog food, 猫粮, 狗粮", "vet, 兽医", "猫砂"],
    places: "",
    verbs: "",
  },
  gifts: {
    names: "gift, 礼物, 人情, 送礼, 红包",
    things: ["gift, present, 礼物", "ang pao, angpow, ang pow, 红包", "donation, derma, sedekah, zakat, 捐款"],
    places: "",
    verbs: "",
  },
  income: {
    names: "salary, income, wage, paycheck, 工资, 薪水, 薪资, 薪金, 收入, 月薪",
    things: [
      "salary, wage, paycheck, payroll, gaji, 工资, 薪水, 薪资, 薪金, 月薪, 出粮",
      "bonus, 奖金, 花红",
      "dividend, 股息, 分红",
      "commission, 佣金",
      "freelance, part time, side job, 兼职, 副业",
      "interest, hibah, 利息",
      "pension, 退休金, 养老金",
    ],
    places: "",
    verbs: "",
  },
};

const LEVELS = { things: 3, names: 3, places: 2, verbs: 1 };

// Every word, longest first: { word, group, level, thing, meal } where `thing` lists the
// words that mean the same. A word that names both a category and a place ("school") says
// as much as the place does.
const WORDS = [];
// The names categories go by: { word, group }, longest first.
const CATEGORY_NAMES = [];

for (const [group, { names, meals = [], things, places, verbs }] of Object.entries(GROUPS)) {
  const seen = new Set();
  const add = (level, words, thing = null, meal = false) => {
    for (const word of words) {
      if (seen.has(word)) continue;
      seen.add(word);
      WORDS.push({ word, group, level: LEVELS[level], thing: thing || [word], meal });
    }
  };
  for (const line of [...meals, ...things]) add("things", list(line), list(line), meals.includes(line));
  add("places", list(places));
  add("verbs", list(verbs));
  add("names", list(names));
  for (const word of list(names)) CATEGORY_NAMES.push({ word, group });
}
const longestFirst = (a, b) => b.word.length - a.word.length;
WORDS.sort(longestFirst);
CATEGORY_NAMES.sort(longestFirst);

// ── Finding them in a text ──────────────────────────────────────────────────

export const HAN = /[\u3400-\u9fff]/;
const LETTER = "a-z\\u00c0-\\u024f";
const patterns = new Map();

// Whole words only, singular or plural, "part-time" like "part time".
function latinPattern(word) {
  let re = patterns.get(word);
  if (re) return re;
  const escaped = word.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&").replace(/ /g, "[\\s-]?");
  let ending = "(?:e?s)?";
  let stem = escaped;
  if (/[^aeiou]y$/.test(word)) { stem = escaped.slice(0, -1); ending = "(?:y|ies)"; }
  else if (/ies$/.test(word)) { stem = escaped.slice(0, -3); ending = "(?:y|ies?)"; }
  else if (/(?:x|ch|sh|ss)es$/.test(word)) stem = escaped.slice(0, -2);
  else if (/[^su]s$/.test(word) && word.length > 3) stem = escaped.slice(0, -1);
  re = new RegExp(`(^|[^${LETTER}])${stem}${ending}(?![${LETTER}])`);
  patterns.set(word, re);
  return re;
}

/**
 * Where `word` is in `text` (both in lower case) as { at, length }, or null. A Latin word
 * counts only whole: there is no "tax" in "taxi". A Chinese one counts anywhere, a single
 * character only where a phrase ends: 面 is food in 板面, but not in 面膜. (`anywhere`:
 * for verbs, 吃 in 吃鸡.)
 */
export function findWord(text, word, { anywhere = false } = {}) {
  if (HAN.test(word)) {
    let at = text.indexOf(word);
    while (at >= 0 && word.length === 1 && !anywhere && HAN.test(text[at + 1] || "")) at = text.indexOf(word, at + 1);
    return at < 0 ? null : { at, length: word.length };
  }
  const m = latinPattern(word).exec(text);
  return m && { at: m.index + m[1].length, length: m[0].length - m[1].length };
}

/**
 * The known words in `text` (lower case), without those inside a longer one (面包 isn't
 * 面): [{ at, length, word, group, level, thing }].
 */
export function knownWords(text) {
  const found = [];
  for (const entry of WORDS) {
    const hit = findWord(text, entry.word, { anywhere: entry.level === 1 });
    if (!hit) continue;
    const end = hit.at + hit.length;
    // The same word can belong to several groups (红包: a gift, or income).
    if (found.some((f) => f.at <= hit.at && f.at + f.length >= end && f.length > hit.length)) continue;
    found.push({ ...entry, ...hit });
  }
  return found;
}

/** What a text is about: the word that says most, the longest of those, else the first. */
export function mainWord(words) {
  return words.reduce((best, w) => {
    if (!best) return w;
    return (w.level - best.level || w.length - best.length || best.at - w.at) > 0 ? w : best;
  }, null);
}

// Which kinds a category's name stands for, best first: "Food & Drinks" → food. Each part
// of a name counts for what it ends with: a "Car Loan" is a loan, not transport.
function groupsOfName(name) {
  const found = new Map(); // group → how well it fits
  for (const part of name.toLowerCase().split(/\s*(?:[/&,，、+|·()（）]|\s-\s|\band\b|和|与|及)\s*/)) {
    if (!part) continue;
    let last = null;
    const consider = (hit, group, fit) => {
      if (!hit) return;
      const end = hit.at + hit.length;
      const pets = group === "pets"; // pet food isn't food
      if (!last || pets > last.pets || (pets === last.pets && (end > last.end || (end === last.end && hit.length > last.length)))) {
        last = { group, end, length: hit.length, pets, fit: hit.length === part.length ? fit + 1 : fit };
      }
    };
    for (const { word, group } of CATEGORY_NAMES) consider(findWord(part, word), group, 2);
    if (!last) for (const w of WORDS) consider(findWord(part, w.word, { anywhere: w.level === 1 }), w.group, 1);
    if (last && (found.get(last.group) || 0) < last.fit) found.set(last.group, last.fit);
  }
  return found;
}

const nameGroups = new Map();
function fitOf(name, group) {
  if (!nameGroups.has(name)) nameGroups.set(name, groupsOfName(name));
  return nameGroups.get(name).get(group) || 0;
}

/** Whether a known word is what a whole category may be called: 交通 is, 加油 isn't. */
export function isCategoryName({ word, group }) {
  return CATEGORY_NAMES.some((name) => name.word === word && name.group === group);
}

/** The category that stands for a group, or null. */
export function categoryOfGroup(categories, group) {
  let best = null;
  let bestFit = 0;
  for (const c of categories) {
    const fit = fitOf(String(c.name || ""), group);
    if (fit > bestFit) { best = c; bestFit = fit; }
  }
  return best;
}

/** The category for what `words` are about: for the word that says most, else the next that says as much. */
export function categoryAbout(words, categories) {
  const level = Math.max(0, ...words.map((w) => w.level));
  for (let left = words.filter((w) => w.level === level); left.length;) {
    const main = mainWord(left);
    const category = categoryOfGroup(categories, main.group);
    if (category) return category;
    left = left.filter((w) => w !== main);
  }
  return null;
}

/** The category whose own name is in `text` (lower case): the longest such name, or null. */
export function categoryNamedIn(text, categories) {
  let best = null;
  for (const category of categories) {
    const name = String(category.name || "").trim().toLowerCase();
    // "🐱 Cats" is named by "cats", "Food / 餐饮" by either half.
    for (const part of new Set([name, ...name.split(/\s*(?:[/&|]|[^\p{L}\p{N}\s'+.-])\s*/u)])) {
      if (!part || (part.length < 2 && !HAN.test(part))) continue;
      const hit = findWord(text, part);
      if (hit && (!best || hit.length > best.length)) best = { category, ...hit };
    }
  }
  return best;
}
