/* Runs dream-team-daily.html's own scripts in a Node VM with a stub DOM and
   the real data.bin / bio.json from disk, so the tests exercise the exact
   engine and layer the browser runs -- not a copy of them. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const zlib = require("zlib");

const ROOT = path.join(__dirname, "..");
const PAGE = path.join(ROOT, "dream-team-daily.html");

function inlineScripts(html) {
  const out = [];
  const re = /<script>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))) out.push(m[1]);
  return out;
}

/* An element that accepts whatever the game does to it. */
function stubEl(tag) {
  const el = {
    tagName: String(tag || "div").toUpperCase(), style: {}, dataset: {}, children: [],
    innerHTML: "", textContent: "", value: "", className: "", id: "",
    parentNode: null, firstChild: null, nextSibling: null, offsetWidth: 0,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    insertBefore(c) { this.children.push(c); c.parentNode = this; return c; },
    removeChild(c) { this.children = this.children.filter(x => x !== c); return c; },
    remove() {}, setAttribute() {}, getAttribute() { return null; }, removeAttribute() {},
    addEventListener() {}, removeEventListener() {}, focus() {}, blur() {}, select() {}, click() {},
    scrollIntoView() {}, closest() { return null; },
    querySelector() { return stubEl(); }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
  };
  return el;
}

function makeDocument() {
  const byId = new Map();
  const doc = {
    readyState: "complete", visibilityState: "visible", activeElement: null,
    body: stubEl("body"), documentElement: stubEl("html"), head: stubEl("head"),
    getElementById(id) { if (!byId.has(id)) { const e = stubEl(); e.id = id; byId.set(id, e); } return byId.get(id); },
    createElement: stubEl, createTextNode: t => ({ textContent: t }),
    querySelector() { return stubEl(); }, querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {},
  };
  return doc;
}

let DATA_BYTES = null, BIO_TEXT = null;
function files() {
  if (!DATA_BYTES) DATA_BYTES = fs.readFileSync(path.join(ROOT, "data.bin"));
  if (!BIO_TEXT) BIO_TEXT = fs.readFileSync(path.join(ROOT, "bio.json"), "utf8");
}

/* pako stand-in on top of node's zlib (unzip auto-detects zlib or gzip). */
const fakePako = {
  Inflate: class {
    constructor() { this.parts = []; this.err = 0; this.result = null; }
    push(chunk, end) { this.parts.push(Buffer.from(chunk)); if (end) this.result = zlib.unzipSync(Buffer.concat(this.parts)).toString(); }
  },
  inflate(u8) { return zlib.unzipSync(Buffer.from(u8)).toString(); },
};

function fakeFetch(url, over) {
  files();
  const DATA = (over && over.data) || DATA_BYTES, BIO = (over && over.bio) || BIO_TEXT;
  const u = String(url);
  if (u.endsWith("data.bin")) {
    let sent = false;
    return Promise.resolve({
      ok: true, status: 200,
      headers: { get: () => String(DATA.length) },
      body: { getReader: () => ({ read: () => Promise.resolve(sent ? { done: true } : (sent = true, { done: false, value: new Uint8Array(DATA) })) }) },
    });
  }
  if (u.endsWith("bio.json")) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(BIO)) });
  return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) });
}

/* Boots the page for a given instant and resolves once today's run exists.
   over: { data, bio } stand in for data.bin / bio.json, and steadyFrom for the
   date make_daily.py wrote, so past boards can be tried under today's rules. */
async function boot(nowMs, storage, over) {
  let html = fs.readFileSync(PAGE, "utf8");
  if (over && over.steadyFrom) html = html.replace(/var STEADY_FROM = "[^"]*";/, `var STEADY_FROM = "${over.steadyFrom}";`);
  const scripts = inlineScripts(html);
  const ls = storage || new Map();
  const timers = new Set();
  const ctx = {
    console: { log() {}, warn() {}, table() {}, error: (...a) => console.error(...a), info() {} },
    document: makeDocument(), navigator: { userAgent: "node" },
    location: { search: "", href: "http://localhost/dream-team-daily.html", hostname: "localhost" },
    localStorage: { getItem: k => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) },
    fetch: u => fakeFetch(u, over), pako: fakePako, performance: { now: () => Date.now() },
    setTimeout: (f, ms) => { const t = setTimeout(f, Math.min(ms || 0, 5)); timers.add(t); return t; },
    clearTimeout, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: f => setTimeout(f, 0),
    // The boot's team-code diagnostic waits on idle callbacks; never granting
    // one skips it (it only logs) and lets the test process exit.
    requestIdleCallback: () => 0,
    // scheduler.yield keeps the game's yieldToMain off MessageChannel, whose
    // open ports would keep the test process alive after the last test.
    scheduler: { yield: () => Promise.resolve() },
    MessageChannel, Intl, Date, Math, JSON, Promise, Uint8Array, Blob: class {}, URL,
    alert() {}, confirm() { return false; }, prompt() { return null; },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    scrollTo() {}, addEventListener() {}, open() {},
    crypto: require("crypto").webcrypto,
    __dtdNow: nowMs,
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const s of scripts) vm.runInContext(s, ctx, { filename: "dream-team-daily.html" });
  const get = expr => vm.runInContext(expr, ctx);
  const t0 = Date.now();
  while (!get("careerState && careerState.dailyDay")) {
    if (Date.now() - t0 > 120000) throw new Error("boot timed out");
    await new Promise(r => setTimeout(r, 20));
  }
  return { ctx, get, run: code => vm.runInContext(code, ctx), storage: ls };
}

/* The parts of a run that must match between two players. */
function snapshot(get) {
  return JSON.parse(get(`JSON.stringify({
    roster: careerState.roster,
    slots: careerState.slots.map(s => [s.name, s.order, s.rolledSeason]),
    next: careerState.nextGame,
    pending: careerState.cups[DTD.cup].pending,
    level: careerState.difficulty, cup: DTD.cup
  })`));
}

/* Plays the cup to the end with a fixed choice policy: one free-agent round
   after game 1 (a re-roll of the board), otherwise just play. Returns every
   opponent and result. */
function playOut(h) {
  const games = [];
  for (let i = 0; i < 20; i++) {
    if (h.get("!!careerState.dailyDone")) break;
    h.run("playNextGame()");
    games.push(JSON.parse(h.get(`JSON.stringify({
      opp: teams[1].map(p => [p.name, p.game]),
      you: teams[0].map(p => [p.name, p.game]),
      pA: pendingResult.pA, pB: pendingResult.pB, ot: pendingResult.otPeriods,
      slots: careerState.slots.map(s => [s.name, s.revealed])
    })`)));
    if (i === 0) {
      h.run("regenerateAllMysterySlots()");
      games[0].round1 = JSON.parse(h.get("JSON.stringify(careerState.slots.map(s => s.name))"));
    }
  }
  return { games, done: JSON.parse(h.get("JSON.stringify(careerState.dailyDone)")) };
}

module.exports = { boot, snapshot, playOut, PAGE, ROOT, inlineScripts };
