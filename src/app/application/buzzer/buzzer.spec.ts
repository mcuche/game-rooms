import { TestBed } from '@angular/core/testing';
import { BuzzerRound } from '../../domain/buzzer-round';
import { Room } from '../../domain/room';
import { createFakes } from '../../testing/fakes';
import { BuzzerActions } from './buzzer-actions';
import { WatchBuzzer } from './watch-buzzer';

const room: Room = { code: 'ABCD', type: 'buzzer', hostId: 'host', lastActiveAt: 0, players: [] };

describe('buzzer use cases', () => {
  let fakes: ReturnType<typeof createFakes>;
  let actions: BuzzerActions;

  beforeEach(() => {
    fakes = createFakes();
    TestBed.configureTestingModule({ providers: fakes.providers });
    actions = TestBed.inject(BuzzerActions);
  });

  const watchAs = (playerId: string) => {
    const rounds: (BuzzerRound | null)[] = [];
    TestBed.inject(WatchBuzzer)
      .execute('ABCD', playerId)
      .subscribe((round) => rounds.push(round));
    return rounds;
  };
  const press = (playerId: string) => actions.press(room, fakes.buzzer.round.value, playerId);

  it('plays a question: unlock, press, winner, reset', async () => {
    const rounds = watchAs('host');
    await actions.unlock(room, 'host');
    await press('ana');
    await press('ben');
    expect(rounds.map((round) => round?.winnerId)).toEqual([undefined, null, null, 'ana']);
    await actions.reset(room, 'host');
    expect(rounds.at(-1)).toBeNull();
  });

  it('picks a winner in every round', async () => {
    watchAs('host');
    for (const player of ['ana', 'ben']) {
      await actions.unlock(room, 'host');
      await press(player);
      expect(fakes.buzzer.round.value?.winnerId).toBe(player);
      await actions.reset(room, 'host');
      fakes.clock.time += 1;
    }
  });

  it('does not pick a winner on other phones', async () => {
    watchAs('ana');
    await actions.unlock(room, 'host');
    await press('ana');
    expect(fakes.buzzer.round.value?.winnerId).toBeNull();
  });

  it('picks from the saved presses when the same host comes back', async () => {
    await actions.unlock(room, 'host');
    await press('ana');
    fakes.clock.time += 1;
    await press('ben');
    watchAs('host');
    expect(fakes.buzzer.round.value?.winnerId).toBe('ana');
  });

  it('does not retry forever when saving the winner is refused', async () => {
    const save = vi.spyOn(fakes.buzzer, 'saveWinner').mockRejectedValue(new Error('refused'));
    watchAs('host');
    await actions.unlock(room, 'host');
    await press('ana');
    fakes.buzzer.round.next({ ...fakes.buzzer.round.value! });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('keeps unlock and reset for the host', async () => {
    await actions.unlock(room, 'ana');
    expect(fakes.buzzer.round.value).toBeNull();
    await actions.unlock(room, 'host');
    await actions.reset(room, 'ana');
    expect(fakes.buzzer.round.value).not.toBeNull();
  });
});
