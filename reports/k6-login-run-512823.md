# Testera production 500-account login run — 512823

## Run details

- Date: 2026-12-21
- Environment: Production Supabase Auth for `app.testera.in`
- Profile: 500 unique accounts, one password login each, starts staggered at 1 per second
- Cohort: 444 unused accounts from run `512821` plus 56 replacements from run `512822`
- Outcome: **All 500 logins succeeded at HTTP level; exploratory, no capacity pass claim**

## k6 observations

- Iterations: 500 completed, 0 interrupted
- HTTP requests: 500
- Login checks: 500 passed, 0 failed
- HTTP request failures: 0
- HTTP request duration: mean 266.2 ms, p95 352.0 ms, p99 574.9 ms
- Total run duration: about 8 minutes 19 seconds
- No 429, 5xx, timeout, or k6 abort was observed.

This isolates the Supabase password-login path and consumed no exam attempts. It does not define a performance SLO because the run was approved as exploratory/report-only.

## Follow-up

- The accounts are retained as approved; the project’s consent records are append-only.
- Before running the exam workflow with this cohort, confirm the 26 attempts from run `512821` have left `in_progress` and inspect Auth/rate-limit dashboards with the service owner.

No credentials, tokens, response bodies, or personal data are included in this report.
