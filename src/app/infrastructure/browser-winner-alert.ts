import { Injectable } from '@angular/core';
import { WinnerAlert } from '../application/buzzer/winner-alert';

/** Buzzes and pauses in turn, for just over 5 seconds. */
export const VIBRATION_MS: readonly number[] = [
  600, 150, 600, 150, 600, 150, 600, 150, 600, 150, 600, 150, 600,
];

/** A short fanfare: C, E, G, then a long high C. Times are in seconds. */
const NOTES = [
  { frequency: 523, start: 0, length: 0.15 },
  { frequency: 659, start: 0.15, length: 0.15 },
  { frequency: 784, start: 0.3, length: 0.15 },
  { frequency: 1047, start: 0.45, length: 0.9 },
];
const VOLUME = 0.6;

@Injectable()
export class BrowserWinnerAlert extends WinnerAlert {
  private audio: AudioContext | null = null;

  prepare(): void {
    if (typeof AudioContext === 'undefined') {
      return;
    }
    this.audio ??= new AudioContext();
    if (this.audio.state !== 'running') {
      // Phones also pause sound when the app goes to the background.
      this.audio.resume().catch(() => undefined);
    }
  }

  start(): () => void {
    // Safari on iPhone doesn't support vibration.
    navigator.vibrate?.([...VIBRATION_MS]);
    const stopSound = this.play();
    return () => {
      navigator.vibrate?.(0);
      stopSound();
    };
  }

  private play(): () => void {
    const audio = this.audio;
    // Without a tap since the page loaded, the sound would only start at the next one.
    if (audio?.state !== 'running') {
      return () => undefined;
    }
    const output = audio.createGain();
    output.connect(audio.destination);
    for (const { frequency, start, length } of NOTES) {
      const from = audio.currentTime + start;
      const note = audio.createOscillator();
      const volume = audio.createGain();
      note.type = 'triangle';
      note.frequency.value = frequency;
      // Fades in and out, because a sudden start or stop clicks.
      volume.gain.setValueAtTime(0, from);
      volume.gain.linearRampToValueAtTime(VOLUME, from + 0.01);
      volume.gain.linearRampToValueAtTime(0, from + length);
      note.connect(volume).connect(output);
      note.start(from);
      note.stop(from + length);
    }
    return () => output.disconnect();
  }
}
