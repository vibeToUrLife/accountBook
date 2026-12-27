// Unit tests for js/follow-records.js: from when on to ask for changes, and whether the
// phone and the server have the same records.
// Run with: node --test (from the project root)
import { test } from "node:test";
import assert from "node:assert/strict";
import { completeUntil, sameTotals } from "../js/follow-records.js";

const time = (iso) => iso && { toMillis: () => Date.parse(iso) };
/** Documents as the Firebase SDK hands them out. */
const docsOf = (...records) => records.map((data) => ({ get: (field) => data[field] }));
const changed = (...times) => docsOf(...times.map(([createdAt, updatedAt]) => ({ createdAt: time(createdAt), updatedAt: time(updatedAt) })));
const from = (docs, now = "2026-12-27T09:00:00Z") => new Date(completeUntil(docs, Date.parse(now))).toISOString();

test("completeUntil: the start of the day of the last change, an hour early", () => {
  assert.equal(from(changed(["2026-12-01T10:00:00Z"], ["2026-12-20T10:00:00Z"], ["2026-12-05T10:00:00Z"])), "2026-12-20T00:00:00.000Z");
  assert.equal(from(changed(["2026-12-01T10:00:00Z", "2026-12-24T23:59:00Z"], ["2026-12-20T10:00:00Z"])), "2026-12-24T00:00:00.000Z", "an old one changed later");
  assert.equal(from(changed(["2026-12-20T00:30:00Z"])), "2026-12-19T00:00:00.000Z", "just after midnight");
});

test("completeUntil: records without a time, not yet on the server, or from the future", () => {
  assert.equal(from(changed(["2026-12-20T10:00:00Z"], [null], [null, null], [undefined])), "2026-12-20T00:00:00.000Z");
  assert.equal(from([...changed(["2026-12-20T10:00:00Z"]), ...docsOf({ createdAt: "2026-12-26", updatedAt: 5 })]), "2026-12-20T00:00:00.000Z", "a time that isn't one");
  assert.equal(from(changed(["2026-12-20T10:00:00Z"], ["2031-01-01T00:00:00Z"])), "2026-12-27T00:00:00.000Z", "today at the latest");
  assert.ok(completeUntil([], Date.now()) < 0, "nothing at all: from the beginning");
});

test("sameTotals: as many records, adding up to the same", () => {
  const amounts = (...list) => docsOf(...list.map((amount) => ({ amount })));
  assert.ok(sameTotals({ count: 3, sum: 0.6 }, amounts(0.1, 0.2, 0.3)), "0.1 + 0.2 + 0.3 is 0.6000000000000001 here");
  assert.ok(sameTotals({ count: 0, sum: 0 }, []));
  assert.ok(!sameTotals({ count: 2, sum: 0.6 }, amounts(0.1, 0.2, 0.3)), "one more here");
  assert.ok(!sameTotals({ count: 3, sum: 0.61 }, amounts(0.1, 0.2, 0.3)), "a cent");
  assert.ok(sameTotals({ count: 3, sum: 5 }, amounts(5, "7", undefined)), "only numbers count, as on the server");
});

test("sameTotals: ten thousand amounts, added up in another order", () => {
  const list = Array.from({ length: 10000 }, (_, i) => 100000000 + ((i * 7919) % 100003) / 100);
  const sum = [...list].sort((a, b) => a - b).reduce((a, b) => a + b, 0);
  const docs = docsOf(...list.map((amount) => ({ amount })));
  assert.ok(sameTotals({ count: list.length, sum }, docs));
  assert.ok(!sameTotals({ count: list.length, sum: sum + 100 }, docs));
});
