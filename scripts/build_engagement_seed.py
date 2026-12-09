"""Synthetic mentor-student contact history for the admin engagement view.

Writes supabase/seed/05_engagement.sql: messages and meeting requests between
each student and their baseline mentor, Sept-Dec 2026. Mentors differ in how
active they are, so the admin view shows active pairs, pairs with no contact
yet and pairs that have gone quiet. Synthetic data only; deterministic seed.

Usage:
    python scripts/build_engagement_seed.py
"""
from __future__ import annotations

import random
from datetime import datetime, timedelta
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "synthetic"
OUT = ROOT / "supabase" / "seed" / "05_engagement.sql"
SEED = 5910
START = datetime(2026, 9, 1, 13, 0)
END = datetime(2026, 12, 8, 17, 0)

MENTOR_MSGS = [
    "Checking in on your application timeline. How are your letters coming along?",
    "Your next deadline is close. Let me know if you want to review your plan together.",
    "Good progress this month. Keep your personal statement draft moving.",
    "Remember to confirm your interview dates as soon as invitations arrive.",
    "Please update your roadmap when you finish a step so I can see where you are.",
]
STUDENT_MSGS = [
    "Thank you. I uploaded my CV draft and would value your feedback.",
    "I have two interview invitations and need advice on scheduling.",
    "Could we talk about which programs to add to my list?",
    "I missed a deadline last week and would like help catching up.",
]
URGENT_MSGS = [
    "Urgent: an interview was moved to tomorrow and I need guidance on preparing.",
    "Urgent: a letter writer has not submitted yet and the deadline is close.",
]
MEETING_MSGS = [
    "Let's meet to review your application progress.",
    "Can we meet to plan your interview preparation?",
]


def q(v) -> str:
    if v is None:
        return "null"
    return "'" + str(v).replace("'", "''") + "'"


def ts(d: datetime) -> str:
    return q(d.strftime("%Y-%m-%d %H:%M:00+00"))


def build() -> list[tuple]:
    rng = random.Random(SEED)
    assignments = pd.read_csv(DATA / "assignments_baseline.csv")
    mentors = sorted(assignments["mentor_id"].unique())
    # Engagement style per mentor: probability that a given student has any contact.
    style = {m: rng.choice([0.9, 0.8, 0.7, 0.5, 0.3]) for m in mentors}
    style["M003"] = 0.85  # the demo mentor is reasonably active
    rows = []
    span = (END - START).total_seconds()
    for a in assignments.sort_values("student_id").itertuples(index=False):
        if rng.random() > style[a.mentor_id]:
            continue
        n = rng.randint(1, 6)
        # quieter pairs stop early in the term, which shows up as "inactive" for admins
        stop = END if rng.random() > 0.2 else START + timedelta(days=rng.randint(10, 45))
        times = sorted(START + timedelta(seconds=rng.random() * (stop - START).total_seconds()) for _ in range(n))
        for i, t in enumerate(times):
            if i % 2 == 0:
                rows.append((a.student_id, a.mentor_id, "mentor", "message", rng.choice(MENTOR_MSGS), None, None, t, t + timedelta(hours=6)))
            else:
                urgent = rng.random() < 0.12
                body = rng.choice(URGENT_MSGS if urgent else STUDENT_MSGS)
                rows.append((a.student_id, a.mentor_id, "student", "urgent" if urgent else "message", body, None, None, t, t + timedelta(hours=3)))
        # meetings: past ones were held or missed, a few are still upcoming
        for _ in range(rng.choice([0, 1, 1, 2])):
            asked = START + timedelta(seconds=rng.random() * span * 0.9)
            when = (asked + timedelta(days=rng.randint(2, 9))).replace(hour=rng.randint(13, 20), minute=0)
            status = ("held" if rng.random() < 0.8 else "missed") if when < END else "confirmed"
            rows.append((a.student_id, a.mentor_id, "mentor", "meeting_request", rng.choice(MEETING_MSGS), when, status, asked, asked + timedelta(hours=4)))
    # A short thread for the demo student so the conversation view is not empty.
    rows += [
        ("S0255", "M003", "mentor", "message", "Welcome, Samantha. I will be your residency mentor this cycle. Share any questions here.", None, None, datetime(2026, 9, 3, 14, 0), datetime(2026, 9, 3, 18, 0)),
        ("S0255", "M003", "student", "message", "Thank you, Dr. Meyer. I am behind on my letters of recommendation and would like advice.", None, None, datetime(2026, 9, 4, 12, 30), datetime(2026, 9, 4, 15, 0)),
        ("S0255", "M003", "mentor", "meeting_request", "Let's meet to plan your letters and personal statement.", datetime(2026, 9, 10, 15, 0), "held", datetime(2026, 9, 4, 16, 0), datetime(2026, 9, 4, 17, 0)),
    ]
    return rows


def main() -> None:
    rows = build()
    values = ",\n".join(
        "  (" + ", ".join([q(s), q(m), q(r), q(k), q(b),
                           ts(at) if at else "null", q(st), ts(c), ts(rd)]) + ")"
        for s, m, r, k, b, at, st, c, rd in rows
    )
    OUT.write_text(
        "-- Generated by scripts/build_engagement_seed.py. Synthetic contact history, Sept-Dec 2026.\n"
        "-- Run after 03_baseline.sql. Seed rows are not written to the activity log.\n"
        "insert into public.messages (student_id, mentor_id, sender_role, kind, body, meeting_at, meeting_status, created_at, read_at) values\n"
        + values + ";\n",
        encoding="utf-8",
    )
    print(f"{OUT.relative_to(ROOT)}: {len(rows)} messages")


if __name__ == "__main__":
    main()
