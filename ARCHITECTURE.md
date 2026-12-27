# Guildcore — System Architecture

> **Status:** Proposed architecture (MVP baseline)  
> **Last reviewed:** 2026-11-23  
> **Primary audience:** Backend, frontend, infrastructure, and future desktop contributors  
> **Companion document:** [GUIDE.md](./GUIDE.md)

## 1. Executive summary

The product is a gaming-oriented community platform inspired by Discord. Its initial delivery target is the **web**, followed by a **desktop client built with Electron**. The first meaningful release supports accounts, community servers (called *guilds* in the code), text and voice channels, real-time messaging, and linking a Steam account.

**Core architectural choice: a modular monolith in NestJS.** Business capabilities live in separately owned modules in one deployable API. PostgreSQL is the source of truth for durable application data, Socket.IO distributes ephemeral real-time events, and LiveKit handles voice transport over WebRTC. Redis is introduced for ephemeral state and jobs when a concrete use case needs it. This keeps initial development operationally simple while allowing targeted scaling later.

The backend is shared by the browser and future Electron clients: **there is no separate desktop backend**.

### 1.1 Goals

- Reliable text communication in channels and direct messages.
- Low-latency group voice communication without implementing an SFU from scratch.
- First-class community membership, roles, and permissions.
- Secure local authentication and voluntary connection of a Steam identity.
- Well-defined, versioned HTTP and real-time contracts consumed by multiple clients.
- A predictable local setup, reproducible migrations, effective tests, and an incremental deployment path.
- Extensibility for game profiles, Looking For Group (LFG), shared libraries, events, and future integrations.

### 1.2 Non-goals for the first release

- Microservices, Kafka, Kubernetes, event sourcing, or global multi-region infrastructure.
- Video, screen sharing, call recording, or gameplay overlays.
- End-to-end encrypted group messaging or calling (not provided by this design).
- Offline-first full message synchronization, advanced search, or complex content moderation tooling.
- Deep Steam integration that bypasses Steam privacy settings or relies on undocumented APIs.

### 1.3 Assumptions and explicit decisions

- **Language:** TypeScript throughout the server and (eventually) clients.
- **Deployment:** one API instance for the initial release; scale out only as load requires.
- **Voice:** LiveKit for media and presence inside voice rooms; NestJS controls admission and authorization.
- **Chat:** HTTP for commands and history, Socket.IO for push updates. A future WebSocket command API is possible without rewriting message services.
- **Authentication:** opaque server-side sessions in `HttpOnly` cookies for the browser; the same sessions in an `Authorization` header for the desktop app (section 6.1).
- **Naming:** user-facing “servers” are represented by `guilds` to avoid confusing them with infrastructure servers.
- **Files:** object storage for attachments; the database stores metadata and access controls, not file blobs. Guild icons and user avatars use a private S3 bucket. PostgreSQL stores `icon_key` and `avatar_key`, and API responses expose those objects as short-lived signed `iconUrl` and `avatarUrl` values.

---

## 2. Technology choices

| Concern | Choice | Rationale / adoption |
| --- | --- | --- |
| HTTP backend | NestJS on Node.js / TypeScript | Structured modules, DI, guards, pipes, testing; MVP |
| HTTP API | REST, `/api/v1` | Simple resources, HTTP semantics, OpenAPI; MVP |
| Real-time signaling | Socket.IO | Rooms, reconnect support, events; MVP |
| Voice transport | LiveKit + WebRTC (SFU) | Low-latency audio fan-out; MVP |
| Database | PostgreSQL | Transactions, relational constraints, robust querying; MVP |
| ORM | TypeORM | Fits the preferred stack; explicit migrations; MVP |
| Session store / ephemeral state | Redis (`ioredis`) | Sessions and rate-limit counters today; presence next; MVP infrastructure |
| Background work | BullMQ with Redis | Steam synchronization, retries, maintenance; add in Steam milestone |
| Steam authentication | Steam OpenID 2.0 | Obtains and verifies SteamID64; Steam milestone |
| Steam profile | Steam Web API | Public/authorized data only, subject to privacy and API rules |
| Object storage | S3-compatible storage | Attachments, avatars; when attachments ship |
| Documentation | OpenAPI/Swagger + typed event contracts | Stable client integration; MVP |
| Repository | pnpm workspaces | Shared contracts and build tooling; MVP |
| Infrastructure | Docker Compose (local), reverse proxy + managed services (production) | Minimal operational burden |
| Frontend | React; Electron shell | Same backend; the shell carries the built web app |
| Testing | Jest + Supertest, integration tests using PostgreSQL | Fast feedback with realistic persistence |

**Not chosen initially:** GraphQL, a document database for messages, independent auth/chat services, or a custom WebRTC infrastructure. Revisit only if a measured requirement justifies the complexity.

---

## 3. System context and trust boundaries

```mermaid
flowchart TB
  subgraph Clients[Untrusted clients]
    Web[React web app]
    Desktop[Electron app]
  end

  Proxy[HTTPS ingress / reverse proxy]
  API[NestJS API\nREST + Socket.IO]
  LiveKit[LiveKit SFU\nWebRTC audio]
  DB[(PostgreSQL)]
  Redis[(Redis)]
  Workers[BullMQ workers - later]
  Storage[(S3-compatible storage - later)]
  Steam[Steam OpenID + Web API]

  Web -->|HTTPS + WSS| Proxy
  Desktop -->|HTTPS + WSS| Proxy
  Proxy --> API
  Web -->|WSS signaling / WebRTC media| LiveKit
  Desktop -->|WSS signaling / WebRTC media| LiveKit
  API -->|Mint restricted room token / moderation API| LiveKit
  LiveKit -->|Verified webhooks| API
  API --> DB
  API --> Redis
  API -->|Enqueue| Workers
  Workers --> DB
  Workers --> Redis
  Workers --> Steam
  API --> Steam
  API --> Storage
```

This is a **logical** diagram, not a literal network topology. LiveKit's media route, TURN connectivity, ingress, and firewall rules are configured separately from NestJS. In production, HTTP signaling and public WebRTC connectivity must use the endpoints expected by the LiveKit deployment.

**Trust boundary:** every request or event arriving from either client is untrusted. Session validation, resource authorization, validation, abuse controls, and server-side ownership decisions always run on the backend. Neither a channel ID nor a Socket.IO room name grants access by itself.

### 3.1 Responsibilities

| Component | Owns | Must not own |
| --- | --- | --- |
| NestJS | Business rules, authentication, permissions, message persistence, Steam linking, LiveKit grants | Raw audio forwarding |
| PostgreSQL | Users, memberships, channels, roles, messages, integration records | Sessions, or online/presence heartbeat timestamps as a high-frequency event stream |
| Socket.IO | Notification fan-out, typing, transient presence and UI updates | Permanent message storage or guaranteed durable delivery |
| LiveKit | Voice room media, connected participants, audio permissions | Community membership or business entitlements |
| Redis | Sessions, rate-limit counters, transient presence, and later queues and inter-instance communication | Primary message history |
| Worker | Retryable, idempotent noninteractive tasks | Access-control decisions based only on job input |
| Steam | External identity and eligible profile/game data | Internal user authorization |

