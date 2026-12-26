import { inject, Injectable } from '@angular/core';
import { onValue, ref } from 'firebase/database';
import { Clock } from '../application/clock';
import { FIREBASE } from './firebase-app';

@Injectable()
export class FirebaseClock extends Clock {
  private offset = 0;

  constructor() {
    super();
    onValue(ref(inject(FIREBASE).database, '.info/serverTimeOffset'), (snapshot) => {
      this.offset = snapshot.val() ?? 0;
    });
  }

  now(): number {
    return Date.now() + this.offset;
  }
}
