# Game rooms app — v1 plan

Dec 20, 2026 · @Manu Cuche

## Overview

One app for in-person games: players join a shared virtual room on their phones, and the host picks the room type when creating it. v1 ships two room types on one shared room core:

- **Buzzer room** for quizzes: the first fair press gets to answer, instead of everyone shouting.
- **Trading room** for games like Catan: players post trade offers on a live board instead of announcing them out loud.

The game itself stays on the table. The app only handles the parts that get chaotic when everyone talks at once.

## Architecture

An Angular PWA talks to a .NET server over SignalR, and each room type is a module behind one IRoomType interface.

```
Angular PWA (client)
  Room shell (join, players) | Buzzer UI* | Trading board UI*
        |
        |  SignalR over WebSocket
        v
.NET server (clean architecture)
  Presentation    RoomHub (SignalR)
  Infrastructure  In-memory room store, Server clock
  Application     RoomService, BuzzerModule*, TradingModule*
  Domain          Room, Player, BuzzerRound, Offer

* = room-type module; modules implement IRoomType and the core never references them.
Each layer depends only on layers below it; Domain depends on nothing.
```

Adding a third room type later means a new UI component and a new module, with no change to the room core.

## Room core

The core handles everything both room types share, so a new room type never touches it.

- **Create a room:** the host picks a room type and gets a short join code plus a QR code.
- **Join:** players open a link (PWA, no install, no account), enter the code and a display name.
- **Presence:** a live player list; players who disconnect are shown as away and rejoin with the same identity on reconnect.
- **Host role:** the room creator is the host and gets host-only controls from the active room type.
- **Lifetime:** rooms live in memory and expire after a period of inactivity; no persistence in v1.
- **Host leaving:** if the host is away for more than 60 seconds, the host role passes to the player who joined earliest among those connected, and everyone sees who the new host is. A returning former host rejoins as a normal player. If nobody is connected, the room just waits until it expires.

**Defaults**

- Join code: 4 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no look-alike characters), case-insensitive, unique among live rooms. The join link is `/join/<code>`; the QR code encodes that link.
- Display names: 1 to 20 characters after trimming, unique in the room (case-insensitive). A taken name gets a clear message, not a silent change.
- Players per room: at most 20.
- Identity: on joining, the server gives the player a random player ID; the client keeps it in `localStorage` per room code and sends it on reconnect to get the same identity back.
- Away: shown as soon as the connection drops; the player stays in the list until the room expires.
- Expiry: a room expires after 30 minutes with no connected player, or 4 hours with no action from anyone. Clients of an expired room see "This room has closed".
- Rooms per server: at most 1,000 live rooms; creating one more returns a clear "try again later" error.

## Buzzer room

The earliest press wins, measured on a synced clock so slower Wi-Fi doesn’t decide the race.

**Question cycle**

1. The host unlocks the buzzers.
2. Players press; each press carries the phone’s synced timestamp.
3. The server waits a short collection window (about 150 ms) after the first press arrives, then picks the earliest timestamp.
4. Everyone sees who won; the winner’s phone vibrates and flashes.
5. The host resets for the next question.

**Clock sync**

- On join, and every so often after, each client pings the server several times and records round-trip time and server time.
- The client keeps the offset from the pings with the lowest round trip (NTP-style) and stamps presses with server-adjusted time.
- The server rejects timestamps that are implausible (in the future, or earlier than the unlock).

**Early-press lockout**

- A press before the host unlocks locks that player out for the rest of the question.
- The host can clear all lockouts at any time; reset also clears them.

**Host controls:** unlock, reset, clear lockouts.

**Defaults**

- The host plays too: the host's screen shows both the controls and a buzzer, and the host can press like anyone else.
- Collection window: 150 ms after the first press arrives, configurable on the server.
- Clock sync: a burst of 8 pings on join and on every reconnect, then a burst every 30 seconds; the offset comes from the 3 pings with the lowest round trip.
- Implausible timestamps: more than 100 ms ahead of the server's clock when they arrive, or earlier than the unlock. A rejected press counts as no press (no lockout), and the server logs it.
- Ties (same timestamp to the millisecond): the press that arrived first wins.
- One press per player per question; later presses are ignored.
- "Who won" shows the winner's name to everyone; the winner's phone vibrates (where the browser supports it) and the screen flashes for about one second.

## Trading room

A live offer board for open trading; what players own stays secret, and the real cards change hands on the table.

**Resources**

- The host picks a template on creation: Catan (wood, brick, wool, grain, ore) or a custom list for any game.

