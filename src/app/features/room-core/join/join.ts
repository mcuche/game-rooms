import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DeviceStore } from '../../../application/device-store';
import { JoinRoom } from '../../../application/join-room';
import { MAX_NAME_LENGTH } from '../../../domain/player';

@Component({
  selector: 'app-join',
  imports: [FormsModule, RouterLink],
  templateUrl: './join.html',
})
export class Join {
  private readonly joinRoom = inject(JoinRoom);
  private readonly router = inject(Router);

  /** From the route. */
  readonly code = input.required<string>();

  protected readonly maxNameLength = MAX_NAME_LENGTH;
  protected readonly name = signal(inject(DeviceStore).get('displayName') ?? '');
  protected readonly joining = signal(false);
  protected readonly error = signal('');

  protected async join(): Promise<void> {
    this.error.set('');
    this.joining.set(true);
    try {
      const result = await this.joinRoom.execute(this.code(), this.name());
      if (result.status === 'joined') {
        await this.router.navigate(['/room', result.code], { replaceUrl: true });
      } else {
        this.error.set(
          result.status === 'invalid-name'
            ? 'Enter your name.'
            : 'There’s no open room with this code. Check it with the host.',
        );
      }
    } catch (error) {
      console.error(error);
      this.error.set('You couldn’t join. Check your connection and try again.');
    } finally {
      this.joining.set(false);
    }
  }
}
