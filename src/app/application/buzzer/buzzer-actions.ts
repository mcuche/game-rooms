import { inject, Injectable } from '@angular/core';
import { BuzzerRound, canPress } from '../../domain/buzzer-round';
import { Room } from '../../domain/room';
import { whenOnline } from '../connection';
import { RoomStore } from '../room-store';
import { BuzzerStore } from './buzzer-store';

@Injectable({ providedIn: 'root' })
export class BuzzerActions {
  private readonly rooms = inject(RoomStore);
  private readonly store = inject(BuzzerStore);

  async unlock(room: Room, playerId: string): Promise<void> {
    if (playerId === room.hostId) {
      await whenOnline(this.rooms.online(), () => this.store.unlock(room.code, playerId));
    }
  }

  /** Does nothing if the player can't press now, or the press came too late. */
  async press(room: Room, round: BuzzerRound | null, playerId: string): Promise<void> {
    if (round && canPress(round, playerId, room.hostId)) {
      await whenOnline(this.rooms.online(), () =>
        this.store.press(room.code, playerId, round.unlockedAt),
      );
    }
  }

  async reset(room: Room, playerId: string): Promise<void> {
    if (playerId === room.hostId) {
      await whenOnline(this.rooms.online(), () => this.store.reset(room.code));
    }
  }
}
