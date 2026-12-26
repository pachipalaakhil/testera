import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const runId = process.argv[2] || '';
const examId = process.argv[3] || '';
if (!/^\d{6}$/.test(runId) || !/^[0-9a-f-]{36}$/i.test(examId)) throw new Error('Pass a six-digit run ID and exam UUID.');
const config = {};
for (const raw of fs.readFileSync(path.join(here, '.env.provision.local'), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const line = raw.trim(); if (!line || line.startsWith('#')) continue;
  const split = line.indexOf('='); if (split > 0) config[line.slice(0, split).trim()] = line.slice(split + 1).trim().replace(/^['"]|['"]$/g, '');
}
const baseUrl = (config.SUPABASE_URL || '').replace(/\/+$/, '');
const secretKey = config.SUPABASE_SECRET_KEY || '';
if (!baseUrl || !secretKey) throw new Error('Local Supabase config missing.');
const headers = { apikey: secretKey, Authorization: `Bearer ${secretKey}` };
const attemptQuery = new URLSearchParams({
  select: 'id,status,deadline_at,idempotency_key',
  exam_id: `eq.${examId}`,
});
const attemptResponse = await fetch(`${baseUrl}/rest/v1/attempts_all?${attemptQuery}`, { headers });
if (!attemptResponse.ok) {
  const error = await attemptResponse.json().catch(() => ({}));
  throw new Error(`Attempt reconciliation failed (HTTP ${attemptResponse.status}, ${error.code || 'unknown'}): ${error.message || 'No database message.'}`);
}
const attempts = (await attemptResponse.json()).filter(row => String(row.idempotency_key || '').startsWith(`00000000-0000-4000-8000-${runId}`));
const answerRows = [];
for (let start = 0; start < attempts.length; start += 50) {
  const ids = attempts.slice(start, start + 50).map(row => row.id);
  if (!ids.length) continue;
  const query = new URLSearchParams({ select: '*', attempt_id: `in.(${ids.join(',')})` });
  const response = await fetch(`${baseUrl}/rest/v1/attempt_questions?${query}`, { headers });
  if (!response.ok) throw new Error(`Answer reconciliation failed (HTTP ${response.status}).`);
  answerRows.push(...await response.json());
}
const statusCounts = {};
for (const row of attempts) statusCounts[row.status] = (statusCounts[row.status] || 0) + 1;
const deadlines = attempts.map(row => row.deadline_at).filter(Boolean).sort();
const columns = [...new Set(answerRows.flatMap(row => Object.keys(row)))].sort();
const answerLikeColumns = columns.filter(name => /answer|option|choice|selected|answered/i.test(name));
const answerFieldNonNullRows = Object.fromEntries(answerLikeColumns.map(name => [name, answerRows.filter(row => row[name] !== null && row[name] !== undefined && row[name] !== '').length]));
console.log(JSON.stringify({
  run_id: runId,
  attempts: attempts.length,
  status_counts: statusCounts,
  attempt_question_rows: answerRows.length,
  attempt_question_columns: columns,
  answer_like_field_non_null_rows: answerFieldNonNullRows,
  earliest_deadline: deadlines[0] || null,
  latest_deadline: deadlines.at(-1) || null,
}, null, 2));
