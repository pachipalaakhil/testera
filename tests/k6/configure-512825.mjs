import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(here, '.env.local');
const current = {};
for (const raw of fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const split = line.indexOf('=');
  if (split > 0) current[line.slice(0, split).trim()] = line.slice(split + 1).trim().replace(/^['"]|['"]$/g, '');
}
const settings = {
  EXAM_SLUG: 'load-test-500-users',
  USER_FILE: path.join(here, 'fixtures', 'users-512823.csv'),
  RUN_ID: '512825',
  TARGET_ENV: 'production',
  ALLOW_PRODUCTION: 'YES',
  VUS: '500',
  MAX_DURATION: '12m',
  START_STAGGER_SECONDS: '0.2',
};
for (const key of ['SUPABASE_URL', 'SUPABASE_ANON_KEY']) {
  if (!current[key]) throw new Error(`Missing ${key} in local k6 config.`);
  settings[key] = current[key];
}
const orderedKeys = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'EXAM_SLUG', 'USER_FILE', 'RUN_ID', 'TARGET_ENV', 'ALLOW_PRODUCTION', 'VUS', 'MAX_DURATION', 'START_STAGGER_SECONDS'];
fs.writeFileSync(configPath, `${orderedKeys.map(key => `${key}="${settings[key]}"`).join('\r\n')}\r\n`, 'utf8');
console.log('Configured run 512825 for the verified new exam, 500-account fixture, and 5 starts/second.');
