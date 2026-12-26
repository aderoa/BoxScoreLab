/* DTD-LAYER-START
   ===== DAILY LAYER (make_daily.py) ========================================
   Turns the Career mode of index.html into one seeded cup a day. It runs
   after the game's own script and changes the game only by re-pointing a
   handful of its global functions, so a fix Alberto makes to the game
   reaches the daily the next time make_daily.py runs.

   THE RULES
     day      rolls over at 9:00 AM ET (DST-aware), like the Daily 73-9
     cup      one per day, rotating Franchise, States, College, Continents,
              Decades
     level    Mon-Tue Easy, Wed-Thu Normal, Fri-Sat Hard, Sun Hall of Fame
     run      beat every team on today's cup card before your 3rd loss.
              A loss leaves that team on the card, as in Career.
     try      one per day, spent when today's roster is rolled; a reload
              resumes the same run and a finished run shows the result

   DETERMINISM
     Every random draw the engine makes (roster, free agents, clue order,
     opponents, game rolls, overtime) comes from a generator seeded by the
     day and the step: "init", "game N", "free-agent round N". Math.random
     is swapped for that generator only while one of those engine calls
     runs, so cosmetic randomness (confetti, the name scramble) never eats
     a draw and identical choices give identical results for everyone.

   STORAGE  -- its own keys only. The Career save, best records, Dream Team
   stats and the main leaderboard id/name are never read or written.
     bsl_daily_run_v1     today's run (the Career state plus daily fields)
     bsl_daily_stats_v1   days played and the cups-won streak
     dtd_lb_id/dtd_lb_name  daily leaderboard device id and nickname
   ========================================================================= */
var DTD_CORE = (function () {
  "use strict";
  var TZ = "America/New_York";
  var CUPS = ["franchise", "states", "college", "continents", "decades"];
  var CUP_EPOCH = Date.UTC(2026, 10, 30);  // Mon 30 Nov 2026 = Franchise
  // index = weekday of the day key (0 = Sunday)
  var LEVEL_BY_WEEKDAY = ["hof", "easy", "easy", "normal", "normal", "hard", "hard"];
  var LEVEL_LABEL = { easy: "Easy", normal: "Normal", hard: "Hard", hof: "Hall of Fame" };
  var DAY = 86400000;

  var fmt = null;
  function etParts(ms) {
    if (!fmt) fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    var o = {};
    fmt.formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; });
    return { y: +o.year, m: +o.month, d: +o.day, h: (+o.hour) % 24, mi: +o.minute };
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function isoUTC(t) { var d = new Date(t); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
  function dayUTC(day) { var a = day.split("-"); return Date.UTC(+a[0], +a[1] - 1, +a[2]); }
  function addDays(day, n) { return isoUTC(dayUTC(day) + n * DAY); }

  /* The board a moment belongs to: the ET calendar date, minus one before 9 AM. */
  function dayKey(ms) {
    var p = etParts(ms);
    var t = Date.UTC(p.y, p.m - 1, p.d);
    if (p.h < 9) t -= DAY;
    return isoUTC(t);
  }
  /* UTC instant of 9:00 AM ET on a day. ET is UTC-4 or UTC-5; the right one is
     whichever reads back as 9 o'clock on that date. */
  function boardStart(day) {
    var a = day.split("-"), y = +a[0], m = +a[1], d = +a[2];
    for (var off = 4; off <= 5; off++) {
      var t = Date.UTC(y, m - 1, d, 9 + off);
      var p = etParts(t);
      if (p.h === 9 && p.d === d) return t;
    }
    return Date.UTC(y, m - 1, d, 14);
  }
  function nextBoard(ms) { return boardStart(addDays(dayKey(ms), 1)); }
  function weekday(day) { return new Date(dayUTC(day)).getUTCDay(); }
  function levelFor(day) { return LEVEL_BY_WEEKDAY[weekday(day)]; }
  function cupFor(day) {
    var n = Math.round((dayUTC(day) - CUP_EPOCH) / DAY);
    return CUPS[((n % 5) + 5) % 5];
  }

  /* xmur3 string hash feeding sfc32: small, fast, and the same in every engine. */
  function hashSeed(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return (h ^= h >>> 16) >>> 0;
    };
  }
  function rng(label) {
    var s = hashSeed("dtd|" + label);
    var a = s(), b = s(), c = s(), d = s();
    var f = function () {
      a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
      var t = (a + b) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (c << 21) | (c >>> 11);
      d = (d + 1) | 0;
      t = (t + d) | 0;
      c = (c + t) | 0;
      return (t >>> 0) / 4294967296;
    };
    for (var i = 0; i < 12; i++) f();   // warm-up, standard for sfc32
    return f;
  }
  function shuffleWith(arr, r) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x;
    }
    return a;
  }

  return { TZ: TZ, CUPS: CUPS, LEVEL_LABEL: LEVEL_LABEL, etParts: etParts,
           dayKey: dayKey, boardStart: boardStart, nextBoard: nextBoard,
           addDays: addDays, weekday: weekday, levelFor: levelFor, cupFor: cupFor,
           rng: rng, shuffleWith: shuffleWith };
})();
if (typeof module !== "undefined" && module.exports) module.exports = DTD_CORE;

