/* The early rules screen of the Dream Team game.   Run:  node --test tests/
   The rules are written twice in index.html: as plain markup, so they paint
   before data.bin is in, and in dtShowIntro(), which redraws them once it is.
   This fails if someone edits one and forgets the other. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const flat = s => s.replace(/\s+/g, " ").trim();

test("the rules in the page match what dtShowIntro() renders", () => {
  const page = html.match(/id="blitzMode"[^>]*>([\s\S]*?)<\/div>\s*<script data-dt-early>/)[1];
  let drawn = html.match(/el\.innerHTML = `(<div class="dt-intro">[\s\S]*?)`;/)[1];
  drawn = drawn.replace(/\$\{(DT_[A-Z]+)\}/g, (m, k) => html.match(new RegExp("^const " + k + "\\s*= (\\d+);", "m"))[1])
    .replace(/\$\{dt(Board|Stats)Html\(\)\}/g, "");
  const cut = s => flat(s.replace(/<(button|div) class="dt-b dt-again[\s\S]*?<\/\1>/, "[deal]"));
  assert.ok(cut(page).includes("[deal]"));
  assert.equal(cut(page), cut(drawn));
});

test("the early screen's scripts stay out of the generated pages' way", () => {
  // make_daily.py needs exactly one of these to rename; the gate must not add another
  assert.equal(html.split('data-hm-game="dreamteam"').length, 2);
  assert.equal(html.match(/<script data-dt-early>/g).length, 3);
});
