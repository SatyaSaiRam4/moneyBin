/**
 * MoneyTrack authentication client (backend-owned auth, see
 * Backend/API_CONTRACT.md → "Authentication (v1)").
 *
 * - `createAuthClient` wraps every /v1/auth endpoint. Auth calls use a long
 *   timeout because the Render free tier can take ~50 s to wake up.
 * - `SessionManager` owns the TokenPair in memory: it hands out access tokens,
 *   refreshes them proactively shortly before expiry and on 401, and makes
 *   sure only one refresh is ever in flight (refresh tokens rotate, so two
 *   concurrent refreshes would revoke the whole token family).
 */
import { ApiError, HttpClient, type ClientDeps } from '../api/client';

export type AuthProvider = 'password' | 'google' | 'phone';

export interface AuthUser {
  id: string;
  /** Primary email; null for a profile that signs in with a mobile number only. */
  email: string | null;
  name: string | null;
  email_verified: boolean;
  providers: AuthProvider[];
  avatar_url: string | null;
  /** Primary verified mobile number (E.164), if any. */
  phone?: string | null;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: 'bearer';
  expires_in: number;
  user: AuthUser;
  new_profile?: boolean;
}

export interface AuthConfig {
  google_web_client_id: string | null;
  email_enabled: boolean;
  password_min_length: number;
  /** False until an SMS provider is set up on the server: hide phone sign-in. */
  phone_enabled?: boolean;
  phone_default_country?: string;
}

// ---------------- Phase 1B: sign-in ways, phone codes, recent auth ----------------
export type IdentityProvider = 'google' | 'email' | 'phone';

export interface Identity {
  id: string;
  provider: IdentityProvider;
  display: string;
  email: string | null;
  phone: string | null;
  verified: boolean;
  verified_at: string | null;
  is_primary: boolean;
  added_at: string;
  last_used_at: string | null;
  can_remove: boolean;
  /** The profile's first verified way to sign in: shown as "Primary" (others: "Linked"). */
  is_first?: boolean;
}

export interface IdentityList {
  items: Identity[];
  has_password: boolean;
  phone_enabled: boolean;
}

export interface PhoneCodeSent {
  status: 'sent';
  phone: string;
  phone_masked: string;
}

export interface CodeSent {
  status: 'sent';
  channel: 'email' | 'sms';
  hint: string;
}

/** details of 403 `second_factor_required` from /phone/verify. */
export interface SecondFactorDetails {
  challenge: string;
  methods: Array<'password' | 'email_code' | 'google'>;
  email_hint: string | null;
  recovery_available_at: string | null;
  cooling_off_days: number;
}

/** ONE way to prove it's you: password, a code we sent, or a linked Google account. */
export type ProofInput =
  | { password: string }
  | { code: string; identity_id?: string }
  | { google_id_token: string };

export interface ReauthResult {
  access_token: string;
  token_type: 'bearer';
  expires_in: number;
  recent_auth_expires_in: number;
}

/** Light client-side shape check / tidy-up of a mobile number before sending (server normalises). */
export function cleanPhone(raw: string): string {
  return raw.replace(/[^\d+]/g, '');
}

export function isLikelyPhone(raw: string): boolean {
  const d = raw.replace(/\D/g, '');
  if (raw.trim().startsWith('+')) {
    return d.length >= 8 && d.length <= 15;
  }
  return d.length === 10 || (d.length === 11 && d.startsWith('0')) || (d.length === 12 && d.startsWith('91'));
}

export function secondFactorOf(e: unknown): SecondFactorDetails | null {
  if (
    e instanceof ApiError &&
    e.code === 'second_factor_required' &&
    e.details &&
    typeof (e.details as SecondFactorDetails).challenge === 'string'
  ) {
    return e.details as SecondFactorDetails;
  }
  return null;
}

/** What we persist in the secure store. */
export interface AuthTokens {
  access_token: string;
  refresh_token: string;
  /** Epoch milliseconds when the access token expires. */
  expires_at: number;
  user: AuthUser;
}

export type CodePurpose = 'verify_email' | 'reset_password';

/** Auth calls may hit a sleeping Render instance; give them a full minute. */
export const AUTH_TIMEOUT_MS = 60000;
/** Show the "waking up the server" hint after this long. */
export const SLOW_HINT_MS = 5000;
/** Refresh this long before the access token actually expires. */
export const REFRESH_SKEW_MS = 60000;
export const PASSWORD_MIN = 8;
export const RESEND_COOLDOWN_S = 60;

