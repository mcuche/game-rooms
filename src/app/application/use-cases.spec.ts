import { TestBed } from '@angular/core/testing';
import { HOST_AWAY_LIMIT_MS, ROOM_EXPIRY_MS } from '../domain/room';
import { createFakes } from '../testing/fakes';
import { ClaimHost } from './claim-host';
import { CreateRoom } from './create-room';
import { JoinRoom } from './join-room';
import { RoomState, WatchRoom } from './watch-room';

describe('room use cases', () => {
  let fakes: ReturnType<typeof createFakes>;

  beforeEach(() => {
    fakes = createFakes();
    TestBed.configureTestingModule({ providers: fakes.providers });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function createRoomAsHost(): Promise<string> {
    fakes.auth.id = 'host';
    const code = await TestBed.inject(CreateRoom).execute('buzzer', 'Hana');
    fakes.auth.id = 'me';
    return code;
  }

  describe('CreateRoom', () => {
    it('makes the creator the host and only player', async () => {
      const code = await createRoomAsHost();
      const room = await fakes.store.get(code);
      expect(room).toMatchObject({ type: 'buzzer', hostId: 'host' });
      expect(room?.players.map((player) => player.name)).toEqual(['Hana']);
    });

    it('tries another code when the first is taken', async () => {
      const random = vi.spyOn(Math, 'random').mockReturnValue(0);
      expect(await createRoomAsHost()).toBe('AAAA');
      for (let i = 0; i < 4; i++) {
        random.mockReturnValueOnce(0);
      }
      random.mockReturnValue(0.99);
      expect(await createRoomAsHost()).toBe('ZZZZ');
    });

    it('gives up instead of looping when every code is taken', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0);
      await createRoomAsHost();
      await expect(createRoomAsHost()).rejects.toThrow('No free room code');
    });

    it("deletes the host's previous room", async () => {
      const first = await createRoomAsHost();
      const second = await createRoomAsHost();
      expect([...fakes.store.rooms.value.keys()]).toEqual([second]);
      expect(first).not.toBe(second);
    });
  });

  it('keeps the new room when it reuses the code of the previous, expired one', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    await createRoomAsHost();
    fakes.clock.time += ROOM_EXPIRY_MS + 1;
    const code = await createRoomAsHost();
    expect(await fakes.store.get(code)).not.toBeNull();
  });

  it('gives up creating, joining and taking over when there is no connection', async () => {
    const code = await createRoomAsHost();
    await TestBed.inject(JoinRoom).execute(code, 'Ana');
    fakes.store.connect(code, 'me');
    fakes.clock.time += HOST_AWAY_LIMIT_MS;
    const room = (await fakes.store.get(code))!;
    vi.useFakeTimers();
    fakes.store.isOnline.next(false);

    const attempts = Promise.allSettled([
      TestBed.inject(CreateRoom).execute('buzzer', 'Ana'),
      TestBed.inject(JoinRoom).execute(code, 'Ana'),
      TestBed.inject(ClaimHost).execute(room, 'me'),
    ]);
    await vi.advanceTimersByTimeAsync(60_000);
    vi.useRealTimers();
    expect((await attempts).map((attempt) => attempt.status)).toEqual(Array(3).fill('rejected'));

    fakes.store.isOnline.next(true);
    await new Promise((resolve) => setTimeout(resolve));
    expect([...fakes.store.rooms.value.keys()]).toEqual([code]);
  });

  it.each(['sign-in', 'create'])(
    'leaves the previous room alone when a slow %s finishes after the time limit',
    async (slowStep) => {
      const previous = await createRoomAsHost();
      fakes.auth.id = 'host';
      vi.useFakeTimers();
      const delay = () => new Promise((resolve) => setTimeout(resolve, 12_000));
      if (slowStep === 'sign-in') {
        vi.spyOn(fakes.auth, 'playerId').mockImplementation(() => delay().then(() => 'host'));
      } else {
        const create = fakes.store.create.bind(fakes.store);
        vi.spyOn(fakes.store, 'create').mockImplementation((room) =>
          delay().then(() => create(room)),
        );
      }

      const attempt = Promise.allSettled([TestBed.inject(CreateRoom).execute('buzzer', 'Hana')]);
      await vi.advanceTimersByTimeAsync(60_000);
      expect((await attempt)[0].status).toBe('rejected');
      expect([...fakes.store.rooms.value.keys()]).toEqual([previous]);
      expect(fakes.device.get('hostedRoom')).toBe(previous);
    },
  );

  describe('JoinRoom', () => {
    it('adds the player and accepts a lowercase code', async () => {
      const code = await createRoomAsHost();
      const result = await TestBed.inject(JoinRoom).execute(code.toLowerCase(), ' Ana ');
      expect(result).toEqual({ status: 'joined', code });
      expect((await fakes.store.get(code))?.players.map((p) => p.name)).toEqual(['Hana', 'Ana']);
    });

    it('keeps one entry when a player joins again', async () => {
      const code = await createRoomAsHost();
      await TestBed.inject(JoinRoom).execute(code, 'Ana');
      await TestBed.inject(JoinRoom).execute(code, 'Anna');
      expect((await fakes.store.get(code))?.players.map((p) => p.name)).toEqual(['Hana', 'Anna']);
    });

    it('refuses unknown and expired rooms and blank names', async () => {
      const join = TestBed.inject(JoinRoom);
      const code = await createRoomAsHost();
      expect(await join.execute(code, ' ')).toEqual({ status: 'invalid-name' });
      expect(await join.execute('nope!', 'Ana')).toEqual({ status: 'room-not-found' });
      fakes.clock.time += ROOM_EXPIRY_MS + 1;
      expect(await join.execute(code, 'Ana')).toEqual({ status: 'room-not-found' });
    });
  });

  describe('WatchRoom', () => {
    it('connects the player while watching and marks them away afterwards', async () => {
      const code = await createRoomAsHost();
      await TestBed.inject(JoinRoom).execute(code, 'Ana');
      const states: RoomState[] = [];
      const subscription = TestBed.inject(WatchRoom)
        .execute(code)
        .subscribe((state) => states.push(state));
      await vi.waitFor(() => expect(states.at(-1)?.status).toBe('open'));
      const awaySince = async () =>
        (await fakes.store.get(code))?.players.find((p) => p.id === 'me')?.awaySince;

      expect(await awaySince()).toBeNull();
      subscription.unsubscribe();
      expect(await awaySince()).toBe(fakes.clock.time);
    });

    it('keeps the room active for as long as someone is watching', async () => {
      const code = await createRoomAsHost();
      await TestBed.inject(JoinRoom).execute(code, 'Ana');
      vi.useFakeTimers();
      const subscription = TestBed.inject(WatchRoom).execute(code).subscribe();
      await vi.advanceTimersByTimeAsync(0);
      const lastActiveAt = async () => (await fakes.store.get(code))?.lastActiveAt;

      fakes.clock.time += ROOM_EXPIRY_MS / 2;
      await vi.advanceTimersByTimeAsync(ROOM_EXPIRY_MS / 2);
      expect(await lastActiveAt()).toBe(fakes.clock.time);

      subscription.unsubscribe();
      const stopped = fakes.clock.time;
      fakes.clock.time += ROOM_EXPIRY_MS / 2;
      await vi.advanceTimersByTimeAsync(ROOM_EXPIRY_MS / 2);
      expect(await lastActiveAt()).toBe(stopped);
    });

    it('reports rooms the player has not joined, and closed rooms', async () => {
      const code = await createRoomAsHost();
      const states: string[] = [];
      TestBed.inject(WatchRoom)
        .execute(code)
        .subscribe((state) => states.push(state.status));
      await vi.waitFor(() => expect(states).toEqual(['not-joined']));
      await fakes.store.delete(code);
      expect(states).toEqual(['not-joined', 'closed']);
    });
  });

  describe('ClaimHost', () => {
    async function joinedRoom() {
      const code = await createRoomAsHost();
      await TestBed.inject(JoinRoom).execute(code, 'Ana');
      fakes.store.connect(code, 'me');
      return (await fakes.store.get(code))!;
    }

    it('takes over after the host has been away long enough', async () => {
      const room = await joinedRoom();
      expect(await TestBed.inject(ClaimHost).execute(room, 'me')).toBe(false);
      fakes.clock.time += HOST_AWAY_LIMIT_MS;
      expect(await TestBed.inject(ClaimHost).execute(room, 'me')).toBe(true);
      expect((await fakes.store.get(room.code))?.hostId).toBe('me');
    });

    it('lets only the first of two players take over', async () => {
      const room = await joinedRoom();
      await fakes.store.addPlayer(room.code, 'other', 'Bo');
      fakes.store.connect(room.code, 'other');
      fakes.clock.time += HOST_AWAY_LIMIT_MS;
      const seenByBoth = (await fakes.store.get(room.code))!;
      const claim = TestBed.inject(ClaimHost);
      expect(await claim.execute(seenByBoth, 'other')).toBe(true);
      expect(await claim.execute(seenByBoth, 'me')).toBe(false);
      expect((await fakes.store.get(room.code))?.hostId).toBe('other');
    });
  });
});
