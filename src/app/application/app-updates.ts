import { Observable } from 'rxjs';

/** New versions of the app, which are downloaded while an older one is running. */
export abstract class AppUpdates {
  /** Emits true once a newer version is ready to use. */
  abstract ready(): Observable<boolean>;
  /** Restarts the app in the newest version. */
  abstract apply(): void;
}
