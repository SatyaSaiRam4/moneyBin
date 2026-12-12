import { NativeModules, Platform } from 'react-native';
import { externalActivity } from './externalActivity';

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

export type PickedDocument = {
  /** content:// URI (readable by this app until it restarts). */
  uri: string;
  name: string;
  mimeType: string;
  size: number;
  base64: string;
  /** Decoded text for CSV / text files; null for PDFs. */
  text: string | null;
};

export type DocumentPickerErrorCode =
  | 'TOO_LARGE'
  | 'NO_ACTIVITY'
  | 'BUSY'
  | 'UNSUPPORTED'
  | 'FAILED';

export class DocumentPickerError extends Error {
  code: DocumentPickerErrorCode;
  constructor(code: DocumentPickerErrorCode, message: string) {
    super(message);
    this.name = 'DocumentPickerError';
    this.code = code;
  }
}

type NativeDocumentPicker = {
  pick(options: { maxBytes: number }): Promise<PickedDocument>;
};

const native: NativeDocumentPicker | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.DocumentPickerModule as NativeDocumentPicker | undefined)
    : undefined;

export const isPdf = (d: Pick<PickedDocument, 'name' | 'mimeType'>) =>
  d.mimeType === 'application/pdf' || /\.pdf$/i.test(d.name);

export const documentPicker = {
  isSupported(): boolean {
    return !!native;
  },

  /** Opens the system file picker (CSV, PDF, text). Resolves null if cancelled. */
  async pick(maxBytes = MAX_IMPORT_BYTES): Promise<PickedDocument | null> {
    if (!native) {
      throw new DocumentPickerError(
        'UNSUPPORTED',
        "Choosing files isn't available on this device. Paste the CSV instead.",
      );
    }
    try {
      return await externalActivity.run(() => native.pick({ maxBytes }));
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'CANCELLED') {
        return null;
      }
      const known: DocumentPickerErrorCode[] = [
        'TOO_LARGE',
        'NO_ACTIVITY',
        'BUSY',
      ];
      throw new DocumentPickerError(
        known.includes(code as DocumentPickerErrorCode)
          ? (code as DocumentPickerErrorCode)
          : 'FAILED',
        code === 'TOO_LARGE'
          ? 'That file is larger than 5 MB. Export a shorter date range and try again.'
          : (e as Error).message || 'Could not open the file.',
      );
    }
  },
};