---

## 4. Repository and module organization

```text
guildcore/
├── apps/
│   ├── api/                         # NestJS; implemented first
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   ├── config/
│   │   │   ├── database/
│   │   │   │   ├── data-source.ts
│   │   │   │   └── migrations/
│   │   │   ├── common/              # Cross-cutting primitives only
│   │   │   │   ├── decorators/
│   │   │   │   ├── filters/
│   │   │   │   ├── guards/
│   │   │   │   └── interceptors/
│   │   │   ├── infrastructure/
│   │   │   │   ├── cache/
│   │   │   │   ├── queue/
│   │   │   │   ├── realtime/
│   │   │   │   └── storage/
│   │   │   └── modules/
│   │   │       ├── auth/
│   │   │       ├── users/
│   │   │       ├── guilds/
│   │   │       ├── channels/
│   │   │       ├── messages/
│   │   │       ├── mentions/
│   │   │       ├── voice/
│   │   │       ├── presence/
│   │   │       ├── integrations/
│   │   │       │   └── steam/
│   │   │       ├── notifications/
│   │   │       └── attachments/
│   │   ├── test/
│   │   └── .env.example
│   ├── web/                         # React; later
│   └── desktop/                     # Electron shell around the web app
├── packages/
│   ├── contracts/                   # Safe public DTO/event schemas
│   └── config/                      # Shared TS/lint tooling
├── infra/
│   ├── compose.yaml
│   └── docker/
├── .github/workflows/
├── pnpm-workspace.yaml
├── package.json
├── ARCHITECTURE.md
└── GUIDE.md
```

### 4.1 Module ownership

| Module | Main responsibilities | Critical dependencies |
| --- | --- | --- |
| `AuthModule` | Registration, login, logout, password hashes, server-side sessions, Steam account-linking intent | Users, identity storage |
| `UsersModule` | Profiles, preferences, safe public representation | Database |
| `GuildsModule` | Guilds, membership, invites, roles, permission composition | Users |
| `ChannelsModule` | Text/voice/DM channel lifecycle, channel membership, overrides | Guilds |
| `MessagesModule` | Message commands, history, edits, deletes, ordering, deduplication | Channels, authorization |
| `EventsModule` | Scheduled channel events, their announcement messages, participant slots, guild-room fan-out | Channels, guilds, messages |
| `VoiceModule` | Room admission, short-lived grants, moderation and LiveKit webhook reconciliation | Auth, Channels, Guilds, Redis, LiveKit |
| `PresenceModule` | Online/offline per user across every socket and device, in Redis (`presence:user:{id}`, `presence:online`), with a heartbeat and sweep. A leaf: `PresenceGateway` in `GuildsModule` records connections and fans `user.presence_changed` out to `guild:{id}` | Redis |
| `IntegrationsModule` | Common integration orchestration and external account model | Auth, Users |
| `SteamModule` | OpenID verification, public Steam profile sync, provider-specific errors | Steam API, queue |
| `MentionsModule` | Member mentions in messages, unread mention counts per channel, `mention.count` fan-out to `user:{id}` | Guilds, auth |
| `ReadStateModule` | Read markers per user and text channel, the unread state of a guild's channels, `channel.activity` fan-out to `guild:{id}` and `channel.read` to `user:{id}`. Messages calls into it; it never imports Messages | Guilds, channels, auth |
| `NotificationsModule` | In-app notifications per user (guild joined, role changed, event updated), unread count, `notification.*` fan-out to `user:{id}`. A leaf module: producers write in their own transaction and pass the names it stores. Mentions are not notifications; they stay in `MentionsModule` | Auth |
| `AttachmentsModule` | Upload authorizations, metadata, retrieval and cleanup | Channels, object storage |

**Module rules:**

1. Controllers and gateways call application services; neither owns business logic.
2. Services own use cases, permissions checks, and transactions; repositories encapsulate persistence queries.
3. A feature module exports **narrow service interfaces**, not every repository/entity.
4. Infrastructure implementations (Redis, LiveKit, Steam HTTP client, storage SDK) are injected behind abstractions where substitutability is useful.
5. `packages/contracts` contains public DTOs and event types; **never** share TypeORM entities or secrets with clients.
6. Keep modules simple initially. Introduce explicit `domain/application/infrastructure` sublayers within a feature only when complexity warrants them.

Example module:

```text
modules/messages/
├── dto/
│   ├── create-message.dto.ts
│   └── update-message.dto.ts
├── entities/message.entity.ts
├── messages.controller.ts
├── messages.gateway.ts
├── messages.repository.ts
├── messages.service.ts
└── messages.module.ts
```

---

## 5. Data model

All primary keys are UUIDs unless explicitly stated. Use `timestamptz` for timestamps, UTC on the wire (ISO 8601), database-level foreign keys, and application-validated inputs. The following is a **target logical schema**, not a claim that these migrations already exist.

### 5.1 Authentication and identities

| Table | Key columns | Constraints / purpose |
| --- | --- | --- |
| `users` | `id`, `username`, `display_name`, `avatar_key`, `primary_guild_id NULL`, `created_at`, `updated_at` | Unique normalized username; no provider-dependent primary key. `avatar_key` is a private object key; responses sign it as `avatarUrl`. `primary_guild_id` is the guild that opens by default: set by the first guild joined or created, changed in the user settings. FK `(primary_guild_id, id)` to `guild_members`, so it is always a guild the user is in and is cleared when they lose it |
| `auth_credentials` | `user_id`, `password_hash`, `updated_at` | Only for local password authentication; Argon2id hash |
| `auth_identities` | `id`, `user_id`, `provider`, `provider_user_id`, `created_at` | Unique `(provider, provider_user_id)`; links external identities |
| `steam_profiles` | `user_id`, `steam_id`, `persona_name`, `avatar_url`, `profile_url`, `visibility_state`, `last_synced_at` | Optional sync cache; a SteamID64 is a **string** |
| `voice_settings` | `user_id`, `input_mode`, `voice_key NULL`, `updated_at` | PK `user_id`. `input_mode` is `voice_activity` (default) or `push_to_talk`; `voice_key` is a `KeyboardEvent.code`. Written on the first save; without a row the defaults apply. Owned by `VoiceModule` |

**Session design:** generate a cryptographically random, opaque session secret; send it in a secure cookie; store only its SHA-256 server-side. Sessions live in **Redis**, not PostgreSQL (`SessionStore` in `modules/auth`):

| Key | Value | Expiry |
| --- | --- | --- |
| `sessions:token:{sha256(token)}` | JSON `{ id, userId, createdAt, expiresAt, lastSeenAt, ip, userAgent }` | `PX` until `expiresAt` (14 days) |
| `sessions:user:{userId}` | Hash `sessionId → tokenHash`, to list and revoke a user's sessions | Renewed to 14 days on every new session; entries whose session expired are pruned when listed |

