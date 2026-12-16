"""Unit tests for priority-first mentor matching (M3, FR-06).

Mostly white-box: each small case is built to drive one branch of assign()
(first choice, second choice, any mentor, spreading priority students, pinned
overrides, not enough seats), so every path in the function is exercised.
"""
import pandas as pd
import pytest

from rpo_engine.matching import assign

TIER_SCORE = {"priority": 40.0, "check_in": 60.0, "on_track": 85.0}


def students(*rows):
    """rows: (student_id, first_choice, second_choice, tier)."""
    df = pd.DataFrame(rows, columns=["student_id", "first_choice_specialty",
                                     "second_choice_specialty", "tier"])
    readiness = df[["student_id", "tier"]].assign(score=df["tier"].map(TIER_SCORE))
    return df.drop(columns="tier"), readiness


def mentors(*rows):
    """rows: (mentor_id, specialty, caseload_cap)."""
    return pd.DataFrame(rows, columns=["mentor_id", "specialty", "caseload_cap"])


def test_priority_student_gets_the_last_first_choice_seat():
    # S1 comes first by ID (the baseline would seat S1), but S2 is priority.
    s, r = students(("S1", "Pediatrics", "Psychiatry", "on_track"),
                    ("S2", "Pediatrics", "Psychiatry", "priority"))
    m = mentors(("M1", "Pediatrics", 1), ("M2", "Psychiatry", 1))
    out = assign(s, m, r).set_index("student_id")
    assert out.loc["S2", "mentor_id"] == "M1" and out.loc["S2", "specialty_fit"] == 1.0
    assert out.loc["S1", "mentor_id"] == "M2" and out.loc["S1", "specialty_fit"] == 0.6


def test_falls_back_to_any_mentor_when_both_choices_are_full():
    s, r = students(("S1", "Pediatrics", "Psychiatry", "on_track"),
                    ("S2", "Pediatrics", "Psychiatry", "on_track"))
    m = mentors(("M1", "Pediatrics", 1), ("M2", "Surgery", 1))
    out = assign(s, m, r).set_index("student_id")
    assert out.loc["S2", "mentor_id"] == "M2" and out.loc["S2", "specialty_fit"] == 0.2


def test_balances_load_by_share_of_capacity():
    # M2 has the larger cap, so after one student each, M2 is the less loaded.
    s, r = students(*[(f"S{i}", "Pediatrics", "Psychiatry", "on_track") for i in range(1, 4)])
    m = mentors(("M1", "Pediatrics", 2), ("M2", "Pediatrics", 6))
    out = assign(s, m, r)
    assert out["mentor_id"].value_counts().to_dict() == {"M2": 2, "M1": 1}


def test_priority_students_are_spread_across_mentors():
    # M2 already carries a pinned student, so by load alone both priority
    # students would go to M1; the spreading rule gives each mentor one.
    s, r = students(("S1", "Pediatrics", "Psychiatry", "priority"),
                    ("S2", "Pediatrics", "Psychiatry", "priority"),
                    ("S9", "Pediatrics", "Psychiatry", "on_track"))
    m = mentors(("M1", "Pediatrics", 10), ("M2", "Pediatrics", 2))
    out = assign(s, m, r, pinned={"S9": "M2"}).set_index("student_id")
    assert {out.loc["S1", "mentor_id"], out.loc["S2", "mentor_id"]} == {"M1", "M2"}


def test_pinned_override_is_kept_and_uses_a_seat():
    s, r = students(("S1", "Pediatrics", "Psychiatry", "priority"),
                    ("S2", "Pediatrics", "Psychiatry", "on_track"))
    m = mentors(("M1", "Pediatrics", 1), ("M2", "Psychiatry", 1))
    out = assign(s, m, r, pinned={"S2": "M1"}).set_index("student_id")
    assert out.loc["S2", "mentor_id"] == "M1" and out.loc["S2", "source"] == "override"
    assert out.loc["S1", "mentor_id"] == "M2"   # M1's only seat is taken


def test_not_enough_seats_fails_before_assigning_anyone():
    s, r = students(("S1", "Pediatrics", "Psychiatry", "on_track"),
                    ("S2", "Pediatrics", "Psychiatry", "on_track"))
    with pytest.raises(ValueError, match="seats"):
        assign(s, mentors(("M1", "Pediatrics", 1)), r)


def test_pinned_to_unknown_mentor_is_rejected():
    s, r = students(("S1", "Pediatrics", "Psychiatry", "on_track"))
    with pytest.raises(ValueError, match="unknown mentor"):
        assign(s, mentors(("M1", "Pediatrics", 1)), r, pinned={"S1": "M9"})


def test_same_input_gives_same_assignments():
    s, r = students(*[(f"S{i}", "Pediatrics", "Psychiatry", t)
                      for i, t in enumerate(["priority", "on_track", "check_in"] * 3)])
    m = mentors(("M1", "Pediatrics", 4), ("M2", "Pediatrics", 4), ("M3", "Psychiatry", 4))
    pd.testing.assert_frame_equal(assign(s, m, r), assign(s, m, r))


def test_overrides_beyond_a_mentors_cap_are_rejected():
    # Found while checking the partial branch in the coverage report: pinned
    # students were placed without any cap check, so overrides could silently
    # push a mentor over their caseload cap (FR-06).
    s, r = students(("S1", "Pediatrics", "Psychiatry", "on_track"),
                    ("S2", "Pediatrics", "Psychiatry", "on_track"),
                    ("S3", "Pediatrics", "Psychiatry", "priority"))
    m = mentors(("M1", "Pediatrics", 1), ("M2", "Psychiatry", 2))
    with pytest.raises(ValueError, match="over the cap"):
        assign(s, m, r, pinned={"S1": "M1", "S2": "M1"})
