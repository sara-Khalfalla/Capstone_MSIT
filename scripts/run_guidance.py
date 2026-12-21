"""Run the cohort guidance engine (M3) on the synthetic cohort and report.

Scores every student, assigns mentors priority-first, writes
data/synthetic/readiness_scores.csv, data/synthetic/assignments_engine.csv and
data/synthetic/assignment_runs.csv (run records with cohort-level measures for
the admin console), and prints a comparison with the single-attribute baseline at current
capacity and with tight capacity (every caseload cap cut by 15%).

Usage:
    python scripts/run_guidance.py
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]

from baseline_assign import baseline_assign  # noqa: E402
from rpo_engine.evaluate import disparity, summarize  # noqa: E402
from rpo_engine.matching import assign  # noqa: E402
from rpo_engine.run import AS_OF, run_engine  # noqa: E402

DATA = ROOT / "data" / "synthetic"
ROWS = [("First-choice specialty", "first_choice_rate", "{:.1%}"),
        ("Priority tier in first choice", "priority_first_choice_rate", "{:.1%}"),
        ("Fullest mentor (share of cap)", "max_load_ratio", "{:.0%}"),
        ("Load spread (max - min share)", "load_ratio_spread", "{:.2f}"),
        ("Most priority students, one mentor", "max_priority_per_mentor", "{}")]


def comparison(title, students, mentors, readiness, engine_rows):
    base = summarize(baseline_assign(students, mentors), readiness, students, mentors)
    eng = summarize(engine_rows, readiness, students, mentors)
    print(f"\n{title} ({mentors['caseload_cap'].sum()} seats)")
    print(f"  {'Measure':36}{'Baseline':>10}{'Engine':>10}")
    for label, key, fmt in ROWS:
        print(f"  {label:36}{fmt.format(base[key]):>10}{fmt.format(eng[key]):>10}")


def runs_table(r) -> pd.DataFrame:
    """Run 1 (baseline) stays active; run 2 (engine) is proposed for review (FR-08)."""
    tiers = r.readiness["tier"].value_counts().reindex(["priority", "check_in", "on_track"], fill_value=0)
    rows = []
    for run_id, method, status, table in ((1, "baseline", "active", r.baseline),
                                          (2, "guidance_engine", "proposed", r.assignments)):
        m = summarize(table, r.readiness, r.students, r.mentors)
        m = {k: round(v, 4) if isinstance(v, float) else v for k, v in m.items()}
        m["tiers"] = {k: int(v) for k, v in tiers.items()}
        rows.append({"run_id": run_id, "method": method, "status": status,
                     "as_of": AS_OF.isoformat(), "metrics": json.dumps(m)})
    return pd.DataFrame(rows)


def main() -> None:
    r = run_engine(DATA)
    r.readiness.to_csv(DATA / "readiness_scores.csv", index=False)
    r.assignments.drop(columns=["tier", "source"]).to_csv(DATA / "assignments_engine.csv", index=False)
    runs_table(r).to_csv(DATA / "assignment_runs.csv", index=False)

    tiers = r.readiness["tier"].value_counts()
    print(f"Guidance run 2 | as of {AS_OF} | {len(r.students)} students, {len(r.mentors)} mentors")
    print(f"Scored and assigned in {r.seconds:.2f} s (goal G2: under 5 s)")
    print("Tiers: " + ", ".join(f"{t} {tiers.get(t, 0)}" for t in ("priority", "check_in", "on_track")))

    print("\nLowest five scores, with the factors a mentor sees:")
    for row in r.readiness.nsmallest(5, "score").itertuples(index=False):
        f = json.loads(row.factors)
        print(f"  {row.student_id}  {row.score:5.1f}  {row.tier:9} missed {f['missed']}/{f['due_steps']}"
              f" due, {f['missed_last_30_days']} in last 30 days, on time {f['timeliness']:.0%}")

    comparison("Current capacity", r.students, r.mentors, r.readiness, r.assignments)
    tight = r.mentors.assign(caseload_cap=r.mentors["caseload_cap"].map(lambda c: math.ceil(c * 0.85)))
    comparison("Tight capacity, every cap -15%", r.students, tight, r.readiness,
               assign(r.students, tight, r.readiness))

    print("\nDisparity check by applicant type (engine, current capacity):")
    print(disparity(r.assignments, r.readiness, r.students).to_string())


if __name__ == "__main__":
    main()
