import { Player } from './player';

// The expiry and away limits are also enforced in database.rules.json. Change them together.
export const ROOM_EXPIRY_MS = 12 * 60 * 60 * 1000;
/** How often a connected player's app marks the room as still in use. */
export const ACTIVITY_REFRESH_MS = 60 * 60 * 1000;
export const HOST_AWAY_LIMIT_MS = 30 * 1000;

export interface Room {
  readonly code: string;
  readonly type: string;
  readonly hostId: string;
  readonly lastActiveAt: number;
  /** In the order they joined. */
  readonly players: readonly Player[];
}

export function isExpired(room: Pick<Room, 'lastActiveAt'>, now: number): boolean {
  return now - room.lastActiveAt > ROOM_EXPIRY_MS;
}

export function findPlayer(room: Room, playerId: string): Player | undefined {
  return room.players.find((player) => player.id === playerId);
}

export function isHostAway(room: Room): boolean {
  const host = findPlayer(room, room.hostId);
  return !host || host.awaySince !== null;
}

/** Any other connected player can take over once the host has been away for long enough. */
export function canClaimHost(room: Room, playerId: string, now: number): boolean {
  const player = findPlayer(room, playerId);
  if (!player || player.awaySince !== null || playerId === room.hostId) {
    return false;
  }
  const hostAwaySince = findPlayer(room, room.hostId)?.awaySince ?? null;
  return hostAwaySince !== null && now - hostAwaySince >= HOST_AWAY_LIMIT_MS;
}
