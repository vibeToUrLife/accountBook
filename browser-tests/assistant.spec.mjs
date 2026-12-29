// The assistant's chat: what it saves and answers, and voice input with a stand-in for
// the browser's speech recognition. How messages are read: tests/assistant.test.mjs.
import { appTests, docs, pick, settle, U, ts, cat } from "./lib.mjs";

const app = appTests();
const RM = [U + "settings/preferences", { currencySymbol: "RM" }];
const CATEGORIES = [cat("food", "餐饮"), cat("car", "交通"), cat("pay", "工资")];
const tx = (id, catId, amount, dateISO, note = "", type = "expense") =>
  [U + "transactions/" + id, { categoryId: catId, categoryName: "", type, amount, note, dateISO, createdAt: ts(dateISO + "T03:00:00Z") }];

const records = async (page) => Object.values(await docs(page, U + "transactions/"));
const open = async (page) => { await page.click("#assistantBtn"); await settle(page, 350); };
const say = async (page, text) => { await page.fill("#assistantInput", text); await page.click("#assistantSendBtn"); await settle(page, 200); };
const reply = (page) => page.evaluate(() => [...document.querySelectorAll("#assistantChat .chat-bot")].at(-1)?.innerText.replace(/\s+/g, " ").trim() ?? "");
const bubbles = (page) => page.evaluate(() => document.querySelectorAll("#assistantChat .chat-bubble").length);
const box = (page) => page.inputValue("#assistantInput");

app("a message is recorded, shown as it was saved, and can be edited or undone from the chat", { seed: [RM, ...CATEGORIES] }, async (page, check) => {
  await open(page);
  await say(page, "spent 50 on fuel");
  const [fuel] = await records(page);
  check("the example in the box is saved", fuel?.amount === 50 && fuel.type === "expense" && fuel.categoryId === "car" && fuel.note === "fuel", JSON.stringify(fuel));
  check("the reply says what was saved", (await reply(page)) === "Expense recorded! 交通 · RM50.00 · 2026-10-31 · fuel Edit", await reply(page));
  check("the box is empty again", (await box(page)) === "");

  await page.click(".chat-record button"); await settle(page, 300);
  check("Edit opens that record", (await page.inputValue("#editTxNote")) === "fuel");
  await page.fill("#editTxNote", "Shell"); await pick(page, "#editTxType", "revenue");
  await page.click("#editTxSaveBtn"); await settle(page, 300);
  check("the chat shows the change", (await reply(page)) === "Income recorded! 交通 · RM50.00 · 2026-10-31 · Shell Edit", await reply(page));

  await say(page, "昨天午餐12块5，奖金 500");
  const two = (await records(page)).filter((t) => t.note !== "Shell").map((t) => [t.type, t.amount, t.dateISO, t.categoryId]);
  check("several at once, each with its type and the day", JSON.stringify(two) === JSON.stringify([["expense", 12.5, "2026-10-30", "food"], ["revenue", 500, "2026-10-30", "pay"]]), JSON.stringify(two));
  check("the reply lists them", (await reply(page)) === "2 transaction(s) recorded! Expense · 餐饮 · RM12.50 · 2026-10-30 · 午餐 Edit Income · 工资 · RM500.00 · 2026-10-30 · 奖金 Edit", await reply(page));
  await page.click("#undoBtn"); await settle(page, 300);
  check("Undo takes both back, and the chat says so", (await records(page)).length === 1 && /^Deleted /.test(await reply(page)) && await page.locator(".chat-record.gone").count() === 2 && !/Edit/.test(await reply(page)), await reply(page));
});

app("no word for a category: the one used last, and the reply says so", { seed: [RM, ...CATEGORIES, tx("t1", "car", 5, "2026-10-30", "parking")] }, async (page, check) => {
  await open(page);
  await say(page, "warhammer 80");
  check("saved in the last one", (await records(page)).some((t) => t.amount === 80 && t.categoryId === "car"));
  check("and said", /No category matched, so it went to 交通\./.test(await reply(page)), await reply(page));
  await page.click(".chat-record button"); await settle(page, 250);
  await pick(page, "#editTxCategory", "food"); await page.click("#editTxSaveBtn"); await settle(page, 300);
  check("not any more once it is moved", !/No category/.test(await reply(page)) && /餐饮/.test(await reply(page)), await reply(page));
});

