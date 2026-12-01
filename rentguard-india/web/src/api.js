const BASE = import.meta.env.VITE_API_URL || '/api';
// MVP: JWT in localStorage. For production hardening, move to an httpOnly, SameSite cookie issued by the API.
export const session = {
  get: () => localStorage.getItem('rg_token'),
  set: t => localStorage.setItem('rg_token', t),
  clear: () => localStorage.removeItem('rg_token'),
};

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(session.get() ? { Authorization: `Bearer ${session.get()}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && session.get()) { session.clear(); location.reload(); }
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
