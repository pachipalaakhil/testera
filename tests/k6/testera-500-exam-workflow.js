import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { SharedArray } from 'k6/data';

// Run only against an explicitly approved Testera load-test target.
const BASE_URL = (__ENV.SUPABASE_URL || '').replace(/\/+$/, '');
const API_KEY = __ENV.SUPABASE_ANON_KEY || '';
const EXAM_SLUG = __ENV.EXAM_SLUG || '';
const USER_FILE = __ENV.USER_FILE || '';
const RUN_ID = __ENV.RUN_ID || '';
const TARGET_ENV = (__ENV.TARGET_ENV || '').toLowerCase();
const VUS = Number(__ENV.VUS || 1);
const MAX_DURATION = __ENV.MAX_DURATION || '5m';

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
  return http.post(`${BASE_URL}/rest/v1/rpc/${name}`, JSON.stringify(payload), {
    headers: { ...headers, Authorization: `Bearer ${token}` },
    tags: { operation: name },
    timeout: '30s',
  });
}
function responseObject(response) {
  try {
    const body = response.json();
    return Array.isArray(body) ? body[0] : body;
  } catch (_) { return null; }
}
function requireOK(response, label) {
  if (!check(response, { [label]: r => r.status === 200 })) {
    // Avoid printing response bodies, which may contain personal data or tokens.
    console.error(`${label} failed: HTTP ${response.status}`);
    fail(`${label} failed`);
  }
}

export default function () {
  const user = users[__VU - 1];
  if (!user) fail(`No test account assigned to VU ${__VU}`);

  const login = http.post(`${BASE_URL}/auth/v1/token?grant_type=password`, JSON.stringify({
    email: user.email, password: user.password,
  }), { headers, tags: { operation: 'login' }, timeout: '30s' });
  requireOK(login, 'login succeeds');
  const token = login.json('access_token');
  if (!token) fail('Login response has no access token');

  const exam = rpc('get_exam', { p_slug: EXAM_SLUG }, token);
  requireOK(exam, 'exam retrieval succeeds');

  // The 12-digit UUID tail is unique per RUN_ID and VU; choose a fresh RUN_ID on every run.
  const idempotencyKey = `00000000-0000-4000-8000-${RUN_ID}${String(__VU).padStart(6, '0')}`;
  const start = rpc('start_exam_attempt', { p_slug: EXAM_SLUG, p_idempotency_key: idempotencyKey }, token);
  requireOK(start, 'attempt starts');
  const startBody = responseObject(start);
  const attemptId = startBody && (startBody.id || startBody.attempt_id);
  if (!attemptId) fail('Start response has no attempt id');

  // Confirm the dedicated exam has at least 10 questions at positions 0-9 and accepts A-D.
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
  return {
    'reports/k6-500-workflow-summary.json': JSON.stringify(data, null, 2),
    stdout: `k6 summary written to reports/k6-500-workflow-summary.json\n`,
  };
}
