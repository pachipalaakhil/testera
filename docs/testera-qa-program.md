# Testera Exam Platform QA and Performance Program

**Target:** `https://app.testera.in`  
**Status:** Planning baseline; product-specific endpoints, roles, limits, and expected rules must be confirmed before execution.  
**Owner:** QA / Engineering  
**Version:** 1.0

## 1. Purpose

This document defines a repeatable program to assess Testera's exam flows under normal, peak, failure, and adversarial conditions. It covers functional correctness, concurrency, security, resilience, operations, and monitoring. It is a test plan, not authorization to generate traffic against the live service.

## 2. Non-negotiable execution rules

1. Obtain written authorization from the Testera service owner for each environment and test window. Confirm whether `app.testera.in` is production, staging, or a production-like environment. Prefer an isolated staging environment with production-equivalent configuration.
2. Never run k6 load, stress, soak, brute-force, payment, email, or destructive admin tests on production without explicit scope, rate limits, a named incident contact, and an agreed stop procedure.
3. Use dedicated synthetic accounts, contests, questions, and payment-provider sandbox credentials. Do not use real student data, real payment instruments, or deliver real verification emails during volume tests. Use a mail sink or provider test mode.
4. Set a baseline, starting rate, maximum rate, ramp, duration, and stop thresholds before every run. Run one scenario at a time, starting small. Avoid uncontrolled arrival-rate ramps.
5. Stop immediately on elevated production impact, sustained 5xx/timeouts, unexpected 429s, database saturation, queue backlog, payment/email side effects, or user-reported impact. Notify the incident contact and preserve timestamps and run IDs.
6. Do not test another user's records without a dedicated test fixture and authorization. Security testing must stay within owned accounts and data.
7. Record environment, build/commit, configuration, dataset, script version, operator, UTC window, dashboard links, and outcome for every run. Redact secrets and personal data from evidence.

## 3. Goals and completion criteria

- Each critical exam journey behaves correctly at ordinary, peak, and boundary conditions.
- Concurrency does not create duplicate attempts, duplicate charges, lost answers, incorrect scores, or incorrect leaderboard ranks.
- Authorization checks prevent cross-student access and client-side tampering from changing trusted values.
- Client/network failures are recoverable or produce clear, safe user feedback.
- Service-level objectives (SLOs), traffic limits, capacity targets, and alert thresholds are agreed before load execution; each run is judged against those targets.
- Every finding has severity, evidence, reproducibility, owner, and retest status.

Do not invent pass thresholds. The service owner must supply or approve the numeric SLOs and business invariants in section 5 before tests are marked pass/fail.

## 4. Phased execution

| Phase | Work | Exit condition |
|---|---|---|
| 0. Discovery and authorization | Confirm environment, architecture, API contracts, business rules, SLOs, test window, and contacts. | Written scope and stop criteria approved. |
| 1. Safe test setup | Create synthetic users/contests, mail sink, payment sandbox, monitoring dashboards, and isolated data. | Fixtures verified; cleanup and rollback documented. |
| 2. Baseline correctness | Run smoke and data-invariant checks at low volume. | Core journeys and expected values confirmed. |
| 3. Functional resilience | Browser, network, clock, deadline, and duplicate-action cases. | Recovery and boundary behavior documented. |
| 4. Security and authorization | IDOR, information leak, replay, tampering, timing, and rate-limit checks. | No unauthorized access or trusted-field mutation. |
| 5. Load and capacity | Calibrated k6 scenarios, isolated and ramped. | SLOs met through target load; capacity and bottlenecks recorded. |
| 6. Admin and background interaction | Admin actions and scheduled jobs under controlled exam activity. | Defined policy is enforced; no silent corruption or surprise impact. |
| 7. Report and regression | Triage, fixes, retests, and release recommendation. | Critical/high issues resolved or explicitly accepted by owner. |

## 5. Decisions required before execution

Record approved values here; do not assume defaults.

