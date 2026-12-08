"""Baseline mentor assignment (single attribute: first-choice specialty).

This is the comparison baseline named in the proposal. It ignores readiness
and simply places each student, in ID order, with the mentor in their
first-choice specialty who has the most free seats. If that specialty is full
it tries the second choice, then any mentor with capacity. The Unit 5 guidance
engine (M3) will replace this with priority-first assignment and will be
compared against it.

Usage:
    python scripts/baseline_assign.py            # writes data/synthetic/assignments_baseline.csv
"""
from __future__ import annotations

import argparse
from pathlib import Path

import pandas as pd

DATA = Path(__file__).resolve().parents[1] / "data" / "synthetic"
FIT = {"first": 1.0, "second": 0.6, "other": 0.2}


def baseline_assign(students: pd.DataFrame, mentors: pd.DataFrame, run_id: int = 1) -> pd.DataFrame:
    free = dict(zip(mentors["mentor_id"], mentors["caseload_cap"]))
    by_specialty = mentors.groupby("specialty")["mentor_id"].apply(list).to_dict()

    def pick(candidates: list[str]) -> str | None:
        open_ = [m for m in candidates if free[m] > 0]
        if not open_:
            return None
        # most free seats first; mentor_id breaks ties so the result is repeatable
        return sorted(open_, key=lambda m: (-free[m], m))[0]

    rows = []
    for s in students.sort_values("student_id").itertuples(index=False):
        for level, pool in (
            ("first", by_specialty.get(s.first_choice_specialty, [])),
            ("second", by_specialty.get(s.second_choice_specialty, [])),
            ("other", list(free)),
        ):
            mentor = pick(pool)
            if mentor:
                free[mentor] -= 1
                rows.append({"run_id": run_id, "student_id": s.student_id,
                             "mentor_id": mentor, "specialty_fit": FIT[level]})
                break
    return pd.DataFrame(rows, columns=["run_id", "student_id", "mentor_id", "specialty_fit"])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data", type=Path, default=DATA)
    args = parser.parse_args()
    students = pd.read_csv(args.data / "students.csv")
    mentors = pd.read_csv(args.data / "mentors.csv")
    out = baseline_assign(students, mentors)
    out.to_csv(args.data / "assignments_baseline.csv", index=False)
    first = (out["specialty_fit"] == 1.0).mean() * 100
    print(f"Assigned {len(out)} of {len(students)} students; first-choice fit {first:.1f}%")


if __name__ == "__main__":
    main()
