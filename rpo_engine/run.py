"""One guidance-engine run over the synthetic cohort: score, then assign."""
from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import pandas as pd

from rpo_engine.matching import assign
from rpo_engine.readiness import score_cohort

AS_OF = date(2026, 10, 29)  # snapshot date of the synthetic progress data (day 150 of the cycle)


@dataclass
class Result:
    students: pd.DataFrame
    mentors: pd.DataFrame
    readiness: pd.DataFrame
    assignments: pd.DataFrame
    baseline: pd.DataFrame
    seconds: float


def run_engine(data: Path, as_of: date = AS_OF, pinned: dict[str, str] | None = None,
               run_id: int = 2) -> Result:
    students = pd.read_csv(data / "students.csv")
    mentors = pd.read_csv(data / "mentors.csv")
    roadmap = pd.read_csv(data / "roadmap_steps.csv")
    progress = pd.read_csv(data / "progress.csv")
    baseline = pd.read_csv(data / "assignments_baseline.csv")

    start = time.perf_counter()
    readiness = score_cohort(students, roadmap, progress, as_of, run_id)
    assignments = assign(students, mentors, readiness, pinned, run_id)
    seconds = time.perf_counter() - start
    return Result(students, mentors, readiness, assignments, baseline, seconds)
