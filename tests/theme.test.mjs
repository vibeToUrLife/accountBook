// The colours that are needed before styles.css is there are written down elsewhere too:
// they must be the same ones, or the top of the screen blinks when the styles arrive.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const css = read("styles.css"), html = read("index.html");
const colours = (selector) => { const start = css.indexOf(`${selector} {`); return Object.fromEntries([...css.slice(start, css.indexOf("\n}", start)).matchAll(/--([\w-]+): (#\w+);/g)].map(([, name, colour]) => [name, colour])); };
const light = colours(":root"), dark = colours(':root[data-theme="dark"]');

test("the browser's bar has the header's colour from the start, in both themes", () => {
  assert.equal(html.match(/<meta name="theme-color" content="(#\w+)"/)[1], light["header-bg"]);
  assert.deepEqual(html.match(/meta\.content = theme === "dark" \? "(#\w+)" : "(#\w+)"/).slice(1), [dark["header-bg"], light["header-bg"]]);
  assert.equal(JSON.parse(read("manifest.json")).theme_color, dark["header-bg"]);
});

test("in the light theme the launch screen has the page's own ground", () => {
  assert.equal(html.match(/html\[data-theme="light"\] \.splash \{ --splash-colours: (#\w+);/)[1], light.bg);
});
