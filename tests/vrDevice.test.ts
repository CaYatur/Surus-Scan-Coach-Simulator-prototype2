import { describe, expect, it } from 'vitest';
import { vrDeviceAllowed } from '../src/vr/device';

const K = 'AppleWebKit/537.36 (KHTML, like Gecko)';

describe('VR entry device check', () => {
  it('allows headset browsers', () => {
    for (const ua of [
      `Mozilla/5.0 (X11; Linux x86_64; Quest 2) ${K} OculusBrowser/33.0.0.x.x.x Chrome/126.0.6478.122 VR Safari/537.36`,
      `Mozilla/5.0 (Linux; Android 10; Quest 2) ${K} OculusBrowser/33.0 SamsungBrowser/4.0 Chrome/126.0 Mobile VR Safari/537.36`,
      `Mozilla/5.0 (Linux; Android 10; A8110 Build/5.4.0) ${K} Chrome/105.0.5195.68 PicoBrowser/3.3.50 Mobile Safari/537.36`,
      'Mozilla/5.0 (Android 10; Mobile VR; rv:105.0) Gecko/105.0 Firefox/105.0',
    ]) expect(vrDeviceAllowed({ ua, mobile: true, touchPoints: 5, coarse: true }), ua).toBe(true);
  });
  it('allows desktop PC VR', () => {
    expect(vrDeviceAllowed({ ua: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${K} Chrome/130.0 Safari/537.36` })).toBe(true);
    expect(vrDeviceAllowed({ ua: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${K} Chrome/130.0 Safari/537.36`, touchPoints: 10 })).toBe(true);
    expect(vrDeviceAllowed({ ua: `Mozilla/5.0 (X11; Linux x86_64) ${K} Chrome/130.0 Safari/537.36` })).toBe(true);
  });
  it('hides it on phones and tablets', () => {
    expect(vrDeviceAllowed({ ua: `Mozilla/5.0 (Linux; Android 10; K) ${K} Chrome/130.0 Mobile Safari/537.36`, mobile: true })).toBe(false);
    expect(vrDeviceAllowed({ ua: `Mozilla/5.0 (Linux; Android 14; SM-X710) ${K} Chrome/130.0 Safari/537.36` })).toBe(false);
    expect(vrDeviceAllowed({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148' })).toBe(false);
    expect(vrDeviceAllowed({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', touchPoints: 5 })).toBe(false);
    expect(vrDeviceAllowed({ ua: `Mozilla/5.0 (X11; Linux x86_64) ${K} Chrome/130.0 Safari/537.36`, touchPoints: 5, coarse: true })).toBe(false);
  });
});
