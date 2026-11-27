import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/api/client';

type AsyncState<T> =
  | { status: 'loading'; data?: T }
  | { status: 'success'; data: T }
  | { status: 'error'; error: string; data?: T };

/** Charge une donnée et expose loading / success / error + une fonction pour recharger. */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading' });
  const requestId = useRef(0);

  const run = useCallback(async () => {
    const id = ++requestId.current;
    setState((prev) => ({ status: 'loading', data: prev.data }));
    try {
      const data = await load();
      if (id === requestId.current) setState({ status: 'success', data });
    } catch (error) {
      if (id === requestId.current) setState((prev) => ({ status: 'error', error: errorMessage(error), data: prev.data }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    void run();
  }, [run]);

  return { state, reload: run };
}
