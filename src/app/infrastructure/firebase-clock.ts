import { DOCUMENT, inject, Injectable } from '@angular/core';
import { onValue, ref, remove, serverTimestamp, set } from 'firebase/database';
import { filter, fromEvent, map, Observable } from 'rxjs';
import { Auth } from '../application/auth';
import { Clock } from '../application/clock';
import { ClockSync } from '../application/clock-sync';
import { ClockSample, clockOffset } from '../domain/clock-offset';
import { FIREBASE } from './firebase-app';

const ROUND_TRIPS = 8;

@Injectable()
export class FirebaseClock extends Clock implements ClockSync {
  private readonly database = inject(FIREBASE).database;
  private readonly auth = inject(Auth);
  private readonly document = inject(DOCUMENT);

  /** Firebase's own estimate. It ignores how long the server's message took to arrive. */
  private roughOffset = 0;
  private measuredOffset: number | null = null;

  constructor() {
    super();
    onValue(ref(this.database, '.info/serverTimeOffset'), (snapshot) => {
      this.roughOffset = snapshot.val() ?? 0;
    });
  }

  now(): number {
    return Date.now() + (this.measuredOffset ?? this.roughOffset);
  }

  measure(): Observable<never> {
    return new Observable((subscriber) => {
      this.takeSamples(() => subscriber.closed).then(
        (samples) => {
          if (!subscriber.closed) {
            this.measuredOffset = clockOffset(samples) ?? this.measuredOffset;
            subscriber.complete();
          }
        },
        (error: unknown) => subscriber.error(error),
      );
    });
  }

  resumed(): Observable<void> {
    return fromEvent(this.document, 'visibilitychange').pipe(
      filter(() => this.document.visibilityState === 'visible'),
      map(() => undefined),
    );
  }

  private async takeSamples(stopped: () => boolean): Promise<readonly ClockSample[]> {
    const target = ref(this.database, `clock/${await this.auth.playerId()}`);
    const samples: ClockSample[] = [];
    let serverTime: number | null = null;
    // While a write is on its way this holds a guess. Once it's confirmed, it's the server's time.
    const stopListening = onValue(
      target,
      (snapshot) => (serverTime = snapshot.val()),
      () => (serverTime = null),
    );
    try {
      for (let i = 0; i < ROUND_TRIPS && !stopped(); i++) {
        const sentAt = Date.now();
        await set(target, serverTimestamp());
        const receivedAt = Date.now();
        if (serverTime !== null) {
          samples.push({ sentAt, receivedAt, serverTime });
        }
      }
    } finally {
      stopListening();
      // Only tidies up, so nothing waits for it.
      remove(target).catch(() => undefined);
    }
    return samples;
  }
}
