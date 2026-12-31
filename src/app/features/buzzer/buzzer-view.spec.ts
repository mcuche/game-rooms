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
  const element = () => fixture.nativeElement as HTMLElement;
  const button = () => element().querySelector<HTMLButtonElement>('.buzzer')!;
  const control = () => element().querySelector<HTMLButtonElement>('button:not(.buzzer)');

  it('lets the host unlock, press and reset', async () => {
    await open('host');
    expect(control()!.textContent).toContain('Unlock buzzers');
    control()!.click();
    await vi.waitFor(() => expect(button().textContent).toContain('Get ready'));
    fakes.clock.time = fakes.buzzer.round.value!.unlockedAt;
    await vi.waitFor(() => expect(button().textContent).toContain('Buzz!'));
    await vi.waitFor(() => expect(button().disabled).toBe(false));
    button().click();
    await vi.waitFor(() => expect(text()).toContain('You were first!'));
    control()!.click();
    await vi.waitFor(() => expect(text()).toContain('The buzzers are locked.'));
  });

  it('keeps the host’s buzzer off until the server confirms the unlock', async () => {
    const unlock = fakes.buzzer.unlock.bind(fakes.buzzer);
    let confirm = () => {};
    vi.spyOn(fakes.buzzer, 'unlock').mockImplementation(async (code, hostId) => {
      await unlock(code, hostId);
      await new Promise<void>((resolve) => (confirm = resolve));
    });
    await open('host');
    control()!.click();
    await vi.waitFor(() => expect(text()).toContain('Go!'));
    expect(button().disabled).toBe(true);
    confirm();
    await vi.waitFor(() => expect(button().disabled).toBe(false));
  });

  it('shows the press while it is on its way, and allows another try if it fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let fail = () => {};
    vi.spyOn(fakes.buzzer, 'press').mockReturnValue(
      new Promise((_, reject) => (fail = () => reject(new Error('disconnect')))),
    );
    await open('ana');
    await fakes.buzzer.unlock('ABCD', 'host');
    await vi.waitFor(() => expect(button().textContent).toContain('Buzz!'));
    button().click();
    await vi.waitFor(() => expect(button().textContent).toContain('Pressed'));
    fail();
    await vi.waitFor(() => expect(text()).toContain('That didn’t go through.'));
    expect(button().disabled).toBe(false);
  });

  it('locks a player out for pressing early, and tells everyone', async () => {
    await open('ana');
    const opensAt = fakes.clock.time + 3000;
    await fakes.buzzer.unlock('ABCD', 'host', opensAt);
    await vi.waitFor(() => expect(button().textContent).toContain('Get ready'));
    button().dispatchEvent(new Event('pointerdown'));
    button().click();
    await vi.waitFor(() => expect(button().textContent).toContain('Locked out'));
    expect(text()).toContain('You pressed too early.');
    expect(text()).toContain('Locked out: Ana');
    expect(button().disabled).toBe(true);
    fakes.clock.time = opensAt;
    await new Promise((resolve) => setTimeout(resolve, 300));
    await fixture.whenStable();
    expect(button().disabled).toBe(true);
    expect(control()).toBeNull();
  });

  it('lets the host clear lockouts when there are any', async () => {
    const clear = () =>
      [...element().querySelectorAll('button')].find((b) => b.textContent?.includes('Clear'));
    await open('host');
    expect(clear()).toBeUndefined();
    await fakes.buzzer.lockOut('ABCD', 'ben', fakes.clock.time);
    await vi.waitFor(() => expect(text()).toContain('Locked out: Ben'));
    clear()!.click();
    await vi.waitFor(() => expect(text()).not.toContain('Locked out'));
    expect(clear()).toBeUndefined();
  });

  it('keeps the clock synced only while it is open', async () => {
    await open('ana');
    expect(fakes.clockSync.measured).toBe(1);
    fixture.destroy();
    fakes.clockSync.resumes.next();
    expect(fakes.clockSync.measured).toBe(1);
  });

  it('shows host controls to the host only', async () => {
    await open('ana');
    expect(control()).toBeNull();
  });

  it('counts one press when the finger goes down', async () => {
    const press = vi.spyOn(fakes.buzzer, 'press');
    await open('ana');
    await fakes.buzzer.unlock('ABCD', 'host');
    await vi.waitFor(() => expect(button().textContent).toContain('Buzz!'));

    button().dispatchEvent(new Event('pointerdown'));
    button().click();
    await vi.waitFor(() => expect(button().textContent).toContain('Pressed'));
    expect(button().disabled).toBe(true);
    expect(press).toHaveBeenCalledTimes(1);
  });

  it('flashes and alerts the winner only, until the host resets', async () => {
    await open('ana');
    await fakes.buzzer.unlock('ABCD', 'host');
    await fakes.buzzer.saveWinner('ABCD', 'ben');
    await vi.waitFor(() => expect(text()).toContain('Ben was first.'));
    expect(fakes.alert.started).toBe(0);
    await fakes.buzzer.saveWinner('ABCD', 'ana');
    await vi.waitFor(() => expect(text()).toContain('You were first!'));
    expect(button().classList).toContain('won');
    expect(fakes.alert).toMatchObject({ started: 1, active: true });
    await fakes.buzzer.reset();
    await vi.waitFor(() => expect(fakes.alert.active).toBe(false));
  });

  it('shows "Get ready" without the time left until the buzzers open', async () => {
    await open('ana');
    await fakes.buzzer.unlock('ABCD', 'host', fakes.clock.time + 3000);
    await vi.waitFor(() => expect(button().textContent).toContain('Get ready'));
    expect(text()).not.toMatch(/\d/);
    fakes.clock.time += 3000;
    await vi.waitFor(() => expect(button().textContent).toContain('Buzz!'));
  });

  it('takes no presses before the host unlocks', async () => {
    const lockOut = vi.spyOn(fakes.buzzer, 'lockOut');
    await open('ana');
    expect(button().disabled).toBe(true);
    button().dispatchEvent(new Event('pointerdown'));
    button().click();
    await fixture.whenStable();
    expect(lockOut).not.toHaveBeenCalled();
    expect(text()).toContain('Wait for the host to unlock the buzzers.');
  });

  it('tells the other players that they were too late', async () => {
    await open('ana');
    await fakes.buzzer.unlock('ABCD', 'host');
    await fakes.buzzer.saveWinner('ABCD', 'ben');
    await vi.waitFor(() => expect(button().textContent).toContain('Too late'));
    expect(button().classList).toContain('late');
    expect(button().disabled).toBe(true);
  });

  it('warns that pressing early locks you out', async () => {
    await open('ana');
    await fakes.buzzer.unlock('ABCD', 'host', fakes.clock.time + 3000);
    await vi.waitFor(() => expect(text()).toContain('Pressing early locks you out.'));
  });

  it('asks a new host to reset and replay the question', async () => {
    await fakes.buzzer.unlock('ABCD', 'host');
    await open('ana');
    fixture.componentRef.setInput('room', { ...room, hostId: 'ana' });
    await vi.waitFor(() => expect(text()).toContain('Reset, then replay it.'));
    expect(control()!.textContent).toContain('Reset');
    expect(button().disabled).toBe(true);
  });

  it('says when an action fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(fakes.buzzer, 'unlock').mockRejectedValue(new Error('disconnected'));
    await open('host');
    control()!.click();
    await vi.waitFor(() => expect(text()).toContain('That didn’t go through.'));
    expect(control()!.disabled).toBe(false);
  });
});
