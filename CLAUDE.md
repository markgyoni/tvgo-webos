# CLAUDE.md

Unofficial Magyar Telekom TV GO player for LG webOS TVs, used with the owner's own subscription.

## Status

The code here is the working demo (plain JS). `ROADMAP.md` holds the agreed stack (SolidJS 1.9, TypeScript, Vite), supported TVs (webOS 6 to 26) and stages. Next: Stage 0. Read it before starting work, and tick off stages there.

## Commands

- `bash scripts/install.sh [ip] [ssh key]`: package and install on the rooted TV (defaults are in the script). Reinstalling probably removes the login, which lives in the service folder's `state.json`.
- `bash scripts/tv.sh launch|close|log`: control the app on the TV and read its log. Override with `TV=` and `KEY=`.
- `node scripts/shot.js out.png`: screenshot the app's page over DevTools (port 9998).
- `node scripts/guest.js`: check the Telekom calls that need no login; runs on a computer.
- `node scripts/icons.js`: redraw the app icons.

There is no build step, linter or test suite yet. Packaging needs the webOS CLI (`ares-package`).

## Architecture

- `app/`: the interface, a plain-JS page in the TV's browser. Plays DASH with Shaka Player and the TV's Widevine.
- `service/service.js`: webOS JS service. Runs while the app stays subscribed to its `start` method.
- `service/core.js`: everything Telekom-specific (login, channels, stream sessions, licences), plus a media proxy. Serves the app on `127.0.0.1:47810`.
- Login: `core.js` opens a page on port 47913 only while the login screen shows. The user logs in on a phone or computer and pastes back the final address, which holds the refresh token.
- Playing a channel: close open sessions, register the device, `roll` (returns the manifest), licence through `/api/license`, then beacons until stopped.

## Constraints

- Must work in LG's normal Developer Mode, without root. Root is only a convenience of the current scripts. Never install LG's Developer Mode app on the owner's TV: it is rooted, and the app can break that.
- One `.ipk` for webOS 6 to 26 (Chromium 79 to 132, Node 8.12 to 20). Check for features, not versions.
- Playback is confirmed only on the reference TV; LG's Simulators have no DRM.
- Reference TV: OLED55G1, webOS 6.5.3. The app runs in Chrome 79 and the service in Node 8.12: no `?.`, `??`, global `URL`, `fs/promises` or `tls.rootCertificates`.
- `app/lib/` is vendored; don't edit it.
- `player.telekomtvgo.hu` omits its intermediate certificate; `service/certs/` supplies the chain. Never turn off TLS verification.
- Refresh tokens rotate and work once: renew one at a time and save the new one at once.
- An unclosed stream session counts against the account's stream limit: always complete it with a final beacon.
- Never log or commit tokens, `state.json` or full login addresses. `log()` in `core.js` masks tokens.
- Protected video is black in screenshots; ask the user to check the picture.
- `ares-install` fails on this TV ("Unable to exec"), and `luna-send` can hang over SSH; use the scripts, which work around both.
- The Telekom protocol is ported from [plugin.video.simplego](https://github.com/lmipsum/plugin.video.simplego), so the project is GPL-3.0-or-later. Look there first when Telekom changes something.