**Offers**

- Any player posts an offer: give X, want Y, in amounts per resource.
- Every player sees the board update live.
- Other players can accept or send a counter-offer.
- If several players accept, the offer’s creator picks one; the trade happens on the table and the offer closes.

**Cancelling**

- The player who made an offer can cancel it.
- The host can cancel any offer, to clear stale ones.

**Offer states:** open → accepted (creator picks a partner) → done, or open → cancelled.

No inventory tracking and no turn tracking: any player can trade with any other at any time.

**Defaults**

- Custom resource list: 1 to 10 resources, each name 1 to 20 characters, unique. The list is fixed once the room is created.
- Amounts: whole numbers from 1 to 20 per resource. An offer gives at least one resource and wants at least one, and the same resource can't be on both sides.
- Open offers per player: at most 5 at a time.
- Accepting: a player can't accept their own offer. Acceptances are listed on the offer; a player can withdraw theirs while the offer is open.
- Counter-offer: a new public offer from the counter-offering player to the original creator, with the sides swapped and amounts changed, shown linked to the original. The original stays open. (Private offers stay in "Later".)
- Picking a partner closes the offer as done and clears the other acceptances; the board shows "<creator> traded with <partner>".
- Done and cancelled offers leave the board after 10 seconds, and a short history of the last 20 shows below it.
- A player who leaves keeps their open offers; the host can cancel them.

## Build order

The core and the buzzer come first, because the buzzer tests the hardest part (real-time sync) on the smallest feature. Each milestone is done when all its **Done when** checks pass, each one covered by an automated test (unit, hub integration or Playwright) unless it says otherwise. A **Human check** needs people and phones: the agent builds everything for it, writes the checklist, and carries on with the next milestone while it waits.

0. **Setup:** the solution and projects in the layout from `CLAUDE.md`, the Angular PWA with ESLint, the test projects, Playwright, and a GitHub Actions workflow that runs every check from `CLAUDE.md` on each pull request.
   - Done when: the workflow passes on an empty app that opens in a browser, and a test checks that Domain and Application reference no outer project.
1. **Room core:** create and join by code, player list, host role, reconnect, SignalR hub, QR code, expiry, host handover.
   - Done when: in Playwright, one player creates a room and three join by code; all four see the same live list; one reloads the page and comes back as the same player; the host leaves and the role passes on after the timeout (a fake clock in the tests); an expired room shows "This room has closed"; bad codes and taken names get clear messages.
2. **Buzzer room:** unlock, press, winner, reset; first with server arrival order.
   - Done when: unit tests cover the round's states (locked, unlocked, won, reset); in Playwright, three players press after an unlock, everyone sees the same winner, and reset starts a new question.
3. **Clock sync:** add the ping-based offset and the collection window.
   - Done when: unit tests pick the earliest timestamp within the window, reject implausible timestamps and compute the offset from the lowest round trips; in Playwright, with an added delay of 200 ms on one player's connection, that player still wins when they press 50 ms earlier.
   - Human check: phones on different networks (Wi-Fi and mobile data) at the same table; the fastest press wins in at least 9 of 10 tries.
4. **Lockout:** early-press lockout and the host’s clear button.
   - Done when: unit tests cover lockout on an early press, clear lockouts and reset; in Playwright, a locked-out player can't win until cleared.
5. **Play-test** at a real quiz night and fix what feels off.
   - Human check: the checklist in `docs/progress.md`; findings become tasks there. Milestone 6 doesn't wait for it.
6. **Trading room:** resource templates, offer board, accept, counter, pick partner, cancel.
   - Done when: unit tests cover every offer state transition and the rule checks in the defaults; in Playwright, with three players, one posts an offer, two accept, the creator picks one and everyone sees it done; a counter-offer shows linked to the original; the creator and the host can cancel.
7. **Play-test** with a game of Catan.
   - Human check: the checklist in `docs/progress.md`; findings become tasks there.

v1 is done when milestones 0 to 7 are done and the findings from both play-tests are fixed or moved to "Later".

## Later, not in v1

- **Buzzer:** team mode, scorekeeping, a TV or cast view, a buzzer sound per player.
- **Trading:** inventory tracking, turn tracking, private offers to one player, notifications.
- **Core:** accounts, saved rooms, more room types.
- **Hosting:** a permanent public address (needs a hosting choice and a domain). For the human checks, the app runs on a laptop; how phones on mobile data reach it is an open item in `docs/progress.md`.
