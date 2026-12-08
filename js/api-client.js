/**
 * Authenticated Fetch Wrapper for CyberFest 2027 Vercel Node.js APIs.
 */
import { getIdToken } from './firebase-client.js';

export async function apiRequest(url, options = {}) {
  const { method = 'GET', body = undefined, auth = true } = options;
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

  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data?.error || `Request failed (${res.status})`), {
      status: res.status,
      code: data?.code || 'API_ERROR',
      data,
    });
  }
  return data;
}
