import '@angular/compiler';
import { Injector } from '@angular/core';
import { initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { ref, set } from 'firebase/database';
import { readFileSync } from 'node:fs';
import { of } from 'rxjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomStore } from '../../src/app/application/room-store';
import { TradingActions } from '../../src/app/application/trading/trading-actions';
import { TradingStore } from '../../src/app/application/trading/trading-store';
import { TradingBoard, WatchTrading } from '../../src/app/application/trading/watch-trading';
import { Room } from '../../src/app/domain/room';
import { FIREBASE } from '../../src/app/infrastructure/firebase-app';
import { FirebaseTradingStore } from '../../src/app/infrastructure/firebase-trading-store';

const CODE = 'ABCD';
const room: Room = { code: CODE, type: 'trading', hostId: 'host', lastActiveAt: 0, players: [] };
const terms = { give: { r0: 2 }, want: { r1: 1 } };
const counterTerms = { give: { r0: 1, r1: 1 }, want: { r2: 3 } };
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
      type: 'trading',
      hostId: 'host',
      createdAt: now,
      lastActiveAt: now,
      players: { host: player('Hana'), ana: player('Ana'), ben: player('Ben') },
    });
  });
});
afterAll(() => env.cleanup());

/** A phone in the room, with the latest board it has seen. */
function phone(uid: string) {
  const injector = Injector.create({
    providers: [
      { provide: FIREBASE, useValue: { database: env.authenticatedContext(uid).database() } },
      { provide: TradingStore, useClass: FirebaseTradingStore, deps: [] },
      { provide: WatchTrading, deps: [] },
      { provide: TradingActions, deps: [] },
      { provide: RoomStore, useValue: { online: () => of(true) } },
    ],
  });
  const seen: { board: TradingBoard } = { board: { resources: [], offers: [] } };
  injector
    .get(WatchTrading)
    .execute(CODE)
    .subscribe((board) => (seen.board = board));
  return { store: injector.get(TradingStore), actions: injector.get(TradingActions), seen };
}

type Phone = ReturnType<typeof phone>;
const offersOn = ({ seen }: Phone) => seen.board.offers;

/** Three phones that all see the resources. */
async function start() {
  const [host, ana, ben] = [phone('host'), phone('ana'), phone('ben')];
  const names = ['Wood', 'Ore', 'Wool'];
  expect(await host.actions.chooseResources(room, host.seen.board, names, 'host')).toBe(true);
  await vi.waitFor(() =>
    [host, ana, ben].forEach(({ seen }) =>
      expect(seen.board.resources.map(({ name }) => name)).toEqual(names),
    ),
  );
  return { host, ana, ben };
}

describe('a trade', () => {
  it('goes from offer to done on every phone', async () => {
    const { host, ana, ben } = await start();
    const phones = [host, ana, ben];
    expect(await ana.actions.post(room, ana.seen.board, terms, 'ana')).toBe(true);
    await vi.waitFor(() => phones.forEach((p) => expect(offersOn(p)).toHaveLength(1)));
    expect(offersOn(ben)[0]).toMatchObject({ createdBy: 'ana', terms, replies: [], picked: null });

    expect(await host.actions.accept(room, offersOn(host)[0], 'host')).toBe(true);
    const counter = ben.actions.counter(
      room,
      ben.seen.board,
      offersOn(ben)[0],
      counterTerms,
      'ben',
    );
    expect(await counter).toBe(true);
    await vi.waitFor(() =>
      expect(offersOn(ana)[0].replies).toMatchObject([
        { playerId: 'host', counter: null },
        { playerId: 'ben', counter: counterTerms },
      ]),
    );

    const [offer] = offersOn(ana);
    expect(await ana.actions.pick(room, offer, offer.replies[1], 'ana')).toBe(true);
    await vi.waitFor(() =>
      phones.forEach((p) => expect(offersOn(p)[0].picked?.playerId).toBe('ben')),
    );

    // Both sides tap Done.
    const done = [
      ana.actions.finish(room, offersOn(ana)[0], 'ana'),
      ben.actions.finish(room, offersOn(ben)[0], 'ben'),
    ];
    expect(await Promise.all(done)).toEqual([true, true]);
    await vi.waitFor(() => phones.forEach((p) => expect(offersOn(p)).toEqual([])));
  });

  it('refuses a pick when the counter changed in the meantime', async () => {
    const { ana, ben } = await start();
    await ana.store.postOffer(CODE, 'ana', terms);
    const { id } = offersOn(ana)[0];
    await ben.store.reply(CODE, id, 'ben', terms);
    await vi.waitFor(() => expect(offersOn(ana)[0].replies).toHaveLength(1));
    const [seen] = offersOn(ana)[0].replies;

    expect(await ben.store.withdraw(CODE, id, 'ben')).toBe(true);
    expect(await ben.store.reply(CODE, id, 'ben', counterTerms)).toBe(true);
    expect(await ana.store.pick(CODE, id, seen)).toBe(false);
    await vi.waitFor(() => {
      expect(offersOn(ana)[0].picked).toBeNull();
      expect(offersOn(ana)[0].replies[0]?.counter).toEqual(counterTerms);
    });
  });

  it('reports replies and withdrawals that come too late', async () => {
    const { host, ana, ben } = await start();
    await ana.store.postOffer(CODE, 'ana', terms);
    const { id } = offersOn(ana)[0];
    await ben.store.reply(CODE, id, 'ben', null);
    await vi.waitFor(() => expect(offersOn(ana)[0].replies).toHaveLength(1));
    expect(await ana.store.pick(CODE, id, offersOn(ana)[0].replies[0])).toBe(true);
    expect(await ben.store.withdraw(CODE, id, 'ben')).toBe(false);
    expect(await host.store.reply(CODE, id, 'host', null)).toBe(false);

    expect(await host.store.deleteOffer(CODE, id)).toBe(true);
    expect(await ben.store.reply(CODE, id, 'ben', null)).toBe(false);
    await vi.waitFor(() => expect(offersOn(ben)).toEqual([]));
  });

  it('keeps new offers at the bottom and the resources fixed while there are any', async () => {
    const { host, ana, ben } = await start();
    await ana.store.postOffer(CODE, 'ana', terms);
    await ben.store.postOffer(CODE, 'ben', terms);
    await ana.store.postOffer(CODE, 'ana', counterTerms);
    await vi.waitFor(() =>
      [host, ana, ben].forEach((p) =>
        expect(offersOn(p).map((offer) => offer.createdBy)).toEqual(['ana', 'ben', 'ana']),
      ),
    );
    expect(await host.store.saveResources(CODE, host.seen.board.resources)).toBe(false);
  });
});
