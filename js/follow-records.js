// The records of an account that has thousands of them, for far fewer reads.
//
// Firebase counts a read for every document a listener begins with, again each time the
// app was away for half an hour, and the free plan has 50,000 a day for everybody
// together: an account with 10,000 records could use that up in five visits. So once all of
// them are on the phone, the phone's own copy is the list, and the server is asked only for
// what happened since: what was added (`createdAt`), changed (`updatedAt`) or deleted (the
// notes in `deleted`). That is why whatever writes a record sets one of these to the
// server's time.
//
// Then the two are compared: how many records there are, and what they add up to. It costs
// a read per thousand. If it isn't the same, all of them are read again; so they are once a
// week, whatever the comparison says.
import { readSetting, saveSetting } from "../utils.js?v=14";

const MANY = 1000; // with fewer, a listener for all of them is simpler, and cheap enough
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/**
 * The time up to which nothing is missing, when these records are all there are now: the
 * start of the day of the last change. An hour is taken off, as a write can show up a little
 * later than its own time. A record can also claim to be from the future: its time came out
 * of a restored backup, or from a phone whose clock is wrong.
 */
export function completeUntil(docs, now) {
  let last = 0;
  for (const d of docs) {
    for (const at of [d.get("createdAt"), d.get("updatedAt")]) if (typeof at?.toMillis === "function") last = Math.max(last, at.toMillis());
  }
  return Math.floor((Math.min(last, now) - HOUR) / DAY) * DAY;
}

/** Whether these are as many records as the server has, and add up to the same. */
export function sameTotals({ count, sum }, docs) {
  if (docs.length !== count) return false;
  let here = 0;
  for (const d of docs) {
    const amount = d.get("amount");
    if (typeof amount === "number") here += amount;
  }
  // Fractions added up in another order differ in their last digits.
  return Math.abs(here - sum) < 0.005 + Math.abs(sum) * 1e-11;
}

