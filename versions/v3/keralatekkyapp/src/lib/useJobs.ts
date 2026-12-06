import { useCallback, useEffect, useRef, useState } from 'react';
import type { Payload } from '@/types';
import { getHealth, getJobs, requestRefresh } from '@/lib/api';
import { SAMPLE } from '@/lib/demo';

const CACHE_KEY = 'ktj:jobs:v1';

function readCache(): Payload | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const p = raw ? (JSON.parse(raw) as Payload) : null;
    return p && Array.isArray(p.jobs) ? p : null;
  } catch {
    return null;
  }
}

function writeCache(p: Payload) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(p));
  } catch {
    /* storage full or blocked: the app still works, just without the instant first paint */
  }
}

export interface Sync {
  busy: boolean;
  message: string;
}

export function useJobs() {
  const [payload, setPayload] = useState<Payload | null>(readCache);
  const [loading, setLoading] = useState(true);
  const [sample, setSample] = useState(false);
  const [error, setError] = useState('');
  const [sync, setSync] = useState<Sync>({ busy: false, message: '' });
  const have = useRef(payload !== null);
  const alive = useRef(true);
  const timer = useRef<number>();
  const busy = useRef(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const p = await getJobs(signal);
      if (!alive.current) return;
      have.current = true;
      setPayload(p);
      setSample(false);
      setError('');
      writeCache(p);
    } catch (e) {
      if ((e as Error).name === 'AbortError' || !alive.current) return;
      setError((e as Error).message || 'Could not load jobs');
      if (!have.current) {
        setPayload(SAMPLE);
        setSample(true);
      }
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    const ac = new AbortController();
    void load(ac.signal);
    return () => {
      alive.current = false;
      ac.abort();
      window.clearTimeout(timer.current);
    };
  }, [load]);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setSync({ busy: true, message: 'Checking Technopark, Infopark and Rakuten…' });
    const done = (message: string) => {
      busy.current = false;
      if (alive.current) setSync({ busy: false, message });
    };
    const r = await requestRefresh();
    if (r.state === 'error') return done("Can't reach the server right now.");
    if (r.state === 'throttled') {
      await load();
      return done(`Jobs were refreshed recently. Try again in ${Math.max(1, Math.ceil(r.retryAfter / 60))} min.`);
    }
    const started = Date.now();
    const tick = async () => {
      if (!alive.current) return;
      try {
        const h = await getHealth();
        if (!h.running) {
          await load();
          return done('Jobs are up to date.');
        }
      } catch {
        /* keep polling */
      }
      if (Date.now() - started > 12 * 60_000) return done('Still syncing in the background. Check back soon.');
      timer.current = window.setTimeout(tick, 6000);
    };
    timer.current = window.setTimeout(tick, 4000);
  }, [load]);

  return { payload, loading, sample, error, sync, reload: () => load(), refresh };
}
