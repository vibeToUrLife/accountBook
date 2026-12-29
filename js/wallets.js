// What is in each wallet: cash, a bank account, a credit card, an e-wallet. Pure functions.
//
// A wallet starts with what the user says is in it: `opening`, on the day `since`. From then
// on its records and the transfers in and out of it count. What is dated earlier was in that
// amount already, so adding or changing it later moves nothing. So was what there was already
// of that day: `counted` has the ids.
import { addDays, dateFromISO, dateObjToISO, roundMoney } from "../utils.js?v=14";

export const KINDS = ["cash", "bank", "card", "ewallet"];

/** What is in each of the wallets today, by id. What is owed on a credit card is below zero. */
export function balancesOf(wallets, { transactions, transfers, today }) {
  const sums = new Map(wallets.map((w) => [w.id, { since: w.since || "", counted: new Set(w.counted), sum: Number(w.opening) || 0 }]));
  const add = (walletId, { id, dateISO }, amount) => {
    const wallet = sums.get(walletId);
    if (!wallet || dateISO < wallet.since || dateISO > today || (dateISO === wallet.since && wallet.counted.has(id))) return;
    wallet.sum += amount;
  };
  for (const tx of transactions) if (tx.walletId) add(tx.walletId, tx, tx.type === "expense" ? -tx.amount : tx.amount);
  for (const x of transfers) {
    add(x.fromId, x, -x.amount);
    add(x.toId, x, x.amount);
  }
  return new Map([...sums].map(([id, { sum }]) => [id, roundMoney(sum)]));
}

/**
 * What a wallet starts with when there is `opening` in it on `since`: with all there is of that
 * day, whatever wallet it is in. Then today's lunch can still be put into a new wallet: the
 * user counted the money after it. And with what there is of the week before, in case its date
 * turns out to be wrong and is corrected to that day.
 */
export function startingWith(opening, { transactions, transfers, today: since }) {
  const from = dateObjToISO(addDays(dateFromISO(since), -7));
  return { opening, since, counted: [...transactions, ...transfers].filter((x) => x.dateISO >= from && x.dateISO <= since).map((x) => x.id) };
}

/** All wallets together: { total, have, owed }. `owed`: on credit cards, already taken off the total. */
export function totalOf(wallets, balances) {
  const sum = (list) => roundMoney(list.reduce((all, w) => all + balances.get(w.id), 0));
  const inDebt = wallets.filter((w) => w.kind === "card" && balances.get(w.id) < 0);
  const total = sum(wallets);
  const owed = roundMoney(0 - sum(inDebt));
  return { total, owed, have: roundMoney(total + owed) };
}

/** The latest record that `fits`. One that was typed counts before those from a bank's statement: they say less about the next one that is typed. */
const latest = (transactions, fits) => transactions.find((tx) => !tx.bankKey && fits(tx)) ?? transactions.find(fits);

/**
 * The wallet for what a rule or a subscription adds: the one picked for it, "" if that was
 * deleted. One from before there were wallets follows its own latest record, and is undefined
 * while that is in none.
 */
export function walletOfMaker({ id, walletId }, wallets, transactions) {
  const isOwn = (tx) => tx.recurringRuleId === id || tx.id.startsWith(`sub_${id}_`);
  const picked = walletId ?? transactions.find((tx) => tx.walletId !== undefined && isOwn(tx))?.walletId;
  return picked === undefined || wallets.some((w) => w.id === picked) ? picked : "";
}

/**
 * The wallet that the latest record of a category went to: its id, "" if none was picked, or
 * undefined if nothing tells. `transactions` has the last added first.
 */
function walletOfCategory(categoryId, wallets, transactions) {
  const ids = new Set(["", ...wallets.map((w) => w.id)]);
  return latest(transactions, (tx) => tx.categoryId === categoryId && ids.has(tx.walletId))?.walletId;
}

/** The wallet a new record most likely goes to: the category's, else the one used last, else the first. */
export function likelyWallet(categoryId, wallets, transactions) {
  const ids = new Set(wallets.map((w) => w.id));
  return walletOfCategory(categoryId, wallets, transactions)
    ?? latest(transactions, (tx) => ids.has(tx.walletId))?.walletId
    ?? wallets[0]?.id;
}

/**
 * The two wallets a transfer is most likely between, as { from, to }: the same as in the last
 * one like it, else out of a bank. `from` and `to` may list the ids it can be, the likeliest
 * first; or it is one `of` a certain wallet. `transfers` has the last added first.
 */
export function likelyEnds({ from, to, of }, wallets, transfers) {
  const has = (id) => wallets.some((w) => w.id === id);
  const last = transfers.find((x) => x.fromId !== x.toId && has(x.fromId) && has(x.toId)
    && (!from || from.includes(x.fromId)) && (!to || to.includes(x.toId)) && (!of || x.fromId === of || x.toId === of));
  if (last) return { from: last.fromId, to: last.toId };

  const isBank = (id) => wallets.some((w) => w.id === id && w.kind === "bank");
  const ids = wallets.map((w) => w.id);
  if (of && isBank(of)) from = [of];
  else if (of) to = [of];
  from ??= [...ids.filter(isBank), ...ids.filter((id) => !isBank(id))];
  to ??= [...ids.filter((id) => !isBank(id)), ...ids.filter(isBank)];
  const start = from.find((id) => to.some((other) => other !== id));
  return { from: start, to: to.find((id) => id !== start) };
}

/** What was moved in a time: { sum, count }. `from` and `to` are the ids of the wallets that count, or undefined for all. */
export function movedIn({ from, to, period }, transfers) {
  const list = transfers.filter((x) => period.from <= x.dateISO && x.dateISO <= period.to && (!from || from.includes(x.fromId)) && (!to || to.includes(x.toId)));
  return { sum: roundMoney(list.reduce((sum, x) => sum + x.amount, 0)), count: list.length };
}

/** Marks what is a transfer in a list of records. A symbol: nothing that was saved can have it. */
export const TRANSFER = Symbol("transfer");

/**
 * What moved through a wallet, the latest first: its records, and the transfers as records
 * of it (`other` is the wallet at the other end).
 */
export function movementsOf(id, { transactions, transfers }) {
  const moved = transfers.filter((x) => x.fromId === id || x.toId === id).map((x) => {
    const out = x.fromId === id;
    return { [TRANSFER]: true, id: x.id, type: out ? "expense" : "revenue", amount: x.amount, dateISO: x.dateISO, note: x.note, createdAt: x.createdAt, other: { id: out ? x.toId : x.fromId, name: out ? x.toName : x.fromName } };
  });
  const added = (x) => x.createdAt?.toMillis?.() ?? Infinity; // no time yet: added a moment ago
  return [...transactions.filter((tx) => tx.walletId === id), ...moved]
    .sort((a, b) => (a.dateISO < b.dateISO ? 1 : a.dateISO > b.dateISO ? -1 : 0) || (added(a) === added(b) ? 0 : added(b) - added(a)));
}
