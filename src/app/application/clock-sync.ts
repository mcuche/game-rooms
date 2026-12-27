import { Observable } from 'rxjs';

/** Makes the times from Clock more accurate. */
export abstract class ClockSync {
  /**
   * Measures the difference with the server's clock, then completes.
   * Clock keeps its earlier estimate until then, and if this fails or is unsubscribed.
   */
  abstract measure(): Observable<never>;
  /** Emits when the player returns to the app. */
  abstract resumed(): Observable<void>;
}
