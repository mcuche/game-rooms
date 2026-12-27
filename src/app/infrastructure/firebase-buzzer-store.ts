import { inject, Injectable } from '@angular/core';
import {
  child,
  DatabaseReference,
  onValue,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update,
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

  watchLockouts(code: string): Observable<readonly string[]> {
    return new Observable((subscriber) =>
      onValue(
        this.lockouts(code),
        (snapshot) => subscriber.next(Object.keys(snapshot.val() ?? {})),
        (error) => subscriber.error(error),
      ),
    );
  }

  async unlock(code: string, hostId: string): Promise<void> {
    await set(this.round(code), { unlockedAt: serverTimestamp(), openedBy: hostId });
  }

  async press(
    code: string,
    playerId: string,
    unlockedAt: number,
    pressedAt: number,
  ): Promise<boolean> {
    const press: PressRecord = { unlockedAt, pressedAt };
    return this.writeOnce(child(this.round(code), `presses/${playerId}`), press);
  }

  async lockOut(code: string, playerId: string, pressedAt: number): Promise<boolean> {
    return this.writeOnce(child(this.lockouts(code), playerId), pressedAt);
  }

  async clearLockouts(code: string): Promise<void> {
    await remove(this.lockouts(code));
  }

  async saveWinner(code: string, winnerId: string): Promise<void> {
    await set(child(this.round(code), 'winnerId'), winnerId);
  }

  async reset(code: string): Promise<void> {
    // One write, so no phone sees the lockouts of a question that is over.
    await update(ref(this.database, `rooms/${code}`), { buzzer: null, buzzerLockouts: null });
  }

  /**
   * Writes a value that isn't there yet. Returns false if there is one, or the rules refuse.
   *
   * A plain write would show the host their own press early, and so start collecting presses
   * before slower phones have had the same time. Only a transaction can wait for the server.
   */
  private async writeOnce(target: DatabaseReference, value: unknown): Promise<boolean> {
    try {
      const { committed } = await runTransaction(
        target,
        (existing: unknown) => (existing === null ? value : undefined),
        { applyLocally: false },
      );
      return committed;
    } catch (error) {
      // Unlike other writes, a refused transaction has no error code.
      if (error instanceof Error && error.message === 'permission_denied') {
        return false;
      }
      throw error;
    }
  }

  private lockouts(code: string): DatabaseReference {
    return ref(this.database, `rooms/${code}/buzzerLockouts`);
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
