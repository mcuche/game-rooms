import { generateRoomCode, parseRoomCode } from './room-code';

describe('room code', () => {
  it('generates codes that parse, across the whole random range', () => {
    for (const value of [0, 0.25, 0.5, 0.999999]) {
      const code = generateRoomCode(() => value);
      expect(parseRoomCode(code)).toBe(code);
    }
  });

  it('ignores case and spaces', () => {
    expect(parseRoomCode(' ab cd ')).toBe('ABCD');
  });

  it.each(['', 'ABC', 'ABCDE', 'AB1D', 'ABCO', 'AB/D'])('rejects %j', (text) => {
    expect(parseRoomCode(text)).toBeNull();
  });
});
