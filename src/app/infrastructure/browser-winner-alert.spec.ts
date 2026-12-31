import { BrowserWinnerAlert, VIBRATION_MS } from './browser-winner-alert';

describe('BrowserWinnerAlert', () => {
  const vibrate = vi.fn();

  beforeEach(() => {
    vibrate.mockClear();
    vi.stubGlobal('navigator', { vibrate });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('vibrates for at least 5 seconds, and stops when asked', () => {
    expect(VIBRATION_MS.reduce((total, ms) => total + ms)).toBeGreaterThanOrEqual(5000);
    const stop = new BrowserWinnerAlert().start();
    expect(vibrate).toHaveBeenLastCalledWith(VIBRATION_MS);
    stop();
    expect(vibrate).toHaveBeenLastCalledWith(0);
  });

  it('does nothing on phones without vibration or sound', () => {
    vi.stubGlobal('navigator', {});
    const alert = new BrowserWinnerAlert();
    alert.prepare();
    expect(() => alert.start()()).not.toThrow();
  });
});
