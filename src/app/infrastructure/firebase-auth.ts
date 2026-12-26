import { inject, Injectable } from '@angular/core';
import { signInAnonymously } from 'firebase/auth';
import { Auth } from '../application/auth';
import { FIREBASE } from './firebase-app';

@Injectable()
export class FirebaseAuth extends Auth {
  private readonly auth = inject(FIREBASE).auth;

  async playerId(): Promise<string> {
    // Wait for the saved sign-in to load, so a returning player keeps their ID.
    await this.auth.authStateReady();
    const user = this.auth.currentUser ?? (await signInAnonymously(this.auth)).user;
    return user.uid;
  }
}
