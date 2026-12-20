import { useEffect, useState } from 'react';
import {
  getCaptureSession,
  subscribeCaptureSession,
  type CaptureSession,
} from './captureBinding';

/** The live payment-tracking session of this phone (who owns tracking, which phone row). */
export function useCaptureSession(): CaptureSession | null {
  const [s, setS] = useState(getCaptureSession());
  useEffect(() => subscribeCaptureSession(setS), []);
  return s;
}
