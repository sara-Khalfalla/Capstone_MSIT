# Changelog

All notable changes, newest first. Versions follow semantic versioning:
MAJOR for breaking database or role changes, MINOR for features, PATCH for fixes.

## [Unreleased] (v0.7.0)
### Fixed
- Steps still pending after their deadline are now reported as overdue in the readiness explanation (found in Unit 7 system testing; 157 students affected in the snapshot). Scores and tiers are unchanged.
### Added
- System tests for goal G3: a missed deadline is flagged by the next daily run.
- Maintenance setup: Dependabot, issue templates, nightly CI run, maintenance plan (docs/MAINTENANCE.md).

## [0.6.0] - 2026-12-21
- Guidance engine integrated with the database and UI through assignment runs; feature toggle; evaluation; accessibility fixes.

## [0.5.1] - 2026-12-16
- Fixed: overrides could push a mentor over the caseload cap.

## [0.5.0] - 2026-12-16
- Cohort guidance engine: readiness score, tiers, priority-first matching.

## [0.4.0] - 2026-12-09
- Working prototype: roles, Row Level Security, roadmap, mentor and admin consoles, GitHub Pages deployment.
