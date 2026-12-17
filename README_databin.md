# data.bin regeneration

`data.bin` powers Draft Roulette (and other BoxScoreLab games). It is rebuilt
from the `nba-boxscores` database so the current season stays fresh.

## Files
- `scripts/build_databin.py` — the generator (stdlib only). Rebuilds BOTH data.bin and salaries.json.
- `scripts/add_bio_rows.py` — adds `bio.json` rows for players new in the current season (see below).
- `data_history.bin` — FROZEN seasons <= 2024 (built once; never changes).
- `positions.csv` — your Sheet2 export (PLAYER + POSITION columns). Authoritative for positions.
- `salaries_sheet.csv` — your Sheet1 export (PLAYER, TEAM, and a per-season salary column).
  Column "2027" = the 2026-27 salary. Authoritative for who's eligible in the current season.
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
3. Export Sheet1 (PLAYER, TEAM, season-salary columns) as `salaries_sheet.csv` and commit it.
   Re-export both whenever they change (new rookies, position fixes, updated salaries).

   IMPORTANT: a current-season player only appears on the wheel if they have a salary
   entry for that season. The salary column header must match --salary-col-header
   (now "2027" for the 2026-27 season). Each new season, bump --salary-season,
   --salary-col-header, and the cap in the workflow.

## 2026-27 season switch (what is set, what is still a placeholder)
- Set: the salary step targets 2026-27 (`--salary-season 2026 --salary-col-header "2027"`).
  It only replaces the entries for 2026; 2025-26 and earlier entries in `salaries.json` stay.
- PLACEHOLDER — the official 2026-27 cap: `SEASON_CAP_2026` in
  `.github/workflows/build-databin.yml` is `"0"`. While it is 0 the salary step is
  skipped and `salaries.json` stays exactly as it is (data.bin still rebuilds).
  Put the official figure in dollars there (no `$` or commas).
- PLACEHOLDER — the salary sheet: the committed `salaries_sheet.csv` is the 2025-26
  export; its "2027" column predates the 2026 offseason (no 2026 draft picks, free-agent
  signings or trades). Re-export Sheet1 and commit it before setting the cap.
- If the sheet has no column named exactly as `--salary-col-header`, the salary step now
  stops with an error and leaves `salaries.json` unchanged (it used to read column D
  silently, which after a season bump is last season's money).
- Minimum games: unchanged. The Dream Team needs `DT_MIN_GP = 20` games in a season for
  a player-season card (index.html / dream-team-daily.html), the bio pool needs 20 career
  games, and 73-9 needs 1 game plus a salary entry and a bio row. A 2026-27 season
  qualifies on its own as soon as a player reaches those counts.
- Dream Team ratings: 2026-27 cards need 2026-27 Global Rating values in `GR_DATA`
  (and `"2026-27"` appended to `GR_SEASONS`) in index.html. Not added here.

## New players' bio rows (2026-27 on)
`bio.json` comes from the nationalities sheet. For players who are in data.bin in the
newest season but have no bio row (2026 draft picks, first-time NBA players), export the
sheet as CSV and run:
```
python scripts/add_bio_rows.py --nationalities nationalities.csv            # report only
python scripts/add_bio_rows.py --nationalities nationalities.csv --write
```
It appends `[name, birth year, birthplace, pos, college/team, draft year, pick, region, 0, 0, 0, 0]`,
never touches existing rows, takes the region from rows already in bio.json for the same
birthplace, and lists anyone missing from the sheet or born somewhere bio.json has never seen.

## Regenerate (manual)
```
python scripts/build_databin.py \
  --history data_history.bin \
  --positions positions.csv \
  --salaries-sheet salaries_sheet.csv --salaries-out salaries.json \
  --salary-season 2026 --salary-col-header "2027" --season-cap <official 2026-27 cap> \
  --recent-from 2025 --out data.bin
```
This pulls 2025 + 2026 from the database and 2027 (and any later season the database
lacks) from the second source, maps NBA.com names -> HoopsHype via the committed
`player_names.json` / `player_names_context.json`, and resolves each position as:
sheet > carried-forward > stat-inferred (rookies only).

## Regenerate (automatic)
`.github/workflows/build-databin.yml` runs daily (13:30 UTC) and on demand, committing
`data.bin` only when it changed.

## Position priority
1. `positions.csv` (your sheet) — wins whenever the player is listed.
2. Carried-forward from `data_history.bin` — for players not in the sheet.
3. Stat-profile inference — only for brand-new players in neither.
