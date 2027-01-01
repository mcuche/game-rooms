# Game rooms app

An app for in-person games. Players join a shared virtual room on their phones, and the host picks the room type when creating the room. v1 has two room types: a **buzzer room** for quizzes and a **trading room** for games like Catan. The full plan is in `docs/plan.md`. Read it before starting a milestone.

## Stack

- **App:** Angular (latest stable), TypeScript in strict mode, built as an installable PWA. Standalone components and signals.
- **Real-time and state:** Firebase Realtime Database. There is no back-end of our own.
- **Auth:** Firebase anonymous sign-in, with no login screen. Players join with a room code and a display name.
- **Hosting:** GitHub Pages, deployed with GitHub Actions.
- **Cost:** stay on Firebase's free Spark plan. Don't use anything that needs the Blaze plan, such as Cloud Functions.

## App layout (clean architecture)

```
src/app/
  domain/          # entities and rules, plain TypeScript, no dependencies
  application/     # use cases, interfaces (RoomStore, Clock, RoomType)
  infrastructure/  # Firebase room store, server-synced clock
  features/        # Angular UI: room-core, buzzer, trading
database.rules.json  # Realtime Database security rules
```

- Dependencies point inward: features and infrastructure → application → domain. Domain imports nothing, including Angular and Firebase.
- Only `infrastructure/` imports the Firebase SDK. The app's root config binds the interfaces to their implementations.
- Every room type is a module that implements `RoomType` from `application/`. The room core never references a concrete room type.
- Adding a room type must not require changes to the room core. Registering it in the root config and adding its security rules is fine.
- Inject time through `Clock` so the buzzer logic stays testable. Never call `Date.now()` or `new Date()` directly in `domain/` or `application/`.

## Conventions

- Use readonly types for value objects and database models.
- Keep components thin: they call `application/` use cases and contain no game rules.
- One feature folder per room type, plus `room-core`.
- Use database transactions when several players can write the same value.
- Security rules deny by default. Update them in the same change as any new database path.
- I publish `database.rules.json` myself with `npm run deploy:rules`, before merging. Never run it yourself. Tell me whenever it changes, and keep new rules working with the version that is live.
- Leave Firebase's automatic clean-up of anonymous accounts off.
- The Firebase web config is public and can be committed. Never commit service account keys.
- Tests: the Angular default test runner. Test the core logic first: picking the earliest press, lockout rules, and offer state transitions.

## How to work

- Build one milestone at a time, in the order given in `docs/plan.md`.
- Before writing features for a new milestone, show the plan and the files you'll create, and wait for my go-ahead.
- Keep changes small and focused, and make sure `npm test`, `npm run test:firebase` and `npm run build` pass before you call a milestone done.
- Ask before adding a new npm package. `firebase` is already approved.
- Don't build features from the "Later, not in v1" list unless I ask.
