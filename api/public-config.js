import {
  isEmulatorMode,
  isFirebaseAdminConfigured,
  isFirebaseWebConfigured,
} from '../lib/firebase-admin.js';
import { DOMAINS, DIFFICULTIES } from '../lib/scoring.js';
import { json, handleOptions } from '../lib/http.js';

export function OPTIONS() {
  return handleOptions();
}

export async function GET() {
  const emulatorOn = isEmulatorMode();
  const webConfigured = isFirebaseWebConfigured();
  const adminConfigured = isFirebaseAdminConfigured();
  const projectId = emulatorOn
    ? process.env.GCLOUD_PROJECT || 'demo-cyberfest-2027'
    : process.env.FIREBASE_WEB_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || '';

  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9199';
  const authUrl = authHost.startsWith('http') ? authHost : `http://${authHost}`;

  return json({
    ok: true,
    configured: webConfigured && adminConfigured,
    webConfigured,
    adminConfigured,
    authMode: 'google_only',
    flagFormat: 'DDC{...}',
    emulators: emulatorOn
      ? {
          enabled: true,
          authUrl,
          firestoreHost: process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8180',
        }
      : { enabled: false },
    firebaseConfig: webConfigured
      ? {
          apiKey: emulatorOn ? 'demo-local-emulator-key' : process.env.FIREBASE_WEB_API_KEY,
          authDomain: emulatorOn ? `${projectId}.firebaseapp.com` : process.env.FIREBASE_WEB_AUTH_DOMAIN,
          projectId,
          storageBucket: emulatorOn
            ? `${projectId}.firebasestorage.app`
            : process.env.FIREBASE_WEB_STORAGE_BUCKET || '',
          messagingSenderId: emulatorOn
            ? '000000000000'
            : process.env.FIREBASE_WEB_MESSAGING_SENDER_ID || '',
          appId: emulatorOn ? '1:000000000000:web:localemulator' : process.env.FIREBASE_WEB_APP_ID,
        }
      : null,
    domains: DOMAINS,
    difficulties: DIFFICULTIES,
  });
}
