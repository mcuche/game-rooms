import { TestBed } from '@angular/core/testing';
import { Observable, Subscription, throwError } from 'rxjs';
import { createFakes } from '../testing/fakes';
import { KeepClockSynced, RESYNC_INTERVAL_MS } from './keep-clock-synced';

describe('KeepClockSynced', () => {
  let fakes: ReturnType<typeof createFakes>;
  let subscription: Subscription;
  const measured = () => fakes.clockSync.measured;

  beforeEach(() => {
    vi.useFakeTimers();
    fakes = createFakes();
    TestBed.configureTestingModule({ providers: fakes.providers });
  });
  afterEach(() => {
    subscription.unsubscribe();
    vi.useRealTimers();
  });
  const start = () => (subscription = TestBed.inject(KeepClockSynced).execute().subscribe());

  it('measures at the start, regularly and on returning to the app', () => {
    start();
    expect(measured()).toBe(1);
    vi.advanceTimersByTime(RESYNC_INTERVAL_MS);
    expect(measured()).toBe(2);
    fakes.clockSync.resumes.next();
    expect(measured()).toBe(3);
  });

  it('waits for a connection, and measures again after a reconnect', () => {
    fakes.store.isOnline.next(false);
    start();
    vi.advanceTimersByTime(RESYNC_INTERVAL_MS);
    expect(measured()).toBe(0);
    fakes.store.isOnline.next(true);
    expect(measured()).toBe(1);
    fakes.store.isOnline.next(false);
    fakes.store.isOnline.next(true);
    expect(measured()).toBe(2);
  });

  it('stops a measurement when the connection drops or the player leaves', () => {
    const stopped = vi.fn();
    vi.spyOn(fakes.clockSync, 'measure').mockImplementation(() => new Observable(() => stopped));
    start();
    fakes.store.isOnline.next(false);
    expect(stopped).toHaveBeenCalledTimes(1);
    fakes.store.isOnline.next(true);
    subscription.unsubscribe();
    expect(stopped).toHaveBeenCalledTimes(2);
  });

  it('measures one at a time, and tries again after a failure', () => {
    const measure = vi.spyOn(fakes.clockSync, 'measure');
    measure.mockReturnValueOnce(throwError(() => new Error('refused')));
    measure.mockReturnValueOnce(new Observable(() => undefined));
    start();
    fakes.clockSync.resumes.next();
    fakes.clockSync.resumes.next();
    expect(measure).toHaveBeenCalledTimes(2);
  });

  it('stops when the player leaves', () => {
    start();
    subscription.unsubscribe();
    vi.advanceTimersByTime(RESYNC_INTERVAL_MS);
    fakes.clockSync.resumes.next();
    expect(measured()).toBe(1);
  });
});
