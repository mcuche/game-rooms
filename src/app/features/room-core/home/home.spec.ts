import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ROOM_TYPES, RoomType } from '../../../application/room-type';
import { createFakes } from '../../../testing/fakes';
import { ROOM_CREATED } from '../room-created';
import { Home } from './home';

const loadView = () => Promise.reject(new Error('Not needed here'));
const roomTypes: readonly RoomType[] = [
  { id: 'later', name: 'Later room', description: '', comingSoon: true, loadView },
  { id: 'ready', name: 'Ready room', description: '', loadView },
];

describe('Home', () => {
  let fakes: ReturnType<typeof createFakes>;
  let fixture: ComponentFixture<Home>;

  beforeEach(async () => {
    fakes = createFakes();
    fakes.device.set('displayName', 'Hana');
    TestBed.configureTestingModule({
      providers: [
        ...fakes.providers,
        provideRouter([]),
        { provide: ROOM_TYPES, useValue: roomTypes },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(Home);
    fixture.autoDetectChanges();
    await fixture.whenStable();
  });

  const options = () => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLLabelElement>('.option'),
  ];

  it('shows a room type that is coming soon, but doesn’t let the host pick it', () => {
    const [later, ready] = options();
    expect(later.textContent).toContain('Coming soon');
    expect(later.querySelector('input')!.disabled).toBe(true);
    expect(ready.textContent).not.toContain('Coming soon');
    expect(ready.querySelector('input')!.disabled).toBe(false);
  });

  it('creates a room of the first type that is available', async () => {
    const [later, ready] = options();
    expect(ready.querySelector('input')!.checked).toBe(true);
    later.click();
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')]
      .find((button) => button.textContent.trim() === 'Create room')!
      .click();
    await vi.waitFor(() => expect(fakes.store.rooms.value.size).toBe(1));
    const [room] = fakes.store.rooms.value.values();
    expect(room.type).toBe('ready');
    await vi.waitFor(() =>
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/room', room.code], {
        info: ROOM_CREATED,
      }),
    );
  });
});
