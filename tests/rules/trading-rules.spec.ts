import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { get, ref, remove, serverTimestamp, set, update } from 'firebase/database';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const HOUR = 60 * 60 * 1000;
const ROOM = 'rooms/ABCD';
const RESOURCES = `${ROOM}/tradeResources`;
const OFFERS = `${ROOM}/tradeOffers`;
const OFFER = `${OFFERS}/o1`;
/** When the seeded replies came in. */
const REPLIED_AT = 1000;

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-game-rooms',
    database: { rules: readFileSync('database.rules.json', 'utf8') },
  });
});
beforeEach(() => env.clearDatabase());
afterAll(() => env.cleanup());

const as = (uid: string) => env.authenticatedContext(uid).database();
const signedOut = () => env.unauthenticatedContext().database();

const terms = { give: { r0: 2 }, want: { r1: 1 } };
const newOffer = (createdBy: string, extra = {}) => ({
  createdBy,
  createdAt: serverTimestamp(),
  ...terms,
  ...extra,
});
const accept = { repliedAt: REPLIED_AT };
const counter = { repliedAt: REPLIED_AT, ...terms };
const picked = { playerId: 'ana', repliedAt: REPLIED_AT };

/** Stores a value directly, without the rules. */
const force = (path: string, value: unknown) =>
  env.withSecurityRulesDisabled(async (context) => {
    await set(ref(context.database(), path), value);
  });

/** A trading room with resources r0 to r2, and an offer by "maker" unless told otherwise. */
async function seed({ type = 'trading', idleMs = 0, offer = {} as object | null } = {}) {
  const at = Date.now() - idleMs;
  const player = (name: string) => ({ name, joinedAt: at, awaySince: at });
  await force(ROOM, {
    type,
    hostId: 'host',
    createdAt: at,
    lastActiveAt: at,
    players: {
      host: player('Host'),
      maker: player('Maker'),
      ana: player('Ana'),
      ben: player('Ben'),
    },
    tradeResources: { r0: 'Wood', r1: 'Ore', r2: 'Wool' },
    ...(offer && {
      tradeOffers: { o1: { createdBy: 'maker', createdAt: at, ...terms, ...offer } },
    }),
  });
}

describe('choosing resources', () => {
  const choose = (uid: string, resources: unknown = { r0: 'Salt', r1: 'Fish' }) =>
    set(ref(as(uid), RESOURCES), resources);

  it('is for the host, in a trading room that has not expired', async () => {
    await seed({ offer: null });
    await assertFails(choose('ana'));
    await assertFails(set(ref(signedOut(), RESOURCES), { r0: 'Salt', r1: 'Fish' }));
    await assertSucceeds(choose('host'));
    await seed({ offer: null, type: 'buzzer' });
    await assertFails(choose('host'));
    await seed({ offer: null, idleMs: 13 * HOUR });
    await assertFails(choose('host'));
  });

  it('is refused while there are offers', async () => {
    await seed();
    await assertFails(choose('host'));
    await assertFails(set(ref(as('host'), `${RESOURCES}/r0`), 'Salt'));
    await assertFails(
      update(ref(as('host'), ROOM), {
        tradeResources: { r0: 'A', r1: 'B' },
        'tradeOffers/o1': null,
      }),
    );
    await assertSucceeds(remove(ref(as('host'), OFFER)));
    await assertSucceeds(choose('host'));
  });

  it('takes 2 to 10 names of 1 to 20 characters', async () => {
    await seed({ offer: null });
    const list = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_, i) => [`r${i}`, `Card ${i}`]));
    await assertSucceeds(choose('host', list(10)));
    await assertFails(choose('host', list(11)));
    await assertFails(choose('host', list(1)));
    await assertFails(choose('host', null));
    await assertFails(choose('host', 'Salt'));
    await assertFails(choose('host', { r0: 'Salt', r1: '' }));
    await assertFails(choose('host', { r0: 'Salt', r1: 'x'.repeat(21) }));
    await assertFails(choose('host', { r0: 'Salt', r1: 5 }));
    await assertFails(choose('host', { r0: 'Salt', r1: { name: 'Fish' } }));
    await assertFails(choose('host', { r0: 'Salt', r1: 'Fish', other: 'Wool' }));
    await assertFails(remove(ref(as('host'), `${RESOURCES}/r1`)));
  });
});

