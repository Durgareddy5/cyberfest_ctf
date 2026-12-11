export async function requestJSON(url, { timeoutMs = 8000, signal, ...options } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  try {
    const res = await fetch(url, { ...options, signal: combined });
    // Proxies and platform errors can return HTML; keep the HTTP status so callers can retry.
    const data = await res.json().catch(() => {
      if (res.ok) throw Object.assign(new Error(`Invalid response (${res.status})`), { status: 502, code: 'BAD_RESPONSE' });
      return null;
    });
    if (!res.ok || data?.ok === false) throw Object.assign(new Error(data?.error || `Request failed (${res.status})`), {
      status: res.status, code: data?.code || 'API_ERROR', data,
    });
    return data;
  } catch (err) {
    if (controller.signal.aborted) throw Object.assign(new Error('Request timed out. Refresh to check the latest state.'), { code: 'REQUEST_TIMEOUT' });
    throw err;
  } finally { clearTimeout(timer); }
}

// Only initial read operations use this helper. Never replay a submission/hint.
export async function readWithRetry(read, onRetry = () => {}) {
  for (let attempt = 0; ; attempt++) {
    try { return await read(); }
    catch (err) {
      if (attempt >= 2 || (err.status && ![408, 429, 500, 502, 503, 504].includes(err.status))) throw err;
      onRetry(err);
      await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
}
