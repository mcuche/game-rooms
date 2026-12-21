import { AppEnvironment } from './app-environment';

/** Used by the live site. The web config is public. database.rules.json protects the data. */
export const environment: AppEnvironment = {
  firebase: {
    apiKey: 'AIzaSyCyAIqKaX0bp0chbBliKOWst21Nyfe2yco',
    authDomain: 'game-rooms-4d887.firebaseapp.com',
    databaseURL: 'https://game-rooms-4d887-default-rtdb.europe-west1.firebasedatabase.app',
    projectId: 'game-rooms-4d887',
    appId: '1:699930976829:web:0169f7b00a87749a99c054',
  },
  useEmulators: false,
};
