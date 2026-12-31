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

const newRoom = (hostId: string) => ({
  type: 'buzzer',
  hostId,
  createdAt: serverTimestamp(),
  lastActiveAt: serverTimestamp(),
  players: {
    [hostId]: { name: 'Host', joinedAt: serverTimestamp(), awaySince: serverTimestamp() },
  },
});

/** Stores a room directly, without the rules. */
async function seed({ hostAwayMs = 0, idleMs = 0, hostConnected = false } = {}): Promise<void> {
  const now = Date.now();
  const connected = { awaySince: now - HOUR, connections: { c1: true } };
  await env.withSecurityRulesDisabled(async (context) => {
    await set(ref(context.database(), ROOM), {
      type: 'buzzer',
      hostId: 'host',
      createdAt: now - idleMs,
      lastActiveAt: now - idleMs,
      players: {
        host: {
          name: 'Host',
          joinedAt: now - idleMs,
          ...(hostConnected ? connected : { awaySince: now - hostAwayMs }),
        },
        guest: { name: 'Guest', joinedAt: now - idleMs, ...connected },
        sleeper: { name: 'Sleeper', joinedAt: now - idleMs, awaySince: now },
      },
    });
  });
}

describe('reading', () => {
  beforeEach(() => seed());

  it('needs sign-in and the room code', async () => {
    await assertSucceeds(get(ref(as('anyone'), ROOM)));
    await assertFails(get(ref(env.unauthenticatedContext().database(), ROOM)));
    await assertFails(get(ref(as('anyone'), 'rooms')));
  });
});

describe('creating and deleting rooms', () => {
  it('lets a player create a room with themselves as host', async () => {
    await assertFails(set(ref(as('guest'), ROOM), newRoom('host')));
    await assertSucceeds(set(ref(as('host'), ROOM), newRoom('host')));
  });

  it('refuses bad codes, unknown fields and faked times', async () => {
    const db = as('host');
    await assertFails(set(ref(db, 'rooms/ABCO'), newRoom('host')));
    await assertFails(set(ref(db, ROOM), { ...newRoom('host'), extra: 1 }));
    await assertFails(set(ref(db, ROOM), { ...newRoom('host'), lastActiveAt: Date.now() + HOUR }));
  });

  it('replaces only expired rooms', async () => {
    await seed({ idleMs: 11 * HOUR });
    await assertFails(set(ref(as('other'), ROOM), newRoom('other')));
    await seed({ idleMs: 13 * HOUR });
    await assertSucceeds(set(ref(as('other'), ROOM), newRoom('other')));
  });

  it('lets only the host delete an open room', async () => {
    await seed();
    await assertFails(remove(ref(as('guest'), ROOM)));
    await assertSucceeds(remove(ref(as('host'), ROOM)));
  });
});

describe('players', () => {
  const join = (uid: string, target = uid, name = 'New') =>
    update(ref(as(uid), ROOM), {
      lastActiveAt: serverTimestamp(),
      [`players/${target}/name`]: name,
      [`players/${target}/joinedAt`]: serverTimestamp(),
      [`players/${target}/awaySince`]: serverTimestamp(),
    });

  it('can join as themselves only', async () => {
    await seed();
    await assertSucceeds(join('new'));
    await assertFails(join('new', 'guest'));
  });

  it('need a valid name', async () => {
    await seed();
    await assertFails(join('new', 'new', ''));
    await assertFails(join('new', 'new', 'x'.repeat(21)));
  });

  it('cannot join a missing or expired room', async () => {
    await assertFails(join('new'));
    await seed({ idleMs: 13 * HOUR });
    await assertFails(join('new'));
  });

  it('can connect and disconnect', async () => {
    await seed();
    const player = ref(as('sleeper'), `${ROOM}/players/sleeper`);
    await assertSucceeds(update(player, { 'connections/c2': true }));
    await assertSucceeds(update(player, { 'connections/c2': null, awaySince: serverTimestamp() }));
  });

  it('cannot leave a stray record behind after the room is deleted', async () => {
    await assertFails(
      update(ref(as('guest'), `${ROOM}/players/guest`), {
        'connections/c1': null,
        awaySince: serverTimestamp(),
      }),
    );
  });

  it('cannot keep a room alive without joining it', async () => {
    await seed();
    await assertFails(set(ref(as('stranger'), `${ROOM}/lastActiveAt`), serverTimestamp()));
  });
});

