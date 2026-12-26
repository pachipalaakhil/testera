import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const runId = process.argv[2] || '';
if (!/^\d{6}$/.test(runId) || runId === '000000') throw new Error('Pass the six-digit cohort run ID.');

const config = {};
for (const raw of fs.readFileSync(path.join(here, '.env.provision.local'), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const split = line.indexOf('=');
  if (split > 0) config[line.slice(0, split).trim()] = line.slice(split + 1).trim().replace(/^['"]|['"]$/g, '');
}
const baseUrl = (config.SUPABASE_URL || '').replace(/\/+$/, '');
const secretKey = config.SUPABASE_SECRET_KEY || '';
if (!baseUrl || !secretKey) throw new Error('Provisioning URL/key missing.');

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

const fixture = path.join(here, 'fixtures', `users-${runId}.csv`);
const lines = fs.readFileSync(fixture, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
const headers = parseCSVLine(lines.shift()).map(x => x.trim().toLowerCase());
const emailIndex = headers.indexOf('email');
const idIndex = headers.indexOf('user_id');
if (emailIndex < 0 || idIndex < 0) throw new Error('Fixture lacks email/user_id columns.');
const users = lines.filter(Boolean).map(line => {
  const fields = parseCSVLine(line);
  return { email: fields[emailIndex] || '', id: fields[idIndex] || '' };
});
if (users.length !== 10 || users.some(u => !u.email.startsWith(`testera-loadtest-${runId}-`) || !/^[0-9a-f-]{36}$/i.test(u.id))) {
  throw new Error('Fixture does not match the requested ten-account cohort; no users deleted.');
}

let deleted = 0;
for (const user of users) {
  const response = await fetch(`${baseUrl}/auth/v1/admin/users/${encodeURIComponent(user.id)}`, {
    method: 'DELETE',
    headers: { apikey: secretKey, Authorization: `Bearer ${secretKey}` },
  });
  if (!response.ok) {
    console.error(`Cleanup stopped after ${deleted}/10 deletions (HTTP ${response.status}).`);
    process.exitCode = 1;
    break;
  }
  deleted++;
}
if (deleted === 10) console.log(`Deleted all 10 synthetic Auth users for run ${runId}.`);
