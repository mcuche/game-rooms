import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, of, switchMap } from 'rxjs';
import { BuzzerActions } from '../../application/buzzer/buzzer-actions';
import { WatchBuzzer } from '../../application/buzzer/watch-buzzer';
import { WinnerAlert } from '../../application/buzzer/winner-alert';
import { KeepClockSynced } from '../../application/keep-clock-synced';
import { RoomTypeView } from '../../application/room-type';
import { buzzerPhase, canPress, canPressEarly, hasPressed } from '../../domain/buzzer-round';
import { findPlayer, Room } from '../../domain/room';

/** How the buzzer looks. Also its CSS class. */
type BuzzerLook =
  'locked' | 'getting-ready' | 'ready' | 'pressed' | 'won' | 'late' | 'locked-out' | 'interrupted';

const LOCK_ICON = 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3';
const CLOCK_ICON = 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2';

const LOOKS: Readonly<Record<BuzzerLook, { readonly label: string; readonly icon: string }>> = {
  locked: { label: 'Locked', icon: LOCK_ICON },
  'getting-ready': { label: 'Get ready', icon: CLOCK_ICON },
  ready: { label: 'Buzz!', icon: 'M13 3 5 14h6l-1 7 8-11h-6z' },
  pressed: { label: 'Pressed', icon: 'M5 13l4 4L19 7' },
  won: {
    label: 'Answer!',
    icon: 'M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2l-5.6 3.1L7.6 14 3 9.6l6.3-.8z',
  },
  late: { label: 'Too late', icon: CLOCK_ICON },
  'locked-out': { label: 'Locked out', icon: 'M6 6l12 12M18 6 6 18' },
  interrupted: { label: 'On hold', icon: CLOCK_ICON },
};

@Component({
  selector: 'app-buzzer-view',
  templateUrl: './buzzer-view.html',
  host: {
    '(document:click)': 'winnerAlert.prepare()',
    // Pressing the buzzer disables it, so a finger on it causes no click.
    '(document:touchend)': 'winnerAlert.prepare()',
  },
})
export class BuzzerView implements RoomTypeView {
  private readonly actions = inject(BuzzerActions);
  private readonly watchBuzzer = inject(WatchBuzzer);
  protected readonly winnerAlert = inject(WinnerAlert);

  readonly room = input.required<Room>();
  readonly playerId = input.required<string>();

  private readonly pending = signal<'press' | 'control' | null>(null);
  protected readonly busy = computed(() => this.pending() !== null);
  protected readonly error = signal('');
  protected readonly failed = signal(false);

  private readonly code = computed(() => this.room().code);
  /** Undefined while loading, null while the buzzers are locked. */
  protected readonly round = toSignal(
    toObservable(this.code).pipe(
      switchMap((code) => this.watchBuzzer.execute(code, this.playerId())),
      catchError((error: unknown) => {
        console.error(error);
        this.failed.set(true);
        return EMPTY;
      }),
    ),
  );

  private readonly unlockedAt = computed(() => this.round()?.unlockedAt ?? null);
  /** The last round that opened. Kept by round, so a new one never looks open too soon. */
  private readonly lastOpened = toSignal(
    toObservable(this.unlockedAt).pipe(
      switchMap((time) => (time === null ? of(null) : this.watchBuzzer.opening(time))),
    ),
    { initialValue: null },
  );
  private readonly opened = computed(
    () => this.unlockedAt() !== null && this.lastOpened() === this.unlockedAt(),
  );

  protected readonly lockedOut = toSignal(
    toObservable(this.code).pipe(
      switchMap((code) => this.watchBuzzer.lockouts(code)),
      catchError((error: unknown) => {
        console.error(error);
        this.failed.set(true);
        return EMPTY;
      }),
    ),
    { initialValue: [] as readonly string[] },
  );
  protected readonly lockedOutNames = computed(() =>
    this.room()
      .players.filter((player) => this.lockedOut().includes(player.id))
      .map((player) => player.name)
      .join(', '),
  );
  private readonly isLockedOut = computed(() => this.lockedOut().includes(this.playerId()));

