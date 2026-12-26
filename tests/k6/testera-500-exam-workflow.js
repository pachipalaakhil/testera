import http from 'k6/http';
import exec from 'k6/execution';
import { check, fail, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Trend } from 'k6/metrics';

// Run only against an explicitly approved Testera load-test target.
const BASE_URL = (__ENV.SUPABASE_URL || '').replace(/\/+$/, '');
const API_KEY = __ENV.SUPABASE_ANON_KEY || '';
const EXAM_SLUG = __ENV.EXAM_SLUG || '';
const USER_FILE = __ENV.USER_FILE || '';
const RUN_ID = __ENV.RUN_ID || '';
const TARGET_ENV = (__ENV.TARGET_ENV || '').toLowerCase();
const VUS = Number(__ENV.VUS || 1);
const MAX_DURATION = __ENV.MAX_DURATION || '5m';
const START_STAGGER_SECONDS = Number(__ENV.START_STAGGER_SECONDS || 0);
const operationDurations = {
  login: new Trend('operation_login_ms', true),
  get_exam: new Trend('operation_get_exam_ms', true),
  start_exam_attempt: new Trend('operation_start_attempt_ms', true),
  save_answer: new Trend('operation_save_answer_ms', true),
  submit_attempt: new Trend('operation_submit_attempt_ms', true),
};

if (!BASE_URL || !API_KEY || !EXAM_SLUG || !USER_FILE) {
  throw new Error('Set SUPABASE_URL, SUPABASE_ANON_KEY, EXAM_SLUG, and USER_FILE.');
}
if (!/^\d{6}$/.test(RUN_ID)) {
  throw new Error('Set RUN_ID to a unique six-digit value for this run.');
}
if (!['staging', 'production'].includes(TARGET_ENV)) {
  throw new Error('Set TARGET_ENV to staging or production.');
}
if (!Number.isInteger(VUS) || VUS < 1 || VUS > 500) {
  throw new Error('VUS must be an integer from 1 to 500.');
}
if (!Number.isFinite(START_STAGGER_SECONDS) || START_STAGGER_SECONDS < 0 || START_STAGGER_SECONDS > 60) {
  throw new Error('START_STAGGER_SECONDS must be between 0 and 60.');
}
if ((TARGET_ENV === 'production' || new URL(BASE_URL).hostname === 'app.testera.in') && __ENV.ALLOW_PRODUCTION !== 'YES') {
  throw new Error('Production target requires ALLOW_PRODUCTION=YES.');
}

function parseCSVLine(line) {
  const values = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (c === ',' && !quoted) {
      values.push(value); value = '';
    } else value += c;
  }
  values.push(value);
  return values;
}

const users = new SharedArray('test-users', () => {
  const lines = open(USER_FILE).replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const headers = parseCSVLine(lines.shift()).map(v => v.trim().toLowerCase());
  const emailIndex = headers.indexOf('email');
  const passwordIndex = headers.indexOf('password');
  if (emailIndex < 0 || passwordIndex < 0) throw new Error('CSV needs email and password columns.');
  const records = lines.filter(Boolean).map(line => {
    const fields = parseCSVLine(line);
    return { email: (fields[emailIndex] || '').trim(), password: fields[passwordIndex] || '' };
  });
  if (records.length < VUS || records.some(u => !u.email || !u.password)) {
    throw new Error(`Need at least ${VUS} complete test accounts; found ${records.length}.`);
  }
  if (new Set(records.map(u => u.email.toLowerCase())).size !== records.length) {
    throw new Error('User CSV contains duplicate email addresses.');
  }
  return records;
});

export const options = {
  scenarios: {
    exam_workflow: {
      executor: 'per-vu-iterations',
      vus: VUS,
      iterations: 1,
      maxDuration: MAX_DURATION,
      gracefulStop: '30s',
    },
  },
  thresholds: {
    http_req_failed: [{ threshold: 'rate<0.01', abortOnFail: true, delayAbortEval: '10s' }],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

const headers = { 'Content-Type': 'application/json', apikey: API_KEY };
function rpc(name, payload, token) {
  const response = http.post(`${BASE_URL}/rest/v1/rpc/${name}`, JSON.stringify(payload), {
    headers: { ...headers, Authorization: `Bearer ${token}` },
    tags: { operation: name },
    timeout: '30s',
  });
  operationDurations[name].add(response.timings.duration);
  return response;
}
function responseObject(response) {
  try {
    const body = response.json();
    return Array.isArray(body) ? body[0] : body;
  } catch (_) { return null; }
}
function safeErrorDescription(response) {
  const body = responseObject(response);
  if (!body || typeof body !== 'object') return '';
  const code = typeof body.code === 'string' ? body.code.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) : '';
  const message = typeof body.message === 'string' ? body.message.replace(/[\r\n\t]+/g, ' ').slice(0, 180) : '';
  return [code, message].filter(Boolean).join(': ');
}
function requireOK(response, label) {
  if (!check(response, { [label]: r => r.status === 200 })) {
    // Abort on the first failure. Log only a bounded error code/message, never a full body or credentials.
    const detail = safeErrorDescription(response);
    exec.test.abort(`${label} failed: HTTP ${response.status}${detail ? ` (${detail})` : ''}`);
  }
}

export default function () {
  const user = users[__VU - 1];
  if (!user) fail(`No test account assigned to VU ${__VU}`);
  if (START_STAGGER_SECONDS > 0) sleep((__VU - 1) * START_STAGGER_SECONDS);

  const login = http.post(`${BASE_URL}/auth/v1/token?grant_type=password`, JSON.stringify({
    email: user.email, password: user.password,
  }), { headers, tags: { operation: 'login' }, timeout: '30s' });
  operationDurations.login.add(login.timings.duration);
  requireOK(login, 'login succeeds');
  const token = login.json('access_token');
  if (!token) exec.test.abort('Login response has no access token');

  const exam = rpc('get_exam', { p_slug: EXAM_SLUG }, token);
  requireOK(exam, 'exam retrieval succeeds');
  if (exam.json('questions') !== 10) exec.test.abort('Exam preflight expected exactly 10 questions');

  // The 12-digit UUID tail is unique per RUN_ID and VU; choose a fresh RUN_ID on every run.
  const idempotencyKey = `00000000-0000-4000-8000-${RUN_ID}${String(__VU).padStart(6, '0')}`;
  const start = rpc('start_exam_attempt', { p_slug: EXAM_SLUG, p_idempotency_key: idempotencyKey }, token);
  requireOK(start, 'attempt starts');
  const startBody = responseObject(start);
  const attemptId = startBody && (startBody.id || startBody.attempt_id);
  if (!attemptId) exec.test.abort('Start response has no attempt id');

  // The preflight above confirms the dedicated test exam has ten questions.
  for (let position = 0; position < 10; position++) {
    const save = rpc('save_answer', {
      p_attempt: attemptId,
      p_position: position,
      p_key: ['A', 'B', 'C', 'D'][position % 4],
      p_seq: position + 1,
    }, token);
    requireOK(save, 'answer save succeeds');
    sleep(0.2);
  }

  const submit = rpc('submit_attempt', { p_attempt: attemptId }, token);
  requireOK(submit, 'submission succeeds');
  check(null, { 'workflow completed': () => true });
}

export function handleSummary(data) {
  const summaryPath = `reports/k6-${RUN_ID}-summary.json`;
  return {
    [summaryPath]: JSON.stringify(data, null, 2),
    stdout: `k6 summary written to ${summaryPath}\n`,
  };
}
