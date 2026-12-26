# Testera k6 run log

This file is the chronological index for all Testera load runs. Detailed records are linked below. It contains no credentials or personal data.

| Run ID | Date | Environment | Profile | Result | Notable findings | Detail |
|---|---|---|---|---|---|---|
| `604821` | 2026-12-20 | Production | 10 VUs, one exam workflow each | Failed / blocked | Aborted on HTTP 400 from `start_exam_attempt`; nine in-progress attempts were reconciled, with no answers/submissions. The exam auto-submitted them at the configured deadline. | [Run 604821](k6-run-604821.md) |
| `817263` | 2026-12-20 | Production | 10 VUs, one exam workflow each | Passed workflow/data counts; cleanup blocked by append-only consent events | 10 submitted attempts, 100 saved answers, and 40 consent events; the append-only trigger rejected cleanup SQL, so no records should have changed. | [Run 817263](k6-run-817263.md) |
| `512821` | 2026-12-21 | Production | 500 VUs; 5 starts/second over ~100 seconds | Stopped on HTTP 429; partial attempts reconciled | 56 attempts: 30 submitted, 26 in progress; 395 saved answers. The 26 in-progress attempts are due to auto-submit around 19:49 IST. | [Run 512821](k6-run-512821.md) |
| `512823` | 2026-12-21 | Production | 500 logins, 1 per second | Completed at HTTP level | 500/500 login checks passed; 0 failed requests; p95 352.0 ms; p99 574.9 ms. Exploratory/report-only. | [Login run 512823](k6-login-run-512823.md) |
| `512824` | 2026-12-21 | Production | 500 logins, 5 per second | Completed at HTTP level | 500/500 login checks passed; 0 failed requests; p95 913.8 ms; p99 2,008.8 ms; no 429 observed. Exploratory/report-only. | [Login run 512824](k6-login-run-512824.md) |
| `512825` | 2026-12-21 | Production | 500 exam workflows, 5 starts/second | Failed / stopped on timeout | `save_answer` timed out after 44.6 seconds; 53 attempts later submitted, 530 question slots created, 95 answer rows filled. Request-wait p95 9.303 s. | [Run 512825](k6-run-512825.md) |
| `512826` | 2026-12-26 | Production | 10 exam workflows, 5 starts/second | Passed at 10 users | 10/10 workflows submitted; 100/100 answer rows populated; 0 failed requests; p95 1.676 s. Post-change functional smoke only; no 500-user capacity claim. | [Run 512826](k6-run-512826.md) |
| `512827` | 2026-12-26 | Production | 50 exam workflows, 5 starts/second | Functional pass; latency high | 50/50 workflows submitted; 500/500 answer rows populated; 0 failed requests; p95 8.021 s, p99 10.594 s. Do not increase to 500 until service-side latency is investigated. | [Run 512827](k6-run-512827.md) |
| `512828` | 2026-12-26 | Production | 100 exam workflows, 5 starts/second | Passed at 100 users | 100/100 workflows submitted; 1,000/1,000 answer rows populated; 0 failed requests; p95 366 ms, save-answer p95 303 ms. | [Run 512828](k6-run-512828.md) |
| `512829` | 2026-12-26 | Production | 250 exam workflows, 5 starts/second | Failed / stopped on HTTP 500 | Supabase detail shows SQLSTATE 57014 (statement timeout) in a `submit_attempt` wrapper; this conflicts with the k6 summary's `start_exam_attempt` label and needs timestamp/request reconciliation. 193 attempts persisted (176 submitted, 17 in progress), 1,824 answers populated. | [Run 512829](k6-run-512829.md) |
| `512830` | 2026-12-26 | Production | 250 logins, 5 per second | Passed login-only stage | 250/250 login checks passed; 0 failed requests; p95 719.3 ms, p99 1,499.4 ms, max 1,806.8 ms. This does not validate the full exam workflow. | [Login run 512830](k6-login-run-512830.md) |

## Follow-up gates

- Independently verify score correctness for run `817263` if the exam answer-key fixture is available.
- Recheck the 26 in-progress attempts from run `512821` after their auto-submit deadlines.
- Review the 429 and latency tail from run `512821` with the service owner before any further load increase.
- Review the `save_answer` timeout and high request latency from run `512825`; reconcile its 53 in-progress attempts after their deadlines before another run.
- For a future 500-workflow retry, exclude the 56 accounts already used in run `512821`; use the 444 unused accounts plus the 56-account replacement cohort `512822`.
- Resolve cleanup without bypassing the append-only consent trigger; verify the prior SQL transaction rolled back.
- Any increase from 10 to 500 users requires separate explicit approval and review of both pilot runs.
