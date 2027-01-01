import { ApplicationConfig, isDevMode, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withHashLocation } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { AppUpdates } from './application/app-updates';
import { Auth } from './application/auth';
import { BuzzerStore } from './application/buzzer/buzzer-store';
import { WinnerAlert } from './application/buzzer/winner-alert';
import { Clock } from './application/clock';
import { ClockSync } from './application/clock-sync';
import { DeviceStore } from './application/device-store';
import { RoomStore } from './application/room-store';
import { ROOM_TYPES } from './application/room-type';
import { TradingStore } from './application/trading/trading-store';
import { buzzerRoomType } from './features/buzzer/buzzer-room-type';
import { tradingRoomType } from './features/trading/trading-room-type';
import { BrowserWinnerAlert } from './infrastructure/browser-winner-alert';
import { FirebaseAuth } from './infrastructure/firebase-auth';
import { FirebaseBuzzerStore } from './infrastructure/firebase-buzzer-store';
import { FirebaseClock } from './infrastructure/firebase-clock';
import { FirebaseRoomStore } from './infrastructure/firebase-room-store';
import { FirebaseTradingStore } from './infrastructure/firebase-trading-store';
import { LocalDeviceStore } from './infrastructure/local-device-store';
import { ServiceWorkerUpdates } from './infrastructure/service-worker-updates';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // GitHub Pages can't rewrite URLs, so routes live after the #.
    provideRouter(routes, withHashLocation(), withComponentInputBinding()),
    provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode() }),
    { provide: AppUpdates, useClass: ServiceWorkerUpdates },
    { provide: Auth, useClass: FirebaseAuth },
    FirebaseClock,
    { provide: Clock, useExisting: FirebaseClock },
    { provide: ClockSync, useExisting: FirebaseClock },
    { provide: DeviceStore, useClass: LocalDeviceStore },
    { provide: RoomStore, useClass: FirebaseRoomStore },
    { provide: BuzzerStore, useClass: FirebaseBuzzerStore },
    { provide: WinnerAlert, useClass: BrowserWinnerAlert },
    { provide: TradingStore, useClass: FirebaseTradingStore },
    { provide: ROOM_TYPES, useValue: [buzzerRoomType, tradingRoomType] },
  ],
};
