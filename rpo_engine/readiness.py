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

import numpy as np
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


def _score_rows(rows: pd.DataFrame, as_of: date) -> pd.DataFrame:
    """Score every student in rows of (student_id, step_id, due_date, status, completed_on).

    One vectorized pass over all progress rows (Unit 6 performance fix: the
    earlier version looped over students and took about 1.2 s for 500).
    Returns one row per student with the score, tier and the factor columns.
    """
    asof = pd.Timestamp(as_of)
    due = pd.to_datetime(rows["due_date"])
    done_on = pd.to_datetime(rows["completed_on"])
    is_due = due <= asof
    done = rows["status"].eq("completed")
    missed = rows["status"].eq("missed") & is_due
    # Unit 7 (G3): a step still pending after its deadline is overdue; reported
    # separately so a nightly run flags it even before anyone marks it missed.
    overdue = is_due & ~done & ~rows["status"].eq("missed")
    days = (asof - due).dt.days
    weight = 1.0 + np.exp(-days.clip(lower=0) / RECENCY_DAYS)
    upcoming = due.where(~is_due & ~done)

    g = pd.DataFrame({
        "student_id": rows["student_id"].to_numpy(),
        "w": weight.where(is_due, 0.0),
        "w_done": weight.where(is_due & done, 0.0),
        "due": is_due,
        "done_due": is_due & done,
        "on_time": is_due & done & (done_on <= due),
        "missed": missed,
        "missed_30": missed & (days <= 30),
        "overdue": overdue,
        "next_due": upcoming,
    }).groupby("student_id", sort=False).agg(
        w=("w", "sum"), w_done=("w_done", "sum"), due=("due", "sum"), done_due=("done_due", "sum"),
        on_time=("on_time", "sum"), missed=("missed", "sum"), missed_30=("missed_30", "sum"), overdue=("overdue", "sum"),
        next_due=("next_due", "min"))

    # Guards found by the unit tests in Unit 5: nothing due yet scores 100, and a
    # student with nothing completed gets timeliness 0, never NaN.
    completion = (g["w_done"] / g["w"]).where(g["w"] > 0, 1.0)
    timeliness = (g["on_time"] / g["done_due"]).where(g["done_due"] > 0, (g["due"] == 0).astype(float))
    score = (100 * (WEIGHTS["completion"] * completion + WEIGHTS["timeliness"] * timeliness)).round(2)
    out = pd.DataFrame({
        "score": score,
        "completion": completion.round(3),
        "timeliness": timeliness.round(3),
        "due_steps": g["due"].astype(int),
        "completed_due": g["done_due"].astype(int),
        "missed": g["missed"].astype(int),
        "missed_last_30_days": g["missed_30"].astype(int),
        "overdue": g["overdue"].astype(int),
        "days_to_next_deadline": (g["next_due"] - asof).dt.days,
    })
    out["tier"] = out["score"].map(tier_for)
    return out


def _factors(row) -> dict:
    nxt = row.days_to_next_deadline
    return {
        "completion": float(row.completion),
        "timeliness": float(row.timeliness),
        "due_steps": int(row.due_steps),
        "completed_due": int(row.completed_due),
        "missed": int(row.missed),
        "missed_last_30_days": int(row.missed_last_30_days),
        "overdue": int(row.overdue),
        "days_to_next_deadline": None if pd.isna(nxt) else int(nxt),
    }


def score_student(steps: pd.DataFrame, as_of: date) -> Readiness:
    """Score one student from rows of (step_id, due_date, status, completed_on)."""
    row = next(_score_rows(steps.assign(student_id="_"), as_of).itertuples())
    return Readiness(float(row.score), row.tier, _factors(row))


def score_cohort(students: pd.DataFrame, roadmap: pd.DataFrame, progress: pd.DataFrame,
                 as_of: date, run_id: int = 2) -> pd.DataFrame:
    """Score every student; returns rows shaped like the readiness_scores table."""
    rows = progress.merge(roadmap[["step_id", "due_date"]], on="step_id", how="left")
    scored = _score_rows(rows, as_of)
    scored = scored.reindex(students["student_id"])
    visa = (students["needs_visa_sponsorship"].astype(bool) if "needs_visa_sponsorship" in students
            else pd.Series(False, index=students.index))
    return pd.DataFrame({
        "run_id": run_id,
        "student_id": students["student_id"].to_numpy(),
        "score": scored["score"].astype(float).to_numpy(),
        "tier": scored["tier"].to_numpy(),
        "factors": [json.dumps(_factors(r)) for r in scored.itertuples()],
        "guidance_flags": np.where(visa.to_numpy(), "visa_sponsorship", ""),
    })
