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
    if (response.status === 401 && !['/auth/login', '/activate'].includes(path)) window.dispatchEvent(new Event('fleet:signed-out'));
    throw new RequestError(response.status, problem?.error?.code ?? 'network', problem?.error?.requestId);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export interface Loaded<T> { data?: T; error?: RequestError; reload: () => Promise<void> }

/** everyMs: consulta de novo de tempos em tempos, só com a tela visível. */
export function useApi<T>(path: string, everyMs?: number): Loaded<T> {
  const [state, setState] = useState<{ path: string; data?: T; error?: RequestError }>({ path });
  const latest = useRef(0);
  const load = useCallback(async (signal?: AbortSignal) => {
    const ticket = ++latest.current;
    try {
      const data = await api<T>(path, { signal });
      if (ticket === latest.current) setState({ path, data });
    } catch (error) {
      // Falha numa atualização de fundo não apaga o que já está na tela.
      if (ticket === latest.current && error instanceof RequestError) setState((old) => (old.path === path && old.data !== undefined && error.status === 0 ? old : { path, error }));
    }
  }, [path]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  useEffect(() => {
    if (!everyMs) return;
    const timer = setInterval(() => { if (!document.hidden) void load(); }, everyMs);
    return () => clearInterval(timer);
  }, [everyMs, load]);
  const reload = useCallback(() => load(), [load]);
  return state.path === path ? { data: state.data, error: state.error, reload } : { reload };
}
