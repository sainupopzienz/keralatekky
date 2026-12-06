import type { Payload } from '@/types';

/** Same-origin by default (nginx proxies /api). Set VITE_API_URL when the API lives elsewhere. */
const BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '');

async function call<T>(path: string, init?: RequestInit): Promise<{ status: number; data: T }> {
  const res = await fetch(BASE + path, { ...init, headers: { Accept: 'application/json', ...init?.headers } });
  let data = {} as T;
  try {
    data = (await res.json()) as T;
  } catch {
    /* empty body */
  }
  return { status: res.status, data };
}

export async function getJobs(signal?: AbortSignal): Promise<Payload> {
  // 'no-cache' = always revalidate with the ETag, so a finished sync is never hidden behind a stale copy
  const res = await fetch(BASE + '/api/jobs', { signal, cache: 'no-cache', headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Server answered ${res.status}`);
  const data = (await res.json()) as Payload;
  if (!data || !Array.isArray(data.jobs)) throw new Error('Unexpected response');
  return data;
}

export interface Health {
  running: boolean;
  cooldown: number;
  updated: string;
}

export async function getHealth(): Promise<Health> {
  const { data } = await call<Health>('/api/health');
  return data;
}

export type RefreshResult = { state: 'started' } | { state: 'throttled'; retryAfter: number } | { state: 'error' };

export async function requestRefresh(): Promise<RefreshResult> {
  try {
    const { status, data } = await call<{ retry_after?: number }>('/api/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (status === 202) return { state: 'started' };
    if (status === 429) return { state: 'throttled', retryAfter: data.retry_after ?? 1800 };
  } catch {
    /* network error */
  }
  return { state: 'error' };
}
