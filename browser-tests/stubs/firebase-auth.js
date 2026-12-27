const USER = { uid: "u1", email: "me@example.com" };
// window.__SIGNED_OUT = true (set before the page loads) starts the app signed out.
let changed; // since then: the user of the last __signIn; kept for the next page, too
const KEPT = "stub.user";
try { changed = JSON.parse(sessionStorage.getItem(KEPT)) ?? undefined; } catch { /* storage blocked */ }
const user = () => (changed !== undefined ? changed.user : globalThis.__SIGNED_OUT ? null : USER);
// window.__signIn({ uid, email }): that user is signed in from now on (null: signed out).
const watchers = [];
globalThis.__signIn = (next) => {
  changed = { user: next };
  try { sessionStorage.setItem(KEPT, JSON.stringify(changed)); } catch { /* storage blocked */ }
  for (const cb of watchers) cb(next);
};
// window.__AUTH_ERRORS = ["auth/…", …]: the next ways of signing in fail with these codes.
const failNext = () => {
  const code = (globalThis.__AUTH_ERRORS || []).shift();
  if (code) throw Object.assign(new Error(`Firebase: Error (${code}).`), { code });
};
export function getAuth() { return { currentUser: user() }; }
// The options the app started Auth with: window.__authInit.
// window.__AUTH_HELPER_NEVER_ANSWERS: as in the iPhone home-screen app, where Firebase,
// given its popup/redirect helper here, loads it as Auth starts and waits 5 s for an
// answer that never comes before Auth is ready (onAuthStateChanged, getRedirectResult).
let started = Promise.resolve();
export function initializeAuth(app, options) {
  globalThis.__authInit = options;
  if (globalThis.__AUTH_HELPER_NEVER_ANSWERS && options?.popupRedirectResolver) started = new Promise((r) => setTimeout(r, 5000));
  return getAuth();
}
// window.__AUTH_DELAY: ms before Auth reports the user (Infinity: never, like a wedged start).
export function onAuthStateChanged(auth, cb) {
  watchers.push(cb);
  const delay = globalThis.__AUTH_DELAY || 0;
  if (delay !== Infinity) started.then(() => setTimeout(() => cb(user()), delay));
  return () => {};
}
// With a password, anyone gets in: "bob@example.com" is user "bob". Noted in __authCalls.
const withPassword = (how) => async (auth, email) => { called(`${how}:${email}`); failNext(); globalThis.__signIn({ uid: email.split("@")[0], email }); };
export const createUserWithEmailAndPassword = withPassword("sign up");
export const signInWithEmailAndPassword = withPassword("sign in");
// Noted with the language of the mail: "reset:me@example.com:en".
export async function sendPasswordResetEmail(auth, email) { called(`reset:${email}:${auth.languageCode}`); failNext(); }
export class GoogleAuthProvider { static credential(idToken) { return { idToken }; } }
// Signing in with a Google ID token: noted as "credential:<token>", and the user is signed in.
export async function signInWithCredential(auth, credential) { called("credential:" + credential.idToken); failNext(); globalThis.__SIGNED_OUT = false; }
// Which Google sign-in the app used, in order: window.__authCalls ("popup" / "redirect").
const called = (how) => (globalThis.__authCalls ||= []).push(how);
// Like Firebase: the popup and redirect calls need the popup/redirect helper, passed to
// the call or given when Auth started (auth/argument-error otherwise).
const needsHelper = (resolver) => {
  if (!resolver && !globalThis.__authInit?.popupRedirectResolver) throw Object.assign(new Error("Firebase: Error (auth/argument-error)."), { code: "auth/argument-error" });
};
export async function signInWithPopup(auth, provider, resolver) { needsHelper(resolver); called("popup"); failNext(); }
export async function signInWithRedirect(auth, provider, resolver) { needsHelper(resolver); called("redirect"); }
export async function getRedirectResult(auth, resolver) { await started; needsHelper(resolver); return null; }
export async function setPersistence() {}
export const browserLocalPersistence = { type: "LOCAL" };
export const browserSessionPersistence = { type: "SESSION" };
export const indexedDBLocalPersistence = { type: "INDEXED_DB" };
export const browserPopupRedirectResolver = {};
export async function signOut() { globalThis.__signIn(null); }
