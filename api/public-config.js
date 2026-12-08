import { isFirebaseAdminConfigured, isFirebaseWebConfigured } from '../lib/firebase-admin.js';
import { DOMAINS, DIFFICULTIES } from '../lib/scoring.js';
import { json, handleOptions } from '../lib/http.js';

export function OPTIONS() {
  return handleOptions();
}

export async function GET() {
  const webConfigured = isFirebaseWebConfigured();
  const adminConfigured = isFirebaseAdminConfigured();

  return json({
    ok: true,
    configured: webConfigured && adminConfigured,
    webConfigured,
    adminConfigured,
    authMode: 'google_only',
    flagFormat: 'DDC{...}',
    firebaseConfig: webConfigured
      ? {
          apiKey: process.env.FIREBASE_WEB_API_KEY,
          authDomain: process.env.FIREBASE_WEB_AUTH_DOMAIN,
          projectId: process.env.FIREBASE_WEB_PROJECT_ID,
          storageBucket: process.env.FIREBASE_WEB_STORAGE_BUCKET || '',
          messagingSenderId: process.env.FIREBASE_WEB_MESSAGING_SENDER_ID || '',
          appId: process.env.FIREBASE_WEB_APP_ID,
        }
      : null,
    domains: DOMAINS,
    difficulties: DIFFICULTIES,
  });
}
