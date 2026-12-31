import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ROOM_TYPES } from '../../../application/room-type';
import { HOST_AWAY_LIMIT_MS } from '../../../domain/room';
import { createFakes } from '../../../testing/fakes';
import { BuzzerView } from '../../buzzer/buzzer-view';
import { ROOM_CREATED } from '../room-created';
import { RoomPage } from './room';

describe('RoomPage', () => {
  let fakes: ReturnType<typeof createFakes>;
  let fixture: ComponentFixture<RoomPage>;

  beforeEach(async () => {
    // jsdom has no showModal.
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    // Nor scrolling.
    HTMLElement.prototype.scrollIntoView = vi.fn();
    fakes = createFakes();
    TestBed.configureTestingModule({
      providers: [
        ...fakes.providers,
        provideRouter([{ path: 'room/:code', component: RoomPage }], withComponentInputBinding()),
        {
          provide: ROOM_TYPES,
          useValue: [
            { id: 'test', name: 'Test room', description: '', loadView: async () => BuzzerView },
          ],
        },
      ],
    });
    await fakes.store.create({ code: 'ABCD', type: 'test', hostId: 'host', hostName: 'Hana' });
    fakes.store.connect('ABCD', 'host');
  });

  function open(): void {
    fixture = TestBed.createComponent(RoomPage);
    fixture.componentRef.setInput('code', 'ABCD');
    fixture.autoDetectChanges();
  }

  const text = () => (fixture.nativeElement as HTMLElement).textContent;
  const button = (label: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(
      (element) => element.textContent.trim() === label,
    );

  const dialog = () => (fixture.nativeElement as HTMLElement).querySelector('dialog');

  it('opens the invite for a new room, and keeps it open as players join', async () => {
    fakes.auth.id = 'host';
    const harness = await RouterTestingHarness.create();
    await TestBed.inject(Router).navigate(['/room', 'ABCD'], { info: ROOM_CREATED });
    fixture = harness.fixture as ComponentFixture<never>;
    fixture.autoDetectChanges();
    await vi.waitFor(() => expect(dialog()?.open).toBe(true));
    expect(dialog()!.textContent).toContain('No one else has joined yet.');
    await fakes.store.addPlayer('ABCD', 'ana', 'Ana');
    await vi.waitFor(() => expect(dialog()!.textContent).toContain('2 players in the room.'));
    expect(dialog()!.open).toBe(true);
  });

  it('leaves the invite closed when a host who is alone refreshes', async () => {
    fakes.auth.id = 'host';
    open();
    await vi.waitFor(() => expect(button('Invite')).toBeDefined());
    await fixture.whenStable();
    expect(dialog()!.open).toBe(false);
  });

  it('leaves the invite closed for players who join, until they ask for it', async () => {
    await fakes.store.addPlayer('ABCD', 'me', 'Ana');
    open();
    await vi.waitFor(() => expect(button('Invite')).toBeDefined());
    await fixture.whenStable();
    expect(dialog()!.open).toBe(false);
    button('Invite')!.click();
    expect(dialog()!.open).toBe(true);
  });

  it('sends players who have not joined to the join form', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    open();
    await vi.waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(['/join', 'ABCD'], { replaceUrl: true }),
    );
  });

  it('lets a player take over once the host has been away for long enough', async () => {
    await fakes.store.addPlayer('ABCD', 'me', 'Ana');
    open();
    await vi.waitFor(() => expect(text()).toContain('Players (2)'));
    expect(text()).not.toContain('The host is away');

    fakes.store.updatePlayer('ABCD', 'host', { awaySince: fakes.clock.time });
    await vi.waitFor(() => expect(text()).toContain('The host is away'));
    expect(button('Become host')).toBeUndefined();

    fakes.clock.time += HOST_AWAY_LIMIT_MS;
    await vi.waitFor(() => expect(button('Become host')).toBeDefined(), 3000);
    button('Become host')!.click();
    await vi.waitFor(() => expect(button('Yes, become host')).toBeDefined());
    button('Yes, become host')!.click();
    await vi.waitFor(() => expect(text()).toContain('You are now the host.'));
    expect((await fakes.store.get('ABCD'))?.hostId).toBe('me');
  });

  it('does not claim the host is back when taking over fails for another reason', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await fakes.store.addPlayer('ABCD', 'me', 'Ana');
    fakes.store.updatePlayer('ABCD', 'host', { awaySince: fakes.clock.time });
    fakes.clock.time += HOST_AWAY_LIMIT_MS;
    const claim = vi.spyOn(fakes.store, 'claimHost');
    open();

    for (const failure of [
      () => claim.mockResolvedValueOnce(false),
      () => claim.mockRejectedValueOnce(new Error('disconnected')),
    ]) {
      failure();
      await vi.waitFor(() => expect(button('Become host')).toBeDefined(), 3000);
      button('Become host')!.click();
      await vi.waitFor(() => expect(button('Yes, become host')).toBeDefined());
      button('Yes, become host')!.click();
      await vi.waitFor(() => expect(text()).toContain('You couldn’t take over. Try again.'));
      expect(text()).not.toContain('The host is back');
    }
  });

  it('lets a player leave straight away, and then shows them as away', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    await fakes.store.addPlayer('ABCD', 'me', 'Ana');
    open();
    await vi.waitFor(() => expect(button('Leave room')).toBeDefined());
    button('Leave room')!.click();
    expect(navigate).toHaveBeenCalledWith(['/']);

    const awaySince = async () =>
      (await fakes.store.get('ABCD'))!.players.find((player) => player.id === 'me')!.awaySince;
    expect(await awaySince()).toBeNull();
    fixture.destroy();
    expect(await awaySince()).toBe(fakes.clock.time);
  });

  it('asks the host to confirm before leaving', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fakes.auth.id = 'host';
    open();
    await vi.waitFor(() => expect(button('Leave room')).toBeDefined());
    button('Leave room')!.click();
    await vi.waitFor(() => expect(button('Stay')).toBeDefined());
    button('Stay')!.click();
    await vi.waitFor(() => expect(button('Stay')).toBeUndefined());
    button('Leave room')!.click();
    await vi.waitFor(() => expect(button('Stay')).toBeDefined());
    expect(navigate).not.toHaveBeenCalled();
    button('Leave room')!.click();
    expect(navigate).toHaveBeenCalledWith(['/']);
  });

  it('says when the room closes', async () => {
    await fakes.store.addPlayer('ABCD', 'me', 'Ana');
    open();
    await vi.waitFor(() => expect(text()).toContain('Players (2)'));
    await fakes.store.delete('ABCD');
    await vi.waitFor(() => expect(text()).toContain('Room closed'));
  });
});
