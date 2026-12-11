/* eslint-disable no-bitwise -- uuid v4 bit masking */
/** RFC4122-ish v4 UUID using Math.random (sufficient for demo data / event keys). */
export function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
