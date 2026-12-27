import { inject, Injectable } from '@angular/core';
import {
  catchError,
  distinctUntilChanged,
  EMPTY,
  exhaustMap,
  interval,
  merge,
  Observable,
  of,
  switchMap,
} from 'rxjs';
import { ClockSync } from './clock-sync';
import { RoomStore } from './room-store';

/** Phone clocks drift by a few milliseconds per minute at most. */
export const RESYNC_INTERVAL_MS = 2 * 60 * 1000;

@Injectable({ providedIn: 'root' })
export class KeepClockSynced {
  private readonly rooms = inject(RoomStore);
  private readonly sync = inject(ClockSync);

  /** Measures now, after a reconnect, on returning to the app and regularly, while subscribed. */
  execute(): Observable<never> {
    return this.rooms.online().pipe(
      distinctUntilChanged(),
      switchMap((online) =>
        online
          ? merge(of(null), this.sync.resumed(), interval(RESYNC_INTERVAL_MS)).pipe(
              // The earlier estimate still works, so a failure can wait for the next time.
              exhaustMap(() => this.sync.measure().pipe(catchError(() => EMPTY))),
            )
          : EMPTY,
      ),
    );
  }
}
