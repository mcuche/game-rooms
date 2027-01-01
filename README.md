# Game rooms

An app for in-person games. Players join a shared room on their phones with a code, link or QR code. The plan is in [docs/plan.md](docs/plan.md).

## Run it locally

You need Node 24 and Java 25 or later (for the Firebase database emulator).

```bash
npm install
npm run emulators   # in one terminal
npm start           # in another, then open http://localhost:4200
```

Local development uses the emulators only and never touches the live database.

## Test and build

```bash
npm test             # unit and component tests
npm run test:firebase   # security rules and room store, against the emulator
npm run build
```

## Set up the live site

1. In the [Firebase console](https://console.firebase.google.com), create a project on the free Spark plan. Add a Realtime Database in locked mode and turn on Anonymous sign-in.
2. Register a web app and paste its config into `src/environments/environment.ts`. Make sure it includes `databaseURL`.
3. Publish the security rules: paste `database.rules.json` into the console's Realtime Database **Rules** tab, or run `npx firebase login` once and then `npm run deploy:rules`. The script in `package.json` names this project's ID, so change it if you use your own Firebase project. Do this again whenever the rules change, before merging to `main`, because merging deploys the app straight away.
4. In the GitHub repo, set **Settings → Pages → Source** to **GitHub Actions**. Every push to `main` then tests and deploys the site.
