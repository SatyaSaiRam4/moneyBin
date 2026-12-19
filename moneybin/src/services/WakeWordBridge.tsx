/**
 * Glue for "Say Hey Maya anytime": a detection opens Maya listening (or goes to the open Maya screen);
 * signing out stops the listener; when the app opens and the user had it on but Android stopped it
 * (a reboot, Force stop, an OEM battery manager) it is started again, because the app is visible now.
 */
import { useEffect } from 'react';
import { mayaPrefs } from '../maya/prefs';
import { useNav } from '../navigation/NavContext';
import { mayaBus, wakeWord } from '../native/wakeWord';
import { usePrefs } from '../state/PrefsContext';
import { useSession } from '../state/SessionContext';

export function WakeWordBridge() {
  const nav = useNav();
  const { session } = useSession();
  const { prefs, hydrated } = usePrefs();
  const wanted = mayaPrefs(prefs.maya).wakeSystem;

  useEffect(() => {
    const sub = wakeWord.onDetected(() => {
      if (!mayaBus.wake()) {
        nav.push('Maya', { listen: true, source: 'wake' });
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hydrated || !wakeWord.supported()) {
      return;
    }
    if (!session) {
      wakeWord.disable(); // signed out: stop listening, drop the setting
      return;
    }
    if (wanted) {
      wakeWord.status().then(s => {
        if (s.modelInstalled && !s.running) {
          wakeWord.enable().catch(() => undefined);
        }
      });
    } else {
      wakeWord.disable();
    }
  }, [session, wanted, hydrated]);

  return null;
}
