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
| `src/` | Front-end application (React) |
| `supabase/` | Database migrations, access policies, and server functions |
| `scripts/` | Tooling, including the synthetic cohort generator |
| `data/synthetic/` | Generated synthetic datasets used for development and tests |
| `tests/` | Automated tests |
| `.github/workflows/` | Continuous integration |

## Branching

- `main`: stable, reviewed work. Updated only by merging `develop` at a milestone.
- `develop`: integration branch for completed features.
- `feature/<name>`: one focused change each, merged into `develop` through a pull request.

Commit messages follow a `type(scope): summary` format, for example `feat(data): add synthetic cohort generator (M7)`. Requirement IDs (FR-xx, NFR-xx) are referenced where a change implements them.

## Key documents

- [Requirements specification](docs/requirements/SRS.md)
- [Architecture and module design](docs/design/architecture.md)
- [Unit 2 proposal](docs/proposal/Unit2_Project_Proposal_and_Planning.docx)
- [Unit 3 technical report](docs/report/Unit3_Technical_Report.docx)

## Generating the synthetic cohort

```bash
pip install -r requirements.txt
python scripts/generate_cohort.py --students 500 --mentors 25 --seed 5910
pytest
```

## Status

| Unit | Milestone | Status |
|---|---|---|
| 1 | Problem definition and literature review | Done |
| 2 | Proposal, scope, and risk plan | Done |
| 3 | Architecture, requirements, repository, synthetic data | Done (tag unit-3) |
| 4 | Authentication, roles, and roadmap backend; first demo | Planned |
| 5 | Cohort guidance engine | Planned |
| 6 | Mentor dashboard and integration | Planned |
| 7 | Testing, security review, documentation | Planned |
| 8 | Final report and presentation | Planned |
