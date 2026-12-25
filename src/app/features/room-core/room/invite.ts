import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, input, resource, signal } from '@angular/core';

@Component({
  selector: 'app-invite',
  template: `
    <section class="card">
      <h2>Invite players</h2>
      @if (qrCode.hasValue()) {
        <img class="qr" [src]="qrCode.value()" alt="QR code that opens this room" />
      }
      <p class="link">{{ link() }}</p>
      <button type="button" class="secondary" (click)="copy()">{{ copyLabel() }}</button>
    </section>
  `,
})
export class Invite {
  readonly code = input.required<string>();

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

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.link());
      this.copyLabel.set('Link copied');
    } catch {
      this.copyLabel.set('Copy failed. Select the link instead.');
    }
  }
}
