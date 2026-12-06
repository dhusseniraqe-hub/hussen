/** Per-browser preference: show incoming support messages as a popup chat (staff only). */
export const POPUP_KEY = "bahith.support.popup";
export const POPUP_EVENT = "bahith:support-popup";

export function readPopupMuted(): boolean {
  try {
    return window.localStorage.getItem(POPUP_KEY) === "off";
  } catch {
    return false;
  }
}

export function writePopupMuted(muted: boolean) {
  try {
    window.localStorage.setItem(POPUP_KEY, muted ? "off" : "on");
  } catch {
    /* private mode: the preference lasts for this page only */
  }
  window.dispatchEvent(new CustomEvent(POPUP_EVENT, { detail: muted }));
}
