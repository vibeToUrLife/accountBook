// Assistant feature module: the chat that records what is typed or said, and answers
// questions about it. js/assistant-parser.js reads the messages.
import { t, getLang, locale } from "../i18n.js?v=15"; // query must match app.js so both share one module instance
import { isComposingKey } from "../../utils.js?v=15";
import { answerQuestion, parseMessage } from "../assistant-parser.js?v=9";
import { movedIn } from "../wallets.js?v=2";
import { isOpen, leftOf } from "./debts.js?v=15";

export function createAssistant(ctx, { wallets }) {
  const { els, money, icon, todayISO, categoryLabel, saveTransaction, saveInBackground, deletion, openEditModal, showUndoToast } = ctx;

  // ── The chat ──────────────────────────────────────────────────────────────

  /** An element with `text` (never markup: it is what the user typed), after an icon if one is named. */
  function make(tag, className, text = "", iconName = "") {
    const node = document.createElement(tag);
    node.className = className;
    if (iconName) node.innerHTML = `${icon(iconName, "icon-sm")} `;
    node.append(text);
    return node;
  }

  function addBubble(className, ...content) {
    const bubble = make("div", `chat-bubble ${className}`);
    bubble.append(...content);
    els.assistantChat.append(bubble);
    els.assistantChat.scrollTop = els.assistantChat.scrollHeight;
    return bubble;
  }

  const say = (text, iconName) => addBubble("chat-bot", make("span", "", text, iconName));

  /** A message that led to nothing goes back into the box, to be corrected. */
  function giveBack(message) {
    if (!els.assistantInput.value.trim()) els.assistantInput.value = message;
  }

  function sendTyped() {
    const text = els.assistantInput.value;
    els.assistantInput.value = "";
    send(text);
  }

  function send(text) {
    const message = text.trim();
    if (!message) return;
    addBubble("chat-user", message);

    const read = parseMessage(message, {
      today: todayISO(),
      categories: ctx.categories,
      transactions: ctx.transactions,
      wallets: ctx.wallets,
      lastCategoryId: ctx.lastUsedCategoryId,
    });
    const { act, needs } = {
      records: { act: ({ items }) => record(items), needs: ["categories"] },
      question: { act: answer, needs: ["transactions"] },
      balance: { act: answerBalance, needs: ["transactions", "transfers"] },
      moved: { act: answerMoved, needs: ["transfers"] },
      owed: { act: answerOwed, needs: ["debts", "transactions", "transfers"] },
    }[read.kind] ?? {};
    const isHere = ["wallets", ...(needs ?? [])].every(ctx.arrived);
    if (act && isHere && (read.kind !== "records" || ctx.categories.length)) return act(read);

    giveBack(message);
    if (!isHere) say(ctx.stillLoading());
    else if (act) say(t("No categories yet. Please add a category first."));
    else if (read.why === "wallet") say(t("I don't know which wallet this money comes from. Add that one first, on the Wallets page."));
    else if (read.why === "date") say(t("There is no {date}. Please check the date.", { date: read.text }));
    else if (read.why === "period") say(t('"{period}" is not a time I can add up. Ask about a day, a week, a month or a year.', { period: read.text }));
    else say(t('No amount found. To add a record, write for example "lunch 12". To ask, "how much this month".'));
  }

  // ── Records ───────────────────────────────────────────────────────────────

  // What each reply is about, records and transfers: { bubble, records: [{ list, id, item, seen }], drawn }
  const replies = [];

  function record(items) {
    const saved = items.map((read) => {
      if (read.type === "transfer") {
        const { ref, values } = wallets.addTransfer({ ...read, toast: items.length === 1 });
        return { list: "transfers", item: values, ref };
      }
      const item = { ...read, walletId: read.walletId ?? wallets.likely(read.categoryId) };
      return { list: "transactions", item, ref: saveTransaction({ ...item, toast: false }) };
    });
    const reply = { bubble: addBubble("chat-bot"), records: saved.map(({ list, item, ref }) => ({ list, id: ref.id, item, seen: false })) };
    replies.push(reply);
    draw(reply);
    els.assistantChat.scrollTop = els.assistantChat.scrollHeight;

    const [{ list, item: first }] = saved;
    if (saved.length === 1 && list === "transfers") return; // it has its own toast
    showUndoToast({
      adds: saved.map(({ ref }) => ref),
      message: items.length === 1
        ? t("Saved {amount} · {category}", { amount: money(first.amount), category: [nameOfCategory(first.categoryId), ctx.walletName(first)].filter(Boolean).join(" · ") })
        : t("Saved {n} records.", { n: items.length }),
      onUndo: () => saveInBackground(deletion(...saved.map(({ ref }) => ref)).commit()),
    });
  }

  const nameOfCategory = (id) => ctx.categories.find((c) => c.id === id)?.name || "";
  const typeName = (type) => (type === "revenue" ? t("Income") : t("Expense"));

  /** Shows the records of a reply as they are now: edited since, or undone. */
  function draw(reply) {
    const several = reply.records.length > 1;
    const now = reply.records.map((r) => {
      const moved = r.list === "transfers";
      const tx = ctx[r.list].find((x) => x.id === r.id);
      if (tx) r.seen = true;
      const gone = !tx && r.seen;
      const shown = tx || r.item;
      const category = moved ? "" : tx ? categoryLabel(tx) : nameOfCategory(r.item.categoryId);
      const what = moved ? `${shown.fromName} → ${shown.toName}` : category;
      const type = moved ? t("Transfer") : typeName(shown.type);
      return {
        id: r.id,
        gone,
        moved,
        type,
        parts: [several && type, what, money(shown.amount), shown.dateISO, shown.note, ctx.walletName(shown)].filter(Boolean),
        guess: !gone && r.item.guessed && shown.categoryId === r.item.categoryId ? category : "",
      };
    });

    const title = now.every((r) => r.gone) ? make("span", "", t("Deleted"))
      : several ? make("span", "chat-success", t("{n} transaction(s) recorded!", { n: now.length }), "check")
      : make("span", "chat-success", t("{type} recorded!", { type: now[0].type }), "check");
    const drawn = title.textContent + JSON.stringify(now);
    if (drawn === reply.drawn) return;
    reply.drawn = drawn;

    reply.bubble.replaceChildren(title, ...now.flatMap(({ id, gone, moved, parts, guess }) => {
      const row = make("div", `chat-record${gone ? " gone" : ""}`);
      row.append(make("span", "", parts.join(" · ")));
      if (gone) return [row];
      const edit = make("button", "btn btn-secondary btn-small", t("Edit"));
      edit.type = "button";
      edit.addEventListener("click", () => (moved ? wallets.openTransfer({ id }) : openEditModal(id)));
      row.append(edit);
      return guess ? [row, make("span", "chat-detail", t("No category matched, so it went to {category}.", { category: guess }))] : [row];
    }));
  }

  const renderRecords = () => replies.forEach(draw);

  // ── Answers ───────────────────────────────────────────────────────────────

  function periodLabel({ unit, from, to }) {
    if (unit === "all") return t("All time");
    const format = (iso, options) => {
      const [year, month, day] = iso.split("-").map(Number);
      return new Date(year, month - 1, day).toLocaleDateString(locale(), options);
    };
    if (unit === "year") return format(from, { year: "numeric" });
    if (unit === "month") return format(from, { year: "numeric", month: "long" });
    const day = { year: "numeric", month: "short", day: "numeric" };
    return unit === "day" ? format(from, day) : `${format(from, day)} – ${format(to, day)}`;
  }

  function answer(question) {
    const { expense, revenue, net, count, by, name, word, unsaid, all, leftOut, unknown = [] } = answerQuestion(question, {
      transactions: ctx.transactions,
      nameOf: categoryLabel,
    });
    const income = question.income || (by !== "all" && revenue > expense);
    const details = [];
    if (income ? expense : revenue) {
      details.push(income
        ? t("Expense: {expense} · Net: {net}", { expense: money(expense), net: money(net) })
        : t("Revenue: {revenue} · Net: {net}", { revenue: money(revenue), net: money(net) }));
    }
    if (by === "words" && !count) {
      details.push(t('No record mentions "{word}". Everything together: {amount}', { word, amount: money(income ? all.revenue : all.expense) }));
    } else {
      details.push(t("{n} record(s) found", { n: count }));
      if (by === "words") details.push(t('Only records that mention "{word}" count.', { word }));
      if (unsaid) details.push(t('No record mentions "{word}", so this is all of {category}.', { word: unsaid, category: name }));
      for (const missing of unknown) details.push(t('No record mentions "{word}".', { word: missing }));
    }

    const about = [name, by === "words" && word].filter(Boolean).join(" · ");
    const paidWith = (question.walletIds ?? []).map(wallets.nameOf).join(" + ");
    const isWithout = [leftOut, ...(question.notWalletIds ?? []).map(wallets.nameOf)].filter(Boolean).join(" + ");
    addBubble("chat-bot",
      make("span", "", [periodLabel(question.period), about, paidWith, isWithout && t("without {what}", { what: isWithout })].filter(Boolean).join(" · "), "chart"),
      make("span", "chat-amount", income ? t("{amount} income", { amount: money(revenue) }) : t("{amount} expense", { amount: money(expense) })),
      ...details.map((text) => make("span", "chat-detail", text)));
  }

  /** What is left in the wallets asked about, or in all. */
  function answerBalance({ walletIds }) {
    const { total, each } = wallets.left(walletIds);
    const [first] = each;
    const one = each.length === 1;
    const title = one ? `${first.name} · ${first.owed ? t("Owed on it now") : t("In it now")}` : walletIds.length ? each.map((w) => w.name).join(" + ") : t("In all wallets");
    addBubble("chat-bot",
      make("span", "", title, "wallet"),
      make("span", "chat-amount", one ? first.amount : total),
      ...(one ? [] : each.map(({ name, amount, owed }) => make("span", "chat-detail", `${name}: ${amount}${owed ? ` ${t("owed")}` : ""}`))));
  }

  /** What was moved from one wallet to another in a time. */
  function answerMoved(question) {
    const { sum, count } = movedIn(question, ctx.transfers);
    const [from, to] = [question.from, question.to].map((ids) => ids?.map(wallets.nameOf).join(" + "));
    const between = from && to ? `${from} → ${to}` : to ? t("into {wallet}", { wallet: to }) : t("out of {wallet}", { wallet: from });
    addBubble("chat-bot",
      make("span", "", `${periodLabel(question.period)} · ${between}`, "swap"),
      make("span", "chat-amount", t("{amount} moved", { amount: money(sum) })),
      make("span", "chat-detail", t("{n} transfer(s) between wallets", { n: count })));
  }

  /**
   * What is still to be paid back: the open debts, with one person if one is named, and what is
   * owed on cards. If there is none with that person, it says so and shows what there is.
   */
  function answerOwed({ toMe, who }) {
    const open = ctx.debts.filter((d) => isOpen(d) && (d.direction === "owed_to_me") === toMe);
    const [asked, person] = [who.toLowerCase(), (d) => d.person.toLowerCase()];
    const theirs = open.filter((d) => person(d).includes(asked) || (person(d) && asked.includes(person(d))));
    const isNobody = who && !theirs.length;
    const debts = isNobody ? open : theirs;
    const cards = toMe || (who && !isNobody) ? [] : wallets.left().each.filter((w) => w.owed);
    const nobody = isNobody ? t("There is no open debt with {person}.", { person: who }) : "";
    if (isNobody && !debts.length && !cards.length) return say(nobody, "card");
    const total = debts.reduce((sum, d) => sum + leftOf(d), 0) - cards.reduce((sum, w) => sum + w.balance, 0);
    addBubble("chat-bot",
      ...(nobody ? [make("span", "chat-detail", nobody)] : []),
      make("span", "", [toMe ? t("Owed to me") : t("I owe"), isNobody ? t("In all") : who].filter(Boolean).join(" · "), "card"),
      make("span", "chat-amount", money(total)),
      ...debts.map((d) => make("span", "chat-detail", `${[d.person, d.note].filter(Boolean).join(" · ")}: ${money(leftOf(d))}`)),
      ...cards.map((w) => make("span", "chat-detail", `${w.name}: ${w.amount}`)));
  }

  // ── Voice ─────────────────────────────────────────────────────────────────

  let listening = null; // the SpeechRecognition in progress; events of any other are too late

  function endListening() {
    listening = null;
    els.assistantMicBtn.classList.remove("listening");
  }

  /** Closing the assistant: what was being said no longer counts. */
  function cancelListening() {
    const recognition = listening;
    if (!recognition) return;
    endListening();
    recognition.abort();
  }

  function voiceError(code) {
    if (code === "no-speech") return t("No speech detected. Please try again.");
    if (code === "not-allowed") return t("Microphone access denied. Please allow mic permission.");
    if (code === "audio-capture") return t("No microphone found.");
    if (code === "network") return t("Voice input needs an internet connection.");
    if (code === "aborted") return t("Listening was interrupted. Please try again.");
    // "service-not-allowed": an iPhone's home-screen app, or Siri & Dictation is off
    return t("Voice input isn't available here. Use the microphone on your keyboard, or type.");
  }

  function startListening() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return say(voiceError(), "mic");

    const recognition = new Recognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = getLang() === "zh" ? "zh-CN" : "en-US";

    let heard = ""; // an iPhone may stop without calling it final: then it is for the user to check
    let failed = false;
    recognition.onresult = (event) => {
      if (recognition !== listening) return;
      const results = Array.from(event.results);
      heard = results.map((result) => result[0].transcript).join("");
      if (!results.every((result) => result.isFinal)) return;
      cancelListening(); // heard it: the microphone can go off
      send(heard);
    };
    recognition.onerror = (event) => {
      if (recognition !== listening) return;
      failed = true;
      say(voiceError(event.error), "mic");
    };
    recognition.onend = () => {
      if (recognition !== listening) return;
      endListening();
      const { value } = els.assistantInput;
      if (heard) els.assistantInput.value = [value, heard].map((part) => part.trim()).filter(Boolean).join(" ");
      else if (!failed) say(voiceError("no-speech"), "mic");
    };

    listening = recognition;
    els.assistantMicBtn.classList.add("listening");
    try {
      recognition.start();
    } catch {
      endListening();
      say(voiceError(), "mic");
    }
  }

  function onMicTap() {
    if (listening && els.assistantMicBtn.classList.contains("listening")) {
      els.assistantMicBtn.classList.remove("listening");
      listening.stop(); // done talking: what was said so far still counts
    } else {
      cancelListening();
      startListening();
    }
  }

  // ── The panel ─────────────────────────────────────────────────────────────

  function toggle(show) {
    els.assistantPanel.hidden = !show;
    if (show) els.assistantInput.focus();
    else cancelListening();
  }

  function wire() {
    els.assistantBtn.addEventListener("click", () => toggle(els.assistantPanel.hidden));
    els.closeAssistant.addEventListener("click", () => toggle(false));
    els.assistantSendBtn.addEventListener("click", sendTyped);
    els.assistantInput.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || isComposingKey(e)) return;
      e.preventDefault();
      sendTyped();
    });
    els.assistantMicBtn.addEventListener("click", onMicTap);
  }

  return { wire, toggle, renderRecords };
}
