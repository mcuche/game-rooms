import { AppEnvironment } from './app-environment';

/** Used by `ng serve`, together with `npm run emulators`. */
export const environment: AppEnvironment = {
  firebase: {
    apiKey: 'demo',
    projectId: 'demo-game-rooms',
    databaseURL: 'http://localhost:9000/?ns=demo-game-rooms',
  },
  useEmulators: true,
};
