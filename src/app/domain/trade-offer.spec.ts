import {
  agreedTerms,
  canCancel,
  canChooseResources,
  canFinish,
  canPick,
  canReply,
  canWithdraw,
  inBoardOrder,
  isValidTerms,
  TradeOffer,
  TradeReply,
} from './trade-offer';

const terms = { give: { r0: 2 }, want: { r1: 1 } };
const counterTerms = { give: { r0: 3 }, want: { r1: 1 } };
const accept: TradeReply = { playerId: 'ana', repliedAt: 110, counter: null };
const counter: TradeReply = { playerId: 'ben', repliedAt: 120, counter: counterTerms };
const picked = { playerId: 'ana', repliedAt: 110 };

const offer = (change: Partial<TradeOffer> = {}): TradeOffer => ({
  id: 'o1',
  createdBy: 'maker',
  createdAt: 100,
  terms,
  replies: [accept, counter],
  picked: null,
  ...change,
});
const agreed = offer({ picked });

describe('trade offer', () => {
  it('lets everyone but the creator reply once, the host included', () => {
    expect(canReply(offer(), 'cas')).toBe(true);
    expect(canReply(offer(), 'host')).toBe(true);
    expect(canReply(offer(), 'maker')).toBe(false);
    expect(canReply(offer(), 'ana')).toBe(false);
  });

  it('takes no replies or withdrawals once someone is picked', () => {
    expect(canReply(agreed, 'cas')).toBe(false);
    expect(canWithdraw(agreed, 'ana')).toBe(false);
    expect(canWithdraw(agreed, 'ben')).toBe(false);
  });

  it('lets players withdraw only their own reply', () => {
    expect(canWithdraw(offer(), 'ana')).toBe(true);
    expect(canWithdraw(offer(), 'cas')).toBe(false);
    expect(canWithdraw(offer(), 'maker')).toBe(false);
  });

  it('lets only the creator pick, once', () => {
    expect(canPick(offer(), accept, 'maker')).toBe(true);
    expect(canPick(offer(), counter, 'maker')).toBe(true);
    expect(canPick(offer(), accept, 'ana')).toBe(false);
    expect(canPick(offer(), accept, 'host')).toBe(false);
    expect(canPick(agreed, counter, 'maker')).toBe(false);
  });

  it('refuses to pick a reply that was withdrawn or replaced', () => {
    expect(canPick(offer({ replies: [counter] }), accept, 'maker')).toBe(false);
    expect(canPick(offer(), { ...counter, repliedAt: 119 }, 'maker')).toBe(false);
  });

  it('lets either side finish, only once agreed', () => {
    expect(canFinish(offer(), 'maker')).toBe(false);
    expect(canFinish(offer(), 'ana')).toBe(false);
    expect(canFinish(agreed, 'maker')).toBe(true);
    expect(canFinish(agreed, 'ana')).toBe(true);
    expect(canFinish(agreed, 'ben')).toBe(false);
    expect(canFinish(agreed, 'host')).toBe(false);
  });

  it('lets the creator and the host cancel at any point', () => {
    for (const state of [offer(), agreed]) {
      expect(canCancel(state, 'maker', 'host')).toBe(true);
      expect(canCancel(state, 'host', 'host')).toBe(true);
      expect(canCancel(state, 'ana', 'host')).toBe(false);
    }
  });

  it('agrees on the counter if one is picked, and on the offer otherwise', () => {
    expect(agreedTerms(offer())).toBeNull();
    expect(agreedTerms(agreed)).toEqual(terms);
    expect(agreedTerms(offer({ picked: { playerId: 'ben', repliedAt: 120 } }))).toEqual(
      counterTerms,
    );
  });

  it('lets only the host change the resources, while there are no offers', () => {
    expect(canChooseResources([], 'host', 'host')).toBe(true);
    expect(canChooseResources([], 'ana', 'host')).toBe(false);
    expect(canChooseResources([offer()], 'host', 'host')).toBe(false);
  });

  it('needs whole amounts from 1 to 99 of known resources on both sides', () => {
    const resources = [
      { id: 'r0', name: 'Wood' },
      { id: 'r1', name: 'Ore' },
    ];
    const valid = (give: Record<string, number>, want: Record<string, number> = { r1: 1 }) =>
      isValidTerms({ give, want }, resources);
    expect(valid({ r0: 1, r1: 99 })).toBe(true);
    for (const amount of [0, -1, 1.5, 100, NaN]) {
      expect(valid({ r0: amount })).toBe(false);
    }
    expect(valid({ r2: 1 })).toBe(false);
    expect(valid({})).toBe(false);
    expect(valid({ r0: 1 }, {})).toBe(false);
  });

  it('puts new offers at the bottom, and orders ties the same way every time', () => {
    const [a, b, c] = [
      offer({ id: 'a', createdAt: 200 }),
      offer({ id: 'b', createdAt: 100 }),
      offer({ id: 'c', createdAt: 200 }),
    ];
    expect(inBoardOrder([c, a, b])).toEqual([b, a, c]);
    expect(inBoardOrder([a, b, c])).toEqual([b, a, c]);
  });
});
