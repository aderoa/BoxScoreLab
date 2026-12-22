/* The early rules screen of the 73-9 game.   Run:  node --test tests/loading-739.test.js
   The rules paint while data.bin is still downloading. These fail if they get
   hidden behind the download again, or if an early banner tap starts a game. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "box_score_lab_roulette.html"), "utf8");
const count = s => html.split(s).length - 1;

test("the rules are visible from the start, with the bar in the Start button's row", () => {
  assert.match(html, /<div id="intro">/);
  const row = html.match(/<div class="center loading" id="startRow"[\s\S]*?\n    <\/div>/)[0];
  for (const id of ["startBtn", "progressLabel", "progressFill", "progressText"]) {
    assert.ok(row.includes(`id="${id}"`), id);
    assert.equal(count(`id="${id}"`), 1, id);
  }
  assert.equal(count("loadScreen"), 0);
});

test("data.bin is requested in one place only", () => {
  assert.equal(count('fetch("data.bin")'), 1);
});

// The real functions from the page, with the rest of the game stubbed.
function banner(lines) {
  const src = html.match(/let gameReady=false[\s\S]*?\n}\nfunction continueFeud[\s\S]*?\n}\n/)[0];
  const started = [];
  const window = { __FEUD_CONTINUE__: { a: { n: 1, score: {} }, b: { n: 2, score: {} } } };
  const buttons = lines.map(id => ({
    disabled: false, textContent: "Draft your next five", style: {},
    getBoundingClientRect: () => ({ width: 194 }), parentNode: { id: "chInboxLine-" + id },
  }));
  const document = {
    querySelectorAll: () => buttons,
    getElementById: id => (buttons.some(b => b.parentNode.id === id) ? {} : null),
  };
  const api = new Function("window", "document", "_knownFeuds", "_saveActiveChallenge", "startGame",
    src + "return {continueFeud,feudTapReady,fail(){loadFailed=true;labelFeudTap(null);}};")(window, document, () => [], () => {}, () => started.push(window.__CHALLENGE__.f.id));
  return { ...api, buttons, started };
}

test("a banner tap before the data is ready waits, then starts that series once", () => {
  const g = banner(["a", "b"]);
  g.continueFeud("a");
  g.continueFeud("b");
  assert.deepEqual(g.started, []);
  assert.deepEqual(g.buttons.map(b => b.disabled), [false, true]);
  g.feudTapReady();
  assert.deepEqual(g.started, ["b"]);
});

test("a series removed from the banner while loading does not start; later taps work", () => {
  const g = banner(["a", "b"]);
  g.continueFeud("a");
  g.buttons.shift();
  g.feudTapReady();
  assert.deepEqual(g.started, []);
  g.continueFeud("b");
  assert.deepEqual(g.started, ["b"]);
});

test("the tapped button says it will start; a failed load puts the text back", () => {
  const g = banner(["a", "b"]);
  const text = () => g.buttons.map(b => b.textContent);
  g.continueFeud("a");
  assert.deepEqual(text(), ["Starts when loaded", "Draft your next five"]);
  g.continueFeud("b");
  assert.deepEqual(text(), ["Draft your next five", "Starts when loaded"]);
  g.fail();
  g.continueFeud("a");
  assert.deepEqual(text(), ["Draft your next five", "Draft your next five"]);
  assert.deepEqual(g.started, []);
  assert.match(html, /loadFailed=true;labelFeudTap\(null\);\s*label\.textContent="Load failed"/);
});
