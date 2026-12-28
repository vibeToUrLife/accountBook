// Tests for ../firestore.rules against the Firestore emulator.
// Run:  cd firestore-tests && npm ci && npm test   (needs Java for the emulator)
// Named *.spec.mjs so the app's own `node --test` (repo root) doesn't pick it up.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import {
  doc, setDoc, updateDoc, getDoc, getDocs, deleteDoc, collection, query, orderBy, where,
  writeBatch, runTransaction, serverTimestamp, deleteField, increment, Timestamp,
} from "firebase/firestore";

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-accountbook",
    firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") },
  });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

const as = (uid) => env.authenticatedContext(uid).firestore();
const anonymous = () => env.unauthenticatedContext().firestore();
// A record exactly as the app writes it (saveTransaction in app.js).
const record = (fields = {}) => ({
  categoryId: "c1", categoryName: "Food", type: "expense", amount: 12.5,
  note: "lunch", noteLower: "lunch", tags: [], dateISO: "2026-10-31",
  receiptCount: 0, createdAt: serverTimestamp(), ...fields,
});
// Put data in place without going through the rules.
const seed = (path, data) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), path), data));

test("the owner can add, read, change and delete their records", async () => {
  const db = as("alice");
  const ref = doc(db, "users/alice/transactions/t1");
  await assertSucceeds(setDoc(ref, record()));
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(setDoc(ref, { receiptCount: 2 }, { merge: true }));
  await assertSucceeds(setDoc(ref, { amount: 20, note: "dinner", updatedAt: serverTimestamp() }, { merge: true }));
  await assertSucceeds(deleteDoc(ref));
});

test("the app's own write patterns pass", async () => {
  const db = as("alice");
  // Record + photos in one batch, as when a record is saved with photos.
  const batch = writeBatch(db);
  batch.set(doc(db, "users/alice/transactions/t1"), record({ receiptCount: 1 }));
  batch.set(doc(db, "users/alice/transactions/t1/receipts/p1"), { dataUrl: "data:image/jpeg;base64,AAAA", createdAt: serverTimestamp() });
  await assertSucceeds(batch.commit());
  // The listeners' query.
  await assertSucceeds(getDocs(query(collection(db, "users/alice/transactions"), orderBy("createdAt", "desc"))));
  await assertSucceeds(getDocs(collection(db, "users/alice/transactions/t1/receipts")));
  // Recurring catch-up: read the rule, write the month's record, mark the rule.
  await seed("users/alice/recurring/r1", { categoryId: "c1", type: "expense", amount: 1200, note: "rent", dayOfMonth: 31, startISO: "2026-08-01" });
  await assertSucceeds(runTransaction(db, async (tr) => {
    const rule = await tr.get(doc(db, "users/alice/recurring/r1"));
    const month = await tr.get(doc(db, "users/alice/transactions/rec_r1_2026-10"));
    if (!rule.exists() || month.exists()) throw new Error("unexpected state");
    tr.set(doc(db, "users/alice/transactions/rec_r1_2026-10"), record({ amount: 1200, note: "rent", recurringRuleId: "r1", dateISO: "2026-10-31" }));
    tr.set(doc(db, "users/alice/recurring/r1"), { lastPostedMonth: "2026-10" }, { merge: true });
  }));
  // Settings, as saved from the Settings screen.
  await assertSucceeds(setDoc(doc(db, "users/alice/settings/preferences"), { currencySymbol: "RM" }, { merge: true }));
});

test("nobody else can read or write a user's data", async () => {
  await seed("users/alice/transactions/t1", record());
  await seed("users/alice/categories/c1", { name: "Food" });
  await seed("users/alice/transactions/t1/receipts/p1", { dataUrl: "data:image/jpeg;base64,AAAA" });
  for (const db of [as("bob"), anonymous()]) {
    await assertFails(getDoc(doc(db, "users/alice/transactions/t1")));
    await assertFails(getDocs(collection(db, "users/alice/transactions")));
    await assertFails(setDoc(doc(db, "users/alice/transactions/t2"), record()));
    await assertFails(deleteDoc(doc(db, "users/alice/transactions/t1")));
    await assertFails(getDoc(doc(db, "users/alice/categories/c1")));
    await assertFails(setDoc(doc(db, "users/alice/categories/c2"), { name: "x" }));
    await assertFails(getDoc(doc(db, "users/alice/transactions/t1/receipts/p1")));
    await assertFails(getDoc(doc(db, "users/alice/settings/preferences")));
  }
});

