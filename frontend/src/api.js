import { useAuth, useToast } from './store.js';

export const BASE = import.meta.env.VITE_API_URL || '';
let refreshing = null;

async function refresh() {
  const { refreshToken, setSession, logout } = useAuth.getState();
  if (!refreshToken) { logout(); throw new Error('no refresh'); }
  const r = await fetch(BASE + '/api/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!r.ok) { logout(); throw new Error('session expired'); }
  setSession(await r.json());
}

export class ApiError extends Error {
  constructor(m, status, code) { super(m); this.status = status; this.code = code; }
}

function authHeaders(token) {
  const { accessToken, user, superHotelId } = useAuth.getState();
  const tk = token || accessToken;
  const h = { 'Content-Type': 'application/json' };
  if (tk) h.Authorization = 'Bearer ' + tk;
  if (!token && user?.role === 'SUPER_ADMIN' && superHotelId) h['x-hotel-id'] = String(superHotelId);
  return h;
}

// api('/api/staff/tables') uses staff token; api(path, { token: guestToken }) uses a guest token.
export async function api(path, { method = 'GET', body, token, retry = true } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: authHeaders(token),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && !token) {
    if (retry) {
      try {
        refreshing ||= refresh().finally(() => (refreshing = null));
        await refreshing;
        return api(path, { method, body, retry: false });
      } catch {
        useAuth.getState().logout();
      }
    } else {
      useAuth.getState().logout();
    }
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 402 && !token) useAuth.getState().setBlocked(data.error);
    throw new ApiError(data.details ? `${data.error}: ${data.details.join(', ')}` : data.error || 'Request failed', res.status, data.code);
  }
  return data;
}

// Download/open protected files (PDF, CSV, XLSX) using the Authorization header.
export async function openFile(path, { token, download, retry = true } = {}) {
  const { accessToken, user, superHotelId } = useAuth.getState();
  const tk = token || accessToken;
  const headers = {};
  if (tk) headers.Authorization = 'Bearer ' + tk;
  if (!token && user?.role === 'SUPER_ADMIN' && superHotelId) headers['x-hotel-id'] = String(superHotelId);
  const res = await fetch(BASE + path, { headers });
  if (res.status === 401 && !token && retry) {
    try {
      refreshing ||= refresh().finally(() => (refreshing = null));
      await refreshing;
      return openFile(path, { download, retry: false });
    } catch { /* fallthrough */ }
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    useToast.getState().push(err.error || 'Could not open file', 'error');
    return;
  }
  const url = URL.createObjectURL(await res.blob());
  if (download) {
    const a = document.createElement('a');
    a.href = url;
    a.download = download;
    a.click();
  } else {
    window.open(url, '_blank');
  }
}

export const money = n => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const errMsg = e => e?.message || 'Something went wrong';
