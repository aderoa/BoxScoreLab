"""
make_daily.py  --  v0.1.0
==========================================================================
Generates dream-team-daily.html -- the DAILY mode of Beat the 1992 Dream
Team -- from the live index.html, the same way make_studio.py builds the
recording build.

  python make_daily.py                        # index.html -> dream-team-daily.html
  python make_daily.py path/to/index.html out.html

WHY GENERATED AND NOT FORKED
  The daily is the Career mode with one seeded cup a day. Copying the
  engine would mean every fix to the game has to be made twice. This reads
  index.html (read-only), injects daily/layer.css and daily/layer.js, and
  writes a new file, so a fix to the game reaches the daily on the next
  run. The Build daily workflow runs it whenever index.html changes.

WHAT IT CHANGES IN THE COPY (never in index.html)
  head     title, description, canonical, og:url for /dream-team-game/daily
  games    hoopsmatic-games.js gets data-hm-game="dreamteamdaily"
  start    the board from which Philadelphia's "76ers" games count: set once,
           kept on every later run (daily/layer.js says why)
  layer    CSS appended to the head, the layer script appended to the body

SAFETY
  The Worker injects markup at the first match of a few literals, so the
  layer must never contain them in its CSS or JS. Checked here, and the
  build fails if any are present. It also fails if an engine function the
  layer re-points is missing from index.html, so a rename in the game
  breaks the build instead of quietly breaking the daily.
"""
import datetime
import hashlib
import json
import os
import re
import sys
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_IN = "index.html"
DEFAULT_OUT = "dream-team-daily.html"

TITLE = "Daily Dream Team: Beat the 1992 Dream Team Every Day | HoopsMatic"
DESC = ("One seeded cup a day: the same 12-man roster, free agents and opponents "
        "for everyone. Beat today's cup card before your 3rd loss, then share your record.")
URL = "https://hoopsmatic.com/dream-team-game/daily"

# Literals the Worker treats as injection points. None may appear inside the
# layer's CSS or JS.
FORBIDDEN = ["<body", "</head", "</style", "</script", "<!--"]

# Engine globals the layer re-points or calls. Each must be a plain top-level
# `function NAME(` in index.html (a const would not be reassignable).
REQUIRED_FUNCS = [
    "initCareerState", "playNextGame", "regenerateAllMysterySlots", "emptyCups",
    "renderCareer", "updateCareerScreenVisibility", "goToFreeAgents", "setMode",
    "saveCareer", "loadCareer", "updateBestRecord", "updateBestCupRecord",
    "saveBestRecords", "openCupCelebration", "resetCareer", "pickDifficulty",
    "toggleDifficulty", "cupTitle", "cupTargetLabel", "buildRosterCardHTML",
    "positionSortKey", "setCareerScreen",
]
# Global `let` bindings the layer reads or assigns.
REQUIRED_LETS = ["careerState", "careerScreen", "pendingResult", "currentMode"]
# Element ids / classes the layer hooks into.
REQUIRED_MARKUP = ['id="careerMode"', 'class="header"', 'id="btnContinue"',
                   'id="careerScreenRoster"', 'class="career-bar"']


def fail(msg):
    print("make_daily: " + msg, file=sys.stderr)
    sys.exit(1)


# The date in daily/layer.js from which the daily counts Philadelphia's "76ers"
# games (see the note there).
STAMP = 'var PHI_76ERS_FROM = "%s";'
STAMP_UNSET = STAMP % "SET-BY-MAKE-DAILY"
# The date from which the daily leaves the running season out, same idea.
STEADY = 'var STEADY_FROM = "%s";'
STEADY_UNSET = STEADY % "SET-BY-MAKE-DAILY"
# The honours the daily uses: bio.json's four columns, counted from the awards
# through this season END year only, so a later award never moves a board.
HONOURS_UNSET = "var HONOURS = {/*SET-BY-MAKE-DAILY*/};"
FROZEN_HONOURS_TO = 2026


def start_date(out, stamp):
    """The date already in the published page, or tomorrow's in New York.

    Tomorrow's board opens at 9 AM ET, so today's and every earlier one are
    never touched, whatever time this runs."""
    if os.path.exists(out):
        with open(out, "r", encoding="utf-8") as f:
            m = re.search(re.escape(stamp).replace("%s", r"(\d{4}-\d\d-\d\d)"), f.read())
        if m:
            return m.group(1)
    today = datetime.datetime.now(ZoneInfo("America/New_York")).date()
    return (today + datetime.timedelta(days=1)).isoformat()