app("nothing is saved when something is missing, and the message can be corrected", { seed: [RM, ...CATEGORIES] }, async (page, check) => {
  await open(page);
  for (const [text, answer] of [
    ["lunch", /No amount found/],
    ["2月30 lunch 12", /There is no 2月30\./],
    ["how much this quarter", /"quarter" is not a time/],
  ]) {
    await say(page, text);
    check(`"${text}" is answered`, answer.test(await reply(page)), await reply(page));
    check(`"${text}" is back in the box`, (await box(page)) === text, await box(page));
  }
  check("nothing saved", (await records(page)).length === 0);
  const before = await bubbles(page);
  await say(page, "   ");
  check("an empty message does nothing", (await bubbles(page)) === before);
  await say(page, '<img src=x onerror="document.title=1"> 12');
  check("markup is only text", (await page.locator("#assistantChat img").count()) === 0 && /<img src=x/.test(await reply(page)), await reply(page));
});

app("without a category there is nothing to save in", { seed: [RM] }, async (page, check) => {
  await open(page);
  await say(page, "lunch 12");
  check("it says what to do first", /add a category first/.test(await reply(page)) && (await box(page)) === "lunch 12" && (await records(page)).length === 0, await reply(page));
});

app("categories that haven't arrived aren't missing: it says that they are loading", { seed: [RM, ...CATEGORIES], init: `window.__LISTEN_ERRORS = { "${U}categories": "unavailable" };` }, async (page, check) => {
  check("in the form", (await page.textContent("#txCategory")).trim() === "Loading…", await page.textContent("#txCategory"));
  await page.fill("#txAmount", "12"); await page.press("#txAmount", "Enter"); await settle(page);
  check("and next to its button", /still loading/.test(await page.textContent("#txFormError")), await page.textContent("#txFormError"));
  await open(page);
  await say(page, "lunch 12");
  check("in the chat", /^Your data is still loading/.test(await reply(page)) && (await box(page)) === "lunch 12" && (await records(page)).length === 0, await reply(page));
});

app("questions are answered for the time and the thing asked, in the interface's language", {
  lang: "zh",
  seed: [RM, ...CATEGORIES, tx("t1", "car", 50, "2026-10-02", "加油"), tx("t2", "car", 20, "2026-10-03", "停车"), tx("t3", "food", 18, "2026-10-31", "鸡饭"),
    tx("t4", "food", 300, "2026-09-10", "火锅"), tx("t5", "pay", 3000, "2026-10-01", "", "revenue")],
}, async (page, check) => {
  await open(page);
  for (const [question, answer] of [
    ["今天花了多少", "2026年10月31日 支出 RM18.00 找到 1 条记录"],
    ["九月花了多少", "2026年9月 支出 RM300.00 找到 1 条记录"],
    ["这个月花了多少", "2026年10月 支出 RM88.00 收入：RM3000.00 · 净额：RM2912.00 找到 4 条记录"],
    ["这个月收入多少", "2026年10月 收入 RM3000.00 找到 1 条记录"],
    ["交通花了多少", "2026年10月 · 交通 支出 RM70.00 找到 2 条记录"],
    ["这个月加油花了多少", "2026年10月 · 加油 支出 RM50.00 找到 1 条记录 只算提到“加油”的记录。"],
    ["这个月奶茶花了多少", "2026年10月 · 餐饮 支出 RM18.00 找到 1 条记录 没有记录提到“奶茶”，这是「餐饮」的全部。"],
    ["乐高花了多少", "2026年10月 · 乐高 支出 RM0.00 没有记录提到“乐高”。这段时间全部合计：RM88.00"],
    ["这个月已经花了多少啦", "2026年10月 支出 RM88.00 收入：RM3000.00 · 净额：RM2912.00 找到 4 条记录"],
    ["除了加油这个月花了多少", "2026年10月 · 不含加油 支出 RM38.00 收入：RM3000.00 · 净额：RM2962.00 找到 3 条记录"],
    ["交通不算乐高花了多少", "2026年10月 · 交通 · 不含乐高 支出 RM70.00 找到 2 条记录 没有记录提到“乐高”。"],
    ["加油和奶茶花了多少", "2026年10月 · 加油 + 奶茶 支出 RM50.00 找到 1 条记录 没有记录提到“奶茶”。"],
    ["餐饮鸡饭花了多少", "2026年10月 · 鸡饭 支出 RM18.00 找到 1 条记录 只算提到“鸡饭”的记录。"],
  ]) {
    await say(page, question);
    check(question, (await reply(page)) === answer, await reply(page));
  }
  check("asking saves nothing", (await records(page)).length === 5);
});

// ── Voice ───────────────────────────────────────────────────────────────────

