import { Component, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { AppUpdates } from '../../../application/app-updates';

/**
 * Moves the app to a new version by itself on a screen nobody has touched yet.
 * In a room, or once someone is filling in a form, it asks first.
 */
@Component({
  selector: 'app-update-notice',
  host: {
    '(document:pointerdown)': 'touched.set(true)',
    '(document:keydown)': 'touched.set(true)',
  },
  template: `
    @if (ready()) {
      <p role="status">A new version is ready.</p>
      <button type="button" (click)="reload()">Reload</button>
    }
  `,
})
export class UpdateNotice {
  private readonly updates = inject(AppUpdates);

  protected readonly ready = toSignal(this.updates.ready(), { initialValue: false });
  protected readonly touched = signal(false);
  /** Null until the first screen is known. */
  private readonly url = toSignal(
    inject(Router).events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: null },
  );

  constructor() {
    effect(() => {
      this.url();
      this.touched.set(false);
    });
    effect(() => {
      const url = this.url();
      if (this.ready() && url !== null && !url.startsWith('/room/') && !this.touched()) {
        this.reload();
      }
    });
  }

  protected reload(): void {
    this.updates.apply();
  }
}
