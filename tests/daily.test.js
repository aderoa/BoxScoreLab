/* Daily Dream Team tests.   Run:  node --test tests/
   The engine tests boot the generated page against the real data.bin, so run
   `python make_daily.py` first (the Build daily workflow does). */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const core = require("../daily/layer.js");
const { boot, snapshot, playOut, PAGE, ROOT, inlineScripts } = require("./daily-harness.js");

const Z = s => Date.parse(s);   // UTC instant

test("9 AM ET rollover, EST side (Nov/Dec)", () => {
  // 30 Nov 2026 is EST (UTC-5): 9:00 ET = 14:00 UTC
  assert.equal(core.dayKey(Z("2026-11-30T13:59:59Z")), "2026-11-29");
  assert.equal(core.dayKey(Z("2026-11-30T14:00:00Z")), "2026-11-30");
  assert.equal(core.dayKey(Z("2026-12-01T04:59:59Z")), "2026-11-30");   // 11:59 PM ET
  assert.equal(core.dayKey(Z("2026-12-01T05:00:00Z")), "2026-11-30");   // midnight ET, still before 9
  assert.equal(core.boardStart("2026-11-30"), Z("2026-11-30T14:00:00Z"));
});

test("9 AM ET rollover on both sides of spring forward (8 Mar 2026)", () => {
  // Sat 7 Mar is EST: board starts 14:00 UTC
  assert.equal(core.dayKey(Z("2026-03-07T13:59:00Z")), "2026-03-06");
  assert.equal(core.dayKey(Z("2026-03-07T14:00:00Z")), "2026-03-07");
  // Sun 8 Mar is EDT (clocks went forward at 2 AM): board starts 13:00 UTC
  assert.equal(core.dayKey(Z("2026-03-08T12:59:00Z")), "2026-03-07");
  assert.equal(core.dayKey(Z("2026-03-08T13:00:00Z")), "2026-03-08");
  assert.equal(core.boardStart("2026-03-07"), Z("2026-03-07T14:00:00Z"));
  assert.equal(core.boardStart("2026-03-08"), Z("2026-03-08T13:00:00Z"));
  // that board lasts 23 hours
  assert.equal(core.nextBoard(Z("2026-03-07T20:00:00Z")) - Z("2026-03-07T20:00:00Z"), 17 * 3600000);
});

test("9 AM ET rollover on both sides of fall back (1 Nov 2026)", () => {
  // Sat 31 Oct is EDT: 13:00 UTC
  assert.equal(core.dayKey(Z("2026-10-31T12:59:00Z")), "2026-10-30");
  assert.equal(core.dayKey(Z("2026-10-31T13:00:00Z")), "2026-10-31");
  // Sun 1 Nov is EST: 14:00 UTC. 13:30 UTC is 8:30 AM EST -> still Saturday's board
  assert.equal(core.dayKey(Z("2026-11-01T13:30:00Z")), "2026-10-31");
  assert.equal(core.dayKey(Z("2026-11-01T14:00:00Z")), "2026-11-01");
  assert.equal(core.boardStart("2026-11-01"), Z("2026-11-01T14:00:00Z"));
  // Saturday's board runs 25 hours
  assert.equal(core.boardStart("2026-11-01") - core.boardStart("2026-10-31"), 25 * 3600000);
});

test("weekday -> level", () => {
  const want = { "2026-11-30": "easy", "2026-12-01": "easy", "2026-12-02": "normal",
    "2026-12-03": "normal", "2026-12-04": "hard", "2026-12-05": "hard", "2026-12-06": "hof" };
  for (const [d, lv] of Object.entries(want)) assert.equal(core.levelFor(d), lv, d);
});

test("day -> cup rotates through all five", () => {
  const seq = [0, 1, 2, 3, 4].map(i => core.cupFor(core.addDays("2026-11-30", i)));
  assert.deepEqual(seq, ["franchise", "states", "college", "continents", "decades"]);
  assert.equal(core.cupFor("2026-12-05"), "franchise");
  assert.equal(core.cupFor("2026-11-29"), "decades");
  assert.equal(core.cupFor("2027-06-14"), core.cupFor(core.addDays("2027-06-14", 5)));
});

test("seeded generator: same label same stream, different label different stream", () => {
  const a = core.rng("2026-11-30|init"), b = core.rng("2026-11-30|init"), c = core.rng("2026-12-01|init");
  const xa = [], xb = [], xc = [];
  for (let i = 0; i < 50; i++) { xa.push(a()); xb.push(b()); xc.push(c()); }
  assert.deepEqual(xa, xb);
  assert.notDeepEqual(xa, xc);
  assert.ok(xa.every(v => v >= 0 && v < 1));
});

test("the page never carries the Worker's injection literals in its CSS/JS", () => {
  const html = fs.readFileSync(PAGE, "utf8");
  const layer = fs.readFileSync(path.join(ROOT, "daily", "layer.js"), "utf8")
    + fs.readFileSync(path.join(ROOT, "daily", "layer.css"), "utf8");
  for (const bad of ["<body", "</head", "</style", "</script", "<!--"])
    assert.ok(!layer.toLowerCase().includes(bad), "layer contains " + bad);
  assert.ok(html.includes("<title>Daily Dream Team: Beat the 1992 Dream Team Every Day | HoopsMatic</title>"));
  assert.ok(html.includes('<link rel="canonical" href="https://hoopsmatic.com/dream-team-game/daily">'));
  assert.ok(html.includes('<meta property="og:url" content="https://hoopsmatic.com/dream-team-game/daily">'));
  assert.ok(html.includes('data-hm-game="dreamteamdaily"'));
  assert.equal(inlineScripts(html).length, 2);
});

