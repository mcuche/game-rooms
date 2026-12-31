import { RoomType } from '../../application/room-type';

export const tradingRoomType: RoomType = {
  id: 'trading',
  name: 'Trading room',
  description: 'For games like Catan. Post offers on a shared board.',
  // Until milestone 6.
  comingSoon: true,
  loadView: () => import('./trading-view').then((m) => m.TradingView),
};
