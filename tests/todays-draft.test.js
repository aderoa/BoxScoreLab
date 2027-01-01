/* Today's draft (index.html, between its today markers).   Run:  node --test tests/
   Its own two pieces of script run here in a Node VM against a pretend server;
   the real one has its tests in hoopsmatic-worker (dream-draft-server). */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");
const ROOT = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const parts = [...html.matchAll(/\/\*today\{\*\/([\s\S]*?)\/\*\}today\*\//g)].map(m => m[1]);
const early = parts.find(p => p.includes("function dtfOffset(")), main = parts.find(p => p.includes("async function dtfPump("));

test("everything of it is inside the markers, and neither generated page has any", () => {
  const rest = html.replace(/\/\*today\{\*\/[\s\S]*?\/\*\}today\*\//g, "");
  assert.ok(!/dtf[A-Z_-]|DTF|today\{|\}today/.test(rest));
  for (const f of ["dream-team-daily.html", "dream-team-studio.html"])
    assert.ok(!/DTF|dtfOpen|today\{/.test(fs.readFileSync(path.join(ROOT, f), "utf8")), f);
  for (const m of ["make_daily", "make_studio"]) {
    const out = execFileSync("python3", ["-B", "-c", `import sys; sys.path.insert(0, sys.argv[1]); import ${m}; sys.stdout.buffer.write(${m}.cut_today(open(sys.argv[1] + "/index.html", encoding="utf-8", newline="").read()).encode())`, ROOT], { maxBuffer: 1e8 });
    assert.ok(out.toString() === rest, m + ".py leaves exactly the rest");
  }
});

test("no literal tag that the Worker or the generators look for", () => {
  for (const p of parts) assert.ok(!/<body|<\/head|<\/style|<\/script|<!--/i.test(p));
});

const el = () => { const e = { dataset: {}, style: {}, innerHTML: "", textContent: "", hidden: false, classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
  setAttribute() {}, getAttribute: () => null, addEventListener() {}, appendChild() {}, focus() {}, contains: () => false, querySelector: () => null, isConnected: true }; return e; };
function page(server, now, open = () => [200, { day: DAY, now }]) {
  const store = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem(k, v) { m[k] = String(v); }, removeItem(k) { delete m[k]; } }; };
  const ids = {}, doc = { documentElement: { classList: { contains: () => true } }, body: el(), visibilityState: "visible", activeElement: null, addEventListener() {},
    getElementById: k => (k === "dtfOffer" || k === "dtfCardGo" ? null : ids[k] || (ids[k] = el())), querySelector: () => null, querySelectorAll: () => [], createElement: el };
  const asked = [];
  const box = { document: doc, location: { search: "", pathname: "/dream-team-game", hostname: "hoopsmatic.com" }, localStorage: store(), sessionStorage: store(), navigator: { onLine: true },
    window: { addEventListener() {}, scrollTo() {} }, console, AbortController, Intl, JSON, Math, Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } },
    setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 1)), clearTimeout, setInterval() {}, clearInterval() {},
    fetch: async (u, o) => { if (u.endsWith("/open")) { asked.push(["open"]); const a = open(); if (!a) throw new Error("gone"); return { status: a[0], json: async () => a[1] }; } const b = o.body ? JSON.parse(o.body) : null, w = u.split("/").pop(); asked.push([w, b]); const a = server(w, b, asked.length); if (!a) throw new Error("gone"); return { status: a[0], json: async () => a[1] }; } };
  const ctx = vm.createContext(box);
  vm.runInContext(`let DT = null; const DT_SQUAD = 12, DT_BOARD = 5, DT_VISIBLE = 5, DT_COUNTDOWN = 20, DT_TARGET = { G: 5, F: 4, C: 3 };
    const DT_CLUE_LABELS = ["A","B","C","D","E"], DT_CLUE_SHORT = DT_CLUE_LABELS, dtlbEsc = String, dtlbId = () => "device-one", dtIsPhone = () => false;
    function dtBoardLock() {} function dtShowIntro() {} function dtConfetti() {}`, ctx);
  vm.runInContext(early, ctx); vm.runInContext(main, ctx);
  return { run: s => vm.runInContext(s, ctx), asked };
}
const NOW = Date.parse("2027-02-10T18:00:00Z"), DAY = "2027-02-10";
const draft = (n, more) => ({ n, clues: n, done: false, must: false, unseen: 25, last: null, picked: [], cut: [], left: [], opp: [],
  board: [0, 1, 2, 3, 4].map(id => ({ id, p: "G", c: [null, null, null, null, null] })), ...more });
const wait = () => new Promise(r => setTimeout(r, 60));

