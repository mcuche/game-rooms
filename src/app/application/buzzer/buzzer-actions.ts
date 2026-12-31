import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  BuzzerRound,
  canPress,
  canPressEarly,
  isEarly,
  pressTime,
  unlockDelay,
} from '../../domain/buzzer-round';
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

  /** The buzzers open after a short random wait. */
  async unlock(room: Room, playerId: string): Promise<void> {
    if (playerId === room.hostId) {
      await whenOnline(this.rooms.online(), () =>
        this.store.unlock(room.code, playerId, this.clock.now() + unlockDelay(Math.random)),
      );
    }
  }

  /**
   * Pressing after the unlock, but before the buzzers open, locks the player out.
   * Does nothing if the player can't press now, or the press came too late.
   */
  async press(
    room: Room,
    round: BuzzerRound | null,
    opened: boolean,
    lockedOut: readonly string[],
    playerId: string,
  ): Promise<void> {
    if (round && canPress(round, opened, lockedOut, playerId, room.hostId)) {
      // Taken before waiting for the connection, which must not cost the player any time.
      const pressedAt = pressTime(round, this.clock.now());
      await whenOnline(this.rooms.online(), () =>
        this.store.press(room.code, playerId, round.unlockedAt, pressedAt),
      );
    } else if (canPressEarly(round, opened, lockedOut, playerId, room.hostId)) {
      const pressedAt = this.clock.now();
      await whenOnline(this.rooms.online(), () => this.pressEarly(room.code, playerId, pressedAt));
    }
  }

  async clearLockouts(room: Room, playerId: string): Promise<void> {
    if (playerId === room.hostId) {
      await whenOnline(this.rooms.online(), () => this.store.clearLockouts(room.code));
    }
  }

  async reset(room: Room, playerId: string): Promise<void> {
    if (playerId === room.hostId) {
      await whenOnline(this.rooms.online(), () => this.store.reset(room.code));
    }
  }

  private async pressEarly(code: string, playerId: string, pressedAt: number): Promise<void> {
    if (await this.store.lockOut(code, playerId, pressedAt)) {
      return;
    }
    // The buzzers opened before the press, but this phone hadn't noticed yet. So it counts.
    const round = await firstValueFrom(this.store.watch(code));
    if (round && !isEarly(round, pressedAt)) {
      await this.store.press(code, playerId, round.unlockedAt, pressedAt);
    }
  }
}
