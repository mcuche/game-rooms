import { inject, Injectable } from '@angular/core';
import { parseDisplayName } from '../domain/player';
import { generateRoomCode } from '../domain/room-code';
import { Auth } from './auth';
import { DeviceStore } from './device-store';
import { RoomStore } from './room-store';

const MAX_ATTEMPTS = 5;

@Injectable({ providedIn: 'root' })
export class CreateRoom {
  private readonly auth = inject(Auth);
  private readonly device = inject(DeviceStore);
  private readonly store = inject(RoomStore);

  /** Returns the new room's code. */
  async execute(type: string, displayName: string): Promise<string> {
    const hostName = parseDisplayName(displayName);
    if (!hostName) {
      throw new Error('Invalid display name');
    }
    const hostId = await this.auth.playerId();

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const code = generateRoomCode(Math.random);
      if (await this.store.create({ code, type, hostId, hostName })) {
        this.deletePreviousRoom();
        this.device.set('displayName', hostName);
        this.device.set('hostedRoom', code);
        return code;
      }
    }
    throw new Error('No free room code found');
  }

  private deletePreviousRoom(): void {
    const previous = this.device.get('hostedRoom');
    if (previous) {
      // Refused if someone else has become the host since. The room is theirs then.
      this.store.delete(previous).catch(() => undefined);
    }
  }
}
