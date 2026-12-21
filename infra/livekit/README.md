# LiveKit

Voice audio runs through a [LiveKit](https://docs.livekit.io/transport/self-hosting/) server that we host ourselves.

| File | Used for |
| --- | --- |
| `livekit.dev.yaml` | Local development, started by `infra/compose.yaml` |
| `../compose.lan.yaml` | Testing with other devices on the local network |
| `compose.production.yaml`, `livekit.yaml`, `caddy.yaml` | The voice VPS |

The production files are based on LiveKit's own config generator (`livekit/generate`). They contain placeholders only. Never commit the secret or real host names.

## Local

`docker compose -f infra/compose.yaml up -d` starts it on `ws://localhost:7880`, with the credentials in `apps/api/.env.example`.

- **People show up in the sidebar only after up to a minute:** the container cannot reach the API on the host, so webhooks are lost and only the periodic check works. A Linux firewall is the usual cause. Look for `sent webhook` or errors in `docker logs infra-livekit-1`.
- **Firefox does not connect:** it can ignore loopback addresses. Use Chrome locally, or see `TESTING.md`.

[TESTING.md](TESTING.md) explains how to test calls by hand, on one computer or two devices.

## Production

### You need

- A Linux VPS close to most users, with Docker. 2 vCPU and 4 GB of memory is a starting point for 20 people; confirm it with the load test below.
- Two DNS records pointing at it, for example `voice.example.com` (signaling) and `turn.example.com` (relay).
- The API on a public HTTPS address, so webhooks can reach it. Without that, voice works but the sidebar is up to a minute behind.

### Firewall

| Port | For |
| --- | --- |
| 22/tcp | SSH, with keys only |
| 80/tcp | Certificates |
| 443/tcp | Signaling, and TURN over TLS |
| 7881/tcp | Audio where UDP is blocked |
| 7882/udp | Audio |
| 3478/udp | TURN |

Close everything else. LiveKit also listens on 7880 and 5349, which only Caddy on the same machine should reach.

### Install

1. Copy `compose.production.yaml`, `livekit.yaml` and `caddy.yaml` to one directory on the VPS.
2. Replace `voice.example.com`, `turn.example.com` and `api.example.com` in the two config files.
3. Create the secret beside them:

   ```bash
   (umask 077; echo "LIVEKIT_API_SECRET=$(openssl rand -hex 32)" > .env)
   ```

4. Start it: `docker compose -f compose.production.yaml up -d`
5. Set these for the API and restart it:

   ```dotenv
   LIVEKIT_URL=wss://voice.example.com
   LIVEKIT_API_KEY=guildcore
   LIVEKIT_API_SECRET=<the value from .env on the VPS>
   ```

### Check

- `curl https://voice.example.com` answers `OK`.
- Join a voice channel. The person appears in the sidebar at once, and `docker compose -f compose.production.yaml logs livekit` shows `sent webhook`.
- Two people on different networks hear each other: one on mobile data, one with UDP blocked. Try Firefox too.
- Load, from another machine with the [LiveKit CLI](https://docs.livekit.io/intro/basics/cli/): `lk perf load-test --url wss://voice.example.com --api-key guildcore --api-secret <secret> --room load-test --audio-publishers 20 --subscribers 20 --duration 1m`. Watch CPU on the VPS and packet loss in the result. Do this while nobody is in a call.

### Maintain

- **Update:** change the version in `compose.production.yaml` and `infra/compose.yaml` together, then run `pull` and `up -d`. This ends running calls.
- **Change the secret:** replace it in `.env`, run `up -d`, then update the API. Voice cannot be joined in between.
- There is nothing to back up. Rooms exist only in memory; the API rebuilds the list of who is in them.