| Item | Approved value / source |
|---|---|
| Test environment and base URL | Pending |
| Written authorization and owner | Pending |
| Test window and incident contact | Pending |
| Expected peak concurrent students / requests per second | Pending |
| Login, answer-save, submit, and result p95/p99 targets | Pending |
| Allowed error rate and 429 behavior | Pending |
| Maximum safe test rate and stop thresholds | Pending |
| Attempt uniqueness scope and retry/idempotency rules | Pending |
| Credit deduction and refund rules | Pending |
| Exam start/end time source and boundary semantics | Pending |
| Answer persistence acknowledgement semantics | Pending |
| Scoring, partial credit, and leaderboard tie-break rules | Pending |
| Token lifetime and refresh behavior | Pending |
| Admin cancel/edit/report policies during active attempts | Pending |
| Email provider limits and test sink | Pending |
| Payment provider sandbox and idempotency key semantics | Pending |
| Data retention and synthetic-data cleanup | Pending |

## 6. Test data and accounts

Create a labeled test cohort with unique email aliases and synthetic identity values. Prepare at least: student A and B; a student with insufficient credits; admin/operator; contests in draft, scheduled, active, ending, ended, and cancelled states; questions with known answers and scoring; tied-score submissions; and payment sandbox cases for success, decline, timeout, and duplicate callback. Keep test IDs in a restricted run manifest. Reset fixtures between cases where state affects outcomes.

## 7. Functional, resilience, and security case catalog

Use the case IDs below in the run log. Each case must capture preconditions, exact steps, expected result, actual result, evidence, and defect ID. The expected result is provisional where policy is not yet confirmed.

### A. Load and capacity (k6)

| ID | Scenario | Execution notes / assertions |
|---|---|---|
| L01 | Login burst | Ramp synthetic users gradually; validate auth latency, session correctness, throttling, and no account lockout cascade. |
| L02 | Contest start burst | Many eligible users start the same contest; one valid attempt per student; no overbooking or duplicate attempt. |
| L03 | Answer-save load | Save realistic answer mixes at representative cadence; acknowledged saves are durable and associated with the right attempt/question. |
| L04 | Submit rush at deadline | Synchronize clients against server deadline; assess queueing, idempotent submit, persisted final answers, and accepted/rejected boundary policy. |
| L05 | Auto-submit after deadline | Validate server-side cutoff and exactly-once finalization; reconcile answers and scores. |
| L06 | Results / leaderboard rush | Burst reads after finish; ranks and scores match authoritative submissions; cache does not leak stale or cross-contest data. |
| L07 | Token refresh during long exam | Refresh near token expiry while saving; no lost writes, duplicate attempts, or forced reauthentication that loses work. |
| L08 | Signup / verification rush | Use mail sink/provider sandbox; measure queueing, throttling, duplicate suppression, and verification correctness. |
| L09 | Contest registration rush | Concurrent registrations respect eligibility/capacity and are idempotent on retries. |
| L10 | Payment rush | Sandbox only; reconcile orders, entitlements, credits, callbacks, and idempotency under retry/timeout. |
| L11 | Two-hour soak | Hold a realistic approved load for 2 hours; monitor memory/connection growth, latency drift, queue depth, and data correctness. |
| L12 | Breakpoint stress | Increase load in approved steps in isolated environment; stop at agreed guardrails; identify saturation and recovery behavior. |

**k6 run design:** use environment variables for host and test credentials; never commit secrets. Tag scenarios and requests with run ID and scenario ID. Validate response status and business invariants, not only HTTP success. Use a controlled ramping profile, explicit `maxVUs`/arrival bounds, and graceful stop. Do a low-rate smoke run first. Separate setup/teardown from measured traffic. Do not mix scenarios until each has a known baseline.

### B. Network, browser, and device resilience

| ID | Scenario | Expected behavior to confirm |
|---|---|---|
| N01 | Internet drop mid-exam | UI indicates offline state; locally pending edits are visible; reconnect retries safely; server truth is reconciled without duplicate writes. |
| N02 | Browser refresh / close and resume | Re-entry restores the same attempt and saved answers subject to exam policy; no new attempt is silently created. |
| N03 | Double click start / submit | Repeated action is idempotent; one attempt/finalization and clear UI state. |
| N04 | Same account in two tabs / devices | Policy is enforced consistently; concurrent saves do not silently overwrite newer answers; user receives clear conflict/session behavior. |
| N05 | Phone clock change | Server time governs eligibility and cutoff; client clock manipulation does not extend exam time. |
| N06 | Answer save at deadline edge | Test just before, at, and after cutoff using server timestamps; accepted state follows documented boundary rule. |
| N07 | Slow 3G and low-end Android | Usable exam flow under throttled bandwidth/CPU; no inaccessible controls, runaway requests, or hidden unsaved state. |
| N08 | Slow server / error messages | Loading, timeout, retry, and error states are clear and safe; no technical secrets or misleading “saved” claims. |

