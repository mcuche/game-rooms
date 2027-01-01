import { TradeResource } from './trade-resources';

// Who can do what, and the amounts, are also enforced in database.rules.json. Change them together.
export const MAX_AMOUNT = 99;

/** How many of each resource, by resource ID. Resources that aren't part of the trade are left out. */
export type Amounts = Readonly<Record<string, number>>;

/** Always seen from the offer's creator, in a counter too: they hand over "give" and get "want". */
export interface TradeTerms {
  readonly give: Amounts;
  readonly want: Amounts;
}

export interface TradeReply {
  readonly playerId: string;
  /** Server time. Also identifies the reply, so a pick can't land on one that has changed since. */
  readonly repliedAt: number;
  /** The terms this player proposes instead, or null if they accept the offer as it is. */
  readonly counter: TradeTerms | null;
}

/** An offer on the board. It is deleted once it is done or cancelled. */
export interface TradeOffer {
  readonly id: string;
  readonly createdBy: string;
  readonly createdAt: number;
  readonly terms: TradeTerms;
  /** At most one per player, in the order they came in. */
  readonly replies: readonly TradeReply[];
  /** The reply the creator picked, or null while the offer is open. */
  readonly picked: Pick<TradeReply, 'playerId' | 'repliedAt'> | null;
}

export function isValidTerms(terms: TradeTerms, resources: readonly TradeResource[]): boolean {
  return [terms.give, terms.want].every((amounts) => {
    const entries = Object.entries(amounts);
    return (
      entries.length > 0 &&
      entries.every(
        ([id, amount]) =>
          resources.some((resource) => resource.id === id) &&
          Number.isInteger(amount) &&
          amount >= 1 &&
          amount <= MAX_AMOUNT,
      )
    );
  });
}

/** The host can change the resources only while no offer uses them. */
export function canChooseResources(
  offers: readonly TradeOffer[],
  playerId: string,
  hostId: string,
): boolean {
  return playerId === hostId && offers.length === 0;
}

export function findReply(offer: TradeOffer, playerId: string): TradeReply | undefined {
  return offer.replies.find((reply) => reply.playerId === playerId);
}

/** Everyone but the creator can reply once. To change a reply, they withdraw it first. */
export function canReply(offer: TradeOffer, playerId: string): boolean {
  return offer.picked === null && offer.createdBy !== playerId && !findReply(offer, playerId);
}

export function canWithdraw(offer: TradeOffer, playerId: string): boolean {
  return offer.picked === null && findReply(offer, playerId) !== undefined;
}

export function canPick(offer: TradeOffer, reply: TradeReply, playerId: string): boolean {
  return (
    offer.picked === null &&
    offer.createdBy === playerId &&
    findReply(offer, reply.playerId)?.repliedAt === reply.repliedAt
  );
}

/** Either side of an agreed trade can say it is done. */
export function canFinish(offer: TradeOffer, playerId: string): boolean {
  return (
    offer.picked !== null && (offer.createdBy === playerId || offer.picked.playerId === playerId)
  );
}

/** Also possible after a reply was picked, for a trade that falls through. */
export function canCancel(offer: TradeOffer, playerId: string, hostId: string): boolean {
  return offer.createdBy === playerId || hostId === playerId;
}

/** What changes hands, or null until a reply is picked. */
export function agreedTerms(offer: TradeOffer): TradeTerms | null {
  return offer.picked && (findReply(offer, offer.picked.playerId)?.counter ?? offer.terms);
}

/** Oldest first, so a new offer never moves the others. */
export function inBoardOrder(offers: readonly TradeOffer[]): readonly TradeOffer[] {
  return [...offers].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
}