Revoking deletes both entries; there is no revoked state. A session is rotated after 24 hours of use (the old one is deleted, a new one issued, and its sockets move over) and `lastSeenAt` is written at most every 5 minutes. Logout, revoking a session, changing the password (other sessions, after the password is saved) and deleting the account (all sessions, after the user row is gone) delete sessions and disconnect their sockets. Redis runs with `appendonly yes`, so sessions survive a Redis restart; losing Redis data signs everyone out but loses nothing durable. Steam link intents keep the session id as a plain value and compare it on the callback.

### 5.2 Guilds, roles, channels

| Table | Key columns | Notes |
| --- | --- | --- |
| `guilds` | `id`, `name`, `description`, `icon_key`, `owner_id`, timestamps | Community server. `icon_key` is a private object key; responses sign it as `iconUrl` |
| `guild_members` | `guild_id`, `user_id`, `joined_at`, `nickname` | Composite key `(guild_id, user_id)` |
| `roles` | `id`, `guild_id`, `name`, `permissions`, `position`, `is_default` | Permissions are a bitset. `UNIQUE (id, guild_id)` supports cross-guild assignment checks |
| `member_roles` | `guild_id`, `user_id`, `role_id` | Composite foreign keys to `guild_members` and `roles` so a role cannot cross guilds |
| `channel_sections` | `id`, `guild_id`, `name`, `position` | Organizes channels. A section is not a channel and has no other fields |
| `game_tags` | `slug`, `name`, `position` | Catalog of games a channel can name. Seeded with `cs2`, `dota2`, `leagueoflegends`, and `battlefield6` |
| `channels` | `id`, `guild_id`, `section_id NULL`, `name`, `type`, `emoji`, `game_tag NULL`, `position`, timestamps | Guild text/voice. `section_id` is null when the channel sits at the guild root. `game_tag` references `game_tags.slug` |
| `channel_members` | `channel_id`, `user_id`, `joined_at` | Later, for DM/group DM. Not created for guild channels |
| `channel_permission_overrides` | `channel_id`, `subject_type`, `subject_id`, `allow`, `deny` | Later. Guild roles are enough for the current slice |
| `guild_invitations` | `id`, `guild_id`, `created_by`, `token_hash`, `created_at`, `expires_at`, `revoked_at` | Multi-use for 24 hours. Store only the SHA-256 of the token. Any member can create one. The creator or an `ADMINISTRATOR` can revoke it |

Suggested channel types:

```ts
type ChannelType = 'text' | 'voice';
```

DM and group DM types are deferred. Until then every channel has a `guild_id`. Who is in a voice channel is not stored in PostgreSQL (section 8). A channel may belong to one section in the same guild, or to none. Deleting a section leaves its channels at the guild root.

Guild authorization uses membership and the OR of role bitsets. `ADMINISTRATOR` allows every check. `GET /api/v1/guilds/:guildId/members` lists every member for any member of the guild in two arrays, `online` and `offline`, each highest role position first. The caller is always online. Each listed member carries a display `tier` worked out from the OR of their role bitsets: `administrator` when it holds `ADMINISTRATOR`, else `moderator` when it holds `MANAGE_GUILD`, else `member`. The web client colors avatar rings and names by tier in the member list and in channels; there is no separate owner tier. Removing a member requires `ADMINISTRATOR` or `MANAGE_GUILD`. The guild owner cannot be removed. Only the owner can delete the guild; memberships, roles, channels, messages, and invitations are removed with it. Inviting requires membership only, so every member can invite; there is no invite permission bit. A link is valid for 24 hours, can be accepted by any number of authenticated non-members until it expires or is revoked, and joins them with the default Everyone role. Preview and accept of an unknown, expired, or revoked token return `404` and do not reveal the guild. Channel overrides are not evaluated yet. The role bitset can gain an allow/deny layer later. DM authorization will use `channel_members` when those channels exist.

### 5.3 Messages and attachments

| Table | Key columns | Notes |
| --- | --- | --- |
| `messages` | `id`, `channel_id`, `author_id`, `client_message_id`, `kind`, `parts`, `created_at`, `edited_at`, `deleted_at`, `pinned_at`, `pinned_by_id` | Persist before emitting. `kind` is `user` for messages people send. `parts` is a JSON array; the only accepted part today is `{ "type": "text", "text" }`. A delete clears `parts` and sets `deleted_at`, and history returns that tombstone |
| `attachments` | `id`, `message_id`, `storage_key`, `file_name`, `mime_type`, `size_bytes`, `created_at` | Keep binary data out of PostgreSQL |
| `message_mentions` | `message_id`, `user_id`, `channel_id`, `guild_id`, `message_created_at`, `read_at` | One row per member a message mentions; PK `(message_id, user_id)`; partial index on unread rows. Written in the same transaction as the message create/edit/delete. Guild and channel are copied from the message for cheap per-guild counts |
| `read_markers` | `user_id`, `channel_id`, `last_read_at`, `last_read_message_id`, `updated_at` | PK `(user_id, channel_id)`. Written only when a user reads or posts in a channel, never ahead of time; without a row the member's `joined_at` stands in. The position is the message's `(created_at, id)` and only moves forward. No FK on the message id: the marked message may be deleted |

Recommended constraints and indexes:

```sql
CREATE UNIQUE INDEX uq_messages_author_client_id
  ON messages (author_id, client_message_id)
  WHERE client_message_id IS NOT NULL;

CREATE INDEX idx_messages_channel_history
  ON messages (channel_id, created_at DESC, id DESC);

CREATE INDEX idx_messages_channel_pins
  ON messages (channel_id, pinned_at DESC, id DESC)
  WHERE pinned_at IS NOT NULL;
```

`created_at` is stored as `timestamptz(3)`: history cursors carry a JavaScript date, so the column holds exactly the milliseconds a cursor can name. Microseconds made `created_at > cursor` match the cursor's own message.

**Pins:** any member with View Channel and Send Messages may pin or unpin any message in the channel, event announcements included. A channel holds at most 50 pins; a transaction-scoped advisory lock per channel serializes pinning, so concurrent pins cannot pass the cap. `pinned_by_id` references `users` with `ON DELETE SET NULL`. Removing a message, or the event it announces, clears its pin. Pinning changes neither `edited_at` nor the parts, and fans out as `message.updated`.

**Jumping into history:** `around=<messageId>` returns a page centred on one message, with `nextCursor` for older and `newerCursor` for newer pages (`after=<newerCursor>`), so a client can open an old message without loading every page in between.

Use an opaque `client_message_id` (UUID generated by client) to make retrying message creation idempotent. The API must return the original result for a previously accepted ID rather than inserting another message. For pagination, use a compound cursor based on `(created_at, id)` or a per-channel sequence; UUID alone is not a reliable chronological sort key. Define a deterministic tie-breaker and retain stable ordering.

`parts` is the extensible body. Image, image-plus-text, attachments, and link previews become additional part types in the same array. System events use another `kind` rather than a fake user message. A text channel is the chat: messages reference `channel_id` directly, and voice channels have no messages.

### 5.4 Channel events

| Table | Key columns | Notes |
| --- | --- | --- |
| `events` | `id`, `guild_id`, `channel_id`, `creator_id`, `message_id`, `name`, `description`, `starts_at`, `duration_minutes`, `ends_at`, `max_slots`, `created_at` | `ends_at` is stored so the upcoming list can use `idx_events_guild_upcoming (guild_id, ends_at, starts_at)`. `message_id` is unique and points at the announcement message |
| `event_participants` | `event_id`, `user_id`, `joined_at` | Primary key `(event_id, user_id)`. The creator is inserted with the event |

