"""Unit tests for the readiness score (M3, FR-05).

Mostly black-box: each test feeds a small, hand-built progress history to
score_student() or tier_for() and checks the result against the rule in the
design (docs/design/architecture.md), without relying on how it is computed.
"""
from datetime import date

import pandas as pd
import pytest

from rpo_engine.readiness import score_cohort, score_student, step_weight, tier_for

AS_OF = date(2026, 10, 29)


def history(*steps):
    """Build progress rows: (step_id, due_date, status, completed_on)."""
    return pd.DataFrame(steps, columns=["step_id", "due_date", "status", "completed_on"])


# --- Tier boundaries (boundary value analysis) --------------------------------

@pytest.mark.parametrize("score, tier", [
    (100.0, "on_track"), (70.0, "on_track"),
    (69.99, "check_in"), (50.0, "check_in"),
    (49.99, "priority"), (0.0, "priority"),
])
def test_tier_boundaries(score, tier):
    assert tier_for(score) == tier


# --- Score rules ---------------------------------------------------------------

def test_all_steps_done_on_time_scores_100():
    h = history(("A", "2026-09-01", "completed", "2026-08-30"),
                ("B", "2026-10-01", "completed", "2026-10-01"))
    result = score_student(h, AS_OF)
    assert result.score == 100.0 and result.tier == "on_track"


def test_all_due_steps_missed_scores_0():
    h = history(("A", "2026-09-01", "missed", None), ("B", "2026-10-01", "missed", None))
    result = score_student(h, AS_OF)
    assert result.score == 0.0 and result.tier == "priority"


def test_nothing_due_yet_is_on_track():
    h = history(("A", "2026-12-01", "pending", None))
    result = score_student(h, AS_OF)
    assert result.score == 100.0 and result.tier == "on_track"
    assert result.factors["due_steps"] == 0


def test_late_completion_scores_lower_than_on_time():
    on_time = history(("A", "2026-10-01", "completed", "2026-09-30"))
    late = history(("A", "2026-10-01", "completed", "2026-10-12"))
    assert score_student(late, AS_OF).score < score_student(on_time, AS_OF).score


def test_recent_miss_costs_more_than_old_miss():
    # Same two steps; only which one was missed differs.
    recent_miss = history(("OLD", "2026-07-01", "completed", "2026-07-01"),
                          ("NEW", "2026-10-25", "missed", None))
    old_miss = history(("OLD", "2026-07-01", "missed", None),
                       ("NEW", "2026-10-25", "completed", "2026-10-25"))
    assert score_student(recent_miss, AS_OF).score < score_student(old_miss, AS_OF).score


def test_future_steps_do_not_affect_score():
    base = history(("A", "2026-10-01", "completed", "2026-10-01"))
    with_future = pd.concat([base, history(("Z", "2027-02-01", "pending", None))])
    assert score_student(with_future, AS_OF).score == score_student(base, AS_OF).score


def test_factors_explain_the_score():
    h = history(("A", "2026-10-01", "completed", "2026-10-01"),
                ("B", "2026-10-20", "missed", None),
                ("C", "2026-11-05", "pending", None))
    f = score_student(h, AS_OF).factors
    assert f["due_steps"] == 2 and f["completed_due"] == 1 and f["missed"] == 1
    assert f["missed_last_30_days"] == 1
    assert f["days_to_next_deadline"] == 7
    assert 0 <= f["completion"] <= 1 and 0 <= f["timeliness"] <= 1


def test_step_weight_favours_recent_deadlines():
    assert step_weight(0) == pytest.approx(2.0)
    assert step_weight(0) > step_weight(30) > step_weight(120) > 1.0


# --- Cohort level ---------------------------------------------------------------

def test_protected_attributes_do_not_change_the_score():
    roadmap = pd.DataFrame({"step_id": ["A", "B"], "due_date": ["2026-09-01", "2026-10-01"]})
    students = pd.DataFrame({
        "student_id": ["S1", "S2"],
        "applicant_type": ["US citizen IMG", "Non-US citizen IMG"],
        "needs_visa_sponsorship": [False, True],
    })
    progress = pd.DataFrame({
        "student_id": ["S1", "S1", "S2", "S2"],
        "step_id": ["A", "B", "A", "B"],
        "status": ["completed", "missed", "completed", "missed"],
        "completed_on": ["2026-09-01", None, "2026-09-01", None],
    })
    out = score_cohort(students, roadmap, progress, AS_OF).set_index("student_id")
    assert out.loc["S1", "score"] == out.loc["S2", "score"]
    assert out.loc["S2", "guidance_flags"] == "visa_sponsorship"
    assert out.loc["S1", "guidance_flags"] == ""


def test_nan_score_is_rejected_not_silently_tiered():
    # White-box: guards the defect found in the first test run, where a NaN
    # score fell through every comparison and was labelled "priority".
    with pytest.raises(ValueError):
        tier_for(float("nan"))
