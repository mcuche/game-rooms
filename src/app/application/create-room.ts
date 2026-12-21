import { inject, Injectable } from '@angular/core';
import { parseDisplayName } from '../domain/player';
import { generateRoomCode } from '../domain/room-code';
import { Auth } from './auth';
import { whenOnline } from './connection';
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
    return whenOnline(this.store.online(), (signal) => this.create(type, hostName, signal));
  }

  private async create(type: string, hostName: string, signal: AbortSignal): Promise<string> {
    const hostId = await this.auth.playerId();

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      signal.throwIfAborted();
      const code = generateRoomCode(Math.random);
      if (await this.store.create({ code, type, hostId, hostName })) {
        if (signal.aborted) {
          // The host was told this failed and may be back in their previous room, so undo it.
          await this.store.delete(code);
          signal.throwIfAborted();
        }
        this.deletePreviousRoom(code);
        this.device.set('displayName', hostName);
        this.device.set('hostedRoom', code);
        return code;
      }
    }
    throw new Error('No free room code found');
  }

  private deletePreviousRoom(newCode: string): void {
    const previous = this.device.get('hostedRoom');
    // An expired room's code can be reused, so the new room may have the same one.
    if (previous && previous !== newCode) {
      // Refused if someone else has become the host since. The room is theirs then.
      this.store.delete(previous).catch(() => undefined);
    }
  }
}
