export type VrDeviceInfo = { ua: string; mobile?: boolean; touchPoints?: number; coarse?: boolean };

/** Browsers of standalone headsets. Some of them also say "Android" or "Mobile". */
const HEADSET = /OculusBrowser|\bQuest\b|\bPico\b|PicoBrowser|Wolvic|Mobile VR|\bVR Safari|\bVIVE\b|\bIWER\b|\bAndroid XR\b|\bXREAL\b/i;
const HANDHELD = /Android|iPhone|iPod|iPad|Mobile|Opera Mini|\bSilk\b|Kindle/i;

/**
 * Whether VR entry should be offered on this device, given that immersive-vr is supported.
 * Phones and tablets report support for Cardboard-style viewers, which have no controllers.
 */
export function vrDeviceAllowed({ ua, mobile = false, touchPoints = 0, coarse = false }: VrDeviceInfo): boolean {
  if (HEADSET.test(ua)) return true;
  if (mobile || HANDHELD.test(ua)) return false;
  if (/Macintosh/.test(ua) && touchPoints > 1) return false; // iPadOS
  if (/X11; Linux/.test(ua) && touchPoints > 0 && coarse) return false; // Android in desktop-site mode
  return true;
}

export function currentVrDevice(): VrDeviceInfo {
  const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } };
  return { ua: nav.userAgent, mobile: !!nav.userAgentData?.mobile, touchPoints: nav.maxTouchPoints ?? 0, coarse: window.matchMedia?.('(pointer: coarse)').matches ?? false };
}
