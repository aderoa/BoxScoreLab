# data.bin regeneration

`data.bin` powers Draft Roulette (and other BoxScoreLab games). It is rebuilt
from the `nba-boxscores` database so the current season stays fresh.

## Files
- `scripts/build_databin.py` — the generator (stdlib only). Rebuilds BOTH data.bin and salaries.json.
- `scripts/add_bio_rows.py` — adds `bio.json` rows for players new in the current season (see below).
- `data_history.bin` — FROZEN seasons <= 2024 (built once; never changes).
  Its stats for 1985-86 to 2023-24 were taken again from nba-boxscores on 27 Dec 2026
  (`scripts/fix_history_stats.py`; what changed: `docs/history-fix/`).
- `positions.csv` — your Sheet2 export (PLAYER + POSITION columns). Authoritative for positions.
- `salaries_sheet_2026-27.csv` — PLAYER, TEAM and "2027" (the 2026-27 salary) from the
  "Future Salaries" tab of Database Light. Authoritative for who's eligible in the current season.
- `salaries_sheet.csv` — the older 2025-26 Sheet1 export. Kept, no longer read by the workflow.
- `player_names_new.json` — NBA.com -> HoopsHype spelling (from the "HM Codes" tab) for 2026-27
  newcomers that `player_names.json` in nba-boxscores does not have yet. `player_names.json` always wins.
- `scripts/add_season_honors.py` — the 2026-27 star-status switch, OFF for now (see below).
- `data.bin` — OUTPUT: the box-score blob the games load.
- `salaries.json` — OUTPUT: the salary file that gates which player-seasons appear on the wheel.

