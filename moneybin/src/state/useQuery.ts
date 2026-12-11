import { useCallback, useEffect, useRef, useState } from 'react';
import type { Api } from '../api/Api';
import { useIsFocused } from '../navigation/focus';
import { useData } from './DataContext';
import { useApi } from './SessionContext';
import { useToast } from './ToastContext';
import { ApiError } from '../api/client';

export interface QueryState<T> {
  data: T | undefined;
  error: Error | null;
  loading: boolean;
  refreshing: boolean;
  /** Pull-to-refresh style refetch. */
  refetch: () => void;
  /** Full reload (shows loading state) — used by "Try again". */
  reload: () => void;
}

/**
 * Tiny query hook: runs `fn(api)` on mount / dep change, refetches silently
 * when data is invalidated by a mutation and whenever its screen regains focus.
 */
export function useQuery<T>(
  fn: (api: Api) => Promise<T>,
  deps: unknown[],
): QueryState<T> {
  const api = useApi();
  const { version } = useData();
  const focused = useIsFocused();
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const reqId = useRef(0);
  const hasData = useRef(false);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const run = useCallback(
    async (mode: 'load' | 'refresh' | 'silent') => {
      const id = ++reqId.current;
      if (mode === 'load') {
        setLoading(true);
        setError(null);
      } else if (mode === 'refresh') {
        setRefreshing(true);
      }
      try {
        const res = await fnRef.current(api);
        if (id === reqId.current) {
          setData(res);
          hasData.current = true;
          setError(null);
        }
      } catch (e) {
        if (id === reqId.current) {
          // keep stale data on silent failures; surface error otherwise
          if (mode !== 'silent' || !hasData.current) {
            setError(e as Error);
          }
        }
      } finally {
        if (id === reqId.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, ...deps],
  );

  // initial + dependency changes
  useEffect(() => {
    run(hasData.current ? 'silent' : 'load');
  }, [run]);

  // invalidation (only when visible; hidden screens refetch on focus)
  const lastVersion = useRef(version);
  useEffect(() => {
    if (version !== lastVersion.current && focused) {
      lastVersion.current = version;
      run('silent');
    }
  }, [version, focused, run]);

  // refetch on focus regain
  const wasFocused = useRef(focused);
  useEffect(() => {
    if (focused && !wasFocused.current) {
      lastVersion.current = version;
      run('silent');
    }
    wasFocused.current = focused;
  }, [focused, run, version]);

  return {
    data,
    error,
    loading: loading && !hasData.current,
    refreshing,
    refetch: () => run('refresh'),
    reload: () => run('load'),
  };
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    return e.message;
  }
  if (e instanceof Error) {
    return e.message;
  }
  return 'Something went wrong';
}

/** Run a mutation, invalidate queries, and toast on error. Resolves to the result or undefined on failure. */
export function useMutate() {
  const api = useApi();
  const { invalidate } = useData();
  const { show } = useToast();
  return useCallback(
    async <R>(
      fn: (api: Api) => Promise<R>,
      opts: { success?: string; silentError?: boolean } = {},
    ) => {
      try {
        const r = await fn(api);
        invalidate();
        if (opts.success) {
          show({ message: opts.success });
        }
        return r;
      } catch (e) {
        if (!opts.silentError) {
          show({ message: errorMessage(e), tone: 'error' });
        }
        return undefined;
      }
    },
    [api, invalidate, show],
  );
}