test("records with the wrong shape are rejected", async () => {
  const db = as("alice");
  const bad = [
    { amount: "50" }, { amount: 0 }, { amount: -5 },
    { type: "gift" }, { dateISO: "31/10/2026" }, { dateISO: 20261031 },
    { categoryId: 7 }, { note: "x".repeat(501) },
  ];
  for (const [i, fields] of bad.entries()) {
    await assertFails(setDoc(doc(db, `users/alice/transactions/bad${i}`), record(fields)));
  }
  const missing = record();
  delete missing.categoryId;
  await assertFails(setDoc(doc(db, "users/alice/transactions/nocat"), missing));
});

test("an update that would break a record is rejected", async () => {
  await seed("users/alice/transactions/t1", record());
  const db = as("alice");
  await assertFails(setDoc(doc(db, "users/alice/transactions/t1"), { amount: "abc" }, { merge: true }));
  await assertFails(setDoc(doc(db, "users/alice/transactions/t1"), { type: "other" }, { merge: true }));
  await assertFails(updateDoc(doc(db, "users/alice/transactions/t1"), { amount: "abc" }));
});

test("a change to a record deleted meanwhile fails as \"not found\", and doesn't bring it back", async () => {
  const db = as("alice");
  const gone = doc(db, "users/alice/transactions/gone");
  await assert.rejects(updateDoc(gone, { note: "edited" }), { code: "not-found" });
  // A photo added to it: neither the photo nor the count.
  const photo = doc(db, "users/alice/transactions/gone/receipts/p1");
  const batch = writeBatch(db);
  batch.set(photo, { dataUrl: "data:image/jpeg;base64,AAAA" });
  batch.update(gone, { receiptCount: increment(1) });
  await assert.rejects(batch.commit(), { code: "not-found" });
  await assertFails(setDoc(gone, { note: "edited" }, { merge: true })); // this one would
  await assertFails(updateDoc(doc(as("bob"), "users/alice/transactions/gone"), { note: "edited" }));
  assert.equal((await getDoc(gone)).exists(), false);
  assert.equal((await getDoc(photo)).exists(), false);
});

// Firebase sends a write again when the connection dropped before the phone heard that it
// had arrived. The app deletes an item together with this note of it.
const remove = (db, ref) => {
  const batch = writeBatch(db);
  batch.delete(ref);
  batch.set(doc(db, "users/alice/deleted", ref.id), { at: serverTimestamp() });
  return batch.commit();
};

