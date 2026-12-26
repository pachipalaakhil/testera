# Testera production 500-account login run — 512824

## Run details

- Date: 2026-12-21
- Environment: Production Supabase Auth for `app.testera.in`
- Profile: 500 unique accounts, one password login each, starts staggered at 5 per second (0.2 seconds apart)
- Cohort: Combined fixture `users-512823.csv` (444 unused accounts from run `512821` plus 56 replacements from `512822`)
- Outcome: **Login-only run completed; exploratory/report-only, no capacity pass claim**

## k6 observations

- Iterations: 500 completed, 0 interrupted
- HTTP requests: 500
- Login checks: 500 passed, 0 failed
- HTTP request failures: 0
- HTTP request duration: mean 395.5 ms, p95 913.8 ms, p99 2,008.8 ms, max 6,547.8 ms
- Total run duration: 100.2 seconds
- No 429, 5xx, timeout, or k6 abort was observed.

This isolated the Supabase password-login path and consumed no exam attempts. It does not establish that the full exam workflow can run at this rate or define a performance SLO.

## Follow-up

- The accounts are retained as approved; the project’s consent records are append-only.
- Run `512821` previously hit HTTP 429 during the full exam workflow at the same 5-starts-per-second profile. Review that difference with the service owner before attempting the full workflow at this rate.

No credentials, tokens, response bodies, or personal data are included in this report.
