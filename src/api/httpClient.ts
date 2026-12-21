import { clearSession, getCsrfToken, notifySessionExpired } from '../features/auth/auth.store';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type RequestOptions = {
  signal?: AbortSignal;
  idempotencyKey?: string;
  skipAuthRedirect?: boolean;
};

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function resolveApiBaseUrl(): string {
  const useMock = String(import.meta.env.VITE_USE_MOCK_API ?? 'false').toLowerCase() === 'true';
  if (useMock) {
    throw new Error('Modo mock deshabilitado. Configura VITE_USE_MOCK_API=false y VITE_API_BASE_URL.');
  }

  const rawBase = (import.meta.env.VITE_API_BASE_URL ?? '').trim();
  if (!rawBase || rawBase === 'mock') {
    throw new Error('VITE_API_BASE_URL no está configurado.');
  }

  return rawBase.replace(/\/+$/, '');
}

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)bosque_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

async function request<T>(
  method: HttpMethod,
  path: string,
  body?: unknown,
  options?: RequestOptions
): Promise<T> {
  const baseUrl = resolveApiBaseUrl();
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const isMutating = method !== 'GET';
  if (isMutating) {
    const csrfToken = getCsrfToken() ?? readCsrfCookie();
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }
  }

  if (options?.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const res = await fetch(url, {
    method,
    headers,
    credentials: 'include',
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: options?.signal,
  });

  if (!res.ok) {
    let msg = `Error HTTP ${res.status}`;
    let code: string | undefined;
    let details: unknown;

    try {
      const data = await res.json();
      if (data && typeof data === 'object') {
        if (typeof data.message === 'string' && data.message.trim()) {
          msg = data.message;
        }
        if (typeof data.code === 'string') {
          code = data.code;
        }
        details = data.details;
      }
    } catch {
      // Non-JSON error response
    }

    if (
      res.status === 401 &&
      !options?.skipAuthRedirect &&
      !path.startsWith('/api/auth/login')
    ) {
      clearSession();
      notifySessionExpired(msg);
    }

    throw new ApiError(msg, res.status, code, details);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export function createIdempotencyKey(prefix = 'op'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const http = {
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('POST', path, body, options),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('PATCH', path, body, options),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('PUT', path, body, options),
  del: <T>(path: string, options?: RequestOptions) =>
    request<T>('DELETE', path, undefined, options),
};
