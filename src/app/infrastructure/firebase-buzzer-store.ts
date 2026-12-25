import { inject, Injectable } from '@angular/core';
import {
  child,
  DatabaseReference,
  onValue,
  ref,
  remove,
  serverTimestamp,
  set,
} from 'firebase/database';
import { Observable } from 'rxjs';
import { BuzzerStore } from '../application/buzzer/buzzer-store';
import { BuzzerRound } from '../domain/buzzer-round';
import { FIREBASE } from './firebase-app';

interface PressRecord {
  /** The round this press is for. */
  readonly unlockedAt: number;
  readonly pressedAt: number;
}

interface RoundRecord {
  readonly unlockedAt: number;
  readonly openedBy: string;
  readonly winnerId?: string;
  readonly presses?: Readonly<Record<string, PressRecord>>;
}

@Injectable()
export class FirebaseBuzzerStore extends BuzzerStore {
  private readonly database = inject(FIREBASE).database;

  watch(code: string): Observable<BuzzerRound | null> {
    return new Observable((subscriber) =>
      onValue(
        this.round(code),
        (snapshot) => subscriber.next(toRound(snapshot.val())),
        (error) => subscriber.error(error),
      ),
    );
  }

  async unlock(code: string, hostId: string): Promise<void> {
    await set(this.round(code), { unlockedAt: serverTimestamp(), openedBy: hostId });
  }

  async press(code: string, playerId: string, unlockedAt: number): Promise<boolean> {
    try {
      await set(child(this.round(code), `presses/${playerId}`), {
        unlockedAt,
        pressedAt: serverTimestamp(),
      });
      return true;
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'PERMISSION_DENIED') {
        return false;
      }
      throw error;
    }
  }

  async saveWinner(code: string, winnerId: string): Promise<void> {
    await set(child(this.round(code), 'winnerId'), winnerId);
  }

  async reset(code: string): Promise<void> {
    await remove(this.round(code));
  }

  private round(code: string): DatabaseReference {
    return ref(this.database, `rooms/${code}/buzzer`);
  }
}

function toRound(record: RoundRecord | null): BuzzerRound | null {
  // While a delayed press waits to be sent, this phone can briefly see it without a round.
  if (!record?.unlockedAt) {
    return null;
  }
  return {
    unlockedAt: record.unlockedAt,
    openedBy: record.openedBy,
    winnerId: record.winnerId ?? null,
    presses: Object.entries(record.presses ?? {})
      // It can also see that press in a later round, where it doesn't count.
      .filter(([, press]) => press.unlockedAt === record.unlockedAt)
      .map(([playerId, press]) => ({ playerId, pressedAt: press.pressedAt })),
  };
}
