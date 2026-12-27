import {
  BuzzerRound,
  buzzerPhase,
  canPress,
  canPressEarly,
  earliestPress,
  hasPressed,
  isEarly,
  pressTime,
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
    expect(buzzerPhase(null, 'host')).toBe('locked');
    expect(buzzerPhase(round(), 'host')).toBe('open');
    expect(buzzerPhase(round({ winnerId: 'ana' }), 'host')).toBe('won');
  });

  it('is interrupted when the host changes before there is a winner', () => {
    expect(buzzerPhase(round({ presses: [ana] }), 'ben')).toBe('interrupted');
    expect(buzzerPhase(round({ winnerId: 'ana' }), 'ben')).toBe('won');
  });

  it('lets everyone press once while open, including the host', () => {
    expect(canPress(round(), [], 'ana', 'host')).toBe(true);
    expect(canPress(round({ presses: [ben] }), [], 'ana', 'host')).toBe(true);
    expect(canPress(round({ presses: [ana] }), [], 'ana', 'host')).toBe(false);
    expect(canPress(round(), [], 'host', 'host')).toBe(true);
    expect(canPress(null, [], 'ana', 'host')).toBe(false);
    expect(canPress(round({ winnerId: 'ben' }), [], 'ana', 'host')).toBe(false);
    expect(canPress(round(), [], 'ana', 'ben')).toBe(false);
  });

  it('keeps players who are locked out from pressing', () => {
    expect(canPress(round(), ['ana'], 'ana', 'host')).toBe(false);
    expect(canPress(round(), ['ana'], 'ben', 'host')).toBe(true);
  });

  it('lets a player press early once, only while the buzzers are locked', () => {
    expect(canPressEarly(null, [], 'ana')).toBe(true);
    expect(canPressEarly(null, ['ana'], 'ana')).toBe(false);
    expect(canPressEarly(round(), [], 'ana')).toBe(false);
    expect(canPressEarly(round({ winnerId: 'ben' }), [], 'ana')).toBe(false);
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