def honours():
    """{player: [flags, All-NBA 1st, All-NBA 2nd, All-Star]}, as in bio.json."""
    with open(os.path.join(HERE, "bio.json"), encoding="utf-8") as f:
        bio = json.load(f)
    with open(os.path.join(HERE, "accolades.json"), encoding="utf-8") as f:
        acc = json.load(f)
    out = {}
    for r in bio:
        c = [x for y, codes in acc.get(r[0], {}).items() if int(y) <= FROZEN_HONOURS_TO for x in codes]
        # flags: 1 Top-78 (only bio.json has it), 2 MVP, 4 All-NBA, 8 All-Star;
        # a higher tier implies the lower ones
        fl = (r[8] & 1) | (2 if "mvp" in c else 0)
        if fl or any(x.startswith("anba") for x in c):
            fl |= 4
        if fl or "allstar" in c:
            fl |= 8
        if fl:
            out[r[0]] = [fl, c.count("anba1"), c.count("anba2"), c.count("allstar")]
    if len(out) < 400:
        fail("only %d players with honours in bio.json / accolades.json" % len(out))
    return json.dumps(out, ensure_ascii=True, separators=(",", ":"), sort_keys=True)


def cut_today(html):
    """index.html without Today's draft: everything between its markers.

    That draft belongs to the main game only, so it must not reach a generated
    page. What is left is the game exactly as it was before the draft."""
    html = re.sub(r"/\*today\{\*/.*?/\*\}today\*/", "", html, flags=re.S)
    if re.search(r"dtf[A-Z_-]|DTF|today\{|\}today", html):
        raise SystemExit("index.html has a piece of Today's draft outside its markers")
    return html


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, DEFAULT_IN)
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, DEFAULT_OUT)
    with open(src, "r", encoding="utf-8") as f:
        html = cut_today(f.read())
    with open(os.path.join(HERE, "daily", "layer.css"), "r", encoding="utf-8") as f:
        css = f.read()
    with open(os.path.join(HERE, "daily", "layer.js"), "r", encoding="utf-8") as f:
        js = f.read()

    for name, text in (("layer.css", css), ("layer.js", js)):
        for bad in FORBIDDEN:
            if bad.lower() in text.lower():
                fail("%s contains the literal %r -- the Worker would inject there" % (name, bad))

    for line in (STAMP_UNSET, STEADY_UNSET, HONOURS_UNSET):
        if js.count(line) != 1:
            fail("daily/layer.js no longer has the line " + line)
    if not re.search(r"^const NBA_FRANCHISES=", html, re.M):
        fail("index.html no longer has a top-level NBA_FRANCHISES -- update daily/layer.js")
    start = start_date(out, STAMP)
    steady = start_date(out, STEADY)
    js = js.replace(STAMP_UNSET, STAMP % start).replace(STEADY_UNSET, STEADY % steady)
    js = js.replace(HONOURS_UNSET, "var HONOURS = %s;" % honours())

    for fn in REQUIRED_FUNCS:
        if not re.search(r"^(async )?function %s\(" % re.escape(fn), html, re.M):
            fail("index.html no longer has a top-level function %s() -- update daily/layer.js" % fn)
    for v in REQUIRED_LETS:
        if not re.search(r"\blet\b[^;\n]*\b%s\s*=" % re.escape(v), html):
            fail("index.html no longer declares `let %s` -- update daily/layer.js" % v)
    for m in REQUIRED_MARKUP:
        if m not in html:
            fail("index.html no longer has %s -- update daily/layer.js" % m)

    # --- head -------------------------------------------------------------
    m = re.search(r"<title>[^<]*</title>", html)
    if not m:
        fail("no <title> in index.html")
    digest = hashlib.sha256(html.encode("utf-8")).hexdigest()[:12]
    head = ("<title>%s</title>\n"
            '<meta name="description" content="%s">\n'
            '<link rel="canonical" href="%s">\n'
            '<meta property="og:url" content="%s">\n'
            '<meta name="generator" content="make_daily.py from index.html %s">'
            % (TITLE, DESC, URL, URL, digest))
    html = html[:m.start()] + head + html[m.end():]

    games = 'data-hm-game="dreamteam"'
    if html.count(games) != 1:
        fail("expected exactly one %s in index.html" % games)
    html = html.replace(games, 'data-hm-game="dreamteamdaily"')

    # --- layer --------------------------------------------------------------
    # The CSS goes in just before the real closing head tag (the first one in
    # index.html, which is the real one: its comments avoid the literal).
    close_head = "</" + "head>"
    i = html.find(close_head)
    if i < 0:
        fail("no closing head tag")
    html = html[:i] + "<style>\n" + css + "</" + "style>\n" + html[i:]

    close_body = "</" + "body>"
    j = html.rfind(close_body)
    if j < 0:
        fail("no closing body tag")
    html = html[:j] + "<script>\n" + js + "</" + "script>\n" + html[j:]

    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.write(html)
    print("Philadelphia's 76ers games count from the board of %s" % start)
    print("the running season is left out from the board of %s" % steady)
    print("wrote %s (%d bytes) from %s [%s]" % (out, len(html.encode("utf-8")), src, digest))


if __name__ == "__main__":
    main()
