/** Small values remembered on this device. */
export abstract class DeviceStore {
  abstract get(key: 'displayName' | 'hostedRoom'): string | null;
  abstract set(key: 'displayName' | 'hostedRoom', value: string): void;
}
