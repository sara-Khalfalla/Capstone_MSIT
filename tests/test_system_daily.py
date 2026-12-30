"""System-level checks for goal G3 (Unit 7): a deadline that passes is reflected
in the next nightly run, and a step left pending past its deadline is reported
to the mentor as overdue rather than silently lowering the score."""
import json
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

from rpo_engine.readiness import score_cohort, score_student

DATA = Path(__file__).resolve().parents[1] / "data" / "synthetic"
AS_OF = date(2026, 10, 29)


def history(*steps):
    return pd.DataFrame(steps, columns=["step_id", "due_date", "status", "completed_on"])


def test_a_pending_step_past_its_deadline_is_reported_as_overdue():
    r = score_student(history(
        ("A", "2026-10-01", "completed", "2026-09-30"),
        ("B", "2026-10-27", "pending", None),     # deadline passed two days ago, not done
        ("C", "2026-11-20", "pending", None),
    ), AS_OF)
    assert r.factors["overdue"] == 1
    assert r.factors["missed"] == 0               # "missed" stays the student's own record
    assert r.factors["days_to_next_deadline"] == 22


def test_every_new_miss_is_flagged_within_one_simulated_day():
    students = pd.read_csv(DATA / "students.csv")
    roadmap = pd.read_csv(DATA / "roadmap_steps.csv")
    progress = pd.read_csv(DATA / "progress.csv")
    rows = progress.merge(roadmap[["step_id", "due_date"]], on="step_id")
    pending = rows[(rows["status"] == "pending") & (pd.to_datetime(rows["due_date"]).dt.date > AS_OF)]
    deadline = pd.to_datetime(pending["due_date"]).dt.date.min()   # the next deadline in the cohort
    late = set(pending.loc[pd.to_datetime(pending["due_date"]).dt.date == deadline, "student_id"])
    assert late, "the cohort should have students with the next deadline still open"

    before = score_cohort(students, roadmap, progress, deadline - timedelta(days=1)).set_index("student_id")
    after = score_cohort(students, roadmap, progress, deadline + timedelta(days=1)).set_index("student_id")
    def overdue(df, s):
        return json.loads(df.at[s, "factors"])["overdue"]

    for s in late:
        assert overdue(after, s) == overdue(before, s) + 1, s
        assert after.at[s, "score"] < before.at[s, "score"], s
