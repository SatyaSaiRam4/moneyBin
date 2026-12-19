import React from 'react';
import { Screen } from '../../components';
const stub = (title: string) =>
  function Stub(_: { params?: unknown }) {
    return <Screen title={title} back>{null}</Screen>;
  };
export const AppearanceScreen = stub('Appearance');
export const PrivacyLockScreen = stub('Privacy & lock');
export const AlertsScreen = stub('Alerts');
export const SignInPhonesScreen = stub('Sign-in & phones');
