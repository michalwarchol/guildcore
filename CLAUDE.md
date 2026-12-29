# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Essential reading

Read `AGENTS.md` before making changes — it has the full rules. Read `ARCHITECTURE.md` for system design and `GUIDE.md` for current milestones.

## Commands

```bash
# Infrastructure
docker compose -f infra/compose.yaml up -d   # PostgreSQL 17, Redis 7, LiveKit

# Install
pnpm install

# Dev servers
pnpm dev:api          # NestJS on :3000 (watch mode)
pnpm dev:web          # Vite on :5173
pnpm dev:desktop      # Electron with its own Vite server (needs dev:api, not dev:web)
pnpm start:desktop    # Electron with the UI built in, as a release would run

# Build
pnpm build:api
pnpm build:web
pnpm build:desktop

# Tests — API (Jest, needs --experimental-vm-modules)
pnpm test:api                        # unit tests (*.spec.ts)
pnpm test:api:e2e                    # e2e tests (test/*.e2e-spec.ts)
# Single test file from apps/api:
pnpm --filter @guildcore/api test -- --testPathPattern=users

# Tests — Web (Vitest)
pnpm test:web
# Single test file from apps/web:
pnpm --filter @guildcore/web test -- src/components/Foo.test.ts

# Tests — Desktop (Vitest)
pnpm test:desktop

# Lint (oxlint with type-aware rules)
pnpm --filter @guildcore/api lint
pnpm --filter @guildcore/web lint
pnpm --filter @guildcore/desktop lint

# Format
pnpm --filter @guildcore/api format
pnpm --filter @guildcore/web format
pnpm --filter @guildcore/desktop format

# Migrations (run from apps/api/)
pnpm --filter @guildcore/api migration:generate src/database/migrations/MigrationName
pnpm --filter @guildcore/api migration:run
pnpm --filter @guildcore/api migration:revert

# Storybook
pnpm --filter @guildcore/web storybook   # :6006
```

## Architecture

- **Monorepo**: pnpm workspaces — `apps/api` (NestJS), `apps/web` (React/Vite), `apps/desktop` (Electron)
- **API prefix**: all routes under `/api/v1`; Swagger at `/api/docs` in dev
- **Auth**: cookie-based sessions (`guildcore.session`), Argon2id passwords. Sessions are stored in Redis (`SessionStore`), not PostgreSQL
- **Redis**: one shared `ioredis` client (`REDIS_CLIENT` from `src/redis/`) for sessions, throttler counters (`RedisThrottlerStorage`) and future presence. Redis must be running for the dev server and e2e tests
- **Real-time**: Socket.IO for chat events; self-hosted LiveKit for voice audio (`infra/livekit/`)
- **DB**: PostgreSQL + TypeORM, explicit migrations only (`synchronize: false`), data-source config at `apps/api/src/database/data-source.ts`
- **Storage**: `@nestjs/storage` with S3-compatible backend for avatars/icons
- **Env**: copy `apps/api/.env.example` to `apps/api/.env`; validated at startup via `src/config/validate-env.ts`

## API modules (`apps/api/src/modules/`)

`auth`, `users`, `guilds`, `channels`, `messages`, `events`, `game-tags`, `voice` — each has its own controller, service, entities, and DTOs. Keep modules encapsulated; don't import another module's repository directly.

## Web app (`apps/web/src/`)

React 19 + React Router 8 + TanStack Query + react-hook-form + Zod validation. SCSS for styles. Routes defined in `src/routes.ts`. `app.html` is the React app; `index.html` is the static landing page at `/` (no React, code in `src/landing/`), which the desktop build (Vite mode `desktop`) leaves out. API client functions in `src/api/`. Socket.IO integration in `src/realtime/`. The voice call lives in `src/voice/`.

## Desktop app (`apps/desktop/src/`)

An Electron shell that serves the UI of `apps/web` itself, from `app://guildcore` (`app-protocol.ts`): built files, or its own Vite server in development. All UI belongs in `apps/web`; no installers yet.

- Sessions use headers, not cookies: the main process (`session-token.ts`) adds the token to API requests and stores it encrypted, so page code never sees it. On the API side this is `auth/session-transport.ts`; use it instead of touching the session cookies directly.
- `security-policy.ts` decides which links open in the system browser and which permissions the page gets; a web feature that needs a new browser permission must be allowed there. The window never leaves the app.
- Push-to-talk while another app has focus: `key-watcher.ts` runs a native key hook only during such a call, and the page learns only whether its own key is held. `hook-key.ts` translates `KeyboardEvent.code`.
- Third-party sign-in (Steam) always uses the system browser (`steam-browser.ts`). The page reaches it through `preload.cts`, typed for the web app in `apps/web/src/desktop.ts`.

## Key conventions

- SteamID64 is always a **string**, never a number
- UUIDs for all entity IDs
- `timestamptz` columns, ISO 8601 in responses
- E2E tests use a real PostgreSQL database, not mocks
- `configureApp()` in `src/configure-app.ts` sets up global prefix, CORS, validation pipes, and Swagger
