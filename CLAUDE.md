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

# Build
pnpm build:api
pnpm build:web

# Tests — API (Jest, needs --experimental-vm-modules)
pnpm test:api                        # unit tests (*.spec.ts)
pnpm test:api:e2e                    # e2e tests (test/*.e2e-spec.ts)
# Single test file from apps/api:
pnpm --filter @guildcore/api test -- --testPathPattern=users

# Tests — Web (Vitest)
pnpm test:web
# Single test file from apps/web:
pnpm --filter @guildcore/web test -- src/components/Foo.test.ts

# Lint (oxlint with type-aware rules)
pnpm --filter @guildcore/api lint
pnpm --filter @guildcore/web lint

# Format
pnpm --filter @guildcore/api format
pnpm --filter @guildcore/web format

# Migrations (run from apps/api/)
pnpm --filter @guildcore/api migration:generate src/database/migrations/MigrationName
pnpm --filter @guildcore/api migration:run
pnpm --filter @guildcore/api migration:revert

# Storybook
pnpm --filter @guildcore/web storybook   # :6006
```

## Architecture

- **Monorepo**: pnpm workspaces — `apps/api` (NestJS), `apps/web` (React/Vite)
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

React 19 + React Router 8 + TanStack Query + react-hook-form + Zod validation. SCSS for styles. Routes defined in `src/routes.ts`. API client functions in `src/api/`. Socket.IO integration in `src/realtime/`. The voice call lives in `src/voice/`.

## Key conventions

- SteamID64 is always a **string**, never a number
- UUIDs for all entity IDs
- `timestamptz` columns, ISO 8601 in responses
- E2E tests use a real PostgreSQL database, not mocks
- `configureApp()` in `src/configure-app.ts` sets up global prefix, CORS, validation pipes, and Swagger
