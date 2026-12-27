import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AppUpdates } from '../../../application/app-updates';
import { UpdateNotice } from './update-notice';

@Component({ template: '' })
class Page {}

describe('UpdateNotice', () => {
  const ready = new BehaviorSubject(false);
  const apply = vi.fn();
  let fixture: ComponentFixture<UpdateNotice>;

  beforeEach(() => {
    ready.next(false);
    apply.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: Page },
          { path: 'join/:code', component: Page },
          { path: 'room/:code', component: Page },
        ]),
        { provide: AppUpdates, useValue: { ready: () => ready, apply } },
      ],
    });
    fixture = TestBed.createComponent(UpdateNotice);
    fixture.autoDetectChanges();
  });

  const go = async (url: string) => {
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
  };
  const update = async () => {
    ready.next(true);
    await fixture.whenStable();
  };
  const element = () => fixture.nativeElement as HTMLElement;

  it.each(['/', '/join/ABCD'])('updates by itself on %s', async (url) => {
    await go(url);
    expect(apply).not.toHaveBeenCalled();
    await update();
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('asks first in a room', async () => {
    await go('/room/ABCD');
    expect(element().textContent.trim()).toBe('');
    await update();
    expect(element().textContent).toContain('A new version is ready.');
    expect(apply).not.toHaveBeenCalled();
    element().querySelector('button')!.click();
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('asks first once someone is using the screen', async () => {
    await go('/');
    document.dispatchEvent(new Event('pointerdown'));
    await update();
    expect(element().textContent).toContain('A new version is ready.');
    expect(apply).not.toHaveBeenCalled();
  });

  it('updates after leaving the room', async () => {
    await go('/room/ABCD');
    await update();
    document.dispatchEvent(new Event('pointerdown'));
    await go('/');
    expect(apply).toHaveBeenCalledTimes(1);
  });
});
