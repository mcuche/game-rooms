import { inject, Injectable } from '@angular/core';
import { parseDisplayName } from '../domain/player';
import { isExpired } from '../domain/room';
import { parseRoomCode } from '../domain/room-code';
import { Auth } from './auth';
import { Clock } from './clock';
import { whenOnline } from './connection';
import { DeviceStore } from './device-store';
import { RoomStore } from './room-store';

export type JoinResult =
  | { readonly status: 'joined'; readonly code: string }
  | { readonly status: 'invalid-name' | 'room-not-found' };

@Injectable({ providedIn: 'root' })
export class JoinRoom {
  private readonly auth = inject(Auth);
  private readonly clock = inject(Clock);
  private readonly device = inject(DeviceStore);
  private readonly store = inject(RoomStore);

  async execute(codeText: string, displayName: string): Promise<JoinResult> {
    const name = parseDisplayName(displayName);
    if (!name) {
      return { status: 'invalid-name' };
    }
    const code = parseRoomCode(codeText);
    if (!code) {
      return { status: 'room-not-found' };
    }
    return whenOnline(this.store.online(), () => this.join(code, name));
  }

  private async join(code: string, name: string): Promise<JoinResult> {
    const playerId = await this.auth.playerId();
    const room = await this.store.get(code);
    if (!room || isExpired(room, this.clock.now())) {
      return { status: 'room-not-found' };
    }
    await this.store.addPlayer(code, playerId, name);
    this.device.set('displayName', name);
    return { status: 'joined', code };
  }
}
