import { CLIENT_ID } from '../lib/windowId';
import { useUi } from '../stores/ui';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: 'include',
    headers: {
      'x-client-id': CLIENT_ID,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    // The game is open in another window: this one is locked until the player takes over
    if (res.status === 409 && data.code === 'other_window') useUi.getState().setOtherWindow(true);
    throw new ApiError(res.status, String(data.error ?? 'Erreur réseau'), data);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  patch: <T>(path: string, body: unknown = {}) => request<T>('PATCH', path, body),
  delete: <T>(path: string, body?: unknown) => request<T>('DELETE', path, body),
};

/** One key per user intent: double clicks and retries reuse it and are deduplicated server side. */
export const newIdempotencyKey = () => crypto.randomUUID();
