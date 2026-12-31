import { inject, Injectable } from '@angular/core';
import { defer, finalize, Observable, of, switchMap, tap, timer } from 'rxjs';
import { BuzzerRound, COLLECTION_WINDOW_MS, winnerToSave } from '../../domain/buzzer-round';
import { Clock } from '../clock';
import { BuzzerStore } from './buzzer-store';

/** How often to look at the clock again, because it can be adjusted while waiting. */
const CLOCK_CHECK_MS = 250;

@Injectable({ providedIn: 'root' })
export class WatchBuzzer {
  private readonly store = inject(BuzzerStore);
  private readonly clock = inject(Clock);

  /** Follows who is locked out for pressing too early. */
  lockouts(code: string): Observable<readonly string[]> {
    return this.store.watchLockouts(code);
  }

  /** Emits the time the round opens, once it has come. */
  opening(unlockedAt: number): Observable<number> {
    return defer(() => {
      const remaining = unlockedAt - this.clock.now();
      return remaining <= 0
        ? of(unlockedAt)
        : timer(Math.min(Math.ceil(remaining), CLOCK_CHECK_MS)).pipe(
            switchMap(() => this.opening(unlockedAt)),
          );
    });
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
