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

@Component({
  selector: 'app-invite',
  template: `
    <button type="button" class="secondary" (click)="show()">Invite</button>

    <!-- A dialog, so that opening it never moves the room type's controls. -->
    <dialog #dialog class="dialog invite" aria-labelledby="invite-title">
      <h2 id="invite-title">Invite players</h2>
      <p class="room-code">{{ code() }}</p>
      @if (qrCode.hasValue()) {
        <img class="qr" [src]="qrCode.value()" alt="QR code that opens this room" />
      }
      <p class="link">{{ link() }}</p>
      <button type="button" class="secondary" (click)="copy()">{{ copyLabel() }}</button>
      <p role="status">{{ joined() }}</p>
      <button type="button" (click)="dialog.close()">Done</button>
    </dialog>
  `,
})
export class Invite {
  readonly code = input.required<string>();
  readonly playerCount = input.required<number>();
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
    this.dialog().nativeElement.showModal();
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
