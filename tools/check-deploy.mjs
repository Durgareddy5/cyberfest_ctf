// Checks that every Vercel api/ serverless function & logical route starts cleanly
// under Vercel-compatible Node flags (--no-experimental-require-module) and stays <= 12 Hobby limit.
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

const serverlessFiles = collectApis(join(root, 'api'));
console.log(`Vercel Serverless Function count: ${serverlessFiles.length} / 12 (Hobby limit)`);
if (serverlessFiles.length > 12) {
  console.error('✗ Exceeds Vercel Hobby 12-function limit!');
  process.exit(1);
}

// Build full list of logical endpoints to probe through their exact Vercel entrypoint
const probes = [];
for (const name of serverlessFiles) {
  if (!name.includes('[')) {
    probes.push({ entry: `api/${name}.js`, urlPath: `/api/${name}` });
    continue;
  }
  const group = name.split('/')[0]; // team | admin | challenges
  const handlerDir = join(root, 'lib', 'handlers', group);
  for (const ent of readdirSync(handlerDir).sort()) {
    if (!ent.endsWith('.js')) continue;
    const slug = ent.slice(0, -3);
    probes.push({ entry: `api/${name}.js`, urlPath: `/api/${group}/${slug}` });
  }
}

let failed = false;
console.log(`Checking ${probes.length} logical routes across ${serverlessFiles.length} Vercel function(s)…`);

for (const { entry, urlPath } of probes) {
  const probeCode = `
    const mod = await import('./${entry}');
    const fn = mod.GET || mod.POST;
    if (typeof fn !== 'function') throw new Error('no GET/POST handler exported');
    const method = mod.GET ? 'GET' : 'POST';
    const res = await fn(new Request('https://check.local${urlPath}', { method }));
    const text = await res.text();
    const body = JSON.parse(text);
    if (res.status >= 500 && body.code !== 'FIREBASE_NOT_CONFIGURED') {
      throw new Error('answered ' + res.status + ': ' + (body.error || text.slice(0, 120)));
    }
    console.log(res.status + ' ' + (body.code || 'ok'));
  `;
  const result = spawnSync(
    process.execPath,
    ['--no-experimental-require-module', '--input-type=module', '-e', probeCode],
    { cwd: root, encoding: 'utf8', timeout: 30000, env: { PATH: process.env.PATH, NODE_ENV: 'production' } }
  );
  if (result.status === 0) {
    console.log(`  ✓ ${urlPath} via ${entry} (${result.stdout.trim()})`);
  } else {
    failed = true;
    console.log(`  ✗ ${urlPath} via ${entry} failed:\n    ${(result.stderr || result.stdout).trim().split('\n')[0]}`);
  }
}

if (failed) process.exit(1);
console.log(`\nSafe to deploy (${serverlessFiles.length} Vercel functions · ${probes.length} active API routes).`);
