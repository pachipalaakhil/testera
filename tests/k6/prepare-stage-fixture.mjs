import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const runId = process.argv[2] || '';
const count = Number(process.argv[3] || 0);
const examId = '6b625409-8512-4e26-a297-c2cd95fa82f5';
if (!/^\d{6}$/.test(runId) || !Number.isInteger(count) || count < 1 || count > 500) throw new Error('Pass a six-digit run ID and account count from 1 to 500.');
const input = path.join(here, 'fixtures', 'users-512823.csv');
const output = path.join(here, 'fixtures', `users-${runId}.csv`);
function readConfig(file) {
  const values = {};
  for (const raw of fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line.startsWith('#')) continue;
    const split = line.indexOf('='); if (split > 0) values[line.slice(0, split).trim()] = line.slice(split + 1).trim().replace(/^['"]|['"]$/g, '');
  }
  return values;
}
function parseCsv(line) {
  const fields = []; let field = ''; let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (c === ',' && !quoted) { fields.push(field); field = ''; }
    else field += c;
  }
  fields.push(field); return fields;
}
if (fs.existsSync(output)) throw new Error('Stage fixture already exists; refusing to overwrite it.');
const config = readConfig(path.join(here, '.env.provision.local'));
const baseUrl = (config.SUPABASE_URL || '').replace(/\/+$/, '');
const key = config.SUPABASE_SECRET_KEY || '';
if (!baseUrl || !key) throw new Error('Local provisioning config missing.');

const lines = fs.readFileSync(input, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
const header = parseCsv(lines.shift()).map(x => x.trim().toLowerCase());
const emailAt = header.indexOf('email'); const passwordAt = header.indexOf('password'); const userIdAt = header.indexOf('user_id');
if ([emailAt, passwordAt, userIdAt].some(x => x < 0)) throw new Error('Source fixture needs email, password, and user_id columns.');
const users = lines.filter(Boolean).map(parseCsv).map(row => ({ email: row[emailAt], password: row[passwordAt], userId: row[userIdAt] }));
if (users.length !== 500 || new Set(users.map(user => user.userId)).size !== 500) throw new Error('Expected 500 unique source users.');

const used = new Set();
const headers = { apikey: key, Authorization: `Bearer ${key}` };
for (let start = 0; start < users.length; start += 50) {
  const ids = users.slice(start, start + 50).map(user => user.userId);
  const query = new URLSearchParams({ select: 'user_id', exam_id: `eq.${examId}`, user_id: `in.(${ids.join(',')})` });
  const response = await fetch(`${baseUrl}/rest/v1/attempts_all?${query}`, { headers });
  if (!response.ok) throw new Error(`Attempt eligibility query failed (HTTP ${response.status}).`);
  for (const row of await response.json()) used.add(row.user_id);
}
const eligible = users.filter(user => !used.has(user.userId)).slice(0, count);
if (eligible.length !== count) throw new Error(`Only ${eligible.length} unused accounts available; expected ${count}.`);
const quote = value => `"${String(value).replace(/"/g, '""')}"`;
fs.writeFileSync(output, `email,password,user_id\r\n${eligible.map(user => [user.email, user.password, user.userId].map(quote).join(',')).join('\r\n')}\r\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
console.log(`Prepared ${count} accounts with no prior attempt on this exam for run ${runId}.`);
