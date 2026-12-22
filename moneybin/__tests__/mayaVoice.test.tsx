/** Settings → Maya (voice), the app-bar mic, and the avatar states. */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { renderApp } from '../testUtils/appHarness';
import { MayaAvatar } from '../src/components/MayaAvatar';
import { DEFAULT_MAYA_PREFS, mayaPrefs } from '../src/maya/prefs';
import { shouldShowMayaTour } from '../src/screens/maya/firstRun';
import { PART_TABLES } from '../src/i18n/parts';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

test('defaults: speed 0.95, tone 1.05, offline voice, nothing listening in the background', () => {
  expect(DEFAULT_MAYA_PREFS.rate).toBe(0.95);
  expect(DEFAULT_MAYA_PREFS.pitch).toBe(1.05);
  expect(DEFAULT_MAYA_PREFS.offlineVoiceOnly).toBe(true);
  expect(DEFAULT_MAYA_PREFS.onlineListening).toBe(false);
  expect(DEFAULT_MAYA_PREFS.wakeSystem).toBe(false);
  expect(mayaPrefs({ rate: 1.1 }).pitch).toBe(1.05);
  expect(shouldShowMayaTour()).toBe(false);
});

test('avatar renders every state', async () => {
  for (const s of ['idle', 'listening', 'thinking', 'speaking'] as const) {
    let r!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      r = ReactTestRenderer.create(<MayaAvatar state={s} size={60} />);
    });
    expect(JSON.stringify(r.toJSON())).toContain(`maya-avatar-${s}`);
  }
});

test('Settings has one Maya (voice) row that opens the voice settings', async () => {
  const h = await renderApp();
  await h.go('settings', 'Settings');
  expect(h.has('settings-maya')).toBe(true);
  await h.press('settings-maya');
  const t = h.text();
  for (const s of [
    'Use Maya',
    'Speak the answers',
    'Keep listening after each answer',
    'Microphone permission',
    'Say “Hey Maya” anytime',
    'Restore defaults',
  ]) {
    expect(t).toContain(s);
  }
  // the voice part lives on its own tab (nothing needs long scrolling)
  await h.press('maya-tab-voice');
  for (const s of ['Best voice (automatic)', 'Speed', 'Voice tone', 'Test Maya']) {
    expect(h.text()).toContain(s);
  }
  await h.press('maya-restore');
  expect(h.text()).toContain('Maya settings restored');
  await h.unmount();
}, 30000);

test('the top bar has no mic any more: Maya lives in the bottom bar', async () => {
  const h = await renderApp({ seenGuides: ['home'] });
  expect(h.has('header-mic')).toBe(false);
  expect(h.has('tab-maya')).toBe(true);
  await h.press('tab-maya');
  expect(h.has('maya-mic')).toBe(true);
  await h.unmount();
}, 30000);

test('every Maya voice string exists in English, Telugu and Hindi with the same {placeholders}', () => {
  const keys = Object.keys(PART_TABLES.en).filter(k => k.startsWith('mv.'));
  expect(keys.length).toBeGreaterThan(80);
  const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const k of keys) {
    expect(PART_TABLES.te[k]).toBeTruthy();
    expect(PART_TABLES.hi[k]).toBeTruthy();
    expect(ph(PART_TABLES.te[k])).toBe(ph(PART_TABLES.en[k]));
    expect(ph(PART_TABLES.hi[k])).toBe(ph(PART_TABLES.en[k]));
  }
});
