let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  cooldownSeconds?: number;

  constructor(message: string, status: number, code?: string, cooldownSeconds?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.cooldownSeconds = cooldownSeconds;
  }
}

export async function apiRequest<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    isFormData?: boolean;
  } = {}
): Promise<T> {
  const { method = 'GET', body, isFormData = false } = options;
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };

  if (memoryToken) {
    headers['Authorization'] = `Bearer ${memoryToken}`;
  }
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method,
    headers,
    credentials: 'include',
    body: isFormData ? (body as BodyInit) : body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error || `Request failed (${res.status})`,
      res.status,
      data.code,
      data.cooldownSeconds
    );
  }
  return data as T;
}

export async function uploadFile(
  file: File,
  scope: 'chat' | 'status' | 'avatar' | 'wallpaper' = 'chat',
  scopeId = ''
): Promise<{ url: string; name: string; mime: string; size: number }> {
  const form = new FormData();
  form.append('file', file);
  form.append('scope', scope);
  if (scopeId) form.append('scopeId', scopeId);

  const endpoint = scope === 'avatar' ? '/api/profile/avatar' : '/api/upload';
  return apiRequest(endpoint, {
    method: 'POST',
    body: form,
    isFormData: true,
  });
}