Use browser developer tools or a network proxy with throttling; record browser/device/OS, latency, bandwidth, and packet-loss settings. Include accessibility basics for critical status messages.

### C. Data correctness and invariants

| ID | Invariant | Check method |
|---|---|---|
| D01 | One attempt per student per test (as defined by product policy) | Concurrent start requests plus database/API reconciliation; check uniqueness under retry. |
| D02 | Credits charged once; balance never negative | Compare ledger entries and balance before/after retries, parallel requests, timeout, and callback replay. |
| D03 | Score correct for every submitted attempt | Independently calculate expected score from fixture answer key and scoring rules; compare persisted score. |
| D04 | Saved-answer count matches accepted answers | Reconcile client acknowledgements, persisted answer rows, and final attempt snapshot. |
| D05 | Leaderboard ranks correct | Independently sort fixture scores using documented tie-break rules; verify pagination and concurrent refresh. |

Prefer read-only database/reporting queries or supported admin exports for reconciliation. Never repair data during a run; preserve snapshots and use an approved cleanup procedure afterward.

### D. Security and abuse resistance

| ID | Scenario | Safe test/assertion |
|---|---|---|
| S01 | Student A accesses Student B data | Substitute owned synthetic IDs in UI/API; expect authorization denial and no data disclosure. |
| S02 | Correct answers leak during exam | Inspect exam API responses, HTML, source maps, caches, and client storage; answer key must not be exposed before allowed release. |
| S03 | Save / submit after submit | Replay stale save/submit requests; server rejects or handles idempotently per policy without mutating finalized data. |
| S04 | Start before / after contest time | Test server-side time boundaries; client clock or direct API calls cannot bypass schedule. |
| S05 | Tampered score, price, attempt ID | Modify owned synthetic requests; server derives trusted values and checks ownership; no client-supplied score/price is trusted. |
| S06 | Wrong-password brute force | Use a small, approved rate-limited test on synthetic accounts only; confirm throttling, monitoring, safe lockout, and recovery. No credential lists or production brute force. |

Record request/response evidence with tokens and personal data redacted. Verify authorization at every relevant object and operation, not only page navigation. Coordinate any penetration testing that could trigger account lockouts or fraud controls.

### E. Admin actions and background jobs during exams

| ID | Scenario | Questions / checks |
|---|---|---|
| A01 | Admin cancels contest mid-exam | What happens to active attempts, timers, submissions, credits, and student messaging? Verify policy and audit log. |
| A02 | Admin edits / swaps question mid-exam | Determine snapshot/version semantics; active attempts must not receive inconsistent question text, options, answer keys, or scores. |
| A03 | Admin reports slow students | Exercise report generation during load; verify bounded resource use, correct permissions, and no contention that harms exam writes. |
| A04 | Cron/background jobs during exam | Run approved scheduled work in staging; observe DB locks, queues, CPU, connection pools, and exam latency. Verify retry and no duplicate side effects. |

Use feature flags or scheduled test fixtures to make timing repeatable. Capture audit events and job IDs. Do not trigger production admin changes as a test without explicit service-owner approval.

## 8. Monitoring required for every run

Capture time-aligned dashboards for application and dependencies. At minimum:

- CPU, memory, garbage collection, file descriptors, active connections, pool utilization, and restarts.
- Request rate, p50/p95/p99 latency by route, 4xx/5xx/timeouts, 429 count, retries, and saturation.
- Database query latency, lock waits/blocked locks, connection pool wait, deadlocks, replication lag, and storage pressure.
- Queue depth/age, worker throughput/failures, cron duration, and retry counts.
- Cache hit/miss and eviction rates; payment/email provider latency and errors in sandbox.
- k6 checks, dropped iterations, VUs, arrival rate, and generator CPU/network so the load generator is not the bottleneck.
- Business counters: attempts started/submitted, answer saves acknowledged, duplicate/idempotency hits, credit ledger changes, and result publication.

Before running, link dashboards and define alert/stop thresholds with the service owner. Correlate all graphs with UTC timestamps and run ID. Do not log secrets, answer keys, or unnecessary student data.

## 9. Execution and run record

Copy this record for each case or load run.

