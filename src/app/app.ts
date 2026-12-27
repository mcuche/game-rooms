import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterOutlet } from '@angular/router';
import { debounce, timer } from 'rxjs';
import { RoomStore } from './application/room-store';
import { UpdateNotice } from './features/room-core/update-notice/update-notice';

const OFFLINE_NOTICE_DELAY_MS = 2000;

@Component({
  imports: [RouterOutlet, UpdateNotice],
  selector: 'app-root',
  template: `
    <main>
      @if (!online()) {
        <p class="banner" role="status">You’re offline. Reconnecting…</p>
      }
      <router-outlet />
      <app-update-notice />
    </main>
  `,
})
export class App {
  protected readonly online = toSignal(
    inject(RoomStore)
      .online()
      .pipe(debounce((online) => timer(online ? 0 : OFFLINE_NOTICE_DELAY_MS))),
    { initialValue: true },
  );
}