export function createFollowRecords(ctx) {
  const { firestore, userCollections, allChangesSent } = ctx;
  const { doc, onSnapshot, query, orderBy, startAfter, Timestamp, getDocsFromCache, getDocFromCache, getDocFromServer, snapshotEqual, countAndSum } = firestore;

  /** Does what onSnapshot() does, for the list of the account's records. */
  return function followRecords(records, options, onNext, onError) {
    const key = `accountBook.recordsHere.${ctx.uid}`;
    let kept = null; // { since, read }: the phone has all there was at `since`; all were last read at `read`
    let stops = []; // ends each listener
    let parts = null; // what happened since, as the server tells it: { added, changed, deleted }
    let base = new Map(); // the records as the phone had them before that
    let gone = new Set(); // deleted elsewhere, but the phone's copy hasn't heard of it
    let news = []; // changes that the screen hasn't been told
    let looking = 0; // records being looked up
    let comparedAt = 0; // when they last were as the server has them
    let checking = false;
    let refused = false; // whether the server won't answer this: see giveUp()
    let timer = null;

    function keep(value) {
      kept = value;
      saveSetting(key, value && JSON.stringify(value));
    }

    function listenTo(target, onSnap, onFail) {
      stops.push(onSnapshot(target, options, onSnap, onFail));
    }

    function stopAll() {
      for (const stop of stops.splice(0)) stop();
      parts = null;
      gone.clear();
      news = [];
    }

    /** Whether a week has passed since all of them were read. */
    function weekOld() {
      return !(Math.abs(Date.now() - kept.read) < 7 * DAY);
    }

    /** Listens to all of them. With many, only until they are here. */
    function readAll() {
      stopAll();
      listenTo(records, (snap) => {
        onNext(snap);
        if (refused || snap.metadata.fromCache || snap.metadata.hasPendingWrites) return;
        if (snap.size < MANY) {
          if (kept) keep(null);
          return;
        }
        comparedAt = Date.now();
        keep({ since: completeUntil(snap.docs, comparedAt), read: comparedAt });
        if (readSetting(key)) goOnFrom(snap.docs); // else nothing stays on this device: the usual way
      }, onError);
    }

    /** Listens to all of them for good: trying again would read them all over and over. */
    function giveUp() {
      refused = true;
      readAll();
    }

    /** Goes on from these, which the phone has, with what happened since. */
    function goOnFrom(docs) {
      stopAll();
      base = new Map(docs.map((d) => [d.id, d]));
      const since = Timestamp.fromMillis(kept.since);
      const follow = (list, field, onChange) => {
        const part = { docs: [], inStep: false };
        // Not where(): a change whose time the server hasn't set yet would be left out.
        listenTo(query(list, orderBy(field), startAfter(since)), (snap) => {
          part.docs = snap.docs;
          part.inStep = !snap.metadata.fromCache;
          snap.docChanges().forEach(onChange);
          clearTimeout(timer);
          timer = setTimeout(update, 0); // the other parts hear of the same change right after
        }, giveUp);
        return part;
      };
      const onRecord = ({ type, doc: record }) => {
        if (type === "removed") lookUp(record.id);
        else if (!base.has(record.id) || !snapshotEqual(base.get(record.id), record)) news.push(record);
      };
      parts = {
        added: follow(records, "createdAt", onRecord),
        changed: follow(records, "updatedAt", onRecord),
        deleted: follow(userCollections(ctx.uid).deleted, "at", ({ type, doc: note }) => {
          if (type === "removed") return lookUp(note.id); // Undo
          if (!base.delete(note.id)) return;
          gone.add(note.id);
          news.push(note);
        }),
      };
    }

    function list() {
      const all = new Map(base);
      for (const part of [parts.added, parts.changed]) {
        for (const record of part.docs) all.set(record.id, record);
      }
      return [...all.values()];
    }

    function tell() {
      const docs = list();
      const changes = news;
      news = [];
      onNext({
        docs, size: docs.length, empty: !docs.length, docChanges: () => changes,
        metadata: { fromCache: !comparedAt, hasPendingWrites: false },
      });
    }

    function update() {
      if (!parts || looking) return;
      if (news.length) tell();
      if (Object.values(parts).every((part) => part.inStep)) check();
    }

    /** It is in a part no longer: it was deleted, or the server refused what was done to it. */
    async function lookUp(id) {
      looking += 1;
      const found = await getDocFromCache(doc(records, id)).catch(() => null);
      looking -= 1;
      if (found?.exists()) base.set(id, found);
      else if (base.delete(id) && !found) gone.add(id); // the copy never heard of it: the server knows
      news.push(id);
      update();
    }

    /** In step with the server: tells the phone's copy what is gone, and compares the two. */
    async function check() {
      if (checking) return;
      checking = true;
      try {
        do {
          for (const id of gone) {
            const found = await getDocFromServer(doc(records, id));
            gone.delete(id);
            if (!found.exists()) continue;
            base.set(id, found); // it is there again
            news.push(id);
            update();
          }
          if (parts && Math.abs(Date.now() - comparedAt) > DAY / 2) await compare();
        } while (gone.size);
      } catch (err) {
        // Without a connection: the next time it is in step, or the app is opened.
        if (!["unavailable", "deadline-exceeded"].includes(err.code)) giveUp();
      }
      checking = false;
    }

    async function compare() {
      if (weekOld()) return readAll();
      for (let tries = 0; tries < 3; tries++) {
        // Something may be on its way, from here or to here.
        if (tries) await new Promise((resolve) => setTimeout(resolve, 2000));
        if (!(await allChangesSent(10000))) return;
        const server = await countAndSum(records, "amount");
        if (!parts || gone.size) return;
        const docs = list();
        if (!sameTotals(server, docs)) continue;
        comparedAt = Date.now();
        keep({ since: completeUntil(docs, comparedAt), read: kept.read });
        return tell();
      }
      readAll();
    }

    try {
      kept = JSON.parse(readSetting(key));
    } catch {
      // not readable: as if there were nothing
    }
    if (!Number.isFinite(kept?.since) || weekOld()) return readAll();
    getDocsFromCache(records).then((snap) => {
      if (snap.size < MANY) return readAll();
      goOnFrom(snap.docs);
      news = snap.docs;
      update();
    }).catch(readAll);
  };
}
