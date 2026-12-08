// Checks that every api/ route starts the way Vercel runs it (--no-experimental-require-module).
// Run: npm run check:deploy (mirrored from cyberfest.in)
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function collectApis(dir, prefix = '') {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('_')) continue;
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
    if (ent.isDirectory()) out.push(...collectApis(join(dir, ent.name), rel));
    else if (ent.name.endsWith('.js')) out.push(rel.slice(0, -3));
  }
  return out;
}

const apis = collectApis(join(root, 'api'));
let failed = false;

console.log('Checking API routes under Vercel-compatible Node flags (--no-experimental-require-module)…');

for (const name of apis) {
  const probe = `
    const mod = await import('./api/${name}.js');
    const fn = mod.GET || mod.POST;
    if (typeof fn !== 'function') throw new Error('no GET/POST handler exported');
    const method = mod.GET ? 'GET' : 'POST';
    const res = await fn(new Request('https://check.local/api/${name}', { method }));
    const text = await res.text();
    const body = JSON.parse(text);
    if (res.status >= 500 && body.code !== 'FIREBASE_NOT_CONFIGURED') {
      throw new Error('answered ' + res.status + ': ' + (body.error || text.slice(0, 120)));
    }
    console.log(res.status + ' ' + (body.code || 'ok'));
  `;
  const result = spawnSync(
    process.execPath,
    ['--no-experimental-require-module', '--input-type=module', '-e', probe],
    { cwd: root, encoding: 'utf8', timeout: 30000, env: { PATH: process.env.PATH, NODE_ENV: 'production' } }
  );
  if (result.status === 0) {
    console.log(`  ✓ api/${name}.js (${result.stdout.trim()})`);
  } else {
    failed = true;
    console.log(`  ✗ api/${name}.js failed:\n    ${(result.stderr || result.stdout).trim().split('\n')[0]}`);
  }
}

if (failed) process.exit(1);
console.log('\nSafe to deploy.');
