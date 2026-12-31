import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';

/** Invites players and leaves the room. */
@Component({
  selector: 'app-room-menu',
  template: `
    <button type="button" class="secondary" (click)="show()">Menu</button>

    <!-- A dialog, so that opening it never moves the room type's controls. -->
    <dialog #dialog class="room-menu" aria-labelledby="menu-title">
      @if (confirmingLeave()) {
        <h2 id="menu-title">Leave the room?</h2>
        <p>
          You’re the host, so the game has to wait. You can come back with the code {{ code() }}.
          After 30 seconds, another player can take over.
        </p>
        <div class="menu-actions">
          <button type="button" class="secondary" (click)="goHome()">Leave room</button>
          <button type="button" (click)="dialog.close()">Stay</button>
        </div>
      } @else {
        <h2 id="menu-title">Invite players</h2>
        <p class="room-code">{{ code() }}</p>
        @if (qrCode.hasValue()) {
          <img class="qr" [src]="qrCode.value()" alt="QR code that opens this room" />
        }
        <p class="link">{{ link() }}</p>
        <button type="button" class="secondary" (click)="copy()">{{ copyLabel() }}</button>
        <p role="status">{{ joined() }}</p>
        <div class="menu-actions">
          <button type="button" class="secondary" (click)="leave()">Leave room</button>
          <button type="button" (click)="dialog.close()">Done</button>
        </div>
      }
    </dialog>
  `,
})
export class RoomMenu {
  private readonly router = inject(Router);

  readonly code = input.required<string>();
  readonly playerCount = input.required<number>();
  readonly isHost = input.required<boolean>();
  /** Only read when the room first appears. */
  readonly startOpen = input(false);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  private readonly baseUri = inject(DOCUMENT).baseURI;
  protected readonly link = computed(
    () => new URL(`#/room/${this.code()}`, this.baseUri.split('#')[0]).href,
  );
  protected readonly qrCode = resource({
    params: () => this.link(),
    loader: async ({ params }) =>
      (await import('qrcode')).default.toDataURL(params, { margin: 2, width: 480 }),
  });
  protected readonly confirmingLeave = signal(false);
  protected readonly copyLabel = signal('Copy link');
  protected readonly joined = computed(() =>
    this.playerCount() === 1
      ? 'No one else has joined yet.'
      : `${this.playerCount()} players in the room.`,
  );

  constructor() {
    afterNextRender(() => {
      if (this.startOpen()) {
        this.show();
      }
    });
  }

  protected show(): void {
    this.copyLabel.set('Copy link');
    this.confirmingLeave.set(false);
    this.dialog().nativeElement.showModal();
  }

  /** The host confirms first, because the game has to wait for them. */
  protected leave(): void {
    if (this.isHost()) {
      this.confirmingLeave.set(true);
    } else {
      this.goHome();
    }
  }

  /** Leaving the page is enough: the room then shows the player as away. */
  protected goHome(): void {
    this.router.navigate(['/']);
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.link());
      this.copyLabel.set('Link copied');
    } catch {
      this.copyLabel.set('Copy failed. Select the link instead.');
    }
  }
}
