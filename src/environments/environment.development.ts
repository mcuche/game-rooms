import { AppEnvironment } from './app-environment';

/** Used by `ng serve`, together with `npm run emulators`. */
export const environment: AppEnvironment = {
  firebase: {
    apiKey: 'demo',
    projectId: 'demo-game-rooms',
    // The emulator applies database.rules.json only to this namespace. Others are wide open.
    databaseURL: 'http://localhost:9000/?ns=demo-game-rooms-default-rtdb',
  },
  useEmulators: true,
};