Creating an event inserts the event, the creator's participation and an announcement message in one transaction. The message carries one `{ "type": "event", "eventId", "name", "description", "startsAt", "durationMinutes", "maxSlots" }` part: a snapshot for rendering. Live participants come from the events endpoints. Clients cannot send event parts. `PATCH` and `DELETE /messages/:id` refuse an event message with `409`. Updating the event rewrites that part and sets the message's `edited_at`; removing the event soft-deletes the message. Both happen in one transaction. An event can only be updated before it starts, and any change removes every participant except the creator, because they signed up for the old version. Saving the same values changes nothing. Joining and updating lock the event row, so two members cannot take the last slot. Ended events stay in the database but are not listed.

**Deletion and retention:** a delete keeps the row as a tombstone and clears `parts`. Attachment cleanup applies once attachments exist. Privacy and regulatory requirements must be reviewed before launch.

---

## 6. Authentication, authorization, and permissions

### 6.1 Browser session flow

1. Client submits credentials to a rate-limited `POST /api/v1/auth/login`.
2. Server verifies the Argon2id hash and issues a new opaque session in an `HttpOnly` cookie.
3. Subsequent HTTPS requests carry the cookie; the API resolves the active session to a user.
4. Socket.IO authenticates its **handshake** using the same session mechanism and rechecks authorization for protected subscriptions/commands.
5. Logout revokes the session and disconnects or invalidates associated real-time connections.

In production, cookies should use `Secure`, `HttpOnly`, an appropriate `SameSite` setting, and ideally a `__Host-` name if the deployment topology permits it. Protect state-changing requests against CSRF using an explicit strategy (for example validated CSRF tokens and Origin checks); `SameSite` alone is not a complete solution. CORS must allow only approved origins with credentials.

**Desktop app.** The Electron window shows the web app's UI from `app://guildcore`, an address the app answers itself from its built files. No website can have that origin, so the API trusts it for CORS and the CSRF origin check.

- **Session:** browsers do not send `SameSite=Lax` cookies from that origin, so the same opaque session token travels in headers: `Authorization: Bearer` to the API, and `X-Guildcore-Session` back when a session starts, rotates or ends (empty). Such requests need no CSRF token, because no browser adds the header by itself. `session-transport.ts` is the one place that chooses between cookies and headers.
- **Storage:** Electron's main process adds and removes these headers, so the page never sees the token. It is stored encrypted with a key from the operating system's keychain, together with the API it belongs to. Without a keyring on Linux it stays in memory only.
- **Sign-in:** Guildcore's own login form runs in the app. Third-party sign-in always uses the system browser, where people can check the address; see section 9 for Steam.
- **Page:** sandboxed, without Node.js. Its preload bridge offers only the Steam round trip. It cannot navigate away from the app, other http(s) links open in the system browser, and it gets only the microphone and writing to the clipboard. A Content-Security-Policy allows scripts from the app alone.

### 6.2 Permissions policy

Proposed permission vocabulary:

```text
ADMINISTRATOR
MANAGE_GUILD
MANAGE_CHANNELS
VIEW_CHANNEL
SEND_MESSAGES
CONNECT_VOICE
SPEAK_VOICE
```

Creating a guild inserts the owner as a member, an Everyone role (`VIEW_CHANNEL`, `SEND_MESSAGES`, `CONNECT_VOICE`, `SPEAK_VOICE`), and an Administrator role (`ADMINISTRATOR`) assigned to the owner.

Every message write/read, attachment operation, guild membership change, socket subscription, and LiveKit join token request must check the **current** permissions. A missing guild or channel, and a caller who is not a member, returns `404`. A member who lacks the required permission returns `403`. Check again when access is revoked: remove unauthorized sockets from rooms and remove/disconnect LiveKit participants as applicable. A minted LiveKit token should be short-lived, room-scoped, tied to the authenticated user, and **not** used as the platform's primary session credential.

---

## 7. Text chat and real-time event design

### 7.1 Message creation sequence

```mermaid
sequenceDiagram
  participant A as Sender
  participant API as NestJS API
  participant DB as PostgreSQL
  participant WS as Socket.IO
  participant B as Other subscribers

  A->>API: POST /api/v1/channels/{id}/messages
  API->>API: Validate session, membership, permissions, payload
  API->>DB: INSERT or find by (author, client_message_id)
  DB-->>API: Committed message
  API-->>A: 201 Created (or idempotent replay)
  API->>WS: emit message.created to channel room
  WS-->>B: message.created
```

> Broadcasting after a database commit is sufficient for the first version, but **not** an atomic guarantee between DB and Socket.IO. If losing a published notification after a crash becomes unacceptable, introduce a **transactional outbox** processed by a worker.

The browser can display an optimistic message tagged with its `client_message_id` and reconcile it with the HTTP response/event. Avoid relying on an event to acknowledge persistence.

### 7.2 Event namespace and rooms

Proposed Socket.IO rooms:

```text
user:{userId}        personal events: mention counts, notifications (joined on connect)
channel:{channelId}  authorized message updates
guild:{guildId}     authorized guild-wide events
```

Client subscription calls must pass through an authenticated gateway/service. The server determines which rooms the socket may join. Membership and permissions can change during the connection; revoke access proactively and verify on subsequent operations. Multiple tabs/devices are separate sockets for one user.

Example typed server-to-client events:

```ts
interface ServerToClientEvents {
  'message.created': (event: MessageCreatedEvent) => void;
  'message.updated': (event: MessageUpdatedEvent) => void;
  'message.deleted': (event: MessageDeletedEvent) => void;
  'channel.typing': (event: TypingEvent) => void;
  'mention.count': (event: { guildId: string; channelId: string; count: number; oldestMessageId: string | null }) => void;
  'channel.activity': (event: { guildId: string; channelId: string; messageId: string; createdAt: string; authorId: string | null }) => void;
  'channel.read': (event: { guildId: string; channelId: string; lastReadAt: string; lastReadMessageId: string }) => void;
  'notification.created': (event: { notification: NotificationResource; unreadCount: number }) => void;
  'notification.read': (event: { unreadCount: number }) => void;
  'event.created': (event: EventResource) => void;
  'event.updated': (event: EventResource) => void;
  'event.deleted': (event: { id: string; guildId: string; channelId: string }) => void;
  'user.presence_changed': (event: { guildId: string; userId: string; status: 'online' | 'offline' }) => void;
  'voice.participants_changed': (event: { guildId: string; channelId: string; participants: { userId: string; joinedAt: string }[] }) => void;
}
```

Treat the event payloads as versioned public contracts. Prefer consistent names (`resource.action`) and ISO UTC dates. `message.created`, `message.updated`, and `message.deleted` carry the same message resource as HTTP: author, `kind`, `parts`, and timestamps. A deleted event is the tombstone, with `parts` empty. Do not expose private provider data in broadcasts.

