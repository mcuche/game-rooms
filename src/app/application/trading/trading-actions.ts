import { inject, Injectable } from '@angular/core';
import { Room } from '../../domain/room';
import {
  canCancel,
  canChooseResources,
  canFinish,
  canPick,
  canReply,
  canWithdraw,
  isValidTerms,
  TradeOffer,
  TradeReply,
  TradeTerms,
} from '../../domain/trade-offer';
import { parseResources } from '../../domain/trade-resources';
import { whenOnline } from '../connection';
import { RoomStore } from '../room-store';
import { TradingStore } from './trading-store';
import { TradingBoard } from './watch-trading';

/**
 * Every action returns false if it isn't allowed, or if someone else changed the offer first.
 */
@Injectable({ providedIn: 'root' })
export class TradingActions {
  private readonly rooms = inject(RoomStore);
  private readonly store = inject(TradingStore);

  async chooseResources(
    room: Room,
    board: TradingBoard,
    names: readonly string[],
    playerId: string,
  ): Promise<boolean> {
    const resources = parseResources(names);
    return (
      resources !== null &&
      canChooseResources(board.offers, playerId, room.hostId) &&
      this.online(() => this.store.saveResources(room.code, resources))
    );
  }

  async post(
    room: Room,
    board: TradingBoard,
    terms: TradeTerms,
    playerId: string,
  ): Promise<boolean> {
    return (
      isValidTerms(terms, board.resources) &&
      this.online(() => this.store.postOffer(room.code, playerId, terms))
    );
  }

  async accept(room: Room, offer: TradeOffer, playerId: string): Promise<boolean> {
    return (
      canReply(offer, playerId) &&
      this.online(() => this.store.reply(room.code, offer.id, playerId, null))
    );
  }

  async counter(
    room: Room,
    board: TradingBoard,
    offer: TradeOffer,
    terms: TradeTerms,
    playerId: string,
  ): Promise<boolean> {
    return (
      canReply(offer, playerId) &&
      isValidTerms(terms, board.resources) &&
      this.online(() => this.store.reply(room.code, offer.id, playerId, terms))
    );
  }

  async withdraw(room: Room, offer: TradeOffer, playerId: string): Promise<boolean> {
    return (
      canWithdraw(offer, playerId) &&
      this.online(() => this.store.withdraw(room.code, offer.id, playerId))
    );
  }

  /** Takes the reply as the creator saw it, so they never agree to a counter that has changed. */
  async pick(room: Room, offer: TradeOffer, reply: TradeReply, playerId: string): Promise<boolean> {
    return (
      canPick(offer, reply, playerId) &&
      this.online(() => this.store.pick(room.code, offer.id, reply))
    );
  }

  /** For after the swap on the table. */
  async finish(room: Room, offer: TradeOffer, playerId: string): Promise<boolean> {
    return (
      canFinish(offer, playerId) && this.online(() => this.store.deleteOffer(room.code, offer.id))
    );
  }

  async cancel(room: Room, offer: TradeOffer, playerId: string): Promise<boolean> {
    return (
      canCancel(offer, playerId, room.hostId) &&
      this.online(() => this.store.deleteOffer(room.code, offer.id))
    );
  }

  private online(write: () => Promise<boolean>): Promise<boolean> {
    return whenOnline(this.rooms.online(), write);
  }
}
