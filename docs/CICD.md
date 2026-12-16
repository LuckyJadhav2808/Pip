# CI/CD & Secrets

All workflows live in `.github/workflows/`:
- `ci.yml`: Clean install, `typecheck`, `lint`, `test:coverage`, `build`, Playwright E2E + Axe accessibility + network audit.
- `ios-beta.yml`: Builds `dist/`, runs `npx cap sync ios`, and uploads to TestFlight via `fastlane ios beta`.
- `android-beta.yml`: Builds `dist/`, runs `npx cap sync android`, and uploads to Google Play Internal Testing via `fastlane android beta`.
- `release.yml`: Automated semantic releases via `release-please`.
- `nightly.yml`: Daily dependency audit (`npm audit`), coverage tests, and build verification.

## Required Repository Secrets
Pip has **no cloud backend, no Supabase, and no analytics**, so zero backend/cloud secrets are needed.

### iOS (`ios-beta.yml`)
- `APP_STORE_CONNECT_API_KEY_ID`
- `APP_STORE_CONNECT_ISSUER_ID`
- `APP_STORE_CONNECT_API_KEY_BASE64`
- `MATCH_GIT_URL`
- `MATCH_PASSWORD`

### Android (`android-beta.yml`)
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`
- `PLAY_SERVICE_ACCOUNT_JSON`
