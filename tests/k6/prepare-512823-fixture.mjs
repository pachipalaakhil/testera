import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, 'fixtures');
const oldPath = path.join(fixtures, 'users-512821.csv');
const replacementsPath = path.join(fixtures, 'users-512822.csv');
const outputPath = path.join(fixtures, 'users-512823.csv');
const usedVus = new Set([
  ...Array.from({ length: 36 }, (_, i) => i + 1),
  38, 39, 40,
  ...Array.from({ length: 12 }, (_, i) => i + 43),
  57, 58, 60, 62, 65,
]);

function parseCsvLine(line) {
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

function loadRows(file) {
  const lines = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const headers = parseCsvLine(lines.shift()).map(x => x.trim().toLowerCase());
  const emailIndex = headers.indexOf('email');
  const passwordIndex = headers.indexOf('password');
  if (emailIndex < 0 || passwordIndex < 0) throw new Error('Fixture is missing email/password columns.');
  const idIndex = headers.indexOf('user_id');
  return lines.filter(Boolean).map(line => {
    const fields = parseCsvLine(line);
    return { email: fields[emailIndex] || '', password: fields[passwordIndex] || '', user_id: idIndex < 0 ? '' : (fields[idIndex] || '') };
  });
}

if (fs.existsSync(outputPath)) throw new Error('Run 512823 fixture already exists.');
const oldUsers = loadRows(oldPath);
const newUsers = loadRows(replacementsPath);
if (oldUsers.length !== 500 || newUsers.length !== 56) throw new Error('Unexpected source cohort size.');
const retained = oldUsers.filter((_, index) => !usedVus.has(index + 1));
const cohort = [...retained, ...newUsers];
if (retained.length !== 444 || cohort.length !== 500 || new Set(cohort.map(x => x.email.toLowerCase())).size !== 500) {
  throw new Error('Cohort validation failed; no fixture written.');
}
const escape = value => `"${String(value).replace(/"/g, '""')}"`;
const rows = ['email,password,user_id', ...cohort.map(u => [u.email, u.password, u.user_id].map(escape).join(','))];
fs.writeFileSync(outputPath, `${rows.join('\r\n')}\r\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
console.log('Prepared 500 unique users: 444 unused from run 512821 plus 56 replacements from run 512822. Credentials were not displayed.');
