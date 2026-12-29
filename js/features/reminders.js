// Reminders of what is due. The server sends them every morning (api/remind.mjs), so the app
// needn't be open, for all books that one uses. Where to is in the list `devices`: the address
// for messages that this phone's browser gave it, the language, the time zone, and how early
// to remind.
import { t, getLang, locale } from "../i18n.js?v=15";
import { readSetting, saveSetting, todayISO } from "../../utils.js?v=15";
import { asChoice } from "../choice.js?v=2";
import { isOpen } from "./debts.js?v=15";
import { isIosHomeScreenApp, randomId } from "../google-signin.js?v=1";

const MINE_KEY = "accountBook.reminders"; // while they are on: { uid, id, key, sent, checkedAt }
const SERVER_KEY = "accountBook.pushServer"; // what the server said last: { key, error, at }
const DAY = 24 * 60 * 60 * 1000;
const RUN_HOUR = 1; // UTC; they go out during this hour, see `crons` in vercel.json

/** When the last ones had gone out. */
function lastRun(now = Date.now()) {
  const end = new Date(now).setUTCHours(RUN_HOUR + 1, 0, 0, 0);
  return end > now ? end - DAY : end;
}

const SUPPORTED = "PushManager" in window && "Notification" in window && "serviceWorker" in navigator;
// An iPad says it is a Mac.
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const read = (key) => { try { return JSON.parse(readSetting(key)); } catch { return null; } };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const bytes = (base64url) => Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const allowed = (answer) => SUPPORTED && Notification.permission === answer; // "granted", "denied" or, not asked yet, "default"
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "";

