export class ApiError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

export async function api(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'network');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // session ended on this device (e.g. password changed on another one): let the app send the learner to login
    if (res.status === 401 && !url.startsWith('/api/auth/')) window.dispatchEvent(new Event('ec:unauthorized'));
    throw new ApiError(res.status, data.error || 'generic');
  }
  return data;
}

/** Learner's local calendar date, so streaks follow their timezone. */
export function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export { speak, canSpeak } from './speech.js';
