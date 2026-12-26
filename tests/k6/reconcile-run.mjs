import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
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

const url = new URL(`${baseUrl}/rest/v1/attempts_all`);
url.searchParams.set('select', 'status,deadline_at');
url.searchParams.set('idempotency_key', 'like.00000000-0000-4000-8000-604821%');
const response = await fetch(url, {
  headers: { apikey: secretKey, Authorization: `Bearer ${secretKey}` },
});
if (!response.ok) throw new Error(`Read-only reconciliation query failed (HTTP ${response.status}).`);
const rows = await response.json();
const counts = {};
for (const row of rows) counts[row.status] = (counts[row.status] || 0) + 1;
console.log(JSON.stringify({ total: rows.length, counts, earliest_deadline: rows.map(x => x.deadline_at).filter(Boolean).sort()[0] || null }));