export function toTokens(
  pair: TokenPair,
  now: number = Date.now(),
): AuthTokens {
  return {
    access_token: pair.access_token,
    refresh_token: pair.refresh_token,
    expires_at: now + (pair.expires_in ?? 900) * 1000,
    user: pair.user,
  };
}

/** Shape check for whatever comes out of storage (drops legacy Supabase sessions). */
export function isAuthTokens(v: unknown): v is AuthTokens {
  const o = v as AuthTokens | null;
  return (
    !!o &&
    typeof o.access_token === 'string' &&
    typeof o.refresh_token === 'string' &&
    typeof o.expires_at === 'number' &&
    !!o.user &&
    typeof o.user.id === 'string' &&
    (typeof o.user.email === 'string' || o.user.email === null)
  );
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export type AuthClient = ReturnType<typeof createAuthClient>;

/**
 * Public endpoints go through a token-less client so that a refresh can never
 * wait on itself; only /me, /password/change use the bearer client.
 */
export function createAuthClient(
  deps: Partial<
    Pick<
      ClientDeps,
      | 'baseUrl'
      | 'fetchImpl'
      | 'getToken'
      | 'onUnauthorized'
      | 'onReauthRequired'
      | 'getInstallId'
    >
  > = {},
) {
  const http = new HttpClient({
    baseUrl: deps.baseUrl,
    fetchImpl: deps.fetchImpl,
    getToken: () => null,
    getInstallId: deps.getInstallId,
  });
  const authed = new HttpClient({
    baseUrl: deps.baseUrl,
    fetchImpl: deps.fetchImpl,
    getToken: deps.getToken ?? (() => null),
    onUnauthorized: deps.onUnauthorized,
    onReauthRequired: deps.onReauthRequired,
    getInstallId: deps.getInstallId,
  });
  /** The re-check itself must never trigger another re-check. */
  const authedNoReauth = new HttpClient({
    baseUrl: deps.baseUrl,
    fetchImpl: deps.fetchImpl,
    getToken: deps.getToken ?? (() => null),
    onUnauthorized: deps.onUnauthorized,
    getInstallId: deps.getInstallId,
  });
  const authedCall = <T>(
    path: string,
    method: 'GET' | 'POST' | 'DELETE' = 'GET',
    body?: unknown,
  ) =>
    authed.request<T>(`/v1/auth${path}`, {
      method,
      body,
      timeoutMs: AUTH_TIMEOUT_MS,
      retries: method === 'GET' ? 1 : 0,
    });
  const post = <T>(path: string, body: unknown) =>
    http.request<T>(`/v1/auth${path}`, {
      method: 'POST',
      body,
      timeoutMs: AUTH_TIMEOUT_MS,
      retries: 0,
    });
  return {
    config: () =>
      http.request<AuthConfig>('/v1/auth/config', {
        timeoutMs: AUTH_TIMEOUT_MS,
        retries: 1,
      }),
    signup: (email: string, password: string, name?: string) =>
      post<{ status: 'verification_sent'; email: string }>('/signup', {
        email: normalizeEmail(email),
        password,
        ...(name && name.trim() ? { name: name.trim() } : {}),
      }),
    verifyEmail: (email: string, code: string) =>
      post<TokenPair>('/verify-email', { email: normalizeEmail(email), code }),
    resendCode: (email: string, purpose: CodePurpose) =>
      post<{ status: 'sent' }>('/resend-code', {
        email: normalizeEmail(email),
        purpose,
      }),
    login: (email: string, password: string) =>
      post<TokenPair>('/login', { email: normalizeEmail(email), password }),
    google: (idToken: string) =>
      post<TokenPair>('/google', { id_token: idToken }),
    forgotPassword: (email: string) =>
      post<{ status: 'sent' }>('/password/forgot', {
        email: normalizeEmail(email),
      }),
    resetPassword: (email: string, code: string, newPassword: string) =>
      post<TokenPair>('/password/reset', {
        email: normalizeEmail(email),
        code,
        new_password: newPassword,
      }),
    refresh: (refreshToken: string) =>
      post<TokenPair>('/refresh', { refresh_token: refreshToken }),
    logout: (refreshToken: string) =>
      http.request<{ status: 'ok' }>('/v1/auth/logout', {
        method: 'POST',
        body: { refresh_token: refreshToken },
        timeoutMs: 10000,
        retries: 0,
      }),
    me: () =>
      authed.request<AuthUser>('/v1/auth/me', { timeoutMs: AUTH_TIMEOUT_MS }),
    updateMe: (patch: { name: string }) =>
      authed.request<AuthUser>('/v1/auth/me', {
        method: 'PATCH',
        body: patch,
        timeoutMs: AUTH_TIMEOUT_MS,
      }),
    changePassword: (currentPassword: string, newPassword: string) =>
      authed.request<{ status: 'ok' }>('/v1/auth/password/change', {
        method: 'POST',
        body: { current_password: currentPassword, new_password: newPassword },
        timeoutMs: AUTH_TIMEOUT_MS,
      }),

    // ---- mobile number sign-in ----
    phoneStart: (phone: string) =>
      post<PhoneCodeSent>('/phone/start', { phone: cleanPhone(phone) }),
    /** Throws ApiError `second_factor_required` (see secondFactorOf) for a profile with other sign-in ways. */
    phoneVerify: (phone: string, code: string) =>
      post<TokenPair>('/phone/verify', { phone: cleanPhone(phone), code }),
    phoneSecondFactorSendCode: (challenge: string) =>
      post<CodeSent>('/phone/second-factor/send-code', { challenge }),
    phoneSecondFactor: (challenge: string, proof: ProofInput) =>
      post<TokenPair>('/phone/second-factor', { challenge, ...proof }),
    phoneRecovery: (challenge: string) =>
      post<{ status: 'recovery_pending'; available_at: string }>(
        '/phone/recovery',
        { challenge },
      ),

    // ---- recent auth ("Confirm it's you") ----
    reauthSendCode: (identityId?: string) =>
      authedNoReauth.request<CodeSent>('/v1/auth/reauth/send-code', {
        method: 'POST',
        body: identityId ? { identity_id: identityId } : {},
        timeoutMs: AUTH_TIMEOUT_MS,
        retries: 0,
      }),
    reauth: (proof: ProofInput) =>
      authedNoReauth.request<ReauthResult>('/v1/auth/reauth', {
        method: 'POST',
        body: proof,
        timeoutMs: AUTH_TIMEOUT_MS,
        retries: 0,
      }),

    // ---- your sign-in ways ----
    identities: () => authedCall<IdentityList>('/identities'),
    linkGoogle: (idToken: string) =>
      authedCall<IdentityList>('/identities/google', 'POST', {
        id_token: idToken,
      }),
    linkEmailStart: (email: string) =>
      authedCall<CodeSent>('/identities/email/start', 'POST', {
        email: normalizeEmail(email),
      }),
    linkEmailVerify: (email: string, code: string) =>
      authedCall<IdentityList>('/identities/email/verify', 'POST', {
        email: normalizeEmail(email),
        code,
      }),
    linkPhoneStart: (phone: string) =>
      authedCall<PhoneCodeSent>('/identities/phone/start', 'POST', {
        phone: cleanPhone(phone),
      }),
    linkPhoneVerify: (phone: string, code: string) =>
      authedCall<IdentityList>('/identities/phone/verify', 'POST', {
        phone: cleanPhone(phone),
        code,
      }),
    makePrimary: (id: string) =>
      authedCall<IdentityList>(`/identities/${id}/primary`, 'POST'),
    unlinkIdentity: (id: string) =>
      authedCall<IdentityList>(`/identities/${id}`, 'DELETE'),
  };
}

/** A refresh failure that means the session is gone for good (vs. offline). */
export function isDefinitiveAuthFailure(e: unknown): boolean {
  return (
    e instanceof ApiError &&
    (e.status === 400 || e.status === 401 || e.status === 403)
  );
}

/** Calm, human copy for auth errors. */
export function authErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    switch (e.code) {
      case 'network':
        return "You're offline. Check your connection and try again.";
      case 'timeout':
        return 'The server took too long to answer. Please try again in a moment.';
      case 'invalid_credentials':
        return "That email and password don't match.";
      case 'email_taken':
        return 'An account with this email already exists. Sign in instead.';
      case 'email_not_verified':
        return 'Please verify your email first. We sent you a new code.';
      case 'invalid_code':
        return "That code isn't right or has expired. Check the latest email, or send a new code.";
      case 'rate_limited':
        return e.message && !/^Request failed/.test(e.message)
          ? e.message
          : 'Too many attempts. Please wait a minute and try again.';
      case 'email_send_failed':
        return "We couldn't send the email just now. Please try again shortly.";
      case 'phone_not_configured':
        return 'Sign-in with a mobile number is not ready yet. Please use Google or email.';
      case 'sms_send_failed':
        return "We couldn't send the text message just now. Please try again shortly.";
      case 'invalid_phone':
        return e.message || 'Please check the mobile number.';
      case 'identity_in_use':
        return 'This is already used by another MoneyTrack account. Sign in to that account instead, or use a different one.';
      case 'last_identity':
        return 'This is your only way to sign in. Add another way first, then remove this one.';
      case 'reauth_required':
        return "Please confirm it's you to do this.";
      case 'challenge_expired':
        return 'This step took too long. Please start again.';
      case 'server':
        return 'The server had a problem. Please try again.';
      default:
        return e.message || 'Something went wrong. Please try again.';
    }
  }
  if (e instanceof Error && e.message) {
    return e.message;
  }
  return 'Something went wrong. Please try again.';
}

