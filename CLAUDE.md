# CLAUDE.md

TVGO-WebOS: unofficial Magyar Telekom TV GO player for LG TVs, used with the owner's own subscription. SolidJS 1.9 and TypeScript, built with Vite; the TV-side service is plain Node.

## Working here

- Always commit and push when a change is finished and its checks pass, without being asked. Work on `main`. A new release only when asked.
- Run `pnpm check` before every commit, and the parts of `pnpm test:browsers` that the change touches. Try what can be seen or felt on the TV.
- Tests on the TV use the owner's real account: favourites, channel order and watch positions. Note them first and put them back.
- Texts go in `app/src/i18n.ts`, in Hungarian and English; a test fails otherwise.

## Commands

- `pnpm check`: types, unit tests, build, webOS 6 compatibility, and the service's tests on every TV's Node version.
- `pnpm test:browsers`: uses the built app in the Chromium of each webOS version. Windows only, so GitHub doesn't run it; needs port 47810 free. `node scripts/browsers.js 79 --only=dragging` runs one version and one part (`watching`, `pointer`, `dragging`, `extras`, `own`, `recovery`, `settings`, `login`). Screenshots go to `dist/shots/`. `recovery` sometimes fails with "Telekom reported an error": run it again. `--simulator` uses LG's webOS 26 Simulator from `~/.cache/tvgo-webos/simulator-26`, without playback.
- `pnpm dev:service` with `pnpm dev`: the app in a computer's browser against a stand-in for Telekom. `node dist/test/fake.cjs --login` starts logged out.
- `node scripts/pictures.js [name…]`: takes the README's images into `docs/`, after `pnpm build`. The channels are made up in `service/test/demo.ts` (`fake.cjs --demo`), and stills from `assets/demo` stand in for the video. Take them again when the look changes.
- `node scripts/nodes.js --guest`: the real Telekom calls that need no login.
- `pnpm package`: the `.ipk` in `dist/`; needs the webOS CLI (`ares-package`). `pnpm icons`: redraws the icons and start screen from `assets/icon.svg`.

On the rooted TV, over SSH (`TV=` and `KEY=` override the defaults):

- `bash scripts/tv.sh install|launch|close|log`: `install` builds first and keeps the login. `DEVICE=<ares name>` is for a Developer Mode TV, which nobody has tried yet.
- `node scripts/shot.js out.png [keys…] [--eval code]`: presses keys, then takes a screenshot. Protected video is blank in it, so ask the user to check the picture.
- `node scripts/switch.js`: times each step of a channel change. `smooth.js`: how fast the lists answer. `zap.js`: memory over many changes. `soak.js [minutes]`: reports every interruption. Their first lines explain the options.

## Releasing

Semantic versioning. `package.json` holds the only version number; TVs only take `x.y.z`.

1. Describe the version in `CHANGELOG.md` under `## x.y.z (date)`. The release's notes come from there.
2. Run `pnpm check` and all of `pnpm test:browsers`, and try it on the TV.
3. Change `version` in `package.json`, commit, then `git tag vx.y.z && git push origin main vx.y.z`.

`.github/workflows/release.yml` then checks it, packs the `.ipk` and publishes the GitHub release. `check.yml` runs `pnpm check` on every push.

## Constraints

