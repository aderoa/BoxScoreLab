/* "Best possible squad" in the 73-9 game.   Run:  node --test tests/best-squad-739.test.js
   The real page script with the real data.bin. The search is checked against every
   legal five, arranged by allocateSlots itself (the search has its own faster way),
   and the results screen is read back in each situation a player can be in. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm"), zlib = require("zlib");
const file = f => path.join(__dirname, "..", f);
const html = fs.readFileSync(file("box_score_lab_roulette.html"), "utf8");
const json = f => JSON.parse(fs.readFileSync(file(f), "utf8"));

let seed = 739; const random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const el = () => ({ classList: { add() {}, remove() {}, toggle() {} }, style: {}, addEventListener() {}, remove() {}, appendChild() {}, querySelector: () => el(), focus() {} });
const els = {}, store = {}, posts = []; let server = null;
const page = {
  console: { log() {}, warn() {}, error() {} }, performance, setTimeout, clearTimeout, AbortController, URLSearchParams, TextEncoder,
  navigator: {}, location: { search: "", hash: "", href: "" }, addEventListener() {}, alert() {}, matchMedia: () => ({ matches: true }),
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  document: { getElementById: id => els[id] || (els[id] = el()), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: el, body: el(), documentElement: el() },
  fetch: async (url, o) => {
    const body = o && o.body && JSON.parse(o.body);
    if (/\/game\/verify/.test(url)) { if (!server) throw new Error("offline"); return { json: async () => server(body) }; }
    posts.push([url.replace(/^https:\/\/[^/]+/, ""), body]); return { ok: true, json: async () => ({ perfect: { day: [], week: [], alltime: [] }, day: [], week: [], alltime: [] }) };
  },
};
page.window = page; vm.createContext(page);
const run = c => vm.runInContext(c, page);
page.random = random; run("Math.random=random");
{
  const src = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("function buildGroups("));
  run(src.slice(0, src.lastIndexOf("(async function(){")));   // everything but the loader, whose work is done here
  page.raw = JSON.parse(zlib.unzipSync(fs.readFileSync(file("data.bin"))).toString("utf8")); page.bio = json("bio.json"); page.sal = json("salaries.json"); page.pos = json("positions.json");
  run(`TEAMS=raw.t;POS=raw.p;playerIndex=raw.d;playerNames=Object.keys(playerIndex).sort();
  bio.filter(r=>playerIndex[r[0]]&&playerIndex[r[0]].length>=20).forEach((r,i)=>{bioByName[r[0]]=i});
  for(const e0 of sal.entries){const e=[e0[0],(e0[1]|0)+1,e0[2],e0[3],e0[4]];if(bioByName.hasOwnProperty(e[0])&&playerIndex[e[0]].some(g=>g[G.SY]===e[1]&&isPlayableGame(g)))salaryEntries.push(e);}
  POS_PROFILE=pos.players;
  for(const n of playerNames)if(playerIndex[n].some(g=>g[G.SY]===2016&&isPlayableGame(g)&&gameMatchesFranchise(g,"GSW")))WAR2016.add(n);
  buildGroups(); fireConfetti=()=>{}; lbShowSetNameLink=()=>{};
  function sign(list,spins){roster=[];rolledGroups=[];pickedNames=new Set();respinSpent=(spins||0)*RESPIN_COST;remaining=BUDGET-respinSpent;
    for(const [key,name] of list){const g=GROUP_BY_KEY[key],p=g.players.find(x=>x.name===name);remaining-=p.cost;rolledGroups.push(g);pickedNames.add(normName(name));
      roster=allocateSlots(roster.filter(Boolean).concat([{...materializePick(g,p),pct:p.pct}]));}}
  function deal(n,spins){usedKeys=new Set();const list=[];let left=BUDGET-spins*RESPIN_COST;
    while(list.length<n){const g=GROUPS[Math.floor(random()*GROUPS.length)];if(usedKeys.has(g.key)||!hasEnoughBench(g)||!hasNoUnaffordableStar(g))continue;usedKeys.add(g.key);
      const o=draftable(g).filter(p=>!list.some(x=>normName(x[1])===normName(p.name))&&left-p.cost>=globalMinPlayerCost()*(SLOTS-list.length-1));if(!o.length)continue;
      const p=weightedPick(o);left-=p.cost;list.push([g.key,p.name]);}
    sign(list,spins);}
  function swapSeats(a,b){[roster[a],roster[b]]=[roster[b],roster[a]];roster.forEach((p,s)=>{if(p)p.slot=s});}`);
}
// Any stronger legal five, the squad with these keys left out. Arranged by allocateSlots.
page.count = 0;
run(`function beaten(yr,over){const own=roster.filter(Boolean).map(p=>p.key+p.name).sort().join(),budget=effectiveBudget()+1,n=rolledGroups.length,pk=[];let hits=0;
  const L=rolledGroups.map(g=>draftable(g).map(p=>({p,cost:p.cost,r:p.rating,id:normName(p.name),k:g.key+p.name})));
  (function go(k,cost,tal){
    if(k===n){count++;if(teamTalentPts(tal)+1.5<=over||pk.map(x=>x.k).sort().join()===own)return;
      if(lineupStrength(serverLineup(pk.map(x=>x.p),yr))>over+1e-9)hits++;return;}
    next:for(const x of L[k]){if(cost+x.cost>budget)continue;for(let i=0;i<k;i++)if(pk[i].id===x.id)continue next;pk[k]=x;go(k+1,cost+x.cost,tal+x.r);}
  })(0,0,0);return hits}`);
const beaten = (yr, over) => run(`beaten(${yr},${over})`);
const REPORTED = JSON.stringify([["NYK|2002", "Mark Jackson"], ["CLE|2004", "LeBron James"], ["HOU|2022", "Garrison Mathews"], ["PHX|2013", "Luis Scola"], ["DET|2003", "Ben Wallace"]]);

// The game server's answer, in short.
const answer = (yr, more = {}) => body => {
  page.asked = body.picks;
  return JSON.parse(run(`(()=>{const l=serverLineup(asked.map(q=>({...GROUP_BY_KEY[q.key].players.find(p=>p.name===q.name)})),${yr}),pool=[buildGauntlet(),buildGauntlet(),buildGauntlet()],r=expectedRecord(l,pool),s=lineupStrength(l),v=wallResult(s,119.865);
    return JSON.stringify({ok:true,lineupStrength:s,record:{w:r.w,l:r.l,ppg:+r.ppg.toFixed(1),oppg:+r.oppg.toFixed(1)},vsWarriors:{winPct:+(v.winPct*100).toFixed(2),margin:+v.margin.toFixed(1)},bestPossible:null,token:'tok',
      scale:{bar:119.865,seasonYear:${yr ? '"start"' : '"end"'},opponents:pool.flat().map(lineupStrength)}})})()`), (k, v) => (k in more ? more[k] : v));
};
async function results() {
  posts.length = 0; run("_lbFetched=false;spinning=false;showResults()");
  for (let i = 0; i < 4000 && !/build v\d+/.test(els.results.innerHTML || ""); i++) await new Promise(r => setTimeout(r, 5));
  const h = els.results.innerHTML; await new Promise(r => setTimeout(r, 30));
  const pct = re => { const m = h.match(re); return m && (m[1][0] === "&" || m[1][0] === "<" ? 0 : parseFloat(m[1])); };
  return { h, banner: /Best possible squad!/.test(h), pct: pct(/war-main">([^%]+)%/), best: pct(/would win <b>([^%]+)%/), w: +h.match(/class="rv">(\d+)</)[1],
    bestW: +(h.match(/sim record <b>(\d+)/) || [])[1], tail: (h.match(/beats it\. (.*?)<\/div>/) || [])[1], perfect: posts.filter(p => p[0] === "/perfect").map(p => p[1]) };
}
const never = (r, name) => { assert.ok(r.best >= r.pct && r.bestW >= r.w, `${name}: best ${r.best}% ${r.bestW} wins, yours ${r.pct}% ${r.w}`); assert.doesNotMatch(r.h, /NaN|undefined|null/, name); };

test("the reported draft: no banner, a stronger squad with a higher win %", async () => {
  run(`sign(${REPORTED})`); server = answer(-1);
  const r = await results(); never(r, "reported");
  assert.equal(r.banner, false); assert.ok(Math.abs(r.pct - 11.11) < 0.02 && r.best > r.pct + 5); assert.equal(r.perfect.length, 0);
  page.count = 0; assert.ok(beaten(-1, run("lineupStrength(serverLineup(roster,-1))")) > 100); assert.equal(page.count, 584341);
});

test("against every legal five: nothing beats the best squad, and it is a legal one", () => {
  let banners = 0;
  for (let i = 0; i < 30; i++) {
    const yr = i % 2 ? 0 : -1; run(`deal(${i % 10 === 9 ? 3 + (i % 20 === 19) : 5},${i % 3 === 2 ? 1 + (i % 2) : 0})`);
    let f = page.found = run(`findBestSquad(${yr})`); assert.ok(f.proven);
    const top = f.best ? run(`lineupStrength(serverLineup(found.best,${yr}))`) : f.mine;
    if (f.best) { assert.ok(Math.abs(top - f.mine - f.edge) < 1e-9 && f.edge > 0); assert.ok(run("found.best.reduce((s,p)=>s+p.cost,0)<=effectiveBudget()+1&&new Set(found.best.map(p=>p.key)).size===rolledGroups.length&&new Set(found.best.map(p=>normName(p.name))).size===rolledGroups.length&&!found.best.some(p=>WAR2016.has(p.name))")); }
    assert.equal(beaten(yr, top), 0);
    if (f.best) {   // whoever signs that squad has the best possible one
      run("roster=[0,1,2,3,4].map(s=>found.best.find(p=>p.slot===s)||null)"); f = run(`findBestSquad(${yr})`);
    }
    assert.ok(f.proven && !f.best); banners++;
  }
  assert.equal(banners, 30);
});

test("the fast arrangement is the one allocateSlots makes", () => {
  assert.equal(run(`(()=>{let bad=0;for(let i=0;i<3000;i++){const n=3+i%3,g=shuffle(GROUPS.slice(0,200)).slice(0,n),ps=g.map(x=>draftable(x)[Math.floor(random()*draftable(x).length)]),yr=i%2?0:-1;
    const a=teamTalentPts(teamTalent(ps))+seatSquad(ps.map(p=>seatTraits(p,yr)),false).bal,b=lineupStrength(serverLineup(ps,yr));if(Math.abs(a-b)>1e-9)bad++;}return bad})()`), 0);
});

test("the banner, and its new count on the device", async () => {
  store.h99_perfect = "41"; server = answer(-1); run(`sign(${REPORTED});roster=findBestSquad(-1).best`);
  let r = await results(); never(r, "banner"); assert.ok(r.banner); assert.equal(r.best, r.pct); assert.equal(r.bestW, r.w);
  assert.equal(r.tail, "Your first best-possible squad since this count restarted.");
  assert.deepEqual([r.perfect.length, r.perfect[0].exact, r.perfect[0].token], [1, true, "tok"]);
  r = await results(); assert.match(r.tail, /<b>2<\/b> best-possible squads you.ve built on this device since this count restarted\./);
  assert.equal(store.h99_perfect, "41"); delete store.h99_perfect; delete store.h99_perfect_v2;
  r = await results(); assert.equal(r.tail, "Your first best-possible squad."); delete store.h99_perfect_v2;
});

test("a rounded tie in season wins is not a tie", async () => {
  // Opponents so strong that every squad wins 0 of 82: the records are equal, the squads are not.
  server = b => { const a = answer(-1)(b); a.record.w = 0; a.record.l = 82; a.scale.opponents = a.scale.opponents.map(() => 400); return a; };
  run(`sign(${REPORTED})`); const r = await results(); assert.equal(r.bestW, r.w); assert.equal(r.banner, false); assert.ok(r.best > r.pct);
});

for (const [name, srv, yr] of [["before the January 4 switch", answer(-1), -1], ["after it", answer(0), 0], ["no answer from the server", null, 0]])
  test(name + ": moved by hand, 3 or 4 players, re-spins; best is never below yours", async () => {
    server = srv; let banners = 0;
    for (let i = 0; i < 16; i++) {
      run(`deal(${[5, 5, 4, 3][i % 4]},${i % 3})`); if (i % 5 === 4) run(`roster=findBestSquad(${yr}).best||roster;roster=[0,1,2,3,4].map(s=>roster.find(p=>p&&p.slot===s)||null)`);
      if (i % 2) run("swapSeats(0,4);swapSeats(1,3)");
      const want = run(`(()=>{const f=findBestSquad(${yr});return f.proven&&!f.best})()`), shown = srv ? null : run("vsWarriors(roster).winPct*100");
      const r = await results(); never(r, `${name} ${i}`); assert.equal(r.banner, want); if (r.banner) banners++;
      if (!srv) assert.ok(Math.abs(r.pct - shown) < 0.0051 || shown < 0.01, "your own number is the page's, as before");
    }
    assert.ok(banners > 0);
  });

test("no answer from the server: the best squad shows its own win %, also when yours was moved by hand", async () => {
  server = null; let exact = 0;
  for (let i = 0; i < 12; i++) {
    run("deal(5,0)"); if (i % 2) run("swapSeats(0,4)");
    if (!run("found=findBestSquad(0),!!found.best")) continue;
    const own = run("vsWarriors(roster).winPct*100"), real = run("wallResult(lineupStrength(serverLineup(found.best,0)),warriorsBar()).winPct*100"), r = await results();
    assert.ok(Math.abs(r.best - Math.max(own, real)) < 0.0051 || real < 0.01, `${r.best} shown, ${real} real`); if (real > own) exact++;
  }
  assert.ok(exact > 5);
});

test("no proof, no banner: older server, other numbers, no time", async () => {
  run(`sign(${REPORTED});roster=findBestSquad(-1).best`);
  server = answer(-1, { scale: undefined }); let r = await results(); assert.ok(!r.banner && !/Best squad you could/.test(r.h) && r.pct > 0);
  server = b => { const a = answer(-1)(b); a.lineupStrength += 0.01; return a; }; r = await results(); assert.ok(!r.banner && !/Best squad you could/.test(r.h));
  run(`sign(${REPORTED})`); r = await results(); assert.ok(!r.banner && !/Best squad you could/.test(r.h) && r.pct > 0, "nor a best squad worked out from other numbers");
  // A clock that runs too fast for a draft whose search takes a while.
  server = answer(-1); const now = performance.now.bind(performance); let t = 0, tries = 0; page.performance = { now: () => (t += 1100) };
  do run("deal(5,0)"); while (run("findBestSquad(-1).proven") && ++tries < 200);
  assert.ok(tries < 200);
  r = await results(); page.performance = { now }; assert.ok(!r.banner && !/Best squad you could/.test(r.h)); assert.equal(r.perfect.length, 0);
});

test("a name given later does not count a second squad; a retry neither", () => {
  assert.match(html, /name:typedName,handle:typedHandle\|\|'',renameOnly:true/);
  assert.match(html, /samePicks&&!window\.__perfectSent/);
});
