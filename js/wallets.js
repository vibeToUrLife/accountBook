// What is in each wallet: cash, a bank account, a credit card, an e-wallet. Pure functions.
//
// A wallet starts with what the user says is in it: `opening`, on the day `since`. From that
// day on its records and the transfers in and out of it count. What is dated earlier was in
// that amount already, so adding or changing it later moves nothing.
import { roundMoney } from "../utils.js?v=14";

export const KINDS = ["cash", "bank", "card", "ewallet"];

/** What is in each of the wallets today, by id. What is owed on a credit card is below zero. */
export function balancesOf(wallets, { transactions, transfers, today }) {
  const sums = new Map(wallets.map((w) => [w.id, { since: w.since || "", sum: Number(w.opening) || 0 }]));
  const add = (id, dateISO, amount) => {
    const wallet = sums.get(id);
    if (wallet && dateISO >= wallet.since && dateISO <= today) wallet.sum += amount;
  };
  for (const tx of transactions) if (tx.walletId) add(tx.walletId, tx.dateISO, tx.type === "expense" ? -tx.amount : tx.amount);
  for (const { fromId, toId, amount, dateISO } of transfers) {
    add(fromId, dateISO, -amount);
    add(toId, dateISO, amount);
  }
  return new Map([...sums].map(([id, { sum }]) => [id, roundMoney(sum)]));
}

/** The `opening` and `since` with which a wallet has `amount` in it today. */
export function startingWith(amount, id, data) {
  const already = balancesOf([{ id, opening: 0, since: data.today }], data).get(id); // what today's records did to it
  return { opening: roundMoney(amount - already), since: data.today };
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
 * The wallet that the latest record of a category went to: its id, "" if none was picked, or
 * undefined if nothing tells. `transactions` has the last added first.
 */
export function walletOfCategory(categoryId, wallets, transactions) {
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
 * one like it, else out of the bank. `from` or `to` may be known already, or that it is one
 * `of` a certain wallet. `transfers` has the last added first.
 */
export function likelyEnds({ from, to, of }, wallets, transfers) {
  const has = (id) => wallets.some((w) => w.id === id);
  const last = transfers.find((x) => has(x.fromId) && has(x.toId)
    && (!from || x.fromId === from) && (!to || x.toId === to) && (!of || x.fromId === of || x.toId === of));
  if (last) return { from: last.fromId, to: last.toId };

  const isBank = (w) => w.kind === "bank";
  const other = (id, fits) => (wallets.find((w) => w.id !== id && fits(w)) ?? wallets.find((w) => w.id !== id))?.id;
  if (of && wallets.some((w) => w.id === of && isBank(w))) from = of;
  else if (of) to = of;
  from ??= other(to, isBank);
  to ??= other(from, (w) => !isBank(w));
  return { from, to };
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
