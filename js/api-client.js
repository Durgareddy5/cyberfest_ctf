/**
 * Authenticated Fetch Wrapper for CyberFest 2027 Vercel Node.js APIs.
 */
import { getIdToken } from './firebase-client.js';
import { requestJSON } from './request.js';

export async function apiRequest(url, options = {}) {
  const { method = 'GET', body = undefined, auth = true, timeoutMs, signal } = options;
  const headers = {
    Accept: 'application/json',
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (auth) {
    const token = await getIdToken();
    if (!token) {
      throw Object.assign(new Error('Please sign in with Google first.'), {
        status: 401,
        code: 'UNAUTHENTICATED',
      });
    }
    headers.Authorization = `Bearer ${token}`;
  }

  return requestJSON(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: auth ? 'no-store' : 'default',
    timeoutMs, signal,
  });
}
