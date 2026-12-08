/**
 * Local development server mirroring Vercel static hosting + Web Request/Response `api/` handlers.
 * Usage: node dev-server.mjs
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env file if present (zero-dependency)
function loadEnvFile(filePath) {
  if (!fsSync.existsSync(filePath)) return;
  const raw = fsSync.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(__dirname, '.env.local'));
loadEnvFile(path.join(__dirname, '.env'));

const PORT = Number(process.env.PORT || 3000);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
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

const BLOCKED_PREFIXES = ['/lib/', '/node_modules/', '/.git/', '/.env'];
const BLOCKED_FILES = new Set([
  '/dev-server.mjs',
  '/package.json',
  '/package-lock.json',
  '/firestore.rules',
  '/firestore.indexes.json',
  '/vercel.json',
]);

async function readNodeBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return chunks.length ? Buffer.concat(chunks) : undefined;
}

async function handleApi(req, res, urlObj) {
  const cleanPath = urlObj.pathname.replace(/\/+$/, '');
  const relPath = cleanPath.replace(/^\/api\/?/, '');
  if (!relPath || relPath.includes('..')) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'API route not found' }));
    return;
  }

  const candidateFile = path.join(__dirname, 'api', `${relPath}.js`);
  const resolved = path.resolve(candidateFile);
  if (!resolved.startsWith(path.join(__dirname, 'api'))) {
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
    // Cache-bust import in local dev for instant edits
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
    console.error(`[API Error] ${req.method} ${urlObj.pathname}:`, err);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        error: 'Internal server error',
        detail: err?.message || String(err),
      })
    );
  }
}

async function handleStatic(req, res, urlObj) {
  let pathname = decodeURIComponent(urlObj.pathname);
  if (pathname === '/') pathname = '/index.html';

  if (
    pathname.includes('..') ||
    BLOCKED_FILES.has(pathname) ||
    BLOCKED_PREFIXES.some((p) => pathname.startsWith(p))
  ) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  let target = path.join(__dirname, pathname);
  try {
    const stat = await fs.stat(target);
    if (stat.isDirectory()) {
      target = path.join(target, 'index.html');
    }
  } catch {
    // Support Vercel cleanUrls: /arena -> /arena.html
    if (!path.extname(target)) {
      const htmlCandidate = `${target}.html`;
      try {
        await fs.access(htmlCandidate);
        target = htmlCandidate;
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('404 Not Found');
        return;
      }
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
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
    res.end('500 Server Error');
  }
}

const server = http.createServer(async (req, res) => {
  const host = req.headers.host || `localhost:${PORT}`;
  const urlObj = new URL(req.url || '/', `http://${host}`);

  if (urlObj.pathname.startsWith('/api/')) {
    await handleApi(req, res, urlObj);
  } else {
    await handleStatic(req, res, urlObj);
  }
});

server.listen(PORT, () => {
  console.log(`\n  ⚡ CyberFest 2027 CTF Dev Server running at http://localhost:${PORT}`);
  console.log(`     Firebase Admin Configured: ${Boolean(process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY)}`);
  console.log(`     Firebase Web Configured:   ${Boolean(process.env.FIREBASE_WEB_API_KEY && process.env.FIREBASE_WEB_PROJECT_ID)}\n`);
});
