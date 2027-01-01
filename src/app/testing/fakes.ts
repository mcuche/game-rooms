import { Provider } from '@angular/core';
import {
  BehaviorSubject,
  defer,
  EMPTY,
  filter,
  firstValueFrom,
  map,
  Observable,
  Subject,
} from 'rxjs';
import { Auth } from '../application/auth';
import { BuzzerStore } from '../application/buzzer/buzzer-store';
import { WinnerAlert } from '../application/buzzer/winner-alert';
import { Clock } from '../application/clock';
import { ClockSync } from '../application/clock-sync';
import { DeviceStore } from '../application/device-store';
import { NewRoom, RoomStore } from '../application/room-store';
import { TradingStore } from '../application/trading/trading-store';
import { BuzzerRound, isEarly } from '../domain/buzzer-round';
import { Player } from '../domain/player';
import { canClaimHost, isExpired, Room } from '../domain/room';
import {
  canPick,
  canReply,
  canWithdraw,
  TradeOffer,
  TradeReply,
  TradeTerms,
} from '../domain/trade-offer';
import { TradeResource } from '../domain/trade-resources';

export class FakeClock extends Clock {
  time = 1_000_000_000;
  now(): number {
    return this.time;
  }
}

export class FakeClockSync extends ClockSync {
  measured = 0;
  readonly resumes = new Subject<void>();

  measure(): Observable<never> {
    return defer(() => {
      this.measured++;
      return EMPTY;
    });
  }

  resumed(): Observable<void> {
    return this.resumes;
  }
}

export class FakeAuth extends Auth {
  id = 'me';
  async playerId(): Promise<string> {
    return this.id;
  }
}

export class FakeDeviceStore extends DeviceStore {
  readonly values = new Map<string, string>();
  get(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  set(key: string, value: string): void {
    this.values.set(key, value);
  }
}

export class InMemoryRoomStore extends RoomStore {
  readonly rooms = new BehaviorSubject<ReadonlyMap<string, Room>>(new Map());

  readonly isOnline = new BehaviorSubject(true);

  constructor(private readonly clock: Clock) {
    super();
  }

  async create({ code, type, hostId, hostName }: NewRoom): Promise<boolean> {
    await this.connection();
    const now = this.clock.now();
    const existing = this.rooms.value.get(code);
    if (existing && !isExpired(existing, now)) {
      return false;
    }
    const host = { id: hostId, name: hostName, joinedAt: now, awaySince: now };
    this.put({ code, type, hostId, lastActiveAt: now, players: [host] });
    return true;
  }

  async get(code: string): Promise<Room | null> {
    return this.rooms.value.get(code) ?? null;
  }

  watch(code: string): Observable<Room | null> {
    return this.rooms.pipe(map((rooms) => rooms.get(code) ?? null));
  }

  async addPlayer(code: string, playerId: string, name: string): Promise<void> {
    await this.connection();
    const now = this.clock.now();
    const room = this.require(code);
    const existing = room.players.find((player) => player.id === playerId);
    const player = existing
      ? { ...existing, name }
      : { id: playerId, name, joinedAt: now, awaySince: now };
    this.put({
      ...room,
      lastActiveAt: now,
      players: [...room.players.filter((other) => other.id !== playerId), player],
    });
  }

  connect(code: string, playerId: string): () => void {
    this.updatePlayer(code, playerId, { awaySince: null });
    return () => this.updatePlayer(code, playerId, { awaySince: this.clock.now() });
  }

  async claimHost(code: string, playerId: string, currentHostId: string): Promise<boolean> {
    await this.connection();
    const room = this.require(code);
    if (room.hostId !== currentHostId || !canClaimHost(room, playerId, this.clock.now())) {
      return false;
    }
    this.put({ ...room, hostId: playerId });
    return true;
  }

  async refreshActivity(code: string): Promise<void> {
    this.put({ ...this.require(code), lastActiveAt: this.clock.now() });
  }

  async delete(code: string): Promise<void> {
    const rooms = new Map(this.rooms.value);
    rooms.delete(code);
    this.rooms.next(rooms);
  }

  online(): Observable<boolean> {
    return this.isOnline;
  }

  put(room: Room): void {
    this.rooms.next(new Map(this.rooms.value).set(room.code, room));
  }

  updatePlayer(code: string, playerId: string, change: Partial<Player>): void {
    const room = this.rooms.value.get(code);
    if (room) {
      const players = room.players.map((p) => (p.id === playerId ? { ...p, ...change } : p));
      this.put({ ...room, players });
    }
  }

  /** Like Firebase, writes wait for a connection instead of failing. */
  private async connection(): Promise<void> {
    await firstValueFrom(this.isOnline.pipe(filter(Boolean)));
  }

  private require(code: string): Room {
    const room = this.rooms.value.get(code);
    if (!room) {
      throw new Error(`No room ${code}`);
    }
    return room;
  }
}

/** Holds one round, whatever the room code. */
export class InMemoryBuzzerStore extends BuzzerStore {
  readonly round = new BehaviorSubject<BuzzerRound | null>(null);
  readonly lockouts = new BehaviorSubject<readonly string[]>([]);

  constructor(private readonly clock: Clock) {
    super();
  }

  watch(): Observable<BuzzerRound | null> {
    return this.round;
  }

