// One book for several people: inviting somebody, joining with the code one got, changing
// between the books one is in, and leaving. An invitation is a document named after its code,
// which whoever knows the code can use up, once; who was let in is the list `members` of the
// book. What they may do, and that nobody else gets in, is up to firestore.rules.
import { t, setText, locale } from "../i18n.js?v=13"; // query must match app.js so both share one module instance
import { normalizeText, readSetting, saveSetting } from "../../utils.js?v=15";
import { asChoice, fillChoice } from "../choice.js?v=2";
import { cleaned } from "../clean.js?v=2";

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 of them, without those that look alike
const DAY = 24 * 60 * 60 * 1000;
const VALID = 3 * DAY; // how long an invitation is, as in firestore.rules
const LINK_KEY = "accountBook.join"; // the link that was opened before signing in: { code, at }
const MINE_KEY = "accountBook.sharing."; // + one's id: { name, book, known, left, lost }, see `mine` below

const read = (key) => { try { return JSON.parse(readSetting(key)); } catch { return null; } };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** An error that has its own words for the user. */
const problem = (say) => Object.assign(new Error("sharing"), { say });

/** The code in what was typed or pasted: the code itself, its link, or the message around them. */
export function readCode(text) {
  const [, linked] = /[#&?]join=([A-Za-z0-9-]+)/.exec(text) ?? /\b([A-Z0-9]{5}-[A-Z0-9]{5})\b/.exec(text) ?? [];
  const code = (linked ?? text).replace(/[\s\p{Pd}]/gu, "").toUpperCase();
  return /^[A-Z0-9]{10}$/.test(code) ? code : "";
}
const newCode = () => [...crypto.getRandomValues(new Uint8Array(10))].map((n) => LETTERS[n % 32]).join("");
const spelled = (code) => `${code.slice(0, 5)}-${code.slice(5)}`;

export function createSharing(ctx) {
  const { icon, escapeHtml, showConfirmToast, showMessage, showFormError, saveInBackground, userCollections, firestore } = ctx;
  const { doc, setDoc, deleteDoc, getDocs, getDocFromServer, onSnapshot, query, where, serverTimestamp, runTransaction } = firestore;
  const byId = (id) => document.getElementById(id);
  const modal = byId("sharingModal");
  const form = byId("sharingForm");
  const choices = [byId("menuBooks"), byId("bookChoice")].map(asChoice);

  // Kept on this device: one's name for the others, the book open last, those it knows, the one
  // left, and whose it was if one was taken out.
  let mine = {};
  let books = []; // others' books that one is in
  let members = []; // who is in the book on the screen, besides its owner
  let invitations = null; // one's own that nobody has used yet; null until they are asked for
  let drawn = ""; // the people and the invitations, as they are in the settings
  let step = null; // what the window is about: one of STEPS, by `kind`, and what that needs
  let movingOut = false;
  let asking = null; // whether one is still in this book, while the server is asked
  let linked = read(LINK_KEY);
  if (!(Date.now() - linked?.at < VALID)) linked = null;

  const isOwn = () => ctx.uid === ctx.me;
  const ownerName = () => books.find((b) => b.id === ctx.uid)?.name || t("the owner");
  const nameOf = (book) => (book.id === ctx.me ? t("My book") : t("{name}'s book", { name: book.name || "?" }));

  function keep(changes) {
    mine = { ...mine, ...changes };
    saveSetting(MINE_KEY + ctx.me, JSON.stringify(mine));
  }

  // ─── Which book ───

  /** The book to begin with: the one a reminder is about, else the one that was open last. */
  function begin(me, asked) {
    mine = read(MINE_KEY + me) ?? {};
    if (mine.left) forget(mine.left);
    const knows = (id) => typeof id === "string" && id && (id === me || !!mine.known?.includes?.(id));
    const book = [asked, mine.book].find(knows) ?? me;
    keep({ book, left: undefined }); // in any case: it shows that this account uses the device, see forget()
    return book;
  }

  /** Clears what the app has kept on this device about a book that one has left, unless its owner uses the device, too. */
  function forget(id) {
    if (readSetting(MINE_KEY + id) !== null) return;
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith("accountBook.") && key.split(".").includes(id)) localStorage.removeItem(key);
    } catch { /* storage is blocked: there is nothing */ }
  }

  /** Opens another book, on a new page. `view`: which of its pages. */
  async function openBook(id, view) {
    keep({ book: id, known: [...new Set([...(mine.known ?? []), id])] });
    if (read(MINE_KEY + ctx.me)?.book !== id) { // the new page couldn't know which one to open
      ctx.setAppError(ctx.storageBlocked);
      render();
      return null;
    }
    await ctx.photosSaved();
    ctx.startOver(view);
  }

  /** Opens what a reminder is about; false if that isn't in another book than this one. */
  function openAsked({ view, book }) {
    if (book === ctx.uid || (book !== ctx.me && !books.some((b) => b.id === book))) return false;
    openBook(book, view);
    return true;
  }

  /**
   * One's part in this book is over: back to one's own. The new page forgets the other one, see
   * begin(). `lost`: whose it was, to say so there; without it one leaves by oneself.
   */
  async function moveOut(lost) {
    if (movingOut) return;
    movingOut = true;
    const id = ctx.uid;
    const writes = [deleteDoc(doc(userCollections(ctx.me).books, id))];
    if (!lost) writes.push(deleteDoc(doc(userCollections(id).members, ctx.me)));
    await Promise.race([Promise.allSettled(writes), wait(3000)]); // offline, they go later
    keep({ book: ctx.me, known: mine.known?.filter((known) => known !== id), left: id, lost });
    ctx.startOver();
  }

  const isMember = (book) => getDocFromServer(doc(userCollections(book).members, ctx.me)).then((snap) => snap.exists(), (err) => {
    if (err.code === "permission-denied") return false;
    throw err;
  });

  /** The server won't show this book, or one isn't on its list: whether that is because one was taken out. */
  function takenOut() {
    if (isOwn()) return false;
    asking ??= wasTakenOut().catch(() => false).finally(() => { asking = null; });
    return asking;
  }

  async function wasTakenOut() {
    if (await isMember(ctx.uid)) return false;
    // To somebody who has just signed out the server says no to everything, also to this.
    const entry = await getDocFromServer(doc(userCollections(ctx.me).books, ctx.uid));
    moveOut(cleaned("books", ctx.uid, entry.data()).name || t("the owner"));
    return true;
  }

  // ─── Who is in it ───

  /** Everybody in this book, its owner first; nobody if it isn't shared. */
  function people() {
    if (!members.length) return [];
    return [{ id: ctx.uid, name: ownerName() }, ...members].map(({ id, name }) => ({ id, name: id === ctx.me ? t("Me") : name || "?" }));
  }

  /** Oneself, with the name that the others see, and the owner of this book: { id, name }. */
  const self = () => ({ id: ctx.me, name: members.find((m) => m.id === ctx.me)?.name || mine.name || "" });
  const owner = () => (isOwn() ? self() : { id: ctx.uid, name: books.find((b) => b.id === ctx.uid)?.name || "" });

  /** What is saved with a record to say who added it. The owner's records have nothing. */
  function author() {
    const { id, name } = self();
    return isOwn() ? {} : { by: id, byName: name.slice(0, 40) };
  }

  /** Who added a record, for the others to see: "" for one's own, and for what the app adds by itself. */
  function addedBy({ by, byName, recurringRuleId }) {
    if (recurringRuleId || (by || ctx.uid) === ctx.me) return "";
    if (!by || by === ctx.uid) return ownerName();
    return members.find((m) => m.id === by)?.name || byName || "";
  }

  function onMembers(snap) {
    const since = ({ joinedAt }) => joinedAt?.toMillis?.() ?? 0;
    members = snap.docs.map((d) => cleaned("members", d.id, d.data())).filter((m) => m.id !== ctx.uid).sort((a, b) => since(a) - since(b));
    if (!snap.metadata.fromCache && !members.some((m) => m.id === ctx.me)) takenOut();
    const joined = step?.kind === "code" && members.find((m) => m.code === step.code);
    if (joined) show({ kind: "joined", name: joined.name || "?" });
    render();
    ctx.refresh(); // the names beside the records
  }

  function onBooks(snap) {
    books = snap.docs.map((d) => cleaned("books", d.id, d.data())).filter((b) => b.id !== ctx.me);
    render();
    ctx.refresh();
    offerNewBook();
  }

  /** A book that one has joined since on another device, or in the browser that the link had opened. */
  async function offerNewBook() {
    const book = books.find((b) => b.id !== ctx.uid && !mine.known?.includes(b.id));
    if (!book || ctx.dialogOnTop() || navigator.onLine === false) return; // the next time, then
    keep({ known: [...(mine.known ?? []), book.id] });
    if (await showConfirmToast(t("You're in {name}'s book, too. Open it now?", { name: book.name || "?" }), { confirmLabel: t("Open"), danger: false })) openBook(book.id, "dashboard");
  }

  // ─── In the menu, the header and the settings ───

  function render() {
    if (!ctx.me) return; // opened on the settings, and nobody is signed in yet
    const several = books.length > 0;
    const list = [{ id: ctx.me }, ...books];
    const shown = list.find((b) => b.id === ctx.uid);
    if (shown) setText(byId("bookName"), () => (several ? nameOf(shown) : t("Account Book")));
    byId("bookName").classList.toggle("of-book", several);
    byId("menuBooksRow").hidden = !several;
    for (const box of choices) {
      box.hidden = !several;
      fillChoice(box, several ? list.map((b) => ({ value: b.id, text: nameOf(b) })) : []);
      box.value = ctx.uid;
    }
    if (document.body.dataset.view !== "settings") return;

    if (isOwn()) followInvitations();
    byId("sharingText").textContent = !isOwn() ? t("You see everything in this book and can add, change and delete it. This doesn't show anybody your own book.")
      : members.length ? t("They see everything in your book and can add, change and delete it.")
      : t("Keep one book together with your family. Whoever you invite sees everything in it and can add, change and delete it.");
    const row = (text, button) => `<div class="template-manage-item"><span class="template-manage-info">${escapeHtml(text)}</span>${button}</div>`;
    const button = (action, id, text, look) => `<button type="button" class="btn ${look} btn-small" data-action="${action}" data-id="${escapeHtml(id)}">${text}</button>`;
    const html = [
      ...people().map(({ id, name }) => row(id === ctx.uid ? t("{name} (owner)", { name }) : name, isOwn() && id !== ctx.me ? button("remove-member", id, t("Remove"), "btn-danger") : "")),
      ...(invitations ?? []).filter(({ until }) => until > Date.now()).map(({ code, until }) => row(t("Invitation {code}, until {date}", { code: spelled(code), date: dayOf(until) }), button("open-invitation", code, t("Open"), "btn-secondary"))),
    ].join("");
    if (html !== drawn) byId("sharingPeople").innerHTML = drawn = html; // not under somebody's finger
    byId("inviteBtn").hidden = !isOwn();
    byId("leaveBookBtn").hidden = isOwn();
  }

  const dayOf = (time) => new Date(time).toLocaleString(locale(), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  /** One's own invitations, from when the settings are first looked at. Those out of date go. */
  function followInvitations() {
    if (invitations) return;
    invitations = [];
    const { invites } = userCollections(ctx.me);
    onSnapshot(query(invites, where("book", "==", ctx.me)), (snap) => {
      invitations = snap.docs.map((d) => ({ code: d.id, until: (d.data().createdAt?.toMillis?.() ?? Date.now()) + VALID }));
      for (const { code, until } of invitations) if (until < Date.now() - DAY) deleteDoc(doc(invites, code)).catch(() => {});
      render();
    }, () => { invitations = null; });
  }

  const didNotWork = () => t("That didn't work. Check your connection and try again.");
  /** Deletes something on the server, or fails: who is to be kept out isn't until the server knows. */
  const deleteNow = (ref) => runTransaction(async (tr) => { tr.delete(ref); });

  async function removeMember(id, button) {
    const member = members.find((m) => m.id === id);
    if (!member || !(await showConfirmToast(t("Remove {name}? They can't open this book any more. What they recorded stays.", { name: member.name || "?" }), { confirmLabel: t("Remove") }))) return;
    ctx.setAppError();
    button.disabled = true;
    try {
      await deleteNow(doc(userCollections(ctx.uid).members, id));
    } catch (err) {
      console.error(err);
      ctx.setAppError(didNotWork);
    }
    button.disabled = false;
  }

  async function leaveBook() {
    if (await showConfirmToast(t("Leave this book? What you recorded in it stays there. To come back you need a new invitation."), { confirmLabel: t("Leave") })) moveOut();
  }

  // ─── The window ───

  const nameField = () => `<label class="field"><span>${t("Your name, as the others see it")}</span><input name="name" type="text" maxlength="40" autocomplete="name" required value="${escapeHtml(mine.name || ctx.myName)}" /></label>`;
  const text = (words) => `<p class="small">${words}</p>`;

  const STEPS = {
    invite: {
      title: () => t("Invite someone"),
      html: () => text(t("Whoever you invite sees everything in your book: records, photos, budgets, wallets, debts. They can add, change and delete it. You can remove them at any time.")) + nameField(),
      action: () => t("Create invitation"),
      async submit() {
        const name = readName();
        const code = newCode();
        // Not a plain write: one made offline would only count from when it is sent, and here
        // the code is to work as soon as it is shown.
        await runTransaction(async (tr) => { tr.set(doc(userCollections(ctx.me).invites, code), { book: ctx.me, from: name, createdAt: serverTimestamp() }); });
        return { kind: "code", code, until: Date.now() + VALID };
      },
    },
    code: {
      title: () => t("Your invitation"),
      html: ({ code, until }) => `${text(t("Send it to the person you want to invite. It works once, until {date}.", { date: dayOf(until) }))}
        <output class="invite-code">${spelled(code)}</output>
        <div class="form-actions">
          ${navigator.share ? `<button type="button" class="btn" data-action="send-invitation">${icon("send")}${t("Send")}</button>` : ""}
          <button type="button" class="btn ${navigator.share ? "btn-secondary" : ""}" data-action="copy-invitation">${t("Copy")}</button>
          <button type="button" class="btn btn-danger" data-action="revoke-invitation">${t("Revoke")}</button>
        </div>`,
    },
    joined: {
      title: () => t("Your invitation"),
      html: ({ name }) => text(t("{name} is in your book now.", { name: `<b>${escapeHtml(name)}</b>` })),
      action: () => t("Done"),
      submit: async () => null,
    },
    enter: {
      title: () => t("Join a shared book"),
      html: ({ code = "" }) => `${text(t("Type the code you got, or paste the whole message."))}
        <label class="field"><span>${t("Invitation code")}</span><input name="code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" required value="${code && spelled(code)}" /></label>`,
      action: () => t("Continue"),
      submit: () => lookUp(readCode(form.elements.code.value)),
    },
    join: {
      title: ({ from }) => t("Join {name}'s book?", { name: from }),
      html: () => text(t("You'll see everything in this book and can add, change and delete it. The others see what you record there. This doesn't show them your own book.")) + nameField(),
      action: () => t("Join"),
      submit: joinBook,
    },
  };

  /** Shows a step in the window; null closes it. */
  function show(next) {
    step = next;
    modal.hidden = !step;
    if (!step) return form.replaceChildren();
    const { title, html, action } = STEPS[step.kind];
    byId("sharingTitle").textContent = title(step);
    form.innerHTML = `${html(step)}
      <div class="form-error small" role="alert" hidden></div>
      <div class="muted small" role="status" hidden></div>
      ${action ? `<div class="form-actions"><button type="submit" class="btn">${action()}</button></div>` : ""}`;
    // On a touch screen the keyboard would open over the text.
    if (!matchMedia("(pointer: coarse)").matches) form.querySelector("input, button")?.focus();
  }

  const say = (words) => showMessage(form.querySelector('[role="status"]'), words);

  /** Does what a button of the window is for. `job` resolves to the next step, null if there is none, or undefined while a book opens. */
  async function run(job) {
    const asked = step;
    if (asked.busy) return;
    asked.busy = true;
    const buttons = form.querySelectorAll("button");
    for (const button of buttons) button.disabled = true;
    showFormError(undefined, form.querySelector(".form-error"));
    say(() => t("One moment…"));
    let next, wrong;
    try {
      next = await job(asked);
    } catch (err) {
      wrong = err.say ?? didNotWork;
      if (!err.say) console.error(err);
    }
    asked.busy = false;
    if (step !== asked) return; // it was closed meanwhile
    if (next !== undefined) return show(next);
    for (const button of buttons) button.disabled = false;
    say();
    if (wrong) showFormError(wrong, form.querySelector(".form-error"));
  }

  const submit = () => run(STEPS[step.kind].submit);

  function readName() {
    const name = normalizeText(form.elements.name.value.replace(/\s+/g, " ")).slice(0, 40);
    if (!name) throw problem(() => t("Type your name."));
    keep({ name });
    return name;
  }

  const ended = () => t("This invitation isn't valid any more: each works once, for 3 days. Ask for a new one.");

  /** What an invitation is for. */
  async function lookUp(code) {
    if (!code) throw problem(() => t("That isn't an invitation code: it has 10 letters and digits."));
    const { books: mineCol, invites } = userCollections(ctx.me);
    const { book, from, createdAt } = (await getDocFromServer(doc(invites, code))).data() ?? {};
    if (!book || !(Date.now() < createdAt?.toMillis() + VALID)) {
      // Its link once more, by who joined with it: then it is the way to the book.
      const joined = (await getDocs(mineCol)).docs.find((d) => d.data().code === code);
      if (joined) return openBook(joined.id, "dashboard");
      throw problem(book ? ended : () => t("There's no invitation with this code. Check the code; an invitation also ends once it was used, and after 3 days."));
    }
    if (book === ctx.me) throw problem(() => t("This is your own invitation. Send it to the person you want to invite."));
    if (await isMember(book)) return enter({ book, from, code });
    return { kind: "join", code, book, from };
  }

  async function joinBook({ code, book, from }) {
    const name = readName();
    const { invites, members: list } = userCollections(book);
    try {
      await runTransaction(async (tr) => {
        tr.set(doc(list, ctx.me), { name, code, joinedAt: serverTimestamp() });
        tr.delete(doc(invites, code)); // used up: the rules want both at once
        tr.set(doc(userCollections(ctx.me).books, book), { name: from, code, joinedAt: serverTimestamp() });
      });
    } catch (err) {
      // The answer may have been lost on the way, and the invitation used up by oneself.
      if (await isMember(book)) return enter({ book, from, code });
      if (err.code === "permission-denied") throw problem(ended);
      throw err;
    }
    return openBook(book, "dashboard");
  }

  /** Into a book that one is a member of already. */
  function enter({ book, from, code }) {
    saveInBackground(setDoc(doc(userCollections(ctx.me).books, book), { name: from, code, joinedAt: serverTimestamp() }));
    return openBook(book, "dashboard");
  }

  /** What is sent to the person: the link and, for the app on their home screen, the code. */
  const message = ({ code }) => [
    t("Let's keep one account book together. Open this link to join mine: {link}", { link: `${location.origin}/#join=${code}` }),
    t("If you have the app on your home screen: open it, go to Settings → Shared Book → “I have a code” and type {code}. It works once, for 3 days.", { code: spelled(code) }),
  ].join("\n\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(message(step));
      say(() => t("Copied. Paste it in a chat with the person you want to invite."));
    } catch {
      say(() => t("Copying doesn't work here. Tell them the code instead."));
    }
  }

  async function send() {
    try {
      await navigator.share({ text: message(step) });
    } catch (err) {
      if (err.name !== "AbortError") copy(); // closed without choosing anybody
    }
  }

  async function revoke() {
    const asked = step;
    if (!(await showConfirmToast(t("Revoke this invitation? Nobody can join with it any more."), { confirmLabel: t("Revoke") })) || step !== asked) return;
    run(async ({ code }) => {
      await deleteNow(doc(userCollections(ctx.me).invites, code));
      return null;
    });
  }

  // ─── Links ───

  /** A link with a code was opened. It leaves the address bar, and waits until somebody has signed in. */
  function takeLink() {
    const code = location.hash.includes("join=") && readCode(location.hash);
    if (!code) return;
    history.replaceState(null, "", location.pathname + location.search);
    linked = { code, at: Date.now() };
    saveSetting(LINK_KEY, JSON.stringify(linked));
    if (ctx.me) followLink();
    else signedOut();
  }

  function followLink() {
    if (!linked) return;
    show({ kind: "enter", code: readCode(String(linked.code)) });
    linked = null;
    saveSetting(LINK_KEY, null);
    submit();
  }

  /** Nobody is signed in: says what the link that was opened is about. */
  function signedOut() {
    if (linked) showMessage(ctx.els.authNote, () => t("You're invited to a shared book. Sign in, or sign up if you're new, to join it."));
  }

  function start() {
    const { lost } = mine;
    if (lost) {
      keep({ lost: undefined });
      ctx.setAppError(() => t("You're no longer in the book of {name}. This is your own.", { name: lost }));
    }
    followLink();
  }

  function wire() {
    takeLink();
    window.addEventListener("hashchange", takeLink);
    for (const box of choices) box.addEventListener("change", () => { if (box.value !== ctx.uid) openBook(box.value, document.body.dataset.view); });
    byId("inviteBtn").addEventListener("click", () => show({ kind: "invite" }));
    byId("haveCodeBtn").addEventListener("click", () => show({ kind: "enter" }));
    byId("leaveBookBtn").addEventListener("click", leaveBook);
    byId("sharingPeople").addEventListener("click", (e) => {
      const button = e.target.closest("[data-action]");
      const { action, id } = button?.dataset ?? {};
      if (action === "remove-member") removeMember(id, button);
      else if (action === "open-invitation") show({ kind: "code", ...invitations.find(({ code }) => code === id) });
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      submit();
    });
    form.addEventListener("click", (e) => {
      const action = e.target.closest("[data-action]")?.dataset.action;
      if (action === "send-invitation") send();
      else if (action === "copy-invitation") copy();
      else if (action === "revoke-invitation") revoke();
    });
  }

  return {
    begin, start, wire, render, signedOut, openAsked, onMembers, onBooks, takenOut, people, self, owner, author, addedBy,
    close: () => show(null),
  };
}
