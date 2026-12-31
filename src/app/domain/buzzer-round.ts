/** How long presses are collected after the first one, so a slower connection can still win. */
export const COLLECTION_WINDOW_MS = 150;

/** How long the buzzers wait to open after the host unlocks them. Players aren't told. */
export const MIN_UNLOCK_DELAY_MS = 2000;
export const MAX_UNLOCK_DELAY_MS = 5000;

/** Random, so nobody can time their press. */
export function unlockDelay(random: () => number): number {
  return Math.round(MIN_UNLOCK_DELAY_MS + random() * (MAX_UNLOCK_DELAY_MS - MIN_UNLOCK_DELAY_MS));
}

export interface Press {
  readonly playerId: string;
  /** Server time in milliseconds since the epoch. */
  readonly pressedAt: number;
}

/** One question, from unlocking the buzzers until the host resets. */
export interface BuzzerRound {
  /**
   * When the buzzers open, a few seconds after the host unlocks them.
   * Also identifies the round, so a delayed press can't count for a later question.
   */
  readonly unlockedAt: number;
  /** The host who unlocked the buzzers. Only their phone picks the winner. */
  readonly openedBy: string;
  readonly presses: readonly Press[];
  readonly winnerId: string | null;
}

/**
 * "getting-ready" means the host has unlocked the buzzers, but they aren't open yet.
 * "interrupted" means the host changed before there was a winner, so the question is replayed.
 */
export type BuzzerPhase = 'locked' | 'getting-ready' | 'open' | 'won' | 'interrupted';

/**
 * There is no round while the buzzers are locked.
 * "opened" is whether this phone has seen the round open.
 */
export function buzzerPhase(
  round: BuzzerRound | null,
  opened: boolean,
  hostId: string,
): BuzzerPhase {
  if (!round) {
    return 'locked';
  }
  if (round.winnerId !== null) {
    return 'won';
  }
  if (round.openedBy !== hostId) {
    return 'interrupted';
  }
  return opened ? 'open' : 'getting-ready';
}

export function hasPressed(round: BuzzerRound | null, playerId: string): boolean {
  return round?.presses.some((press) => press.playerId === playerId) ?? false;
}

/** Everyone who isn't locked out can press once per round, including the host. */
export function canPress(
  round: BuzzerRound | null,
  opened: boolean,
  lockedOut: readonly string[],
  playerId: string,
  hostId: string,
): boolean {
  return (
    buzzerPhase(round, opened, hostId) === 'open' &&
    !hasPressed(round, playerId) &&
    !lockedOut.includes(playerId)
  );
}

/** Until the buzzers open, a press locks the player out of the question. */
export function canPressEarly(
  round: BuzzerRound | null,
  opened: boolean,
  lockedOut: readonly string[],
  playerId: string,
  hostId: string,
): boolean {
  const phase = buzzerPhase(round, opened, hostId);
  return (phase === 'locked' || phase === 'getting-ready') && !lockedOut.includes(playerId);
}

export function isEarly(round: BuzzerRound | null, pressedAt: number): boolean {
  return round === null || pressedAt < round.unlockedAt;
}

/** A phone's clock can be set back after it saw the buzzers open, but its presses still count. */
export function pressTime(round: BuzzerRound, now: number): number {
  return Math.max(round.unlockedAt, now);
}

/** Ties go to the lowest player ID, so the result never depends on the order of the list. */
export function earliestPress(presses: readonly Press[]): Press | null {
  return presses.reduce<Press | null>(
    (first, press) =>
      !first ||
      press.pressedAt < first.pressedAt ||
      (press.pressedAt === first.pressedAt && press.playerId < first.playerId)
        ? press
        : first,
    null,
  );
}

/** The winner this player's phone should save, or null if it isn't theirs to pick or not yet time. */
export function winnerToSave(round: BuzzerRound | null, playerId: string): string | null {
  return round && round.winnerId === null && round.openedBy === playerId
    ? (earliestPress(round.presses)?.playerId ?? null)
    : null;
}
