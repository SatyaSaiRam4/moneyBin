/**
 * @format
 */

import { AppRegistry } from 'react-native';
import paymentNoteTask from './src/quickpay/paymentNoteTask';
import { LockedQuickMaya } from './src/screens/lock/CardLock';
import App from './App';
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => App);

// "What was it for?" on a payment notification, without opening the app (see docs/CAPTURE.md).
AppRegistry.registerHeadlessTask('PaymentNote', () => paymentNoteTask);
// The Maya card asks for the fingerprint first when the app lock is on (src/screens/lock/CardLock.tsx).
AppRegistry.registerComponent('QuickMaya', () => LockedQuickMaya);