describe('posting offers', () => {
  const post = (uid: string, offer: unknown = newOffer(uid), id = 'o2') =>
    set(ref(as(uid), `${OFFERS}/${id}`), offer);

  it('is for every player in the room, as themselves, with several open', async () => {
    await seed();
    await assertSucceeds(post('ana'));
    await assertSucceeds(post('ana', newOffer('ana'), 'o3'));
    await assertSucceeds(post('host', newOffer('host'), 'o4'));
    await assertFails(post('ana', newOffer('ben'), 'o5'));
    await assertFails(post('stranger', newOffer('stranger'), 'o5'));
    await assertFails(set(ref(signedOut(), `${OFFERS}/o5`), newOffer('ana')));
  });

  it('needs a trading room that has not expired', async () => {
    await seed({ type: 'buzzer', offer: null });
    await assertFails(post('ana'));
    await seed({ idleMs: 13 * HOUR });
    await assertFails(post('ana'));
  });

  it('refuses faked times, unknown fields, and replies or a pick from the start', async () => {
    await seed();
    await assertFails(post('ana', newOffer('ana', { createdAt: Date.now() - HOUR })));
    await assertFails(post('ana', newOffer('ana', { note: 'hi' })));
    await assertFails(
      post('ana', newOffer('ana', { replies: { ben: { repliedAt: serverTimestamp() } } })),
    );
    await assertFails(post('ana', newOffer('ana', { picked: { ...picked, playerId: 'ben' } })));
  });

  it('needs whole amounts from 1 to 99 of the room’s resources on both sides', async () => {
    await seed();
    for (const amount of [0, -1, 1.5, 100, '2', true, { r0: 1 }]) {
      await assertFails(post('ana', newOffer('ana', { give: { r0: amount } })));
    }
    for (const side of [null, 3, { r9: 1 }, { wood: 1 }]) {
      await assertFails(post('ana', newOffer('ana', { give: side })));
      await assertFails(post('ana', newOffer('ana', { want: side })));
    }
    await assertSucceeds(post('ana', newOffer('ana', { give: { r0: 1, r2: 99 } })));
  });

  it('cannot be done in parts, or change an offer that is there', async () => {
    await seed();
    await assertFails(set(ref(as('ana'), `${OFFERS}/o2/createdBy`), 'ana'));
    await assertFails(post('maker', newOffer('maker'), 'o1'));
    await assertFails(set(ref(as('maker'), `${OFFER}/give/r0`), 1));
    await assertFails(remove(ref(as('maker'), `${OFFER}/give`)));
    await assertFails(set(ref(as('ana'), `${OFFER}/createdBy`), 'ana'));
  });
});

describe('replying', () => {
  const reply = (uid: string, extra: object = {}, target = uid) =>
    set(ref(as(uid), `${OFFER}/replies/${target}`), { repliedAt: serverTimestamp(), ...extra });
  const withdraw = (uid: string, target = uid) =>
    remove(ref(as(uid), `${OFFER}/replies/${target}`));

  it('lets every player but the creator accept or counter, as themselves', async () => {
    await seed();
    await assertFails(reply('maker'));
    await assertFails(reply('stranger'));
    await assertFails(reply('ana', {}, 'ben'));
    await assertFails(reply('maker', {}, 'ana'));
    await assertFails(
      set(ref(signedOut(), `${OFFER}/replies/ana`), { repliedAt: serverTimestamp() }),
    );
    await assertSucceeds(reply('ana'));
    await assertSucceeds(reply('ben', terms));
    await assertSucceeds(reply('host'));
  });

  it('allows one reply, which can be withdrawn but not edited', async () => {
    await seed({ offer: { replies: { ana: accept, ben: counter } } });
    await assertFails(reply('ana', terms));
    await assertFails(set(ref(as('ben'), `${OFFER}/replies/ben/give/r0`), 9));
    await assertFails(remove(ref(as('ben'), `${OFFER}/replies/ben/give`)));
    await assertFails(withdraw('maker', 'ana'));
    await assertFails(withdraw('host', 'ana'));
    await assertFails(withdraw('ben', 'ana'));
    await assertSucceeds(withdraw('ana'));
    await assertSucceeds(reply('ana', terms));
  });

  it('is closed once a reply is picked', async () => {
    await seed({ offer: { replies: { ana: accept, ben: counter }, picked } });
    await assertFails(reply('host'));
    await assertFails(withdraw('ana'));
    await assertFails(withdraw('ben'));
  });

  it('needs an offer, in a room that has not expired', async () => {
    await seed({ offer: null });
    await assertFails(reply('ana'));
    await seed({ idleMs: 13 * HOUR });
    await assertFails(reply('ana'));
  });

  it('refuses faked times, unknown fields and half or invalid counters', async () => {
    await seed();
    await assertFails(reply('ana', { repliedAt: Date.now() - HOUR }));
    await assertFails(reply('ana', { note: 'hi' }));
    await assertFails(reply('ana', { give: { r0: 1 } }));
    await assertFails(reply('ana', { want: { r0: 1 } }));
    await assertFails(reply('ana', { ...terms, give: 3 }));
    for (const amount of [0, 1.5, 100, '2']) {
      await assertFails(reply('ana', { ...terms, give: { r0: amount } }));
    }
    await assertFails(reply('ana', { ...terms, want: { r9: 1 } }));
    await assertFails(set(ref(as('ana'), `${OFFER}/replies/ana`), true));
    await assertFails(set(ref(as('ana'), `${OFFER}/replies/ana/give/r0`), 1));
  });
});

