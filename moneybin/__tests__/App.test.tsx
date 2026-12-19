/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

jest.useFakeTimers();

test('renders the app in demo mode (home dashboard)', async () => {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <App
        initialSession={{ mode: 'demo' }}
        initialPrefs={{ onboarded: true }}
      />,
    );
  });
  // let the mock API latency elapse and queries resolve
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(1000);
  });
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(1000);
  });
  const texts = tree!.root
    .findAll(n => typeof n.type === 'string' && (n.type as string) === 'Text')
    .map(n => n.props.children)
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string')
    .join(' | ');
  expect(texts).toContain('Got');
  expect(texts).toContain('Paid');
  expect(texts).toContain('Left');
  expect(texts).toContain('Add payment');
  expect(texts).toContain('Who owes');
  expect(texts).toContain('Recent payments');
  for (const tab of ['Home', 'People', 'Shopping', 'Reports', 'Maya']) {
    expect(texts).toContain(tab);
  }
  await ReactTestRenderer.act(async () => {
    tree!.unmount();
  });
});

test('renders onboarding when signed out', async () => {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <App initialSession={null} initialPrefs={{ onboarded: false }} />,
    );
  });
  const texts = JSON.stringify(tree!.toJSON());
  expect(texts).toContain('MoneyTrack');
  expect(texts).toContain('Know where every rupee goes.');
  expect(texts).toContain('Get started');
  await ReactTestRenderer.act(async () => {
    tree!.unmount();
  });
});
