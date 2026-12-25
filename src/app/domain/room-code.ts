/** Letters that are easy to tell apart when read aloud or off a screen: no I, L or O. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 4;

const ROOM_CODE = new RegExp(`^[${ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

export function generateRoomCode(random: () => number): string {
  return Array.from(
    { length: ROOM_CODE_LENGTH },
    () => ALPHABET[Math.floor(random() * ALPHABET.length)],
  ).join('');
}

/** Returns the code as stored, or null if the text can't be a room code. */
export function parseRoomCode(text: string): string | null {
  const code = text.replace(/\s/g, '').toUpperCase();
  return ROOM_CODE.test(code) ? code : null;
}
