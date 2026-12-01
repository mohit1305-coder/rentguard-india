import * as SecureStore from 'expo-secure-store';
// Set EXPO_PUBLIC_API_URL (e.g. https://rentguard-api.onrender.com/api). On a physical device use your computer's LAN IP, not localhost.
const BASE = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:4000/api';
export const store = {
  get: () => SecureStore.getItemAsync('rg_token'),
  set: t => SecureStore.setItemAsync('rg_token', t),
  clear: () => SecureStore.deleteItemAsync('rg_token'),
};
export async function api(path, { method = 'GET', body } = {}) {
  const token = await store.get();
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
