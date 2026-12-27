# CLAUDE.md

TVGO-WebOS: unofficial Magyar Telekom TV GO player for LG webOS TVs, used with the owner's own subscription.

## Status

`ROADMAP.md` holds the agreed stack (SolidJS 1.9, TypeScript, Vite), supported TVs (webOS 6 to 26) and stages. Read it before starting work, and tick off stages there. Stage 0 is done except for the webOS 22 to 25 Simulators and a try on a Developer Mode TV.

## Commands

- `pnpm check`: types, unit tests, build, webOS 6 compatibility check, and the service's tests on every TV's Node version.
- `pnpm test:browsers`: uses the built app in the Chromium of each webOS version (Windows only). Add versions to run fewer: `node scripts/browsers.js 79`. `--only=watching|pointer|extras|dragging|own|recovery|login` runs one part. Screenshots go to `dist/shots/`. Needs port 47810 free. `--simulator` uses LG's webOS 26 Simulator instead, unzipped into `~/.cache/tvgo-webos/simulator-26`; it has no playback test, because the test stream crashes it.
- `pnpm dev:service` with `pnpm dev`: the app in a computer's browser against a stand-in for Telekom. `node dist/test/fake.cjs --login` starts logged out.
- `node scripts/nodes.js --guest`: checks the real Telekom calls that need no login, on every Node version.
- `bash scripts/tv.sh install|launch|close|log`: the rooted TV, over SSH (override with `TV=` and `KEY=`), or a Developer Mode TV with `DEVICE=<ares name>`. `install` builds first and keeps the login.
- `node scripts/shot.js out.png [keys…] [--eval code]`: presses keys on the rooted TV over DevTools (port 9998), then takes a screenshot.
- `node scripts/zap.js [changes]`: changes channels fast on the rooted TV and measures memory before and after.
- `node scripts/switch.js [changes] [first channel] [seconds on each] [--all]`: times every step of a channel change on the rooted TV, from the key to the moving picture.
- `node scripts/smooth.js`: how fast the channel list and the guide open and answer to keys on the rooted TV.
- `node scripts/soak.js [minutes]`: watches the app play on the rooted TV and reports every interruption.
- `pnpm package`: builds the `.ipk` into `dist/`.
- `pnpm icons`: redraw the icons and start screen from `assets/icon.svg`.

Old Node and Chromium versions are downloaded to `~/.cache/tvgo-webos`. Packaging needs the webOS CLI (`ares-package`).

## Releasing

Semantic versioning; `package.json` holds the only version number, and the build copies it everywhere. TVs only take `x.y.z`.

