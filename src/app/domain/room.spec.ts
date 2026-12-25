import {
  canClaimHost,
  HOST_AWAY_LIMIT_MS,
  isExpired,
  isHostAway,
  Room,
  ROOM_EXPIRY_MS,
} from './room';

const NOW = 1_000_000_000;

function room(hostAwaySince: number | null, guestAwaySince: number | null = null): Room {
  return {
    code: 'ABCD',
    type: 'buzzer',
    hostId: 'host',
    lastActiveAt: NOW,
    players: [
      { id: 'host', name: 'Host', joinedAt: 1, awaySince: hostAwaySince },
      { id: 'guest', name: 'Guest', joinedAt: 2, awaySince: guestAwaySince },
    ],
  };
}

describe('isExpired', () => {
  it('expires only after the full period without activity', () => {
    expect(isExpired({ lastActiveAt: NOW - ROOM_EXPIRY_MS }, NOW)).toBe(false);
    expect(isExpired({ lastActiveAt: NOW - ROOM_EXPIRY_MS - 1 }, NOW)).toBe(true);
  });
});

describe('isHostAway', () => {
  it('follows the host, not the other players', () => {
    expect(isHostAway(room(null, NOW))).toBe(false);
    expect(isHostAway(room(NOW))).toBe(true);
  });
});

describe('canClaimHost', () => {
  const longAgo = NOW - HOST_AWAY_LIMIT_MS;

  it('is allowed once the host has been away for the limit', () => {
    expect(canClaimHost(room(longAgo + 1), 'guest', NOW)).toBe(false);
    expect(canClaimHost(room(longAgo), 'guest', NOW)).toBe(true);
  });

  it('is refused while the host is connected', () => {
    expect(canClaimHost(room(null), 'guest', NOW)).toBe(false);
  });

  it('is refused for the host, away players and strangers', () => {
    expect(canClaimHost(room(longAgo), 'host', NOW)).toBe(false);
    expect(canClaimHost(room(longAgo, NOW), 'guest', NOW)).toBe(false);
    expect(canClaimHost(room(longAgo), 'stranger', NOW)).toBe(false);
  });
});