  protected readonly isHost = computed(() => this.playerId() === this.room().hostId);
  protected readonly phase = computed(() =>
    buzzerPhase(this.round() ?? null, this.opened(), this.room().hostId),
  );
  /** Includes a press that is still on its way to the server. */
  private readonly pressed = computed(
    () => this.pending() === 'press' || hasPressed(this.round() ?? null, this.playerId()),
  );
  /**
   * The buzzer also takes presses before it opens: those lock the player out.
   * While busy, the host's phone can show a round that the server hasn't confirmed yet.
   */
  protected readonly canPress = computed(() => {
    const round = this.round() ?? null;
    const { hostId } = this.room();
    return (
      !this.busy() &&
      (canPress(round, this.opened(), this.lockedOut(), this.playerId(), hostId) ||
        canPressEarly(round, this.opened(), this.lockedOut(), this.playerId(), hostId))
    );
  });
  protected readonly won = computed(() => this.round()?.winnerId === this.playerId());

  protected readonly status = computed(() => {
    const isHost = this.isHost();
    const phase = this.phase();
    if (this.isLockedOut() && phase !== 'won' && phase !== 'interrupted') {
      return 'You pressed too early. You’re out for this question.';
    }
    switch (phase) {
      case 'locked':
        return isHost
          ? 'The buzzers are locked. Press now and you’re out.'
          : 'Wait for the host. Pressing early locks you out.';
      case 'getting-ready':
        return 'Wait for it… Pressing early locks you out.';
      case 'open':
        return 'Go!';
      case 'interrupted':
        return isHost
          ? 'The host changed. Reset, then replay it.'
          : 'The host changed. This question will be replayed.';
      case 'won': {
        const winner = findPlayer(this.room(), this.round()?.winnerId ?? '')?.name;
        return this.won() ? 'You were first!' : `${winner} was first.`;
      }
    }
  });
  protected readonly look = computed<BuzzerLook>(() => {
    if (this.won()) {
      return 'won';
    }
    if (this.isLockedOut()) {
      return 'locked-out';
    }
    switch (this.phase()) {
      case 'locked':
        return 'locked';
      case 'getting-ready':
        return 'getting-ready';
      case 'open':
        return this.pressed() ? 'pressed' : 'ready';
      case 'won':
        return 'late';
      case 'interrupted':
        return 'interrupted';
    }
  });
  protected readonly buzzerLabel = computed(() => LOOKS[this.look()].label);
  protected readonly buzzerIcon = computed(() => LOOKS[this.look()].icon);

  constructor() {
    inject(KeepClockSynced).execute().pipe(takeUntilDestroyed()).subscribe();
    effect((onCleanup) => {
      if (this.won()) {
        // Ends when the host resets, or the player leaves.
        onCleanup(this.winnerAlert.start());
      }
    });
  }

  protected unlock(): Promise<void> {
    return this.run('control', () => this.actions.unlock(this.room(), this.playerId()));
  }

  protected press(): Promise<void> {
    return this.run('press', () =>
      this.actions.press(
        this.room(),
        this.round() ?? null,
        this.opened(),
        this.lockedOut(),
        this.playerId(),
      ),
    );
  }

  protected reset(): Promise<void> {
    return this.run('control', () => this.actions.reset(this.room(), this.playerId()));
  }

  protected clearLockouts(): Promise<void> {
    return this.run('control', () => this.actions.clearLockouts(this.room(), this.playerId()));
  }

  private async run(kind: 'press' | 'control', action: () => Promise<void>): Promise<void> {
    // A tap sends both pointerdown and click.
    if (this.busy()) {
      return;
    }
    this.pending.set(kind);
    this.error.set('');
    try {
      await action();
    } catch (error) {
      console.error(error);
      this.error.set('That didn’t go through. Check your connection and try again.');
    } finally {
      this.pending.set(null);
    }
  }
}
