import { Injectable } from '@angular/core';
import { DeviceStore } from '../application/device-store';

@Injectable()
export class LocalDeviceStore extends DeviceStore {
  get(key: string): string | null {
    try {
      return localStorage.getItem(`game-rooms.${key}`);
    } catch {
      return null; // Storage can be blocked, for example in private browsing.
    }
  }

  set(key: string, value: string): void {
    try {
      localStorage.setItem(`game-rooms.${key}`, value);
    } catch {
      // Remembering is a convenience, so carry on without it.
    }
  }
}