- One `.ipk` for webOS 6 to 26 (Chromium 79 to 132, Node 8.12 to 20). Check for features, not versions. The build converts newer syntax but not newer functions: no `replaceAll`, `.at()`, flex `gap`, or in the service `.finally()` and global `URL`. `scripts/compat.js` checks this.
- Must work in LG's normal Developer Mode, without root. Only the scripts use root.
- The reference TV is an OLED55G1 (webOS 6.5.3), the only one where real channels have been tried. It is rooted: never install LG's Developer Mode app on it, which can break the root.
- `ares-install` and `ares-launch` fail on that TV, and `luna-send` can hang over SSH; the scripts work around both.
- Never log or commit tokens, `state.json` or full login addresses. `log.ts` masks tokens.
- Refresh tokens work once: renew one at a time and save the new one at once.
- An unclosed stream session counts against the account's limit: always end it with a final beacon.
- `player.telekomtvgo.hu` omits its intermediate certificate; `service/certs/` supplies it. Never turn off TLS verification.
- The Telekom protocol is ported from [plugin.video.simplego](https://github.com/lmipsum/plugin.video.simplego), so the project is GPL-3.0-or-later. Look there first when Telekom changes something.

## Architecture

### The parts

- `app/src/`: the interface. `state.ts` holds what is on screen and handles the remote, `watch.ts` starts channels and goes on after trouble (rules in `recover.ts`), `player.ts` wraps Shaka Player, `nav.ts` moves the focus (`data-nav` items, `data-group` containers, `useLayer` per screen), `Rows.tsx` draws only the visible part of long lists, `settings.ts` is what the TV remembers (see Settings).
- `service/src/`: the webOS service. `main.ts` runs while the app stays subscribed to `start`; `engine.ts` serves the app on `127.0.0.1:47810`; `proxy.ts` passes media through, with `no-store`. The other files are mostly Telekom's protocol.
- `shared/api.ts`: what the two say to each other. The service names errors with a code; the app turns it into a text.
- `service/test/fakeTelekom.ts`: the stand-in for Telekom in all tests.
- `scripts/build.js` builds into `dist/`. The app is one plain script, because TVs refuse module scripts from local files. Icons get a hash in their names; the home screen may still show an old one until the TV restarts.

### Channels

- `channels()` is what is shown, by Telekom's numbers; `twins.ts` hides channels that also exist in HD. `allChannels()` is the whole subscription in the account's order. Look an id up with `findChannel`.
- The account's order is only used for the favourites, whose own numbers are their places in it (`numberOf`). Telekom sets favourites by channel number, the order by id. A new favourite goes last (`shared/order.ts`). `reorder` in the service reads the order again first, and changes wait for each other.
- `lineup.ts` says what is in a category and what comes next. `category` is the one looked at, `round()` the one that the channel buttons and typed numbers go by. `choose` (the channel list) sets it; `tune` (everything else) goes back to all channels when the channel is not in it.
- `moving.ts`: while a favourite is moved, rows are only shifted with `transform`. Put elsewhere in the page they lose transition and focus, and a changed `top` repaints the shadow, 100 ms a step on the G1.
- Hidden channels and followed series are only on the TV. `away(id)` tells whether a channel or its HD twin is hidden.

### Playing

- A start: close open sessions, register the device, `roll` (returns the manifest), licence through `/api/license`, then beacons until stopped. Starts and stops wait for each other.
- For speed `player.start` does this at once: `api.ahead` guesses the manifest's address, and the licence request carries the start's `turn`, so it can travel next to `/api/play`. After a start `player.prepare` looks up the likely next channels: their manifest and first pieces, never a session or licence. The G1 plays one video at a time, so a hidden second one is not possible.
- `keys.ts` does the protection instead of Shaka, with one Widevine module for the app's life; `manifest.ts` hides the protection from Shaka. Closing a session whose key is still played breaks the picture.
- Subtitles: Telekom calls the track `subtitle`, which Shaka leaves out, so `simple` in `manifest.ts` renames it. On RTL each one is a transparent PNG as large as the screen, so Shaka draws them into `.captions`, not into the video element.
- Languages: `languages.ts` says which track the settings `audioWish` and `subtitleWish` mean. English counts `mul` and `qaa` to `qtz` as English, because RTL marks a film's own sound only as `mul`. What the viewer picks by hand stays until another channel.
- A change of audio: `arrival` in `player.ts` waits for the new track's piece for now, and `flush` seeks to the same place, or the TV would play the seconds of old sound in its decoder first. The picture stands still for about a second.
- 1080p: the service rewrites the manifest's device class (`askFullHd`). Such a stream ends after six hours, so `watch.ts` opens it again before that. If refused, the 720p one plays.
- A finished programme is rolled as `VOD_STREAMING` and counts from zero; one still on is the live stream with an earlier `start`. `player.ts` turns both into times of the broadcast.
- Telekom answers 200 to watch positions from the first five minutes or so, but keeps nothing.
- Parental lock: Telekom only checks the PIN; the app keeps to the age. Everything that plays goes through `attempt` in `watch.ts`, which asks `lock.ts`.
- Advertising, only in recordings: `repeats.ts` finds scene cuts from the frames' sizes, and what is shown more than once. `breaks.ts` compares the hours around, keeps the cuts for a week and opens no session. `ads.ts` asks and skips.

### Settings

- A new setting: `remembered(…, name)` in `settings.ts`, or `keep` for a list, with a check of its values. That also puts it in the exported file. Leave the name out for what belongs to one TV or is on the Telekom account.
- The card while watching (`Card` in `Controls.tsx`, and the banner) takes its bottom margin and padding from `--card-bottom` and `--card-padding`; `AdjustCard.tsx` sets them over the real card. What stands on the card, like the list of audio tracks, counts from them too.
- When the form of a saved value changes, raise `FORMAT` in `shared/settingsFile.ts` and add a step: it converts both the TV's settings and older files.
- Import (`Transfer.tsx`): the phone's file goes through `transfer.ts` to the app, which checks all of it, says what changes, and asks for the PIN if the parental lock would change.

### Opening and the screen

- `main.ts` makes a random key at each start and gives it to the app in the answer to `start`; every address of the service begins with it. The stand-in and the tests have none.
- Node needs about two seconds to start on the TV. `index.html` asks for the service before `app.js` is read, and every call in `api.ts` waits for it. The last channel starts from remembered lists; everything else waits for the first picture.
- `homePage.ts` opens port 47913 on the home network only while the login or the export screen shows; everything there needs the six-digit code, and ten wrong ones lock it. Login with a phone (`loginPage.ts`): the user pastes back the final address, which holds the refresh token.
- Login on the TV: `Login.tsx` leaves the app for Telekom's own page, which Telekom has in a TV layout. webOS runs `userScript.ts` (`webOSUserScripts/userScript.js` in the package) in every page the app opens. There it handles Back, up and down; it must never read what is typed. On the last page, `robots.txt`, it gives the address to the service (`finish-login`, which works once after `begin-login`) and goes back to the first page of the history, the app. Telekom only returns to its own site, so a phone can't do this without copying, and it has no code login in Hungary.
- The service stops only when no page is subscribed any more (`pages` in `main.ts`): on the way back the app's new page is there before the old one is gone.
- `guide.ts` keeps Telekom's 3-hour blocks on the TV, and uses old ones when Telekom can't be reached.
- About two minutes after the last key the TV's screen saver covers everything but a full-screen picture, so `watchForQuiet` closes the menu after 90 seconds.
- The search field is read-only until OK, because focus alone opens the TV's keyboard.

## Not tried yet

- A whole login on the TV with a real password, and whether Telekom asks for the password again after a logout.
- Any TV but the G1 with real channels, and an install in Developer Mode.
- The PIN with Telekom (the account had none) and a changed encryption key.
- Whether `qnh`, RTL's third audio track, really is the described one: a guess from its code.
- Whether the found advertising breaks begin and end in the right place, and how dragging feels with the remote in the hand: the owner has to tell.
