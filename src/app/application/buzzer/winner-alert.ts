/** Gets the winner's attention. What it can do depends on the phone. */
export abstract class WinnerAlert {
  /** Call this on every tap: browsers only allow sound after one. */
  abstract prepare(): void;
  /** Returns a function that ends the alert early. */
  abstract start(): () => void;
}
