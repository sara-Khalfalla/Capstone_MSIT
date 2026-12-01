# System Architecture and Module Design

![System architecture](../../design/architecture.png)

## Style

Layered client–server architecture with a managed backend.

| Layer | Runs on | Responsibility |
|---|---|---|
| Presentation | Browser (React single-page app on Cloudflare Pages) | Student portal (M2), mentor dashboard (M4), admin console (M5). All requests go through one data-access client that carries only the signed-in user's token. |
| Application and data | Supabase (server-side) | Authentication and roles (M1), PostgreSQL with Row Level Security, consent and audit (M6), cohort guidance engine (M3). |
| Development and delivery | GitHub, GitHub Actions, Cloudflare Pages | Version control, continuous integration, deployment, synthetic data generator (M7). |

A trust boundary separates the browser from the server. Authorization decisions are made only below it: the database evaluates Row Level Security policies on every query, and the service key used by the guidance engine is stored in server secrets and never shipped to the browser.

## Modules

| ID | Module | Inputs | Outputs | Methodology |
|---|---|---|---|---|
| M1 | Authentication and roles | Email, password, MFA code | Signed session token; role from `profiles` | Supabase Auth; verified email; MFA required for mentor and admin roles; role read from the database, never from the client |
| M2 | Student portal | Step completions, notes, consent choices | Roadmap view, progress, readiness factors | React components over the data-access client; autosave per step |
| M3 | Cohort guidance engine | Milestone status and deadlines, specialty preferences, mentor specialties and caseload caps | Readiness score (0–100), support tier, mentor assignment, disparity report | Weighted, deadline-aware readiness score; tier thresholds; priority-first assignment that maximizes specialty fit under caseload caps; compared against a single-attribute baseline |
| M4 | Mentor dashboard | Assigned, consenting students (filtered by policy) | Urgency-ranked list, student detail, override records | Sort by tier, then days to next deadline; overrides require a reason |
| M5 | Admin console | Cohort and mentor records, caps, run command | Assignment runs, disparity report, audit view | Admin-only policies; triggers M3 |
| M6 | Consent and audit | Consent choices, overrides, access to sensitive tables | Consent flags used by policies; append-only audit entries | Database policies and triggers; insert-only audit table |
| M7 | Synthetic data generator | Cohort size, mentor count, specialty weights, random seed | CSV files: students, mentors, roadmap steps, progress | Python with Faker and pandas; fixed seed for repeatable tests |

## Database design

![Entity-relationship diagram](../../design/er-diagram.png)

Students, mentors, and administrators share one `profiles` table holding their role, so every access policy checks a single place. Guidance runs write `readiness_scores` and `assignments` keyed by `run_id`, which preserves history for comparing runs. `consents`, `overrides`, and `audit_log` hold the data the ethical design depends on. Every table has Row Level Security enabled.
