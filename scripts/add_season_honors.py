#!/usr/bin/env python3
"""
add_season_honors.py - the ON/OFF switch for star status in seasons after 2025-26.

OFF (--through 2026, the default): does nothing at all, no download, no file touched.
ON  (--through 2027): reads the "Awards" tab of Database Light and adds the 2026-27
honours to the two files the games read:
  accolades.json  {player: {season END year: [codes]}}     -> 73-9 season badges
  bio.json        columns 9-12 (flags, All-NBA 1st, All-NBA 2nd, All-Star counts)
                                                           -> Career mode status and clues

Seasons up to 2025-26 are never rewritten: only the END years 2027..--through are.
Monthly/weekly awards and the NBA Cup are ignored, as they are in accolades.json today.
Re-running is safe (same input, same files).

  python scripts/add_season_honors.py --through 2027            # report only
  python scripts/add_season_honors.py --through 2027 --write
Options: --awards <csv file or URL>  --accolades accolades.json  --bio bio.json
Standard library only.
"""
import argparse, csv, io, json, sys, urllib.request

FIRST = 2027   # first season END year this script may write; older ones are frozen
AWARDS_URL = ("https://docs.google.com/spreadsheets/d/1Wxqb2qD848ZEb0jVpVkJfN4-XzKy5qhOmdWMeFTe1ow"
              "/export?format=csv&gid=0")
# "Awards" tab AWARD name -> accolades.json code (the 17 codes 73-9 knows)
CODES = {
    "Most Valuable Player": "mvp", "Finals MVP": "fmvp", "NBA Champion": "champ",
    "Defensive Player of the Year": "dpoy", "Rookie of the Year": "roy",
    "Sixth Man of the Year": "smoy", "Most Improved Player": "mip",
    "All-NBA First Team": "anba1", "All-NBA Second Team": "anba2", "All-NBA Third Team": "anba3",
    "All-Defensive First Team": "adef1", "All-Defensive Second Team": "adef2",
    "Scoring Leader": "scoring", "All-Star MVP": "asgmvp", "All-Star": "allstar",
    "All-Rookie First Team": "aroo1", "All-Rookie Second Team": "aroo2"}


def read_awards(src):
    if src.startswith("https://"):
        with urllib.request.urlopen(src, timeout=60) as r:
            text = r.read().decode("utf-8-sig")
    else:
        with open(src, encoding="utf-8-sig") as f:
            text = f.read()
    rows = list(csv.reader(io.StringIO(text)))
    hdr = [h.strip().upper() for h in rows[0]] if rows else []
    try:
        ia, iy, ip = hdr.index("AWARD"), hdr.index("YEAR"), hdr.index("PLAYER / COACH")
    except ValueError:
        sys.exit(f"ERROR: AWARD, YEAR or PLAYER / COACH column not found (headers: {hdr[:8]}); nothing written")
    for r in rows[1:]:
        if len(r) > max(ia, iy, ip) and r[iy].strip().isdigit():
            yield r[ia].strip(), int(r[iy]), r[ip].strip()


def dump(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--through", type=int, default=FIRST - 1, help="last season END year whose honours count")
    ap.add_argument("--awards", default=AWARDS_URL)
    ap.add_argument("--accolades", default="accolades.json")
    ap.add_argument("--bio", default="bio.json")
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    if a.through < FIRST:
        print(f"honours switch is OFF (through {a.through}): 2026-27 awards stay out, nothing touched")
        return 0

    with open(a.accolades, encoding="utf-8") as f:
        acc = json.load(f)
    with open(a.bio, encoding="utf-8") as f:
        bio = json.load(f)
    by_name = {r[0]: r for r in bio}

    won, unknown = {}, set()
    for award, year, name in read_awards(a.awards):
        if award in CODES and FIRST <= year <= a.through and name:
            if name not in by_name:
                unknown.add(name)
                continue
            won.setdefault(name, {}).setdefault(str(year), set()).add(CODES[award])
    for name, years in won.items():
        for y, codes in years.items():
            acc.setdefault(name, {})[y] = sorted(codes)
        c = [x for codes in acc[name].values() for x in codes]
        row = by_name[name]
        row[9], row[10], row[11] = c.count("anba1"), c.count("anba2"), c.count("allstar")
        # flags: 1 Top-78, 2 MVP, 4 All-NBA, 8 All-Star; a higher tier implies the lower ones
        fl = row[8] | (2 if "mvp" in c else 0)
        if fl & 3 or any(x.startswith("anba") for x in c):
            fl |= 4
        if fl & 4 or "allstar" in c:
            fl |= 8
        row[8] = fl
        print("  ", name, {y: sorted(v) for y, v in years.items()})
    print(f"{len(won)} player(s) with honours from {FIRST} through {a.through}")
    if unknown:
        print("no bio.json row, skipped: " + ", ".join(sorted(unknown)))
    if a.write and won:
        dump(a.accolades, acc)
        dump(a.bio, bio)
        print(f"wrote {a.accolades} and {a.bio}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
