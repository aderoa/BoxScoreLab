#!/usr/bin/env python3
"""
add_bio_rows.py - add bio.json rows for players new in the current season (2026-27 on),
so they can appear in Career mode clues, the Daily Dream Team and 73-9.

bio.json was built from the nationalities sheet (PLAYER, BIRTHDAY, BIRTH STATE /
COUNTRY, BIRTH CITY, NATIONALITY, POS, HEIGHT, WEIGHT, COLLEGE / TEAM, DRAFT, PICK):
every one of its 5,105 rows matches that sheet. This script reads a fresh export of the
same sheet and appends, for each player who is in data.bin from --season on but has no
bio row yet:

  [PLAYER, birth year, BIRTH STATE / COUNTRY, POS, COLLEGE / TEAM, DRAFT, PICK,
   region, 0, 0, 0, 0]

region (us / americas / europe / africa / asia_oceania) is taken from the rows bio.json
already has for the same birthplace; a birthplace it has never seen is reported and the
player is skipped (add him by hand). The four honour columns start at 0: a newcomer has
no All-Star or All-NBA selections yet. Existing rows are never changed or reordered.

  python scripts/add_bio_rows.py --nationalities nationalities.csv              # dry run
  python scripts/add_bio_rows.py --nationalities nationalities.csv --write
Options: --bio bio.json  --databin data.bin  --season 2027 (END year; default: newest in data.bin)
Standard library only.
"""
import argparse, collections, csv, gzip, json, sys

# The sheet writes 2026 rookies as PG/SG/SF/PF; bio.json and the games use G/F/C (or pairs).
POS = {"PG": "G", "SG": "G", "SF": "F", "PF": "F"}
SY = 20   # season END year column in data.bin rows (build_databin.py G["SY"])


def load_blob(path):
    with open(path, "rb") as f:
        return json.loads(gzip.decompress(f.read()))


def birth_year(s):
    s = (s or "").strip()
    for part in reversed(s.replace("-", "/").split("/")):
        if len(part) == 4 and part.isdigit():
            return int(part)
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--nationalities", required=True, help="CSV export of the nationalities sheet")
    ap.add_argument("--bio", default="bio.json")
    ap.add_argument("--databin", default="data.bin")
    ap.add_argument("--season", type=int, default=0, help="season END year (2027 = 2026-27); default newest")
    ap.add_argument("--write", action="store_true", help="write bio.json (default: report only)")
    a = ap.parse_args()

    with open(a.bio, encoding="utf-8") as f:
        bio = json.load(f)
    have = {r[0] for r in bio}
    votes = collections.defaultdict(collections.Counter)
    for r in bio:
        if r[2] and r[7]:
            votes[r[2]][r[7]] += 1
    region = {place: c.most_common(1)[0][0] for place, c in votes.items()}

    d = load_blob(a.databin)["d"]
    season = a.season or max(r[SY] for rows in d.values() for r in rows)
    need = sorted(n for n, rows in d.items() if n not in have and any(r[SY] >= season for r in rows))
    print(f"{len(need)} player(s) in data.bin from season {season - 1}-{str(season)[-2:]} on without a bio row")

    with open(a.nationalities, encoding="utf-8-sig") as f:
        sheet = {}
        for r in csv.DictReader(f):
            r = {(k or "").strip().upper(): (v or "").strip() for k, v in r.items()}
            if r.get("PLAYER"):
                sheet[r["PLAYER"]] = r

    add, no_sheet, no_region = [], [], []
    for name in need:
        r = sheet.get(name)
        if not r:
            no_sheet.append(name)
            continue
        place = r.get("BIRTH STATE / COUNTRY", "")
        if place not in region:
            no_region.append(f"{name} ({place or 'no birthplace'})")
            continue
        draft = r.get("DRAFT", "")
        add.append([name, birth_year(r.get("BIRTHDAY")), place, POS.get(r.get("POS", ""), r.get("POS", "")), r.get("COLLEGE / TEAM", ""),
                    int(float(draft)) if draft else 0, r.get("PICK", ""), region[place], 0, 0, 0, 0])

    for row in add:
        print("  add", json.dumps(row, ensure_ascii=False))
    if no_sheet:
        print(f"{len(no_sheet)} not in the sheet export (need a row there first): " + ", ".join(no_sheet))
    if no_region:
        print(f"{len(no_region)} with a birthplace bio.json has never seen (add by hand): " + ", ".join(no_region))
    if a.write and add:
        with open(a.bio, "w", encoding="utf-8") as f:
            json.dump(bio + add, f, ensure_ascii=False, separators=(",", ":"))
            f.write("\n")
        print(f"wrote {a.bio}: +{len(add)} row(s)")
    elif add:
        print("dry run: nothing written (add --write)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
