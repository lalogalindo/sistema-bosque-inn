import { http } from '../../api/httpClient';
import {
  clearSession,
  markSessionChecked,
  setSession,
  type Role,
  type Session,
} from './auth.store';

type AuthUserResponse = {
  id: string;
  username: string;
  role: Role;
  csrfToken: string;
  expiresAt?: string;
};

function toSession(data: AuthUserResponse): Session {
  return {
    id: data.id,
    username: data.username,
    role: data.role,
    name: data.username,
    csrfToken: data.csrfToken,
    expiresAt: data.expiresAt,
  };
}

export async function signIn(username: string, password: string): Promise<Session> {
  const user = await http.post<AuthUserResponse>(
    '/api/auth/login',
    { username, password },
    { skipAuthRedirect: true }
  );
  const session = toSession(user);
  setSession(session);
  return session;
}

let inFlightMe: Promise<Session | null> | null = null;

export async function fetchCurrentSession(): Promise<Session | null> {
  if (inFlightMe) return inFlightMe;

  inFlightMe = (async () => {
    try {
      const user = await http.get<AuthUserResponse>('/api/auth/me', {
        skipAuthRedirect: true,
      });
      const session = toSession(user);
      setSession(session);
      return session;
    } catch {
      clearSession();
      markSessionChecked();
      return null;
    } finally {
      inFlightMe = null;
    }
  })();

  return inFlightMe;
}

export async function signOut(): Promise<void> {
  try {
    await http.post('/api/auth/logout', undefined, { skipAuthRedirect: true });
  } catch {
    // Always clear client session even if server session was already expired
  } finally {
    clearSession();
  }
}
