// These limits are also enforced in database.rules.json. Change them together.
export const MIN_RESOURCES = 2;
export const MAX_RESOURCES = 10;
export const MAX_RESOURCE_NAME_LENGTH = 20;

export const CATAN_RESOURCES: readonly string[] = ['Wood', 'Brick', 'Wool', 'Grain', 'Ore'];

export interface TradeResource {
  /** "r0" to "r9", in the order the host listed them. */
  readonly id: string;
  readonly name: string;
}

/**
 * Returns the resources with tidied names.
 * Returns null if there are too few or too many, or a name is empty, too long or used twice.
 */
export function parseResources(names: readonly string[]): readonly TradeResource[] | null {
  const tidied = names.map((name) => name.trim().replace(/\s+/g, ' '));
  const distinct = new Set(tidied.map((name) => name.toLowerCase()));
  const valid =
    tidied.length >= MIN_RESOURCES &&
    tidied.length <= MAX_RESOURCES &&
    distinct.size === tidied.length &&
    tidied.every((name) => name.length > 0 && name.length <= MAX_RESOURCE_NAME_LENGTH);
  return valid ? tidied.map((name, index) => ({ id: `r${index}`, name })) : null;
}
