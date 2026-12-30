# Maintenance plan

How RPO is kept working after deployment. Owner: the project maintainer.

## Types of maintenance and what they mean here

| Type | RPO examples | Trigger |
|---|---|---|
| Corrective | Bug reports (issue template "Bug report"); v0.5.1 cap fix; v0.7.0 overdue fix | A failing test, a user report, a nightly failure |
| Adaptive | New Match cycle: update the 34 roadmap deadlines and phase dates; Supabase, Node, React or Python upgrades; policy changes (visa, exam rules) | Each July before the cycle opens; vendor deprecation notices |
| Perfective | Heuristic-review items: activate/archive runs in the UI, snapshot age, clearer labels; score calibration with advisors | Enhancement requests, usability findings |
| Preventive | Dependabot updates, nightly regeneration and tests, `npm audit`, bundle splitting, documentation updates, refactoring | Scheduled |

## Schedule

| When | Activity | Where |
|---|---|---|
| Every push / pull request | Full CI: regenerate data and seeds, Python and Node tests, build | `.github/workflows/ci.yml` |
| Nightly 06:17 UTC | Rebuild everything from source, all tests, `npm audit`, keep the guidance seed as an artifact | `.github/workflows/nightly.yml` |
| Weekly (Monday) | Review Dependabot pull requests; triage new issues | GitHub |
| Monthly | Lighthouse audit of the three role views; review Supabase usage and auth logs; check the access tests still cover every table | Checklist below |
| Each release | Update CHANGELOG, README, DEPLOYMENT.md; tag; release notes | `docs/DEPLOYMENT.md` |
| Once per Match cycle | Update roadmap dates (adaptive); re-run evaluation; review tier thresholds | `scripts/`, `supabase/seed/` |

## Handling a change

1. Open an issue (bug or enhancement template). Label severity S1–S4.
2. Branch from `develop` (`fix/...` or `feature/...`). Write the failing test first.
3. Pull request to `develop`; CI must pass; review.
4. Release pull request `develop` → `main`; deploy runs only after tests pass.
5. Tag `vMAJOR.MINOR.PATCH` and publish release notes. Database changes are new migrations, applied before the web release.

Severity targets: S1 (data exposed or lost) same day, with the feature toggle or a redeploy of the previous tag as the first step; S2 within a week; S3 next minor release; S4 when convenient.

## Rollback

- Web: Actions → Deploy → Run workflow on the previous tag.
- Guidance: set the previous run active again (`update assignment_runs set status = ...`); proposed runs never change mentors.
- Feature: set `VITE_ENABLE_GUIDANCE=false` and redeploy.
