import { NativeModules, Platform } from 'react-native';

type NativeGoogleSignIn = {
  signIn(webClientId: string, nonce: string | null): Promise<string>;
  signOut(): Promise<void>;
};

export type GoogleSignInErrorCode =
  | 'CANCELLED'
  | 'NO_CREDENTIAL'
  | 'NO_ACTIVITY'
  | 'UNSUPPORTED'
  | 'FAILED';

export class GoogleSignInError extends Error {
  code: GoogleSignInErrorCode;
  constructor(code: GoogleSignInErrorCode, message: string) {
    super(message);
    this.name = 'GoogleSignInError';
    this.code = code;
  }
}

const native: NativeGoogleSignIn | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.GoogleSignInModule as NativeGoogleSignIn | undefined)
    : undefined;

const KNOWN: GoogleSignInErrorCode[] = [
  'CANCELLED',
  'NO_CREDENTIAL',
  'NO_ACTIVITY',
  'FAILED',
];

/** Google Sign-In through Android Credential Manager (no-op elsewhere). */
export const googleSignIn = {
  isSupported(): boolean {
    return !!native;
  },

  /** Shows the Google account picker; resolves with a Google ID token. */
  async signIn(webClientId: string, nonce?: string): Promise<string> {
    if (!native) {
      throw new GoogleSignInError(
        'UNSUPPORTED',
        "Google sign-in isn't available on this device.",
      );
    }
    try {
      return await native.signIn(webClientId, nonce ?? null);
    } catch (e) {
      const raw = (e as { code?: string }).code as GoogleSignInErrorCode;
      const code = KNOWN.includes(raw) ? raw : 'FAILED';
      throw new GoogleSignInError(
        code,
        code === 'NO_CREDENTIAL'
          ? 'No Google account found on this phone. Add one in Settings, or sign in with email.'
          : code === 'CANCELLED'
          ? 'Google sign-in was cancelled.'
          : (e as Error).message || 'Google sign-in failed.',
      );
    }
  },

  /** Clears Credential Manager state so the picker shows again next time. */
  async signOut(): Promise<void> {
    if (!native) {
      return;
    }
    await native.signOut().catch(() => undefined);
  },
};
