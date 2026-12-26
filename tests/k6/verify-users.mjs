import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const runId = process.argv[2] || '';
if (!/^\d{6}$/.test(runId)) throw new Error('Pass a six-digit cohort run ID.');
const config = {};
for (const raw of fs.readFileSync(path.join(here, '.env.provision.local'), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const split = line.indexOf('=');
  if (split > 0) config[line.slice(0, split).trim()] = line.slice(split + 1).trim().replace(/^['"]|['"]$/g, '');
}
const baseUrl = (config.SUPABASE_URL || '').replace(/\/+$/, '');
const secretKey = config.SUPABASE_SECRET_KEY || '';
const fixture = path.join(here, 'fixtures', `users-${runId}.csv`);
const lines = fs.readFileSync(fixture, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1);
const ids = lines.map(line => line.split(',').at(-1)?.replace(/^"|"$/g, '')).filter(Boolean);
let exists = 0;
let missing = 0;
for (const id of ids) {
  const response = await fetch(`${baseUrl}/auth/v1/admin/users/${encodeURIComponent(id)}`, {
    headers: { apikey: secretKey, Authorization: `Bearer ${secretKey}` },
  });
  if (response.ok) exists++;
  else if (response.status === 404) missing++;
  else throw new Error(`Read-only verification failed (HTTP ${response.status}).`);
}
console.log(JSON.stringify({ accounts_present: exists, accounts_missing: missing, checked: ids.length }));