```text
Run ID:
Date/time (UTC):
Environment / base URL:
Build or commit:
Authorization / change ticket:
Operator / incident contact:
Scenario and case IDs:
Data fixture IDs (synthetic only):
Load profile (users/rate, ramp, duration, max bounds):
Client/device/network profile:
Expected SLOs and business invariants:
Actual results and dashboard links:
Errors, 429s, dropped iterations, blocked locks:
Stop triggered? Why / when:
Defects and severity:
Cleanup performed and verified by:
Outcome: pass / fail / blocked / inconclusive
Evidence location (redacted):
```

## 10. Severity and triage

- **Critical:** data exposure, answer-key leak, wrong scoring at scale, duplicate/incorrect charges, widespread inability to take/submit exams, or integrity loss. Stop related testing and notify the owner immediately.
- **High:** core journey fails for a meaningful cohort, answers are lost, attempts or balances become inconsistent, or security boundaries are bypassed.
- **Medium:** degraded behavior with workaround or limited impact, including poor recovery or incorrect noncritical reporting.
- **Low:** cosmetic or low-impact issue without integrity, access, or availability consequences.

For every defect include impact, affected build/environment, exact reproduction, expected vs actual, timestamps/run ID, redacted evidence, scope, and retest status.

## 11. Release report template

Summarize environment/build, scope, executed and blocked cases, workload profile, SLO results, correctness reconciliation, security findings, observed bottlenecks, defects by severity, known limits, cleanup status, and a clear recommendation: release / release with accepted risks / hold. Name the decision owner and link evidence.

## 12. Immediate next steps

1. Testera owner identifies staging and confirms that it mirrors production sufficiently for this work.
2. Engineering provides API documentation, architecture/dependency map, business-rule answers from section 5, and monitoring access.
3. QA creates synthetic fixtures, mail sink, payment sandbox setup, and the run log.
4. Agree numeric SLOs, safe load ceiling, stop thresholds, test window, and incident contact.
5. Start with smoke and data correctness, then resilience/security, then low-rate k6 calibration, and only then soak/stress.

**Current readiness:** Not ready for load execution until sections 2 and 5 are satisfied and an authorized non-production environment is available.

## 13. Fast-track execution plan (2–3 days)

The requested schedule is achievable as a **time-boxed validation and reporting sprint** only if access, environment, test accounts, API knowledge, dashboards, and decision-makers are available on Day 1. It is not a promise that every load profile will be fully characterized or every issue fixed. If a prerequisite is missing, mark affected cases **blocked** and report the dependency; do not silently skip them or improvise against production.

### Day 1 — Ready, baseline, correctness, and critical security

- Kickoff: name QA lead, engineering owner, operations/incident contact, and report recipients. Confirm scope, staging URL, build, test window, stop thresholds, and approval.
- Obtain endpoint/API contracts, role setup, exam timing/scoring/credit policies, expected capacity, SLOs, and dashboard access. Create synthetic accounts and mail/payment sandboxes.
- Smoke the student/admin journeys; capture a low-volume baseline.
- Run the five data invariants (D01–D05) and the highest-risk security checks (S01–S05). Run S06 only within an approved low-volume rate-limit check.
- Start the functional network/device cases that need manual client setup (N01–N08).
- End-of-day review: triage blockers and critical/high defects; agree Day 2 workload ceilings.

### Day 2 — Concurrency, load, and admin/background interactions

- Run L01–L10 individually as short, staged profiles, beginning with low-rate smoke and increasing only within the approved ceiling. Use provider sandboxes/mail sink for signup and payment.
- Exercise deadline-specific L04–L05 with controlled server-time fixtures and verify data after each run.
- Run A01–A04 in staging with engineering/operations observing; check audit records and service contention.
- Run a representative soak segment. If a full two-hour soak is required, reserve an uninterrupted two-hour window and avoid overlapping high-risk tests.
- Run L12 breakpoint stress only if the isolated environment and stop procedure are ready. If not, mark blocked and schedule it; do not substitute an unsafe production run.

### Day 3 (buffer / completion / report)

- Complete L11's full two hours if not completed on Day 2; finish blocked manual cases or approved follow-ups.
- Reconcile attempts, answers, scores, credits, registration/payment records, emails/jobs, and leaderboard fixtures after load.
- Retest fixes that are ready; capture final dashboards and issue evidence.
- Deliver the report in section 14, with explicit pass/fail/blocked/inconclusive status for every case and release recommendation from the accountable owner.

