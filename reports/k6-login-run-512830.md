# Testera production 250-account login run — 512830

## Run details

- Date: 2026-12-26
- Environment: Production Supabase Auth for `app.testera.in`
- Profile: 250 unique accounts, one password login each, starts staggered at 5 per second (0.2 seconds apart)
- Cohort: First 250 unique accounts in the configured 250-account fixture for run `512829`
- Outcome: **Login-only run completed; exploratory/report-only, no capacity pass claim**

## k6 observations

- Iterations: 250 completed, 0 interrupted
- HTTP requests: 250
- Login checks: 250 passed, 0 failed
- HTTP request failures: 0
- HTTP request duration: mean 316.6 ms, p95 719.3 ms, p99 1,499.4 ms, max 1,806.8 ms
- Total run duration: 50.2 seconds
- No 429, 5xx, or timeout was observed.

This login-only run consumed no exam attempts. It does not establish that the full exam workflow can run at 250 or 500 users, and it does not resolve the prior `submit_attempt` database timeout.

## Follow-up

- The login-only path passed this stage. The full 500-user exam workflow remains blocked on reconciling run `512829`'s k6 HTTP 500 operation label with the Supabase `submit_attempt` timeout and identifying the database-side cause before another production workflow load run.
- Summary data: [k6-512830-login-summary.json](k6-512830-login-summary.json)

No credentials, tokens, response bodies, or personal data are included in this report.
