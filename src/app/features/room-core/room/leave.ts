import { Component, effect, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';

/** Goes back to the home screen. The room then shows the player as away. */
@Component({
  selector: 'app-leave',
  template: `
    @if (confirming() && isHost()) {
      <section #confirmation class="card notice" aria-label="Leave the room">
        <p>
          Leave the room? You’re the host, so the game has to wait. After 30 seconds, another player
          can take over.
        </p>
        <div class="actions">
          <button type="button" (click)="confirming.set(false)">Stay</button>
          <button type="button" class="secondary" (click)="goHome()">Leave room</button>
        </div>
      </section>
    } @else {
      <button type="button" class="secondary leave" (click)="leave()">Leave room</button>
    }
  `,
})
export class Leave {
  private readonly router = inject(Router);

  readonly isHost = input.required<boolean>();

  protected readonly confirming = signal(false);
  private readonly confirmation = viewChild<ElementRef<HTMLElement>>('confirmation');

  constructor() {
    // It is taller than the button it replaces, at the bottom of the page.
    effect(() => this.confirmation()?.nativeElement.scrollIntoView({ block: 'end' }));
  }

  protected leave(): void {
    if (this.isHost()) {
      this.confirming.set(true);
    } else {
      this.goHome();
    }
  }

  protected goHome(): void {
    this.router.navigate(['/']);
  }
}
