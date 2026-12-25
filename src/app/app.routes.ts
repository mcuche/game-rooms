import { Routes } from '@angular/router';
import { Home } from './features/room-core/home/home';

export const routes: Routes = [
  { path: '', component: Home },
  {
    path: 'join/:code',
    loadComponent: () => import('./features/room-core/join/join').then((m) => m.Join),
  },
  {
    path: 'room/:code',
    loadComponent: () => import('./features/room-core/room/room').then((m) => m.RoomPage),
  },
  { path: '**', redirectTo: '' },
];