export function createReminders(ctx) {
  const { doc, setDoc, deleteDoc, getDocFromServer, serverTimestamp } = ctx.firestore;
  const panel = document.getElementById("remindersPanel");
  const days = asChoice(document.getElementById("reminderDays"));
  const button = document.getElementById("remindersBtn");
  const testButton = document.getElementById("remindersTestBtn");
  const status = document.getElementById("remindersStatus");

  let server = read(SERVER_KEY) ?? {};
  let mine = null;
  let busy = false; // with what a button is for
  let looking = null; // the look after the address, while it may change something
  let lookedAt = Infinity; // when the last look began; from the first one on, at launch
  let news = null; // what came of the last tap: a function that gives the text
  const isOn = () => mine && allowed("granted");

  function keep(changes) {
    mine = changes && { ...mine, ...changes };
    saveSetting(MINE_KEY, mine && JSON.stringify(mine));
  }
  const device = () => doc(ctx.userCollections(ctx.me).devices, mine.id);

  /** Whether the server is set up, and the key that this phone has to know it by. */
  async function askServer() {
    const response = await fetch(`/api/push?project=${encodeURIComponent(ctx.projectId)}`);
    const { key, error } = await response.json().catch(() => ({})); // without the server part, a page
    server = { key, error, at: Date.now() };
    saveSetting(SERVER_KEY, JSON.stringify(server));
  }

  /** This phone's address for messages from the server: the one it has or, if `fresh`, another one. */
  async function address(fresh) {
    const worker = await Promise.race([navigator.serviceWorker.ready, wait(10000)]);
    const known = await worker.pushManager.getSubscription();
    if (known && !fresh) return known;
    await known?.unsubscribe();
    return worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(server.key) });
  }

  /** Lets the server know what is new about this phone. */
  function tell(changes) {
    const sent = { ...mine.sent, ...changes };
    if (JSON.stringify(sent) === JSON.stringify(mine.sent)) return;
    keep({ sent });
    ctx.saveInBackground(setDoc(device(), { uid: ctx.me, ...sent, updatedAt: serverTimestamp() }, { merge: true }));
  }

  /** Registers the address of this phone, a new one if `fresh`. */
  async function register(fresh) {
    const { endpoint, keys: { p256dh, auth } } = (await address(fresh || mine.key !== server.key)).toJSON();
    keep({ key: server.key });
    // `since`: what fell due while the server couldn't reach this phone is made up for.
    tell({ book: ctx.me, endpoint, p256dh, auth, lang: getLang(), zone: zone(), days: Number(days.value), since: mine.sent?.since ?? todayISO() });
  }

  /** Gives the address up, so that nothing arrives any more. The server then forgets the phone, too. */
  async function forget() {
    keep(null);
    const worker = await navigator.serviceWorker?.getRegistration();
    await (await worker?.pushManager?.getSubscription())?.unsubscribe();
  }

  async function turnOff() {
    const gone = deleteDoc(device());
    await Promise.race([Promise.all([forget(), gone]).catch(() => {}), wait(3000)]); // offline, it goes later
  }

  /** Has the server send a message now, to see that they arrive. */
  async function test(again = true) {
    const { endpoint, p256dh, auth, lang } = mine.sent;
    const response = await fetch("/api/push", { method: "POST", body: JSON.stringify({ endpoint, p256dh, auth, lang }) });
    const { sent, error } = await response.json().catch(() => ({}));
    if (error === "gone" && again) {
      await register(true);
      return test(false);
    }
    if (!sent) throw new Error(error ?? response.status);
    news = () => t("Sent. If you don't see it, look in the list of notifications.");
  }

  async function turnOn() {
    // First of all: an iPhone only asks while the tap is being handled.
    if ((await Notification.requestPermission()) !== "granted") return;
    await askServer();
    keep({ uid: ctx.me, id: mine?.id ?? randomId(), checkedAt: Date.now() });
    try {
      await register(true);
    } catch (err) {
      keep(null);
      throw err;
    }
    render();
    await test();
  }

  /** Does what a button is for, and says so if it doesn't work. */
  async function run(action) {
    if (busy) return;
    busy = true;
    news = null;
    render();
    try {
      if (looking) await looking;
      await action();
    } catch (err) {
      console.error(err);
      news = mine ? () => t("The message couldn't be sent. Try again later.") : () => t("That didn't work. Check your connection and try again.");
    }
    busy = false;
    render();
  }

  /** What keeps the server from sending any. */
  function serverText() {
    if (server.error === "unreadable") return t("The key on the server can't be read: FIREBASE_SERVICE_ACCOUNT has to be the whole content of the JSON file.");
    if (server.error === "project") return t("The key on the server is from another Google Cloud project. It has to be from {project}.", { project: ctx.projectId });
    if (server.error === "refused") return t("The server can't read the database. In the Google Cloud console, its service account needs the role Cloud Datastore User.");
    return server.error === "missing" && mine ? t("The server can't send any at the moment: FIREBASE_SERVICE_ACCOUNT isn't set.") : "";
  }

  function stateText() {
    if (!SUPPORTED) {
      if (!IS_IOS) return t("Notifications not supported on this device.");
      return isIosHomeScreenApp() ? t("This needs iOS 16.4 or newer.") : t("On an iPhone, add the app to the home screen and open it from there.");
    }
    if (allowed("denied")) return IS_IOS ? t("Notifications are blocked. Allow them in the iPhone's Settings → Notifications → this app.") : t("Permission denied. Enable notifications in your browser settings.");
    if (!isOn() || serverText()) return serverText();
    const hour = (n) => new Date(new Date().setUTCHours(n, 0)).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" });
    return t("On. They come between {from} and {to}.", { from: hour(RUN_HOUR), to: hour(RUN_HOUR + 1) });
  }

  function render() {
    if (allowed("denied")) news = null; // since the last tap
    panel.hidden = !mine && !server.key && !serverText(); // nobody has set the server up
    if (mine) days.value = String(mine.sent?.days ?? days.value);
    days.hidden = !SUPPORTED;
    button.textContent = isOn() ? t("Turn off") : t("Turn on reminders");
    button.hidden = !isOn() && (!SUPPORTED || !server.key || allowed("denied"));
    testButton.hidden = !isOn();
    button.disabled = testButton.disabled = days.disabled = busy;
    status.textContent = busy ? t("One moment…") : news?.() ?? stateText();

    const due = ctx.subscriptions.some((s) => s.status !== "cancelled" && s.nextRenewal) || ctx.debts.some((d) => isOpen(d) && d.dueDate);
    const possible = SUPPORTED ? !allowed("denied") : IS_IOS && !isIosHomeScreenApp();
    const offer = due && server.key && !isOn() && possible;
    for (const link of document.querySelectorAll("[data-scroll-to='remindersPanel']")) link.hidden = !offer;
  }

  /**
   * At launch, and when the app comes back: on an iPhone it is rarely started anew. The
   * browser can give a phone another address without a word, and once reminders have gone out
   * it is time to see whether the server still has this address: it drops one it can't reach.
   */
  async function look() {
    lookedAt = Date.now();
    if (!server.key || Date.now() - server.at > DAY) await askServer();
    if (!isOn() || !server.key || busy || looking) return;
    looking = checkIn().catch(() => {}); // offline: the next time
    await looking;
    looking = null;
  }

  async function checkIn() {
    const due = mine.checkedAt < lastRun();
    await register(due && !(await getDocFromServer(device())).data()?.endpoint);
    if (due) keep({ checkedAt: Date.now() });
  }

  async function start() {
    mine = read(MINE_KEY);
    if (mine?.uid !== ctx.me) mine = null;
    render();
    if (!mine) await forget().catch(() => {}); // an address left over from another account
    await wait(3000); // the launch comes first
    look().catch(() => {}).then(render);
  }

  /** The app is on the screen again. */
  function resumed() {
    render();
    if (Date.now() - lookedAt > 60 * 1000) look().catch(() => {}).then(render);
  }

  function wire() {
    button.addEventListener("click", () => run(isOn() ? turnOff : turnOn));
    testButton.addEventListener("click", () => run(() => test()));
    days.addEventListener("change", () => {
      news = null;
      if (mine) tell({ days: Number(days.value) });
      render();
    });
  }

  return {
    start,
    wire,
    render,
    resumed,
    /** Another language: also for the reminders. */
    languageChanged() {
      if (mine) tell({ lang: getLang() });
      render();
    },
    /** On signing out: nothing of the account shows up on this phone any more. */
    leave: () => mine && turnOff(),
    /** Nobody is signed in. */
    signedOut: () => read(MINE_KEY) && forget().catch(() => {}),
  };
}
