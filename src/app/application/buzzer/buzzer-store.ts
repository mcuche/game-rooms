import { Observable } from 'rxjs';
import { BuzzerRound } from '../../domain/buzzer-round';

export abstract class BuzzerStore {
  /** Emits the round now and on every change, or null while the buzzers are locked. */
  abstract watch(code: string): Observable<BuzzerRound | null>;
  abstract unlock(code: string, hostId: string): Promise<void>;
  /**
   * Returns false if the press came too late for the round.
   * The round shows the press only once the server has it, even on the phone that pressed.
   */
  abstract press(
    code: string,
    playerId: string,
    unlockedAt: number,
    pressedAt: number,
  ): Promise<boolean>;
  abstract saveWinner(code: string, winnerId: string): Promise<void>;
  /** Ends the round and locks the buzzers. */
  abstract reset(code: string): Promise<void>;
}