Clients join `guild:{guildId}` with `guild.subscribe` (membership and `VIEW_CHANNEL` are checked) and leave with `guild.unsubscribe`. That room carries `event.created`, `event.updated` (edits, joins and leaves), `event.deleted`, `channel.activity`, `user.presence_changed` and `voice.participants_changed`, all emitted after commit. Removing a member takes their sockets out of the room. Several web hooks share the room; only the last to let go sends `guild.unsubscribe`. The event resource has no viewer-specific fields, so one payload serves every member. After a reconnect the client reloads the guild's events from HTTP.

**Presence.** A user is online while at least one of their sockets is connected; there is no idle state and no last-seen time. When their first socket connects or their last one disconnects, the server sends one `user.presence_changed` per guild they belong to, to that guild's room, carrying the `guildId`. Only members who share the guild and have it open hear it. The members list keeps the order within each group; a client that hears about a member it does not know reloads the list, and after a reconnect it reloads the list once the room is joined.

**Mentions.** A text part mentions a member with the token `<@userId>`; the web composer shows and accepts `@username` and converts it before sending, and readers see `@DisplayName`. On create, edit and delete the server parses the tokens (at most 20 per message, the author excluded) and records only members who can view the channel. A mention starts unread and is marked read with `POST /api/v1/mentions/read` once the client has seen the message: the row stayed in view for about 800 ms while the tab was visible and focused. Opening the channel alone does not read it. An edit keeps the read state of mentions it keeps. Every socket joins `user:{userId}` on connect; after each change the server pushes `mention.count` there with the channel's **whole** unread count and its oldest unread message, never a delta, so repeats are harmless. Clients reload counts from `GET /api/v1/guilds/:id/mentions/unread` after a reconnect.

**Unread channels.** Each user has a read marker per text channel: the `(created_at, id)` of the newest message they have read. A channel is unread when its newest message that is not deleted comes **after** the marker in that order; positions are compared, never matched, so deleting the marked or the newest message cannot make a channel look unread. Without a marker, or with one older than the member's `joined_at` (they left and came back), the join time stands in. `GET /api/v1/guilds/:id/read-state` returns, for every text channel, the newest message and the effective marker in one query (one index probe per channel); the client works out "unread". Posting moves the author's marker in the same transaction as the insert. Once a message is created, the server sends one `channel.activity` to `guild:{id}` (not one event per member) and clients update the newest message in their cache. A client marks a channel read with `POST /api/v1/channels/:id/read { messageId }` as soon as an unread message is in view while the tab is visible. Unlike mentions, focus and time on screen are not required, so a message seen in a window behind another one, or just before switching channels, is read. The client sends at most the newest message every 1.5 s, plus whatever is waiting when it leaves the channel or the tab is hidden (with `keepalive`). The server takes the message's time from the database, moves the marker forward only, and pushes `channel.read` to `user:{id}` so other tabs follow. The open channel never shows as unread. On opening an unread channel the client keeps the marker as it was, for a fixed "New messages" divider. When there are more unread messages than the first page holds, it opens history around the last message read. After a reconnect, or when going back to a guild whose state is cached, the state is reloaded once the room is joined.

### 7.3 Delivery, reconnects, and ordering

- Socket.IO orders events on a working connection, but **defaults to at-most-once delivery**; it is not a message log.
- Durable messages are stored in PostgreSQL and fetched via **cursor pagination**.
- After reconnect, the client requests missed history using a stored cursor, then reconciles duplicates by message ID.
- Typing and presence are ephemeral: missed events can expire rather than replay.
- If multiple API instances appear, use a compatible Socket.IO adapter and account for HTTP long-polling sticky-session requirements. The classic Redis Pub/Sub adapter does **not** supply Socket.IO connection-state recovery by itself.
- Set sensible message size limits, per-user rate limits, and backpressure behavior. Preserve correct behavior over premature global ordering assumptions.

### 7.4 Recommended HTTP API

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/auth/register` | Register |
| `POST` | `/api/v1/auth/login` | Create session |
| `POST` | `/api/v1/auth/logout` | Revoke session |
| `GET` | `/api/v1/users/me` | Current user |
| `PATCH` | `/api/v1/users/me` | Update own profile, including the primary guild |
| `POST` | `/api/v1/guilds` | Create guild |
| `GET` | `/api/v1/guilds/:id` | Guild details |
| `PATCH` | `/api/v1/guilds/:id` | Update a guild the caller can manage |
| `DELETE` | `/api/v1/guilds/:id` | Delete a guild. Only the owner may delete it |
| `GET` | `/api/v1/guilds/:id/members` | Members split into `online` and `offline`, each highest role first; `404` for non-members |
| `GET` | `/api/v1/game-tags` | List games that can be attached to a channel |
| `POST` | `/api/v1/guilds/:id/channels` | Create guild channel |
| `GET` | `/api/v1/channels/:id/messages?cursor=...&limit=...` | Message history, newest first. `after=` pages newer and `around=<messageId>` opens a page centred on one message; use one of `cursor`, `after`, `around` |
| `GET` | `/api/v1/channels/:id/pins` | Pinned messages, latest pin first (at most 50) |
| `PUT` | `/api/v1/messages/:id/pin` | Pin a message: Send Messages; idempotent; `409` when deleted or the channel is full |
| `DELETE` | `/api/v1/messages/:id/pin` | Unpin a message: Send Messages; idempotent |
| `POST` | `/api/v1/channels/:id/messages` | Create message |
| `PATCH` | `/api/v1/messages/:id` | Edit own/allowed message |
| `DELETE` | `/api/v1/messages/:id` | Delete own/allowed message |
| `GET` | `/api/v1/guilds/:id/mentions/unread` | Unread mentions of the caller per channel, with the oldest unread message; `404` for non-members |
| `POST` | `/api/v1/mentions/read` | Mark the caller's mentions in up to 50 seen messages read; idempotent, `204` |
| `GET` | `/api/v1/guilds/:id/read-state` | Every text channel's newest message and the caller's read position; `404` for non-members |
| `POST` | `/api/v1/channels/:id/read` | Move the caller's read marker forward to a message of the channel; older messages change nothing, `204`; `404` for a message of another channel |
| `POST` | `/api/v1/channels/:id/events` | Create an event and its announcement message; idempotent by `clientMessageId` |
| `GET` | `/api/v1/guilds/:id/events` | Upcoming and running events in a guild |
| `GET` | `/api/v1/events/:id` | One event, including an ended one |
| `PATCH` | `/api/v1/events/:id` | Update an event and reset its sign-ups: its creator, or Administrator / Manage Guild; `409` once it has started |
| `PUT` | `/api/v1/events/:id/participants/me` | Join an event; `409` when full or ended |
| `DELETE` | `/api/v1/events/:id/participants/me` | Leave an event |
| `DELETE` | `/api/v1/events/:id` | Remove an event: its creator, or Administrator / Manage Guild |
| `POST` | `/api/v1/voice/channels/:id/join` | Admit the caller and return `{ url, token, canSpeak, settings }` for LiveKit; `403` without Connect Voice, `404` for non-members and text channels, `503` when voice is not configured |
| `DELETE` | `/api/v1/voice/channels/:id/participants/:userId` | Disconnect a member from voice: Administrator / Manage Guild, never the owner; they may join again |
| `GET` | `/api/v1/guilds/:id/voice` | Who is in each voice channel; channels without anyone are left out |
| `GET` | `/api/v1/voice/settings` | The caller's `{ inputMode, voiceKey }` |
| `PUT` | `/api/v1/voice/settings` | Replace the caller's voice settings |
| `POST` | `/api/v1/voice/livekit/webhook` | LiveKit only; `401` without a valid signature |
| `POST` | `/api/v1/integrations/steam/link` | Start linking Steam for the signed-in user (CSRF token); returns the Steam URL |
| `POST` | `/api/v1/auth/steam/login` | Start signing in with a linked Steam account; returns the Steam URL |
| `GET` | `/api/v1/integrations/steam/callback` | Verify the Steam OpenID response and redirect to the web app with a `steam` outcome |
| `POST` | `/api/v1/auth/steam/desktop/start`, `/complete` | Desktop app: start Steam sign-in, trade the code for a session |
| `POST` | `/api/v1/integrations/steam/desktop/start`, `/complete` | Desktop app: start linking Steam, link with the code |
| `GET` | `/api/v1/integrations/steam/desktop/callback` | Verify the Steam response and redirect to the app on `127.0.0.1` with a one-time code |
| `GET` | `/api/v1/integrations/steam` | The caller's Steam link and cached profile |
| `PATCH` | `/api/v1/integrations/steam` | Show or hide Steam to members of shared guilds |
| `DELETE` | `/api/v1/integrations/steam` | Unlink Steam, confirmed with the password |
| `GET` | `/api/v1/guilds/:id/steam-activity` | What members who show Steam are playing |
| `GET` | `/api/v1/users/:id/steam` | A member's Steam profile, recent games, and games shared with the caller |

API contract guidelines: consistent validation errors, correct `401` vs `403` vs `404`, never revealing private channel existence unnecessarily, safe pagination limits, idempotent retries for side-effecting commands when appropriate, request IDs in logs, and OpenAPI schemas for every endpoint. Any new clients may rely on `/api/v1` for an extended period.

---

## 8. Voice architecture

**Separate control plane from media plane.** NestJS determines who may join; LiveKit runs the SFU and streams voice between participants. Do **not** pipe audio through Socket.IO.

```mermaid
sequenceDiagram
  participant C as Browser/Electron
  participant API as NestJS VoiceModule
  participant LK as LiveKit

  C->>API: POST /api/v1/voice/channels/{id}/join
  API->>API: Check session, channel type, guild membership, CONNECT_VOICE
  API->>API: Store admission in Redis
  API-->>C: { url, token, canSpeak } scoped to room
  C->>LK: Connect with LiveKit token
  LK-->>C: Subscribe/publish WebRTC audio
  LK-->>API: Signed participant/room webhooks
  API->>LK: List participants, remove those without access
  API-->>C: voice.participants_changed to the guild
