import { inject, Injectable } from '@angular/core';
import {
  finalize,
  from,
  interval,
  map,
  Observable,
  observeOn,
  queueScheduler,
  Subscription,
  switchMap,
  tap,
} from 'rxjs';
import { ACTIVITY_REFRESH_MS, findPlayer, isExpired, Room } from '../domain/room';
import { Auth } from './auth';
import { Clock } from './clock';
import { RoomStore } from './room-store';

export type RoomState =
  | { readonly status: 'open'; readonly room: Room; readonly playerId: string }
  | { readonly status: 'closed' | 'not-joined' };

@Injectable({ providedIn: 'root' })
export class WatchRoom {
  private readonly auth = inject(Auth);
  private readonly clock = inject(Clock);
  private readonly store = inject(RoomStore);

  /** Follows the room, and shows the player as connected for as long as they watch it. */
  execute(code: string): Observable<RoomState> {
    return from(this.auth.playerId()).pipe(
      switchMap((playerId) => {
        let disconnect: (() => void) | undefined;
        let refresh: Subscription | undefined;
        return this.store.watch(code).pipe(
          // Connecting changes the room straight away. Finish this update before handling that one.
          observeOn(queueScheduler),
          map((room) => this.toState(room, playerId)),
          tap((state) => {
            if (state.status === 'open' && !disconnect) {
              disconnect = this.store.connect(code, playerId);
              refresh = interval(ACTIVITY_REFRESH_MS).subscribe(() => {
                // Refused once the room is gone, which the watch above already reports.
                this.store.refreshActivity(code).catch(() => undefined);
              });
            }
          }),
          finalize(() => {
            refresh?.unsubscribe();
            disconnect?.();
          }),
        );
      }),
    );
  }

  private toState(room: Room | null, playerId: string): RoomState {
    if (!room || isExpired(room, this.clock.now())) {
      return { status: 'closed' };
    }
    return findPlayer(room, playerId)
      ? { status: 'open', room, playerId }
      : { status: 'not-joined' };
  }
}
