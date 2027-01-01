# Game rooms app — v1 plan

Dec 20, 2026 · @Manu Cuche

## Overview

One app for in-person games: players join a shared virtual room on their phones, and the host picks the room type when creating it. v1 ships two room types on one shared room core:

- **Buzzer room** for quizzes: the first fair press gets to answer, instead of everyone shouting.
- **Trading room** for games like Catan: players post trade offers on a live board instead of announcing them out loud.

The game itself stays on the table. The app only handles the parts that get chaotic when everyone talks at once.

## Architecture

An Angular PWA on GitHub Pages talks directly to Firebase Realtime Database. There is no back-end of our own, and each room type is a module behind one RoomType interface.

```
Angular PWA (GitHub Pages)
  Features        Room shell (join, players), Buzzer UI*, Trading board UI*
  Infrastructure  Firebase room store, Server-synced clock
  Application     Room use cases, BuzzerModule*, TradingModule*
  Domain          Room, Player, BuzzerRound, Offer
        |
        |  Firebase SDK over WebSocket
        v
Firebase (free Spark plan)
  Realtime Database (room state, security rules), Anonymous sign-in

* = room-type module; modules implement RoomType and the core never references them.
Features and Infrastructure depend on Application, which depends on Domain. Domain depends on nothing.
```

Adding a third room type later means a new UI component, a new module and its security rules, with no change to the room core.

**What having no back-end means**

- **Rules run on the phones.** Security rules limit who can write what, but a technical player could still fake a press time. That is acceptable among friends.
- **The host's phone is the buzzer referee.** It picks the winner and writes the result, so all phones show the same one.
- **The free plan has limits.** They cover all rooms together, including about 100 simultaneous connections. Check the current limits on Firebase's pricing page.
- **GitHub Pages has no URL rewriting.** Direct links to a room need hash routing or a `404.html` fallback, and the build needs the right base path.

## Room core

The core handles everything both room types share, so a new room type never touches it.

- **Create a room:** the host picks a room type and gets a short join code plus a QR code.
- **Join:** players open a link (PWA, no install, no account), enter the code and a display name.
- **Identity:** each player gets an anonymous Firebase user ID, kept in their browser, so they rejoin as the same player.
- **Presence:** a live player list; Firebase detects disconnects, and those players are shown as away until they reconnect.
- **Leave:** a button below the player list goes back to the home screen, and the host confirms first. The player stays in the list as away and can rejoin with the code.
- **Host role:** the room creator is the host and gets host-only controls from the active room type. They can play too.
- **Lifetime:** rooms expire after 12 hours without anyone connected. With no server to delete them, the app treats an expired room as closed, its code can be reused, and a host's old rooms are deleted when they create a new one.
- **Access:** security rules require sign-in, don't allow listing rooms, and limit host-only actions to the host.

- **Host away:** the room stays open and the host gets their role back when they return in the same browser. Once they have been away for 30 seconds, any connected player can tap **Become host** and confirm. The first one to do so takes over, and the old host rejoins as a normal player. There is no in-app vote, because players can agree out loud.
- **Host drops during a buzzer question:** no winner is picked until there is a host again. The host then resets, and the question is replayed.
- **App updates:** phones open their saved copy of the app first and download a new version in the background. On the home and join screens the app then switches by itself. In a room, or once someone is using a form, it shows a **Reload** button instead.

## Buzzer room

The earliest press wins, measured on a synced clock so slower Wi-Fi doesn’t decide the race.

**Question cycle**

1. The host unlocks the buzzers. Everyone sees "Get ready", and the buzzers open after a random 2 to 5 seconds that isn't shown.
2. Players press, the host included; each press carries the phone’s synced timestamp.
3. The host's phone waits a short collection window (about 150 ms) after the first press arrives, then picks the earliest timestamp and saves the winner.
4. Everyone sees who won; the winner’s phone vibrates for 5 seconds, plays a sound and flashes. iPhones can't vibrate from a web app.
5. The host resets for the next question.

