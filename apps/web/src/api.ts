export class RequestError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(`Request failed: ${status} ${code}`);
  }
}

export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const content = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) throw new RequestError(response.status, String(content?.error ?? "unknown"));
  return content as T;
}

export interface BrowserSession {
  user: { id: string; name: string; email: string };
}
