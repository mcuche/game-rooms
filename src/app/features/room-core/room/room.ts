import { NgComponentOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, resource, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { catchError, debounce, interval, map, Observable, of, switchMap, timer } from 'rxjs';
import { ClaimHost } from '../../../application/claim-host';
import { Clock } from '../../../application/clock';
import { RoomStore } from '../../../application/room-store';
import { ROOM_TYPES } from '../../../application/room-type';
import { RoomState, WatchRoom } from '../../../application/watch-room';
import { canClaimHost, findPlayer, isHostAway } from '../../../domain/room';
import { parseRoomCode } from '../../../domain/room-code';
import { Invite } from './invite';

type PageState = RoomState | { readonly status: 'loading' | 'failed' };

const OFFLINE_NOTICE_DELAY_MS = 2000;

@Component({
  selector: 'app-room',
  imports: [Invite, NgComponentOutlet, RouterLink],
  templateUrl: './room.html',
})
export class RoomPage {
  private readonly claimHost = inject(ClaimHost);
  private readonly clock = inject(Clock);
  private readonly roomTypes = inject(ROOM_TYPES);
  private readonly router = inject(Router);
  private readonly watchRoom = inject(WatchRoom);

  /** From the route. */
  readonly code = input.required<string>();

  protected readonly state = toSignal<PageState, PageState>(
    toObservable(this.code).pipe(
      switchMap((text): Observable<PageState> => {
        const code = parseRoomCode(text);
        return code ? this.watchRoom.execute(code) : of({ status: 'closed' });
      }),
      catchError((error: unknown) => {
        console.error(error);
        return of<PageState>({ status: 'failed' });
      }),
    ),
    { initialValue: { status: 'loading' } },
  );

  protected readonly online = toSignal(
    inject(RoomStore)
      .online()
      .pipe(debounce((online) => timer(online ? 0 : OFFLINE_NOTICE_DELAY_MS))),
    { initialValue: true },
  );

  private readonly now = toSignal(interval(1000).pipe(map(() => this.clock.now())), {
    initialValue: this.clock.now(),
  });

  protected readonly open = computed(() => {
    const state = this.state();
    return state.status === 'open' ? state : null;
  });

  protected readonly hostAway = computed(() => {
    const open = this.open();
    return open !== null && isHostAway(open.room);
  });
  protected readonly canClaim = computed(() => {
    const open = this.open();
    return open !== null && canClaimHost(open.room, open.playerId, this.now());
  });
  protected readonly viewInputs = computed(() => {
    const open = this.open();
    return open ? { room: open.room, playerId: open.playerId } : {};
  });

  private readonly typeId = computed(() => this.open()?.room.type);
  protected readonly roomType = computed(() =>
    this.roomTypes.find((type) => type.id === this.typeId()),
  );
  protected readonly view = resource({
    params: () => this.roomType(),
    loader: ({ params }) => params.loadView(),
  });

  protected readonly confirming = signal(false);
  protected readonly notice = signal('');
  private lastHostId: string | null = null;

  constructor() {
    effect(() => {
      if (this.state().status === 'not-joined') {
        this.router.navigate(['/join', this.code()], { replaceUrl: true });
      }
    });
    toObservable(this.open)
      .pipe(takeUntilDestroyed())
      .subscribe((open) => {
        if (!open) {
          return;
        }
        const { hostId } = open.room;
        if (this.lastHostId !== null && this.lastHostId !== hostId) {
          const name = findPlayer(open.room, hostId)?.name;
          this.notice.set(
            hostId === open.playerId ? 'You are now the host.' : `${name} is now the host.`,
          );
          this.confirming.set(false);
        }
        this.lastHostId = hostId;
      });
  }

  protected async becomeHost(): Promise<void> {
    const open = this.open();
    this.confirming.set(false);
    if (open && !(await this.claimHost.execute(open.room, open.playerId))) {
      // If another player got there first, the room update says who.
      if (this.open()?.room.hostId === open.room.hostId) {
        this.notice.set('The host is back, so nothing changed.');
      }
    }
  }
}
