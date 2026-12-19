/**
 * Hook point for the future "meet Maya" tour for new users. Returns whether to show it. Today: never.
 * When the tour is built, change only this function (e.g. check a prefs flag) and render the tour in
 * MayaScreen where `showTour` is read.
 */
export function shouldShowMayaTour(): boolean {
  return false;
}
