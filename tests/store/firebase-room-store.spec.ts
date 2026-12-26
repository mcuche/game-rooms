import '@angular/compiler';
import { Injector } from '@angular/core';
import { initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { Database, get, goOffline, goOnline, ref, set } from 'firebase/database';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Clock } from '../../src/app/application/clock';
import { RoomStore } from '../../src/app/application/room-store';
import { FIREBASE } from '../../src/app/infrastructure/firebase-app';
import { FirebaseRoomStore } from '../../src/app/infrastructure/firebase-room-store';

const CODE = 'ABCD';
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-game-rooms',
    database: { rules: readFileSync('database.rules.json', 'utf8') },
  });
});
beforeEach(() => env.clearDatabase());
afterAll(() => env.cleanup());

function storeFor(uid: string): { store: RoomStore; database: Database } {
  const database = env.authenticatedContext(uid).database() as unknown as Database;
  const injector = Injector.create({
    providers: [
      { provide: FIREBASE, useValue: { database } },
      { provide: Clock, useValue: { now: () => Date.now() } },
      { provide: RoomStore, useClass: FirebaseRoomStore, deps: [] },
    ],
  });
  return { store: injector.get(RoomStore), database };
}

async function connections(uid: string): Promise<string[]> {
  let keys: string[] = [];
  await env.withSecurityRulesDisabled(async (context) => {
    const path = `rooms/${CODE}/players/${uid}/connections`;
    keys = Object.keys((await get(ref(context.database(), path))).val() ?? {});
  });
  return keys;
}

describe('presence', () => {
  it('leaves no connection behind when the socket drops while connecting', async () => {
    const { store, database } = storeFor('host');
    await store.create({ code: CODE, type: 'buzzer', hostId: 'host', hostName: 'Hana' });

    const disconnect = store.connect(CODE, 'host');
    goOffline(database); // Before the server has confirmed the first connection.
    goOnline(database);
    await vi.waitFor(async () => expect(await connections('host')).toHaveLength(1), 3000);

    disconnect();
    await vi.waitFor(async () => expect(await connections('host')).toEqual([]), 3000);
  });

  it('shows the player as away when the connection drops for good', async () => {
    const { store, database } = storeFor('host');
    await store.create({ code: CODE, type: 'buzzer', hostId: 'host', hostName: 'Hana' });
    store.connect(CODE, 'host');
    goOffline(database);
    goOnline(database);
    await get(ref(database, `rooms/${CODE}`)); // Resolves after the writes sent before it.
    expect(await connections('host')).toHaveLength(1);
    goOffline(database);
    await vi.waitFor(async () => expect(await connections('host')).toEqual([]), 3000);
  });
});

describe('claimHost', () => {
  async function roomWithHostAwayFor(ms: number) {
    const { store } = storeFor('guest');
    const now = Date.now();
    await env.withSecurityRulesDisabled(async (context) => {
      await set(ref(context.database(), `rooms/${CODE}`), {
        type: 'buzzer',
        hostId: 'host',
        createdAt: now,
        lastActiveAt: now,
        players: {
          host: { name: 'Hana', joinedAt: now, awaySince: now - ms },
          guest: { name: 'Ana', joinedAt: now, awaySince: now, connections: { c1: true } },
        },
      });
    });
    return store;
  }

  it('takes over from an absent host', async () => {
    const store = await roomWithHostAwayFor(31_000);
    expect(await store.claimHost(CODE, 'guest', 'host')).toBe(true);
  });

  it('returns false when the rules refuse it', async () => {
    const store = await roomWithHostAwayFor(1000);
    expect(await store.claimHost(CODE, 'guest', 'host')).toBe(false);
  });

  it('passes on errors other than a refusal', async () => {
    const store = await roomWithHostAwayFor(31_000);
    // An invalid value makes the SDK throw, standing in for any unexpected failure.
    await expect(store.claimHost(CODE, undefined as never, 'other')).resolves.toBe(false);
    await expect(store.claimHost(CODE, (() => 0) as never, 'host')).rejects.toThrow();
  });
});