describe('taking over as host', () => {
  const claim = (uid: string, hostId = uid) => set(ref(as(uid), `${ROOM}/hostId`), hostId);

  it('works once the host has been away for 30 seconds', async () => {
    await seed({ hostAwayMs: 20_000 });
    await assertFails(claim('guest'));
    await seed({ hostAwayMs: 31_000 });
    await assertSucceeds(claim('guest'));
  });

  it('is refused while the host is connected', async () => {
    await seed({ hostConnected: true });
    await assertFails(claim('guest'));
  });

  it('is refused for strangers, away players and on behalf of others', async () => {
    await seed({ hostAwayMs: 31_000 });
    await assertFails(claim('stranger'));
    await assertFails(claim('sleeper'));
    await assertFails(claim('guest', 'sleeper'));
  });
});

describe('measuring the clock', () => {
  const stamp = (uid: string, value: unknown = serverTimestamp(), target = uid) =>
    set(ref(as(uid), `clock/${target}`), value);

  it('lets players write, read and delete only their own entry', async () => {
    await assertSucceeds(stamp('guest'));
    await assertSucceeds(stamp('guest'));
    await assertSucceeds(get(ref(as('guest'), 'clock/guest')));
    await assertFails(stamp('other', serverTimestamp(), 'guest'));
    await assertFails(get(ref(as('other'), 'clock/guest')));
    await assertFails(remove(ref(as('other'), 'clock/guest')));
    await assertFails(get(ref(as('guest'), 'clock')));
    await assertFails(set(ref(env.unauthenticatedContext().database(), 'clock/x'), 1));
    await assertSucceeds(remove(ref(as('guest'), 'clock/guest')));
  });

  it('takes only the server’s time', async () => {
    await assertFails(stamp('guest', Date.now() - HOUR));
    await assertFails(stamp('guest', 'now'));
    await assertFails(stamp('guest', { at: serverTimestamp() }));
  });
});

