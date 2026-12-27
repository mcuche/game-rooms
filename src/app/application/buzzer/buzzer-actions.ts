import { inject, Injectable } from '@angular/core';
import { BuzzerRound, canPress, pressTime } from '../../domain/buzzer-round';
import { Room } from '../../domain/room';
import { Clock } from '../clock';
import { whenOnline } from '../connection';
import { RoomStore } from '../room-store';
import { BuzzerStore } from './buzzer-store';

@Injectable({ providedIn: 'root' })
export class BuzzerActions {
  private readonly rooms = inject(RoomStore);
  private readonly store = inject(BuzzerStore);
  private readonly clock = inject(Clock);

  async unlock(room: Room, playerId: string): Promise<void> {
    if (playerId === room.hostId) {
      await whenOnline(this.rooms.online(), () => this.store.unlock(room.code, playerId));
    }
  }

  /** Does nothing if the player can't press now, or the press came too late. */
  async press(room: Room, round: BuzzerRound | null, playerId: string): Promise<void> {
    if (round && canPress(round, playerId, room.hostId)) {
      // Taken before waiting for the connection, which must not cost the player any time.
      const pressedAt = pressTime(round, this.clock.now());
      await whenOnline(this.rooms.online(), () =>
        this.store.press(room.code, playerId, round.unlockedAt, pressedAt),
      );
    }
  }

  async reset(room: Room, playerId: string): Promise<void> {
    if (playerId === room.hostId) {
      await whenOnline(this.rooms.online(), () => this.store.reset(room.code));
    }
  }
}