test("a new item sent again doesn't undo a change, or bring back what was deleted", async () => {
  const db = as("alice");
  for (const [list, item] of Object.entries({
    transactions: record(),
    categories: { name: "Food", budget: 0, createdAt: serverTimestamp() },
    savingsGoals: { name: "Japan", target: 3000, contributions: [], createdAt: serverTimestamp() },
    transfers: { fromId: "w1", toId: "w2", amount: 50, dateISO: "2026-10-01", createdAt: serverTimestamp() },
  })) {
    const ref = doc(collection(db, `users/alice/${list}`));
    await assertSucceeds(setDoc(ref, item));
    await assertSucceeds(updateDoc(ref, { amount: 99, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(ref, item));
    assert.equal((await getDoc(ref)).data().amount, 99);
    await assertSucceeds(remove(db, ref));
    await assertFails(setDoc(ref, item));
    assert.equal((await getDoc(ref)).exists(), false);
  }
});

test("a bank statement is added in large batches; sent again, all of a batch is refused", async () => {
  const db = as("alice");
  const refs = Array.from({ length: 200 }, (_, i) => doc(collection(db, `users/alice/${i % 9 ? "transactions" : "transfers"}`)));
  // As addItems() in app.js does it: the server's time as `createdAt` only for the last one.
  const add = () => {
    const batch = writeBatch(db);
    refs.forEach((ref, i) => batch.set(ref, record({ bankKey: `k${i}`, ...(i === 199 ? {} : { createdAt: new Date(), updatedAt: serverTimestamp() }) })));
    return batch.commit();
  };
  await assertSucceeds(add());
  // Another device changes one and deletes another, then the first one sends them again.
  await assertSucceeds(updateDoc(refs[1], { amount: 99, updatedAt: serverTimestamp() }));
  await assertSucceeds(remove(db, refs[2]));
  await assertFails(add());
  await assertSucceeds(remove(db, refs[199]));
  await assertFails(add());
  assert.equal((await getDoc(refs[1])).get("amount"), 99);
  assert.equal((await getDoc(refs[2])).exists(), false);
  // What Undo writes: with each deletion its note.
  const undo = writeBatch(db);
  for (const ref of refs.slice(3, 199)) {
    undo.delete(ref);
    undo.set(doc(db, "users/alice/deleted", ref.id), { at: serverTimestamp() });
  }
  await assertSucceeds(undo.commit());
  // isSentAgain() looks up every item with the server's time, and the server allows 20.
  const many = (n) => {
    const batch = writeBatch(db);
    for (let i = 0; i < n; i++) batch.set(doc(collection(db, "users/alice/transactions")), record());
    return batch.commit();
  };
  await assertSucceeds(many(20));
  await assertFails(many(21));
});

test("photos sent again are not counted twice", async () => {
  const db = as("alice");
  const tx = doc(collection(db, "users/alice/transactions"));
  await assertSucceeds(setDoc(tx, record()));
  const photos = Array.from({ length: 8 }, (_, i) => doc(collection(tx, "receipts"), `00${i}_${doc(collection(tx, "receipts")).id}`));
  const add = () => {
    const batch = writeBatch(db);
    for (const photo of photos) batch.set(photo, { dataUrl: "data:image/jpeg;base64,AAAA", createdAt: serverTimestamp() });
    batch.update(tx, { receiptCount: increment(photos.length) });
    return batch.commit();
  };
  await assertSucceeds(add());
  await assertFails(add());
  assert.equal((await getDoc(tx)).data().receiptCount, 8);
  await assertSucceeds(remove(db, photos[0]));
  await assertFails(setDoc(photos[0], { dataUrl: "data:image/jpeg;base64,AAAA", createdAt: serverTimestamp() }));
});

test("Undo, a restored backup, and paying a renewal again after Undo still work", async () => {
  const db = as("alice");
  const ref = doc(collection(db, "users/alice/transactions"));
  const undo = (data) => {
    const batch = writeBatch(db);
    batch.set(ref, data);
    batch.delete(doc(db, "users/alice/deleted", ref.id));
    return batch.commit();
  };
  await assertSucceeds(setDoc(ref, record()));
  const { createdAt } = (await getDoc(ref)).data();
  await assertSucceeds(remove(db, ref));
  await assertSucceeds(undo(record({ createdAt })));
  await assertSucceeds(remove(db, ref));
  await assertSucceeds(undo(record())); // added offline, so it had no time yet
  await assertSucceeds(remove(db, ref));
  await assertSucceeds(setDoc(ref, record({ createdAt }))); // a version of the app without these notes

  // A whole batch of records, all of them deleted since the backup. (A rule may look up 20 documents.)
  const ids = Array.from({ length: 240 }, () => doc(collection(db, "users/alice/transactions")));
  const notes = writeBatch(db);
  for (const { id } of ids) notes.set(doc(db, "users/alice/deleted", id), { at: serverTimestamp() });
  await assertSucceeds(notes.commit());
  const restore = writeBatch(db);
  for (const r of ids) restore.set(r, record({ createdAt }));
  await assertSucceeds(restore.commit());

  for (const id of ["sub_s1_2026-11-05", "rec_r1_2026-11"]) {
    const payment = doc(db, "users/alice/transactions", id);
    for (let i = 0; i < 2; i++) {
      await assertSucceeds(setDoc(payment, record()));
      await assertSucceeds(setDoc(payment, record())); // two phones
      await assertSucceeds(remove(db, payment));
    }
  }
});

test("the note of a deletion holds the server's time and nothing else, for its owner", async () => {
  const note = (uid) => doc(as(uid), "users/alice/deleted/x1");
  await assertFails(setDoc(note("alice"), { at: new Date() }));
  await assertFails(setDoc(note("alice"), { at: serverTimestamp(), name: "x" }));
  await assertFails(setDoc(note("bob"), { at: serverTimestamp() }));
  await assertSucceeds(setDoc(note("alice"), { at: serverTimestamp() }));
  await assertFails(getDoc(note("bob")));
  await assertSucceeds(getDocs(collection(as("alice"), "users/alice/deleted")));
  await assertSucceeds(deleteDoc(note("alice")));
});

test("the currency label is limited to 5 characters", async () => {
  const db = as("alice");
  await assertSucceeds(setDoc(doc(db, "users/alice/settings/preferences"), { currencySymbol: "RM" }));
  await assertFails(setDoc(doc(db, "users/alice/settings/preferences"), { currencySymbol: "<img src=x>" }));
  await assertFails(setDoc(doc(db, "users/alice/settings/preferences"), { currencySymbol: 5 }));
});

test("receipt photos must be JPEGs, as the app makes them", async () => {
  await seed("users/alice/transactions/t1", record());
  const db = as("alice");
  const photo = (dataUrl) => setDoc(doc(collection(db, "users/alice/transactions/t1/receipts")), { dataUrl });
  await assertSucceeds(photo(`data:image/jpeg;base64,${"A".repeat(600000)}`)); // a big one
  for (const other of [42, "", "data:,", "https://example.com/x.jpg", "data:text/html;base64,AAAA"]) await assertFails(photo(other));
});

test("the other collections work for their owner", async () => {
  const db = as("alice");
  for (const name of ["categories", "savingsGoals", "targets", "recurring", "templates", "debts", "subscriptions", "wallets", "transfers"]) {
    await assertSucceeds(setDoc(doc(db, `users/alice/${name}/x1`), { name: "test", amount: 1 }));
    await assertSucceeds(getDocs(collection(db, `users/alice/${name}`)));
    await assertSucceeds(deleteDoc(doc(db, `users/alice/${name}/x1`)));
  }
});

// ─── A book for several people ───

const CODE = "K7QMXW3R9T";
const invitation = (fields = {}) => ({ book: "alice", from: "Alice", createdAt: serverTimestamp(), ...fields });
const daysAgo = (days) => Timestamp.fromMillis(Date.now() - days * 24 * 60 * 60 * 1000);

/** Comes in with a code, as the app does it: the invitation is used up by it. */
function join(db, uid, { book = "alice", code = CODE, uses = code, ...member } = {}) {
  const batch = writeBatch(db);
  batch.set(doc(db, `users/${book}/members/${uid}`), { name: "Bob", code, joinedAt: serverTimestamp(), ...member });
  batch.set(doc(db, `users/${uid}/books/${book}`), { name: "Alice", joinedAt: serverTimestamp() });
  if (uses) batch.delete(doc(db, `invites/${uses}`));
  return batch.commit();
}

/** Alice's book, with Bob in it. */
async function letBobIn() {
  await seed("users/alice/members/bob", { name: "Bob", code: CODE, joinedAt: daysAgo(1) });
  return as("bob");
}

test("an invitation lets one person into the book, once", async () => {
  await seed("users/alice/transactions/t1", record());
  await assertSucceeds(setDoc(doc(as("alice"), "invites", CODE), invitation()));
  const bob = as("bob");
  await assertFails(getDoc(doc(bob, "users/alice/transactions/t1")));
  assert.equal((await assertSucceeds(getDoc(doc(bob, "invites", CODE)))).get("from"), "Alice");
  await assertSucceeds(join(bob, "bob"));
  await assertSucceeds(getDoc(doc(bob, "users/alice/transactions/t1")));
  // The code is used up, for others and for the same person.
  assert.equal((await getDoc(doc(bob, "invites", CODE))).exists(), false);
  await assertFails(join(as("carol"), "carol"));
  await assertFails(join(as("carol"), "carol", { uses: null }));
  await assertSucceeds(deleteDoc(doc(bob, "users/alice/members/bob")));
  await assertFails(join(bob, "bob"));
  await assertFails(getDoc(doc(bob, "users/alice/transactions/t1")));
});

test("an invitation can't be used for anything else", async () => {
  await seed(`invites/${CODE}`, invitation({ createdAt: daysAgo(1) }));
  await seed("invites/OLDOLDOLD1", invitation({ createdAt: daysAgo(3.01) }));
  await seed("invites/CAROLS0001", invitation({ book: "carol", createdAt: daysAgo(1) }));
  const bob = as("bob");
  await assertFails(join(bob, "bob", { uses: null })); // it would stay open
  await assertFails(join(bob, "bob", { uses: "OLDOLDOLD1" }));
  await assertFails(join(bob, "bob", { code: "OLDOLDOLD1" }));
  await assertFails(join(bob, "bob", { code: "CAROLS0001" })); // to somebody else's book
  await assertFails(join(bob, "bob", { code: "NOSUCHCODE" }));
  await assertFails(join(bob, "bob", { name: "" }));
  await assertFails(join(bob, "bob", { name: "x".repeat(41) }));
  await assertFails(join(bob, "bob", { role: "owner" }));
  await assertFails(join(bob, "bob", { joinedAt: daysAgo(1) }));
  await assertFails(join(anonymous(), "bob"));
  // Two people with one code.
  const two = writeBatch(bob);
  for (const uid of ["bob", "carol"]) two.set(doc(bob, `users/alice/members/${uid}`), { name: uid, code: CODE, joinedAt: serverTimestamp() });
  two.delete(doc(bob, "invites", CODE));
  await assertFails(two.commit());
  // A code for a book he is in already, used to get into another one.
  await seed("users/carol/members/bob", { name: "Bob", code: "BBBBBBBBBB", joinedAt: daysAgo(1) });
  await assertFails(join(bob, "bob", { code: "CAROLS0001" }));
  // Nor by the owner, to put somebody in without asking.
  await assertFails(setDoc(doc(as("alice"), "users/alice/members/bob"), { name: "Bob", code: CODE, joinedAt: serverTimestamp() }));
  await assertSucceeds(join(bob, "bob"));
});

test("only the owner of a book invites to it, and nobody can look for invitations", async () => {
  const [alice, bob] = [as("alice"), await letBobIn()];
  await assertFails(setDoc(doc(bob, "invites", CODE), invitation()));
  await assertFails(setDoc(doc(anonymous(), "invites", CODE), invitation()));
  await assertFails(setDoc(doc(alice, "invites/short"), invitation()));
  await assertFails(setDoc(doc(alice, "invites", CODE), invitation({ from: 5 })));
  await assertFails(setDoc(doc(alice, "invites", CODE), invitation({ createdAt: Timestamp.fromMillis(Date.now() + 1e9) })));
  await assertFails(setDoc(doc(alice, "invites", CODE), invitation({ note: "x" })));
  await assertSucceeds(setDoc(doc(alice, "invites", CODE), invitation()));
  await assertFails(setDoc(doc(alice, "invites", CODE), invitation())); // it can't be made to last longer
  await assertSucceeds(getDocs(query(collection(alice, "invites"), where("book", "==", "alice"))));
  await assertFails(getDocs(collection(alice, "invites")));
  await assertFails(getDocs(query(collection(as("carol"), "invites"), where("book", "==", "alice"))));
  await assertFails(getDoc(doc(anonymous(), "invites", CODE)));
  await assertFails(deleteDoc(doc(as("carol"), "invites", CODE)));
  await assertSucceeds(deleteDoc(doc(alice, "invites", CODE)));
});

test("who was let in can do in the book what the owner can", async () => {
  const bob = await letBobIn();
  await seed("users/alice/transactions/t1", record());
  await assertSucceeds(getDocs(query(collection(bob, "users/alice/transactions"), orderBy("createdAt", "desc"))));
  await assertSucceeds(setDoc(doc(bob, "users/alice/transactions/t2"), record({ by: "bob", receiptCount: 1 })));
  await assertSucceeds(setDoc(doc(bob, "users/alice/transactions/t2/receipts/p1"), { dataUrl: "data:image/jpeg;base64,AAAA", createdAt: serverTimestamp() }));
  await assertSucceeds(getDocs(collection(bob, "users/alice/transactions/t2/receipts")));
  await assertSucceeds(updateDoc(doc(bob, "users/alice/transactions/t1"), { amount: 20, updatedAt: serverTimestamp() }));
  await assertSucceeds(remove(bob, doc(bob, "users/alice/transactions/t1")));
  for (const list of ["categories", "savingsGoals", "targets", "recurring", "templates", "debts", "subscriptions", "wallets", "transfers"]) {
    await assertSucceeds(setDoc(doc(bob, `users/alice/${list}/x`), { name: "x", createdAt: serverTimestamp() }));
    await assertSucceeds(getDocs(query(collection(bob, `users/alice/${list}`), orderBy("createdAt", "asc"))));
    await assertSucceeds(deleteDoc(doc(bob, `users/alice/${list}/x`)));
  }
  await assertSucceeds(setDoc(doc(bob, "users/alice/settings/preferences"), { currencySymbol: "RM" }, { merge: true }));
  await assertSucceeds(getDocs(collection(bob, "users/alice/members")));
  // The same checks as for the owner.
  await assertFails(setDoc(doc(bob, "users/alice/transactions/t3"), record({ amount: "12" })));
  await assertFails(setDoc(doc(bob, "users/alice/transactions/t1"), record())); // deleted: sent again
  await assertFails(setDoc(doc(bob, "users/alice/anything/x"), { a: 1 }));
});

test("the largest batches the app writes pass for who was let in, too", async () => {
  const bob = await letBobIn();
  const refs = Array.from({ length: 450 }, (_, i) => doc(bob, `users/alice/transactions/r${i}`));
  const batchOf = (write) => { const batch = writeBatch(bob); refs.forEach((ref, i) => write(batch, ref, i)); return batch.commit(); };
  const refs100 = refs.slice(0, 100);
  // A bank statement: only the last one of a batch is looked up, see isSentAgain().
  const add = writeBatch(bob);
  refs100.forEach((ref, i) => add.set(ref, record({ createdAt: i === 99 ? serverTimestamp() : daysAgo(0) })));
  await assertSucceeds(add.commit());
  await assertSucceeds(batchOf((batch, ref) => batch.set(ref, record({ createdAt: daysAgo(0) }))));
  await assertSucceeds(batchOf((batch, ref) => batch.update(ref, { categoryName: "Food & drinks", updatedAt: serverTimestamp() })));
  // Ten new items, each looked up, and the look at who writes.
  const ten = writeBatch(bob);
  for (let i = 0; i < 10; i++) ten.set(doc(collection(bob, "users/alice/debts")), { person: "x", createdAt: serverTimestamp() });
  await assertSucceeds(ten.commit());
  const gone = writeBatch(bob);
  for (const ref of refs.slice(0, 225)) {
    gone.delete(ref);
    gone.set(doc(bob, "users/alice/deleted", ref.id), { at: serverTimestamp() });
  }
  await assertSucceeds(gone.commit());
});

test("who else is in a book: everybody in it sees it, the owner decides", async () => {
  const [alice, bob, carol] = [as("alice"), await letBobIn(), as("carol")];
  await seed("users/alice/members/dan", { name: "Dan", code: "AAAAAAAAAA", joinedAt: daysAgo(1) });
  await assertFails(getDocs(collection(carol, "users/alice/members")));
  await assertFails(deleteDoc(doc(carol, "users/alice/members/bob")));
  await assertFails(deleteDoc(doc(bob, "users/alice/members/dan")));
  await assertFails(updateDoc(doc(bob, "users/alice/members/dan"), { name: "x" }));
  await assertFails(updateDoc(doc(bob, "users/alice/members/bob"), { joinedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(bob, "users/alice/members/bob"), { name: "Bobby" }));
  await assertSucceeds(updateDoc(doc(alice, "users/alice/members/bob"), { name: "Bob" }));
  await assertSucceeds(deleteDoc(doc(bob, "users/alice/members/bob"))); // leaves
  await assertFails(getDocs(collection(bob, "users/alice/members")));
  await assertSucceeds(deleteDoc(doc(alice, "users/alice/members/dan"))); // is taken out
  await assertFails(getDocs(collection(as("dan"), "users/alice/transactions")));
});

test("being in a book opens nothing else of its owner, and nothing of who came in", async () => {
  const [alice, bob] = [as("alice"), await letBobIn()];
  await seed("users/alice/books/carol", { name: "Carol" });
  await seed("users/bob/transactions/t1", record());
  await assertFails(getDocs(collection(bob, "users/alice/books")));
  await assertFails(setDoc(doc(bob, "users/alice/books/x"), { name: "x" }));
  await assertFails(getDoc(doc(bob, "users/carol/transactions/t1")));
  await assertFails(getDoc(doc(alice, "users/bob/transactions/t1")));
  await assertFails(getDocs(collection(alice, "users/bob/books")));
  await assertSucceeds(getDocs(collection(bob, "users/bob/books")));
});

// ─── Reminders ───

const device = (fields = {}) => ({
  uid: "alice", book: "alice", endpoint: "https://web.push.apple.com/abc", p256dh: "B".repeat(87), auth: "a".repeat(22),
  lang: "zh", zone: "Asia/Kuala_Lumpur", days: 1, since: "2026-11-02", updatedAt: serverTimestamp(), ...fields,
});

test("a phone that wants reminders is only seen and changed by its account", async () => {
  const [alice, bob] = [as("alice"), as("bob")];
  const ref = (db) => doc(db, "devices/d1");
  await assertSucceeds(getDoc(ref(alice))); // not there yet
  await assertSucceeds(setDoc(ref(alice), device()));
  await assertSucceeds(setDoc(ref(alice), device({ days: 3 }), { merge: true }));
  await assertSucceeds(getDoc(ref(alice)));
  for (const db of [bob, anonymous()]) {
    await assertFails(getDoc(ref(db)));
    await assertFails(deleteDoc(ref(db)));
    await assertFails(setDoc(ref(db), device({ uid: "bob", book: "bob" })));
    await assertFails(getDocs(collection(db, "devices")));
  }
  await assertFails(setDoc(ref(alice), device({ uid: "bob" })));
  await assertFails(setDoc(doc(bob, "devices/d2"), device()));
  await assertSucceeds(deleteDoc(ref(alice)));
});

test("a phone is only reminded of a book its account can use", async () => {
  const other = doc(as("carol"), "devices/d3");
  await assertFails(setDoc(other, device({ uid: "carol" })));
  const bob = await letBobIn();
  await assertSucceeds(setDoc(doc(bob, "devices/d2"), device({ uid: "bob" })));
});

test("what is kept of a phone has the shape the app writes", async () => {
  const ref = doc(as("alice"), "devices/d1");
  const wrong = [{ endpoint: "http://web.push.apple.com/abc" }, { endpoint: "https://a b" }, { endpoint: `https://${"x".repeat(1000)}` }, { p256dh: 1 },
    { auth: "a".repeat(41) }, { lang: "de" }, { zone: "x".repeat(61) }, { days: 2 }, { updatedAt: daysAgo(1) }, { name: "x" },
    { since: "yesterday" }, { since: "2026-11-02x" }, { since: 5 }, { since: ["2026-11-02"] }];
  for (const fields of wrong) await assertFails(setDoc(ref, device(fields)));
  await assertSucceeds(setDoc(ref, device({ since: deleteField() }), { merge: true }));
});

test("what a phone was told is only written by the server", async () => {
  const alice = as("alice"), ref = doc(alice, "devices/d1");
  await assertFails(setDoc(ref, device({ told: "x" })));
  await seed("devices/d1", { ...device(), updatedAt: daysAgo(1), told: "abc!" });
  await assertSucceeds(setDoc(ref, device({ days: 3 }), { merge: true })); // it is left as it is
  for (const told of ["abc", "", ["x"], deleteField()]) await assertFails(setDoc(ref, device({ told }), { merge: true }));
  await assertFails(setDoc(ref, device()), "without it, the phone would hear everything again");
  await assertSucceeds(deleteDoc(ref));
  await assertSucceeds(setDoc(ref, device()));
});

test("anything else is denied", async () => {
  const db = as("alice");
  await assertFails(setDoc(doc(db, "users/alice/secrets/x"), { a: 1 }));
  await assertFails(getDocs(collection(db, "users/alice/secrets")));
  await assertFails(setDoc(doc(db, "users/alice"), { a: 1 }));
  await assertFails(setDoc(doc(db, "users/alice/settings/other"), { a: 1 }));
  await assertFails(setDoc(doc(db, "public/x"), { a: 1 }));
  await assertFails(getDocs(collection(db, "users")));
});
