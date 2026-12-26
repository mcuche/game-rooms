import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Room } from '../../domain/room';
import { createFakes } from '../../testing/fakes';
import { BuzzerView } from './buzzer-view';

const player = (id: string, name: string) => ({ id, name, joinedAt: 0, awaySince: null });
const room: Room = {
  code: 'ABCD',
  type: 'buzzer',
  hostId: 'host',
  lastActiveAt: 0,
  players: [player('host', 'Hana'), player('ana', 'Ana'), player('ben', 'Ben')],
};

describe('BuzzerView', () => {
  let fakes: ReturnType<typeof createFakes>;
  let fixture: ComponentFixture<BuzzerView>;

  beforeEach(() => {
    fakes = createFakes();
    TestBed.configureTestingModule({ providers: fakes.providers });
  });

  async function open(playerId: string): Promise<void> {
    fixture = TestBed.createComponent(BuzzerView);
    fixture.componentRef.setInput('room', room);
    fixture.componentRef.setInput('playerId', playerId);
    fixture.autoDetectChanges();
    await fixture.whenStable();
  }
  const text = () => (fixture.nativeElement as HTMLElement).textContent;
  const button = () => (fixture.nativeElement as HTMLElement).querySelector('button')!;

  it('lets the host unlock and reset, without a buzzer', async () => {
    await open('host');
    expect(button().textContent).toContain('Unlock buzzers');
    button().click();
    await vi.waitFor(() => expect(text()).toContain('The buzzers are open.'));
    await fakes.buzzer.press('ABCD', 'ana', fakes.clock.time);
    await vi.waitFor(() => expect(text()).toContain('Ana was first.'));
    button().click();
    await vi.waitFor(() => expect(text()).toContain('The buzzers are locked.'));
  });

  it('counts one press when the finger goes down', async () => {
    const press = vi.spyOn(fakes.buzzer, 'press');
    await open('ana');
    expect(button().disabled).toBe(true);
    await fakes.buzzer.unlock('ABCD', 'host');
    await vi.waitFor(() => expect(button().disabled).toBe(false));

    button().dispatchEvent(new Event('pointerdown'));
    button().click();
    await vi.waitFor(() => expect(button().textContent).toContain('Pressed'));
    expect(button().disabled).toBe(true);
    expect(press).toHaveBeenCalledTimes(1);
  });

  it('flashes and vibrates for the winner only', async () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { vibrate }));
    try {
      await open('ana');
      await fakes.buzzer.unlock('ABCD', 'host');
      await fakes.buzzer.saveWinner('ABCD', 'ben');
      await vi.waitFor(() => expect(text()).toContain('Ben was first.'));
      expect(vibrate).not.toHaveBeenCalled();
      await fakes.buzzer.saveWinner('ABCD', 'ana');
      await vi.waitFor(() => expect(text()).toContain('You were first!'));
      expect(button().classList).toContain('won');
      expect(vibrate).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('asks a new host to reset and replay the question', async () => {
    await fakes.buzzer.unlock('ABCD', 'host');
    await open('ana');
    fixture.componentRef.setInput('room', { ...room, hostId: 'ana' });
    await vi.waitFor(() => expect(text()).toContain('Reset, then replay it.'));
    expect(button().textContent).toContain('Reset');
  });

  it('says when an action fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(fakes.buzzer, 'unlock').mockRejectedValue(new Error('disconnected'));
    await open('host');
    button().click();
    await vi.waitFor(() => expect(text()).toContain('That didn’t go through.'));
    expect(button().disabled).toBe(false);
  });
});
