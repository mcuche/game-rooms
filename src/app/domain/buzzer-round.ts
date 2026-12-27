/** How long presses are collected after the first one, so a slower connection can still win. */
export const COLLECTION_WINDOW_MS = 150;

export interface Press {
  readonly playerId: string;
  /** Server time in milliseconds since the epoch. */
  readonly pressedAt: number;
}

/** One question, from unlocking the buzzers until the host resets. */
export interface BuzzerRound {
  /** Also identifies the round, so a delayed press can't count for a later question. */
  readonly unlockedAt: number;
  /** The host who unlocked the buzzers. Only their phone picks the winner. */
  readonly openedBy: string;
  readonly presses: readonly Press[];
  readonly winnerId: string | null;
}

/** "interrupted" means the host changed before there was a winner, so the question is replayed. */
export type BuzzerPhase = 'locked' | 'open' | 'won' | 'interrupted';

/** There is no round while the buzzers are locked. */
export function buzzerPhase(round: BuzzerRound | null, hostId: string): BuzzerPhase {
  if (!round) {
    return 'locked';
  }
  if (round.winnerId !== null) {
    return 'won';
  }
  return round.openedBy === hostId ? 'open' : 'interrupted';
}

export function hasPressed(round: BuzzerRound | null, playerId: string): boolean {
  return round?.presses.some((press) => press.playerId === playerId) ?? false;
}

/** Everyone who isn't locked out can press once per round, including the host. */
export function canPress(
  round: BuzzerRound | null,
  lockedOut: readonly string[],
  playerId: string,
  hostId: string,
): boolean {
  return (
    buzzerPhase(round, hostId) === 'open' &&
    !hasPressed(round, playerId) &&
    !lockedOut.includes(playerId)
  );
}

/** While the buzzers are locked, a press locks the player out of the next round. */
export function canPressEarly(
  round: BuzzerRound | null,
  lockedOut: readonly string[],
  playerId: string,
): boolean {
  return round === null && !lockedOut.includes(playerId);
}

export function isEarly(round: BuzzerRound | null, pressedAt: number): boolean {
  return round === null || pressedAt < round.unlockedAt;
}

/** A phone's estimate of the server time can run behind, but no real press comes before the unlock. */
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
