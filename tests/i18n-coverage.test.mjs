// Guards against untranslated UI text: every string handed to t() / tr() in the
// JavaScript sources must have a Chinese entry, and so must every text in index.html.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { zh } from "../js/i18n.js";

const root = new URL("../", import.meta.url);
const has = (key) => Object.prototype.hasOwnProperty.call(zh, key);
const files = [
  new URL("app.js", root),
  ...readdirSync(new URL("js/features/", root)).map((f) => new URL(`js/features/${f}`, root)),
];

const STRING = String.raw`"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'`;
const keysOf = (matches) => [...matches].map((m) => (m[1] ?? m[2]).replace(/\\(["'])/g, "$1"));

// t("…"), and both strings of t(x ? "…" : "…").
function literalKeys() {
  const keys = new Set();
  for (const f of files) {
    const src = readFileSync(f, "utf-8");
    for (const key of keysOf(src.matchAll(new RegExp(String.raw`\btr?\(\s*(?:${STRING})`, "g")))) keys.add(key);
    for (const [, choice] of src.matchAll(/\btr?\(([^"'`(),]*(?:"[^"]*"\s*)?\?[^`(),]*?)[,)]/g)) {
      for (const key of keysOf(choice.matchAll(new RegExp(String.raw`[?:]\s*(?:${STRING})`, "g")))) keys.add(key);
    }
  }
  return keys;
}

test("every literal t() key in the sources has a Chinese translation", () => {
  const keys = literalKeys();
  assert.ok(keys.size > 200, `expected a large key set, got ${keys.size}`);
  assert.ok(keys.has("Enable Budget Alerts") && keys.has("Disable Budget Alerts") && keys.has("Withdraw") && keys.has("Deposit"), "ternaries are read too");
  assert.deepEqual([...keys].filter((key) => !has(key)), []);
});

test("keys chosen at runtime (day names) are translated too", () => {
  assert.deepEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].filter((key) => !has(key)), []);
});

test("every text in index.html has a Chinese translation", () => {
  const html = readFileSync(new URL("index.html", root), "utf-8")
    .replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/^[\s\S]*?<body/, "<body").replace(/<\/html>[\s\S]*$/, "");
  const missing = [];
  for (const [, key] of html.matchAll(/\s(?:placeholder|title|aria-label|alt)="([^"]+)"/g)) {
    if (/[a-z]{3}/i.test(key) && !key.includes("@") && !has(key)) missing.push(key);
  }
  const open = []; // the elements around the text being read
  let whole = 0; // how deep the element is whose markup is one key (data-i18n-html)
  for (const { 0: found, 1: close, 2: tag, 3: attributes, 4: text, index } of html.matchAll(/<(\/?)([a-z][\w-]*)([^>]*)>|([^<]+)/gi)) {
    if (text !== undefined) {
      const key = text.trim().replace(/&amp;/g, "&");
      const around = open.at(-1) ?? "";
      // The launch screen has its texts in both languages: lang="en" and lang="zh-CN".
      if (whole || !key || /\slang="en"/.test(around)) continue;
      if (/[a-z]{2}/i.test(key) && !(/\sdata-i18n(?=\s|$)/.test(around) && has(key))) missing.push(key);
    } else if (close) {
      if (open.length === whole) whole = 0;
      open.pop();
    } else if (!/\/$/.test(attributes) && !/^(br|hr|img|input|link|meta|source)$/i.test(tag)) {
      open.push(attributes);
      if (!whole && /\sdata-i18n-html/.test(attributes)) {
        whole = open.length;
        const key = html.slice(index + found.length, html.indexOf(`</${tag}>`, index)).replace(/\s+/g, " ").trim();
        if (!has(key)) missing.push(key);
      }
    }
  }
  assert.deepEqual(open, [], "the page is read to its end");
  assert.deepEqual(missing, []);
});

test("translations keep every {placeholder} of their English key", () => {
  const bad = [];
  for (const [k, v] of Object.entries(zh)) {
    const wanted = k.match(/\{\w+\}/g) || [];
    for (const ph of wanted) if (!v.includes(ph)) bad.push(`${k} → missing ${ph}`);
  }
  assert.deepEqual(bad, []);
});
