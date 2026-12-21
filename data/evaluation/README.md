# Evaluation results (Unit 6)

| File | Made by | What it holds |
|---|---|---|
| `accuracy.json` | `scripts/evaluate_engine.py` | How well the readiness score finds struggling students, against the generator's hidden engagement (never an engine input), compared with the earlier completion-rate rule; plus a recent-decline scenario |
| `accuracy_by_student.csv` | same | Per-student score, tier, simple completion rate, hidden engagement, at-risk label |
| `performance.csv` | same | Median time to score and assign 500 to 10,000 students, throughput, peak memory, and the Unit 5 scoring time for comparison |
| `lighthouse.csv` | Lighthouse 12 (desktop preset) on a local build of each role's view, before and after the accessibility fixes | Accessibility, best-practices and layout-shift results |

The Lighthouse runs used a local build served with the seeded data each role
receives from the database (exported through the real Row Level Security
policies). Accessibility results apply to the deployed app; load-time results
do not, because the data was served locally rather than from Supabase.