test("the day changes at 9:00 AM Eastern, also on the days the clocks change", () => {
  const { run } = page(() => null, NOW), day = t => run(`dtfDay(Date.parse("${t}"))`);
  // 2027: summer time starts March 14 and ends November 7
  assert.equal(day("2027-03-13T13:59:59Z"), "2027-03-12"); assert.equal(day("2027-03-13T14:00:00Z"), "2027-03-13");
  assert.equal(day("2027-03-14T12:59:59Z"), "2027-03-13"); assert.equal(day("2027-03-14T13:00:00Z"), "2027-03-14");
  assert.equal(day("2027-11-06T12:59:59Z"), "2027-11-05"); assert.equal(day("2027-11-06T13:00:00Z"), "2027-11-06");
  assert.equal(day("2027-11-07T13:59:59Z"), "2027-11-06"); assert.equal(day("2027-11-07T14:00:00Z"), "2027-11-07");
  assert.equal(run('(dtfOpens("2027-03-14") - dtfOpens("2027-03-13")) / 3600000'), 23);
  assert.equal(run('(dtfOpens("2027-11-07") - dtfOpens("2027-11-06")) / 3600000'), 25);
});

test("an answer that never comes: the same move again, with the same number", async () => {
  let lost = 3;
  const p = page((w, b) => w === "start" ? [200, { day: DAY, now: NOW, draft: draft(0) }] : lost-- > 0 ? null : [200, { day: DAY, draft: draft(b.n + 1) }], NOW);
  await p.run("dtfOpen()"); p.run("dtfTap('cc')"); await wait();
  const moves = p.asked.filter(a => a[0] === "move").map(a => a[1]);
  assert.equal(moves.length, 4); assert.ok(moves.every(m => m.n === 0 && m.m === "cc"));
  assert.equal(p.run("DTFS.d.n + DTFS.net + DTFS.q.length"), "10");
});

test("a refused move is never sent again, and neither are the taps behind it", async () => {
  const p = page((w, b) => w === "start" ? [200, { day: DAY, now: NOW, draft: draft(0) }] : [200, { day: DAY, draft: draft(b.n + 1, { refused: "board full" }) }], NOW);
  await p.run("dtfOpen()"); p.run("dtfTap('cc'); dtfTap('s', 1); dtfTap('x', 2)"); await wait();
  assert.equal(p.asked.filter(a => a[0] === "move").length, 1);
  assert.equal(p.run("DTFS.q.length"), 0);
});

test("a move the server will not take, and a day that is over, stop it", async () => {
  for (const [status, j] of [[400, { error: "bad move number" }], [409, { error: "not today", day: "2027-02-11", now: NOW }], [404, { error: "not found" }]]) {
    const p = page(w => w === "start" ? [200, { day: DAY, now: NOW, draft: draft(0) }] : [status, j], NOW);
    await p.run("dtfOpen()"); p.run("dtfTap('cc')"); await wait(); p.run("dtfTap('cc')"); await wait();
    assert.equal(p.asked.filter(a => a[0] === "move").length, 1); assert.equal(p.run("DTFS.net"), "ended");
  }
});

test("the page holds back what the server would refuse", async () => {
  const p = page((w, b) => w === "start" ? [200, { day: DAY, now: NOW, draft: draft(0, { unseen: 8 }) }] : null, NOW);
  await p.run("dtfOpen()");
  p.run("for (let i = 0; i < 9; i++) dtfTap('cc')"); assert.equal(p.run("DTFS.q.length"), 5);
  p.run("DTFS.q = []; dtfTap('x', 0); dtfTap('x', 1); dtfTap('x', 0)");        // 13 cards for 12 places: one cut to spare
  assert.equal(p.run("DTFS.q.join()"), "x0"); p.run("DTFS = null");
});

test("server down: it says to try again later, and nothing is left open", async () => {
  const p = page(() => null, NOW);
  await p.run("dtfOpen()"); assert.equal(p.run("DTFS"), null); assert.match(p.run("DTF.msg"), /try again later/); assert.equal(p.run("DTF.opening"), false);
});

test("the server says open or closed; the answer is remembered through an outage", async () => {
  let says = [404, { error: "not found" }];
  const p = page((w, b) => says[0] === 404 ? says : w === "start" ? [200, { day: DAY, now: NOW, draft: draft(0) }] : [200, { day: DAY, draft: draft(b.n + 1) }], NOW, () => says);
  const on = () => p.run("DTF.on");
  assert.equal(on(), false, "nothing shows before the server has said it is open"); await wait(); assert.equal(on(), false);
  assert.equal(p.run("dtfCardHtml()"), "");
  says = [200, { day: DAY, now: NOW }]; await p.run("dtfAskOpen()"); assert.equal(on(), true);
  says = [503, {}]; await p.run("dtfAskOpen()"); assert.equal(on(), true, "an error is not a closure");
  says = null; await p.run("dtfAskOpen()"); assert.equal(on(), true, "nor is an outage");
  says = [200, { day: DAY, now: NOW }]; await p.run("dtfOpen()"); assert.equal(p.run("DTFS.phase"), "board");
  says = [404, { error: "not found" }]; p.run("dtfTap('cc'); dtfTap('cc')"); await wait();
  assert.equal(p.asked.filter(a => a[0] === "move").length, 1, "closed in the middle: not sent again");
  assert.equal(p.run("DTFS.shut"), true); assert.equal(on(), false); assert.equal(p.run("localStorage.getItem('dtf_on_v1')"), "0");
});
