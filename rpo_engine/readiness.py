"""Readiness score and support tier for each student (M3, FR-05).

The score answers one question for a mentor: how well is this student keeping
up with the Match deadlines that have already passed? It runs from 0 to 100:

    score = 100 x (0.75 x completion + 0.25 x timeliness)

* completion: the share of due steps that are done, where each step is weighted
  by how recent its deadline was (step_weight), so a step missed last week
  counts up to twice as much as one missed months ago.
* timeliness: the share of completed due steps that were done on or before
  their deadline.

Steps not yet due are ignored, and a student with nothing due yet scores 100.
No protected or personal attribute (applicant type, visa need) enters the
score; visa sponsorship is reported as a guidance flag instead (proposal,
risk mitigation for algorithmic fairness).
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass
from datetime import date

import pandas as pd

WEIGHTS = {"completion": 0.75, "timeliness": 0.25}
RECENCY_DAYS = 30           # how fast older deadlines fade in the weighting
ON_TRACK, CHECK_IN = 70.0, 50.0   # tier thresholds, same as the mentor dashboard


@dataclass(frozen=True)
class Readiness:
    score: float
    tier: str
    factors: dict


def step_weight(days_since_due: int) -> float:
    """Weight of a due step: 2.0 on its deadline, fading toward 1.0 as it ages."""
    return 1.0 + math.exp(-max(days_since_due, 0) / RECENCY_DAYS)


def tier_for(score: float) -> str:
    if math.isnan(score):
        raise ValueError("readiness score is NaN")
    if score >= ON_TRACK:
        return "on_track"
    if score >= CHECK_IN:
        return "check_in"
    return "priority"


def score_student(steps: pd.DataFrame, as_of: date) -> Readiness:
    """Score one student from rows of (step_id, due_date, status, completed_on)."""
    due_dates = pd.to_datetime(steps["due_date"]).dt.date
    done_dates = pd.to_datetime(steps["completed_on"]).dt.date
    is_due = due_dates <= as_of
    done = steps["status"].eq("completed")

    due = steps[is_due]
    days_since = due_dates[is_due].map(lambda d: (as_of - d).days)
    weights = days_since.map(step_weight)

    completed_due = done[is_due]
    # Guards found by the unit tests: nothing due yet would divide by zero, and
    # no completed steps would make timeliness NaN (and NaN fell into "priority").
    if weights.sum() == 0:
        completion = 1.0
    else:
        completion = float((weights * completed_due).sum() / weights.sum())
    on_time = done_dates[is_due & done] <= due_dates[is_due & done]
    if len(on_time):
        timeliness = float(on_time.mean())
    else:
        timeliness = 1.0 if not is_due.any() else 0.0

    score = round(100 * (WEIGHTS["completion"] * completion + WEIGHTS["timeliness"] * timeliness), 2)

    upcoming = due_dates[~is_due & ~done]
    factors = {
        "completion": round(completion, 3),
        "timeliness": round(timeliness, 3),
        "due_steps": int(is_due.sum()),
        "completed_due": int(completed_due.sum()),
        "missed": int((due["status"] == "missed").sum()),
        "missed_last_30_days": int(((due["status"] == "missed") & (days_since <= 30)).sum()),
        "days_to_next_deadline": int((min(upcoming) - as_of).days) if len(upcoming) else None,
    }
    return Readiness(score, tier_for(score), factors)


def score_cohort(students: pd.DataFrame, roadmap: pd.DataFrame, progress: pd.DataFrame,
                 as_of: date, run_id: int = 2) -> pd.DataFrame:
    """Score every student; returns rows shaped like the readiness_scores table."""
    rows = progress.merge(roadmap[["step_id", "due_date"]], on="step_id", how="left")
    by_student = dict(tuple(rows.groupby("student_id")))
    out = []
    for s in students.itertuples(index=False):
        r = score_student(by_student[s.student_id], as_of)
        flags = "visa_sponsorship" if bool(getattr(s, "needs_visa_sponsorship", False)) else ""
        out.append({"run_id": run_id, "student_id": s.student_id, "score": r.score,
                    "tier": r.tier, "factors": json.dumps(r.factors), "guidance_flags": flags})
    return pd.DataFrame(out)
