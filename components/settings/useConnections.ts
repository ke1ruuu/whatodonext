'use client';

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import type { ActionResult, ConnectionSnapshot } from '@/lib/connections/types';
import { createConnectionPoller } from '@/lib/connections/polling';

export function useConnections() {
  const [data, setData] = useState<ConnectionSnapshot | null>(null);
  const [error, setError] = useState('');
  const poller = useMemo(() => createConnectionPoller(async signal => {
    try {
      const response = await fetch('/api/connections', { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Could not load connections.');
      if (!signal.aborted) { setData(body); setError(''); }
    } catch (failure) {
      if (!signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not load connections.');
    }
  }), []);
  const refresh = useCallback(() => poller.refresh(), [poller]);
  useEffect(() => {
    const initial = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 5_000);
    return () => { clearTimeout(initial); clearInterval(timer); poller.cancel(); };
  }, [refresh, poller]);
  return { data, error, refresh };
}

export function useConnectionAction(refresh: () => Promise<void>) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  function run<T>(action: () => Promise<ActionResult<T>>, success?: (data: T) => void, message = '') {
    setError(''); setNotice('');
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) { setError(result.error); return; }
        success?.(result.data);
        setNotice(message);
        await refresh();
      } catch { setError('The request could not finish. Your input is still here; try again.'); }
    });
  }
  return { pending, error, notice, run };
}
