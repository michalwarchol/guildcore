# Guildcore

Guildcore (`guildcore.gg`) is a gaming community platform with text chat, voice channels, and Steam account linking. The first client is the web app; a NestJS modular monolith API is shared with the Electron desktop client, which has no installers yet. The product is being built incrementally.

## Directory tree

```text
guildcore/
├── apps/          # NestJS API (@guildcore/api), React web app (@guildcore/web) and Electron shell (@guildcore/desktop)
├── packages/      # shared workspace packages
├── infra/         # local Docker Compose
├── ARCHITECTURE.md
├── GUIDE.md
├── AGENTS.md
├── package.json
└── pnpm-workspace.yaml
```

## Tech Stack

Installed versions from the lockfile (the range in `package.json` may be wider).

| Technology | Version | Role |
| --- | --- | --- |
| Node.js | >= 24 | Runtime (`engines` in the workspace root) |
| pnpm | 10.20.0 | Package manager |
| TypeScript | 6.0.3 | Language |
| NestJS | 12.6.0 | HTTP and WebSocket framework |
| `@nestjs/config` | 12.1.1 | Configuration |
| `@nestjs/swagger` | 12.1.2 | OpenAPI |
| TypeORM | 1.1.3 | Persistence |
| `@nestjs/typeorm` | 12.0.3 | NestJS TypeORM integration |
| PostgreSQL (`pg`) | 8.23.1 | Database driver; local server image `postgres:17` |
| Redis | 7 (Alpine image) | Local ephemeral store (`infra/compose.yaml`) |
| Socket.IO | 4.8.4 | Real-time events |
| Argon2 | 0.45.2 | Password hashing |
| class-validator | 0.15.1 | Input validation |
| class-transformer | 0.5.1 | DTO transformation |
| cookie-parser | 1.4.7 | Cookie parsing |
| RxJS | 7.8.2 | NestJS reactive utilities |
| Jest | 30.5.2 | Tests |
| oxlint | 1.94.0 | Linting |
| Prettier | 3.10.1 | Formatting |

## Local web

```bash
pnpm dev:web
```

Open `http://localhost:5173`. `apps/web` has two pages:

- `index.html` is the landing page at `/`: static HTML without React, so it loads fast and crawlers can read it. Its styles and small script are in `src/landing/`.
- `app.html` is the React app, and answers every other route, such as `/login` or `/app`.

Vite's dev and preview servers follow this rule through `app-pages.ts`. **Production hosting must do the same:** serve `index.html` for `/`, files as they are, and `app.html` for any other path. The common SPA default of falling back to `index.html` would show the landing page instead of the app.

The landing page's canonical address, `robots.txt`, `sitemap.xml` and `llms.txt` name `https://guildcore.gg`. When a feature changes, update its description in `index.html` and `public/llms.txt`.

## Local desktop app

The desktop app carries its own copy of the UI from `apps/web`, without the landing page, so it needs only the API:

```bash
pnpm dev:desktop     # UI changes show immediately
pnpm start:desktop   # builds the UI into the app and runs that, as a release would
```

Neither needs `pnpm dev:web`. The first start downloads Electron. Changes to `apps/desktop` need a restart. The menu bar is hidden on Windows and Linux; press Alt to show it.

`GUILDCORE_API_URL` (default `http://localhost:3000`) sets the API, and `GUILDCORE_WEB_URL` (default `http://localhost:5173`) the public web app that invite links point to. Both are read when the app is built.

On Linux the session is kept between starts only with a keyring such as GNOME Keyring or KWallet.

### Linux: "The SUID sandbox helper binary was found, but is not configured correctly"

Ubuntu 23.10 and later only let programs with an AppArmor profile create the sandbox Electron needs. Add one for this checkout, once, from the repository root. It keeps working when Electron is updated:

```bash
sudo tee /etc/apparmor.d/guildcore-electron > /dev/null <<EOF
abi <abi/4.0>,
include <tunables/global>

profile guildcore-electron "$PWD/node_modules/.pnpm/electron@*/node_modules/electron/dist/electron" flags=(unconfined) {
  userns,
}
EOF
sudo apparmor_parser -r /etc/apparmor.d/guildcore-electron
```

The VS Code terminal may work without it, because programs started there inherit VS Code's own profile. Do not use `--no-sandbox` instead: the window shows content written by other people.

## Local API

From `apps/api`, with PostgreSQL running:

```bash
pnpm migration:run
pnpm seed
pnpm start:dev
```

`pnpm seed` upserts development users and refuses to run when `NODE_ENV=production`. Every seed password is `password123` and exists only for local testing. One account is `john.doe@michalwarchol.com` (`john_doe`). The others are `jane.doe@michalwarchol.com` and `alex.smith@michalwarchol.com`.

### Working within database

```bash
docker compose -f infra/compose.yaml exec postgres bash # enter docker container
psql -U guildcore -d guildcore # enter PostgreSQL database
\dt # view tables
SELECT id FROM users; # do your operations
\q # exit database
exit # exit docker container
```

## Docs

- [ARCHITECTURE.md](./ARCHITECTURE.md) — system design
- [GUIDE.md](./GUIDE.md) — setup and milestones