## Where the box scores come from
- Seasons through 2025-26: `aderoa/nba-boxscores` (`data/<END year>/boxscores.ndjson`).
- 2026-27 on, while nba-boxscores has no file for the season: the nightly export in
  `jsierrahoopshype/nba-stat-streaks`, same layout and row format, NBA.com ids:
  https://jsierrahoopshype.github.io/nba-stat-streaks/exports/nba-boxscores/data/2027/boxscores.ndjson
  (what it holds and what it left out: `.../exports/nba-boxscores/manifest.json`).
  Ball Don't Lie box scores mapped to NBA.com ids, regular season only, NBA Cup final
  excluded, rebuilt in full every night around 09:20 UTC (before this repo's 13:30 build).
  Players already in nba-boxscores keep the exact name spelling used there, so their
  rows join their existing history.
- `build_databin.py` reads the second source (`--fallback-base`) ONLY for a season the
  database repo answers 404 for. As soon as nba-boxscores has `data/2027/`, it wins
  and the export is no longer read. `--fallback-base ""` turns it off.
- Plus-minus (`pm`) is null in the export when Ball Don't Lie does not send it; nothing
  here reads it.

## One-time setup
1. Build the frozen history blob once from your current full data.bin:
   ```
   python scripts/build_databin.py --freeze-history data.bin --history data_history.bin
   ```
   Commit `data_history.bin`. (It holds 1947–2024 and never needs rebuilding.)
2. Export Sheet2 (PLAYER + POSITION) as `positions.csv` and commit it.
3. Export PLAYER, TEAM and the season-salary column as `salaries_sheet_2026-27.csv` and commit it.
   Re-export both whenever they change (new rookies, position fixes, updated salaries).

   IMPORTANT: a current-season player only appears on the wheel if they have a salary
   entry for that season. The salary column header must match --salary-col-header
   (now "2027" for the 2026-27 season). Each new season, bump --salary-season,
   --salary-col-header, and the cap in the workflow.

## 2026-27 season switch
- The salary step targets 2026-27 (`--salary-season 2026 --salary-col-header "2027"`).
  It only replaces the entries for 2026; 2025-26 and earlier entries in `salaries.json` stay.
- Cap: `SEASON_CAP_2026: "164961000"` in `.github/workflows/build-databin.yml` (official
  2026-27 cap, $164,961,000).
- Salaries: `salaries_sheet_2026-27.csv`, exported 2026-12-22 from Database Light, tab
  "Future Salaries":
  https://docs.google.com/spreadsheets/d/1Wxqb2qD848ZEb0jVpVkJfN4-XzKy5qhOmdWMeFTe1ow/edit?gid=1256850058
  It is a snapshot: after trades or signings, export that tab again and keep the PLAYER, TEAM
  and 2027 columns. The tab spells "Sergio De Larrea" with a capital D; the box scores and the
  Bio Data tab use "Sergio de Larrea", so the snapshot does too.
- If the sheet has no column named exactly as `--salary-col-header`, the salary step now
  stops with an error and leaves `salaries.json` unchanged (it used to read column D
  silently, which after a season bump is last season's money).
- Minimum games: unchanged. The Dream Team needs `DT_MIN_GP = 20` games in a season for
  a player-season card (index.html / dream-team-daily.html), the bio pool needs 20 career
  games, and 73-9 needs 1 game plus a salary entry and a bio row. A 2026-27 season
  qualifies on its own as soon as a player reaches those counts.
- Dream Team ratings: 2026-27 cards need 2026-27 Global Rating values in `GR_DATA`
  (and `"2026-27"` appended to `GR_SEASONS`) in index.html. Not added here.

## Star status / honours for 2026-27: OFF until the real awards are announced
2026-27 is in the box scores and salaries, but no 2026-27 award counts anywhere: `accolades.json`
(73-9 badges) and the honour columns of `bio.json` (Career mode status) stop at 2025-26.

To switch it on, change ONE line in `.github/workflows/build-databin.yml`:
```
HONORS_THROUGH: "2026"   ->   HONORS_THROUGH: "2027"
```
From the next run, `scripts/add_season_honors.py` reads the "Awards" tab of Database Light
(rows with YEAR 2027) and adds All-Star, All-NBA, All-Defensive, All-Rookie, MVP, Finals MVP,
DPOY, ROY, Sixth Man, MIP, All-Star MVP, scoring leader and champion to both files. Rows added
to the tab later are picked up daily. Weekly/monthly awards and the NBA Cup are ignored, as
before. Seasons through 2025-26 are never rewritten. Setting it back to "2026" stops updates but
does not remove honours already added. Preview without writing:
```
python scripts/add_season_honors.py --through 2027
```
Not covered by the switch: the Dream Team pages carry their own award lists (`DT_AW`, `DT_WON`)
inside the HTML. They stop at 2025-26 and need updating together with `GR_DATA`.

## New players' bio rows (2026-27 on)
`bio.json` comes from the nationalities sheet. For players who are in data.bin in the
newest season but have no bio row (2026 draft picks, first-time NBA players), export the
sheet as CSV and run:
```
python scripts/add_bio_rows.py --nationalities nationalities.csv            # report only
python scripts/add_bio_rows.py --nationalities nationalities.csv --write
```
It appends `[name, birth year, birthplace, pos, college/team, draft year, pick, region, 0, 0, 0, 0]`,
turns PG/SG into G and SF/PF into F (bio.json's format), never touches existing rows, takes the region from rows already in bio.json for the same
birthplace, and lists anyone missing from the sheet or born somewhere bio.json has never seen.

## Regenerate (manual)
```
python scripts/build_databin.py \
  --history data_history.bin \
  --positions positions.csv \
  --extra-names player_names_new.json \
  --salaries-sheet salaries_sheet_2026-27.csv --salaries-out salaries.json \
  --salary-season 2026 --salary-col-header "2027" --season-cap 164961000 \
  --recent-from 2025 --out data.bin
```
This pulls 2025 + 2026 from the database and 2027 (and any later season the database
lacks) from the second source, maps NBA.com names -> HoopsHype via the committed
`player_names.json` / `player_names_context.json`, and resolves each position as:
sheet > carried-forward > stat-inferred (rookies only).

## Regenerate (automatic)
`.github/workflows/build-databin.yml` runs daily (13:30 UTC) and on demand, committing
`data.bin` only when it changed. Before committing, it scans the staged files for anything that
looks like an API key and stops if it finds one.

## Position priority
1. `positions.csv` (your sheet) — wins whenever the player is listed.
2. Carried-forward from `data_history.bin` — for players not in the sheet.
3. Stat-profile inference — only for brand-new players in neither.
