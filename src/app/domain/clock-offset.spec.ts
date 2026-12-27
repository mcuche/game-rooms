import { clockOffset } from './clock-offset';

describe('clock offset', () => {
  it('assumes the server answered halfway through the round trip', () => {
    expect(clockOffset([{ sentAt: 100, receivedAt: 140, serverTime: 1120 }])).toBe(1000);
    expect(clockOffset([{ sentAt: 1100, receivedAt: 1140, serverTime: 120 }])).toBe(-1000);
  });

  it('goes by the fastest round trip', () => {
    const slow = { sentAt: 0, receivedAt: 400, serverTime: 1390 };
    const fast = { sentAt: 500, receivedAt: 520, serverTime: 1510 };
    expect(clockOffset([slow, fast, slow])).toBe(1000);
  });

  it('skips round trips during which the phone’s clock was turned back', () => {
    const turnedBack = { sentAt: 500, receivedAt: 100, serverTime: 1510 };
    expect(clockOffset([turnedBack])).toBeNull();
    expect(clockOffset([turnedBack, { sentAt: 0, receivedAt: 20, serverTime: 1010 }])).toBe(1000);
  });

  it('has no answer without samples', () => {
    expect(clockOffset([])).toBeNull();
  });
});
