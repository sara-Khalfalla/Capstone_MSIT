# Residency Path Organizer

MSIT 5910 Capstone Project, University of the People.

A web platform that guides medical students step by step through the residency Match and directs physician mentors' attention to the students who need it most. It combines a deadline-aware roadmap with a cohort guidance engine that scores readiness, groups students into support tiers, and assigns them to mentors by specialty fit and balanced caseload.

Repository: https://github.com/sara-Khalfalla/Capstone_MSIT

All data in this repository is synthetic. No real student, mentor, or institutional records are used.

## Repository layout

| Folder | Contents |
|---|---|
| `docs/proposal/` | Unit 2 project proposal and planning |
| `docs/requirements/` | System requirements specification (functional and non-functional) |
| `docs/design/` | Architecture and module design notes |
| `docs/report/` | Technical report |
| `design/` | Diagram sources (SVG) and exported images |
| `src/` | Front-end application (React, Vite, Tailwind) |
| `supabase/migrations/` | Database schema and Row Level Security policies |
| `supabase/seed/` | SQL to load the synthetic cohort and link the demo accounts |
| `rpo_engine/` | Cohort guidance engine (M3): readiness score, priority-first matching, evaluation |
| `scripts/` | Tooling: synthetic cohort generator, baseline, guidance run, seed builders |
| `data/synthetic/` | Generated synthetic datasets used for development and tests |
| `tests/` | Python tests; `tests/access/` holds the access-control tests |
| `.github/workflows/` | Continuous integration (`ci.yml`) and deployment to GitHub Pages (`deploy.yml`) |

## Branching

- `main`: stable, reviewed work. Updated only by merging `develop` at a milestone.
- `develop`: integration branch for completed features.
- `feature/<name>`: one focused change each, merged into `develop` through a pull request.

## Versions and releases

Each course milestone is an annotated tag on `main` and a GitHub release, numbered with semantic versioning (`vMAJOR.MINOR.PATCH`). While RPO is in development the major number stays 0 and the minor number follows the unit: `v0.3.0` initial development (Unit 3), `v0.4.0` working prototype (Unit 4), `v0.5.0` guidance engine with unit tests (Unit 5). A patch number marks a fix between milestones. Release notes are generated from the pull requests merged since the previous tag. The older `unit-3` tag points at the same commit as `v0.3.0`.

Commit messages follow a `type(scope): summary` format, for example `feat(data): add synthetic cohort generator (M7)`. Requirement IDs (FR-xx, NFR-xx) are referenced where a change implements them.

## Key documents

- [Requirements specification](docs/requirements/SRS.md)
- [Architecture and module design](docs/design/architecture.md)
- [Unit 2 proposal](docs/proposal/Unit2_Project_Proposal_and_Planning.docx)
- [Unit 3 technical report](docs/report/Unit3_Technical_Report.docx)
- [Deployment and configuration](docs/DEPLOYMENT.md)
- [Maintenance plan](docs/MAINTENANCE.md) and [changelog](CHANGELOG.md)

## Running the prototype locally

Full setup, configuration settings, deployment and rollback are in
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). In short:

1. Create a Supabase project and run every file in `supabase/migrations/` in date order, then the seeds in `supabase/seed/` (01, 02, 03, 05, then 04 after adding the three demo users, then 06).
2. Copy `.env.example` to `.env.local` and paste the project URL and anon key from **Project Settings > API**. Never use the service_role key in the front end.
3. Install and start:

```bash
npm ci
npm run dev      # http://localhost:5173
npm test         # access, integration and UI tests
```

## Generating the synthetic cohort

```bash
pip install -r requirements.txt
python scripts/generate_cohort.py --students 500 --mentors 25 --seed 5910
python scripts/baseline_assign.py      # baseline mentor assignment (run 1)
python scripts/run_guidance.py         # guidance engine: readiness scores and assignments (run 2)
python scripts/build_seed_sql.py       # regenerate supabase/seed/01-03 and 06
python scripts/build_engagement_seed.py  # synthetic contact history (05)
pytest --cov=rpo_engine --cov-branch   # unit tests with coverage
```

## Status

| Unit | Milestone | Status |
|---|---|---|
| 1 | Problem definition and literature review | Done |
| 2 | Proposal, scope, and risk plan | Done |
| 3 | Architecture, requirements, repository, synthetic data | Done (v0.3.0) |
| 4 | Prototype: sign-in, three roles, roadmap, mentor view, messaging, Match outcome and SOAP guidance, admin engagement view, exports, access tests, deployment | Done (v0.4.0) |
| 5 | Cohort guidance engine: deadline-weighted readiness score, priority-first matching, unit tests with coverage gate, semantic-version releases | Done (v0.5.0) |
| 6 | Integration: engine output in the database, readiness in the mentor console, admin Guidance tab with run comparison, feature toggle, deployment and configuration guide | Done (v0.6.0) |
| 7 | System and acceptance testing, overdue-step fix, maintenance plan (Dependabot, nightly run, issue templates, changelog), project report | Done (v0.7.0) |
| 8 | Final report and presentation | Planned |

## Development notes

This prototype was built in Unit 4 from the design in `docs/design/`. The concept draws on an earlier personal proof of concept; the code here is new and contains no material from it. AI assistance (Claude) was used for parts of the implementation and is credited in the commit messages.

Photos in `public/images/` are from Pexels (free to use under the Pexels license), compressed to WebP.

Deployment moved from the planned Cloudflare Pages to GitHub Pages because the repository is public and Pages deploys directly from the same workflow that runs the tests.
