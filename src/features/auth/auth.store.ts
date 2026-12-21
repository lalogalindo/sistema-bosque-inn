export type Role = 'ADMIN' | 'STAFF';

export type Session = {
  id: string;
  username: string;
  role: Role;
  name: string;
  csrfToken: string;
  expiresAt?: string;
};

type Listener = () => void;

const SESSION_EXPIRED_EVENT = 'bosque:session-expired';

let currentSession: Session | null = null;
let sessionChecked = false;
const listeners = new Set<Listener>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeSession(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSession(): Session | null {
  return currentSession;
}

export function getCurrentUser(): Session | null {
  return currentSession;
}

export function getCsrfToken(): string | null {
  return currentSession?.csrfToken ?? null;
}

export function isSessionChecked(): boolean {
  return sessionChecked;
}

export function setSession(session: Session): void {
  currentSession = session;
  sessionChecked = true;
  // Remove legacy insecure localStorage key if present
  try {
    localStorage.removeItem('hotel_session_v1');
  } catch {
    // ignore storage errors
  }
  emitChange();
}

export function clearSession(): void {
  currentSession = null;
  sessionChecked = true;
  try {
    localStorage.removeItem('hotel_session_v1');
  } catch {
    // ignore storage errors
  }
  emitChange();
}

export function markSessionChecked(): void {
  sessionChecked = true;
  emitChange();
}

export function notifySessionExpired(reason?: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(SESSION_EXPIRED_EVENT, {
        detail: { reason: reason || 'Tu sesión expiró. Inicia sesión nuevamente.' },
      })
    );
  }
}

export function onSessionExpired(handler: (reason: string) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const wrapped = (ev: Event) => {
    const custom = ev as CustomEvent<{ reason?: string }>;
    handler(custom.detail?.reason || 'Tu sesión expiró.');
  };
  window.addEventListener(SESSION_EXPIRED_EVENT, wrapped);
  return () => window.removeEventListener(SESSION_EXPIRED_EVENT, wrapped);
}
