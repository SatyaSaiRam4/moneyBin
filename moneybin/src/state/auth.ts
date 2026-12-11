import {
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  isSupabaseConfigured,
} from '../config';

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  expires_at: number; // epoch seconds
  email: string | null;
}

export class AuthError extends Error {}

async function call(path: string, body: unknown): Promise<any> {
  if (!isSupabaseConfigured()) {
    throw new AuthError(
      'Sign-in is not configured yet. Use "Explore demo" for now.',
    );
  }
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthError(
      'You appear to be offline. Check your connection and try again.',
    );
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new AuthError(
      json.error_description ||
        json.msg ||
        json.message ||
        json.error ||
        'Could not sign in',
    );
  }
  return json;
}

function toSession(json: any): AuthSession {
  return {
    access_token: json.access_token,
    refresh_token: json.refresh_token,
    expires_at:
      json.expires_at ??
      Math.floor(Date.now() / 1000) + (json.expires_in ?? 3600),
    email: json.user?.email ?? null,
  };
}

export async function signInWithPassword(
  email: string,
  password: string,
): Promise<AuthSession> {
  return toSession(
    await call('token?grant_type=password', { email, password }),
  );
}

/** Returns a session, or null when the project requires email confirmation first. */
export async function signUp(
  email: string,
  password: string,
): Promise<AuthSession | null> {
  const json = await call('signup', { email, password });
  return json.access_token ? toSession(json) : null;
}

export async function refreshSession(
  refresh_token: string,
): Promise<AuthSession> {
  return toSession(
    await call('token?grant_type=refresh_token', { refresh_token }),
  );
}
