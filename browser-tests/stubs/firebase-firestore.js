// In-memory Firestore stand-in for browser tests.
//  window.__SEED  = [[path, data], ...]   initial documents ({__ts: ms} → Timestamp)
//  window.__STALE = { collectionPath: [[id, data], ...] }  what listeners see for a
//                   collection (an out-of-date local cache); transactions still read
//                   the real store, like the server.
//  window.__OFFLINE = true → writes apply locally but don't settle until
//                   window.__goOnline(); transactions throw; a server time that is
//                   still to come reads as null, as in the real SDK.
//  window.__NO_COPY = true → a device that hasn't had the account's data from the server
//                   yet: offline, listeners only see what was written on it.
//  window.__otherDevice(path, data | null) → a change made elsewhere (null deletes).
//  window.__REFUSE = "code" → the server refuses every write with this error code.
//  window.__SENT_TWICE = true → the answer to each write is lost and it is sent again,
//                   which the rules refuse for a new item: isSentAgain() in firestore.rules.
//  window.__ANSWER_LOST = true → a transaction goes through, but the app hears that it didn't.
//  window.__STOPPED = true → every write throws: how Firebase is once the device's
//                   storage failed under it.
//  window.__LISTEN_ERRORS = { path: "code" } → listening to that path fails.
//  window.__DENIED = [path, ...] → the rules let this account read nothing there, nor below it.
//  window.__TOTALS_ERROR = "code" → counting and adding up on the server fails.
//  window.__HELD = [path, ...] → nothing arrives for these until window.__arrive(); for
//                   "answers", neither do the answers to transactions started meanwhile.
//  window.__KEEP = true → what was written is still there when the page is loaded again.
//  window.__cache → the kind of local cache the app asked for.
//  window.__COPY  = { collectionPath: [[id, data], ...] }  what the device has of a collection
//                   from the last time; without it, what the server has.
//  window.__reads = { path: n }  the documents that listeners got from the server.
export class Timestamp {
  static fromMillis(ms) { return new Timestamp(ms); }
  constructor(ms) { this._ms = ms; this.seconds = Math.floor(ms / 1000); this.nanoseconds = (ms % 1000) * 1e6; }
  toDate() { return new Date(this._ms); }
  toMillis() { return this._ms; }
  toJSON() { return { seconds: this.seconds, nanoseconds: this.nanoseconds }; }
}
// A server time set while offline: null in snapshots until the app is back online.
class PendingTimestamp extends Timestamp {}

// serverTimestamp(), arrayUnion(…) and the like: applied to the stored value.
class FieldOp { constructor(kind, value) { this.kind = kind; this.value = value; } }
const ST = new FieldOp("serverTimestamp");
export const serverTimestamp = () => ST;
export const arrayUnion = (...v) => new FieldOp("arrayUnion", v);
export const arrayRemove = (...v) => new FieldOp("arrayRemove", v);
export const increment = (n) => new FieldOp("increment", n);
export const deleteField = () => new FieldOp("deleteField");

const store = new Map();
const listeners = new Set();
let autoN = 0;
window.__store = store;
window.__writes = [];
window.__reads = {};
window.__txRuns = 0;

const isPlain = (v) => v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Timestamp) && !(v instanceof FieldOp);
function norm(v) {
  if (v === undefined) throw Object.assign(new Error("Unsupported field value: undefined"), { code: "invalid-argument" });
  if (v instanceof Date) return new Timestamp(v.getTime());
  if (v && typeof v === "object" && typeof v.__ts === "number") return new Timestamp(v.__ts);
  if (Array.isArray(v)) return v.map(norm);
  if (isPlain(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, norm(x)]));
  return v;
}
// What a snapshot hands out: a copy, with pending server times as null.
function copy(v, { serverTimestamps } = {}) {
  if (v instanceof PendingTimestamp) return window.__OFFLINE && serverTimestamps !== "estimate" ? null : new Timestamp(v.toMillis());
  if (Array.isArray(v)) return v.map((x) => copy(x));
  if (isPlain(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]));
  return v;
}
// Array members are compared field by field, whatever the order of the fields.
const canon = (v) => (Array.isArray(v) ? v.map(canon) : isPlain(v) ? Object.keys(v).sort().map((k) => [k, canon(v[k])]) : v);
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

