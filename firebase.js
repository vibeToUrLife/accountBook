import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  initializeAuth,
  browserPopupRedirectResolver,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  browserLocalPersistence,
  browserSessionPersistence,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  collection,
  doc,
  deleteDoc,
  setDoc,
  updateDoc,
  getDoc,
  getDocs,
  getDocFromCache,
  getDocFromServer,
  getDocsFromCache,
  getAggregateFromServer,
  count,
  sum,
  onSnapshot,
  snapshotEqual,
  orderBy,
  query,
  where,
  startAfter,
  Timestamp,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  increment,
  deleteField,
  writeBatch,
  runTransaction,
  waitForPendingWrites,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { isIosHomeScreenApp, useDirectGoogleSignIn, googleAuthUrl, parseGoogleReturn, jwtPayload, randomId } from "./js/google-signin.js?v=1";

// Set just before a Firebase redirect to Google (browsers whose popups are blocked),
// checked when the app loads again, so a sign-in that comes back without a result
// is reported, not silent.
const REDIRECT_PENDING_KEY = "accountBook.googleRedirect";
// The iPhone home-screen app's own Google sign-in (js/google-signin.js): what it
// expects back ({ state, nonce, at }), and what /__/auth/handler received.
const GOOGLE_PENDING_KEY = "accountBook.googleSignIn";
const GOOGLE_RETURN_KEY = "accountBook.googleReturn";
// A sign-in started longer ago than this and never finished isn't reported.
const GOOGLE_PENDING_MAX_MS = 15 * 60 * 1000;

let firebaseConfig = null;
let app = null;
let auth = null;
let db = null;
let authPersistenceMode = "unknown";
let googleSignIn = { clientId: "", redirectHosts: [] };
// The iPhone home-screen app signing in by going to Google itself (js/google-signin.js).
let directGoogle = false;

export async function initFirebase() {
  try {
    // Optional file the user will create.
    const mod = await import("./firebase-config.js?v=3");
    firebaseConfig = mod.firebaseConfig;
    googleSignIn = { clientId: mod.googleWebClientId || "", redirectHosts: mod.googleRedirectHosts || [] };
  } catch {
    return {
      ok: false,
      reason:
        "Missing Firebase config. Create firebase-config.js (copy from firebase-config.example.js) and fill in your keys.",
    };
  }

  app = initializeApp(firebaseConfig);
  directGoogle = useDirectGoogleSignIn({ iosHomeScreenApp: isIosHomeScreenApp(), host: location.host, ...googleSignIn });
  // The session lives in localStorage (sessionStorage if that's blocked), not in
  // IndexedDB, Firebase's default. On iPhone, a page hidden while it loads (a
  // home-screen app reloaded in the background, the screen locking) can have its
  // IndexedDB closed under Firebase's first read; Auth then never reports signed in
  // or out (firebase-js-sdk #10311) and the app stayed at just its header. Earlier
  // versions moved the session to localStorage on every launch, so it is found there.
  //
  // Firebase's popup/redirect helper (Google's gapi script and a hidden frame from
  // authDomain) is only set up where the popup or Firebase's redirect is used. Given
  // it here, Firebase loads it as the app starts on iPhones and in Safari, and holds
  // back "signed in or out" until it answers, for up to 5 s. In the home-screen app
  // it never answers, so every launch waited 5 s on the launch screen for nothing;
  // that app signs in without it. The popup and redirect calls pass it themselves.
  auth = initializeAuth(app, {
    persistence: [browserLocalPersistence, browserSessionPersistence],
    ...(directGoogle ? {} : { popupRedirectResolver: browserPopupRedirectResolver }),
  });

  // Which of those Auth can use; "memory" means the session won't survive a reload.
  authPersistenceMode = storageWorks("localStorage") ? "local" : storageWorks("sessionStorage") ? "session" : "memory";

  // Persistent local cache: records load from the device when offline and
  // writes made offline are queued and synced once the connection returns.
  // The multi-tab manager lets several open tabs share the same cache. It needs
  // localStorage: where that is blocked Firestore would never answer at all, so
  // there, and where the browser refuses (no IndexedDB), the cache is in memory.
  //
  // Above its size Firestore drops what wasn't used for the longest time. Photos are nearly
  // all of it; in the 40 MB it takes by default they could push out records (which
  // js/follow-records.js doesn't listen to all the time).
  try {
    db = initializeFirestore(app, {
      localCache: authPersistenceMode === "local"
        ? persistentLocalCache({ tabManager: persistentMultipleTabManager(), cacheSizeBytes: 100 * 1024 * 1024 })
        : memoryLocalCache(),
    });
  } catch {
    db = getFirestore(app);
  }

  // Back from the home-screen app's own Google sign-in: finish it.
  const googleReturn = takeGoogleReturn();
  if (googleReturn) {
    try {
      await finishGoogleSignIn(googleReturn);
    } catch (e) {
      return {
        ok: true,
        redirectError: { code: e?.code || "auth/redirect-incomplete", message: e?.message || "" },
        persistenceMode: authPersistenceMode,
      };
    }
  }

  // If a Firebase sign-in redirect just happened, process it so errors don't get swallowed.
  let redirectPending = false;
  try {
    redirectPending = localStorage.getItem(REDIRECT_PENDING_KEY) === "1";
    localStorage.removeItem(REDIRECT_PENDING_KEY);
  } catch {
    // storage blocked: nothing to check
  }
  try {
    // Only loads the helper if Firebase noted a redirect of its own in this tab.
    const result = await getRedirectResult(auth, browserPopupRedirectResolver);
    // Back from Google's page with no result: say so rather than quietly showing
    // the sign-in form again.
    if (redirectPending && !result && !auth.currentUser) {
      return {
        ok: true,
        redirectError: { code: "auth/redirect-incomplete", message: "" },
        persistenceMode: authPersistenceMode,
      };
    }
  } catch (e) {
    return {
      ok: true,
      redirectError: {
        code: e?.code || "",
        message: e?.message || "",
      },
      persistenceMode: authPersistenceMode,
    };
  }

  return { ok: true, redirectError: null, persistenceMode: authPersistenceMode };
}

