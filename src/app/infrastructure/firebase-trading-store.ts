import { inject, Injectable } from '@angular/core';
import {
  child,
  DatabaseReference,
  onValue,
  push,
  ref,
  remove,
  serverTimestamp,
  set,
} from 'firebase/database';
import { map, Observable } from 'rxjs';
import { TradingStore } from '../application/trading/trading-store';
import { Amounts, inBoardOrder, TradeOffer, TradeReply, TradeTerms } from '../domain/trade-offer';
import { TradeResource } from '../domain/trade-resources';
import { FIREBASE } from './firebase-app';

type ResourcesRecord = Readonly<Record<string, string>>;

interface ReplyRecord {
  readonly repliedAt: number;
  /** A counter has both "give" and "want". Without them, the player accepts the offer. */
  readonly give?: Amounts;
  readonly want?: Amounts;
}

interface OfferRecord {
  readonly createdBy: string;
  readonly createdAt: number;
  readonly give: Amounts;
  readonly want: Amounts;
  readonly replies?: Readonly<Record<string, ReplyRecord>>;
  readonly picked?: { readonly playerId: string; readonly repliedAt: number };
}

@Injectable()
export class FirebaseTradingStore extends TradingStore {
  private readonly database = inject(FIREBASE).database;

  watchResources(code: string): Observable<readonly TradeResource[]> {
    return this.watch<ResourcesRecord>(this.resources(code)).pipe(map(toResources));
  }

  watchOffers(code: string): Observable<readonly TradeOffer[]> {
    return this.watch<Readonly<Record<string, OfferRecord>>>(this.offers(code)).pipe(map(toOffers));
  }

  async saveResources(code: string, resources: readonly TradeResource[]): Promise<boolean> {
    const record: ResourcesRecord = Object.fromEntries(resources.map(({ id, name }) => [id, name]));
    return accepted(set(this.resources(code), record));
  }

  async postOffer(code: string, playerId: string, { give, want }: TradeTerms): Promise<boolean> {
    const offer = { createdBy: playerId, createdAt: serverTimestamp(), give, want };
    return accepted(set(push(this.offers(code)), offer));
  }

  async reply(
    code: string,
    offerId: string,
    playerId: string,
    counter: TradeTerms | null,
  ): Promise<boolean> {
    const terms = counter ? { give: counter.give, want: counter.want } : {};
    return accepted(
      set(this.replyOf(code, offerId, playerId), { repliedAt: serverTimestamp(), ...terms }),
    );
  }

  async withdraw(code: string, offerId: string, playerId: string): Promise<boolean> {
    return accepted(remove(this.replyOf(code, offerId, playerId)));
  }

  async pick(code: string, offerId: string, { playerId, repliedAt }: TradeReply): Promise<boolean> {
    return accepted(set(child(this.offers(code), `${offerId}/picked`), { playerId, repliedAt }));
  }

  async deleteOffer(code: string, offerId: string): Promise<boolean> {
    return accepted(remove(child(this.offers(code), offerId)));
  }

  private watch<T>(target: DatabaseReference): Observable<T | null> {
    return new Observable((subscriber) =>
      onValue(
        target,
        (snapshot) => subscriber.next(snapshot.val()),
        (error) => subscriber.error(error),
      ),
    );
  }

  private resources(code: string): DatabaseReference {
    return ref(this.database, `rooms/${code}/tradeResources`);
  }

  private offers(code: string): DatabaseReference {
    return ref(this.database, `rooms/${code}/tradeOffers`);
  }

  private replyOf(code: string, offerId: string, playerId: string): DatabaseReference {
    return child(this.offers(code), `${offerId}/replies/${playerId}`);
  }
}

/**
 * Whether the rules accepted the write. Every value here has one writer, or is only deleted,
 * so the rules can settle a race without a transaction.
 */
async function accepted(write: Promise<void>): Promise<boolean> {
  try {
    await write;
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'PERMISSION_DENIED') {
      return false;
    }
    throw error;
  }
}

function toResources(record: ResourcesRecord | null): readonly TradeResource[] {
  // Firebase returns the keys in order, and there are at most ten: r0 to r9.
  return Object.entries(record ?? {}).map(([id, name]) => ({ id, name }));
}

function toOffers(records: Readonly<Record<string, OfferRecord>> | null): readonly TradeOffer[] {
  return inBoardOrder(
    Object.entries(records ?? {})
      // While a reply waits to be sent, this phone can briefly see it without its deleted offer.
      .filter(([, record]) => record.createdBy)
      .map(([id, record]) => ({
        id,
        createdBy: record.createdBy,
        createdAt: record.createdAt,
        terms: { give: record.give, want: record.want },
        replies: Object.entries(record.replies ?? {})
          .map(([playerId, reply]) => toReply(playerId, reply))
          .sort((a, b) => a.repliedAt - b.repliedAt),
        picked: record.picked ?? null,
      })),
  );
}

function toReply(playerId: string, { repliedAt, give, want }: ReplyRecord): TradeReply {
  return { playerId, repliedAt, counter: give && want ? { give, want } : null };
}
