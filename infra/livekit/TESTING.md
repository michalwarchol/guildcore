# Testing voice by hand

Use two different accounts that are members of the same guild. The same account cannot be in a call twice: the newest connection ends the earlier one.

## On one computer

1. Start everything:

   ```bash
   docker compose -f infra/compose.yaml up -d
   pnpm dev:api
   pnpm dev:web
   ```

2. Open `http://localhost:5173` in two Chrome profiles and sign in with a different account in each.
3. Join the same voice channel in both. Use headphones, or the two will echo.

Firefox can hang on "Connecting" here, because it can ignore loopback addresses. Use Chrome, or set `media.peerconnection.ice.loopback` to `true` in `about:config`.

## Push-to-talk

In one account, open user settings, **Voice**, choose **Push-to-talk** and set a key. Then join a call and check that the other account hears you only while the key is held:

- also while you type in the message box;
- not after you switch to another window with the key down;
- not while you are muted.

The crossed-out microphone next to your name appears, for both accounts, only while you are muted or deafened, not between presses.

## Microphone choice and test

In user settings, **Voice**:

- opening the tab must not ask for microphone access; **Allow microphone** and **Test** do, and the names appear afterwards;
- **Test**, speak, **Finish**: the recording plays at once, and **Play again** repeats it;
- during a call, the other account hears nothing from the test and does not see you as muted;
- choosing another microphone during a call switches at once;
- after unplugging the chosen microphone, a note says that the default one is used.

## Sounds

- Joining plays a rising sound and leaving a falling one, also when the call is lost or you are removed. Switching channels plays only the rising one.
- **Mute** and **Unmute** play a short falling or rising blip.
- The other account hears the same join and leave sounds when you come and go, but not while deafened.
- After a short network loss nothing plays for people who were there all along.
- Without headphones, the other account must not hear your effects.

## On two devices

Everything is set to `localhost` by default, which on another device means that device. These steps use the network address of the computer that runs Guildcore instead. Both devices must be on the same network.

> The LiveKit development password is public. Do this only on a network you trust, and undo it afterwards.

### 1. Find the address

Run `ip -4 -br addr` on the computer that runs Guildcore. With both cable and Wi-Fi there are two addresses: take the one on the same network as the other device. The examples use `192.168.1.50`; replace it everywhere.

### 2. Change the settings

`apps/web/.env` (create it if it is missing):

```dotenv
VITE_API_URL=http://192.168.1.50:3000
```

`apps/api/.env` (change these three lines):

```dotenv
WEB_URL=http://192.168.1.50:5173
API_URL=http://192.168.1.50:3000
LIVEKIT_URL=ws://192.168.1.50:7880
```

### 3. Restart

```bash
LAN_IP=192.168.1.50 docker compose -f infra/compose.yaml -f infra/compose.lan.yaml up -d livekit
```

Then stop `pnpm dev:api` and `pnpm dev:web` and start them again. The API reads `.env` only when it starts.

### 4. Allow the microphone

Browsers give the microphone only to secure pages: HTTPS or `localhost`. For testing, Chrome, on a computer or Android, can make an exception. On **both** devices:

1. Open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`.
2. Enter `http://192.168.1.50:5173`, with the port and without a slash at the end.
3. Set the list next to it to **Enabled** and press **Relaunch**.

iPhone and iPad have no such setting and need HTTPS.

### 5. Join

Open `http://192.168.1.50:5173` on both devices, sign in again and join. `localhost:5173` does not work during this, because the API accepts one web address.

### Undo

1. Delete `apps/web/.env`, or set it back to `http://localhost:3000`.
2. Set the three lines in `apps/api/.env` back to the values in `apps/api/.env.example`.
3. Run `docker compose -f infra/compose.yaml up -d livekit` and restart both dev servers.
4. Turn the Chrome flag off on both devices.
5. Remove the firewall rule, if you added one.

## What to check

- Both people hear each other, and the ring around the avatar shows who is speaking.
- A third member who is not in the call sees both in the sidebar.
- Mute, deafen, and leaving work. Unmuting also ends deafening.
- Switching channels moves the person. Reloading the page ends the call.
- With the microphone blocked, the person stays in the call as a listener and sees why.
- Joining with the same account elsewhere ends the first call with a message.
- A moderator can disconnect a member, who can join again.
- Removing a member from the guild ends their call.

## Problems

| What you see | Likely cause |
| --- | --- |
| "Guildcore could not be reached." | The API was not restarted, the address is wrong, or a firewall blocks port 3000. Open `http://192.168.1.50:3000/api/docs` on the other device to tell. For `ufw`: `sudo ufw allow from 192.168.1.0/24 to any port 3000 proto tcp` |
| "Your microphone could not be used." | The page is not secure. Type `isSecureContext` in the browser console: `false` means the Chrome flag is off or has another address. With `true`, another app may be using the microphone |
| "Your microphone is blocked" | Permission was refused. Allow it in the site settings, then unmute |
| Hangs on "Connecting", then an error | LiveKit is unreachable. Check `http://192.168.1.50:7880`, which answers `OK`, and that 7881/tcp and 7882/udp are not blocked. In Firefox on `localhost`, see above |
| "You joined voice from another tab or device." | Both devices use the same account |
| People appear in the sidebar only after up to a minute | Webhooks do not reach the API, see [README.md](README.md#local) |
| It stopped working the next day | The computer got a new address. Repeat from step 1 |
