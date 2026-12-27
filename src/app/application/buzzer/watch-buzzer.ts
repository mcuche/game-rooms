import { inject, Injectable } from '@angular/core';
import { defer, finalize, Observable, tap } from 'rxjs';
import { BuzzerRound, COLLECTION_WINDOW_MS, winnerToSave } from '../../domain/buzzer-round';
import { BuzzerStore } from './buzzer-store';

@Injectable({ providedIn: 'root' })
export class WatchBuzzer {
  private readonly store = inject(BuzzerStore);

  /** Follows who is locked out for pressing too early. */
  lockouts(code: string): Observable<readonly string[]> {
    return this.store.watchLockouts(code);
  }

  /**
   * Follows the round. On the phone of the host who unlocked it, this also picks the winner,
   * a short time after the first press arrives.
   */
  execute(code: string, playerId: string): Observable<BuzzerRound | null> {
    return defer(() => {
      let latest: BuzzerRound | null = null;
      let collecting: number | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const pickWinner = () => {
        const winnerId = winnerToSave(latest, playerId);
        if (winnerId !== null) {
          // Refused if someone else has become the host. They replay the question.
          this.store.saveWinner(code, winnerId).catch(() => undefined);
        }
      };

      return this.store.watch(code).pipe(
        tap((round) => {
          latest = round;
          if (collecting !== null && round?.unlockedAt !== collecting) {
            clearTimeout(timer);
            collecting = null;
          }
          // Once per round: a refused save restores the round, which would otherwise repeat forever.
          if (round && collecting === null && winnerToSave(round, playerId) !== null) {
            collecting = round.unlockedAt;
            timer = setTimeout(pickWinner, COLLECTION_WINDOW_MS);
          }
        }),
        finalize(() => clearTimeout(timer)),
      );
    });
  }
}
