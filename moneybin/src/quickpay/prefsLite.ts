import type { Lang } from '../i18n';
import { mayaPrefs, type MayaPrefs } from '../maya/prefs';
import { secureStore } from '../native/secureStore';

const KEY = 'mt.prefs.v1';

/** The few saved preferences the background pieces need (language, Maya voice settings, hide amounts). */
export async function readPrefsLite(): Promise<{
  language: Lang;
  maya: MayaPrefs;
  privacyMode: boolean;
}> {
  try {
    const p = JSON.parse((await secureStore.getItem(KEY)) ?? '{}');
    const language: Lang =
      p.language === 'te' || p.language === 'hi' ? p.language : 'en';
    return {
      language,
      maya: mayaPrefs(p.maya),
      privacyMode: !!p.privacyMode,
    };
  } catch {
    return { language: 'en', maya: mayaPrefs(null), privacyMode: false };
  }
}