/** Which of Firebase's projects this is. */
export const projectId = () => firebaseConfig?.projectId ?? "";

export function watchAuth(callback) {
  if (!auth) throw new Error("Firebase not initialized");
  return onAuthStateChanged(auth, callback);
}

export async function signUpWithEmailPassword(email, password) {
  if (!auth) throw new Error("Firebase not initialized");
  await createUserWithEmailAndPassword(auth, email, password);
  return auth.currentUser;
}

export async function signInWithEmailPassword(email, password) {
  if (!auth) throw new Error("Firebase not initialized");
  await signInWithEmailAndPassword(auth, email, password);
  return auth.currentUser;
}

/** Mails a link to a page of Firebase's where a new password can be chosen. */
export async function sendPasswordReset(email, language) {
  if (!auth) throw new Error("Firebase not initialized");
  auth.languageCode = language;
  await sendPasswordResetEmail(auth, email);
}

function storageWorks(name) {
  try {
    const store = window[name];
    store.setItem("accountBook.storageTest", "1");
    store.removeItem("accountBook.storageTest");
    return true;
  } catch {
    return false;
  }
}

/** What the home-screen app's Google sign-in left behind, cleared as it's read. */
function takeGoogleReturn() {
  let fragment = null, pending = null;
  try {
    fragment = localStorage.getItem(GOOGLE_RETURN_KEY);
    pending = JSON.parse(localStorage.getItem(GOOGLE_PENDING_KEY) || "null");
    localStorage.removeItem(GOOGLE_RETURN_KEY);
    localStorage.removeItem(GOOGLE_PENDING_KEY);
  } catch {
    return null;
  }
  if (fragment === null && !pending) return null;
  // Left for Google long ago and never came back: nothing worth reporting now.
  if (fragment === null && !(Date.now() - (pending.at || 0) < GOOGLE_PENDING_MAX_MS)) return null;
  return { fragment, pending };
}

async function finishGoogleSignIn({ fragment, pending }) {
  const back = parseGoogleReturn(fragment);
  // The token must answer the request this app made (state) and carry its nonce, so
  // a token from elsewhere, or one replayed, isn't accepted.
  const claims = back.idToken ? jwtPayload(back.idToken) : null;
  if (!back.idToken || !pending || back.state !== pending.state || !claims || claims.nonce !== pending.nonce) {
    const err = new Error(back.error ? `Google sign-in: ${back.error}` : "Google sign-in didn't finish");
    err.code = "auth/redirect-incomplete";
    throw err;
  }
  try {
    await signInWithCredential(auth, GoogleAuthProvider.credential(back.idToken));
  } catch (e) {
    // The code is also the one for a wrong password; here it is Google's token.
    if (e?.code !== "auth/invalid-credential") throw e;
    throw Object.assign(new Error(e.message), { code: "auth/redirect-incomplete" });
  }
}

