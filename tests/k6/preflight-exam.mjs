import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
function readConfig(file) {
  const values = {};
  for (const raw of fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const split = line.indexOf('=');
    if (split < 1) continue;
    values[line.slice(0, split).trim()] = line.slice(split + 1).trim().replace(/^['"]|['"]$/g, '');
  }
  return values;
}
function parseCsv(line) {
  const result = []; let value = ''; let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (c === ',' && !quoted) { result.push(value); value = ''; }
    else value += c;
  }
  result.push(value); return result;
}
function summarizeShape(value, at = '$', output = []) {
  if (Array.isArray(value)) {
    output.push({ path: at, array_length: value.length });
    if (value.length) summarizeShape(value[0], `${at}[0]`, output);
  } else if (value && typeof value === 'object') {
    output.push({ path: at, keys: Object.keys(value).sort() });
    for (const [key, child] of Object.entries(value)) summarizeShape(child, `${at}.${key}`, output);
  }
  return output;
}

const k6Config = readConfig(path.join(here, '.env.local'));
const provisionConfig = readConfig(path.join(here, '.env.provision.local'));
const baseUrl = (k6Config.SUPABASE_URL || '').replace(/\/+$/, '');
const anonKey = k6Config.SUPABASE_ANON_KEY || '';
const serverKey = provisionConfig.SUPABASE_SECRET_KEY || '';
const examId = process.argv[2] || '';
const fixturePath = process.argv[3] || k6Config.USER_FILE || '';
if (!baseUrl || !anonKey || !serverKey || !/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(examId) || !fs.existsSync(fixturePath)) {
  throw new Error('Preflight needs local Supabase keys, an exam UUID, and the configured fixture.');
}

const examsQuery = new URLSearchParams({
  select: 'id,title,slug,status,starts_at,ends_at,duration_minutes,question_mode,auto_pick,shuffle_questions,shuffle_options,is_paid,price_paise,max_participants,max_attempts,visibility,access_code_required,registration_required,sectional_timing,allow_back_navigation',
  id: `eq.${examId}`,
});
const adminHeaders = { apikey: serverKey, Authorization: `Bearer ${serverKey}` };
const examResponse = await fetch(`${baseUrl}/rest/v1/exams?${examsQuery}`, { headers: adminHeaders });
if (!examResponse.ok) throw new Error(`Exam settings read failed (HTTP ${examResponse.status}).`);
const examRows = await examResponse.json();
if (examRows.length !== 1) throw new Error(`Expected one exam row; found ${examRows.length}.`);
const exam = examRows[0];

const fixtureLines = fs.readFileSync(fixturePath, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
const header = parseCsv(fixtureLines.shift()).map(x => x.trim().toLowerCase());
const userIdIndex = header.indexOf('user_id');
if (userIdIndex < 0) throw new Error('Fixture needs a user_id column for no-prior-attempt verification.');
const fixtureUsers = fixtureLines.filter(Boolean).map(parseCsv).map(row => ({
  email: row[header.indexOf('email')], password: row[header.indexOf('password')], userId: row[userIdIndex],
}));
if (fixtureUsers.length !== 500 || new Set(fixtureUsers.map(u => u.userId)).size !== 500) {
  throw new Error(`Expected 500 unique fixture users; found ${fixtureUsers.length}.`);
}

const attempts = [];
for (let start = 0; start < fixtureUsers.length; start += 50) {
  const userIds = fixtureUsers.slice(start, start + 50).map(u => u.userId);
  const attemptsQuery = new URLSearchParams({
    select: 'id,user_id,status', exam_id: `eq.${examId}`,
    user_id: `in.(${userIds.join(',')})`,
  });
  const attemptsResponse = await fetch(`${baseUrl}/rest/v1/attempts_all?${attemptsQuery}`, { headers: adminHeaders });
  if (!attemptsResponse.ok) throw new Error(`Fixture-attempt read failed (HTTP ${attemptsResponse.status}).`);
  attempts.push(...await attemptsResponse.json());
}

const loginResponse = await fetch(`${baseUrl}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: anonKey, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: fixtureUsers[0].email, password: fixtureUsers[0].password }),
});
if (!loginResponse.ok) throw new Error(`Single-user exam eligibility login failed (HTTP ${loginResponse.status}).`);
const login = await loginResponse.json();
const rpcResponse = await fetch(`${baseUrl}/rest/v1/rpc/get_exam`, {
  method: 'POST',
  headers: { apikey: anonKey, Authorization: `Bearer ${login.access_token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ p_slug: exam.slug }),
});
if (!rpcResponse.ok) throw new Error(`Exam retrieval preflight failed (HTTP ${rpcResponse.status}).`);
const examPayload = await rpcResponse.json();
const questionSummary = value => ({
  type: Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value,
  count: Array.isArray(value) ? value.length : undefined,
  value: typeof value === 'number' ? value : undefined,
  keys: value && !Array.isArray(value) && typeof value === 'object' ? Object.keys(value).sort() : undefined,
});

console.log(JSON.stringify({
  exam,
  fixture_accounts: fixtureUsers.length,
  fixture_attempts_for_exam: attempts.length,
  attempt_status_counts: attempts.reduce((out, row) => ({ ...out, [row.status]: (out[row.status] || 0) + 1 }), {}),
  question_summary: {
    exam_questions: questionSummary(examPayload.questions),
    sections: Array.isArray(examPayload.sections) ? examPayload.sections.map(section => ({
      title: section.title,
      minutes: section.minutes,
      questions: questionSummary(section.questions),
    })) : questionSummary(examPayload.sections),
  },
  get_exam_shape: summarizeShape(examPayload),
}, null, 2));
