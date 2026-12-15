import type {
  AdminOverviewResponse,
  AuthSessionResponse,
  AuthStatusResponse,
  AuthUser,
  EmailDispatchResult,
  ProvisionedCredentials,
  UserAccountStatus,
  UserRole,
} from '../types/aegis';

// Keep fallback Bearer token strictly in memory (never localStorage or sessionStorage).
// Primary persistence across page reloads uses the server's HttpOnly; Secure; SameSite=None; Partitioned cookie.
let memorySessionToken: string | null = null;

export function setMemorySessionToken(token: string | null) {
  memorySessionToken = token;
}

export function clearMemorySessionToken() {
  memorySessionToken = null;
}

export const SESSION_EXPIRED_EVENT = 'aegis-session-expired';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit & { suppressAuthExpiredEvent?: boolean } = {}
): Promise<T> {
  const { suppressAuthExpiredEvent, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');

  if (fetchOptions.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (memorySessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }

  const response = await fetch(url, {
    ...fetchOptions,
    headers,
    credentials: 'include',
  });

  let payload: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errMsg =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof (payload as { error: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Request failed (${response.status})`;

    if (response.status === 401 && !suppressAuthExpiredEvent) {
      clearMemorySessionToken();
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
    }
    throw new ApiError(errMsg, response.status);
  }

  return payload as T;
}

// =========================================================================
// Auth Endpoints
// =========================================================================

export async function getAuthStatus(): Promise<AuthStatusResponse> {
  return apiFetch<AuthStatusResponse>('/api/auth/status', {
    method: 'GET',
    suppressAuthExpiredEvent: true,
  });
}

export async function bootstrapMasterAdmin(input: {
  fullName: string;
  email: string;
  username: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const res = await apiFetch<AuthSessionResponse>('/api/auth/bootstrap-admin', {
    method: 'POST',
    body: JSON.stringify(input),
    suppressAuthExpiredEvent: true,
  });
  setMemorySessionToken(res.token);
  return res;
}

export async function loginWithCredentials(input: {
  username: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const res = await apiFetch<AuthSessionResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
    suppressAuthExpiredEvent: true,
  });
  setMemorySessionToken(res.token);
  return res;
}

export async function logoutSession(): Promise<void> {
  try {
    await apiFetch<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
      suppressAuthExpiredEvent: true,
    });
  } finally {
    clearMemorySessionToken();
  }
}

export async function submitAccessRequest(input: {
  fullName: string;
  email: string;
  desiredUsername: string;
  organizationRole: string;
  reason: string;
}): Promise<{ ok: boolean; requestId: string; message: string }> {
  return apiFetch<{ ok: boolean; requestId: string; message: string }>(
    '/api/auth/request-access',
    {
      method: 'POST',
      body: JSON.stringify(input),
      suppressAuthExpiredEvent: true,
    }
  );
}

// =========================================================================
// Master Admin Control Panel Endpoints
// =========================================================================

export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  return apiFetch<AdminOverviewResponse>('/api/admin/overview', {
    method: 'GET',
  });
}

export async function approveAccessRequest(
  requestId: string,
  input: {
    username?: string;
    role: UserRole;
    password?: string;
    generatePassword?: boolean;
  }
): Promise<{ user: AuthUser; provisionedCredentials: ProvisionedCredentials }> {
  return apiFetch<{ user: AuthUser; provisionedCredentials: ProvisionedCredentials }>(
    `/api/admin/requests/${encodeURIComponent(requestId)}/approve`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
}

export async function rejectAccessRequest(requestId: string): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>(
    `/api/admin/requests/${encodeURIComponent(requestId)}/reject`,
    {
      method: 'POST',
    }
  );
}

export async function createProvisionedUser(input: {
  fullName: string;
  email: string;
  username: string;
  organizationRole: string;
  role: UserRole;
  password?: string;
  generatePassword?: boolean;
}): Promise<{ user: AuthUser; provisionedCredentials: ProvisionedCredentials }> {
  return apiFetch<{ user: AuthUser; provisionedCredentials: ProvisionedCredentials }>(
    '/api/admin/users',
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
}

export async function updateUserStatus(
  userId: string,
  status: UserAccountStatus
): Promise<{ user: AuthUser }> {
  return apiFetch<{ user: AuthUser }>(
    `/api/admin/users/${encodeURIComponent(userId)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }
  );
}

export async function resetUserPassword(
  userId: string,
  input: { password?: string; generatePassword?: boolean }
): Promise<{ user: AuthUser; provisionedCredentials: ProvisionedCredentials }> {
  return apiFetch<{ user: AuthUser; provisionedCredentials: ProvisionedCredentials }>(
    `/api/admin/users/${encodeURIComponent(userId)}/reset-password`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
}

export async function sendTestAdminAlert(): Promise<EmailDispatchResult> {
  return apiFetch<EmailDispatchResult>('/api/admin/email/test', {
    method: 'POST',
  });
}

export async function emailProvisionedCredentials(
  creds: ProvisionedCredentials
): Promise<EmailDispatchResult> {
  return apiFetch<EmailDispatchResult>('/api/admin/email/send-credentials', {
    method: 'POST',
    body: JSON.stringify(creds),
  });
}