For a strict two-day deadline, reserve the final hours of Day 2 for reconciliation and reporting. Prioritize coverage and trustworthy evidence over maximizing load; document any scenario whose approved duration or prerequisites make completion impossible in the window.

## 14. Coverage ledger and developer handoff

Track every ID in sections 7 and 8 in a shared spreadsheet or issue tracker with columns: `ID`, `owner`, `priority`, `preconditions`, `status`, `run ID`, `build`, `observed result`, `evidence link`, `defect`, and `retest`. Use only these statuses: **Not started**, **In progress**, **Pass**, **Fail**, **Blocked**, **Inconclusive**. A test is not a pass because the page loaded: record the relevant invariant and evidence.

The catalog covers every item in the request. Add these supporting checks because they commonly expose exam-platform failures that the listed scenarios alone can miss:

| ID | Additional check | What to verify |
|---|---|---|
| X01 | API contract and input validation | Missing, malformed, oversized, duplicated, and out-of-range fields are rejected safely; error response shape is stable. |
| X02 | Idempotency and retry matrix | For start, answer save, submit, registration, payment, and callbacks, retry after client timeout and verify one business effect. |
| X03 | Authorization/role matrix | Student, admin, and unauthenticated access are checked per endpoint/action; admin-only actions are protected and audited. |
| X04 | Session expiry/logout/revocation | Expired, refreshed, logged-out, and revoked tokens have documented behavior during an active attempt. |
| X05 | Browser compatibility and accessibility smoke | Supported browsers/screen sizes; keyboard focus and announced save/offline/error status for core exam controls. |
| X06 | Recovery and reconciliation | After service/job restart or a failed dependency in staging, verify queued writes, retries, and final attempt/credit state reconcile without duplication. |
| X07 | Backup/restore and deployment boundary (if in scope) | Confirm current operational recovery evidence and safe migration/rollback plan; do not inject failures or deploy during exam traffic without a separate approved exercise. |
| X08 | Privacy and evidence handling | Test data is synthetic; logs, exports, screenshots, and report attachments contain no secrets or unrelated personal data. |

These additions are supporting coverage; they do not replace any requested case. Assign each an owner and record a status. If time prevents execution, label it blocked/inconclusive with a follow-up owner and date.

## 15. Final report template for developers and team

```text
TESTERA EXAM PLATFORM QA REPORT
Report date / timezone:
Prepared by:
Environment and base URL:
Build / commit / deployment time:
Test window (UTC):
Authorization / ticket:
Participants and service owner:

EXECUTIVE SUMMARY
Overall recommendation: Release / Release with accepted risks / Hold
Coverage: passed __ / failed __ / blocked __ / inconclusive __ / not started __
Critical/high findings:
Largest observed capacity and the profile used (environment-specific):
Key data-integrity result:
Known limits and excluded scope:

TEST CONDITIONS
Topology/dependencies, dataset, client/device mix, k6 version and script revision,
traffic profile per scenario, SLOs/thresholds, monitoring links, and stop events.

RESULTS
For each case: ID, status, run ID, expected, actual, evidence, defect/ticket,
owner, severity, and retest result. Include latency percentiles, throughput,
error and 429 rates, dropped iterations, resource/lock observations, and business
reconciliation counts for relevant load runs.

DEFECTS / RISKS
ID, severity, impact, affected build/route, reproduction, evidence, workaround,
owner, target fix date, and retest status.

FOLLOW-UP
Blocked/inconclusive cases with exact dependency, owner, and planned date;
fixes requiring retest; operational recommendations; cleanup verification.

DECISION
Decision and accepted risks:
Decision owner / date:
Evidence and dashboard links:
```

## 16. Checklist before declaring the sprint complete

- Every requested test in L01–L12, N01–N08, D01–D05, S01–S06, A01–A04, and each monitoring category has a recorded status.
- Every failure has a reproducible defect or documented reason; every blocked item has an owner and next action.
- Load results include workload shape and environment so capacity statements are not generalized beyond the tested setup.
- Post-run reconciliation confirms synthetic data, credits, attempts, answers, scores, ranks, payments, email jobs, and admin actions are consistent.
- Test fixtures are cleaned up or intentionally retained with owner and expiry; no secrets or live user data are in the report.
- The report is reviewed by engineering and operations, and the release decision is made by the service owner.

