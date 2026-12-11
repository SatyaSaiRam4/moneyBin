/**
 * App configuration.
 *
 * API_BASE_URL — the MoneyTrack backend (see Backend/API_CONTRACT.md).
 * SUPABASE_URL / SUPABASE_ANON_KEY — PLACEHOLDERS. Fill these with your
 * Supabase project URL (e.g. https://abcd.supabase.co) and the public anon key.
 * While they are empty, the login screen explains this and only demo mode works.
 */
export const API_BASE_URL = 'https://moneybin.onrender.com';

// TODO(user): paste your Supabase project URL here.
export const SUPABASE_URL = '';

// TODO(user): paste your Supabase anon (public) key here.
export const SUPABASE_ANON_KEY = '';

export const APP_VERSION = '0.1.0';

export const REQUEST_TIMEOUT_MS = 15000;

export const isSupabaseConfigured = (): boolean =>
  SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0;
