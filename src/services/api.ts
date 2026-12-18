/**
 * ElectraChain Backend API Client
 * Keeps server-verified Authorization Bearer token strictly in memory (never localStorage/sessionStorage).
 */

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export async function apiRequest<T = any>(
  path: string,
  options: {
    method?: string;
    body?: any;
    isFormData?: boolean;
  } = {}
): Promise<{ ok: boolean; status: number; data: T }> {
  const headers: Record<string, string> = {};
  if (inMemoryAuthToken) {
    headers['Authorization'] = `Bearer ${inMemoryAuthToken}`;
  }
  if (!options.isFormData && options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.isFormData
      ? options.body
      : options.body !== undefined
        ? JSON.stringify(options.body)
        : undefined
  });

  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}

export async function fetchAuthorizedBlobUrl(path: string): Promise<string | null> {
  const headers: Record<string, string> = {};
  if (inMemoryAuthToken) {
    headers['Authorization'] = `Bearer ${inMemoryAuthToken}`;
  }
  const res = await fetch(path, { headers });
  if (!res.ok) return null;
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
