import type { ApiError } from '@fleet/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

export class RequestError extends Error {
  constructor(readonly status: number, readonly code: string, readonly requestId?: string) { super(code); }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET', signal: options.signal, credentials: 'same-origin',
      headers: options.body === undefined ? undefined : { 'content-type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new RequestError(0, 'network');
  }
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as ApiError | null;
    // Avisa a aplicação que a sessão acabou; ela volta para a tela de login.
    if (response.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event('fleet:signed-out'));
    throw new RequestError(response.status, problem?.error?.code ?? 'network', problem?.error?.requestId);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export interface Loaded<T> { data?: T; error?: RequestError; reload: () => Promise<void> }

export function useApi<T>(path: string): Loaded<T> {
  const [state, setState] = useState<{ path: string; data?: T; error?: RequestError }>({ path });
  const latest = useRef(0);
  const load = useCallback(async (signal?: AbortSignal) => {
    const ticket = ++latest.current;
    try {
      const data = await api<T>(path, { signal });
      if (ticket === latest.current) setState({ path, data });
    } catch (error) {
      if (ticket === latest.current && error instanceof RequestError) setState({ path, error });
    }
  }, [path]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  const reload = useCallback(() => load(), [load]);
  return state.path === path ? { data: state.data, error: state.error, reload } : { reload };
}
