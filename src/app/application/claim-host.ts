import { inject, Injectable } from '@angular/core';
import { canClaimHost, Room } from '../domain/room';
import { Clock } from './clock';
import { RoomStore } from './room-store';

@Injectable({ providedIn: 'root' })
export class ClaimHost {
  private readonly clock = inject(Clock);
  private readonly store = inject(RoomStore);

  /** Returns false if the player can't take over, or someone else did first. */
  async execute(room: Room, playerId: string): Promise<boolean> {
    return (
      canClaimHost(room, playerId, this.clock.now()) &&
      (await this.store.claimHost(room.code, playerId, room.hostId))
    );
  }
}
