import { InjectionToken } from '@angular/core';
import { FirebaseApp, initializeApp } from 'firebase/app';
import {
  Auth,
  browserLocalPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
} from 'firebase/auth';
import { connectDatabaseEmulator, Database, getDatabase } from 'firebase/database';
import { environment } from '../../environments/environment';

export interface FirebaseServices {
  readonly app: FirebaseApp;
  readonly auth: Auth;
  readonly database: Database;
}

export const FIREBASE = new InjectionToken<FirebaseServices>('FIREBASE', {
  providedIn: 'root',
  factory: () => {
    if (!environment.firebase) {
      throw new Error('Add the Firebase web config to src/environments/environment.ts');
    }
    const app = initializeApp(environment.firebase);
    // Unlike getAuth, this leaves out the pop-up sign-in code, which anonymous sign-in doesn't need.
    const auth = initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    });
    const database = getDatabase(app);
    if (environment.useEmulators) {
      connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
      connectDatabaseEmulator(database, 'localhost', 9000);
    }
    return { app, auth, database };
  },
});
