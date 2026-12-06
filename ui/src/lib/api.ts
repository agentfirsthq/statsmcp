import { useSyncExternalStore } from 'react';

const KEY = 'statsmcp.key';
const listeners = new Set<() => void>();

export function setKey(key: string | null) {
  if (key) localStorage.setItem(KEY, key);
  else localStorage.removeItem(KEY);
  for (const l of listeners) l();
}

export function useKey() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => localStorage.getItem(KEY),
  );
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api<T>(
  path: string,
  init: RequestInit = {},
  key = localStorage.getItem(KEY),
) {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { authorization: `Bearer ${key ?? ''}`, 'content-type': 'application/json' },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && key === localStorage.getItem(KEY)) setKey(null);
    throw new ApiError(res.status, body?.error ?? 'http_error', body?.message ?? res.statusText);
  }
  return body as T;
}

export const post = <T>(path: string, body: unknown) =>
  api<T>(path, { method: 'POST', body: JSON.stringify(body) });