```

A voice channel maps to the LiveKit room `voice:{channelId}`. The token lasts 5 minutes and has `identity = userId`, `roomJoin: true`, the exact room, the microphone as the only source, `canPublish` from `SPEAK_VOICE`, and no data messages. LiveKit keeps one connection per identity, so a user has one voice connection: joining from another tab or device ends the earlier one.

**One rule decides who may be in a room.** Joining stores the user's **admission** in Redis: guild, channel and session. A user may stay in a room only while their latest admission is for that channel **and** they still have `VIEW_CHANNEL` and `CONNECT_VOICE`. `VoiceService.reconcile(channelId)` compares LiveKit's own participant list with that rule, removes everyone else, saves the roster, and tells the guild if it changed. It runs once at a time per channel. Everything ends there:

- signed LiveKit webhooks for joins and leaves;
- lost access: member removed, guild or channel deleted, session revoked (only a call started from that session ends);
- a moderator disconnecting someone, with the same rule as removing a member; they may join again;
- a sweep at startup and every 60 seconds, which corrects lost webhooks, reused tokens and LiveKit outages.

Other modules do not know about voice: `VoiceModule` registers listeners on the guild, channel and session services. When LiveKit is down, removing a member or signing out still succeeds, and the sweep finishes the job.

**State** is ephemeral and lives in Redis, not PostgreSQL: `voice:admission:{userId}` (24 hours, renewed during the call) and `voice:rosters` (a hash of channel to participants).

**What others see.** `voice.participants_changed` goes to `guild:{id}` with the channel's **whole** roster (`userId`, `joinedAt`), never a delta, so repeats are harmless. Clients take names from the member list and reload `GET /api/v1/guilds/:id/voice` each time the guild room is joined. Muting and speaking are known only to people in the same call, from LiveKit directly.

**Web client.** `src/voice/voice-session.ts` owns the one LiveKit room outside React, so the call continues while the user moves between pages and guilds. The LiveKit SDK is loaded on the first join. Mute and deafen are client-side. Deafening also mutes the microphone and asks LiveKit to stop sending audio. Without microphone access the user stays as a listener.

**Input mode.** With voice activity the microphone is on unless muted. With push-to-talk it is on only while the user's key is held, and never while muted or without a key. The join response carries the settings, so the client knows the mode before it opens the microphone. The key works while the page has focus, also in text fields; losing focus counts as letting go. In the desktop app it also works while another app has focus: the main process follows the key with a system-wide hook, only while a call uses push-to-talk, and tells the page whether that one key is held, never which other keys were pressed. On Wayland the hook sees keys only while an X11 app has focus, and macOS needs the Accessibility permission. **Muted is not the same as silent:** muting or deafening withdraws the microphone track from the call, while between presses it stays published but silent. Clients therefore show someone as muted exactly when they publish no microphone, and tokens need no permission to share state. A change applies at once to a call in the same tab, elsewhere from the next join.

**Microphone.** The chosen microphone is kept in the browser's `localStorage`, not in `voice_settings`, because device ids are only valid in one browser. A missing device falls back to the default one, and a change applies at once to a call in the same browser. The microphone test in the Voice tab is client-only: it records with the settings of a call, holds the recording in memory and drops it when the user leaves the tab. During a call the microphone stays published but silent until the playback ends, so others neither hear the test nor see the user as muted.

**Volume of others.** A user can turn down each other person in their current call, from 0 to 100%. It is client-only: the volumes are kept by user id in the browser's `localStorage` and set on LiveKit's playback, so nobody else is affected or told. iOS Safari ignores the volume of audio elements, so it has no effect there.

**Hosting.** LiveKit runs on its own VPS (ADR-009). The files and the runbook are in `infra/livekit/`. TURN, TLS, firewall and load checks there are mandatory before release.

Implemented: join/leave, mute, deafen, participant list, permission checks, disconnecting a member, push-to-talk, microphone choice and test, per-user volume. Later: server-side mute, output device choice, video, screen sharing, and recording (only with a specific consent/retention design).

---

## 9. Steam integration

### 9.1 Two distinct capabilities

1. **Steam identity linking** via Steam's **OpenID 2.0** website sign-in flow. This verifies a user's SteamID64; it is **not** a general OAuth permission grant to private profile data.
2. **Steam profile/game data retrieval** via permitted Steam Web API endpoints. Availability depends on API keys, Steam policies, and the user's privacy settings.

### 9.2 Linking flow

```mermaid
sequenceDiagram
  participant U as Logged-in user
  participant API as NestJS
  participant S as Steam OpenID
  participant DB as PostgreSQL

  U->>API: POST /integrations/steam/link (session + CSRF token)
  API->>API: Create short-lived, one-time link intent tied to session
  API-->>U: Steam URL + HttpOnly intent cookie
  U->>S: Browser navigates to Steam
  U->>S: Authenticate with Steam
  S-->>U: Redirect to the fixed callback
  U->>API: OpenID callback parameters
  API->>S: Verify response with provider
  S-->>API: Verified identity assertion
  API->>API: Validate realm/return URL, nonce, link intent, SteamID
  API->>DB: Insert auth_identity (unique provider + SteamID)
  API-->>U: Return to UI without leaking secrets
