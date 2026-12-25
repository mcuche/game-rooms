import { Component, input } from '@angular/core';
import { RoomTypeView } from '../../application/room-type';
import { Room } from '../../domain/room';

/** Placeholder until milestone 2. */
@Component({
  selector: 'app-buzzer-view',
  template: '<p class="placeholder">The buzzer isn’t built yet.</p>',
})
export class BuzzerView implements RoomTypeView {
  readonly room = input.required<Room>();
  readonly playerId = input.required<string>();
}
