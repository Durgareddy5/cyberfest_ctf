/**
 * Shared Firebase Admin setup (mirrored from cyberfest.in api/_firebase.js).
 *
 * Credentials supported:
 *  1) FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY (.env / .env.local / Vercel)
 *  2) FIREBASE_SERVICE_ACCOUNT (full service account JSON string)
 *  3) FIREBASE_SERVICE_ACCOUNT_FILE (path to service account JSON file)
 *  4) Emulator mode: FIRESTORE_EMULATOR_HOST + FIREBASE_AUTH_EMULATOR_HOST + demo-* GCLOUD_PROJECT
 *     (never touches live cloud Firebase!).
 */
import { readFileSync } from 'node:fs';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';

export function isEmulatorMode() {
  return Boolean(process.env.FIRESTORE_EMULATOR_HOST);
}

function readServiceAccount() {
  const {
    FIREBASE_PROJECT_ID: projectId,
    FIREBASE_CLIENT_EMAIL: clientEmail,
    FIREBASE_PRIVATE_KEY: privateKey,
  } = process.env;

  if (
    projectId &&
    !projectId.includes('your-firebase-project-id') &&
    clientEmail &&
    !clientEmail.includes('xxxxx') &&
    privateKey &&
    !privateKey.includes('YOUR_PRIVATE_KEY_HERE')
  ) {
    return {
      project_id: projectId.trim(),
      client_email: clientEmail.trim(),
      private_key: privateKey.replace(/\\n/g, '\n'),
    };
  }

  let key = null;
  try {
    const text =
      process.env.FIREBASE_SERVICE_ACCOUNT ||
      (process.env.FIREBASE_SERVICE_ACCOUNT_FILE
        ? readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_FILE, 'utf8')
        : '');
    if (text) key = JSON.parse(text);
  } catch {
    // Reported cleanly below without echoing secrets
  }

  if (key?.project_id && key?.client_email && key?.private_key) {
    return key;
  }
  return null;
}

export function isFirebaseAdminConfigured() {
  if (isEmulatorMode()) return true;
  return Boolean(readServiceAccount());
}

export function isFirebaseWebConfigured() {
  if (isEmulatorMode()) return true;
  const apiKey = process.env.FIREBASE_WEB_API_KEY || '';
  const authDomain = process.env.FIREBASE_WEB_AUTH_DOMAIN || '';
  const projectId = process.env.FIREBASE_WEB_PROJECT_ID || '';
  const appId = process.env.FIREBASE_WEB_APP_ID || '';
  return Boolean(
    apiKey &&
      !apiKey.includes('your-web-api-key') &&
      authDomain &&
      projectId &&
      !projectId.includes('your-firebase-project-id') &&
      appId &&
      !appId.includes('xxxxxxxxxxxxxxxx')
  );
}

let cachedApp = null;
let cachedDb = null;

export function getAdminApp() {
  if (cachedApp) return cachedApp;

  const emulator = isEmulatorMode();
  if (emulator) {
    const demoProject = process.env.GCLOUD_PROJECT || 'demo-cyberfest-2027';
    // Exact cyberfest.in safety guard: emulator mode must NEVER point at a real project ID!
    if (!process.env.FIREBASE_AUTH_EMULATOR_HOST || !/^demo-/.test(demoProject)) {
      throw Object.assign(
        new Error('Emulator mode requires FIREBASE_AUTH_EMULATOR_HOST and a demo-* GCLOUD_PROJECT.'),
        { status: 500, code: 'INVALID_EMULATOR_CONFIG' }
      );
    }
    cachedApp = getApps()[0] ?? initializeApp({ projectId: demoProject });
    return cachedApp;
  }

  const sa = readServiceAccount();
  if (!sa) {
    throw Object.assign(
      new Error('Firebase Admin credentials are missing. Configure .env or use the local emulators.'),
      { status: 503, code: 'FIREBASE_NOT_CONFIGURED' }
    );
  }

  cachedApp = getApps()[0] ?? initializeApp({ credential: cert(sa) });
  return cachedApp;
}

export function getAdminAuth() {
  return getAuth(getAdminApp());
}

export function getDb() {
  if (!cachedDb) {
    cachedDb = getFirestore(getAdminApp());
    // REST starts faster than gRPC in short-lived Vercel serverless instances (from cyberfest.in)
    if (!isEmulatorMode()) {
      try {
        cachedDb.settings({ preferRest: true });
      } catch {
        // Ignore if settings were already applied
      }
    }
  }
  return cachedDb;
}

export { FieldValue, Timestamp };
