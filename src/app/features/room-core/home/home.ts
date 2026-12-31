import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { CreateRoom } from '../../../application/create-room';
import { DeviceStore } from '../../../application/device-store';
import { ROOM_TYPES } from '../../../application/room-type';
import { MAX_NAME_LENGTH, parseDisplayName } from '../../../domain/player';
import { parseRoomCode } from '../../../domain/room-code';
import { ROOM_CREATED } from '../room-created';

@Component({
  selector: 'app-home',
  imports: [FormsModule],
  templateUrl: './home.html',
})
export class Home {
  private readonly createRoom = inject(CreateRoom);
  private readonly router = inject(Router);

  protected readonly roomTypes = inject(ROOM_TYPES);
  protected readonly maxNameLength = MAX_NAME_LENGTH;
  protected readonly code = signal('');
  protected readonly name = signal(inject(DeviceStore).get('displayName') ?? '');
  protected readonly type = signal(this.roomTypes.find((type) => !type.comingSoon)?.id ?? '');
  protected readonly creating = signal(false);
  protected readonly joinError = signal('');
  protected readonly createError = signal('');

  protected join(): void {
    const code = parseRoomCode(this.code());
    if (!code) {
      this.joinError.set('That isn’t a room code. Enter 4 letters.');
      return;
    }
    // The room page sends new players on to the join form.
    this.router.navigate(['/room', code]);
  }

  protected async create(): Promise<void> {
    if (!parseDisplayName(this.name())) {
      this.createError.set('Enter your name.');
      return;
    }
    this.createError.set('');
    this.creating.set(true);
    try {
      const code = await this.createRoom.execute(this.type(), this.name());
      await this.router.navigate(['/room', code], { info: ROOM_CREATED });
    } catch (error) {
      console.error(error);
      this.createError.set('The room couldn’t be created. Check your connection and try again.');
    } finally {
      this.creating.set(false);
    }
  }
}
