/**
 * App configuration.
 *
 * API_BASE_URL — the MoneyTrack backend (see Backend/API_CONTRACT.md). It also
 * owns authentication (/v1/auth/*), including the Google web client ID that
 * the app fetches from GET /v1/auth/config.
 */
export const API_BASE_URL = 'https://moneybin.onrender.com';

export const APP_VERSION = '0.1.0';

export const REQUEST_TIMEOUT_MS = 15000;
