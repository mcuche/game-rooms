export const MAX_NAME_LENGTH = 20;

export interface Player {
  readonly id: string;
  readonly name: string;
  readonly joinedAt: number;
  /** When the player went away, or null while they are connected. */
  readonly awaySince: number | null;
}

/** Returns the tidied name, or null if it is empty or too long. */
export function parseDisplayName(text: string): string | null {
  const name = text.trim().replace(/\s+/g, ' ');
  return name.length > 0 && name.length <= MAX_NAME_LENGTH ? name : null;
}
