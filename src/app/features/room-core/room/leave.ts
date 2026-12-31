import { Component, ElementRef, inject, input, viewChild } from '@angular/core';
import { Router } from '@angular/router';

/** Goes back to the home screen. The room then shows the player as away. */
@Component({
  selector: 'app-leave',
  template: `
    <button type="button" class="leave" (click)="leave()">
      <span aria-hidden="true">‹</span> Leave
    </button>

    <dialog #dialog class="dialog" aria-labelledby="leave-title">
      <h2 id="leave-title">Leave the room?</h2>
      <p>
        You’re the host, so the game has to wait. You can come back with the code {{ code() }}.
        After 30 seconds, another player can take over.
      </p>
      <button type="button" (click)="goHome()">Leave room</button>
      <button type="button" class="secondary" (click)="dialog.close()">Stay</button>
    </dialog>
  `,
})
export class Leave {
  private readonly router = inject(Router);

  readonly code = input.required<string>();
  readonly isHost = input.required<boolean>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected leave(): void {
    if (this.isHost()) {
      this.dialog().nativeElement.showModal();
    } else {
      this.goHome();
    }
  }

  protected goHome(): void {
    this.router.navigate(['/']);
  }
}