## 17. Initial 500-student run: review of existing k6 scripts

**Review status:** Scripts reviewed; no traffic has been sent. **Execution status: Blocked pending configuration and safe-run controls.** The provided files are outside this workspace and were reviewed read-only.

An updated, workspace-local candidate script is at [tests/k6/testera-500-exam-workflow.js](../tests/k6/testera-500-exam-workflow.js). It defaults to one VU, supports up to 500 unique CSV accounts, reads the anon key from an environment variable, requires a unique six-digit `RUN_ID` and explicit `TARGET_ENV`, avoids response-body logging, and writes a k6 JSON summary under `reports/`. Production requires `ALLOW_PRODUCTION=YES`, including when the Supabase API URL itself is used. It still uses the RPC contract and answer assumptions listed below; review/confirm those before execution. It has not been run or syntax-validated in this environment.

### Existing script behavior

| File | Observed behavior | Finding |
|---|---|---|
| `auth_test.js` | Supabase password-grant login; can be configured for up to 500 VUs; defaults to 10; selects one distinct CSV account per VU; each VU runs once. | `sleep((__VU - 1) * 0.2)` spreads arrivals across about 100 seconds at 500 VUs, so this is not a simultaneous burst. |
| `exam_load_test.js` | Login, retrieve exam, start attempt, serially save 10 answers, then submit. Uses RPC endpoints and one CSV account per VU. | VUs are hard-coded to 50, so only 50 students run. It assumes a specific exam slug, a response field `id`, valid positions 0–9, and answer keys A–D; confirm these against the actual API and fixture. |
| `create-users.js` | Uses a Supabase admin credential to create up to 500 confirmed users and writes credentials to a CSV. | This is account provisioning, not a signup/verification-email load test. It can change the Supabase project selected by `SUPABASE_URL`; do not run it again unless reconciling the intended test project and existing accounts. |
| `create-extra-users.js` | Creates 10 confirmed accounts with a separate prefix/domain and writes a new CSV. | Not needed for this run; it also makes persistent Auth changes. |

### Corrections and checks needed before execution

1. The login script's stagger means a 500-login burst is not immediate. Confirm whether the test objective is 500 concurrent users or 500 arrivals at once; use an explicit, approved arrival profile. “All at once” is a sharp spike and should only be attempted where the service owner approved that exact profile.
2. The exam script must be configurable for VUs and run identity instead of fixed at 50. A unique run-specific idempotency key is needed so repeat runs do not collide with earlier attempts. Confirm how test attempts/accounts are reset or isolated before rerun.
3. Both scripts include an API key literal in source. Move keys to environment variables and rotate any credential that is privileged or was exposed/shared. Never place a Supabase service-role/secret key in k6 scripts; k6 exam requests should use only the intended public project key and each synthetic user's access token.
4. Review/redact error logging: avoid printing full response bodies or tokens. Ensure failed checks preserve enough diagnostic data without exposing secrets or personal data.
5. Confirm the `get_exam`, `start_exam_attempt`, `save_answer`, and `submit_attempt` RPC contracts and actual response shapes. Verify the account cohort is eligible for this exam and the selected answer payload is valid. Use a dedicated test exam and known answer fixture.
6. Existing thresholds (`http_req_failed < 5%`, `checks > 95%`) are too permissive for claiming a successful exam workflow and are not operational stop conditions. Agree business acceptance criteria and live stop thresholds with the owner; capture p95, p99, throughput, error rate, 429s, and dropped iterations.
7. Add end-of-run reconciliation: confirm 500 successful logins, 500 unique attempts, expected accepted answer counts, 500 submitted attempts, correct scores, and no duplicate/negative credit ledger changes where credits apply. HTTP 200 alone is not sufficient.

### Run gate

The staged execution plan is a 10-account production pilot on 2026-12-21 from 10:00 to 10:30 IST, limited to a low-volume smoke/concurrency run. Any increase to 500 users is a separate phase and requires explicit approval after the 10-user results are reviewed; do not automatically ramp from 10 to 500.

