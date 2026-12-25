/* Team names of the Dream Team game.   Run:  node --test tests/franchises.test.js
   A name in data.bin that the game does not know drops those games from the
   Franchise Cup. Boots dream-team-daily.html, so run `python make_daily.py`
   first, and do not commit that file: the Build daily workflow writes it. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { boot, ROOT } = require("./daily-harness.js");

test("index.html: every team name used since 2024-25 belongs to one franchise", { timeout: 600000 }, async () => {
  const src = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.match(src, /abbr:"PHI",[^\n]*"Sixers","76ers"/);
  // two days on: past the start date the daily has for "76ers" (see daily/layer.js)
  const h = await boot(Date.now() + 2 * 86400000);
  const names = JSON.parse(h.get(`JSON.stringify((() => { const o = {};
    for (const n of playerNames) for (const g of (playerIndex[n] || [])) if (g[G.SY] >= 2025) {
      const t = TEAMS[g[G.TM]]; if (!(t in o)) o[t] = NBA_FRANCHISES.filter(f => gameMatchesFranchise(g, f.abbr)).length;
    } return o; })())`));
  assert.equal(Object.keys(names).length, 30);
  for (const [t, n] of Object.entries(names)) assert.equal(n, 1, t);
});
