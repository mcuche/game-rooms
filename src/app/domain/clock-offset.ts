/** One round trip to the server. The first two times are from this phone's own clock. */
export interface ClockSample {
  readonly sentAt: number;
  readonly receivedAt: number;
  /** When the server handled the message, on the server's clock. */
  readonly serverTime: number;
}

/**
 * How far the server's clock is ahead of this phone's, or null without a usable sample.
 * It assumes the server answered halfway through the round trip. That can be wrong by up to half
 * the round trip, so the fastest one is the best estimate.
 */
export function clockOffset(samples: readonly ClockSample[]): number | null {
  const roundTrip = (sample: ClockSample) => sample.receivedAt - sample.sentAt;
  const fastest = samples
    // A negative round trip means that the phone's clock was changed in between.
    .filter((sample) => roundTrip(sample) >= 0)
    .reduce<ClockSample | null>(
      (best, sample) => (!best || roundTrip(sample) < roundTrip(best) ? sample : best),
      null,
    );
  return fastest && Math.round(fastest.serverTime - (fastest.sentAt + fastest.receivedAt) / 2);
}
