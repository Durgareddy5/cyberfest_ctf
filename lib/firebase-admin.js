/**
 * Singleton Firebase Admin SDK initializer.
 * Reads credentials strictly from environment variables (never creates GCP/Firebase projects).
 */
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';

export function isFirebaseAdminConfigured() {
  return Boolean(
    process.env.FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY
  );
}

export function isFirebaseWebConfigured() {
  return Boolean(
    process.env.FIREBASE_WEB_API_KEY &&
      process.env.FIREBASE_WEB_AUTH_DOMAIN &&
      process.env.FIREBASE_WEB_PROJECT_ID &&
      process.env.FIREBASE_WEB_APP_ID
  );
}

function normalizePrivateKey(raw) {
  if (!raw) return '';
  // Support both escaped \n (dotenv / single-line env) and multiline env values
  return raw.replace(/\\n/g, '\n');
}

export function getAdminApp() {
  if (!isFirebaseAdminConfigured()) {
    throw Object.assign(
      new Error('Firebase Admin credentials are not configured in environment variables.'),
      { status: 503, code: 'FIREBASE_NOT_CONFIGURED' }
    );
  }

  const existing = getApps();
  if (existing.length > 0) {
    return existing[0];
  }

  return initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY),
    }),
  });
}

export function getAdminAuth() {
  return getAuth(getAdminApp());
}

export function getDb() {
  return getFirestore(getAdminApp());
}

export { FieldValue, Timestamp };
