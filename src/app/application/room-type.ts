import { InjectionToken, InputSignal, Type } from '@angular/core';
import { Room } from '../domain/room';

/** What the room core passes to every room type's component. */
export interface RoomTypeView {
  readonly room: InputSignal<Room>;
  readonly playerId: InputSignal<string>;
}

export interface RoomType {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** Listed when hosting, but can't be picked yet. */
  readonly comingSoon?: boolean;
  readonly loadView: () => Promise<Type<RoomTypeView>>;
}

/** Room types are registered in app.config.ts. */
export const ROOM_TYPES = new InjectionToken<readonly RoomType[]>('ROOM_TYPES');