describe('buzzer', () => {
  const BUZZER = `${ROOM}/buzzer`;
  const unlock = (uid: string, extra = {}) =>
    set(ref(as(uid), BUZZER), { unlockedAt: serverTimestamp(), openedBy: uid, ...extra });
  const press = (uid: string, unlockedAt: number, target = uid, pressedAt: unknown = null) =>
    set(ref(as(uid), `${BUZZER}/presses/${target}`), {
      unlockedAt,
      pressedAt: pressedAt ?? serverTimestamp(),
    });
  const win = (uid: string, winnerId: string) => set(ref(as(uid), `${BUZZER}/winnerId`), winnerId);

  /** Unlocks as the host and returns the round's time. */
  async function openRound(): Promise<number> {
    await assertSucceeds(unlock('host'));
    return (await get(ref(as('host'), `${BUZZER}/unlockedAt`))).val();
  }

  it('lets only the host unlock and reset', async () => {
    await seed();
    await assertFails(unlock('guest'));
    await openRound();
    await assertFails(remove(ref(as('guest'), BUZZER)));
    await assertSucceeds(remove(ref(as('host'), BUZZER)));
  });

  it('refuses to unlock with a head start, over a running round or in an expired room', async () => {
    await seed();
    await assertFails(unlock('host', { winnerId: 'guest' }));
    await assertFails(unlock('host', { presses: { guest: { unlockedAt: 1, pressedAt: 1 } } }));
    await assertFails(unlock('host', { unlockedAt: Date.now() - HOUR }));
    await openRound();
    await assertFails(unlock('host'));
    await seed({ idleMs: 13 * HOUR });
    await assertFails(unlock('host'));
  });

  it('lets the host open the buzzers a few seconds later, but not much later', async () => {
    await seed();
    await assertFails(unlock('host', { unlockedAt: Date.now() + 9_000 }));
    await assertFails(unlock('host', { unlockedAt: 'soon' }));
    await assertSucceeds(unlock('host', { unlockedAt: Date.now() + 5_000 }));
  });

  it('refuses presses until the buzzers open, and counts them as early', async () => {
    await seed();
    const opensAt = Date.now() + 5_000;
    await assertSucceeds(unlock('host', { unlockedAt: opensAt }));
    await assertFails(press('guest', opensAt));
    await assertFails(press('guest', opensAt, 'guest', opensAt));
    await assertSucceeds(lockOut('guest', Date.now()));
  });

  it('is only for buzzer rooms', async () => {
    await seed();
    await env.withSecurityRulesDisabled(async (context) => {
      await set(ref(context.database(), `${ROOM}/type`), 'trading');
    });
    await assertFails(unlock('host'));
  });

  it('lets each player press once, for themselves, including the host', async () => {
    await seed();
    await assertFails(press('guest', 1));
    const round = await openRound();
    await assertFails(press('guest', round, 'sleeper'));
    await assertFails(press('stranger', round));
    await assertSucceeds(press('host', round));
    await assertSucceeds(press('guest', round));
    await assertFails(press('guest', round));
    await assertFails(remove(ref(as('guest'), `${BUZZER}/presses/guest`)));
  });

  it('refuses press times before the unlock, too far in the future or not a number', async () => {
    await seed();
    const round = await openRound();
    await assertFails(press('guest', round, 'guest', round - 1));
    await assertFails(press('guest', round, 'guest', Date.now() + 5_000));
    await assertFails(press('guest', round, 'guest', String(round)));
    await assertSucceeds(press('guest', round, 'guest', round));
    await assertSucceeds(press('sleeper', round, 'sleeper', Date.now() + 500));
  });

  it('refuses a press for an earlier question', async () => {
    await seed();
    const round = await openRound();
    await assertFails(press('guest', round - 1));
  });

  it('lets only the host save one winner, who must have pressed', async () => {
    await seed();
    const round = await openRound();
    await assertFails(win('host', 'guest'));
    await assertSucceeds(press('guest', round));
    await assertFails(win('guest', 'guest'));
    await assertFails(win('host', 'sleeper'));
    await assertSucceeds(win('host', 'guest'));
    await assertFails(press('sleeper', round));
    await assertFails(win('host', 'guest'));
  });

  it('stops the round when the host changes, until the new host resets', async () => {
    await seed();
    const round = await openRound();
    await assertSucceeds(press('guest', round));
    await env.withSecurityRulesDisabled(async (context) => {
      await set(ref(context.database(), `${ROOM}/hostId`), 'guest');
    });
    await assertFails(press('sleeper', round));
    await assertFails(win('host', 'guest'));
    await assertFails(win('guest', 'guest'));
    await assertSucceeds(remove(ref(as('guest'), BUZZER)));
    await assertSucceeds(unlock('guest'));
  });

  const LOCKOUTS = `${ROOM}/buzzerLockouts`;
  const lockOut = (uid: string, pressedAt: unknown, target = uid) =>
    set(ref(as(uid), `${LOCKOUTS}/${target}`), pressedAt);

  it('lets players lock out only themselves, once, in a buzzer room they joined', async () => {
    await seed();
    await assertFails(lockOut('guest', Date.now(), 'sleeper'));
    await assertFails(lockOut('stranger', Date.now()));
    await assertFails(lockOut('guest', 'now'));
    await assertFails(lockOut('guest', Date.now() + 5_000));
    await assertSucceeds(lockOut('guest', Date.now()));
    await assertSucceeds(lockOut('host', Date.now()));
    await assertFails(lockOut('guest', Date.now()));
    await seed({ idleMs: 13 * HOUR });
    await assertFails(lockOut('guest', Date.now()));
    await seed();
    await env.withSecurityRulesDisabled(async (context) => {
      await set(ref(context.database(), `${ROOM}/type`), 'trading');
    });
    await assertFails(lockOut('guest', Date.now()));
  });

  it('goes by the press time once the buzzers are unlocked', async () => {
    await seed();
    const round = await openRound();
    await assertFails(lockOut('guest', round));
    await assertSucceeds(lockOut('guest', round - 1));
  });

  it('refuses presses from players who are locked out, until the host clears it', async () => {
    await seed();
    await assertSucceeds(lockOut('guest', Date.now() - 1));
    const round = await openRound();
    await assertFails(press('guest', round));
    await assertSucceeds(press('sleeper', round));
    await assertFails(remove(ref(as('guest'), LOCKOUTS)));
    await assertFails(remove(ref(as('guest'), `${LOCKOUTS}/guest`)));
    await assertSucceeds(remove(ref(as('host'), LOCKOUTS)));
    await assertSucceeds(press('guest', round));
  });

  it('lets only the host reset the round and the lockouts together', async () => {
    await seed();
    await assertSucceeds(lockOut('guest', Date.now() - 1));
    await openRound();
    const reset = { buzzer: null, buzzerLockouts: null };
    await assertFails(update(ref(as('guest'), ROOM), reset));
    await assertSucceeds(update(ref(as('host'), ROOM), reset));
  });
});
