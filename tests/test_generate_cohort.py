import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from generate_cohort import ROADMAP, SPECIALTIES, generate  # noqa: E402

N_STUDENTS, N_MENTORS = 500, 25


def tables(seed=5910):
    return generate(N_STUDENTS, N_MENTORS, seed)


def test_table_sizes():
    t = tables()
    assert len(t["students"]) == N_STUDENTS
    assert len(t["mentors"]) == N_MENTORS
    assert len(t["roadmap_steps"]) == len(ROADMAP) == 34
    assert len(t["progress"]) == N_STUDENTS * len(ROADMAP)


def test_roadmap_has_nine_phases():
    assert tables()["roadmap_steps"]["phase"].nunique() == 9


def test_ids_are_unique():
    t = tables()
    assert t["students"]["student_id"].is_unique
    assert t["mentors"]["mentor_id"].is_unique
    assert t["roadmap_steps"]["step_id"].is_unique


def test_every_specialty_has_a_mentor():
    assert set(tables()["mentors"]["specialty"]) == set(SPECIALTIES)


def test_mentor_capacity_covers_cohort():
    assert tables()["mentors"]["caseload_cap"].sum() >= N_STUDENTS


def test_same_seed_is_repeatable():
    a, b = tables(42), tables(42)
    for name in a:
        assert a[name].equals(b[name])


def test_only_fictional_email_domain():
    assert tables()["students"]["email"].str.endswith("@example.edu").all()


def test_hidden_engagement_is_not_exported():
    assert "hidden_engagement" not in tables()["students"].columns


def test_progress_statuses_are_valid():
    statuses = set(tables()["progress"]["status"])
    assert statuses <= {"completed", "missed", "pending"}
    assert {"completed", "missed", "pending"} <= statuses


def test_each_specialty_has_seats_for_first_choice_demand():
    t = tables()
    demand = t["students"]["first_choice_specialty"].value_counts()
    seats = t["mentors"].groupby("specialty")["caseload_cap"].sum()
    for specialty, wanted in demand.items():
        assert seats[specialty] >= wanted, specialty
