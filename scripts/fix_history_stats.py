#!/usr/bin/env python3
"""
fix_history_stats.py  --  v1.0.0 (27 December 2026)
data_history.bin WITH ITS STATS TAKEN AGAIN FROM nba-boxscores, seasons 1985-86 to 2023-24.

    python scripts/fix_history_stats.py --archive <clone of aderoa/nba-boxscores>
        [--history data_history.bin] [--out data_history.bin] [--report docs/history-fix]
        [--from 1986] [--through 2024] [--check]      (--check: compare only, write no .bin)

WHY. Where a player's real figure was 0, data_history.bin often carries an invented number:
Michael Jordan, 3 Nov 1995 v Charlotte, 0 steals and 0 blocks in the box score, 5 and 1 in the
file. From 1985-86 on that is the whole of the difference with nba-boxscores (99.9% of the
differing assists, steals, blocks, turnovers and fouls are a real 0). Points always agree.

WHAT IT DOES. Every row of the file is KEPT: same player name, team, opponent, position,
season, game type, and the same order. Each row is paired with its game in nba-boxscores --
the same player, the same season, the same points, game by game -- and its stat columns are
replaced by the archive's. A row with no game in the archive is left exactly as it is and
listed in unmatched.csv.

WHAT IT LEAVES ALONE.
  * Seasons before --from (1985-86). The archive has holes there (points but no minutes,
    rebounds or assists on many lines) and a rebuild would turn the holes into zeros.
  * Minutes, when the archive has 0 for a row the file gives minutes to, and when the two are
    within a minute of each other (the file has tenths from 2006-07, the archive whole minutes).
  * A stat the archive has no figure for (null).

Standard library only. Nothing is fetched: the archive is read from a clone.
"""
import argparse, collections, csv, gzip, json, os, sys

VERSION = "v1.0.0"
COLS = [("min", 3, "min"), ("pts", 4, "pts"), ("fgm", 5, "fgm"), ("fga", 6, "fga"), ("tpm", 7, "tpm"),
        ("tpa", 8, "tpa"), ("ftm", 9, "ftm"), ("fta", 10, "fta"), ("oreb", 11, "oreb"), ("dreb", 12, "dreb"),
        ("reb", 13, "reb"), ("ast", 14, "ast"), ("stl", 15, "stl"), ("blk", 16, "blk"), ("tov", 17, "tov"),
        ("pf", 18, "pf")]
SHOW = ["pts", "reb", "ast", "stl", "blk", "tov", "pf"]      # the season table's totals
IDX = {c[0]: c[1] for c in COLS}
TM, OP, TY, SY = 0, 1, 19, 20


def n(v):
    return int(v or 0)