// ---- engine: real data, real game code ----------------------------------
const MON = Z("2026-11-30T15:00:00Z");   // Monday board, Franchise, Easy
const TUE = Z("2026-12-01T15:00:00Z");   // Tuesday board, States, Easy

test("same day: identical roster, free agents, opponents and results across two runs", { timeout: 600000 }, async () => {
  const a = await boot(MON);
  const sa = snapshot(a.get), pa = playOut(a);
  const b = await boot(MON + 5 * 3600000);   // a different player later the same board
  const sb = snapshot(b.get), pb = playOut(b);
  assert.equal(sa.cup, "franchise");
  assert.equal(sa.level, "easy");
  assert.equal(sa.roster.length, 12);
  assert.equal(sa.slots.length, 5);
  assert.deepEqual(sa, sb);
  assert.ok(pa.games.length >= 3, "a run plays at least three games");
  assert.deepEqual(pa, pb);
  assert.ok(pa.done && typeof pa.done.cupWon === "boolean");
  assert.ok(pa.done.cupWon || pa.done.l === 3);
});

test("different days differ", { timeout: 600000 }, async () => {
  const a = await boot(MON), c = await boot(TUE);
  const sa = snapshot(a.get), sc = snapshot(c.get);
  assert.equal(sc.cup, "states");
  assert.notDeepEqual(sa.roster, sc.roster);
  assert.notDeepEqual(sa.slots, sc.slots);
});

test("a reload resumes the run; the main game's keys are never touched", { timeout: 600000 }, async () => {
  const storage = new Map([["bsl_career_v13", "MAIN-CAREER"], ["bsl_best_records_v1", "MAIN-BEST"],
                           ["dt_lb_id", "MAIN-ID"], ["dt_lb_name", "MAIN-NAME"]]);
  const a = await boot(MON, storage);
  const first = snapshot(a.get);
  a.run("playNextGame()");
  const mid = a.get("JSON.stringify(careerState)");
  const b = await boot(MON + 60000, storage);           // reload
  assert.equal(b.get("JSON.stringify(careerState)"), mid);
  assert.deepEqual(snapshot(b.get).roster, first.roster);
  playOut(b);
  const c = await boot(MON + 120000, storage);          // reload after the end
  assert.ok(c.get("!!careerState.dailyDone"));
  assert.equal(c.get("careerScreen"), "dailyend");
  assert.equal(storage.get("bsl_career_v13"), "MAIN-CAREER");
  assert.equal(storage.get("bsl_best_records_v1"), "MAIN-BEST");
  assert.equal(storage.get("dt_lb_id"), "MAIN-ID");
  assert.equal(storage.get("dt_lb_name"), "MAIN-NAME");
  for (const k of storage.keys())
    assert.ok(/^(bsl_daily_|dtd_lb_)/.test(k) || ["bsl_career_v13", "bsl_best_records_v1", "dt_lb_id", "dt_lb_name"].includes(k), "unexpected key " + k);
  const stats = JSON.parse(storage.get("bsl_daily_stats_v1"));
  assert.equal(Object.keys(stats.days).length, 1);
  assert.equal(stats.days["2026-11-30"].done, true);
});

/* Philadelphia is "Sixers" in data.bin up to 2023-24 and "76ers" after that.
   The daily counts the second name only from the date make_daily.py wrote. */
const FROM = (fs.readFileSync(PAGE, "utf8").match(/var PHI_76ERS_FROM = "(\d{4}-\d\d-\d\d)";/) || [])[1];
const noonish = day => core.boardStart(day) + 3 * 3600000;
const phiGames = h => JSON.parse(h.get(`JSON.stringify((() => {
  let old = 0, recent = 0, missed = 0; const who = new Set();
  for (const n of playerNames) for (const g of (playerIndex[n] || [])) {
    if (!isPlayableGame(g)) continue;
    const phi = gameMatchesFranchise(g, "PHI"), t = String(TEAMS[g[G.TM]] || "").trim();
    if (t === "76ers") { who.add(n); if (phi) recent++; else missed++; }
    else if (phi) old++;
  }
  const inPool = new Set(cupCandidates("franchise", "PHI"));
  return { old, recent, missed, players: who.size, inPool: [...who].filter(n => inPool.has(n)).length };
})())`));

test("the daily leaves boards before the start date alone and counts 76ers from it", { timeout: 600000 }, async () => {
  assert.ok(FROM, "make_daily.py wrote a start date");
  const before = phiGames(await boot(noonish(core.addDays(FROM, -1))));
  const after = phiGames(await boot(noonish(FROM)));
  assert.ok(after.players >= 51);
  assert.equal(before.recent, 0);
  assert.ok(before.inPool < before.players);
  assert.equal(after.missed, 0);
  assert.equal(after.inPool, after.players);
  assert.equal(after.old, before.old);
});

test("the daily has no 2026-27 rated cards, and every older rating is as in index.html", { timeout: 600000 }, async () => {
  const src = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const seasons = JSON.parse(src.match(/const GR_SEASONS=(\[.*?\]);/)[1]);
  const full = JSON.parse(src.match(/const GR_DATA=(\{.*\});?\n/)[1]);
  const at = seasons.indexOf("2026-27");
  assert.ok(at > 0);
  const want = {};
  for (const n in full) {
    const kept = full[n].split(",").filter(b => +b.split(":")[0] !== at);
    if (kept.length) want[n] = kept.join(",");
  }
  assert.notDeepEqual(want, full, "index.html has 2026-27 cards");
  const h = await boot(MON);
  assert.deepEqual(JSON.parse(h.get("JSON.stringify(GR_DATA)")), want);
  assert.equal(h.get('Object.keys(GR_DATA).filter(n => dtSeasonsOf(n).some(e => e.season === "2026-27")).length'), 0);
});
