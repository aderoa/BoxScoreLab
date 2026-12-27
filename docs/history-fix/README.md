# data_history.bin: stats taken again from nba-boxscores (1985-86 to 2023-24)

Made by `scripts/fix_history_stats.py` on 27 December 2026 from the `data_history.bin` on `main`
and `aderoa/nba-boxscores` as of that day.

## What was wrong
Where a player's real figure was 0, the file often had an invented number. Michael Jordan,
3 Nov 1995 v Charlotte: 0 steals and 0 blocks in the box score, 5 and 1 in the file. His
1995-96 regular season read 203 steals and 70 blocks (real: 180 and 42); Stephen Curry's
2015-16 read 183 and 33 (real: 169 and 15). Points always agreed.

## What changed
Every row is kept, in the same order, with the same player name, team, opponent, position,
season and game type. Each row from 1985-86 to 2023-24 is paired with its game in
nba-boxscores and its stat columns are replaced by the archive's.

| | |
|---|---|
| Rows in the file, before and after | 1,423,641 and 1,423,641 |
| Rows from 1985-86 to 2023-24 | 983,463 |
| ... paired with their game | 982,656 |
| ... with at least one figure changed | 667,881 |
| ... not found in the archive, left as they were | 807 |
| Archive rows the file does not have (not added) | 632 |
| Figures changed | 1,089,539, of which 1,067,121 are a real 0 |
| Rows before 1985-86 changed | 0 |

Totals, 1985-86 to 2023-24, all game types:

| | before | after |
|---|---|---|
| Points | 9,792,385 | 9,792,385 |
| Rebounds | 4,082,554 | 4,082,561 |
| Assists | 2,489,951 | 2,193,354 |
| Steals | 1,089,234 | 751,694 |
| Blocks | 757,311 | 478,201 |
| Turnovers | 1,697,953 | 1,370,757 |
| Fouls | 2,332,063 | 2,074,957 |

## What was left alone
- **Seasons before 1985-86.** The archive has holes there, and a rebuild would turn them into zeros.
- **Minutes**, when the archive has 0 for a row the file gives minutes to, or when the two are
  within a minute (the file has tenths from 2006-07, the archive whole minutes): 456,739 rows.
- **Rows with no game in the archive** (807). Most are players nba-boxscores does not have at
  all in those seasons: Loy Vaught 1990-91 to 1995-96 (474 rows), Ed O'Bannon 1995-96 (64),
  Isaac Austin 1991-92 to 1993-94 (92), Robert Werdann (41). They still carry the old numbers.

## Files
- `by_season.csv`: per season, rows before and after, rows paired, changed and unmatched, and the
  totals of points, rebounds, assists, steals, blocks, turnovers and fouls before and after.
- `unmatched.csv`: every row of the file with no game in the archive, and every archive row
  the file does not have.
- `player_seasons.csv`: regular-season totals that change, one row per player and season.
- `figures_changed.csv`: per season and stat, figures changed and how many are a real 0.

## Not in this change
`data.bin` is not touched here. The nightly build makes it from `data_history.bin`, so the new
numbers reach the games at the first build after this is merged. To try it before that:

run the build command of `.github/workflows/build-databin.yml` with `--out data.test.bin` and
`--salaries-out salaries.test.json`, so that neither live file is written.

## To run it again
    python scripts/fix_history_stats.py --archive <clone of aderoa/nba-boxscores>
`--check` compares and writes the report without writing the `.bin`.