  watchLockouts(): Observable<readonly string[]> {
    return this.lockouts;
  }

  /** Opens straight away, unless told otherwise. */
  async unlock(_code: string, hostId: string, unlockedAt = this.clock.now()): Promise<void> {
    this.round.next({
      unlockedAt,
      openedBy: hostId,
      presses: [],
      winnerId: null,
    });
  }

  async press(
    _code: string,
    playerId: string,
    unlockedAt: number,
    pressedAt: number,
  ): Promise<boolean> {
    const round = this.round.value;
    if (
      !round ||
      round.unlockedAt !== unlockedAt ||
      round.winnerId !== null ||
      this.lockouts.value.includes(playerId)
    ) {
      return false;
    }
    this.round.next({ ...round, presses: [...round.presses, { playerId, pressedAt }] });
    return true;
  }

  async saveWinner(_code: string, winnerId: string): Promise<void> {
    this.round.next({ ...this.round.value!, winnerId });
  }

  async lockOut(_code: string, playerId: string, pressedAt: number): Promise<boolean> {
    if (!isEarly(this.round.value, pressedAt) || this.lockouts.value.includes(playerId)) {
      return false;
    }
    this.lockouts.next([...this.lockouts.value, playerId]);
    return true;
  }

  async clearLockouts(): Promise<void> {
    this.lockouts.next([]);
  }

  async reset(): Promise<void> {
    this.round.next(null);
    this.lockouts.next([]);
  }
}

/** Holds one board, whatever the room code. Refuses what the security rules refuse in a race. */
export class InMemoryTradingStore extends TradingStore {
  readonly resources = new BehaviorSubject<readonly TradeResource[]>([]);
  readonly offers = new BehaviorSubject<readonly TradeOffer[]>([]);
  private nextId = 0;

  constructor(private readonly clock: Clock) {
    super();
  }

  watchResources(): Observable<readonly TradeResource[]> {
    return this.resources;
  }

  watchOffers(): Observable<readonly TradeOffer[]> {
    return this.offers;
  }

  async saveResources(_code: string, resources: readonly TradeResource[]): Promise<boolean> {
    if (this.offers.value.length > 0) {
      return false;
    }
    this.resources.next(resources);
    return true;
  }

  async postOffer(_code: string, playerId: string, terms: TradeTerms): Promise<boolean> {
    const offer: TradeOffer = {
      id: `offer${this.nextId++}`,
      createdBy: playerId,
      createdAt: this.clock.now(),
      terms,
      replies: [],
      picked: null,
    };
    this.offers.next([...this.offers.value, offer]);
    return true;
  }

  async reply(
    _code: string,
    offerId: string,
    playerId: string,
    counter: TradeTerms | null,
  ): Promise<boolean> {
    const reply: TradeReply = { playerId, repliedAt: this.clock.now(), counter };
    return this.change(
      offerId,
      (offer) => canReply(offer, playerId),
      (offer) => ({ ...offer, replies: [...offer.replies, reply] }),
    );
  }

  async withdraw(_code: string, offerId: string, playerId: string): Promise<boolean> {
    return this.change(
      offerId,
      (offer) => canWithdraw(offer, playerId),
      (offer) => ({ ...offer, replies: offer.replies.filter((r) => r.playerId !== playerId) }),
    );
  }

  async pick(_code: string, offerId: string, reply: TradeReply): Promise<boolean> {
    const { playerId, repliedAt } = reply;
    return this.change(
      offerId,
      (offer) => canPick(offer, reply, offer.createdBy),
      (offer) => ({ ...offer, picked: { playerId, repliedAt } }),
    );
  }

  async deleteOffer(_code: string, offerId: string): Promise<boolean> {
    this.offers.next(this.offers.value.filter((offer) => offer.id !== offerId));
    return true;
  }

  private change(
    offerId: string,
    allowed: (offer: TradeOffer) => boolean,
    apply: (offer: TradeOffer) => TradeOffer,
  ): boolean {
    const offer = this.offers.value.find(({ id }) => id === offerId);
    if (!offer || !allowed(offer)) {
      return false;
    }
    this.offers.next(this.offers.value.map((other) => (other === offer ? apply(offer) : other)));
    return true;
  }
}

export class FakeWinnerAlert extends WinnerAlert {
  started = 0;
  active = false;

  prepare(): void {
    // Nothing to prepare.
  }

  start(): () => void {
    this.started++;
    this.active = true;
    return () => (this.active = false);
  }
}

export function createFakes() {
  const clock = new FakeClock();
  const clockSync = new FakeClockSync();
  const auth = new FakeAuth();
  const device = new FakeDeviceStore();
  const store = new InMemoryRoomStore(clock);
  const buzzer = new InMemoryBuzzerStore(clock);
  const trading = new InMemoryTradingStore(clock);
  const alert = new FakeWinnerAlert();
  const providers: Provider[] = [
    { provide: Clock, useValue: clock },
    { provide: ClockSync, useValue: clockSync },
    { provide: Auth, useValue: auth },
    { provide: DeviceStore, useValue: device },
    { provide: RoomStore, useValue: store },
    { provide: BuzzerStore, useValue: buzzer },
    { provide: TradingStore, useValue: trading },
    { provide: WinnerAlert, useValue: alert },
  ];
  return { clock, clockSync, auth, device, store, buzzer, trading, alert, providers };
}
