/**
 * App configuration.
 *
 * API_BASE_URL — the MoneyTrack backend (see Backend/API_CONTRACT.md). It also
 * owns authentication (/v1/auth/*), including the Google web client ID that
 * the app fetches from GET /v1/auth/config.
 */
export const API_BASE_URLS: readonly string[] = [
  'https://moneybin.onrender.com',
  'https://moneybin-d56a.onrender.com',
];

/**
 * The MoneyTrack backend runs on TWO identical servers that share one database. The app tries the one
 * that worked last and switches to the other when it is down (src/api/serverPool.ts). This is the
 * first (usual) one: used for display and as the fallback when no server has answered yet.
 */
export const API_BASE_URL = API_BASE_URLS[0];

export const APP_VERSION = '0.1.0';

export const REQUEST_TIMEOUT_MS = 15000;
