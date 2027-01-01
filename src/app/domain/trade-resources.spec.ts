import { CATAN_RESOURCES, parseResources } from './trade-resources';

describe('trade resources', () => {
  it('numbers the resources in order and tidies their names', () => {
    expect(parseResources(['  Red   fish ', 'Salt'])).toEqual([
      { id: 'r0', name: 'Red fish' },
      { id: 'r1', name: 'Salt' },
    ]);
    expect(parseResources(CATAN_RESOURCES)).toHaveLength(5);
  });

  it('takes 2 to 10 resources', () => {
    const names = (count: number) => Array.from({ length: count }, (_, i) => `Card ${i}`);
    expect(parseResources(names(1))).toBeNull();
    expect(parseResources(names(2))).toHaveLength(2);
    expect(parseResources(names(10))?.at(-1)?.id).toBe('r9');
    expect(parseResources(names(11))).toBeNull();
  });

  it('refuses names that are empty, too long or used twice', () => {
    expect(parseResources(['Salt', ' '])).toBeNull();
    expect(parseResources(['Salt', 'x'.repeat(20)])).toHaveLength(2);
    expect(parseResources(['Salt', 'x'.repeat(21)])).toBeNull();
    expect(parseResources(['Salt', ' salt'])).toBeNull();
  });
});
