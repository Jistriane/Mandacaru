import { useEffect, useMemo, useState } from 'react';
import { getTokenDecimals } from './contracts';
import { supportedDecimals } from '../types/contracts';

type Metadata =
  | { token: string; status: 'loading' }
  | { token: string; status: 'error'; error: string }
  | { token: string; status: 'ready'; decimals: number };

export function useTokenDecimals(token: string, enabled = true) {
  const [attempt, setAttempt] = useState(0);
  const request = useMemo(() => ({ token, enabled, attempt }), [token, enabled, attempt]);
  const [result, setResult] = useState<{ request: typeof request; metadata: Metadata } | null>(null);

  useEffect(() => {
    let active = true;
    if (enabled) {
      getTokenDecimals(token).then((decimals) => {
        if (!supportedDecimals(decimals)) throw new Error('Decimais do token não suportados');
        if (active) setResult({ request, metadata: { token, status: 'ready', decimals } });
      }).catch((error: unknown) => {
        if (active) setResult({ request, metadata: { token, status: 'error', error: error instanceof Error ? error.message : String(error) } });
      });
    }
    return () => { active = false; };
  }, [token, enabled, request]);

  const current: Metadata = enabled && result?.request === request ? result.metadata : { token, status: 'loading' };
  return {
    metadata: current,
    retry: () => setAttempt((n) => n + 1),
    fail: (error: string) => setResult({ request, metadata: { token, status: 'error', error } }),
  };
}
