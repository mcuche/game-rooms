import '@angular/compiler';
import { Injector } from '@angular/core';
import { initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { ref, set } from 'firebase/database';
import { readFileSync } from 'node:fs';
import { of } from 'rxjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BuzzerStore } from '../../src/app/application/buzzer/buzzer-store';
import { BuzzerActions } from '../../src/app/application/buzzer/buzzer-actions';
import { WatchBuzzer } from '../../src/app/application/buzzer/watch-buzzer';
import { Clock } from '../../src/app/application/clock';
import { RoomStore } from '../../src/app/application/room-store';
import { BuzzerRound } from '../../src/app/domain/buzzer-round';
import { FIREBASE } from '../../src/app/infrastructure/firebase-app';
import { FirebaseBuzzerStore } from '../../src/app/infrastructure/firebase-buzzer-store';

const CODE = 'ABCD';
let env: RulesTestEnvironment;
/** Close enough that presses can be stamped just after it, but not in the past for the server. */
const soon = () => Date.now() + 400;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-game-rooms',
    database: { rules: readFileSync('database.rules.json', 'utf8') },
  });
});
beforeEach(async () => {
  await env.clearDatabase();
  const now = Date.now();
  const player = (name: string) => ({ name, joinedAt: now, awaySince: now });
  await env.withSecurityRulesDisabled(async (context) => {
    await set(ref(context.database(), `rooms/${CODE}`), {
      type: 'buzzer',
      hostId: 'host',
      createdAt: now,
      lastActiveAt: now,
      players: { host: player('Hana'), ana: player('Ana'), ben: player('Ben') },
    });
  });
});
afterAll(() => env.cleanup());

/** A phone in the room, with the latest round it has seen. */
function phone(uid: string) {
  const injector = Injector.create({
    providers: [
      { provide: FIREBASE, useValue: { database: env.authenticatedContext(uid).database() } },
      { provide: BuzzerStore, useClass: FirebaseBuzzerStore, deps: [] },
      { provide: WatchBuzzer, deps: [] },
      { provide: BuzzerActions, deps: [] },
      { provide: RoomStore, useValue: { online: () => of(true) } },
      { provide: Clock, useValue: { now: () => Date.now() } },
    ],
  });
  const seen: { round: BuzzerRound | null | undefined } = { round: undefined };
  injector
    .get(WatchBuzzer)
    .execute(CODE, uid)
    .subscribe((round) => (seen.round = round));
  const lockouts: { ids: readonly string[] } = { ids: [] };
  injector
    .get(WatchBuzzer)
    .lockouts(CODE)
    .subscribe((ids) => (lockouts.ids = ids));
  return { store: injector.get(BuzzerStore), actions: injector.get(BuzzerActions), seen, lockouts };
}

describe('a buzzer question', () => {
  it('shows every phone the same single winner, and starts again after a reset', async () => {
    const [host, ana, ben] = [phone('host'), phone('ana'), phone('ben')];
    const phones = [host, ana, ben];
    for (let question = 0; question < 3; question++) {
      await host.store.unlock(CODE, 'host', soon());
      await vi.waitFor(() => phones.forEach(({ seen }) => expect(seen.round).toBeTruthy()));

      const accepted = await Promise.all([
        ana.store.press(CODE, 'ana', ana.seen.round!.unlockedAt, ana.seen.round!.unlockedAt + 2),
        ben.store.press(CODE, 'ben', ben.seen.round!.unlockedAt, ben.seen.round!.unlockedAt + 1),
      ]);
      expect(accepted).toEqual([true, true]);
      await vi.waitFor(() =>
        phones.forEach(({ seen }) => expect(seen.round?.winnerId).toBe('ben')),
      );

      await host.store.reset(CODE);
      await vi.waitFor(() => phones.forEach(({ seen }) => expect(seen.round).toBeNull()));
    }
  });

  it('lets the host press as soon as the unlock is confirmed', async () => {
    const [host, ana] = [phone('host'), phone('ana')];
    await host.store.unlock(CODE, 'host', soon());
    const { unlockedAt } = host.seen.round!;
    expect(await host.store.press(CODE, 'host', unlockedAt, unlockedAt)).toBe(true);
    await vi.waitFor(() => expect(ana.seen.round?.winnerId).toBe('host'));
  });

  it('shows a press on the phone that pressed only once the server has it', async () => {
    const host = phone('host');
    await host.store.unlock(CODE, 'host', soon());
    const { unlockedAt } = host.seen.round!;
    const pressing = host.store.press(CODE, 'host', unlockedAt, unlockedAt);
    // A plain write would show up here straight away.
    expect(host.seen.round!.presses).toEqual([]);
    await pressing;
    expect(host.seen.round!.presses).toEqual([{ playerId: 'host', pressedAt: unlockedAt }]);
  });

  it('counts one press per player and round', async () => {
    const [host, ana] = [phone('host'), phone('ana')];
    await host.store.unlock(CODE, 'host', soon());
    const { unlockedAt } = host.seen.round!;
    expect(await ana.store.press(CODE, 'ana', unlockedAt, unlockedAt + 5)).toBe(true);
    expect(await ana.store.press(CODE, 'ana', unlockedAt, unlockedAt)).toBe(false);
  });

  it('locks a player out until the host resets', async () => {
    const [host, ana, ben] = [phone('host'), phone('ana'), phone('ben')];
    expect(await ana.store.lockOut(CODE, 'ana', Date.now())).toBe(true);
    await vi.waitFor(() => expect(ben.lockouts.ids).toEqual(['ana']));
    await host.store.unlock(CODE, 'host', soon());
    const { unlockedAt } = host.seen.round!;
    expect(await ana.store.press(CODE, 'ana', unlockedAt, unlockedAt)).toBe(false);
    await host.store.reset(CODE);
    await vi.waitFor(() => expect(ben.lockouts.ids).toEqual([]));
    expect(host.seen.round).toBeNull();

    await ana.store.lockOut(CODE, 'ana', Date.now());
    await host.store.clearLockouts(CODE);
    await host.store.unlock(CODE, 'host', soon());
    const next = host.seen.round!.unlockedAt;
    expect(await ana.store.press(CODE, 'ana', next, next)).toBe(true);
  });

  it('counts a press just after the unlock on a phone that still shows "Get ready"', async () => {
    const [host, ana] = [phone('host'), phone('ana')];
    await host.store.unlock(CODE, 'host', soon());
    const room = { code: CODE, type: 'buzzer', hostId: 'host', lastActiveAt: 0, players: [] };
    await vi.waitFor(() => expect(ana.seen.round).toBeTruthy());
    await vi.waitFor(() => expect(Date.now()).toBeGreaterThan(host.seen.round!.unlockedAt));
    await ana.actions.press(room, ana.seen.round!, false, [], 'ana');
    expect(ana.lockouts.ids).toEqual([]);
    await vi.waitFor(() => expect(host.seen.round?.winnerId).toBe('ana'));
  });

  it('reports a press for an earlier question as too late', async () => {
    const [host, ana] = [phone('host'), phone('ana')];
    await host.store.unlock(CODE, 'host', soon());
    await vi.waitFor(() => expect(ana.seen.round).toBeTruthy());
    const earlier = ana.seen.round!.unlockedAt;
    await host.store.reset(CODE);
    await host.store.unlock(CODE, 'host', soon());
    expect(await ana.store.press(CODE, 'ana', earlier, Date.now())).toBe(false);
    expect(host.seen.round?.winnerId).toBeNull();
  });
});