describe('picking', () => {
  const pick = (uid: string, value: unknown = picked) =>
    set(ref(as(uid), `${OFFER}/picked`), value);

  beforeEach(() => seed({ offer: { replies: { ana: accept, ben: counter } } }));

  it('is for the creator, once', async () => {
    await assertFails(pick('ana'));
    await assertFails(pick('host'));
    await assertFails(set(ref(signedOut(), `${OFFER}/picked`), picked));
    await assertSucceeds(pick('maker'));
    await assertFails(pick('maker', { ...picked, playerId: 'ben' }));
    await assertFails(remove(ref(as('maker'), `${OFFER}/picked`)));
  });

  it('takes a counter too', async () => {
    await assertSucceeds(pick('maker', { ...picked, playerId: 'ben' }));
  });

  it('refuses a reply that is missing or has changed', async () => {
    await assertFails(pick('maker', { ...picked, playerId: 'host' }));
    await assertFails(pick('maker', { ...picked, repliedAt: REPLIED_AT - 1 }));
    await assertSucceeds(remove(ref(as('ana'), `${OFFER}/replies/ana`)));
    await assertFails(pick('maker'));
    await assertSucceeds(
      set(ref(as('ana'), `${OFFER}/replies/ana`), { repliedAt: serverTimestamp(), ...terms }),
    );
    await assertFails(pick('maker'));
    const repliedAt = (await get(ref(as('maker'), `${OFFER}/replies/ana/repliedAt`))).val();
    await assertSucceeds(pick('maker', { playerId: 'ana', repliedAt }));
  });

  it('refuses incomplete picks, unknown fields and made-up replies', async () => {
    await assertFails(pick('maker', { playerId: 'ana' }));
    await assertFails(pick('maker', { repliedAt: REPLIED_AT }));
    await assertFails(pick('maker', { ...picked, note: 'hi' }));
    await assertFails(pick('maker', 'ana'));
    await assertFails(set(ref(as('maker'), `${OFFER}/picked/playerId`), 'ana'));
    await assertFails(
      update(ref(as('maker'), OFFER), {
        'replies/host': accept,
        picked: { ...picked, playerId: 'host' },
      }),
    );
  });

  it('is refused in an expired room', async () => {
    await force(`${ROOM}/lastActiveAt`, Date.now() - 13 * HOUR);
    await assertFails(pick('maker'));
  });
});

describe('finishing and cancelling', () => {
  const open = { replies: { ana: accept, ben: counter } };
  const agreed = { ...open, picked };
  const removeAs = (uid: string) => remove(ref(as(uid), OFFER));

  it('lets the creator and the host delete an open or agreed offer', async () => {
    for (const offer of [open, agreed]) {
      for (const uid of ['maker', 'host']) {
        await seed({ offer });
        await assertSucceeds(removeAs(uid));
      }
    }
  });

  it('lets another player delete it only if they were picked', async () => {
    await seed({ offer: open });
    await assertFails(removeAs('ana'));
    await seed({ offer: agreed });
    await assertFails(removeAs('ben'));
    await assertFails(removeAs('stranger'));
    await assertFails(remove(ref(signedOut(), OFFER)));
    await assertSucceeds(removeAs('ana'));
  });

  it('accepts a second Done after the first', async () => {
    await seed({ offer: agreed });
    await assertSucceeds(removeAs('ana'));
    await assertSucceeds(removeAs('maker'));
  });

  it('follows the host role when it changes hands', async () => {
    await seed({ offer: agreed });
    await force(`${ROOM}/hostId`, 'ben');
    await assertFails(removeAs('host'));
    await assertSucceeds(removeAs('ben'));
  });

  it('does not let anyone clear the whole board at once', async () => {
    await seed();
    await assertFails(remove(ref(as('host'), OFFERS)));
  });
});
