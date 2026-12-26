import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(here, '.env.provision.local');
if (!fs.existsSync(configPath)) throw new Error('Missing local provisioning config.');

const config = {};
for (const raw of fs.readFileSync(configPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const split = line.indexOf('=');
  if (split < 1) throw new Error('Invalid local provisioning config line.');
  config[line.slice(0, split).trim()] = line.slice(split + 1).trim().replace(/^['"]|['"]$/g, '');
}

const baseUrl = (config.SUPABASE_URL || '').replace(/\/+$/, '');
const secretKey = config.SUPABASE_SECRET_KEY || '';
const count = Number(config.ACCOUNT_COUNT || 0);
const runId = config.RUN_ID || '';
const domain = config.EMAIL_DOMAIN || 'abccorp.org';

if (!baseUrl || !secretKey || !Number.isInteger(count) || count < 1 || count > 500 || !/^\d{6}$/.test(runId) || runId === '000000') {
  throw new Error('Provisioning config needs URL, secret key, ACCOUNT_COUNT from 1 to 500, and a fresh six-digit RUN_ID.');
}

const k6ConfigPath = path.join(here, '.env.local');
if (!fs.existsSync(k6ConfigPath)) throw new Error('Missing k6 local config.');
const k6Config = fs.readFileSync(k6ConfigPath, 'utf8');
const k6Url = k6Config.match(/^SUPABASE_URL=(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '').replace(/\/+$/, '');
if (!k6Url || new URL(k6Url).host !== new URL(baseUrl).host) {
  throw new Error('Provisioning URL does not match the k6 Supabase project URL.');
}

const batch = `testera-loadtest-${runId}`;
const outputDir = path.join(here, 'fixtures');
const outputPath = path.join(outputDir, `users-${runId}.csv`);
fs.mkdirSync(outputDir, { recursive: true });
if (fs.existsSync(outputPath)) throw new Error('Output fixture already exists; choose a fresh RUN_ID.');
fs.writeFileSync(outputPath, 'email,password,user_id\r\n', { flag: 'wx', mode: 0o600 });

function csv(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

let created = 0;
try {
  for (let i = 1; i <= count; i++) {
    const email = `${batch}-${String(i).padStart(3, '0')}@${domain}`;
    const password = `${crypto.randomBytes(24).toString('base64url')}aA1!`;
    const response = await fetch(`${baseUrl}/auth/v1/admin/users`, {
      method: 'POST',
      headers: {
        apikey: secretKey,
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: { test_account: true, test_batch: batch },
      }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.id) {
      throw new Error(`Account creation stopped at ${i}/${count} (HTTP ${response.status}). Check Auth before retrying.`);
    }
    fs.appendFileSync(outputPath, `${csv(email)},${csv(password)},${csv(body.id)}\r\n`, { encoding: 'utf8', mode: 0o600 });
    created++;
  }
} catch (error) {
  console.error(`Provisioning stopped after ${created} account(s). Partial fixture: ${outputPath}`);
  throw error;
}

console.log(`Provisioned ${created} synthetic accounts. Fixture: ${outputPath}`);
