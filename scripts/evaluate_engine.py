"""Evaluate the cohort guidance engine (Unit 6, Part B).

Two quantitative measures, written to data/evaluation/:

1. Accuracy: does the readiness score find the students who are really
   struggling? The synthetic generator gives each student a hidden engagement
   level that drives their simulated progress but is never exported, so the
   engine cannot see it. Here it is rebuilt from the same seed and used as
   ground truth: the 10% least engaged students are "at risk". The engine's
   priority tier is compared with the simple rule the mentor view used before
   (share of due steps completed under 50%).

2. Latency, throughput and memory: the full run (score + assign) is timed on
   cohorts of 500 to 10,000 students, three times each, keeping the median.
   Memory is measured in a separate run, because tracing slows the code down.
   The Unit 5 scoring code (tag v0.5.1) is timed on the smaller cohorts too, to
   show the effect of the Unit 6 vectorized rewrite.

Usage:
    python scripts/evaluate_engine.py
"""
from __future__ import annotations

import importlib.util
import json
import random
import statistics
import subprocess
import sys
import tempfile
import time
import tracemalloc
from pathlib import Path

import pandas as pd
from faker import Faker

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]

import generate_cohort as gen  # noqa: E402
from rpo_engine.matching import assign  # noqa: E402
from rpo_engine.readiness import score_cohort  # noqa: E402
from rpo_engine.run import AS_OF  # noqa: E402

OUT = ROOT / "data" / "evaluation"
SEED = 5910


def hidden_engagement(n: int = 500, seed: int = SEED) -> pd.Series:
    """Rebuild the generator's hidden engagement with the same random sequence."""
    rng = random.Random(seed)
    fake = Faker()
    Faker.seed(seed)
    gen.build_roadmap()
    students = gen.build_students(n, fake, rng)
    return students.set_index("student_id")["hidden_engagement"]


def classify(flagged: pd.Series, truth: pd.Series) -> dict:
    tp = int((flagged & truth).sum())
    fp = int((flagged & ~truth).sum())
    fn = int((~flagged & truth).sum())
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {"flagged": int(flagged.sum()), "true_positives": tp, "precision": round(precision, 3),
            "recall": round(recall, 3), "f1": round(f1, 3)}


def accuracy() -> dict:
    data = ROOT / "data" / "synthetic"
    students = pd.read_csv(data / "students.csv")
    roadmap = pd.read_csv(data / "roadmap_steps.csv")
    progress = pd.read_csv(data / "progress.csv")
    scores = pd.read_csv(data / "readiness_scores.csv").set_index("student_id")

    engagement = hidden_engagement(len(students))
    assert list(engagement.index) == list(students["student_id"]), "seed mismatch"

    # The earlier mentor-view rule: share of due steps completed.
    due = progress.merge(roadmap[["step_id", "due_date"]], on="step_id")
    due = due[pd.to_datetime(due["due_date"]).dt.date <= AS_OF]
    simple = due.groupby("student_id")["status"].apply(lambda s: (s == "completed").mean())

    df = pd.DataFrame({"engagement": engagement, "score": scores["score"],
                       "tier": scores["tier"], "simple_rate": simple})
    at_risk = df["engagement"] <= df["engagement"].quantile(0.10)
    df["at_risk"] = at_risk
    df.reset_index(names="student_id").to_csv(OUT / "accuracy_by_student.csv", index=False)
    return {
        "students": len(df),
        "at_risk_students": int(at_risk.sum()),
        "spearman_engine": round(df["score"].corr(df["engagement"], method="spearman"), 3),
        "spearman_simple_rule": round(df["simple_rate"].corr(df["engagement"], method="spearman"), 3),
        "engine_priority_tier": classify(df["tier"].eq("priority"), at_risk),
        "simple_rule_under_50pct": classify(df["simple_rate"].lt(0.5), at_risk),
        # Same number flagged by each method (the 50 lowest), for a like-for-like comparison.
        "precision_at_50_engine": round(float(df.nsmallest(50, "score")["at_risk"].mean()), 3),
        "precision_at_50_simple_rule": round(float(df.nsmallest(50, "simple_rate")["at_risk"].mean()), 3),
    }


