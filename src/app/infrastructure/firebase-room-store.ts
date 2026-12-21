import { inject, Injectable } from '@angular/core';
import {
  child,
  DatabaseReference,
  get,
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  update,
} from 'firebase/database';
import { Observable } from 'rxjs';
import { Clock } from '../application/clock';
import { NewRoom, RoomStore } from '../application/room-store';
import { isExpired, Room } from '../domain/room';
import { FIREBASE } from './firebase-app';

interface PlayerRecord {
  readonly name: string;
  readonly joinedAt: number;
  readonly awaySince?: number;
  /** One key per open connection, so a second tab or a stale connection can't mark the player away. */
  readonly connections?: Readonly<Record<string, true>>;
}

interface RoomRecord {
  readonly type: string;
  readonly hostId: string;
  readonly createdAt: number;
  readonly lastActiveAt: number;
  readonly players: Readonly<Record<string, PlayerRecord>>;
}

@Injectable()
export class FirebaseRoomStore extends RoomStore {
  private readonly clock = inject(Clock);
  private readonly database = inject(FIREBASE).database;

  async create({ code, type, hostId, hostName }: NewRoom): Promise<boolean> {
    const now = serverTimestamp();
    const result = await runTransaction(
      this.room(code),
      (current: RoomRecord | null) => {
        if (current && !isExpired(current, this.clock.now())) {
          return undefined;
        }
        const host = { name: hostName, joinedAt: now, awaySince: now };
        return { type, hostId, createdAt: now, lastActiveAt: now, players: { [hostId]: host } };
      },
      { applyLocally: false },
    );
    return result.committed;
  }

  async get(code: string): Promise<Room | null> {
    return toRoom(code, (await get(this.room(code))).val());
  }

  watch(code: string): Observable<Room | null> {
    return new Observable((subscriber) =>
      onValue(
        this.room(code),
        (snapshot) => subscriber.next(toRoom(code, snapshot.val())),
        (error) => subscriber.error(error),
      ),
    );
  }

  async addPlayer(code: string, playerId: string, name: string): Promise<void> {
    const player = `players/${playerId}`;
    const exists = (await get(child(this.room(code), player))).exists();
    const now = serverTimestamp();
    await update(this.room(code), {
      lastActiveAt: now,
      [`${player}/name`]: name,
      ...(exists ? {} : { [`${player}/joinedAt`]: now, [`${player}/awaySince`]: now }),
    });
  }

  connect(code: string, playerId: string): () => void {
    const room = this.room(code);
    const player = child(room, `players/${playerId}`);
    let connection: string | null = null;
    // These writes are refused once the room is gone, which needs no handling here.
    const ignore = () => undefined;

    const stop = onValue(ref(this.database, '.info/connected'), (snapshot) => {
      if (!snapshot.val()) {
        return;
      }
      connection = push(child(player, 'connections')).key;
      onDisconnect(player)
        .update({ [`connections/${connection}`]: null, awaySince: serverTimestamp() })
        .catch(ignore);
      update(room, {
        lastActiveAt: serverTimestamp(),
        [`players/${playerId}/connections/${connection}`]: true,
        [`players/${playerId}/awaySince`]: null,
      }).catch(ignore);
    });

    return () => {
      stop();
      if (connection) {
        onDisconnect(player).cancel().catch(ignore);
        update(player, {
          [`connections/${connection}`]: null,
          awaySince: serverTimestamp(),
        }).catch(ignore);
      }
    };
  }

  async claimHost(code: string, playerId: string, currentHostId: string): Promise<boolean> {
    try {
      const result = await runTransaction(
        child(this.room(code), 'hostId'),
        // The first run can see null before the value has loaded. The server then runs it again.
        (hostId: string | null) =>
          hostId === null || hostId === currentHostId ? playerId : undefined,
        { applyLocally: false },
      );
      return result.committed;
    } catch {
      return false; // Refused by the security rules: the host is back.
    }
  }

  async delete(code: string): Promise<void> {
    await remove(this.room(code));
  }

  online(): Observable<boolean> {
    return new Observable((subscriber) =>
      onValue(ref(this.database, '.info/connected'), (snapshot) =>
        subscriber.next(snapshot.val() === true),
      ),
    );
  }

  private room(code: string): DatabaseReference {
    return ref(this.database, `rooms/${code}`);
  }
}

function toRoom(code: string, record: RoomRecord | null): Room | null {
  if (!record) {
    return null;
  }
  const players = Object.entries(record.players)
    .map(([id, player]) => ({
      id,
      name: player.name,
      joinedAt: player.joinedAt,
      awaySince: player.connections ? null : (player.awaySince ?? record.createdAt),
    }))
    .sort((a, b) => a.joinedAt - b.joinedAt);
  return {
    code,
    type: record.type,
    hostId: record.hostId,
    lastActiveAt: record.lastActiveAt,
    players,
  };
}
