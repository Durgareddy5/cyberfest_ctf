/**
 * Local dev server mirroring cyberfest.in + Vercel static hosting & Web Request/Response `api/`.
 *
 * Same command for everyone (`npm run dev`, `npm start`, or `node tools/serve.mjs [port]`):
 *  - Maintainers WITH live Firebase credentials in `.env` / `.env.local`:
 *      -> Automatically connects directly to LIVE Cloud Firebase!
 *         (Pass `--emulators` if you explicitly want local emulators instead.)
 *  - Contributors WITHOUT `.env` credentials:
 *      -> Automatically starts/connects to local Firebase Emulators
 *         (project: demo-cyberfest-2027, Firestore: 127.0.0.1:8180, Auth: 127.0.0.1:9199, UI: 127.0.0.1:4407),
 *         auto-seeds realistic test teams/registrations/challenges, and runs 100% locally.
 */
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// .env.local is read first, so its values win over .env (exact cyberfest.in behavior)
for (const file of ['.env.local', '.env']) {
  const fp = path.join(ROOT_DIR, file);
  if (fsSync.existsSync(fp)) process.loadEnvFile(fp);
}

function hasRealLiveCredentials() {
  const pid = process.env.FIREBASE_PROJECT_ID || '';
  const email = process.env.FIREBASE_CLIENT_EMAIL || '';
  const key = process.env.FIREBASE_PRIVATE_KEY || '';
  const hasAdmin3 = Boolean(
    pid &&
      !pid.includes('your-firebase-project-id') &&
      email &&
      !email.includes('xxxxx') &&
      key &&
      !key.includes('YOUR_PRIVATE_KEY_HERE')
  );
  const hasAdminJson = Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_FILE
  );
  const webKey = process.env.FIREBASE_WEB_API_KEY || '';
  const webPid = process.env.FIREBASE_WEB_PROJECT_ID || '';
  const webAppId = process.env.FIREBASE_WEB_APP_ID || '';
  const hasWeb = Boolean(
    webKey &&
      !webKey.includes('your-web-api-key') &&
      webPid &&
      !webPid.includes('your-firebase-project-id') &&
      webAppId &&
      !webAppId.includes('xxxxxxxxxxxxxxxx')
  );
  return (hasAdmin3 || hasAdminJson) && hasWeb;
}

const args = process.argv.slice(2);
const numericPortArg = args.find((a) => /^\d+$/.test(a));
const PORT = Number(numericPortArg || process.env.PORT || 3000);

const FORCE_LIVE = args.includes('--live');
const FORCE_EMULATORS =
  args.includes('--emulators') ||
  args.includes('--emu') ||
  Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const SKIP_SEED = args.includes('--no-seed');

const HAS_LIVE_CREDS = hasRealLiveCredentials();
const SHOULD_USE_EMULATORS = !FORCE_LIVE && (FORCE_EMULATORS || !HAS_LIVE_CREDS);

const EMU_PROJECT = 'demo-cyberfest-2027';
const EMU_HOST = '127.0.0.1';
const FIRESTORE_PORT = 8180;
const AUTH_PORT = 9199;
const UI_PORT = 4407;

function isPortOpen(host, port, timeoutMs = 180) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host, port });
    const done = (ok) => {
      sock.removeAllListeners();
      sock.destroy();
      resolve(ok);
    };
    sock.setTimeout(timeoutMs);
    sock.once('connect', () => done(true));
    sock.once('timeout', () => done(false));
    sock.once('error', () => done(false));
  });
}

