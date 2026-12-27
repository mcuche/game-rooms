import '@angular/compiler';
import { Injector } from '@angular/core';
import { initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { ref, set } from 'firebase/database';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BuzzerStore } from '../../src/app/application/buzzer/buzzer-store';
import { WatchBuzzer } from '../../src/app/application/buzzer/watch-buzzer';
import { BuzzerRound } from '../../src/app/domain/buzzer-round';
import { FIREBASE } from '../../src/app/infrastructure/firebase-app';
import { FirebaseBuzzerStore } from '../../src/app/infrastructure/firebase-buzzer-store';

const CODE = 'ABCD';
let env: RulesTestEnvironment;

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
    ],
  });
  const seen: { round: BuzzerRound | null | undefined } = { round: undefined };
  injector
    .get(WatchBuzzer)
    .execute(CODE, uid)
    .subscribe((round) => (seen.round = round));
  return { store: injector.get(BuzzerStore), seen };
}

describe('a buzzer question', () => {
  it('shows every phone the same single winner, and starts again after a reset', async () => {
    const [host, ana, ben] = [phone('host'), phone('ana'), phone('ben')];
    const phones = [host, ana, ben];
    for (let question = 0; question < 3; question++) {
      await host.store.unlock(CODE, 'host');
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
    await host.store.unlock(CODE, 'host');
    const { unlockedAt } = host.seen.round!;
    expect(await host.store.press(CODE, 'host', unlockedAt, unlockedAt)).toBe(true);
    await vi.waitFor(() => expect(ana.seen.round?.winnerId).toBe('host'));
  });

  it('shows a press on the phone that pressed only once the server has it', async () => {
    const host = phone('host');
    await host.store.unlock(CODE, 'host');
    const { unlockedAt } = host.seen.round!;
    const pressing = host.store.press(CODE, 'host', unlockedAt, unlockedAt);
    // A plain write would show up here straight away.
    expect(host.seen.round!.presses).toEqual([]);
    await pressing;
    expect(host.seen.round!.presses).toEqual([{ playerId: 'host', pressedAt: unlockedAt }]);
  });

  it('counts one press per player and round', async () => {
    const [host, ana] = [phone('host'), phone('ana')];
    await host.store.unlock(CODE, 'host');
    const { unlockedAt } = host.seen.round!;
    expect(await ana.store.press(CODE, 'ana', unlockedAt, unlockedAt + 5)).toBe(true);
    expect(await ana.store.press(CODE, 'ana', unlockedAt, unlockedAt)).toBe(false);
  });

  it('reports a press for an earlier question as too late', async () => {
    const [host, ana] = [phone('host'), phone('ana')];
    await host.store.unlock(CODE, 'host');
    await vi.waitFor(() => expect(ana.seen.round).toBeTruthy());
    const earlier = ana.seen.round!.unlockedAt;
    await host.store.reset(CODE);
    await host.store.unlock(CODE, 'host');
    expect(await ana.store.press(CODE, 'ana', earlier, Date.now())).toBe(false);
    expect(host.seen.round?.winnerId).toBeNull();
  });
});
