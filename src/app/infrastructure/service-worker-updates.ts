import { DOCUMENT, inject, Injectable } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { BehaviorSubject, filter, fromEvent, map, Observable } from 'rxjs';
import { AppUpdates } from '../application/app-updates';

@Injectable()
export class ServiceWorkerUpdates extends AppUpdates {
  private readonly document = inject(DOCUMENT);
  private readonly isReady = new BehaviorSubject(false);

  constructor() {
    super();
    const updates = inject(SwUpdate);
    if (!updates.isEnabled) {
      return;
    }
    updates.versionUpdates
      .pipe(
        filter((event) => event.type === 'VERSION_READY'),
        map(() => true),
      )
      .subscribe(this.isReady);
    // An installed app can stay open for days. The browser only checks when the page loads.
    fromEvent(this.document, 'visibilitychange')
      .pipe(filter(() => this.document.visibilityState === 'visible'))
      .subscribe(() => {
        // Fails without a connection. The next check will find the update.
        updates.checkForUpdate().catch(() => undefined);
      });
  }

  ready(): Observable<boolean> {
    return this.isReady;
  }

  apply(): void {
    this.document.location.reload();
  }
}
