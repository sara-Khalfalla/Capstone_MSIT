# Deployment and configuration

How RPO is set up, configured, built and released. Everything here is checked
into Git with the code, so any version of the system can be rebuilt from its
tag.

## Architecture as deployed

| Part | Where it runs | How it gets there |
|---|---|---|
| Web app (React, Vite, Tailwind) | GitHub Pages, as static files | `.github/workflows/deploy.yml` on every merge to `main` |
| Database, sign-in, file storage | Supabase (managed PostgreSQL with Row Level Security) | SQL migrations and seeds, run in order in the SQL Editor |
| Guidance engine (`rpo_engine/`, Python) | Batch job on a developer machine or in CI | `scripts/run_guidance.py`, output loaded with `supabase/seed/06_guidance_run.sql` |
| Tests and checks | GitHub Actions | `.github/workflows/ci.yml` on every push and pull request |

The browser holds only the public anon key. Every access decision is made in
the database, so the static site needs no server of its own.

## Prerequisites

| Tool | Version | Used for |
|---|---|---|
| Git | 2.40 or later | Cloning, branches, tags |
| Node.js and npm | Node 22 LTS (npm 10 or later) | Building and testing the web app |
| Python and pip | 3.12 | Synthetic data, the guidance engine, Python tests |
| Supabase project | Free tier is enough | Database, authentication, storage |
| Operating system | Windows 10/11, macOS or Linux | Any system that runs the above |

JavaScript dependencies are pinned in `package-lock.json` (React 19, Vite 8,
Tailwind 4, supabase-js 2, jsPDF; PGlite for tests). Python dependencies are in
`requirements.txt` (pandas, Faker, pytest, pytest-cov).

## Environment variables and settings

| Name | Where it is set | Value | Notes |
|---|---|---|---|
| `VITE_SUPABASE_URL` | `.env.local` locally; repository variable in GitHub | `https://<project-ref>.supabase.co` | Public |
| `VITE_SUPABASE_ANON_KEY` | Same | The project's anon (publishable) key | Public by design; Row Level Security protects the data |
| `VITE_ENABLE_GUIDANCE` | Same (optional) | `false` hides the guidance views | Feature toggle; anything else, or unset, shows them |

Never put the `service_role` key in any `VITE_` variable: everything with that
prefix is shipped to the browser.

Other settings that must match:

- **Vite** `base: './'` (in `vite.config.js`) so the same build works locally and under the Pages sub-path.
- **Supabase Authentication > URL Configuration:** Site URL `https://sara-khalfalla.github.io/Capstone_MSIT/`, plus `http://localhost:5173` for local work.
- **GitHub > Settings > Pages:** Source is GitHub Actions.
- **GitHub > Settings > Secrets and variables > Actions > Variables:** the two (or three) variables above.

## Database setup (run once, in order)

In Supabase, open **SQL Editor** and run each file:

1. `supabase/migrations/20261208000001_schema.sql`
2. `supabase/migrations/20261209000001_engagement.sql`
3. `supabase/migrations/20261209000002_profile_photos.sql`
4. `supabase/migrations/20261209000003_mentor_notes.sql`
5. `supabase/migrations/20261221000001_guidance_runs.sql`
6. `supabase/seed/01_reference.sql`, `02_progress.sql`, `03_baseline.sql`, `05_engagement.sql`
7. Under **Authentication > Users**, add `student.demo@example.edu`, `mentor.demo@example.edu` and `admin.demo@example.edu` with **Auto Confirm User** ticked, then run `supabase/seed/04_demo_accounts.sql`.
8. `supabase/seed/06_guidance_run.sql` (guidance run 2: readiness scores and a proposed assignment run)

To update an existing database for a new release, run only the migrations and
seeds added since the previous tag. Migrations and seeds are written so a second
run does no harm.

## Install, run and test locally

```bash
git clone https://github.com/sara-Khalfalla/Capstone_MSIT.git
cd Capstone_MSIT
cp .env.example .env.local      # then paste the URL and anon key
npm ci                          # exact versions from package-lock.json
npm run dev                     # http://localhost:5173
npm test                        # access, integration and UI tests (Node)

python -m pip install -r requirements.txt
pytest --cov=rpo_engine --cov-branch   # engine unit tests with coverage
```

## Guidance engine run

```bash
python scripts/run_guidance.py      # scores and assigns; writes data/synthetic/*.csv
python scripts/build_seed_sql.py    # writes supabase/seed/06_guidance_run.sql
```

Then run `06_guidance_run.sql` in the SQL Editor. The new run is loaded as
**proposed**: no student or mentor sees a change until the program office
reviews it and makes it the active run.

## Build and deploy

```bash
npm run build      # static files in dist/
npm run preview    # serves dist/ locally to check the build
```

Deployment is automatic. Merging into `main` starts `deploy.yml`, which runs the
Python and Node tests, builds with the repository variables, and publishes
`dist/` to GitHub Pages. Nothing is published unless the tests pass.

## Releases and rollback

Each milestone is an annotated tag and a GitHub release (`v0.3.0`, `v0.4.0`,
`v0.5.0`, `v0.5.1`, `v0.6.0`). To roll back the web app, run the Deploy
workflow from the previous tag (**Actions > Deploy > Run workflow**, choose the
tag). To turn off only the guidance views, set `VITE_ENABLE_GUIDANCE` to
`false` and redeploy. Database changes are rolled forward with a new migration
rather than edited in place.
