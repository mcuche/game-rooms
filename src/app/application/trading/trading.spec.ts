import { TestBed } from '@angular/core/testing';
import { Room } from '../../domain/room';
import { createFakes } from '../../testing/fakes';
import { TradingActions } from './trading-actions';
import { TradingBoard, WatchTrading } from './watch-trading';

const room: Room = { code: 'ABCD', type: 'trading', hostId: 'host', lastActiveAt: 0, players: [] };
const terms = { give: { r0: 2 }, want: { r1: 1 } };
const counterTerms = { give: { r0: 3 }, want: { r1: 1 } };

describe('trading use cases', () => {
  let fakes: ReturnType<typeof createFakes>;
  let actions: TradingActions;
  let board: TradingBoard;

  beforeEach(async () => {
    fakes = createFakes();
    TestBed.configureTestingModule({ providers: fakes.providers });
    actions = TestBed.inject(TradingActions);
    TestBed.inject(WatchTrading)
      .execute('ABCD')
      .subscribe((latest) => (board = latest));
    await actions.chooseResources(room, board, ['Wood', 'Ore'], 'host');
  });

  /** Posts an offer as "maker", with an accept from Ana and a counter from Ben. */
  const postWithReplies = async () => {
    expect(await actions.post(room, board, terms, 'maker')).toBe(true);
    expect(await actions.accept(room, board.offers[0], 'ana')).toBe(true);
    fakes.clock.time += 1;
    expect(await actions.counter(room, board, board.offers[0], counterTerms, 'ben')).toBe(true);
  };

  it('plays a trade: post, reply, pick, done', async () => {
    await postWithReplies();
    expect(board.offers[0].replies.map((reply) => reply.counter)).toEqual([null, counterTerms]);
    const [, counter] = board.offers[0].replies;
    expect(await actions.pick(room, board.offers[0], counter, 'maker')).toBe(true);
    expect(board.offers[0].picked?.playerId).toBe('ben');
    expect(await actions.finish(room, board.offers[0], 'ben')).toBe(true);
    expect(board.offers).toEqual([]);
  });

  it('lets only the host choose valid resources, while there are no offers', async () => {
    expect(await actions.chooseResources(room, board, ['A', 'B'], 'ana')).toBe(false);
    expect(await actions.chooseResources(room, board, ['A'], 'host')).toBe(false);
    expect(await actions.chooseResources(room, board, ['Salt', 'Fish'], 'host')).toBe(true);
    expect(board.resources.map(({ name }) => name)).toEqual(['Salt', 'Fish']);
    await actions.post(room, board, terms, 'ana');
    expect(await actions.chooseResources(room, board, ['A', 'B'], 'host')).toBe(false);
  });

  it('refuses offers and counters with invalid terms', async () => {
    const invalid = { give: { r5: 1 }, want: { r1: 1 } };
    expect(await actions.post(room, board, invalid, 'maker')).toBe(false);
    await actions.post(room, board, terms, 'maker');
    expect(await actions.counter(room, board, board.offers[0], invalid, 'ana')).toBe(false);
    expect(board.offers[0].replies).toEqual([]);
  });

  it('keeps each action for the players who may do it', async () => {
    await postWithReplies();
    const [offer] = board.offers;
    expect(await actions.accept(room, offer, 'maker')).toBe(false);
    expect(await actions.accept(room, offer, 'ana')).toBe(false);
    expect(await actions.counter(room, board, offer, terms, 'ana')).toBe(false);
    expect(await actions.withdraw(room, offer, 'cas')).toBe(false);
    expect(await actions.pick(room, offer, offer.replies[0], 'ana')).toBe(false);
    expect(await actions.finish(room, offer, 'maker')).toBe(false);
    expect(await actions.cancel(room, offer, 'ana')).toBe(false);
    expect(board.offers).toEqual([offer]);
  });

  it('lets a player withdraw and reply again', async () => {
    await postWithReplies();
    expect(await actions.withdraw(room, board.offers[0], 'ana')).toBe(true);
    expect(await actions.counter(room, board, board.offers[0], counterTerms, 'ana')).toBe(true);
  });

  it('refuses to pick a counter that changed before the pick arrived', async () => {
    await postWithReplies();
    const seen = board.offers[0];
    await actions.withdraw(room, seen, 'ben');
    fakes.clock.time += 1;
    await actions.counter(room, board, board.offers[0], terms, 'ben');
    expect(await actions.pick(room, seen, seen.replies[1], 'maker')).toBe(false);
    expect(board.offers[0].picked).toBeNull();
  });

  it('lets the creator and the host cancel an agreed trade', async () => {
    for (const player of ['maker', 'host']) {
      await postWithReplies();
      await actions.pick(room, board.offers[0], board.offers[0].replies[0], 'maker');
      expect(await actions.cancel(room, board.offers[0], player)).toBe(true);
      expect(board.offers).toEqual([]);
    }
  });

  it('waits for the connection', async () => {
    fakes.store.isOnline.next(false);
    const posting = actions.post(room, board, terms, 'maker');
    await Promise.resolve();
    expect(board.offers).toEqual([]);
    fakes.store.isOnline.next(true);
    expect(await posting).toBe(true);
    expect(board.offers).toHaveLength(1);
  });
});
