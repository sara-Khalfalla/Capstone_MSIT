"""Tests for the single-attribute baseline assignment (comparison point for M3)."""
from pathlib import Path
import sys

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from baseline_assign import baseline_assign  # noqa: E402

DATA = Path(__file__).resolve().parents[1] / "data" / "synthetic"


def load():
    return pd.read_csv(DATA / "students.csv"), pd.read_csv(DATA / "mentors.csv")


def test_every_student_assigned_once():
    students, mentors = load()
    out = baseline_assign(students, mentors)
    assert len(out) == len(students)
    assert out["student_id"].is_unique


def test_caseload_caps_respected():
    students, mentors = load()
    out = baseline_assign(students, mentors)
    load_per_mentor = out["mentor_id"].value_counts()
    caps = mentors.set_index("mentor_id")["caseload_cap"]
    assert (load_per_mentor <= caps.reindex(load_per_mentor.index)).all()


def test_falls_back_when_specialty_is_full():
    students = pd.DataFrame({
        "student_id": ["S1", "S2"],
        "first_choice_specialty": ["Pediatrics", "Pediatrics"],
        "second_choice_specialty": ["Psychiatry", "Psychiatry"],
    })
    mentors = pd.DataFrame({
        "mentor_id": ["M1", "M2"], "specialty": ["Pediatrics", "Psychiatry"], "caseload_cap": [1, 1],
    })
    out = baseline_assign(students, mentors).set_index("student_id")
    assert out.loc["S1", "specialty_fit"] == 1.0
    assert out.loc["S2", "mentor_id"] == "M2" and out.loc["S2", "specialty_fit"] == 0.6