const GONE = Symbol("deleted field");
function applyOp(op, current) {
  const list = Array.isArray(current) ? current : [];
  if (op.kind === "serverTimestamp") return window.__OFFLINE ? new PendingTimestamp(Date.now()) : new Timestamp(Date.now());
  if (op.kind === "increment") return (typeof current === "number" ? current : 0) + op.value;
  if (op.kind === "arrayUnion") return op.value.reduce((out, v) => (out.some((x) => same(x, v)) ? out : [...out, norm(v)]), list);
  if (op.kind === "arrayRemove") return list.filter((x) => !op.value.some((v) => same(x, v)));
  return GONE;
}
function put(target, key, value, merge) {
  const v = value instanceof FieldOp ? applyOp(value, target[key]) : isPlain(value) ? merged(merge && isPlain(target[key]) ? target[key] : {}, value, merge) : value;
  if (v === GONE) delete target[key];
  else target[key] = v;
}
function merged(current, data, merge) {
  const out = { ...current };
  for (const [k, v] of Object.entries(data)) put(out, k, v, merge);
  return out;
}
const kept = window.__KEEP && sessionStorage.getItem("__store");
for (const [path, data] of kept ? JSON.parse(kept) : window.__SEED || []) store.set(path, norm(data));
// Times as the seed has them.
const seedOf = (v) => (v instanceof Timestamp ? { __ts: v.toMillis() } : Array.isArray(v) ? v.map(seedOf) : isPlain(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, seedOf(x)])) : v);
const keepAll = () => { if (window.__KEEP) sessionStorage.setItem("__store", JSON.stringify([...store].map(([path, data]) => [path, seedOf(data)]))); };

function mkref(path) {
  const parts = path.split("/").filter(Boolean);
  return { path: parts.join("/"), id: parts[parts.length - 1], kind: parts.length % 2 ? "collection" : "doc" };
}
let scheduled = false;
function notify() {
  keepAll();
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => { scheduled = false; for (const l of [...listeners]) l(); }, 0);
}
window.__notify = notify;
const failure = (code, message = code) => Object.assign(new Error(message), { code });
const waiting = []; // writes made offline
function settle() {
  if (window.__OFFLINE) return new Promise((resolve) => waiting.push(resolve));
  return window.__REFUSE ? Promise.reject(failure(window.__REFUSE)) : Promise.resolve();
}
window.__goOnline = () => {
  window.__OFFLINE = false;
  waiting.splice(0).forEach((resolve) => resolve());
  notify();
  window.dispatchEvent(new Event("online"));
};
const unanswered = []; // transactions
window.__arrive = () => { window.__HELD = null; unanswered.splice(0).forEach((resolve) => resolve()); notify(); };
window.__otherDevice = (path, data) => {
  if (data === null) store.delete(path);
  else store.set(path, merged(store.get(path) || {}, norm(data), true));
  notify();
};

export function getFirestore() { return { path: "" }; }
export function initializeFirestore(app, { localCache }) { window.__cache = localCache.kind; return getFirestore(); }
export function persistentLocalCache() { return { kind: "persistent" }; }
export function memoryLocalCache() { return { kind: "memory" }; }
export const waitForPendingWrites = () => (window.__OFFLINE && waiting.length ? new Promise((resolve) => waiting.push(resolve)) : Promise.resolve());
export function persistentMultipleTabManager() { return {}; }
export function collection(parent, ...segs) { return mkref([parent.path, ...segs].filter(Boolean).join("/")); }
export function doc(parent, ...segs) {
  if (!segs.length) segs = ["auto" + (++autoN).toString(36) + Math.random().toString(36).slice(2, 10)];
  return mkref([parent.path, ...segs].filter(Boolean).join("/"));
}
export function query(col, ...cons) { return { ...col, cons }; }
export function orderBy(field, dir = "asc") { return { field, dir }; }
export function startAfter(after) { return { after }; }
export function where(field, op, value) { return { where: field, value }; }

