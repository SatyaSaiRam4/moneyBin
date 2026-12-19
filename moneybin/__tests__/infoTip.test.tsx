/** The ⓘ tooltip was removed on the owner's request (19 Dec 2026): nothing may draw it any more. */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { GuideTip, InfoTip } from '../src/components/InfoTip';
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

test('InfoTip and GuideTip draw nothing', async () => {
  let r!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    r = ReactTestRenderer.create(
      <>
        <InfoTip lines={['hello']} about="x" />
        <GuideTip />
      </>,
    );
  });
  expect(r.toJSON()).toBeNull();
});

test('no screen shows an ⓘ or a "How does this work?" button', async () => {
  const h = await renderApp();
  for (const route of ['home', 'people', 'reports'] as const) {
    await h.go(route, route === 'home' ? 'Home' : route === 'people' ? 'People' : 'Reports');
    expect(h.text()).not.toContain('How does this work');
    expect(h.has('guide-open-home')).toBe(false);
    expect(h.has('guide-open-people')).toBe(false);
  }
  await h.unmount();
}, 30000);
