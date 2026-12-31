import { TestBed } from '@angular/core/testing';
import { BuzzerRound, COLLECTION_WINDOW_MS } from '../../domain/buzzer-round';
import { Room } from '../../domain/room';
import { createFakes } from '../../testing/fakes';
import { BuzzerActions } from './buzzer-actions';
import { WatchBuzzer } from './watch-buzzer';

const room: Room = { code: 'ABCD', type: 'buzzer', hostId: 'host', lastActiveAt: 0, players: [] };

describe('buzzer use cases', () => {
  let fakes: ReturnType<typeof createFakes>;
  let actions: BuzzerActions;

  beforeEach(() => {
    vi.useFakeTimers();
    fakes = createFakes();
    TestBed.configureTestingModule({ providers: fakes.providers });
    actions = TestBed.inject(BuzzerActions);
  });

  afterEach(() => vi.useRealTimers());

  const endWindow = () => vi.advanceTimersByTimeAsync(COLLECTION_WINDOW_MS);
  const watchAs = (playerId: string) => {
    const rounds: (BuzzerRound | null)[] = [];
    const subscription = TestBed.inject(WatchBuzzer)
      .execute('ABCD', playerId)
      .subscribe((round) => rounds.push(round));
    return { rounds, stop: () => subscription.unsubscribe() };
  };
  const press = (playerId: string) => {
    const round = fakes.buzzer.round.value;
    const opened = round !== null && fakes.clock.time >= round.unlockedAt;
    return actions.press(room, round, opened, fakes.buzzer.lockouts.value, playerId);
  };
  /** Unlocks, and waits until the buzzers open. */
  const unlock = async (inRoom = room) => {
    await actions.unlock(inRoom, inRoom.hostId);
    fakes.clock.time = fakes.buzzer.round.value!.unlockedAt;
  };

  it('plays a question: unlock, press, winner, reset', async () => {
    const { rounds } = watchAs('host');
    await unlock();
    await press('ana');
    await press('ben');
    expect(rounds.at(-1)?.winnerId).toBeNull();
    await endWindow();
    expect(rounds.at(-1)?.winnerId).toBe('ana');
    await actions.reset(room, 'host');
    expect(rounds.at(-1)).toBeNull();
  });

  it('picks a winner in every round', async () => {
    watchAs('host');
    for (const player of ['ana', 'ben']) {
      await unlock();
      await press(player);
      await endWindow();
      expect(fakes.buzzer.round.value?.winnerId).toBe(player);
      await actions.reset(room, 'host');
      fakes.clock.time += 1;
    }
  });

  it('does not pick a winner on other phones', async () => {
    watchAs('ana');
    await unlock();
    await press('ana');
    await endWindow();
    expect(fakes.buzzer.round.value?.winnerId).toBeNull();
  });

  it('gives the win to an earlier press that arrives later, within the window', async () => {
    watchAs('host');
    await unlock();
    const { unlockedAt } = fakes.buzzer.round.value!;
    await fakes.buzzer.press('ABCD', 'ana', unlockedAt, unlockedAt + 50);
    await vi.advanceTimersByTimeAsync(COLLECTION_WINDOW_MS - 1);
    await fakes.buzzer.press('ABCD', 'ben', unlockedAt, unlockedAt + 40);
    expect(fakes.buzzer.round.value?.winnerId).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(fakes.buzzer.round.value?.winnerId).toBe('ben');
    expect(await fakes.buzzer.press('ABCD', 'cas', unlockedAt, unlockedAt + 10)).toBe(false);
    expect(fakes.buzzer.round.value?.winnerId).toBe('ben');
  });

  it('starts a full window for the next question after a reset', async () => {
    watchAs('host');
    await unlock();
    await press('ana');
    await vi.advanceTimersByTimeAsync(COLLECTION_WINDOW_MS - 1);
    await actions.reset(room, 'host');
    fakes.clock.time += 1;
    await unlock();
    await press('ben');
    await vi.advanceTimersByTimeAsync(COLLECTION_WINDOW_MS - 1);
    expect(fakes.buzzer.round.value?.winnerId).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(fakes.buzzer.round.value?.winnerId).toBe('ben');
  });

  it('saves no winner after a reset, a host change or leaving', async () => {
    const save = vi.spyOn(fakes.buzzer, 'saveWinner');
    const { stop } = watchAs('host');
    await unlock();
    await press('ana');
    await actions.reset(room, 'host');
    await endWindow();

    fakes.clock.time += 1;
    await unlock();
    await press('ana');
    // The new host resets and unlocks their own round.
    fakes.clock.time += 1;
    await unlock({ ...room, hostId: 'ben' });
    await endWindow();

    fakes.clock.time += 1;
    await unlock();
    await press('ana');
    stop();
    await endWindow();
    expect(save).not.toHaveBeenCalled();
  });

  it('lets the host press and win', async () => {
    watchAs('host');
    await unlock();
    await press('host');
    fakes.clock.time += 1;
    await press('ana');
    await endWindow();
    expect(fakes.buzzer.round.value?.winnerId).toBe('host');
  });

  it('times a press when the finger goes down, not when the connection is back', async () => {
    await unlock();
    const start = fakes.clock.time;
    fakes.store.isOnline.next(false);
    fakes.clock.time = start + 20;
    const pressing = press('ana');
    fakes.clock.time = start + 900;
    fakes.store.isOnline.next(true);
    await pressing;
    expect(fakes.buzzer.round.value?.presses).toEqual([{ playerId: 'ana', pressedAt: start + 20 }]);
  });

  it('picks from the saved presses when the same host comes back', async () => {
    await unlock();
    await press('ana');
    fakes.clock.time += 1;
    await press('ben');
    watchAs('host');
    await endWindow();
    expect(fakes.buzzer.round.value?.winnerId).toBe('ana');
  });

  it('does not retry forever when saving the winner is refused', async () => {
    const save = vi.spyOn(fakes.buzzer, 'saveWinner').mockRejectedValue(new Error('refused'));
    watchAs('host');
    await unlock();
    await press('ana');
    await endWindow();
    fakes.buzzer.round.next({ ...fakes.buzzer.round.value! });
    await endWindow();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('locks out only those who press early, including the host, until a reset', async () => {
    watchAs('host');
    await press('ana');
    await press('host');
    expect(fakes.buzzer.lockouts.value).toEqual(['ana', 'host']);
    fakes.clock.time += 1;
    await unlock();
    await press('ana');
    await press('host');
    await press('ben');
    await endWindow();
    expect(fakes.buzzer.round.value?.presses.map((p) => p.playerId)).toEqual(['ben']);
    expect(fakes.buzzer.round.value?.winnerId).toBe('ben');

    await actions.reset(room, 'host');
    expect(fakes.buzzer.lockouts.value).toEqual([]);
    fakes.clock.time += 1;
    await unlock();
    await press('ana');
    await endWindow();
    expect(fakes.buzzer.round.value?.winnerId).toBe('ana');
  });

  it('lets the host clear lockouts during a question', async () => {
    await press('ana');
    fakes.clock.time += 1;
    await unlock();
    await actions.clearLockouts(room, 'ana');
    expect(fakes.buzzer.lockouts.value).toEqual(['ana']);
    await actions.clearLockouts(room, 'host');
    await press('ana');
    expect(fakes.buzzer.round.value?.presses).toHaveLength(1);
  });

  it('goes by the press time when this phone has not heard about the unlock yet', async () => {
    await unlock();
    const { unlockedAt } = fakes.buzzer.round.value!;
    fakes.clock.time = unlockedAt + 5;
    await actions.press(room, null, false, [], 'ana');
    expect(fakes.buzzer.lockouts.value).toEqual([]);
    expect(fakes.buzzer.round.value?.presses).toEqual([
      { playerId: 'ana', pressedAt: unlockedAt + 5 },
    ]);
    fakes.clock.time = unlockedAt - 5;
    await actions.press(room, null, false, [], 'ben');
    expect(fakes.buzzer.lockouts.value).toEqual(['ben']);
    expect(fakes.buzzer.round.value?.presses).toHaveLength(1);
  });

  it('opens the buzzers 2 to 5 seconds after the unlock, at the same time on every phone', async () => {
    const random = vi.spyOn(Math, 'random');
    for (const [value, delay] of [
      [0, 2000],
      [0.5, 3500],
    ]) {
      random.mockReturnValue(value);
      const start = fakes.clock.time;
      await actions.unlock(room, 'host');
      const { unlockedAt } = fakes.buzzer.round.value!;
      expect(unlockedAt).toBe(start + delay);

      const opened = vi.fn();
      TestBed.inject(WatchBuzzer).opening(unlockedAt).subscribe(opened);
      fakes.clock.time = unlockedAt - 1;
      await vi.advanceTimersByTimeAsync(300);
      expect(opened).not.toHaveBeenCalled();
      fakes.clock.time = unlockedAt;
      await vi.advanceTimersByTimeAsync(1);
      expect(opened).toHaveBeenCalledExactlyOnceWith(unlockedAt);
      await actions.reset(room, 'host');
    }
    random.mockRestore();
  });

  it('locks out a player who presses while getting ready', async () => {
    await actions.unlock(room, 'host');
    fakes.clock.time = fakes.buzzer.round.value!.unlockedAt - 1;
    await press('ana');
    expect(fakes.buzzer.lockouts.value).toEqual(['ana']);
    fakes.clock.time += 1;
    await press('ana');
    await press('ben');
    expect(fakes.buzzer.round.value?.presses.map((p) => p.playerId)).toEqual(['ben']);
  });

  it('counts a press after opening on a phone that still shows "Get ready"', async () => {
    await unlock();
    await actions.press(room, fakes.buzzer.round.value, false, [], 'ana');
    expect(fakes.buzzer.lockouts.value).toEqual([]);
    expect(fakes.buzzer.round.value?.presses).toHaveLength(1);
  });

  it('keeps unlock and reset for the host', async () => {
    await actions.unlock(room, 'ana');
    expect(fakes.buzzer.round.value).toBeNull();
    await unlock();
    await actions.reset(room, 'ana');
    expect(fakes.buzzer.round.value).not.toBeNull();
  });
});
