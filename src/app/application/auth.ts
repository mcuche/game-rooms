export abstract class Auth {
  /** Signs in if needed. The ID stays the same in this browser. */
  abstract playerId(): Promise<string>;
}
