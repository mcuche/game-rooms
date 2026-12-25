import { inject, Injectable } from '@angular/core';
import { defer, Observable, observeOn, queueScheduler, tap } from 'rxjs';
import { BuzzerRound, winnerToSave } from '../../domain/buzzer-round';
import { BuzzerStore } from './buzzer-store';

@Injectable({ providedIn: 'root' })
export class WatchBuzzer {
  private readonly store = inject(BuzzerStore);

  /** Follows the round. On the phone of the host who unlocked it, this also picks the winner. */
  execute(code: string, playerId: string): Observable<BuzzerRound | null> {
    return defer(() => {
      let decided: number | null = null;
      return this.store.watch(code).pipe(
        // Saving the winner changes the round straight away. Finish this update before that one.
        observeOn(queueScheduler),
        tap((round) => {
          const winnerId = winnerToSave(round, playerId);
          // Once per round: a refused save restores the round, which would otherwise repeat forever.
          if (round && winnerId !== null && decided !== round.unlockedAt) {
            decided = round.unlockedAt;
            // Refused if someone else has become the host. They replay the question.
            this.store.saveWinner(code, winnerId).catch(() => undefined);
          }
        }),
      );
    });
  }
}
