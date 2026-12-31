import {
  BuzzerRound,
  buzzerPhase,
  canPress,
  canPressEarly,
  earliestPress,
  hasPressed,
  isEarly,
  pressTime,
  MAX_UNLOCK_DELAY_MS,
  MIN_UNLOCK_DELAY_MS,
  unlockDelay,
  winnerToSave,
} from './buzzer-round';

const round = (change: Partial<BuzzerRound> = {}): BuzzerRound => ({
  unlockedAt: 100,
  openedBy: 'host',
  presses: [],
  winnerId: null,
  ...change,
});
const ana = { playerId: 'ana', pressedAt: 120 };
const ben = { playerId: 'ben', pressedAt: 110 };

describe('buzzer round', () => {
  it('goes from locked to open to won', () => {
    expect(buzzerPhase(null, true, 'host')).toBe('locked');
    expect(buzzerPhase(round(), true, 'host')).toBe('open');
    expect(buzzerPhase(round({ winnerId: 'ana' }), true, 'host')).toBe('won');
  });

  it('waits between 2 and 5 seconds before the buzzers open', () => {
    expect(unlockDelay(() => 0)).toBe(MIN_UNLOCK_DELAY_MS);
    expect(unlockDelay(() => 0.5)).toBe(3500);
    expect(unlockDelay(() => 0.9999999)).toBe(MAX_UNLOCK_DELAY_MS);
  });

  it('gets ready until it opens, and a press then is early', () => {
    expect(buzzerPhase(round(), false, 'host')).toBe('getting-ready');
    expect(canPress(round(), false, [], 'ana', 'host')).toBe(false);
    expect(canPressEarly(round(), false, [], 'ana', 'host')).toBe(true);
    expect(canPressEarly(round(), false, ['ana'], 'ana', 'host')).toBe(false);
    // The question is replayed, so a press doesn't matter.
    expect(canPressEarly(round(), false, [], 'ana', 'ben')).toBe(false);
  });

  it('is interrupted when the host changes before there is a winner', () => {
    expect(buzzerPhase(round({ presses: [ana] }), true, 'ben')).toBe('interrupted');
    expect(buzzerPhase(round({ winnerId: 'ana' }), true, 'ben')).toBe('won');
  });

  it('lets everyone press once while open, including the host', () => {
    expect(canPress(round(), true, [], 'ana', 'host')).toBe(true);
    expect(canPress(round({ presses: [ben] }), true, [], 'ana', 'host')).toBe(true);
    expect(canPress(round({ presses: [ana] }), true, [], 'ana', 'host')).toBe(false);
    expect(canPress(round(), true, [], 'host', 'host')).toBe(true);
    expect(canPress(null, true, [], 'ana', 'host')).toBe(false);
    expect(canPress(round({ winnerId: 'ben' }), true, [], 'ana', 'host')).toBe(false);
    expect(canPress(round(), true, [], 'ana', 'ben')).toBe(false);
  });

  it('keeps players who are locked out from pressing', () => {
    expect(canPress(round(), true, ['ana'], 'ana', 'host')).toBe(false);
    expect(canPress(round(), true, ['ana'], 'ben', 'host')).toBe(true);
  });

  it('lets a player press early once, only until the buzzers open', () => {
    expect(canPressEarly(null, true, [], 'ana', 'host')).toBe(true);
    expect(canPressEarly(null, true, ['ana'], 'ana', 'host')).toBe(false);
    expect(canPressEarly(round(), true, [], 'ana', 'host')).toBe(false);
    expect(canPressEarly(round({ winnerId: 'ben' }), true, [], 'ana', 'host')).toBe(false);
  });

  it('calls a press early if it came before the unlock', () => {
    expect(isEarly(null, 100)).toBe(true);
    expect(isEarly(round(), 99)).toBe(true);
    expect(isEarly(round(), 100)).toBe(false);
  });

  it('never times a press before the unlock', () => {
    expect(pressTime(round(), 130)).toBe(130);
    expect(pressTime(round(), 90)).toBe(100);
  });

  it('knows who has pressed', () => {
    expect(hasPressed(round({ presses: [ana] }), 'ana')).toBe(true);
    expect(hasPressed(round({ presses: [ana] }), 'ben')).toBe(false);
    expect(hasPressed(null, 'ana')).toBe(false);
  });

  it('picks the earliest press, whatever the order', () => {
    expect(earliestPress([])).toBeNull();
    expect(earliestPress([ana, ben])).toBe(ben);
    expect(earliestPress([ben, ana])).toBe(ben);
  });

  it('breaks ties the same way every time', () => {
    const tied = { ...ben, pressedAt: ana.pressedAt };
    expect(earliestPress([ana, tied])).toBe(ana);
    expect(earliestPress([tied, ana])).toBe(ana);
  });

  it('leaves saving the winner to the host who unlocked, once', () => {
    const pressed = round({ presses: [ana, ben] });
    expect(winnerToSave(pressed, 'host')).toBe('ben');
    expect(winnerToSave(pressed, 'ana')).toBeNull();
    expect(winnerToSave(round(), 'host')).toBeNull();
    expect(winnerToSave({ ...pressed, winnerId: 'ben' }, 'host')).toBeNull();
    expect(winnerToSave(null, 'host')).toBeNull();
  });
});