def unit5_scorer():
    """score_cohort as released in v0.5.1, loaded from Git, or None if unavailable."""
    try:
        code = subprocess.run(["git", "show", "v0.5.1:rpo_engine/readiness.py"], cwd=ROOT,
                              capture_output=True, text=True, check=True).stdout
    except (OSError, subprocess.CalledProcessError):
        return None
    path = Path(tempfile.mkdtemp()) / "readiness_v051.py"
    path.write_text(code)
    spec = importlib.util.spec_from_file_location("readiness_v051", path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module.score_cohort


def median_time(fn, repeats: int = 3) -> float:
    times = []
    for _ in range(repeats):
        t0 = time.perf_counter()
        fn()
        times.append(time.perf_counter() - t0)
    return statistics.median(times)


def drift_scenario(n_decliners: int = 50, window_days: int = 45, seed: int = SEED) -> dict:
    """Students who were engaged but stopped recently: does each method notice?

    The base generator keeps each student's engagement constant all year, which
    is exactly the case where a plain completion rate is the best estimate. The
    recency weighting exists for a different case: a student who was doing well
    and then went quiet. Here 50 engaged students (hidden engagement above 0.6)
    stop completing steps due in the last 45 days before the snapshot.
    """
    data = ROOT / "data" / "synthetic"
    students = pd.read_csv(data / "students.csv")
    roadmap = pd.read_csv(data / "roadmap_steps.csv")
    progress = pd.read_csv(data / "progress.csv")
    engagement = hidden_engagement(len(students))
    rng = random.Random(seed)
    decliners = set(rng.sample(sorted(engagement[engagement > 0.6].index), n_decliners))

    rows = progress.merge(roadmap[["step_id", "due_date"]], on="step_id")
    due = pd.to_datetime(rows["due_date"]).dt.date
    recent = (due <= AS_OF) & (due > AS_OF - pd.Timedelta(days=window_days))
    hit = rows["student_id"].isin(decliners) & recent
    progress = progress.copy()
    progress.loc[hit.to_numpy(), "status"] = "missed"
    progress.loc[hit.to_numpy(), "completed_on"] = float("nan")

    scores = score_cohort(students, roadmap, progress, AS_OF).set_index("student_id")
    rows = progress.merge(roadmap[["step_id", "due_date"]], on="step_id")
    rows = rows[pd.to_datetime(rows["due_date"]).dt.date <= AS_OF]
    simple = rows.groupby("student_id")["status"].apply(lambda s: (s == "completed").mean())
    k = 100  # the 100 students each method ranks as most in need
    found = lambda ranked: len(set(ranked.nsmallest(k).index) & decliners) / n_decliners
    return {
        "decliners": n_decliners,
        "window_days": window_days,
        "found_in_lowest_100_engine": round(found(scores["score"]), 3),
        "found_in_lowest_100_simple_rule": round(found(simple), 3),
        "engine_priority_tier_recall": round(float(scores.loc[list(decliners), "tier"].eq("priority").mean()), 3),
        "simple_rule_under_50pct_recall": round(float(simple.loc[list(decliners)].lt(0.5).mean()), 3),
    }


def timing(sizes=(500, 1000, 2000, 5000, 10000), old_sizes=(500, 1000, 2000)) -> pd.DataFrame:
    old = unit5_scorer()
    rows = []
    for n in sizes:
        t = gen.generate(n_students=n, n_mentors=max(25, n // 20), seed=SEED)
        args = (t["students"], t["roadmap_steps"], t["progress"], AS_OF)
        readiness = score_cohort(*args)
        score_s = median_time(lambda: score_cohort(*args))
        assign_s = median_time(lambda: assign(t["students"], t["mentors"], readiness))
        tracemalloc.start()
        assign(t["students"], t["mentors"], score_cohort(*args))
        peak = tracemalloc.get_traced_memory()[1]
        tracemalloc.stop()
        old_s = median_time(lambda: old(*args)) if old and n in old_sizes else None
        total = score_s + assign_s
        rows.append({"students": n, "mentors": len(t["mentors"]), "score_s": round(score_s, 4),
                     "assign_s": round(assign_s, 4), "total_s": round(total, 4),
                     "students_per_s": round(n / total), "peak_memory_mb": round(peak / 2**20, 1),
                     "unit5_score_s": round(old_s, 3) if old_s else None})
        print(rows[-1], flush=True)
    return pd.DataFrame(rows)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    acc = accuracy()
    acc["drift_scenario"] = drift_scenario()
    (OUT / "accuracy.json").write_text(json.dumps(acc, indent=2) + "\n")
    print(json.dumps(acc, indent=2))
    timing().to_csv(OUT / "performance.csv", index=False)


if __name__ == "__main__":
    main()
