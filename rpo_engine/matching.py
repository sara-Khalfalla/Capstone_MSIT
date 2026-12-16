"""Priority-first mentor matching (M3, FR-06).

Students are placed in order of need: priority tier first, then check in, then
on track, and within a tier the lowest score first. Each student goes to a
mentor in their first-choice specialty if one has a free seat, otherwise their
second choice, otherwise any mentor with room. Among the mentors that fit, the
one with the smallest share of their caseload cap already used is chosen, so
load stays balanced; for priority students, the mentor with the fewest
priority students is chosen first, so no one mentor carries all the hardest
cases. Pinned assignments (mentor overrides, FR-08) are kept and use a seat.
"""
from __future__ import annotations

import pandas as pd

FIT = {"first": 1.0, "second": 0.6, "other": 0.2}
TIER_ORDER = {"priority": 0, "check_in": 1, "on_track": 2}


def assign(students: pd.DataFrame, mentors: pd.DataFrame, readiness: pd.DataFrame,
           pinned: dict[str, str] | None = None, run_id: int = 2) -> pd.DataFrame:
    pinned = pinned or {}
    cap = dict(zip(mentors["mentor_id"], mentors["caseload_cap"]))
    by_specialty = mentors.groupby("specialty")["mentor_id"].apply(list).to_dict()

    # Fail before placing anyone (NFR-03: a failed run changes nothing).
    if sum(cap.values()) < len(students):
        raise ValueError(f"not enough seats: {sum(cap.values())} for {len(students)} students")
    unknown = sorted(set(pinned.values()) - set(cap))
    if unknown:
        raise ValueError(f"override names unknown mentor(s): {', '.join(unknown)}")
    pinned_load = pd.Series(list(pinned.values()), dtype=object).value_counts()
    over = sorted(m for m, n in pinned_load.items() if n > cap[m])
    if over:
        raise ValueError(f"overrides put mentor(s) over the cap: {', '.join(over)}")

    load = {m: 0 for m in cap}
    priority_load = {m: 0 for m in cap}
    people = students.merge(readiness[["student_id", "score", "tier"]], on="student_id")
    rows = []

    def place(s, mentor: str, fit: float, source: str) -> None:
        load[mentor] += 1
        priority_load[mentor] += s.tier == "priority"
        rows.append({"run_id": run_id, "student_id": s.student_id, "mentor_id": mentor,
                     "specialty_fit": fit, "tier": s.tier, "source": source})

    for s in people[people["student_id"].isin(pinned)].itertuples(index=False):
        mentor = pinned[s.student_id]
        specialty = mentors.set_index("mentor_id").at[mentor, "specialty"]
        level = ("first" if specialty == s.first_choice_specialty else
                 "second" if specialty == s.second_choice_specialty else "other")
        place(s, mentor, FIT[level], "override")

    queue = people[~people["student_id"].isin(pinned)].assign(
        order=lambda d: d["tier"].map(TIER_ORDER)).sort_values(["order", "score", "student_id"])

    for s in queue.itertuples(index=False):
        for level, pool in (("first", by_specialty.get(s.first_choice_specialty, [])),
                            ("second", by_specialty.get(s.second_choice_specialty, [])),
                            ("other", list(cap))):
            open_ = [m for m in pool if load[m] < cap[m]]
            if open_:
                if s.tier == "priority":
                    key = lambda m: (priority_load[m], load[m] / cap[m], m)
                else:
                    key = lambda m: (load[m] / cap[m], m)
                place(s, min(open_, key=key), FIT[level], "engine")
                break

    return pd.DataFrame(rows, columns=["run_id", "student_id", "mentor_id",
                                       "specialty_fit", "tier", "source"])