**Clock sync**

- Firebase gives each client an estimated offset between its own clock and server time (`.info/serverTimeOffset`). It ignores how long the server's message took to arrive, so it can be tens of milliseconds off.
- In a buzzer room, each phone therefore measures its own offset: it writes 8 server timestamps, times the round trips, and keeps the offset from the fastest one. It does so on entering, after a reconnect, on returning to the app and every 2 minutes. Until that works, it uses Firebase's estimate.
- Known limit: if a phone sends much slower than it receives, or the other way around, its press times are off by half the difference.
- Clients stamp presses with server-adjusted time.
- Security rules reject timestamps that are implausible (more than a second in the future, or earlier than the buzzers opened).

**Early-press lockout**

- A press during "Get ready" locks that player out for the rest of the question. This includes the host. Before the host unlocks, the buzzers don't take presses.
- The synced press time decides, so a press just after the buzzers open counts even if that phone hadn't noticed yet.
- Everyone sees who is locked out.
- The host can clear all lockouts at any time; reset also clears them.

**Host controls:** unlock, reset, clear lockouts. The host has a buzzer like everyone else.

## Trading room

A live offer board for open trading; what players own stays secret, and the real cards change hands on the table.

**Resources**

- The host chooses them inside the room: Catan (wood, brick, wool, grain, ore) or a custom list of 2 to 10 for any game. The others wait.
- The host can change them while there are no offers.

**Offers**

- Any player posts offers: give X, want Y, in amounts per resource (1 to 99). A player can have several open.
- Every player sees the board update live. New offers go at the bottom, so buttons don't move from under a finger.
- Other players reply: they accept, or counter with their own amounts. A counter is a reply, not a new offer, and can't be countered itself.
- Each player has one reply per offer. They can withdraw it, and then reply again, until someone is picked.
- The offer’s creator picks one reply. If that reply changed in the meantime, the pick is refused.
- After the swap on the table, the creator or the picked player taps **Done**.

**Cancelling**

- The player who made an offer can cancel it.
- The host can cancel any offer, to clear stale ones.
- Both can do so at any point before **Done**, even after a reply was picked.

**Offer states:** open → agreed (creator picks a reply) → done, or open or agreed → cancelled. Done and cancelled offers are deleted, so v1 has no history.

**Database**, under `rooms/$code`

- `tradeResources/{r0, r1, …}`: the resource's name.
- `tradeOffers/$offerId`: `createdBy`, `createdAt`, `give` and `want` (such as `{ r0: 2 }`), plus:
  - `replies/$uid`: `repliedAt`, and `give` and `want` if it is a counter. These are seen from the offer's creator, like the offer itself: `give` is what the creator hands over.
  - `picked`: `playerId`, and `repliedAt`, which must match the reply.

No inventory tracking and no turn tracking: any player can trade with any other at any time.

## Build order

The core and the buzzer come first, because the buzzer tests the hardest part (real-time sync) on the smallest feature.

1. ✅ **Room core:** Firebase setup, security rules, deployment to GitHub Pages, create and join by code, player list, host role, reconnect, taking over from an absent host.
2. ✅ **Buzzer room:** unlock, press, winner, reset; first with server arrival order.
3. ✅ **Clock sync:** measure each phone's clock offset and add the collection window. Still to do: test with phones on different networks.
4. ✅ **Lockout:** early-press lockout and the host’s clear button.
5. **Play-test** at a real quiz night and fix what feels off.
6. **Trading room**, in three steps. It stays "Coming soon" until the last one.
   1. ✅ Logic, database store and security rules.
   2. Choose resources; post, see and cancel offers.
   3. Accept, counter, pick and done.
7. **Play-test** with a game of Catan.

## Later, not in v1

- **Buzzer:** team mode, scorekeeping, a TV or cast view, a buzzer sound per player.
- **Trading:** inventory tracking, turn tracking, private offers to one player, notifications.
- **Core:** accounts, saved rooms, more room types.
