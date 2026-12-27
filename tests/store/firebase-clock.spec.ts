import '@angular/compiler';
import { DOCUMENT, Injector } from '@angular/core';
import { initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { get, ref } from 'firebase/database';
import { readFileSync } from 'node:fs';
import { lastValueFrom } from 'rxjs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Auth } from '../../src/app/application/auth';
import { FIREBASE } from '../../src/app/infrastructure/firebase-app';
import { FirebaseClock } from '../../src/app/infrastructure/firebase-clock';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-game-rooms',
    database: { rules: readFileSync('database.rules.json', 'utf8') },
  });
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => env.cleanup());

function clockFor(uid: string, playerId = uid): FirebaseClock {
  return Injector.create({
    providers: [
      { provide: FIREBASE, useValue: { database: env.authenticatedContext(uid).database() } },
      { provide: Auth, useValue: { playerId: async () => playerId } },
      { provide: DOCUMENT, useValue: new EventTarget() },
      { provide: FirebaseClock, deps: [] },
    ],
  }).get(FirebaseClock);
}
const measure = (clock: FirebaseClock) =>
  lastValueFrom(clock.measure(), { defaultValue: undefined });

/** Shifts the phone's clock after Firebase made its own estimate, which doesn't notice. */
function shiftPhoneClock(by: number): () => number {
  const realNow = Date.now.bind(Date);
  vi.spyOn(Date, 'now').mockImplementation(() => realNow() + by);
  return realNow;
}

describe('the synced clock', () => {
  it.each([60_000, -60_000])('corrects a phone clock that is %i ms off', async (shift) => {
    const clock = clockFor('ana');
    const serverNow = shiftPhoneClock(shift);
    await measure(clock);
    // The emulator runs on this machine, so its clock is the server's clock.
    expect(Math.abs(clock.now() - serverNow())).toBeLessThan(50);
  });

  it('leaves nothing behind in the database', async () => {
    await measure(clockFor('ana'));
    await vi.waitFor(async () => {
      const saved = await get(ref(env.authenticatedContext('ana').database(), 'clock/ana'));
      expect(saved.exists()).toBe(false);
    });
  });

  it('keeps the earlier estimate when measuring is refused', async () => {
    const clock = clockFor('ana', 'ben');
    const serverNow = Date.now.bind(Date);
    await expect(measure(clock)).rejects.toThrow();
    expect(Math.abs(clock.now() - serverNow())).toBeLessThan(500);
  });
});
