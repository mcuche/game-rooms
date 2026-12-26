import { FirebaseOptions } from 'firebase/app';

export interface AppEnvironment {
  readonly firebase: FirebaseOptions | null;
  readonly useEmulators: boolean;
}
