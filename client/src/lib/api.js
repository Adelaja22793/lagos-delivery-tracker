// Tiny fetch wrapper: JSON in, JSON out, throws with the server's message.
// In the GitHub Pages demo build (VITE_DEMO=true) calls go to an in-browser
// stand-in for the server instead (src/demo/backend.js).
import { handle } from '../demo/backend.js';

export const DEMO = import.meta.env.VITE_DEMO === 'true';

async function request(method, path, body) {
  if (DEMO) {
    return handle(method, path, body);
  }
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body ?? {}),
  patch: (path, body) => request('PATCH', path, body ?? {}),
  del: (path) => request('DELETE', path),
};
