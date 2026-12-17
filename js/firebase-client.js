/**
 * CyberFest 2027 — Firebase Authentication Client (Google Sign-In ONLY).
 * Dynamically fetches public Firebase web config from /api/public-config (no hardcoded keys).
 */

import { requestJSON } from './request.js';
const FIREBASE_VERSION = '10.14.1';
const APP_CDN = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`;
const AUTH_CDN = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`;

let initPromise = null;
let cached = {
  configured: false,
  publicMeta: null,
  app: null,
  auth: null,
  authMod: null,
  googleProvider: null,
};

export async function initFirebaseClient() {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const meta = await requestJSON('/api/public-config', { cache: 'no-store' });
    cached.publicMeta = meta;

    if (!meta?.webConfigured || !meta?.firebaseConfig?.apiKey) {
      cached.configured = false;
      return cached;
    }

    const [appMod, authMod] = await Promise.all([import(APP_CDN), import(AUTH_CDN)]);
    const existing = appMod.getApps();
    const app = existing.length ? existing[0] : appMod.initializeApp(meta.firebaseConfig);
    const auth = authMod.getAuth(app);

    if (meta?.emulators?.enabled && meta?.emulators?.authUrl) {
      authMod.connectAuthEmulator(auth, meta.emulators.authUrl, { disableWarnings: false });
    }

    await authMod.setPersistence(auth, authMod.browserLocalPersistence).catch(() => {});

    const provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    cached = {
      configured: Boolean(meta.configured),
      publicMeta: meta,
      app,
      auth,
      authMod,
      googleProvider: provider,
    };
    return cached;
  })().catch(err => { initPromise = null; throw err; });

  return initPromise;
}

export async function signInWithGoogle() {
  const client = await initFirebaseClient();
  if (!client.auth || !client.authMod) {
    throw new Error('Firebase Web Auth is not configured yet. Add your Firebase keys in .env.');
  }
  try {
    const result = await client.authMod.signInWithPopup(client.auth, client.googleProvider);
    return result.user;
  } catch (err) {
    if (err?.code === 'auth/popup-blocked' || err?.code === 'auth/cancelled-popup-request') {
      await client.authMod.signInWithRedirect(client.auth, client.googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signOutUser() {
  const client = await initFirebaseClient();
  if (client.auth && client.authMod) {
    await client.authMod.signOut(client.auth);
  }
}

export async function getIdToken(forceRefresh = false) {
  const client = await initFirebaseClient();
  if (!client.auth?.currentUser) return null;
  return client.auth.currentUser.getIdToken(forceRefresh);
}

export async function waitForAuthUser() {
  const client = await initFirebaseClient();
  if (!client.auth || !client.authMod) return null;
  if (client.auth.currentUser) return client.auth.currentUser;
  return new Promise((resolve) => {
    const unsub = client.authMod.onAuthStateChanged(client.auth, (user) => {
      unsub();
      resolve(user || null);
    });
  });
}

export async function subscribeAuth(callback) {
  const client = await initFirebaseClient();
  if (!client.auth || !client.authMod) {
    callback(null);
    return () => {};
  }
  return client.authMod.onAuthStateChanged(client.auth, callback);
}
