"""Checks of the whole engine on the synthetic cohort against goal G2 and the
single-attribute baseline (black-box: only inputs and the final report)."""
from pathlib import Path

import pandas as pd
import pytest

from rpo_engine.evaluate import summarize
from rpo_engine.run import run_engine

DATA = Path(__file__).resolve().parents[1] / "data" / "synthetic"


@pytest.fixture(scope="module")
def result():
    return run_engine(DATA)


def test_every_student_assigned_once_within_caps(result):
    out, mentors = result.assignments, result.mentors
    assert len(out) == len(result.students) and out["student_id"].is_unique
    load = out["mentor_id"].value_counts()
    assert (load <= mentors.set_index("mentor_id")["caseload_cap"].reindex(load.index)).all()


def test_meets_goal_g2(result):
    s = summarize(result.assignments, result.readiness, result.students, result.mentors)
    assert s["first_choice_rate"] >= 0.90
    assert result.seconds < 5.0


def test_improves_on_the_baseline(result):
    engine = summarize(result.assignments, result.readiness, result.students, result.mentors)
    base = summarize(result.baseline, result.readiness, result.students, result.mentors)
    assert engine["priority_first_choice_rate"] >= base["priority_first_choice_rate"]
    assert engine["load_ratio_spread"] <= base["load_ratio_spread"]


def test_priority_students_keep_first_choice_when_seats_are_tight(result):
    # Cut every caseload cap by 15% (574 -> 501 seats) so specialties overflow.
    import math
    import sys
    sys.path.insert(0, str(DATA.parents[1] / "scripts"))
    from baseline_assign import baseline_assign
    from rpo_engine.matching import assign

    tight = result.mentors.assign(caseload_cap=result.mentors["caseload_cap"].map(lambda c: math.ceil(c * 0.85)))
    args = (result.readiness, result.students, tight)
    engine = summarize(assign(result.students, tight, result.readiness), *args)
    base = summarize(baseline_assign(result.students, tight), *args)
    assert engine["priority_first_choice_rate"] == 1.0
    assert engine["priority_first_choice_rate"] > base["priority_first_choice_rate"]


def test_disparity_report_shows_no_gap_between_applicant_groups(result):
    from rpo_engine.evaluate import disparity
    table = disparity(result.assignments, result.readiness, result.students)
    assert set(table.index) == {"US citizen IMG", "Non-US citizen IMG"}
    assert table["mean_score"].max() - table["mean_score"].min() < 5
    assert (table["first_choice_rate"] >= 0.90).all()


def test_vectorized_scoring_reproduces_run_2_exactly(result):
    # Regression check for the Unit 6 performance rewrite: the committed run 2
    # scores (made by the Unit 5 per-student version) must not change.
    committed = pd.read_csv(DATA / "readiness_scores.csv")
    fresh = result.readiness.assign(guidance_flags=result.readiness["guidance_flags"].replace("", float("nan")))
    pd.testing.assert_frame_equal(fresh.reset_index(drop=True), committed, check_dtype=False)


def test_scales_to_2000_students_within_the_g2_budget():
    import sys
    sys.path.insert(0, str(DATA.parents[1] / "scripts"))
    from generate_cohort import generate
    from rpo_engine.matching import assign
    from rpo_engine.readiness import score_cohort
    from rpo_engine.run import AS_OF
    import time

    t = generate(n_students=2000, n_mentors=100, seed=5910)
    start = time.perf_counter()
    assign(t["students"], t["mentors"], score_cohort(t["students"], t["roadmap_steps"], t["progress"], AS_OF))
    assert time.perf_counter() - start < 5.0
