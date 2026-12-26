import { RoomType } from '../../application/room-type';

export const buzzerRoomType: RoomType = {
  id: 'buzzer',
  name: 'Buzzer room',
  description: 'For quizzes. The first press gets to answer.',
  loadView: () => import('./buzzer-view').then((m) => m.BuzzerView),
};
