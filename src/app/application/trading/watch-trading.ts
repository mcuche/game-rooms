import { inject, Injectable } from '@angular/core';
import { combineLatest, Observable } from 'rxjs';
import { TradeOffer } from '../../domain/trade-offer';
import { TradeResource } from '../../domain/trade-resources';
import { TradingStore } from './trading-store';

export interface TradingBoard {
  /** Empty until the host chooses them. */
  readonly resources: readonly TradeResource[];
  /** Oldest first. */
  readonly offers: readonly TradeOffer[];
}

@Injectable({ providedIn: 'root' })
export class WatchTrading {
  private readonly store = inject(TradingStore);

  /** Follows the board, starting once both the resources and the offers have loaded. */
  execute(code: string): Observable<TradingBoard> {
    return combineLatest({
      resources: this.store.watchResources(code),
      offers: this.store.watchOffers(code),
    });
  }
}