The operator requested the pilot immediately, replacing the scheduled window. Run `604821` started 10 VUs against the named production exam, made 21 HTTP requests, and aborted on the first HTTP 400 from `start_exam_attempt`. Reconciliation found nine `in_progress` attempts and no answer saves or submissions ran. The exam has `auto_submit=true`; all nine deadlines are about 2026-12-20 13:16:38 UTC (18:46:38 IST). Preserve these rows for reconciliation; cleanup is not part of the approved run. Notify the service owner to decide how to handle the incomplete attempts before auto-submit. Do not retry this cohort until the 400 cause and attempt state are reconciled.

The user approved qualitative stop conditions: stop on any HTTP 429, unexpected 5xx or timeout, sustained increase in failures, service-owner request, infrastructure alert, or inconsistent attempts/answers/credits/payments. Numeric latency, error-rate, CPU, memory, and database-connection limits remain unapproved. The selected exam is live, public, free, has a one-attempt limit, and has one section configured for 10 questions. The `exam_questions` pool is empty, so question selection is expected to come from the section configuration and must be verified by a controlled run before claiming answer/score correctness.

The supplied local account-setup folder contains a ten-account CSV (`new-users.csv`) and k6 v2.4.0. A no-traffic `k6 inspect` completed with `VUS=10` and confirmed the script can parse the supplied fixture. CSV credentials were inadvertently included in a tool response during inspection; the user acknowledged this and instructed us to proceed with the supplied CSV. Keep credentials out of further output. The user entered the Supabase Project URL and anon key in the ignored local config. The production run was attempted and aborted on HTTP 400; see run record below. Do not use a privileged Supabase key in the k6 script or share credentials in chat.

### k6 project structure

This is an API workflow load test, so Page Object Model (POM) is not a good fit. Keep the k6 project organized by test flow and shared API behavior:

| Path | Responsibility |
|---|---|
| `tests/k6/testera-500-exam-workflow.js` | k6 entry point, scenario, thresholds, and workflow orchestration. |
| `tests/k6/run.ps1` | Loads local-only configuration and enforces the approved 10-VU production scope. |
| `tests/k6/run-500.ps1` | Separate 500-VU runner; uses the prepared cohort and a 0.2-second VU start stagger. It is gated on explicit traffic-profile/stop-limit approval. |
| `tests/k6/.env.local` | Operator secrets and run settings; ignored by Git. |
| `tests/k6/.env.local.example` | Safe configuration template. |
| `tests/k6/reports/` | Local run summaries; ignored by Git. |

For future growth, extract reusable API calls into `lib/`, business journeys into `flows/`, fixture handling into `data/`, and assertions into `checks/`. Keep separate entry points per scenario (login, exam workflow, results) so one run measures one journey at a time. Do not introduce POM for these HTTP/RPC flows.

### Result record

| Case | Status | Notes |
|---|---|---|
| Login burst, 10 synthetic students | Pass at HTTP level | Run `817263`: ten login requests passed; part of a full workflow run. |
| Exam start + answer save + submit, 10 synthetic students | Pass at workflow/data-count level | Run `817263`: 10 iterations completed; 140 HTTP requests, 150/150 checks passed, zero request failures, p95 1.614s and p99 1.619s. SQL reconciliation confirmed 10 submitted attempts and 100 saved answers; score correctness not independently checked. |
| Prior exam start failure, 10 synthetic students | Failed; follow-up recorded | Run `604821`: first observed start RPC returned HTTP 400; nine attempts started and later auto-submitted. No answer saves/submissions. See `reports/k6-run-604821.md`. |
| 500-user workflow | Stopped; partial attempts reconciled | Run `512821`: aborted on HTTP 429; database found 56 attempts (30 submitted, 26 in progress) and 395 saved answers. The 26 active attempts are due to auto-submit around 19:49 IST; recheck after deadline. |
| 500-user login-only run | Pass at HTTP level; exploratory | Run `512823`: 500 unique logins at one per second; 500 checks passed, zero failed requests, p95 352 ms, p99 575 ms. No exam attempts created. |
| 500-user retry preparation | Blocked on rate-limit review | Run `512821` used 56 accounts before a login 429; 444 remain unused. Replacement cohort `512822` has 56 accounts and is retained; no traffic sent. Confirm an approved Auth start rate before retry. |
| Synthetic-account provisioning and cleanup | Cleanup blocked | Ten accounts created for run `817263`; delete request returned HTTP 500 and read-only verification found all ten still present. Credentials remain in an ignored local fixture. |
