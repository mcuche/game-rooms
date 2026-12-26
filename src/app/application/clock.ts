export abstract class Clock {
  /** Server-adjusted time in milliseconds since the epoch. */
  abstract now(): number;
}