export type SessionChangeReason = 'refreshed' | 'expired';

/**
 * Holds the live tokens and refreshes them. React state mirrors it through
 * `onChange`; the API client reads through `getAccessToken` / `refresh`.
 */
export class SessionManager {
  private tokens: AuthTokens | null = null;
  private inflight: Promise<boolean> | null = null;
  private generation = 0;
  private client: Pick<AuthClient, 'refresh'>;
  private onChange: (t: AuthTokens | null, reason: SessionChangeReason) => void;
  private now: () => number;

  constructor(deps: {
    client: Pick<AuthClient, 'refresh'>;
    onChange: (t: AuthTokens | null, reason: SessionChangeReason) => void;
    now?: () => number;
  }) {
    this.client = deps.client;
    this.onChange = deps.onChange;
    this.now = deps.now ?? Date.now;
  }

  current(): AuthTokens | null {
    return this.tokens;
  }

  /** Replace tokens (sign-in, hydrate, sign-out). Cancels any in-flight refresh result. */
  set(tokens: AuthTokens | null): void {
    this.generation += 1;
    this.inflight = null;
    this.tokens = tokens;
  }

  /** After "Confirm it's you": swap in the new (recent-auth) access token, keep the refresh token. */
  setAccessToken(accessToken: string, expiresIn: number): void {
    if (this.tokens) {
      this.tokens = {
        ...this.tokens,
        access_token: accessToken,
        expires_at: this.now() + (expiresIn ?? 900) * 1000,
      };
    }
  }