const denied = (path) => !!window.__DENIED?.some((place) => `${path}/`.startsWith(`${place}/`));
const onDevice = (path) => !(window.__OFFLINE && window.__NO_COPY) || window.__writes.some(([, written]) => written === path);
function snapOf(path, data) {
  const r = mkref(path);
  return { id: r.id, ref: r, exists: () => data !== undefined, data: () => (data === undefined ? undefined : copy(data)), get: (field, options) => copy(data?.[field], options), metadata: { fromCache: !!window.__OFFLINE, hasPendingWrites: false } };
}
function colSnap(q) {
  const stale = window.__STALE && window.__STALE[q.path];
  let rows;
  if (stale) rows = stale.map(([id, d]) => [q.path + "/" + id, norm(d)]);
  else {
    const pre = q.path + "/";
    rows = [...store].filter(([p]) => p.startsWith(pre) && !p.slice(pre.length).includes("/") && onDevice(p));
  }
  for (const { where, value } of (q.cons || []).filter((c) => c.where)) rows = rows.filter(([, d]) => d[where] === value);
  const ob = (q.cons || []).find((c) => c && c.field);
  if (ob) {
    // Like the server: a document without the field isn't in the results.
    rows = rows.filter(([, d]) => d[ob.field] !== undefined);
    const key = (d) => (d[ob.field] instanceof Timestamp ? d[ob.field].toMillis() : 0);
    const bound = q.cons.find((c) => c.after);
    if (bound) rows = rows.filter(([, d]) => key(d) > bound.after.toMillis());
    rows.sort((a, b) => (key(a[1]) - key(b[1])) * (ob.dir === "desc" ? -1 : 1));
  } else {
    rows.sort((a, b) => (a[0] < b[0] ? -1 : 1)); // by id
  }
  const docs = rows.map(([p, d]) => snapOf(p, d));
  return { docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f), metadata: { fromCache: !!window.__OFFLINE } };
}
// Like the real SDK, a listener hears about its own query's documents, and about being in
// step with the server (`fromCache`) only if it asks for that.
export function onSnapshot(target, ...callbacks) {
  const { includeMetadataChanges = false } = typeof callbacks[0] === "function" ? {} : callbacks.shift();
  const [cb, onError] = callbacks;
  const code = window.__LISTEN_ERRORS?.[target.path] ?? (denied(target.path) && "permission-denied");
  if (code) { setTimeout(() => onError?.(failure(code)), 0); return () => {}; }
  let before = null; // the last event's documents, { id: data }
  let fromCache;
  const fire = () => {
    if (window.__HELD?.includes(target.path)) return;
    if (denied(target.path)) { listeners.delete(fire); return onError?.(failure("permission-denied")); }
    const snap = target.kind === "doc" ? snapOf(target.path, onDevice(target.path) ? store.get(target.path) : undefined) : colSnap(target);
    const now = Object.fromEntries((snap.docs ?? (snap.exists() ? [snap] : [])).map((d) => [d.id, JSON.stringify(d.data())]));
    const changed = Object.keys({ ...before, ...now }).filter((id) => before?.[id] !== now[id]);
    if (before && !changed.length && (!includeMetadataChanges || snap.metadata.fromCache === fromCache)) return;
    const type = (id) => (!before?.[id] ? "added" : now[id] ? "modified" : "removed");
    const changes = changed.map((id) => ({ type: type(id), doc: snap.docs?.find((d) => d.id === id) ?? { id } }));
    if (!snap.metadata.fromCache) window.__reads[target.path] = (window.__reads[target.path] || 0) + (before ? changed.length : changed.length || 1);
    before = now;
    fromCache = snap.metadata.fromCache;
    if (snap.docs) snap.docChanges = () => changes;
    cb(snap);
  };
  listeners.add(fire);
  setTimeout(() => { if (listeners.has(fire)) fire(); }, 0);
  return () => listeners.delete(fire);
}

