# Pip: Chat first. Sort it later.

A pastel, mascot-driven, 100% local chat-notes app with boards, spaces, canvas, planner, focus timer, spin wheel, and on-device AI. Built with React + TypeScript + Vite + Capacitor.

- **100% Local**: No cloud, no sync, no backend, no analytics, zero runtime network calls.
- **Local Profiles & App Lock**: Isolated local profiles, PIN/passphrase lock with Argon2id, biometrics, SQLite SQLCipher encryption, recovery phrase, and encrypted `.zip` backups.

## Run
```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # production bundle in dist/
npx cap sync         # sync web assets to native iOS/Android
```

## Test & Audit
```bash
npm run typecheck
npm run lint
npm run test:coverage
npm run test:e2e
```
