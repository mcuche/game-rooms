import { Observable } from 'rxjs';
import { BuzzerRound } from '../../domain/buzzer-round';

export abstract class BuzzerStore {
  /** Emits the round now and on every change, or null while the buzzers are locked. */
  abstract watch(code: string): Observable<BuzzerRound | null>;
  /** Emits the IDs of the players who pressed too early, now and on every change. */
  abstract watchLockouts(code: string): Observable<readonly string[]>;
  /** Starts a round that opens at this server time, a few seconds from now. */
  abstract unlock(code: string, hostId: string, unlockedAt: number): Promise<void>;
  /**
   * Returns false if the press came too late for the round, or the player is locked out.
   * The round shows the press only once the server has it, even on the phone that pressed.
   */
  abstract press(
    code: string,
    playerId: string,
    unlockedAt: number,
    pressedAt: number,
  ): Promise<boolean>;
  abstract saveWinner(code: string, winnerId: string): Promise<void>;
  /**
   * Locks the player out for pressing at this time.
   * Returns false if that wasn't too early, because the buzzers were already open.
   */
  abstract lockOut(code: string, playerId: string, pressedAt: number): Promise<boolean>;
  abstract clearLockouts(code: string): Promise<void>;
  /** Ends the round, locks the buzzers and clears all lockouts. */
  abstract reset(code: string): Promise<void>;
}
