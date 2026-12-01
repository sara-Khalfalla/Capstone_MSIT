"""Synthetic cohort generator (module M7).

Produces a fictional cohort of medical students, residency mentors, a
nine-phase roadmap, and each student's progress through it. The output is
used to develop and test the cohort guidance engine (M3) without touching
any real student record.

Usage:
    python scripts/generate_cohort.py --students 500 --mentors 25 --seed 5910
"""
from __future__ import annotations

import argparse
import random
from datetime import date, timedelta
from pathlib import Path

import pandas as pd
from faker import Faker

# Generic nine-phase roadmap: (phase number, phase name, step title, due day
# counted from the start of the application cycle).
ROADMAP = [
    (1, "Early Preparation", "Research specialties and programs", 14),
    (1, "Early Preparation", "Meet assigned residency mentor", 21),
    (1, "Early Preparation", "Draft curriculum vitae", 30),
    (1, "Early Preparation", "Plan licensing exam timeline", 30),
    (2, "Application Preparation", "Request letters of recommendation", 60),
    (2, "Application Preparation", "Draft personal statement", 70),
    (2, "Application Preparation", "Request performance evaluation letter", 75),
    (2, "Application Preparation", "Obtain exam score transcripts", 80),
    (2, "Application Preparation", "Finalize curriculum vitae", 85),
    (3, "Application Opening", "Create application service account", 95),
    (3, "Application Opening", "Complete application form", 105),
    (3, "Application Opening", "Upload supporting documents", 110),
    (3, "Application Opening", "Assign letters to programs", 115),
    (4, "Exam Completion and Submission", "Pass clinical knowledge exam", 120),
    (4, "Exam Completion and Submission", "Meet communication skills requirement", 120),
    (4, "Exam Completion and Submission", "Submit applications to programs", 125),
    (4, "Exam Completion and Submission", "Verify application completeness", 130),
    (5, "Interview Season", "Prepare for interviews", 140),
    (5, "Interview Season", "Schedule interviews", 160),
    (5, "Interview Season", "Complete interviews", 220),
    (5, "Interview Season", "Send post-interview communications", 225),
    (6, "Credential Verification", "Request credential verification", 180),
    (6, "Credential Verification", "Confirm graduation documents", 190),
    (6, "Credential Verification", "Complete certification requirements", 230),
    (7, "Mid-Season Review", "Review interview count with mentor", 200),
    (7, "Mid-Season Review", "Decide on supplemental or alternative pathway", 210),
    (8, "Ranking and Match Week", "Register for the Match", 150),
    (8, "Ranking and Match Week", "Build rank order list", 240),
    (8, "Ranking and Match Week", "Certify rank order list", 250),
    (8, "Ranking and Match Week", "Complete Match Week readiness review", 260),
    (8, "Ranking and Match Week", "Report Match outcome", 270),
    (9, "Post-Match and Residency Preparation", "Complete onboarding paperwork", 300),
    (9, "Post-Match and Residency Preparation", "Obtain visa or licensing documents", 330),
    (9, "Post-Match and Residency Preparation", "Prepare for residency start", 360),
]

# Illustrative specialty weights. They are configurable and are not taken
# from any institution's records.
SPECIALTIES = {
    "Internal Medicine": 0.32,
    "Family Medicine": 0.18,
    "Pediatrics": 0.10,
    "Psychiatry": 0.09,
    "Emergency Medicine": 0.07,
    "General Surgery": 0.06,
    "Neurology": 0.05,
    "Anesthesiology": 0.05,
    "Obstetrics and Gynecology": 0.04,
    "Pathology": 0.04,
}

APPLICANT_TYPES = {"US citizen IMG": 0.55, "Non-US citizen IMG": 0.45}

CYCLE_START = date(2026, 6, 1)
AS_OF_DAY = 150  # snapshot date used for progress statuses


def build_roadmap() -> pd.DataFrame:
    rows = []
    for i, (phase, phase_name, title, due_day) in enumerate(ROADMAP, start=1):
        rows.append({
            "step_id": f"P{phase}-{i:02d}",
            "phase": phase,
            "phase_name": phase_name,
            "title": title,
            "due_date": (CYCLE_START + timedelta(days=due_day)).isoformat(),
        })
    return pd.DataFrame(rows)