  /** Update the cached user without touching tokens. */
  setUser(user: AuthUser): void {
    if (this.tokens) {
      this.tokens = { ...this.tokens, user };
    }
  }

  isExpiringSoon(): boolean {
    return (
      !!this.tokens && this.tokens.expires_at - this.now() < REFRESH_SKEW_MS
    );
  }

  /** Access token for a request, refreshing first if it is about to expire. */
  async getAccessToken(): Promise<string | null> {
    if (!this.tokens) {
      return null;
    }
    if (this.isExpiringSoon()) {
      await this.refresh();
    }
    return this.tokens?.access_token ?? null;
  }

  /**
   * Single-flight refresh. Resolves true when new tokens are in place.
   * A definitive rejection (401/400/403) signs the user out; a network failure
   * keeps the session so the app keeps working offline.
   */
  refresh(): Promise<boolean> {
    if (this.inflight) {
      return this.inflight;
    }
    const tokens = this.tokens;
    if (!tokens) {
      return Promise.resolve(false);
    }
    const gen = this.generation;
    const run = this.client
      .refresh(tokens.refresh_token)
      .then(pair => {
        if (gen !== this.generation) {
          return false;
        }
        this.tokens = toTokens(pair, this.now());
        this.onChange(this.tokens, 'refreshed');
        return true;
      })
      .catch(e => {
        if (gen !== this.generation) {
          return false;
        }
        if (isDefinitiveAuthFailure(e)) {
          this.tokens = null;
          this.onChange(null, 'expired');
        }
        return false;
      })
      .finally(() => {
        if (this.inflight === run) {
          this.inflight = null;
        }
      });
    this.inflight = run;
    return run;
  }
}