async function waitForPorts(ports, maxWaitMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    const checks = await Promise.all(ports.map((p) => isPortOpen(EMU_HOST, p, 250)));
    if (checks.every(Boolean)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

let emulatorChild = null;
let emulatorModeActive = false;

async function setupFirebaseMode() {
  if (!SHOULD_USE_EMULATORS) {
    delete process.env.FIRESTORE_EMULATOR_HOST;
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
    delete process.env.GCLOUD_PROJECT;
    emulatorModeActive = false;
    return;
  }

  emulatorModeActive = true;
  process.env.FIRESTORE_EMULATOR_HOST = `${EMU_HOST}:${FIRESTORE_PORT}`;
  process.env.FIREBASE_AUTH_EMULATOR_HOST = `${EMU_HOST}:${AUTH_PORT}`;
  process.env.GCLOUD_PROJECT = EMU_PROJECT;

  // Safe local defaults for contributors without .env
  if (!process.env.ADMIN_EMAILS) {
    process.env.ADMIN_EMAILS = 'admin@cbit.ac.in';
  }
  if (!process.env.FLAG_PEPPER) {
    process.env.FLAG_PEPPER = 'cyberfest-2027-local-emulator-pepper';
  }

  const [fsOpen, authOpen] = await Promise.all([
    isPortOpen(EMU_HOST, FIRESTORE_PORT),
    isPortOpen(EMU_HOST, AUTH_PORT),
  ]);

  if (fsOpen && authOpen) {
    console.log(`  🔌 Connected to running local Firebase Emulators (${EMU_PROJECT} · 8180 / 9199).`);
    return;
  }

  const reason = HAS_LIVE_CREDS
    ? 'Emulator mode requested (--emulators)'
    : 'No .env Firebase credentials found (contributor local emulator mode)';
  console.log(`\n  🚀 ${reason}`);
  console.log(`     Starting local Firebase Emulators (--project ${EMU_PROJECT} --only firestore,auth)...`);

  const localFirebaseBin = path.join(ROOT_DIR, 'node_modules', '.bin', 'firebase');
  const spawnCmd = fsSync.existsSync(localFirebaseBin) ? localFirebaseBin : 'npx';
  const spawnArgs = fsSync.existsSync(localFirebaseBin)
    ? ['emulators:start', '--project', EMU_PROJECT, '--only', 'firestore,auth']
    : ['--yes', 'firebase-tools@13.35.1', 'emulators:start', '--project', EMU_PROJECT, '--only', 'firestore,auth'];

  emulatorChild = spawn(spawnCmd, spawnArgs, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });

  emulatorChild.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`  ⚠ Firebase Emulators exited with code ${code}`);
    }
  });

  const ready = await waitForPorts([FIRESTORE_PORT, AUTH_PORT]);
  if (!ready) {
    console.error('  ⚠ Timed out waiting for Firebase Emulators on 127.0.0.1:8180 & 9199 (check Java 17+).');
    return;
  }

  if (!SKIP_SEED) {
    console.log('  🌱 Auto-seeding local Firebase Emulators...');
    await new Promise((resolve) => {
      const seeder = spawn(process.execPath, [path.join(__dirname, 'seed-emulator.mjs')], {
        cwd: ROOT_DIR,
        stdio: 'inherit',
        env: process.env,
      });
      seeder.on('exit', () => resolve());
    });
  }
}

function cleanupEmulators() {
  if (emulatorChild && !emulatorChild.killed) {
    emulatorChild.kill('SIGINT');
  }
}

process.on('SIGINT', () => {
  cleanupEmulators();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanupEmulators();
  process.exit(0);
});

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const BLOCKED_PREFIXES = ['/lib/', '/tools/', '/node_modules/', '/.git/', '/.env'];
const BLOCKED_FILES = new Set([
  '/package.json',
  '/package-lock.json',
  '/firebase.json',
  '/firestore.rules',
  '/firestore.indexes.json',
  '/vercel.json',
]);

async function readNodeBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    size += buf.length;
    if (size > 1_000_000) throw Object.assign(new Error('Request too large.'), { status: 413 });
    chunks.push(buf);
  }
  return chunks.length ? Buffer.concat(chunks) : undefined;
}