def build_mentors(n: int, fake: Faker, rng: random.Random, students: pd.DataFrame) -> pd.DataFrame:
    """Size the mentor pool to first-choice demand.

    Mentors are shared across specialties in proportion to how many students
    chose each specialty first (largest-remainder rounding, at least one
    mentor per specialty). Each mentor's caseload cap is then set so that
    every specialty has at least as many seats as first-choice students,
    plus a small buffer.
    """
    demand = students["first_choice_specialty"].value_counts().reindex(list(SPECIALTIES), fill_value=0)
    exact = demand / demand.sum() * n
    counts = exact.astype(int).clip(lower=1)
    remainders = (exact - exact.astype(int)).sort_values(ascending=False)
    for specialty in remainders.index:
        if counts.sum() >= n:
            break
        counts[specialty] += 1
    while counts.sum() > n:  # undo any overshoot caused by the minimum of one
        counts[counts.idxmax()] -= 1

    rows, i = [], 1
    for specialty, k in counts.items():
        base_cap = -(-int(demand[specialty]) // int(k))  # ceiling division
        for _ in range(int(k)):
            rows.append({
                "mentor_id": f"M{i:03d}",
                "name": f"Dr. {fake.first_name()} {fake.last_name()}",
                "specialty": specialty,
                "caseload_cap": base_cap + rng.randint(2, 4),
            })
            i += 1
    return pd.DataFrame(rows)


def build_students(n: int, fake: Faker, rng: random.Random) -> pd.DataFrame:
    specialties = list(SPECIALTIES)
    rows = []
    for i in range(1, n + 1):
        first = rng.choices(specialties, weights=SPECIALTIES.values())[0]
        second = rng.choice([s for s in specialties if s != first])
        applicant_type = rng.choices(list(APPLICANT_TYPES), weights=APPLICANT_TYPES.values())[0]
        needs_visa = applicant_type == "Non-US citizen IMG" and rng.random() < 0.85
        given, family = fake.first_name(), fake.last_name()
        rows.append({
            "student_id": f"S{i:04d}",
            "name": f"{given} {family}",
            "email": f"{given.lower()}.{family.lower()}.{i}@example.edu",
            "applicant_type": applicant_type,
            "needs_visa_sponsorship": needs_visa,
            "first_choice_specialty": first,
            "second_choice_specialty": second,
            # Hidden engagement level drives simulated progress only. It is
            # not exported, so the engine cannot use it as an input.
            "hidden_engagement": rng.betavariate(5, 2),
            "consent_share_with_mentor": rng.random() < 0.9,
        })
    return pd.DataFrame(rows)


def build_progress(students: pd.DataFrame, roadmap: pd.DataFrame, rng: random.Random) -> pd.DataFrame:
    as_of = CYCLE_START + timedelta(days=AS_OF_DAY)
    rows = []
    for s in students.itertuples(index=False):
        for step in roadmap.itertuples(index=False):
            due = date.fromisoformat(step.due_date)
            started_due = due <= as_of + timedelta(days=30)
            done = started_due and rng.random() < s.hidden_engagement
            if done:
                lateness = int(rng.gauss(-5, 10) * (1.5 - s.hidden_engagement))
                completed = min(due + timedelta(days=lateness), as_of)
                status = "completed"
                completed_on = completed.isoformat()
            elif due < as_of:
                status, completed_on = "missed", ""
            else:
                status, completed_on = "pending", ""
            rows.append({
                "student_id": s.student_id,
                "step_id": step.step_id,
                "status": status,
                "completed_on": completed_on,
            })
    return pd.DataFrame(rows)


def generate(n_students: int = 500, n_mentors: int = 25, seed: int = 5910) -> dict[str, pd.DataFrame]:
    rng = random.Random(seed)
    fake = Faker()
    Faker.seed(seed)
    roadmap = build_roadmap()
    students = build_students(n_students, fake, rng)
    mentors = build_mentors(n_mentors, fake, rng, students)
    progress = build_progress(students, roadmap, rng)
    return {
        "roadmap_steps": roadmap,
        "mentors": mentors,
        "students": students.drop(columns=["hidden_engagement"]),
        "progress": progress,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--students", type=int, default=500)
    parser.add_argument("--mentors", type=int, default=25)
    parser.add_argument("--seed", type=int, default=5910)
    parser.add_argument("--out", type=Path, default=Path("data/synthetic"))
    args = parser.parse_args()

    tables = generate(args.students, args.mentors, args.seed)
    args.out.mkdir(parents=True, exist_ok=True)
    for name, df in tables.items():
        df.to_csv(args.out / f"{name}.csv", index=False)
        print(f"{name}: {len(df)} rows")


if __name__ == "__main__":
    main()
