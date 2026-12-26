import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(here, '.env.local');
const current = {};
for (const raw of fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const line = raw.trim(); if (!line || line.startsWith('#')) continue;
  const split = line.indexOf('='); if (split > 0) current[line.slice(0, split).trim()] = line.slice(split + 1).trim().replace(/^['"]|['"]$/g, '');
}
const values = {
  SUPABASE_URL: current.SUPABASE_URL,
  SUPABASE_ANON_KEY: current.SUPABASE_ANON_KEY,
  EXAM_SLUG: 'load-test-500-users',
  USER_FILE: path.join(here, 'fixtures', 'users-512829.csv'),
  RUN_ID: '512829', TARGET_ENV: 'production', ALLOW_PRODUCTION: 'YES',
  VUS: '250', MAX_DURATION: '8m', START_STAGGER_SECONDS: '0.2',
};
if (!values.SUPABASE_URL || !values.SUPABASE_ANON_KEY) throw new Error('Local k6 Supabase configuration is incomplete.');
const order = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'EXAM_SLUG', 'USER_FILE', 'RUN_ID', 'TARGET_ENV', 'ALLOW_PRODUCTION', 'VUS', 'MAX_DURATION', 'START_STAGGER_SECONDS'];
fs.writeFileSync(configPath, `${order.map(key => `${key}="${values[key]}"`).join('\r\n')}\r\n`, 'utf8');
console.log('Configured staged workflow run 512829 for 250 VUs at 5 starts/second.');