/** The home-screen app's Google sign-in: off to Google, back via /__/auth/handler. */
function goToGoogle() {
  const state = randomId(), nonce = randomId();
  localStorage.setItem(GOOGLE_PENDING_KEY, JSON.stringify({ state, nonce, at: Date.now() }));
  location.assign(googleAuthUrl({ clientId: googleSignIn.clientId, redirectUri: `${location.origin}/__/auth/handler`, state, nonce }));
}

async function redirectToGoogle(provider) {
  try {
    localStorage.setItem(REDIRECT_PENDING_KEY, "1");
  } catch {
    // storage blocked: the sign-in still works, it just can't report a failed return
  }
  await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
}

let popupClosed = false; // by the user, or by a browser that can't keep one open

export async function signInWithGoogle() {
  if (!auth) throw new Error("Firebase not initialized");
  const provider = new GoogleAuthProvider();

  // The iPhone home-screen app goes to Google itself (see js/google-signin.js):
  // a popup can't hand its result back there, and Firebase's redirect never got its
  // result back either.
  if (directGoogle) {
    goToGoogle();
    return null;
  }

  // In a browser the popup keeps the page as it is. Where popups don't work, the whole
  // page goes to Google instead; after a closed popup only when the user tries again.
  if (!popupClosed) {
    try {
      await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      return auth.currentUser;
    } catch (e) {
      popupClosed = e?.code === "auth/popup-closed-by-user";
      if (e?.code !== "auth/popup-blocked" && e?.code !== "auth/operation-not-supported-in-this-environment") throw e;
    }
  }
  await redirectToGoogle(provider);
  return null;
}

export async function signOutUser() {
  if (!auth) throw new Error("Firebase not initialized");
  await signOut(auth);
}

/** Whether the server has every change made here; false if not within `ms` (offline, say). */
export async function allChangesSent(ms) {
  const late = new Promise((resolve) => setTimeout(resolve, ms, false));
  return Promise.race([waitForPendingWrites(db).then(() => true), late]);
}

export function userCollections(uid) {
  if (!db) throw new Error("Firebase not initialized");
  const userDoc = doc(db, "users", uid);
  return {
    userDoc,
    categories: collection(userDoc, "categories"),
    transactions: collection(userDoc, "transactions"),
    settings: collection(userDoc, "settings"),
    savingsGoals: collection(userDoc, "savingsGoals"),
    targets: collection(userDoc, "targets"),
    recurring: collection(userDoc, "recurring"),
    templates: collection(userDoc, "templates"),
    debts: collection(userDoc, "debts"),
    subscriptions: collection(userDoc, "subscriptions"),
    wallets: collection(userDoc, "wallets"),
    transfers: collection(userDoc, "transfers"),
    deleted: collection(userDoc, "deleted"), // notes of what was deleted, see deletion() in app.js
    members: collection(userDoc, "members"), // the others who use this account's book, see js/features/sharing.js
    books: collection(userDoc, "books"), // the others' books that this account uses
    invites: collection(db, "invites"), // everybody's invitations: who knows the code of one can read it
    devices: collection(db, "devices"), // everybody's phones that want reminders; only one's own can be read
  };
}

let tellError = () => {};
/**
 * `tell` hears of every error that a call to the database throws, instead of returning a
 * promise that fails. Safari's own "error" event doesn't say what it was: Firebase's files
 * come from another site.
 */
export const onDatabaseError = (tell) => { tellError = tell; };
const telling = (call) => (...args) => {
  try {
    return call(...args);
  } catch (e) {
    tellError(e);
    throw e;
  }
};

export function firestoreApi() {
  return {
    collection,
    doc,
    deleteDoc: telling(deleteDoc),
    setDoc: telling(setDoc),
    updateDoc: telling(updateDoc),
    getDoc: telling(getDoc),
    getDocs: telling(getDocs),
    getDocFromCache: telling(getDocFromCache),
    getDocFromServer: telling(getDocFromServer),
    getDocsFromCache: telling(getDocsFromCache),
    onSnapshot: telling(onSnapshot),
    snapshotEqual,
    orderBy,
    query,
    where,
    startAfter,
    Timestamp,
    serverTimestamp,
    arrayUnion,
    arrayRemove,
    increment,
    deleteField,
    // Bound to the app's database when called (firestoreApi() runs before initFirebase).
    batch() {
      const writes = writeBatch(db);
      writes.commit = telling(writes.commit.bind(writes));
      return writes;
    },
    runTransaction: (fn) => runTransaction(db, fn),
    /** How many documents the server has in a list, and what a field of theirs adds up to. */
    countAndSum: async (list, field) => (await getAggregateFromServer(list, { count: count(), sum: sum(field) })).data(),
  };
}