```

Requirements:

- Validate the OpenID response server-side and check the claimed identity and return URL.
- Bind the link operation to the **already authenticated** user using a short-lived one-time state/intent; do not link based on callback query parameters alone.
- Prevent account takeover and duplicate linking through database constraints and explicit conflict handling.
- Store SteamID64 as text; JavaScript `number` cannot safely represent every 64-bit value.
- Never request or store a Steam password.
- Require reauthentication for high-risk unlink/relink operations as appropriate.

As implemented (`modules/integrations/steam`):

- Linking starts with a `POST` so a cross-site page cannot start it. Signing in with Steam uses the same round trip with a `login` intent and works only for an already linked SteamID; an unlinked one returns to `/login?steam=not_linked`.
- An intent (`steam_auth_intents`) stores only the hash of a random token; the raw token is an HttpOnly, `SameSite=Lax` cookie scoped to `/api/v1`, so it is sent on the redirect back from Steam. Consuming it is a single conditional `UPDATE`, so a callback is accepted once, within 10 minutes. A link intent also records the session; the callback must arrive with that same session.
- **Desktop app:** Steam opens in the system browser, which has no Guildcore session, so its answer changes nothing by itself. The app listens on `127.0.0.1` for the round trip and sends the API the hash of a secret, its port and a random state. The callback redirects there with a one-time code, and only the app holding the secret can trade it in for a session or a link (PKCE and loopback redirect, as in RFC 8252). Someone who is sent another person's Steam address therefore cannot be linked or signed in to that person's account. Attempts (10 minutes) and codes (1 minute) live in Redis under `steam-desktop:*`, hashed, and are deleted when read.
- The response is confirmed with Steam (`check_authentication`), and the provider, return URL, and `claimed_id === identity` are checked first. The realm is the API origin, and the return URL is `API_URL` + `/api/v1/integrations/steam/callback`.
- `auth_identities` is unique on `(provider, provider_user_id)` and on `(user_id, provider)`: one Steam account per user and one user per Steam account. A conflict redirects with `steam=already_linked`.
- Unlinking requires the current password and removes the identity and every cached Steam row. Link, unlink, and Steam sign-in are recorded in the account activity.

### 9.3 Profile synchronization

Steam data is refreshed on demand, without a worker: each view refreshes what is older than its freshness limit and otherwise serves the cache. Limits are 10 minutes for the settings page, 2 minutes for player summaries in a guild's member list (the web client polls every 2 minutes while a guild is open), and 6 hours for game libraries. Concurrent refreshes of the same SteamID share one Steam call, summaries are fetched 100 per call, and a request waits at most 3 seconds before answering from the cache. Calls have a 5-second timeout and one jittered retry on 5xx. Without `STEAM_WEB_API_KEY`, linking and sign-in still work and no data is fetched. Move this to BullMQ when presence exists and refreshes should follow online members instead of page views.

Linked users choose whether members of shared guilds see their Steam account (`steam_profiles.show_on_profile`, on by default). Anyone else, or anyone while it is hidden, gets `404` for the profile and is left out of the guild's activity list.

Possible fields: persona name, avatar, profile URL, public status, and visible games. **Private games cannot be assumed to be accessible merely because the account is linked.** Provide a graceful “data unavailable/private” UI state. Do not hard-code unsupported external-platform capabilities into the generic provider contract.

Provider design sketch:

```ts
interface GamingProvider {
  getProfile(externalUserId: string): Promise<GamingProfile | null>;
  getGames?(externalUserId: string): Promise<Game[]>;
  getPresence?(externalUserId: string): Promise<GamePresence | null>;
}
```

Providers such as Riot, Epic, or Twitch are **future possibilities**, not promises of equivalent API access.

---

## 10. Presence, notifications, and async work

- **Presence:** `presence:user:{userId}` is a sorted set of the user's socket ids scored by the time they were last seen, and `presence:online` lists users with at least one entry. Connecting, disconnecting and expiring are Lua scripts, so concurrent tabs report one change. Every API instance refreshes its own sockets every 30 s; a socket not refreshed for 90 s (its instance crashed) no longer counts, and the sweep that runs with the heartbeat announces those users as offline. Online is approximate, not durable truth. Invisible/away preferences and last-seen times are not implemented.
- **Typing:** short TTL events scoped to authorized channels; never persist a typing history.
- **Notifications:** in-app notifications are rows in `notifications` (names snapshotted in `data` jsonb), listed newest first by cursor via `GET /notifications`, and marked read through a given id via `POST /notifications/read`. New ones and read changes are pushed to `user:{id}`; clients reload the list on reconnect. External (email/push) notifications remain a separate, future concern.
- **Background jobs:** BullMQ for Steam refresh, attachment cleanup, thumbnails/scans, and maintenance when those features ship. Jobs must be idempotent and recheck authorization/privacy where relevant.
- **Data consistency:** PostgreSQL transactions for multi-table write invariants. Transactional outbox only when the value of reliable downstream event emission outweighs its complexity.

---

## 11. Security, privacy, and abuse prevention

**Minimum requirements before public deployment:**

1. HTTPS/WSS everywhere and secrets managed outside source control.
2. Passwords hashed with Argon2id; session rotation/revocation, CSRF protection, secure cookies, explicit CORS allowlist.
3. Object-level authorization on **every** REST endpoint, socket subscription, LiveKit token issue, and upload/download.
4. Payload validation, size limits, safe rich-text/Markdown rendering, output encoding and content-security policy. Never trust HTML from other users.
5. Login and messaging rate limits (`@nestjs/throttler` with counters in Redis under `rate-limit:{throttler}:{key}`, fixed windows shared by every API instance); invite/abuse controls; audit logging for privileged moderation and account-link changes.
6. Private guild/channel membership must not leak through presence, error messages, resource identifiers, or unread counts.
7. Validate and authenticate LiveKit webhooks; protect Steam OpenID callback/intent and Steam API credentials.
8. Signed object-storage uploads/downloads, file type/size limits, safe filenames, and malware scanning when attachment support launches.
9. Backup/restore tests and documented retention/deletion obligations before user-data collection at scale.
10. Threat model Electron's privileged process separately. Keep `nodeIntegration` disabled, `contextIsolation` and sandbox enabled where possible, and restrict navigation/external links.

This design provides encryption in transit but **does not claim end-to-end encryption** of chat messages or voice.

---

## 12. Environments, deployment, and scaling

### 12.1 Local development

- Run NestJS directly on the host with watch mode.
- Docker Compose runs PostgreSQL and Redis bound to localhost.
- Docker Compose also runs LiveKit in `--dev` mode (`infra/livekit/livekit.dev.yaml`).
- Keep credentials in ignored `.env` files; commit `.env.example` only.
- Run schema changes with migrations; never rely on `synchronize: true`.

### 12.2 Production MVP

- Reverse proxy handles public HTTPS termination and routes to NestJS.
- PostgreSQL in a managed service if possible; restricted networking, monitored connections, automated backups.
- Redis shared securely if sessions/presence/queues require it.
- LiveKit runs on its own VPS close to most users (ADR-009, `infra/livekit/README.md`). Its webhooks need the API at a public HTTPS address.
- An object store is needed once file uploads become available.
- CI runs lint, types, unit tests, DB integration tests, migration checks, and a build; CD applies reviewed migrations and deploys the API with health checks.

### 12.3 Evolution by observed load

| Stage | Reason to change | Candidate change |
| --- | --- | --- |
| A — MVP | Small number of communities | Single modular NestJS process |
| B — API scale-out | HTTP/socket CPU or connection pressure | More stateless API instances; Socket.IO adapter + sticky sessions if long-polling |
| C — async load | Provider requests or heavy jobs compete with API | Dedicated BullMQ workers |
| D — voice scale | SFU bandwidth, geography, or room limits | Scale LiveKit independently |
| E — data scale | Slow queries / large message history | Tune indexes, partitioning, read replicas based on measurements |
| F — service split | Team/deployment boundaries genuinely diverge | Extract specific modules behind clear contracts |

Do not use architectural patterns as a substitute for profiling. Monitor message latency, socket connection count, queue lag, PostgreSQL performance, WebRTC packet loss/jitter, and LiveKit egress bandwidth.

---

## 13. Testing and observability

| Test level | What to verify |
| --- | --- |
| Unit | Permission composition, message validation, Steam link decision rules, pagination cursors |
| Integration | Real PostgreSQL migrations, transactions, unique constraints, auth/session behavior |
| HTTP e2e | Auth, authorized/unauthorized CRUD, idempotent posting, error codes |
| Socket e2e | Authenticated handshake, room authorization, revoked membership, reconnect catch-up |
| LiveKit integration | Room grants, unauthorized join rejection, webhook validation, participant moderation |
| Steam mocked-contract tests | Valid/invalid OpenID responses, duplicates, private profile, API timeouts |
| Load | Message bursts, concurrent sockets, voice bandwidth, DB and queue saturation |

Use structured JSON logging with request/correlation IDs, error monitoring, health/readiness checks, and metrics. Do not log plaintext passwords, session tokens, Steam API keys, raw OpenID assertions, or LiveKit tokens. Include basic tracing only as the number of remote calls makes it useful.

---

## 14. Incremental delivery plan

| Milestone | Deliverables | Exit criteria |
| --- | --- | --- |
| **M1 — Foundation** | Workspace, NestJS, Compose, config validation, PostgreSQL, migration workflow, Swagger, lint/tests | Fresh clone can start API and services with documented steps |
| **M2 — Identity** | Users, credentials, sessions, login/logout, guards | Secure auth flow, session revocation and auth tests pass |
| **M3 — Communities** | Guilds, membership, roles, text/voice channels and permission model | Authorized membership/channel lifecycle works |
| **M4 — Chat** | Message CRUD, cursor history, Socket.IO events, typing/presence | Two clients exchange messages; reconnect catches up without duplicates |
| **M5 — Voice** | LiveKit admission, join/leave, mute/deafen, participant state | Multiple clients speak; revoked users cannot remain/join |
| **M6 — Steam** | OpenID link/unlink, cached public profile, scheduled sync | Secure link and private-profile scenarios tested |
| **M7 — Release** | Security hardening, CI/CD, logs, backups, production deployment | Pilot users can use the entire vertical slice reliably |

A product decision may move Steam immediately after M2, since it is a differentiator, without invalidating the architecture.

---

## 15. Architecture decisions and open questions

### Accepted baseline decisions

- **ADR-001:** Modular monolith before microservices.
- **ADR-002:** PostgreSQL as durable source of truth; Redis is supplementary.
- **ADR-003:** REST commands + Socket.IO notifications for the first chat implementation.
- **ADR-004:** LiveKit handles voice media; NestJS handles authorization and room policy.
- **ADR-005:** Steam OpenID 2.0 for account linking; Steam Web API only for permitted data.
- **ADR-006:** One versioned backend supports both web and desktop clients.
- **ADR-007:** TypeORM schema evolution uses explicit migrations (`synchronize: false`).
- **ADR-008:** Sessions and rate-limit counters live in Redis. One shared `ioredis` client (`REDIS_CLIENT`, `src/redis/`) serves them and future presence; keys are namespaced `sessions:*`, `rate-limit:*`, `presence:*`, `voice:*`.
- **ADR-009:** We host the open-source LiveKit server ourselves instead of using LiveKit Cloud. The Cloud free plan's monthly participant minutes are too few for regular group calls, while about 20 people with audio only fit on one small VPS. It is separate from the API so that calls and API load do not affect each other. The cost is running TLS, TURN, a firewall and updates ourselves. Both use the same SDK, so moving to Cloud later is a change of settings.

### Decisions to settle during implementation

- Whether the application should support **anonymous/guest accounts**, or only registered users.
- Exact session expiry and device-management policy (storage is settled by ADR-008).
- Guild channel permission overrides are deferred. The current slice uses guild roles only.
- Direct and group messages are deferred. The current slice has guild text and voice channels only.
- Message deletion/retention policy and reporting/moderation requirements.
- Hosting provider and region for the API and the voice VPS.
- Public data disclosure and Steam privacy UX.
- The product's core differentiator: chat-first vs guildcore-first (LFG/library/events).

Record meaningful changes in small ADRs instead of silently drifting from this document.

---

## 16. Official references

- [NestJS documentation](https://docs.nestjs.com/)
- [NestJS — TypeORM](https://docs.nestjs.com/data/typeorm)
- [TypeORM — migrations](https://typeorm.io/docs/migrations/setup/)
- [Socket.IO — delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/)
- [Socket.IO — Redis adapter](https://socket.io/docs/v4/redis-adapter/)
- [LiveKit — authentication grants](https://docs.livekit.io/frontends/reference/tokens-grants/)
- [LiveKit — self-hosting overview](https://docs.livekit.io/transport/self-hosting/)
- [Steamworks — user authentication](https://partner.steamgames.com/doc/features/auth)
- [OWASP — session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [OWASP — CSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- [Electron — security recommendations](https://www.electronjs.org/docs/latest/tutorial/security)

For practical commands, code conventions, example configuration, milestone tasks, and definition of done, see **[GUIDE.md](./GUIDE.md)**.