// Each write is prepared first (it may turn out to be impossible), then applied.
// `merge` keeps every field that isn't in the data, inside maps too; `mergeFields` replaces the
// fields it names.
const setOp = (r, data, { merge = false, mergeFields } = {}) => {
  const v = norm(data);
  const named = mergeFields && Object.fromEntries(mergeFields.map((field) => [field, field.split(".").reduce((at, name) => at[name], v)]));
  const op = () => {
    const before = store.get(r.path) || {};
    store.set(r.path, named ? withFields(before, named) : merged(merge ? before : {}, v, merge));
    window.__writes.push(["set", r.path]);
  };
  op.isNew = v.createdAt === ST && !/^(sub|rec)_/.test(r.id);
  return op;
};
const deleteOp = (r) => () => { store.delete(r.path); window.__writes.push(["delete", r.path]); };
/** A document with these fields changed; "a.b" names a field inside a map. */
function withFields(before, fields) {
  const out = { ...before };
  for (const [key, value] of Object.entries(fields)) {
    const names = key.split(".");
    let at = out;
    for (const name of names.slice(0, -1)) at = at[name] = isPlain(at[name]) ? { ...at[name] } : {};
    put(at, names[names.length - 1], value, false);
  }
  return out;
}
// Changes fields of a document that exists.
const updateOp = (r, data) => {
  const v = norm(data);
  const op = () => {
    store.set(r.path, withFields(store.get(r.path), v));
    window.__writes.push(["update", r.path]);
  };
  op.needs = r.path;
  return op;
};
// All or nothing: a missing document refuses the whole write, and offline that is only
// found out once back online. So does a batch with more than 20 new items: isSentAgain() in
// firestore.rules looks up each of them, and the server allows no more lookups than that.
function commit(ops) {
  if (window.__STOPPED) throw new Error("FIRESTORE (10.14.1) INTERNAL ASSERTION FAILED: Unexpected state");
  if (ops.filter((op) => op.isNew).length > 20) return Promise.reject(failure("permission-denied"));
  const missing = ops.find((op) => op.needs && !store.has(op.needs));
  if (missing) return window.__OFFLINE ? new Promise(() => {}) : Promise.reject(failure("not-found", `No document to update: ${missing.needs}`));
  if (!window.__OFFLINE && window.__REFUSE) return settle();
  ops.forEach((op) => op());
  notify();
  if (window.__SENT_TWICE && ops.some((op) => op.isNew)) return Promise.reject(failure("permission-denied"));
  return settle();
}
export const setDoc = (r, data, opts) => commit([setOp(r, data, opts)]);
export const updateDoc = (r, data) => commit([updateOp(r, data)]);
export const deleteDoc = (r) => commit([deleteOp(r)]);
export async function getDoc(r) {
  if (window.__OFFLINE && !store.has(r.path)) throw failure("unavailable", "Failed to get document because the client is offline.");
  return snapOf(r.path, store.get(r.path));
}
export async function getDocs(q) { return colSnap(q); }
export async function getDocsFromCache(q) {
  const copy = window.__COPY?.[q.path];
  if (!copy) return colSnap(q);
  const docs = copy.map(([id, data]) => snapOf(`${q.path}/${id}`, norm(data)));
  return { docs, size: docs.length, empty: !docs.length };
}
export async function getDocFromCache(r) {
  if (!store.has(r.path)) throw failure("unavailable", "Failed to get document from cache.");
  return snapOf(r.path, store.get(r.path));
}
export async function getDocFromServer(r) {
  if (window.__OFFLINE) throw failure("unavailable", "Failed to get document because the client is offline.");
  if (denied(r.path)) throw failure("permission-denied");
  return snapOf(r.path, store.get(r.path));
}
export const snapshotEqual = (a, b) => same(a.data(), b.data());
export const count = () => (docs) => docs.length;
export const sum = (field) => (docs) => docs.reduce((total, d) => total + d.data()[field], 0);
export async function getAggregateFromServer(q, spec) {
  const code = window.__OFFLINE ? "unavailable" : window.__TOTALS_ERROR;
  if (code) throw failure(code, "Failed to get aggregate from server.");
  const { docs } = colSnap(q);
  return { data: () => Object.fromEntries(Object.entries(spec).map(([name, of]) => [name, of(docs)])) };
}
function writer(ops) {
  const w = {
    set(r, d, o) { ops.push(setOp(r, d, o)); return w; },
    update(r, d) { ops.push(updateOp(r, d)); return w; },
    delete(r) { ops.push(deleteOp(r)); return w; },
  };
  return w;
}
export function writeBatch() {
  const ops = [];
  return Object.assign(writer(ops), { commit: () => commit(ops) });
}
export async function runTransaction(db, fn) {
  window.__txRuns++;
  if (window.__OFFLINE) throw failure("unavailable", "Failed to get document because the client is offline.");
  const ops = [];
  const tr = writer(ops);
  tr.get = getDocFromServer; // never a stale one
  const result = await fn(tr);
  if (window.__REFUSE) throw failure(window.__REFUSE);
  if (window.__HELD?.includes("answers")) await new Promise((resolve) => unanswered.push(resolve));
  ops.forEach((op) => op());
  notify();
  if (window.__ANSWER_LOST) throw failure("unavailable");
  return result;
}
