/* Team names of the 73-9 wheel.   Run:  node --test tests/franchises-739.test.js
   data.bin calls Philadelphia "Sixers" through 2023-24 and "76ers" since. A name
   the page does not know takes the whole team-season off the wheel. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "box_score_lab_roulette.html"), "utf8");
const src = html.match(/const NBA_FRANCHISES=\[[\s\S]*?\n\];/)[0] + html.match(/function gameMatchesFranchise\(g,abbr\)\{[\s\S]*?\n\}/)[0];
const TEAMS = ["Sixers", "76ers", "Nationals", "Hawks"];
const matches = new Function("TEAMS", "G", src + ";return gameMatchesFranchise;")(TEAMS, { TM: 0, SY: 1 });

test("both of Philadelphia's names in data.bin are Philadelphia", () => {
  for (const [team, year] of [[0, 2024], [1, 2025], [1, 2026], [1, 2027], [2, 1960]]) assert.ok(matches([team, year], "PHI"), TEAMS[team] + " " + year);
  assert.ok(!matches([3, 2026], "PHI"));
  assert.ok(!matches([1, 2026], "ATL"));
});