(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined") return;
  var W = window, C = DTD_CORE;

  /* ---- today ---------------------------------------------------------- */
  var NOW = (typeof W.__dtdNow === "number") ? W.__dtdNow : Date.now();   // test hook
  var TODAY = C.dayKey(NOW);
  var CUP = C.cupFor(TODAY);
  var LEVEL = C.levelFor(TODAY);
  var TARGETS = 8;     // teams on a Franchise/States/College card (Continents 5, Decades 8)
  var MAX_L = 3;       // the 3rd loss ends the run
  var RUN_KEY = "bsl_daily_run_v1", STATS_KEY = "bsl_daily_stats_v1";
  var LB_ID = "dtd_lb_id", LB_NAME = "dtd_lb_name";
  var LB_API = "https://hoopsmatic.com/dt-lb/daily";
  var SHARE_URL = "https://hoopsmatic.com/dream-team-game/daily";
  var FULL_URL = "https://hoopsmatic.com/dream-team-game";

  var orig = {};
  ["initCareerState", "playNextGame", "regenerateAllMysterySlots", "emptyCups",
   "renderCareer", "updateCareerScreenVisibility", "goToFreeAgents", "setMode"]
    .forEach(function (k) { orig[k] = W[k]; });

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function dayLabel(day) {
    return new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)))
      .toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  }
  function cupName() { return W.cupTitle ? W.cupTitle(CUP) : CUP; }
  function levelName() { return C.LEVEL_LABEL[LEVEL]; }

  /* data.bin calls Philadelphia "76ers" from 2024-25 on. The game counts those
     games; the daily does so from this board on, because every draw of a board
     depends on who is in the pools. Earlier boards keep the draw they had.
     make_daily.py writes the date the first time it builds with this line (the
     next day in New York) and keeps it from then on. */
  var PHI_76ERS_FROM = "SET-BY-MAKE-DAILY";
  if (!(TODAY >= PHI_76ERS_FROM)) {
    NBA_FRANCHISES.forEach(function (f) {
      if (f.abbr === "PHI") f.alts = f.alts.filter(function (n) { return n !== "76ers"; });
    });
  }

  /* No current-season rated cards in the daily. data.bin is rebuilt after the
     9 AM ET rollover, so a season still being played could give two people
     different draws on the same day. Dropped from the page's own copy of the
     ratings before anything reads them. Set to "" once the season is over. */
  var HOLD_SEASON = "2026-27";
  var hold = GR_SEASONS.indexOf(HOLD_SEASON);
  if (hold >= 0) {
    Object.keys(GR_DATA).forEach(function (n) {
      var kept = GR_DATA[n].split(",").filter(function (b) { return +b.split(":")[0] !== hold; });
      if (kept.length) GR_DATA[n] = kept.join(","); else delete GR_DATA[n];
    });
  }

  /* A REBUILD OF data.bin NEVER CHANGES A BOARD
     The rebuild lands hours after the board opens at 9 AM ET, and its rows carry
     no game date, so "only games from before today" cannot be told apart. The
     daily leaves the running season (HOLD_SEASON, and any later one) out
     completely instead: those games, players with no others, and what the
     rebuild derives from them:
       honours    bio.json's four honour columns come from the copy below, which
                  make_daily.py writes from the awards through FROZEN_HONOURS_TO
       positions  the rebuild guesses one from the stats of a recent player who
                  is not in positions.csv; the ones with too few games to use
                  their bio.json position get it guessed here, from kept games
     salaries.json, accolades.json and positions.json are not read by this page.
     Starts with STEADY_FROM, written by make_daily.py like the date above, so a
     board that is already open keeps its draw. */
  var STEADY_FROM = "SET-BY-MAKE-DAILY";
  var HONOURS = {/*SET-BY-MAKE-DAILY*/};
  var settled = false;
  function settle() {
    if (settled || !playerNames.length) return;
    settled = true;
    if (!HOLD_SEASON || !(TODAY >= STEADY_FROM)) return;
    var firstHeld = +HOLD_SEASON.slice(0, 4) + 1;       // rows carry the END year
    var MIN_GAMES = 20;                                  // the loader's bar for a bio.json row
    var FROZEN_TO = 2024;                                // data_history.bin: never rebuilt
    playerNames.forEach(function (n) {
      var kept = playerIndex[n].filter(function (g) { return g[G.SY] < firstHeld; });
      if (!kept.length) { delete playerIndex[n]; return; }
      playerIndex[n] = kept;
      if (kept.length < MIN_GAMES && kept.every(function (g) { return g[G.SY] > FROZEN_TO; })) {
        var ps = POS.indexOf(guessPos(kept));
        kept.forEach(function (g) { g[G.PS] = ps; });
      }
    });
    playerNames = Object.keys(playerIndex).sort();
    bioData = bioData.filter(function (r) { return playerIndex[r[0]] && playerIndex[r[0]].length >= MIN_GAMES; });
    Object.keys(bioByName).forEach(function (n) { delete bioByName[n]; });
    bioData.forEach(function (r, i) {
      bioByName[r[0]] = i;
      var h = HONOURS[r[0]] || [0, 0, 0, 0];
      for (var k = 0; k < 4; k++) r[8 + k] = h[k];
    });
  }
  /* infer_pos() of scripts/build_databin.py */
  function guessPos(rows) {
    function per36(col) { return rows.reduce(function (s, g) { return s + g[col]; }, 0) / mn * 36; }
    var mn = rows.reduce(function (s, g) { return s + g[G.MN]; }, 0) || 1;
    var reb = per36(G.RB), ast = per36(G.AS);
    if (reb >= 9 || per36(G.BK) >= 1.6) return "C";
    if (reb >= 6.5) return "PF";
    if (ast >= 5.5 || (ast >= 3.5 && reb < 5)) return "PG";
    if (per36(G.PA) >= 4 && reb < 5) return "SG";
    return "SF";
  }

  /* ---- seeded engine calls --------------------------------------------- */
  var streamOn = false;
  function seeded(label, fn, self, args) {
    if (streamOn) return fn.apply(self, args);       // nested: stay on the outer stream
    var real = Math.random;
    streamOn = true;
    Math.random = C.rng(TODAY + "|" + label);
    try { return fn.apply(self, args); }
    finally { Math.random = real; streamOn = false; }
  }

  /* ---- storage: the daily's own keys ----------------------------------- */
  W.saveCareer = function () {
    if (!careerState || careerState.dailyDay !== TODAY) return;
    lsSet(RUN_KEY, JSON.stringify(careerState));
  };
  W.loadCareer = function () {
    try {
      var s = JSON.parse(lsGet(RUN_KEY) || "null");
      if (!s || s.dailyDay !== TODAY || !Array.isArray(s.roster) || s.roster.length !== 12 ||
          !Array.isArray(s.slots)) return null;
      return s;
    } catch (e) { return null; }
  };
  // Records, celebrations and resets belong to the full game.
  W.updateBestRecord = function () {};
  W.updateBestCupRecord = function () {};
  W.saveBestRecords = function () {};
  W.openCupCelebration = function () {};
  W.resetCareer = function () {};
  W.pickDifficulty = function () {};
  W.toggleDifficulty = function () {};

  /* ---- today's cup card ------------------------------------------------ */
  W.emptyCups = function () {
    var all = orig.emptyCups();
    var c = all[CUP], out = {};
    var pend = c.pending.slice();
    if (pend.length > TARGETS) pend = C.shuffleWith(pend, C.rng(TODAY + "|targets")).slice(0, TARGETS);
    out[CUP] = { pending: pend, completed: [], total: pend.length, attempts: {} };
    return out;
  };

  W.initCareerState = function () {
    seeded("init", orig.initCareerState, this, [LEVEL]);
    careerState.dailyDay = TODAY;
    careerState.dailyCup = CUP;
    careerState.dailyLevel = LEVEL;
    careerState.dailyRound = 0;
    careerState.dailyLog = [];
    W.saveCareer();
    statsStart();
  };

  W.regenerateAllMysterySlots = function () {
    if (streamOn || !careerState) return orig.regenerateAllMysterySlots.apply(this, arguments);
    var n = careerState.dailyRound || 0;
    careerState.dailyRound = n + 1;
    return seeded("round " + n, orig.regenerateAllMysterySlots, this, arguments);
  };

  function cupRec() { return careerState && careerState.cups && careerState.cups[CUP]; }
  function isDone() { return !!(careerState && careerState.dailyDone); }

  W.playNextGame = function () {
    if (!careerState || careerState.dailyDay !== TODAY) return;
    if (isDone()) { W.goToFreeAgents(); return; }
    var g0 = careerState.games, ng = careerState.nextGame;
    seeded("game " + g0, orig.playNextGame, this, arguments);
    if (careerState.games > g0 && pendingResult) {
      careerState.dailyLog = careerState.dailyLog || [];
      careerState.dailyLog.push({
        t: ng ? W.cupTargetLabel(ng.cup, ng.target) : "",
        a: pendingResult.pA, b: pendingResult.pB, ot: pendingResult.otPeriods || 0 });
    }
    var c = cupRec();
    var won = !!(c && c.pending.length === 0);
    if (won || careerState.losses >= MAX_L) {
      careerState.dailyDone = { w: careerState.wins, l: careerState.losses, cupWon: won };
      statsFinish(careerState.dailyDone);
      var b = document.getElementById("btnContinue");
      if (b) b.textContent = "SEE TODAY'S RESULT ▶";
    }
    W.saveCareer();
    paintBar();
  };

  W.goToFreeAgents = function () {
    if (isDone()) { W.setCareerScreen("dailyend"); renderEnd(); return; }
    return orig.goToFreeAgents.apply(this, arguments);
  };

  W.updateCareerScreenVisibility = function () {
    orig.updateCareerScreenVisibility.apply(this, arguments);
    var end = document.getElementById("dtdEnd");
    var onEnd = currentMode === "career" && careerScreen === "dailyend";
    if (end) end.style.display = onEnd ? "block" : "none";
    var bar = document.querySelector("#careerMode .career-bar");
    if (bar && onEnd) bar.style.display = "none";
  };

  W.renderCareer = function () {
    orig.renderCareer.apply(this, arguments);
    if (isDone() && careerScreen !== "boxscore") { careerScreen = "dailyend"; renderEnd(); }
    paintBar();
  };

  /* Every route into the game lands on today's run. */
  W.setMode = function () {
    settle();      // the loader's first call once data.bin and bio.json are in
    if (!careerState || careerState.dailyDay !== TODAY) {
      careerState = W.loadCareer();
      if (!careerState) W.initCareerState(LEVEL);
    }
    careerScreen = isDone() ? "dailyend" : (careerState.games > 0 ? "freeagents" : "roster");
    return orig.setMode.call(this, "career");
  };

  /* ---- local streaks --------------------------------------------------- */
  function loadStats() {
    try { var s = JSON.parse(lsGet(STATS_KEY) || "null"); if (s && s.days) return s; } catch (e) {}
    return { days: {}, cur: 0, best: 0, curDay: null };
  }
  function statsStart() {
    var s = loadStats();
    if (!s.days[TODAY]) s.days[TODAY] = { done: false };
    lsSet(STATS_KEY, JSON.stringify(s));
  }
  function statsFinish(r) {
    var s = loadStats();
    var prev = s.days[TODAY];
    if (prev && prev.done) return;
    s.days[TODAY] = { done: true, w: r.w, l: r.l, cupWon: !!r.cupWon };
    if (r.cupWon) {
      s.cur = (s.curDay === C.addDays(TODAY, -1)) ? (s.cur || 0) + 1 : 1;
      s.curDay = TODAY;
      if (s.cur > (s.best || 0)) s.best = s.cur;
    } else { s.cur = 0; s.curDay = null; }
    lsSet(STATS_KEY, JSON.stringify(s));
  }
  function streakNow(s) {
    // A streak survives until the next day's board is lost or skipped.
    if (!s.curDay) return 0;
    return (s.curDay === TODAY || s.curDay === C.addDays(TODAY, -1)) ? s.cur : 0;
  }

  /* ---- the daily bar --------------------------------------------------- */
  function buildChrome() {
    var app = document.getElementById("app");
    var header = app && app.querySelector(".header");
    if (header && header.parentNode && !document.getElementById("dtdBar")) {
      var bar = document.createElement("div");
      bar.className = "dtd-bar"; bar.id = "dtdBar";
      bar.innerHTML = '<div class="dtd-title">Daily Dream Team</div>'
        + '<div class="dtd-chips"><span class="dtd-chip" id="dtdCup"></span>'
        + '<span class="dtd-chip ' + LEVEL + '" id="dtdLvl"></span>'
        + '<span class="dtd-chip date" id="dtdDate"></span></div>'
        + '<div class="dtd-rule" id="dtdRule"></div>'
        + '<div class="dtd-prog" id="dtdProg"></div>';
      header.parentNode.insertBefore(bar, header.nextSibling);
      document.getElementById("dtdCup").textContent = cupName();
      document.getElementById("dtdLvl").textContent = levelName();
      document.getElementById("dtdDate").textContent = dayLabel(TODAY);
    }
    var cm = document.getElementById("careerMode");
    if (cm && !document.getElementById("dtdEnd")) {
      var end = document.createElement("div");
      end.id = "dtdEnd"; end.className = "career-screen";
      cm.insertBefore(end, cm.firstChild);
    }
    var st = document.querySelector("#careerScreenRoster .screen-subtitle");
    if (st) st.textContent = "Same roster for everyone today. Scout it, then tip off";
  }
  function paintBar() {
    var c = cupRec();
    var total = c ? c.total : TARGETS;
    var rule = document.getElementById("dtdRule");
    if (rule) rule.textContent = "Beat all " + total + " teams on today's " + cupName()
      + " card before your 3rd loss. One run a day, same draw for everyone.";
    var p = document.getElementById("dtdProg");
    if (!p || !careerState || !c) return;
    var beaten = c.total - c.pending.length;
    var left = Math.max(0, MAX_L - careerState.losses);
    p.innerHTML = "<b>" + (careerState.wins | 0) + "-" + (careerState.losses | 0) + "</b> · "
      + (beaten | 0) + "/" + (c.total | 0) + " beaten · " + (left | 0) + (left === 1 ? " loss" : " losses") + " left";
  }

  /* ---- end screen ------------------------------------------------------ */
  function shareText() {
    var r = careerState.dailyDone;
    return "I went " + r.w + "-" + r.l + " in today's Daily Dream Team (" + cupName() + ", "
      + levelName() + "). Can you beat that?";
  }
  function socialURL(kind) {
    var text = shareText(), u = encodeURIComponent(SHARE_URL), t = encodeURIComponent(text),
        tu = encodeURIComponent(text + " " + SHARE_URL);
    switch (kind) {
      case "x": return "https://twitter.com/intent/tweet?text=" + t + "&url=" + u;
      case "bsky": return "https://bsky.app/intent/compose?text=" + tu;
      case "fb": return "https://www.facebook.com/sharer/sharer.php?u=" + u + "&quote=" + t;
      case "wa": return "https://wa.me/?text=" + tu;
      case "reddit": return "https://www.reddit.com/submit?url=" + u + "&title=" + t;
      case "telegram": return "https://t.me/share/url?url=" + u + "&text=" + t;
    }
    return SHARE_URL;
  }

  var endPainted = false;
  function renderEnd() {
    var end = document.getElementById("dtdEnd");
    if (!end || !isDone()) return;
    if (endPainted) { tick(); return; }
    endPainted = true;
    var r = careerState.dailyDone, s = loadStats();
    var played = Object.keys(s.days).length;
    var log = careerState.dailyLog || [];
    var games = log.map(function (g) {
      var w = g.a > g.b;
      return '<div class="dtd-game"><span class="r ' + (w ? "w" : "l") + '">' + (w ? "W" : "L") + '</span>'
        + '<span class="s">' + (g.a | 0) + "-" + (g.b | 0) + (g.ot ? (g.ot > 1 ? " " + g.ot + "OT" : " OT") : "") + '</span>'
        + '<span class="o">vs ' + esc(g.t) + '</span></div>';
    }).join("");
    var roster = careerState.roster.slice().sort(function (a, b) {
      return W.positionSortKey(a) - W.positionSortKey(b); });
    var SOC = [["x", "X"], ["bsky", "Bluesky"], ["fb", "Facebook"], ["wa", "WhatsApp"],
               ["reddit", "Reddit"], ["telegram", "Telegram"]];
    end.innerHTML =
        '<div class="dtd-hero' + (r.cupWon ? " won" : "") + '">'
      +   '<div class="dtd-wl">' + (r.w | 0) + "-" + (r.l | 0) + '</div>'
      +   '<div class="dtd-verdict">' + esc(r.cupWon ? cupName() + " won" : "Out after " + MAX_L + " losses") + '</div>'
      +   '<div class="dtd-meta">' + esc(cupName() + " · " + levelName() + " · " + dayLabel(TODAY)) + '</div>'
      + '</div>'
      + '<div class="dtd-tiles">'
      +   '<div class="dtd-tile"><b>' + played + '</b><span>Days played</span></div>'
      +   '<div class="dtd-tile"><b>' + (streakNow(s) | 0) + '</b><span>Cups in a row</span></div>'
      +   '<div class="dtd-tile"><b>' + (s.best | 0) + '</b><span>Best streak</span></div>'
      + '</div>'
      + '<div class="dtd-share">'
      +   '<div class="dtd-share-text" id="dtdShareText"></div>'
      +   '<div class="share-link"><input class="share-url" readonly id="dtdShareUrl">'
      +     '<button class="share-copybtn" id="dtdCopy">Copy</button></div>'
      +   '<div class="share-social">' + SOC.map(function (x) {
            return '<button class="soc soc-' + x[0] + '" data-dtd-soc="' + x[0] + '" aria-label="Share on '
              + x[1] + '"><span>' + x[1] + '</span></button>'; }).join("") + '</div>'
      +   (navigator.share ? '<button class="btn btn-discard dtd-native" id="dtdNative">More…</button>' : "")
      +   '<div class="share-msg" id="dtdMsg"></div>'
      + '</div>'
      + '<div class="dtd-line"><a href="#" id="dtdIcs">Remind me</a> every day at 9:00 AM ET (calendar file)</div>'
      + '<div class="dtd-line">Next board in <b id="dtdCount">--:--:--</b></div>'
      + '<div class="lb-panel dtd-lb" id="dtdLb" style="display:none"></div>'
      + '<div class="screen-section" style="margin-top:18px"><div class="screen-title-sm">Today\'s games</div>'
      +   '<div class="dtd-games">' + games + '</div></div>'
      + '<div class="screen-section"><div class="screen-title-sm">Your roster</div>'
      +   '<div class="roster-cards roster-cards-compact">'
      +     roster.map(function (n) { return W.buildRosterCardHTML(n, true); }).join("") + '</div></div>'
      + '<a class="dtd-full" href="' + FULL_URL + '">Play the full game ▶</a>';

    document.getElementById("dtdShareText").textContent = shareText();
    var url = document.getElementById("dtdShareUrl");
    url.value = SHARE_URL;
    url.onclick = function () { url.select(); };
    var msg = document.getElementById("dtdMsg");
    document.getElementById("dtdCopy").onclick = function () {
      var t = shareText() + "\n" + SHARE_URL;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(function () { msg.textContent = "Text + link copied."; },
          function () { msg.textContent = "Copy blocked here."; });
      } else msg.textContent = "Copy blocked here.";
    };
    Array.prototype.forEach.call(end.querySelectorAll("[data-dtd-soc]"), function (b) {
      b.onclick = function () { W.open(socialURL(b.getAttribute("data-dtd-soc")), "_blank", "noopener,noreferrer"); };
    });
    var nat = document.getElementById("dtdNative");
    if (nat) nat.onclick = function () {
      navigator.share({ title: "Daily Dream Team", text: shareText(), url: SHARE_URL })
        .catch(function () {});
    };
    document.getElementById("dtdIcs").onclick = function (e) { e.preventDefault(); downloadIcs(); };
    tick();
    if (!W.__dtdTimer) W.__dtdTimer = setInterval(tick, 1000);
    board();
  }

  /* ---- countdown ------------------------------------------------------- */
  function tick() {
    var el = document.getElementById("dtdCount");
    if (!el) return;
    var ms = C.nextBoard(NOW) - Date.now();
    if (ms <= 0) {
      el.textContent = "now. Reload to play";
      if (W.__dtdTimer) { clearInterval(W.__dtdTimer); W.__dtdTimer = null; }
      return;
    }
    var s = Math.floor(ms / 1000);
    el.textContent = pad2(Math.floor(s / 3600)) + ":" + pad2(Math.floor(s / 60) % 60) + ":" + pad2(s % 60);
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  /* ---- "Remind me": a recurring 9:00 AM ET event ------------------------ */
  function downloadIcs() {
    var first = C.addDays(TODAY, 1).replace(/-/g, "");
    var stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    var L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HoopsMatic//Daily Dream Team//EN",
      "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      "BEGIN:VTIMEZONE", "TZID:America/New_York",
      "BEGIN:DAYLIGHT", "TZOFFSETFROM:-0500", "TZOFFSETTO:-0400", "TZNAME:EDT",
      "DTSTART:19700308T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU", "END:DAYLIGHT",
      "BEGIN:STANDARD", "TZOFFSETFROM:-0400", "TZOFFSETTO:-0500", "TZNAME:EST",
      "DTSTART:19701101T020000", "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU", "END:STANDARD",
      "END:VTIMEZONE",
      "BEGIN:VEVENT", "UID:daily-dream-team-9am-et@hoopsmatic.com", "DTSTAMP:" + stamp,
      "DTSTART;TZID=America/New_York:" + first + "T090000", "DURATION:PT15M", "RRULE:FREQ=DAILY",
      "SUMMARY:Daily Dream Team", "DESCRIPTION:A new board is up: " + SHARE_URL, "URL:" + SHARE_URL,
      "BEGIN:VALARM", "TRIGGER:PT0M", "ACTION:DISPLAY", "DESCRIPTION:Daily Dream Team", "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"];
    var blob = new Blob([L.join("\r\n") + "\r\n"], { type: "text/calendar" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "daily-dream-team.ics";
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  /* ---- leaderboard (client only; the Worker endpoints come separately) ---
     A 404 or any failure hides the panel. Names are only ever set with
     textContent. Nothing is submitted until there is a nickname. */
  function lbId() {
    var v = lsGet(LB_ID) || "";
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(v)) {
      var b = new Uint8Array(9);
      (W.crypto && W.crypto.getRandomValues) ? W.crypto.getRandomValues(b) : b.forEach(function (_, i) { b[i] = (Date.now() >> i) & 255; });
      v = "dd" + Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join("");
      lsSet(LB_ID, v);
    }
    return v;
  }
  function lbName() { return (lsGet(LB_NAME) || "").trim().slice(0, 24); }
  function mk(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function board() {
    var panel = document.getElementById("dtdLb");
    if (!panel) return;
    var hide = function () { panel.style.display = "none"; };
    var load = function () {
      return fetch(LB_API + "/board?day=" + encodeURIComponent(TODAY), { cache: "no-store" })
        .then(function (res) { if (!res.ok) throw new Error("HTTP " + res.status); return res.json(); });
    };
    var submit = function () {
      var r = careerState.dailyDone;
      return fetch(LB_API + "/submit", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day: TODAY, deviceId: lbId(), wins: r.w | 0, losses: r.l | 0,
                               cupWon: !!r.cupWon, name: lbName() })
      }).then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        careerState.dailySubmitted = true; W.saveCareer();
      });
    };
    var go = function () {
      var p = (lbName() && !careerState.dailySubmitted) ? submit().catch(function () {}) : Promise.resolve();
      return p.then(load).then(function (data) { paintBoard(panel, data); }, hide);
    };
    go();
    panel.__dtdGo = go;
  }
  function paintBoard(panel, data) {
    var me = lbId();
    var rows = (data && (data.top || data.board || data.entries || data.rows)) || (Array.isArray(data) ? data : []);
    while (panel.firstChild) panel.removeChild(panel.firstChild);
    panel.appendChild(mk("div", "lb-hdr", "Today's board"));
    var list = mk("div", "lb-rows");
    if (!rows.length) list.appendChild(mk("div", "lb-msg", "Nobody yet. Be the first."));
    rows.slice(0, 25).forEach(function (e, i) {
      var mine = e && (e.deviceId === me || e.id === me || e.you === true);
      var row = mk("div", "lb-row" + (mine ? " you" : ""));
      row.appendChild(mk("span", "lb-c-rank", String(e.rank || i + 1)));
      var d = mk("span", "lb-c-diff"); d.appendChild(mk("b", null, (e.wins | 0) + "-" + (e.losses | 0)));
      row.appendChild(d);
      row.appendChild(mk("span", "lb-c-name", String(e.name || "anonymous").slice(0, 24)));
      row.appendChild(mk("span", "lb-c-cup", e.cupWon ? "🏆" : ""));
      list.appendChild(row);
    });
    panel.appendChild(list);
    var you = data && (data.you || data.rank);
    if (you && you.rank) {
      var rk = mk("div", "lb-rank");
      rk.appendChild(document.createTextNode("You: "));
      rk.appendChild(mk("b", null, "#" + (you.rank | 0)));
      if (you.of) rk.appendChild(document.createTextNode(" of " + (you.of | 0)));
      panel.appendChild(rk);
    }
    if (!lbName()) {
      var claim = mk("div", "lb-claim");
      claim.appendChild(mk("div", "lb-claim-msg", "Add a nickname to put today's result on the board."));
      var form = mk("form", "dtd-name");
      var inp = mk("input"); inp.maxLength = 24; inp.placeholder = "Nickname"; inp.autocomplete = "off";
      inp.setAttribute("aria-label", "Nickname");
      var btn = mk("button", null, "Join"); btn.type = "submit";
      form.appendChild(inp); form.appendChild(btn);
      form.onsubmit = function (ev) {
        ev.preventDefault();
        var n = String(inp.value || "").trim().slice(0, 24);
        if (!n) return;
        lsSet(LB_NAME, n);
        panel.__dtdGo();
      };
      claim.appendChild(form);
      panel.appendChild(claim);
    }
    panel.style.display = "";
  }

  /* ---- boot -------------------------------------------------------------- */
  W.DTD = { core: C, today: TODAY, cup: CUP, level: LEVEL, targets: TARGETS, maxLosses: MAX_L, phi76ersFrom: PHI_76ERS_FROM };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", buildChrome);
  else buildChrome();
})();
/* DTD-LAYER-END */
