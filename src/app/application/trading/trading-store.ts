import { Observable } from 'rxjs';
import { TradeOffer, TradeReply, TradeTerms } from '../../domain/trade-offer';
import { TradeResource } from '../../domain/trade-resources';

/**
 * Writes return false if they are refused, usually because someone else changed the offer first.
 */
export abstract class TradingStore {
  /** Emits the resources now and on every change. There are none until the host chooses them. */
  abstract watchResources(code: string): Observable<readonly TradeResource[]>;
  /** Emits the offers now and on every change, oldest first. */
  abstract watchOffers(code: string): Observable<readonly TradeOffer[]>;
  /** Refused while there are offers. */
  abstract saveResources(code: string, resources: readonly TradeResource[]): Promise<boolean>;
  abstract postOffer(code: string, playerId: string, terms: TradeTerms): Promise<boolean>;
  /** Accepts the offer if there is no counter. Refused once a reply is picked. */
  abstract reply(
    code: string,
    offerId: string,
    playerId: string,
    counter: TradeTerms | null,
  ): Promise<boolean>;
  /** Refused once a reply is picked. */
  abstract withdraw(code: string, offerId: string, playerId: string): Promise<boolean>;
  /** Refused if the reply was withdrawn or replaced. */
  abstract pick(code: string, offerId: string, reply: TradeReply): Promise<boolean>;
  /** Removes an offer that is done or cancelled. Succeeds if it is already gone. */
  abstract deleteOffer(code: string, offerId: string): Promise<boolean>;
}
