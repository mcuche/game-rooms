# Game rooms app

An app for in-person games. Players join a shared virtual room on their phones, and the host picks the room type when creating the room. v1 has two room types: a **buzzer room** for quizzes and a **trading room** for games like Catan. The full plan is in `docs/plan.md`, and where the work stands is in `docs/progress.md`. Read both before starting work.

## Stack

- **Frontend:** Angular (latest stable), TypeScript in strict mode, built as an installable PWA. Standalone components and signals.
- **Backend:** .NET (latest LTS), C#, ASP.NET Core with SignalR for real-time communication.
- **State:** in memory on the server. No database in v1.
- **Auth:** none. Players join with a room code and a display name.

## Solution layout (clean architecture)

```
src/
  GameRooms.Domain/          # entities and rules, no dependencies
  GameRooms.Application/     # use cases, interfaces (IRoomStore, IClock, IRoomType)
  GameRooms.Infrastructure/  # in-memory room store, system clock
  GameRooms.Api/             # ASP.NET Core host, SignalR RoomHub, DI setup
  web/                       # Angular PWA, with Playwright end-to-end tests in web/e2e
tests/
  GameRooms.Domain.Tests/
  GameRooms.Application.Tests/
  GameRooms.Api.Tests/       # hub integration tests with real SignalR clients
```

- Dependencies point inward: Api → Infrastructure → Application → Domain. Domain references nothing.
- Every room type is a module that implements `IRoomType` in Application. The room core never references a concrete room type.
- Adding a room type must not require changes to the room core.
- Inject time through `IClock` so the buzzer logic stays testable. Never call `DateTime.UtcNow` directly in Domain or Application.

## Conventions

- C#: file-scoped namespaces, nullable reference types on, records for value objects and DTOs.
- Keep SignalR hub methods thin: they call Application services and contain no logic of their own.
- Angular: one feature folder per room type (`room-core`, `buzzer`, `trading`), plus a single service that wraps the SignalR connection.
- Tests: xUnit for .NET, the Angular default test runner for unit tests, Playwright for end-to-end tests. Test the core logic first: picking the earliest press, lockout rules, and offer state transitions.

## How to work

Work through the build order in `docs/plan.md` on your own. Don't wait for a go-ahead between milestones: I review pull requests instead.

**For each milestone**

1. Read `docs/progress.md` and take the first milestone that is neither done nor waiting on me.
2. Branch from `main` as `claude/m<number>-<short-name>` (for example `claude/m1-room-core`). If the previous milestone's pull request isn't merged yet, branch from that milestone's branch instead, and say so at the top of the pull request description.
3. Build it in small commits, each with its tests. Keep `docs/progress.md` current as you go.
4. Before calling it done, all of these must pass:
   - `dotnet build` (with no new warnings) and `dotnet test`,
   - in `src/web`: `ng build`, `ng test --watch=false`, `ng lint`, and the Playwright end-to-end tests,
   - the milestone's **Done when** checks in `docs/plan.md`, each covered by an automated test wherever it can be.
5. Open a pull request with: what it does, the plan and the files created, how each **Done when** check was verified, the decisions you made (also in `docs/decisions.md`), and anything I need to check by hand.
6. Watch the pull request: fix CI failures and answer review comments. Then go on to the next milestone.

**Decisions**

- When the plan doesn't cover a choice, take the simplest option that fits the plan and the architecture rules, record it in `docs/decisions.md` (date, the choice, why, how to change it), and list it in the pull request. Don't stop to ask.
- The defaults in `docs/plan.md` (the "Defaults" lists) are decided: use them. If one turns out wrong in practice, change it and record why.
- If I change a decision in a review, update `docs/plan.md` or `docs/decisions.md` to match.

**Packages**

- Pre-approved: `@microsoft/signalr`, `@angular/pwa` (and the `@angular/service-worker` it adds), `@playwright/test`, `qrcode` (and `@types/qrcode`), `angular-eslint`, `Microsoft.AspNetCore.Mvc.Testing`, `Microsoft.AspNetCore.SignalR.Client`, plus whatever the Angular CLI and the .NET templates add.
- Any other package: only if it is widely used, actively maintained, permissively licensed, and clearly cheaper than writing the code. Record it in `docs/decisions.md` and the pull request. Prefer no package for anything under about 100 lines of code.

**Stop and ask me only when**

- a change would build something from the "Later, not in v1" list, or change the scope of v1,
- a change would break an architecture rule above,
- something needs my accounts, secrets, money, a domain or a hosting choice,
- a milestone needs people and phones (the **Human check** lines in `docs/plan.md`): do all the code for it, write the checklist in `docs/progress.md`, mark it **waiting on you**, and carry on with the next milestone that doesn't depend on it,
- you're still blocked after two or three different attempts: record what failed and what you tried in `docs/progress.md`, then move on to other work if there is any.

When everything left is waiting on me, give one short summary of what I need to do, and stop.

**Never**

- Merge a pull request, push to `main`, or rewrite history on a branch that has an open pull request.
- Skip, disable or weaken a test to get a green build.
- Commit secrets, build output or `node_modules`.

## Environment notes

- Cloud sessions have Chromium preinstalled for Playwright. If the pinned `@playwright/test` version doesn't find it there, launch it with `executablePath: '/opt/pw-browsers/chromium'`, set only when that path exists, so CI keeps its own browser.
- End-to-end tests start the API and the Angular dev server from the Playwright config (`webServer`), and use several browser contexts as different players.
