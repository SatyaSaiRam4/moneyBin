/** Is MoneyTrack the phone's default digital assistant? (long-press power / home opens Maya) */
import { NativeModules, Platform } from 'react-native';

type NativeAssistant = {
  isDefault(): Promise<boolean>;
  openSettings(): Promise<boolean>;
};
const native = (): NativeAssistant | undefined =>
  Platform.OS === 'android'
    ? (NativeModules?.AssistantModule as NativeAssistant | undefined)
    : undefined;

export const assistant = {
  supported: () => !!native(),
  isDefault: async () => (await native()?.isDefault().catch(() => false)) ?? false,
  openSettings: async () => (await native()?.openSettings().catch(() => false)) ?? false,
};
