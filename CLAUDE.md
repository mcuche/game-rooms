# Game rooms app

An app for in-person games. Players join a shared virtual room on their phones, and the host picks the room type when creating the room. v1 has two room types: a **buzzer room** for quizzes and a **trading room** for games like Catan. The full plan is in `docs/plan.md`. Read it before starting a milestone.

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
  web/                       # Angular PWA
tests/
  GameRooms.Domain.Tests/
  GameRooms.Application.Tests/
```

- Dependencies point inward: Api → Infrastructure → Application → Domain. Domain references nothing.
- Every room type is a module that implements `IRoomType` in Application. The room core never references a concrete room type.
- Adding a room type must not require changes to the room core.
- Inject time through `IClock` so the buzzer logic stays testable. Never call `DateTime.UtcNow` directly in Domain or Application.

## Conventions

- C#: file-scoped namespaces, nullable reference types on, records for value objects and DTOs.
- Keep SignalR hub methods thin: they call Application services and contain no logic of their own.
- Angular: one feature folder per room type (`room-core`, `buzzer`, `trading`), plus a single service that wraps the SignalR connection.
- Tests: xUnit for .NET and the Angular default test runner for the frontend. Test the core logic first: picking the earliest press, lockout rules, and offer state transitions.

## How to work

- Build one milestone at a time, in the order given in `docs/plan.md`.
- Before writing features for a new milestone, show the plan and the files you'll create, and wait for my go-ahead.
- Keep changes small and focused, and make sure `dotnet build`, `dotnet test` and `ng build` pass before you call a milestone done.
- Ask before adding a new NuGet or npm package.
- Don't build features from the "Later, not in v1" list unless I ask.
