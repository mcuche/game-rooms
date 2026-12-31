import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, switchMap } from 'rxjs';
import { BuzzerActions } from '../../application/buzzer/buzzer-actions';
import { WatchBuzzer } from '../../application/buzzer/watch-buzzer';
import { KeepClockSynced } from '../../application/keep-clock-synced';
import { RoomTypeView } from '../../application/room-type';
import { buzzerPhase, canPress, canPressEarly, hasPressed } from '../../domain/buzzer-round';
import { findPlayer, Room } from '../../domain/room';

/** How the buzzer looks. Also its CSS class. */
type BuzzerLook = 'locked' | 'ready' | 'pressed' | 'won' | 'late' | 'locked-out' | 'interrupted';

const LOCK_ICON = 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3';
const CLOCK_ICON = 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2';

const LOOKS: Readonly<Record<BuzzerLook, { readonly label: string; readonly icon: string }>> = {
  locked: { label: 'Locked', icon: LOCK_ICON },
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
})
export class BuzzerView implements RoomTypeView {
  private readonly actions = inject(BuzzerActions);
  private readonly watchBuzzer = inject(WatchBuzzer);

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
  protected readonly phase = computed(() => buzzerPhase(this.round() ?? null, this.room().hostId));
  /** Includes a press that is still on its way to the server. */
  private readonly pressed = computed(
    () => this.pending() === 'press' || hasPressed(this.round() ?? null, this.playerId()),
  );
  /**
   * The buzzer also takes presses while it is locked: those lock the player out.
   * While busy, the host's phone can show a round that the server hasn't confirmed yet.
   */
  protected readonly canPress = computed(() => {
    const round = this.round() ?? null;
    return (
      !this.busy() &&
      (canPress(round, this.lockedOut(), this.playerId(), this.room().hostId) ||
        canPressEarly(round, this.lockedOut(), this.playerId()))
    );
  });
  protected readonly won = computed(() => this.round()?.winnerId === this.playerId());

  protected readonly status = computed(() => {
    const isHost = this.isHost();
    const phase = this.phase();
    if (this.isLockedOut() && (phase === 'locked' || phase === 'open')) {
      return 'You pressed too early. You’re out for this question.';
    }
    switch (phase) {
      case 'locked':
        return isHost
          ? 'The buzzers are locked. Press now and you’re out.'
          : 'Wait for the host. Pressing early locks you out.';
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
    effect(() => {
      if (this.won()) {
        // Safari on iPhone doesn't support vibration. The buzzer flashes everywhere.
        navigator.vibrate?.([200, 100, 200]);
      }
    });
  }

  protected unlock(): Promise<void> {
    return this.run('control', () => this.actions.unlock(this.room(), this.playerId()));
  }

  protected press(): Promise<void> {
    return this.run('press', () =>
      this.actions.press(this.room(), this.round() ?? null, this.lockedOut(), this.playerId()),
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