async function handleApi(req, res, urlObj) {
  const cleanPath = urlObj.pathname.replace(/\/+$/, '');
  const relPath = cleanPath.replace(/^\/api\/?/, '');
  if (!relPath || relPath.includes('..') || path.basename(relPath).startsWith('_')) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'API route not found' }));
    return;
  }

  const apiRoot = path.join(ROOT_DIR, 'api');
  const resolved = path.resolve(apiRoot, `${relPath}.js`);
  if (!resolved.startsWith(apiRoot)) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Forbidden' }));
    return;
  }

  try {
    await fs.access(resolved);
  } catch {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `API endpoint ${cleanPath} not found` }));
    return;
  }

  try {
    const modUrl = `${pathToFileURL(resolved).href}?t=${Date.now()}`;
    const mod = await import(modUrl);
    const method = (req.method || 'GET').toUpperCase();
    const handler = mod[method] || (method === 'OPTIONS' ? mod.OPTIONS : null);

    if (method === 'OPTIONS' && !handler) {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      });
      res.end();
      return;
    }

    if (typeof handler !== 'function') {
      res.writeHead(405, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `Method ${method} not allowed` }));
      return;
    }

    const body = await readNodeBody(req);
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) headers.set(k, v.join(', '));
      else headers.set(k, v);
    }

    const webRequest = new Request(urlObj.toString(), {
      method,
      headers,
      body,
    });

    const webResponse = await handler(webRequest);
    const outHeaders = {};
    webResponse.headers.forEach((v, k) => {
      outHeaders[k] = v;
    });
    res.writeHead(webResponse.status, outHeaders);
    const buf = Buffer.from(await webResponse.arrayBuffer());
    res.end(buf);
  } catch (err) {
    console.error(`[API Error] ${req.method} ${urlObj.pathname}:`, err?.message || err);
    res.writeHead(err?.status || 500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: err?.message || 'Internal server error' }));
  }
}

async function handleStatic(req, res, urlObj) {
  let pathname = decodeURIComponent(urlObj.pathname);
  if (pathname === '/') pathname = '/index.html';

  if (
    pathname.includes('..') ||
    BLOCKED_FILES.has(pathname) ||
    BLOCKED_PREFIXES.some((p) => pathname.startsWith(p)) ||
    /\.log$/i.test(pathname)
  ) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found');
    return;
  }

  let target = path.join(ROOT_DIR, pathname);
  try {
    const stat = await fs.stat(target);
    if (stat.isDirectory()) target = path.join(target, 'index.html');
  } catch {
    if (!path.extname(target)) {
      const htmlCandidate = `${target}.html`;
      try {
        await fs.access(htmlCandidate);
        target = htmlCandidate;
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('not found');
        return;
      }
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('not found');
      return;
    }
  }

  try {
    const ext = path.extname(target).toLowerCase();
    const content = await fs.readFile(target);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('server error');
  }
}

await setupFirebaseMode();

const server = http.createServer(async (req, res) => {
  const host = req.headers.host || `localhost:${PORT}`;
  const urlObj = new URL(req.url || '/', `http://${host}`);

  if (urlObj.pathname.startsWith('/api/')) {
    await handleApi(req, res, urlObj);
  } else {
    await handleStatic(req, res, urlObj);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  ⚡ CyberFest 2027 CTF Server -> http://localhost:${PORT}`);
  if (emulatorModeActive) {
    console.log(`     Mode: LOCAL FIREBASE EMULATORS (project: ${EMU_PROJECT} · live cloud untouched)`);
    console.log(`     Firestore Emulator: http://${EMU_HOST}:${FIRESTORE_PORT}`);
    console.log(`     Auth Emulator:      http://${EMU_HOST}:${AUTH_PORT}`);
    console.log(`     Emulator UI:        http://${EMU_HOST}:${UI_PORT}`);
    console.log(`     Local Admin Email:  ${process.env.ADMIN_EMAILS.split(',')[0]}\n`);
  } else {
    console.log(`     Mode: LIVE CLOUD FIREBASE (${process.env.FIREBASE_PROJECT_ID || 'from service account'})\n`);
  }
});
