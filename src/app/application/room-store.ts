import { Observable } from 'rxjs';
import { Room } from '../domain/room';

export interface NewRoom {
  readonly code: string;
  readonly type: string;
  readonly hostId: string;
  readonly hostName: string;
}

export abstract class RoomStore {
  /** Returns false if a room that hasn't expired already uses the code. */
  abstract create(room: NewRoom): Promise<boolean>;
  abstract get(code: string): Promise<Room | null>;
  /** Emits the room now and on every change, or null when it doesn't exist. */
  abstract watch(code: string): Observable<Room | null>;
  abstract addPlayer(code: string, playerId: string, name: string): Promise<void>;
  /** Shows the player as connected until the returned function runs or the connection drops. */
  abstract connect(code: string, playerId: string): () => void;
  /** Returns false if someone else took over first or the host is no longer away. */
  abstract claimHost(code: string, playerId: string, currentHostId: string): Promise<boolean>;
  /** Stops the room from expiring while it is in use. */
  abstract refreshActivity(code: string): Promise<void>;
  abstract delete(code: string): Promise<void>;
  abstract online(): Observable<boolean>;
}