def pair(rows, games):
    """rows of the file and games of the archive for one player-season -> ([(row, game)], rows
    left, games left). In order when the points agree game by game; otherwise one by one on
    (points, field goals, free throws), then on the points alone, earliest game first."""
    if len(rows) == len(games) and all(r[4] == n(g.get("pts")) for r, g in zip(rows, games)):
        return list(zip(rows, games)), [], []
    out, later = [], []
    pool = collections.defaultdict(list)
    for g in games:
        pool[(n(g.get("pts")), n(g.get("fgm")), n(g.get("ftm")))].append(g)
    for r in rows:
        q = pool.get((r[4], r[5], r[9]))
        if q:
            out.append((r, q.pop(0)))
        else:
            later.append(r)
    rest = collections.defaultdict(list)
    for q in pool.values():
        for g in q:
            rest[n(g.get("pts"))].append(g)
    for q in rest.values():
        q.sort(key=lambda g: (g.get("date") or "", g.get("gameId") or ""))
    left = []
    for r in later:
        q = rest.get(r[4])
        if q:
            out.append((r, q.pop(0)))
        else:
            left.append(r)
    return out, left, [g for q in rest.values() for g in q]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--archive", required=True, help="a clone of aderoa/nba-boxscores")
    ap.add_argument("--history", default="data_history.bin")
    ap.add_argument("--out", default="data_history.bin")
    ap.add_argument("--report", default=os.path.join("docs", "history-fix"))
    ap.add_argument("--from", dest="first", type=int, default=1986, help="first END year corrected")
    ap.add_argument("--through", type=int, default=2024)
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    data = os.path.join(a.archive, "data")
    print(f"fix_history_stats {VERSION}   {a.history}, seasons {a.first - 1}-{str(a.first)[2:]} to "
          f"{a.through - 1}-{str(a.through)[2:]}")
    with open(a.history, "rb") as f:
        blob = json.loads(gzip.decompress(f.read()))
    D, T = blob["d"], blob["t"]
    pn = json.load(open(os.path.join(data, "player_names.json"), encoding="utf-8"))
    ctx = json.load(open(os.path.join(data, "player_names_context.json"), encoding="utf-8"))
    by_season = collections.defaultdict(lambda: collections.defaultdict(list))
    for name, rows in D.items():
        for r in rows:
            by_season[r[SY]][name].append(r)

    season_rows, unmatched, players = [], [], []
    changed = collections.Counter()
    zeros = collections.Counter()
    kept_min = 0
    for sy in sorted(by_season):
        groups = by_season[sy]
        before = {t: sum(r[IDX[t]] for rows in groups.values() for r in rows) for t in SHOW}
        n_rows = sum(len(v) for v in groups.values())
        stats = {"paired": 0, "file_only": 0, "archive_only": 0, "rows_changed": 0}
        if a.first <= sy <= a.through:
            arch = collections.defaultdict(list)
            with open(os.path.join(data, str(sy), "boxscores.ndjson"), encoding="utf-8") as f:
                for line in f:
                    if line.strip():
                        g = json.loads(line)
                        arch[g.get("personId")].append(g)
            for v in arch.values():
                v.sort(key=lambda g: (g.get("date") or "", g.get("gameId") or ""))
            by_name = collections.defaultdict(list)
            for pid, v in arch.items():
                # a man traded in mid-season can have a context spelling under either club
                names = {ctx.get(f"{g.get('name')}|{sy}|{g.get('team')}") or pn.get(g.get("name"), g.get("name"))
                         for g in v}
                for nm in names:
                    by_name[nm].append(pid)
            used = set()
            todo = []
            for name, rows in groups.items():                 # 1: his name, and the same games
                sig = [r[4] for r in rows]
                pid = next((p for p in by_name.get(name, []) if p not in used
                            and [n(g.get("pts")) for g in arch[p]] == sig), None)
                if pid is None:
                    todo.append((name, rows))
                else:
                    used.add(pid)
                    groups[name] = (rows, pid)
            todo2 = []
            for name, rows in todo:                           # 2: his name, games paired one by one
                cand = [p for p in by_name.get(name, []) if p not in used]
                if len(cand) == 1:
                    used.add(cand[0])
                    groups[name] = (rows, cand[0])
                else:
                    todo2.append((name, rows))
            todo3 = []
            for name, rows in todo2:                          # 3: another spelling -- the same points, game for game
                want = sorted(r[4] for r in rows)
                cand = [p for p, v in arch.items() if p not in used and len(v) == len(rows) and len(v) >= 3
                        and sorted(n(g.get("pts")) for g in v) == want]
                if len(cand) == 1:
                    used.add(cand[0])
                    groups[name] = (rows, cand[0])
                else:
                    todo3.append((name, rows))
            for name, rows in todo3:                          # 4: ... or nearly: a game or two missing on one side
                want = collections.Counter(r[4] for r in rows)
                cand = []
                for p, v in arch.items():
                    if p in used or len(v) < 10 or len(rows) < 10:
                        continue
                    both = sum((want & collections.Counter(n(g.get("pts")) for g in v)).values())
                    if both >= 0.95 * max(len(v), len(rows)):
                        cand.append(p)
                if len(cand) == 1:
                    used.add(cand[0])
                    groups[name] = (rows, cand[0])
                else:
                    groups[name] = (rows, None)
            for name, (rows, pid) in groups.items():
                if pid is None:
                    stats["file_only"] += len(rows)
                    unmatched += [["in the file, not in the archive", sy, name, T[r[TM]], T[r[OP]], r[TY], r[4], "", ""]
                                  for r in rows]
                    continue
                prs, left, spare = pair(rows, arch[pid])
                stats["file_only"] += len(left)
                stats["archive_only"] += len(spare)
                unmatched += [["in the file, not in the archive", sy, name, T[r[TM]], T[r[OP]], r[TY], r[4], "", ""]
                              for r in left]
                unmatched += [["in the archive, not in the file", sy, name, g.get("team"), g.get("opp"), "",
                               n(g.get("pts")), g.get("date"), g.get("gameId")] for g in spare]
                tot = collections.Counter()
                for r, g in prs:
                    stats["paired"] += 1
                    touched = False
                    for tag, i, key in COLS:
                        v = g.get(key)
                        if v is None:
                            continue
                        v = int(v)
                        if tag == "min" and ((v == 0 and r[i]) or abs(r[i] - v) < 1):
                            if v != r[i]:
                                kept_min += 1
                            continue
                        if v != r[i]:
                            if r[TY] == 0:
                                tot[(tag, 0)] += r[i]; tot[(tag, 1)] += v
                            changed[(sy, tag)] += 1
                            if v == 0:
                                zeros[(sy, tag)] += 1
                            r[i] = v
                            touched = True
                        elif r[TY] == 0:
                            tot[(tag, 0)] += v; tot[(tag, 1)] += v
                    stats["rows_changed"] += touched
                if any(tot[(t, 0)] != tot[(t, 1)] for t, _i, _k in COLS):
                    players.append([sy, name] + [x for t, _i, _k in COLS for x in
                                                 ((tot[(t, 0)], tot[(t, 1)]) if tot[(t, 0)] != tot[(t, 1)] else ("", ""))])
            for pid, v in arch.items():
                if pid not in used:
                    stats["archive_only"] += len(v)
                    nm = pn.get(v[0].get("name"), v[0].get("name"))
                    unmatched += [["in the archive, not in the file", sy, nm, g.get("team"), g.get("opp"), "",
                                   n(g.get("pts")), g.get("date"), g.get("gameId")] for g in v]
            groups = {k: v[0] for k, v in groups.items()}
        after = {t: sum(r[IDX[t]] for rows in groups.values() for r in rows) for t in SHOW}
        n_after = sum(len(v) for v in groups.values())
        season_rows.append([f"{sy - 1}-{str(sy)[2:]}", n_rows, n_after, stats["paired"], stats["rows_changed"],
                            stats["file_only"], stats["archive_only"]]
                           + [x for t in SHOW for x in (before[t], after[t])])

    os.makedirs(a.report, exist_ok=True)

    def write(name, head, rows):
        with open(os.path.join(a.report, name), "w", encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            w.writerow(head)
            w.writerows(rows)
    write("by_season.csv", ["season", "rows before", "rows after", "rows paired", "rows changed",
                            "rows not in the archive", "archive rows not in the file"]
          + [x for t in SHOW for x in (t + " before", t + " after")], season_rows)
    write("unmatched.csv", ["which", "season_end", "player", "team", "opp", "game type (0 reg, 1 playoffs, 2 Finals)",
                            "pts", "date", "game_id"], unmatched)
    write("player_seasons.csv", ["season_end", "player"] + [x for t, _i, _k in COLS for x in (t + " before", t + " after")],
          sorted(players))
    write("figures_changed.csv", ["season_end", "stat", "figures changed", "of them a real 0"],
          [[sy, t, c, zeros[(sy, t)]] for (sy, t), c in sorted(changed.items())])
    tot_rows = sum(r[1] for r in season_rows)
    print(f"  {tot_rows} row(s) in the file, {sum(r[2] for r in season_rows)} after; "
          f"{sum(r[3] for r in season_rows)} paired, {sum(r[4] for r in season_rows)} changed, "
          f"{sum(r[5] for r in season_rows)} not in the archive, {sum(r[6] for r in season_rows)} archive row(s) not in the file")
    print(f"  {sum(changed.values())} figure(s) changed, {sum(zeros.values())} of them a real 0; "
          f"{kept_min} minute figure(s) left as the file has them")
    if not a.check:
        raw = json.dumps(blob, separators=(",", ":")).encode()
        with open(a.out, "wb") as f:
            f.write(gzip.compress(raw, 6, mtime=0))
        print(f"  -> {a.out}  ({os.path.getsize(a.out) / 1e6:.1f} MB)")
    print(f"  -> {a.report}{os.sep}by_season.csv, unmatched.csv, player_seasons.csv, figures_changed.csv")
    return 0


if __name__ == "__main__":
    sys.exit(main())
