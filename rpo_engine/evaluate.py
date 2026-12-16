"""Measures for comparing an assignment run with the baseline (proposal success
criteria: specialty fit and caseload balance) and a disparity report by group."""
from __future__ import annotations

import pandas as pd


def summarize(assignments: pd.DataFrame, readiness: pd.DataFrame,
              students: pd.DataFrame, mentors: pd.DataFrame) -> dict:
    a = assignments[["student_id", "mentor_id", "specialty_fit"]].merge(
        readiness[["student_id", "tier"]], on="student_id")
    caps = mentors.set_index("mentor_id")["caseload_cap"]
    ratio = a["mentor_id"].value_counts().reindex(caps.index, fill_value=0) / caps
    prio = a[a["tier"] == "priority"]
    return {
        "assigned": len(a),
        "first_choice_rate": float((a["specialty_fit"] == 1.0).mean()),
        "priority_first_choice_rate": float((prio["specialty_fit"] == 1.0).mean()) if len(prio) else 1.0,
        "max_load_ratio": float(ratio.max()),
        "load_ratio_spread": float(ratio.max() - ratio.min()),
        "max_priority_per_mentor": int(prio["mentor_id"].value_counts().max()) if len(prio) else 0,
    }


def disparity(assignments: pd.DataFrame, readiness: pd.DataFrame,
              students: pd.DataFrame, group: str = "applicant_type") -> pd.DataFrame:
    d = (students[["student_id", group]]
         .merge(readiness[["student_id", "score", "tier"]], on="student_id")
         .merge(assignments[["student_id", "specialty_fit"]], on="student_id"))
    return d.groupby(group).agg(
        students=("student_id", "size"),
        mean_score=("score", "mean"),
        priority_share=("tier", lambda t: (t == "priority").mean()),
        first_choice_rate=("specialty_fit", lambda f: (f == 1.0).mean()),
    ).round(3)
