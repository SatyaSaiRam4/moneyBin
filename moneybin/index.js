/**
 * @format
 */

import { AppRegistry } from 'react-native';
import paymentNoteTask from './src/quickpay/paymentNoteTask';
import { QuickMaya } from './src/quickpay/QuickMaya';
import App from './App';
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => App);

// "What was it for?" on a payment notification, without opening the app (see docs/CAPTURE.md).
AppRegistry.registerHeadlessTask('PaymentNote', () => paymentNoteTask);
AppRegistry.registerComponent('QuickMaya', () => QuickMaya);
