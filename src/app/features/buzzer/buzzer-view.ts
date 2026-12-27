import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, switchMap } from 'rxjs';
import { BuzzerActions } from '../../application/buzzer/buzzer-actions';
import { WatchBuzzer } from '../../application/buzzer/watch-buzzer';
import { KeepClockSynced } from '../../application/keep-clock-synced';
import { RoomTypeView } from '../../application/room-type';
import { buzzerPhase, canPress, canPressEarly, hasPressed } from '../../domain/buzzer-round';
import { findPlayer, Room } from '../../domain/room';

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
        return isHost ? 'The buzzers are locked.' : 'Wait for the host to unlock.';
      case 'open':
        return 'Go!';
      case 'interrupted':
        return isHost
          ? 'The host changed during this question. Reset, then replay it.'
          : 'The host changed. This question will be replayed.';
      case 'won': {
        const winner = findPlayer(this.room(), this.round()?.winnerId ?? '')?.name;
        return this.won() ? 'You were first!' : `${winner} was first.`;
      }
    }
  });
  protected readonly buzzerLabel = computed(() => {
    if (this.won()) {
      return 'Answer!';
    }
    if (this.isLockedOut()) {
      return 'Locked out';
    }
    return this.phase() === 'open' ? (this.pressed() ? 'Pressed' : 'Buzz!') : 'Locked';
  });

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
