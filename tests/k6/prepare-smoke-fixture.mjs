import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const examId = '6b625409-8512-4e26-a297-c2cd95fa82f5';
const input = path.join(here, 'fixtures', 'users-512823.csv');
const output = path.join(here, 'fixtures', 'users-512826.csv');
function config(file) {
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
const cfg = config(path.join(here, '.env.provision.local'));
const baseUrl = (cfg.SUPABASE_URL || '').replace(/\/+$/, '');
const key = cfg.SUPABASE_SECRET_KEY || '';
if (!baseUrl || !key) throw new Error('Local provisioning config missing.');
if (fs.existsSync(output)) throw new Error('Smoke fixture already exists; refusing to overwrite it.');

const lines = fs.readFileSync(input, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
const headers = parseCsv(lines.shift()).map(x => x.trim().toLowerCase());
const emailAt = headers.indexOf('email'); const passwordAt = headers.indexOf('password'); const userIdAt = headers.indexOf('user_id');
if ([emailAt, passwordAt, userIdAt].some(x => x < 0)) throw new Error('Source fixture must contain email, password, and user_id columns.');
const users = lines.filter(Boolean).map(parseCsv).map(row => ({ email: row[emailAt], password: row[passwordAt], userId: row[userIdAt] }));
if (users.length !== 500 || new Set(users.map(u => u.userId)).size !== 500) throw new Error('Expected 500 unique source accounts.');

const used = new Set();
const adminHeaders = { apikey: key, Authorization: `Bearer ${key}` };
for (let start = 0; start < users.length; start += 50) {
  const ids = users.slice(start, start + 50).map(u => u.userId);
  const query = new URLSearchParams({ select: 'user_id', exam_id: `eq.${examId}`, user_id: `in.(${ids.join(',')})` });
  const response = await fetch(`${baseUrl}/rest/v1/attempts_all?${query}`, { headers: adminHeaders });
  if (!response.ok) throw new Error(`Attempt eligibility query failed (HTTP ${response.status}).`);
  for (const row of await response.json()) used.add(row.user_id);
}
const eligible = users.filter(user => !used.has(user.userId)).slice(0, 10);
if (eligible.length !== 10) throw new Error(`Only ${eligible.length} unused accounts available; expected 10.`);
const quote = value => `"${String(value).replace(/"/g, '""')}"`;
fs.writeFileSync(output, `email,password,user_id\r\n${eligible.map(u => [u.email, u.password, u.userId].map(quote).join(',')).join('\r\n')}\r\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
console.log('Prepared 10 accounts with no prior attempt on this exam for smoke run 512826.');
