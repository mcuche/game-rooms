import { parseDisplayName } from './player';

describe('parseDisplayName', () => {
  it('tidies spaces', () => {
    expect(parseDisplayName('  Ana   Lee ')).toBe('Ana Lee');
  });

  it('accepts 20 characters and rejects 21', () => {
    expect(parseDisplayName('x'.repeat(20))).toBe('x'.repeat(20));
    expect(parseDisplayName('x'.repeat(21))).toBeNull();
  });

  it('rejects a blank name', () => {
    expect(parseDisplayName('   ')).toBeNull();
  });
});
