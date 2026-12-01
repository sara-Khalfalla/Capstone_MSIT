# System Requirements Specification

Each requirement has a unique ID and traces to a module (M1–M7) and, where relevant, to a project goal from the Unit 2 proposal (G1–G3). Commit messages and pull requests reference these IDs when they implement them.

## Functional requirements

| ID | Requirement | Module | Goal |
|---|---|---|---|
| FR-01 | The system shall let users sign in with a verified email and password and shall require multi-factor authentication for mentor and administrator roles. | M1 | G1 |
| FR-02 | The system shall show each student the nine-phase roadmap with every step's deadline, required action, and resources. | M2 | |
| FR-03 | Students shall be able to mark steps complete and add notes, with progress saved automatically. | M2 | |
| FR-04 | Students shall be able to grant or withdraw permission for their mentor to view their progress. | M2, M6 | |
| FR-05 | The guidance engine shall compute a readiness score and support tier for every student and show the factors behind it. | M3 | G2 |
| FR-06 | The guidance engine shall assign each student to one mentor, respecting specialty preference and each mentor's caseload cap. | M3 | G2 |
| FR-07 | The mentor dashboard shall list only assigned, consenting students, ranked by urgency, and flag missed milestones. | M4 | G3 |
| FR-08 | Mentors shall be able to override a tier or assignment only by recording a reason. | M4, M6 | |
| FR-09 | Administrators shall be able to manage cohorts, mentors, and caseload caps, run the guidance engine, and view the disparity report. | M5 | |
| FR-10 | The system shall record overrides and access to sensitive records in an append-only audit log. | M6 | |

## Non-functional requirements

| ID | Category | Requirement | Design influence |
|---|---|---|---|
| NFR-01 | Performance | A full assignment run for 500 students and 25 mentors completes in under 5 seconds; dashboards load in under 2 seconds. | Engine runs server-side; indexed queries |
| NFR-02 | Usability | A student reaches their next step in no more than two clicks; the interface meets WCAG 2.2 AA contrast and keyboard access; consent text is in plain language. | Single roadmap view; "who can see this" notes |
| NFR-03 | Reliability | No progress is lost on refresh; a failed engine run leaves the previous assignments unchanged. | Autosave; engine writes inside one database transaction |
| NFR-04 | Scalability | The design supports 5,000 students without schema changes. | Managed PostgreSQL; stateless front end served from a CDN |
| NFR-05 | Security | Every table uses default-deny Row Level Security; no secret key reaches the browser; all traffic uses TLS; access tests run for every role in CI. | Trust boundary; server-only secrets |
| NFR-06 | Maintainability | Engine logic reaches at least 80% automated test coverage; views talk to the backend only through the data-access client. | Isolated engine module; single API seam |
