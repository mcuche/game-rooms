import { inject, Injectable } from '@angular/core';
import { finalize, from, map, Observable, switchMap, tap } from 'rxjs';
import { findPlayer, isExpired, Room } from '../domain/room';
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
        let connected = false;
        let disconnect: (() => void) | undefined;
        return this.store.watch(code).pipe(
          map((room) => this.toState(room, playerId)),
          tap((state) => {
            if (state.status === 'open' && !connected) {
              // Set first: connecting changes the room, which can run this again straight away.
              connected = true;
              disconnect = this.store.connect(code, playerId);
            }
          }),
          finalize(() => disconnect?.()),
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
