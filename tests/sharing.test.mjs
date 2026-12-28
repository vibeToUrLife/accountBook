// The code of an invitation, in whatever somebody types or pastes (js/features/sharing.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readCode } from "../js/features/sharing.js";

test("the code of an invitation is found in what was typed or pasted", () => {
  const CODE = "ABCDE2345Z";
  const en = "Let's keep one account book together. Open this link to join mine: https://accbook.vercel.app/#join=ABCDE2345Z\n\nIf you have the app on your home screen: open it, go to Settings → Shared Book → “I have a code” and type ABCDE-2345Z. It works once, for 3 days.";
  for (const typed of [
    CODE, "ABCDE-2345Z", " abcde 2345z ", "abcde–2345z", "a b c d e 2 3 4 5 z", "ABCDE-2345Z\n",
    "https://accbook.vercel.app/#join=ABCDE2345Z", "https://accbook.vercel.app/#join=ABCDE-2345Z", "https://accbook.vercel.app/?utm=x#join=abcde2345z&y=1",
    en, "输入 ABCDE-2345Z。只能用一次", "“ABCDE-2345Z”", "code: ABCDE-2345Z",
  ]) assert.equal(readCode(typed), CODE, typed);
});

test("anything else is no code", () => {
  for (const typed of ["", " ", "hello", "ABCDE", "ABCDE2345", "ABCDE2345ZZ", "https://accbook.vercel.app/", "ABCDE/2345Z", "ÀBCDE2345Z", "https://accbook.vercel.app/#join=../x", "https://accbook.vercel.app/#join="]) assert.equal(readCode(typed), "", typed);
});
