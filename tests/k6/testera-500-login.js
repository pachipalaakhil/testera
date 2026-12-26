import http from 'k6/http';
import exec from 'k6/execution';
import { check, fail, sleep } from 'k6';
import { SharedArray } from 'k6/data';

const BASE_URL = (__ENV.SUPABASE_URL || '').replace(/\/+$/, '');
const API_KEY = __ENV.SUPABASE_ANON_KEY || '';
const USER_FILE = __ENV.USER_FILE || '';
const RUN_ID = __ENV.RUN_ID || '';
const TARGET_ENV = (__ENV.TARGET_ENV || '').toLowerCase();
const VUS = Number(__ENV.VUS || 1);
const MAX_DURATION = __ENV.MAX_DURATION || '12m';
const START_STAGGER_SECONDS = Number(__ENV.START_STAGGER_SECONDS || 1);

if (!BASE_URL || !API_KEY || !USER_FILE) throw new Error('Set Supabase URL, anon key, and USER_FILE.');
if (!/^\d{6}$/.test(RUN_ID) || RUN_ID === '000000') throw new Error('Set a fresh six-digit RUN_ID.');
if (TARGET_ENV !== 'production' || __ENV.ALLOW_PRODUCTION !== 'YES') throw new Error('Production authorization guard failed.');
if (!Number.isInteger(VUS) || VUS < 1 || VUS > 500) throw new Error('VUS must be an integer from 1 to 500.');
if (START_STAGGER_SECONDS < 0.1 || START_STAGGER_SECONDS > 60) throw new Error('START_STAGGER_SECONDS is out of range.');

function parseCSVLine(line) {
  const values = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (c === ',' && !quoted) { values.push(value); value = ''; }
    else value += c;
  }
  values.push(value);
  return values;
}

const users = new SharedArray('login-users', () => {
  const lines = open(USER_FILE).replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const headers = parseCSVLine(lines.shift()).map(x => x.trim().toLowerCase());
  const emailIndex = headers.indexOf('email');
  const passwordIndex = headers.indexOf('password');
  if (emailIndex < 0 || passwordIndex < 0) throw new Error('CSV needs email and password columns.');
  const records = lines.filter(Boolean).map(line => {
    const fields = parseCSVLine(line);
    return { email: fields[emailIndex] || '', password: fields[passwordIndex] || '' };
  });
  if (records.length < VUS || records.some(u => !u.email || !u.password)) throw new Error(`Need at least ${VUS} complete accounts.`);
  if (new Set(records.map(u => u.email.toLowerCase())).size !== records.length) throw new Error('CSV has duplicate accounts.');
  return records.slice(0, VUS);
});

export const options = {
  scenarios: {
    login_only: {
      executor: 'per-vu-iterations',
      vus: VUS,
      iterations: 1,
      maxDuration: MAX_DURATION,
      gracefulStop: '30s',
    },
  },
  thresholds: {
    http_req_failed: [{ threshold: 'rate<0.01', abortOnFail: true, delayAbortEval: '10s' }],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

export default function () {
  const user = users[__VU - 1];
  if (!user) fail(`No account assigned to VU ${__VU}`);
  if (START_STAGGER_SECONDS > 0) sleep((__VU - 1) * START_STAGGER_SECONDS);
  const response = http.post(`${BASE_URL}/auth/v1/token?grant_type=password`, JSON.stringify({
    email: user.email,
    password: user.password,
  }), {
    headers: { 'Content-Type': 'application/json', apikey: API_KEY },
    tags: { operation: 'login', run_id: RUN_ID },
    timeout: '30s',
  });
  if (!check(response, { 'login succeeds': r => r.status === 200 })) {
    exec.test.abort(`login failed: HTTP ${response.status}`);
  }
  if (!response.json('access_token')) exec.test.abort('login response has no access token');
}

export function handleSummary(data) {
  const summaryPath = `reports/k6-${RUN_ID}-login-summary.json`;
  return { [summaryPath]: JSON.stringify(data, null, 2), stdout: `k6 summary written to ${summaryPath}\n` };
}