// Speech recognition the test plays: __voice is the one in progress, with what the app did
// with it in __voice.calls. hear("text", false) isn't final yet.
const voice = () => {
  window.webkitSpeechRecognition = window.SpeechRecognition = class {
    calls = [];
    start() { this.calls.push("start"); window.__voice = this; }
    stop() { this.calls.push("stop"); }
    abort() { this.calls.push("abort"); setTimeout(() => { this.fail("aborted"); this.end(); }); }
    hear(transcript, isFinal = true) { this.onresult?.({ results: [Object.assign([{ transcript }], { isFinal })] }); }
    fail(error) { this.onerror?.({ error }); }
    end() { this.onend?.(); }
  };
};
const mic = async (page) => { await page.click("#assistantMicBtn"); await settle(page, 50); };
const voiced = async (page, does, ...args) => { await page.evaluate(([d, a]) => window.__voice[d](...a), [does, args]); await settle(page, 200); };
const calls = (page) => page.evaluate(() => window.__voice.calls.join());
const listening = (page) => page.evaluate(() => document.getElementById("assistantMicBtn").classList.contains("listening"));

app("voice: what was said is recorded once, and what was typed stays", { init: voice, lang: "zh", seed: [RM, ...CATEGORIES] }, async (page, check) => {
  await open(page);
  await mic(page);
  check("listening in Chinese", await listening(page) && (await page.evaluate(() => window.__voice.lang)) === "zh-CN");
  await voiced(page, "hear", "今天吃鸡饭18块"); await voiced(page, "hear", "今天吃鸡饭18块"); await voiced(page, "end");
  check("one record, though heard twice", (await records(page)).length === 1, String((await records(page)).length));
  check("the box is empty: Send can't save it again", (await box(page)) === "");
  check("not listening any more", !(await listening(page)));

  await page.fill("#assistantInput", "晚餐 "); await mic(page);
  await voiced(page, "hear", "午餐 12");
  check("typed text isn't lost", (await box(page)) === "晚餐 " && (await records(page)).length === 2, await box(page));

  await settle(page, 400); // sooner it would be a double tap
  await mic(page); await mic(page);
  check("the second tap: done talking", (await calls(page)) === "start,stop" && !(await listening(page)), await calls(page));
  await voiced(page, "hear", "停车 3"); await voiced(page, "end");
  check("what was said until then counts", (await records(page)).length === 3);

  await mic(page); await mic(page); await mic(page);
  check("no answer after that tap: the next one starts again", (await calls(page)) === "start" && await listening(page), await calls(page));
});

app("voice: closing the assistant cancels it", { init: voice, seed: [RM, ...CATEGORIES] }, async (page, check) => {
  for (const [how, close] of [
    ["the close button", () => page.click("#closeAssistant")],
    ["Escape", () => page.keyboard.press("Escape")],
  ]) {
    await open(page); await mic(page); await close(); await settle(page, 50);
    check(`${how}: stops listening`, /abort/.test(await calls(page)) && !(await listening(page)), await calls(page));
    await voiced(page, "hear", "dinner 25"); await voiced(page, "end");
    check(`${how}: what comes after isn't saved`, (await records(page)).length === 0);
  }
  await open(page);
  check("and nothing is said about it", (await bubbles(page)) === 0);
});

app("voice: when it fails, the chat says why", { init: voice, seed: [RM, ...CATEGORIES] }, async (page, check) => {
  await open(page);
  for (const [error, answer] of Object.entries({
    "no-speech": /No speech detected/,
    "not-allowed": /Microphone access denied/,
    "service-not-allowed": /isn't available here.*keyboard/,
    "language-not-supported": /isn't available here/,
    "audio-capture": /No microphone found/,
    network: /needs an internet connection/,
    aborted: /was interrupted/,
  })) {
    const before = await bubbles(page);
    await mic(page); await voiced(page, "fail", error); await voiced(page, "end");
    check(error, answer.test(await reply(page)) && (await bubbles(page)) === before + 1 && !(await listening(page)), await reply(page));
  }
  const before = await bubbles(page);
  await mic(page); await voiced(page, "end");
  check("stopped without a word: says so", (await bubbles(page)) === before + 1 && /No speech detected/.test(await reply(page)));

  await mic(page); await voiced(page, "hear", "lunch 12", false); await voiced(page, "end");
  check("never confirmed (iPhone): in the box to check, not saved", (await box(page)) === "lunch 12" && (await records(page)).length === 0, await box(page));
  await mic(page); await voiced(page, "hear", "coffee 5", false); await voiced(page, "end");
  check("after what is in it already", (await box(page)) === "lunch 12 coffee 5", await box(page));
});

app("voice: a browser without it says what to do instead", {
  init: () => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; }, seed: [RM, ...CATEGORIES],
}, async (page, check) => {
  await open(page); await mic(page);
  check("use the keyboard's microphone", /isn't available here.*keyboard/.test(await reply(page)) && !(await listening(page)), await reply(page));
});