1. Describe the new version in `CHANGELOG.md` under `## x.y.z (date)`; the release's notes come from there.
2. Run `pnpm check` and `pnpm test:browsers` (the second only runs on Windows, so GitHub doesn't), and try it on the TV.
3. Change `version` in `package.json`, commit, and get it onto `main`.
4. `git tag vx.y.z && git push origin main vx.y.z`. `.github/workflows/release.yml` checks it, packs the `.ipk` and makes the GitHub release.

`.github/workflows/check.yml` runs `pnpm check` on every push.

## Architecture

- `app/src/`: the interface, SolidJS. `state.ts` holds what is on screen, `watch.ts` starts channels and goes on after trouble (rules in `recover.ts`), `player.ts` wraps Shaka Player, `nav.ts` moves focus with the remote (`data-nav` items, `data-group` containers, `useLayer` per screen), `onair.ts` what is on now, `Guide.tsx` the guide's grid with its own arrow keys (data in `blocks.ts`), `Rows.tsx` long lists of which only the visible part exists, `moving.ts` giving a favourite another place with the keys or the pointer, `lock.ts` the parental lock's rules, `Dialogs.tsx` the PIN pad and other questions, `i18n.ts` all texts, `settings.ts` what is remembered on the TV, `colours.ts` everything that follows from the chosen colour (set on the page by `main.tsx`), `Logo.tsx` the drawing of `assets/icon.svg` in that colour.
- `service/src/`: webOS JS service. `main.ts` runs while the app stays subscribed to its `start` method; `engine.ts` puts the parts together and serves the app on `127.0.0.1:47810`. Everything Telekom-specific is in `telekom.ts`, `login.ts`, `channels.ts`, `guide.ts`, `positions.ts`, `search.ts` (also a series' episodes), `account.ts` (devices, PIN) and `playback.ts`; `proxy.ts` passes media through.
- `shared/api.ts`: what the two say to each other. The service names errors with a code; the app turns it into a text.
- `service/test/fakeTelekom.ts`: the stand-in for Telekom, used by the service's tests, the browser tests and `pnpm dev:service`.
- `scripts/build.js` builds both into `dist/`. The app is one plain script, because TVs refuse module scripts from local files.
- Login: `loginPage.ts` opens a page on port 47913 only while the login screen shows. The user logs in on a phone or computer and pastes back the final address, which holds the refresh token.
- Guide: `guide.ts` keeps Telekom's 3-hour blocks (1.5 MB each, slimmed down) in the service's `guide/` folder and uses old ones when Telekom can't be reached.
- Favourites are set by Telekom's channel number, the order by channel id. The account's order is only used for the favourites; everything else is sorted by Telekom's numbers. A new favourite is put after the others (`shared/order.ts`). `reorder` in `channels.ts` reads the account's order again first, so that a stale list can't overwrite it, and changes wait for each other.
- Categories: `lineup.ts` says what is in one and what comes next. `category` in `state.ts` is the one looked at, `round()` the one that the channel buttons and typed numbers go by. Only `choose` (the channel list) sets it; `tune` (everything else) falls back to all channels when the channel is not in it. Favourites are numbered by their place (`numberOf`), which is only for show: the service knows Telekom's numbers.
- Playing a channel: close open sessions, register the device, `roll` (returns the manifest), licence through `/api/license` (at the same time), then beacons until stopped. Starts and stops wait for each other.
- Speed of a channel change: `player.start` does everything at once. `api.ahead` guesses the manifest's address, so manifest, licence and the old stream's end overlap with Telekom's `roll`; the service closes the old session while the new one opens. After each start `state.ts` lets `player.prepare` look up the neighbours and the previous channel: only their manifest and first pieces, never a session or a licence.
- `keys.ts` does the protection instead of Shaka: one Widevine module for the app's life, with licence requests made ready ahead. `manifest.ts` hides the protection from Shaka. A licence request carries the start's `turn`, so it can travel next to `/api/play`. Closing a Widevine session whose key is still played breaks the picture, so `keys.ts` keeps it until then.
- Opening the app: Node alone needs about two seconds on the TV, so `index.html` asks for the service before `app.js` is read, and every call in `api.ts` waits for it. The last channel starts from remembered lists (`channelsNote` in the app, `channels.json` in the service); everything else waits for the first picture.
- Programmes: a finished one is rolled as `VOD_STREAMING` and is a recording counted from zero; one still on is the live stream with an earlier `start`. `player.ts` turns both into times of the broadcast (`spot`, `seek`).
- `channels()` in `state.ts` is what is shown; `twins.ts` hides channels that also exist in HD and shortens the names. `allChannels()` is the whole subscription in the account's order. Look an id up with `findChannel`.
- Moving a favourite: rows stay where they are in the page (`place` in `Rows.tsx`) and are only shifted with `transform`: an element put elsewhere loses its transition and the focus, and a changed `top` paints the shadow again for every step, which took the G1 100 ms. The change is saved once the row has landed. While one is moved `pin` keeps the pointer from moving the focus, and any click puts the row down.
- Watch positions: Telekom answers 200 but keeps nothing from about the first five minutes.
- Hidden channels (`hideChannel` in `state.ts`) and followed series (`followed.ts`) are only on the TV. `away(id)` tells whether a channel is hidden, by itself or with its HD twin.
- Advertising, only in recordings: `repeats.ts` in the service tells scene cuts from the frames' sizes (not encrypted, in the first 2 KB of every piece) and finds what is shown more than once. `breaks.ts` gets the cuts of the recording's hours and of up to five on each side, keeps them in `cuts/` for a week, and opens no session. `ads.ts` in the app asks and skips.
- Parental lock: Telekom only checks the PIN; the app keeps to the age limit. Everything that plays goes through `attempt` in `watch.ts`, which asks `lock.ts`.
- The build puts a hash in the icons' file names. The TV's home screen may still show an old icon until it restarts (turn the TV off and on).
- About two minutes after the last key the TV puts its screen saver over everything except a picture that fills the screen. `watchForQuiet` in `state.ts` closes the menu after 90 seconds, or only the small picture would be left on black.
- The search field is read-only until OK, because focus alone opens the TV's keyboard.
- 1080p: the service rewrites the manifest's device class (`askFullHd` in `playback.ts`). Such a stream ends after six hours, so `watch.ts` opens it again before that; if it is refused, `player.ts` plays the usual 720p one.

## Constraints

- Must work in LG's normal Developer Mode, without root. Root is only a convenience of the current scripts. Never install LG's Developer Mode app on the owner's TV: it is rooted, and the app can break that.
- One `.ipk` for webOS 6 to 26 (Chromium 79 to 132, Node 8.12 to 20). Check for features, not versions.
- Playback is confirmed only on the reference TV; LG's Simulators have no DRM.
- Reference TV: OLED55G1, webOS 6.5.3. The app runs in Chrome 79 and the service in Node 8.12: the build converts newer syntax but not newer functions, so no `replaceAll`, `.at()`, `.finally()` in the service, global `URL` there, or flex `gap`. `scripts/compat.js` checks this.
- Texts go in `app/src/i18n.ts`, in Hungarian and English; a test fails otherwise.
- The media proxy sends `no-store`: live video has no use in the TV's cache.
- `player.telekomtvgo.hu` omits its intermediate certificate; `service/certs/` supplies the chain. Never turn off TLS verification.
- Refresh tokens rotate and work once: renew one at a time and save the new one at once.
- An unclosed stream session counts against the account's stream limit: always complete it with a final beacon.
- Never log or commit tokens, `state.json` or full login addresses. `log.ts` masks tokens.
- Protected video is blank in screenshots; ask the user to check the picture.
- `ares-install` and `ares-launch` fail on this TV ("Unable to exec"), and `luna-send` can hang over SSH; use the scripts, which work around both.
- The Telekom protocol is ported from [plugin.video.simplego](https://github.com/lmipsum/plugin.video.simplego), so the project is GPL-3.0-or-later. Look there first when Telekom changes something.
