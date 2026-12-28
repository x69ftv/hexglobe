import { createStore } from '../lib/store';

export const TOKEN_KEY = 'hexglobe.auth.token.v1';
export const GUEST_KEY = 'hexglobe.guest.name.v1';

function loadOrCreateGuestName(): string {
  try {
    const existing = localStorage.getItem(GUEST_KEY);
    if (existing && /^guest_\d{5}$/.test(existing)) return existing;
  } catch { /* ignore */ }
  const digits = Math.floor(10000 + Math.random() * 90000);
  const name = `guest_${digits}`;
  try { localStorage.setItem(GUEST_KEY, name); } catch { /* ignore */ }
  return name;
}

function loadToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY) || null; } catch { return null; }
}

function saveToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* ignore */ }
}

export interface AuthState {
  token: string | null;
  username: string;
  guestName: string;
  isGuest: boolean;
  badges: string[];
  activeBadge: string;
  loading: boolean;
  error: string | null;
}

const initialGuest = loadOrCreateGuestName();
const initialToken = loadToken();

export const authStore = createStore<AuthState>({
  token: initialToken,
  username: initialGuest,
  guestName: initialGuest,
  isGuest: true,
  badges: [],
  activeBadge: '',
  loading: false,
  error: null,
});

export async function refreshAuth(): Promise<AuthState> {
  const token = authStore.get().token;
  if (!token) {
    authStore.set({ isGuest: true, username: authStore.get().guestName, badges: [], activeBadge: '', loading: false, error: null });
    return authStore.get();
  }
  authStore.set({ loading: true, error: null });
  try {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      saveToken(null);
      authStore.set({ token: null, isGuest: true, username: authStore.get().guestName, badges: [], activeBadge: '', loading: false, error: null });
      return authStore.get();
    }
    const data = (await res.json()) as { username?: string; badges?: string[]; activeBadge?: string };
    if (data.username) {
      authStore.set({
        username: data.username,
        isGuest: false,
        badges: Array.isArray(data.badges) ? data.badges : [],
        activeBadge: typeof data.activeBadge === 'string' ? data.activeBadge : '',
        loading: false,
        error: null,
      });
    }
  } catch {
    authStore.set({ loading: false });
  }
  return authStore.get();
}

export async function registerAccount(username: string, password: string): Promise<{ ok: boolean; error?: string }> {
  authStore.set({ loading: true, error: null });
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim(), password }),
    });
    const data = (await res.json()) as { ok?: boolean; token?: string; username?: string; badges?: string[]; activeBadge?: string; error?: string };
    if (!res.ok || !data.token || !data.username) {
      const err = data.error || 'Registration failed.';
      authStore.set({ loading: false, error: err });
      return { ok: false, error: err };
    }
    saveToken(data.token);
    authStore.set({
      token: data.token,
      username: data.username,
      isGuest: false,
      badges: Array.isArray(data.badges) ? data.badges : [],
      activeBadge: typeof data.activeBadge === 'string' ? data.activeBadge : '',
      loading: false,
      error: null,
    });
    return { ok: true };
  } catch {
    const err = 'Unable to reach auth server.';
    authStore.set({ loading: false, error: err });
    return { ok: false, error: err };
  }
}

export async function loginAccount(username: string, password: string): Promise<{ ok: boolean; error?: string }> {
  authStore.set({ loading: true, error: null });
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim(), password }),
    });
    const data = (await res.json()) as { ok?: boolean; token?: string; username?: string; badges?: string[]; activeBadge?: string; error?: string };
    if (!res.ok || !data.token || !data.username) {
      const err = data.error || 'Invalid credentials.';
      authStore.set({ loading: false, error: err });
      return { ok: false, error: err };
    }
    saveToken(data.token);
    authStore.set({
      token: data.token,
      username: data.username,
      isGuest: false,
      badges: Array.isArray(data.badges) ? data.badges : [],
      activeBadge: typeof data.activeBadge === 'string' ? data.activeBadge : '',
      loading: false,
      error: null,
    });
    return { ok: true };
  } catch {
    const err = 'Unable to reach auth server.';
    authStore.set({ loading: false, error: err });
    return { ok: false, error: err };
  }
}

export async function equipBadge(badgeId: string): Promise<{ ok: boolean; error?: string }> {
  const token = authStore.get().token;
  if (!token) return { ok: false, error: 'Not signed in.' };
  try {
    const res = await fetch('/api/auth/badge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ badgeId }),
    });
    const data = (await res.json()) as { ok?: boolean; badges?: string[]; activeBadge?: string; error?: string };
    if (!res.ok || !data.ok) return { ok: false, error: data.error || 'Failed to update badge.' };
    authStore.set({
      badges: Array.isArray(data.badges) ? data.badges : authStore.get().badges,
      activeBadge: typeof data.activeBadge === 'string' ? data.activeBadge : badgeId,
    });
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error.' };
  }
}

export async function logoutAccount(): Promise<void> {
  const token = authStore.get().token;
  if (token) {
    fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  }
  saveToken(null);
  authStore.set({ token: null, isGuest: true, username: authStore.get().guestName, badges: [], activeBadge: '', loading: false, error: null });
}
