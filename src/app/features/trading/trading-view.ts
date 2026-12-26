import { Component, input } from '@angular/core';
import { RoomTypeView } from '../../application/room-type';
import { Room } from '../../domain/room';

/** Placeholder until milestone 6. */
@Component({
  selector: 'app-trading-view',
  template: '<p class="placeholder">The trading board isn’t built yet.</p>',
})
export class TradingView implements RoomTypeView {
  readonly room = input.required<Room>();
  readonly playerId = input.required<string>();
}
