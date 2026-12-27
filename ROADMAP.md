# tvgo-webos roadmap

A full TV app for your Telekom channels, for LG TVs from webOS 6 (2021, like your G1) to webOS 26 (2026). The demo already proves login, licences and channel changes (about 1.4–1.9 s). Stages are ticked off here as they're finished.

## Supported TVs
[Browser](https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine) and [service](https://webostv.developer.lge.com/develop/guides/js-service-basics) versions, from LG:
- webOS 6 (2021): Chromium 79, Node 8.12
- webOS 22: Chromium 87, Node 12.21
- webOS 23: Chromium 94, Node 12.22
- webOS 24: Chromium 108, Node 16.19
- webOS 25: Chromium 120, Node 16.20
- webOS 26: Chromium 132, Node 20.12

One `.ipk` covers all of them, built for the oldest. Code checks for a feature, never for a webOS version. webOS 5 and older are out: older browsers, and nothing here has been tried on them.

## Works without root
- **Normal Developer Mode is the main target.** Root is optional and unlocks nothing extra. No feature may use root, Homebrew Channel or a system file outside the app's own folder.
- **The demo already fits:** on your TV its service runs as an ordinary app user, not root. Only my install and log scripts use root.
- **Install:** the same `.ipk` through webOS Dev Manager or LG's `ares-install`. The scripts will support both kinds of TV.
- **LG's limit:** a Developer Mode session [runs out unless you press Extend](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app), and the TV then removes the app and probably its login. The README will explain how to extend it.
- **Can't be tested on your TV:** LG's Developer Mode app [shouldn't be installed on a rooted TV](https://github.com/RootMyTV/RootMyTV.github.io), so I won't. Every stage instead checks that the app runs as an ordinary user and touches only its own folder.

## Testing without the other TVs
- **webOS 6:** everything, on your real TV.
- **webOS 22–26, interface:** LG's free [Simulator](https://webostv.developer.lge.com/develop/tools/simulator-introduction) for each version, on this PC. It runs the same screens, themes, languages and key presses.
- **Every version, interface, automatic:** `pnpm test:browsers` uses the built app in the Chromium of each webOS version (79 to 132). It is LG's engine without LG's own parts, so it adds to the Simulators rather than replacing them.
- **webOS 22–26, service:** the engine's tests run on this PC in Node 8, 12, 16 and 20.
- **What can't be tested:** the Simulator has no DRM, so real channels won't play there. I'll use sample data and an unprotected test stream instead.
- **Encouraging sign:** AnyoneTv uses the same design (local service, Shaka, Widevine) and reports working on an LG C3 with webOS 26. That is a different provider, so Telekom's licences on newer TVs stay **unproven** until someone tries one.
- **Built-in check page:** shows the TV's versions, DRM support and the last errors, without tokens. Anyone with a newer TV can send a photo of it.

## What LG's platform requires
- Modern code must be converted for Chromium 79 and Node 8, and newer CSS such as flex `gap` avoided. A build check fails if anything too new slips in.
- Back on the first screen must [go to LG's Home on webOS 23–25](https://webostv.developer.lge.com/distribute/app-self-checklist).
- Every screen must work with [both the pointer and the arrow keys](https://webostv.developer.lge.com/develop/guides/magic-remote). Back needs [its own handling](https://webostv.developer.lge.com/develop/guides/back-button).
- LG's [minimum sizes](https://webostv.developer.lge.com/develop/guides/design-principles) are 20 px text and 75 px buttons. I'll aim for 28 px text, for sofa distance.

## Stack
- **Interface: SolidJS 1.9 + TypeScript.** It updates only what changed on screen, which suits a TV. A trial build for Chromium 79 came to 12 KB. Solid 2 is out, but the stable Vite plugin only supports version 1.
- **Build: Vite 8** for the app and **esbuild** for the service, both converting to what webOS 6 supports. The app ships as one plain script, because TVs load it from local files.
- **Playback: Shaka Player 5.3.8** (from npm, bundled), the version already working on your TV.
- **Service: the demo's `core.js`**, split into TypeScript modules: login, channels, guide, playback, licence, proxy.
- **Remote navigation: a small module of our own.** The library I looked at, Norigin, is mainly for React, and our screens are lists and grids.
- **Styling: plain CSS with variables**, which makes the themes simple. **Tests: Vitest**, plus scripts that drive the real TV.
- **Rejected:** Enact (LG's own, but React-based and heavier), Lightning/Blits (draws everything on a canvas, more work for text-heavy screens like the guide), plain JS (hard to maintain at this size).

## Design
- **Logo:** a TV outline with a play triangle, coral to amber. No Telekom branding. SVG source, exported as 80 px and 130 px icons and a 1920×1080 splash screen.
- **Themes:** dark (default) and light, switched instantly in Settings and remembered. Controls over video stay dark in both, so they remain readable.
- **Languages:** Hungarian and English, switched instantly without a restart. First start follows the TV's language. A test fails if any text lacks a translation. Programme titles and descriptions stay as Telekom sends them.

## Stages
Each stage ends with an install on your TV, a run on the Simulators, passing tests and a commit.

**Stage 0: Foundation** (nearly done)
- [x] Set up the stack, tests, themes, both languages and remote navigation.
- [x] Keep the login when the app is updated. Tried on the G1: an update leaves `state.json` alone; only removing the app deletes it.
- [x] Set up the tests for every Node version.
- [ ] Make the install, log and launch scripts work over Developer Mode as well as root. Written (`DEVICE=<name>`), but not tried on a Developer Mode TV.
- [x] Open the app in LG's Simulator: menus, settings, both themes and languages, and login work in webOS 26. Playing Shaka's test stream crashes the Simulator itself.
- [ ] The same in the webOS 22 to 25 Simulators, which aren't downloaded. Their Chromium versions pass `pnpm test:browsers`.
- *Done when:* the new app does everything the demo does, in both themes and languages, and the interface opens on every Simulator.

**Stage 1: Solid player** (built; being tested)
- [x] Info bar, audio and subtitle choice, last channel, sleep timer, clear error messages. The sleep timer closes the app: an app can't turn the TV off without root.
- [x] Automatic recovery after a network drop. Tried on the G1 by blocking its internet for 24 and 45 seconds.
- [x] Standby, by the owner on 0.9.0. The protection was rewritten since (see stage 7), so it needs another look.
- [ ] A changed encryption key: written, not yet seen on the TV.
- [x] Two hours without stopping: done in stage 7.
- *Done when:* it recovers from a pulled network connection and plays for 2 hours without stopping.

**Stage 2: 1080p** (done on the G1, 2026-12-24)
- [x] Ask for Telekom's Full HD stream, falling back to 720p if refused. The best quality is always used; there is no setting for it.
- All nine channels tried play in 1080p without dropped frames. They start in 2.5 to 3.5 s, about a second slower than in 720p.
- All 172 channels' manifests were read on 2026-12-24: none goes above 1080p (H.264). Should a larger picture come, it is most likely HEVC, and the player then prefers that; not tried, for want of such a channel.
- *Done when:* 1080p plays, or we know why it can't and 720p is unaffected.

**Stage 3: Channels** (done on the G1, 2026-12-24)
- [x] Now and next with progress, favourites and channel order synced with your account, categories, radio.
- [x] Live preview: the channel you watch goes on in a corner while you browse. It doesn't switch to the channel in focus, because each start takes 2 to 3 seconds and a stream session.
- [x] Favourites and order compared with Telekom's own app, by the owner.
- *Done when:* the full list scrolls smoothly and favourites match Telekom's own app.

**Stage 4: Programme guide** (done on the G1, 2026-12-24)
- [x] Grid from 7 days back to 7 days ahead, programme details, one day back or on, jump to now. Only visible rows are drawn; data is cached on the TV.
- Opens in 0.2 to 0.65 s, and answers a key in 30 to 65 ms (`node scripts/smooth.js`).
- *Done when:* it opens in under 1 second from cache.

**Stage 5: Catch-up** (built, 2026-12-24)
- [x] Pause, rewind, start from the beginning, watch the last 7 days where Telekom allows it, continue watching. All tried on the G1, in 1080p.
- [x] Positions are saved on the account, read back and removed. Telekom keeps none from the first five minutes or so.
- [x] A position seen in Telekom's own app, and the reverse, by the owner.
- *Done when:* a position saved here appears in Telekom's app, and the reverse.

**Stage 6: Search, reminders and settings** (built, 2026-12-24)
- [x] Guide search, reminders while the app is open, parental lock with your Telekom PIN, subtitle size, device list, logout.
- [x] Search tried with Telekom on the G1, and the device list read.
- [x] The TV's own keyboard, and logging out, by the owner.
- [ ] The PIN with Telekom: the account still has none (looked up on 2026-12-24), so the lock has only run against the stand-in.
- [x] Channels that are there twice are shown once, in HD (a setting), and search leaves out what the HD channel has too.
- [ ] Subtitle size on a real channel: on 2026-12-24 none of the 172 channels' live streams had separate subtitles.
- *Done when:* every setting survives a restart and locked programmes ask for the PIN everywhere.

**Extras asked for by the owner** (built, 2026-12-24)
- [x] Hide a channel: the button is next to "Move" in the channel list. Hidden ones are kept on the TV only, under "Hidden", and still open by their number.
- [x] Follow a series, from the channel list or a programme's card. The "Series" screen shows what is on, what comes within a day, and what can be watched.
- [x] Skip advertising in recordings (programmes that are over): with OK, or by itself (a setting). Live TV is left alone.
  - The first way, looking for still pictures, was too inconsistent and is gone. Now what is shown more than once counts as advertising: scene cuts are read from the frames' sizes and compared with the hours around on the same channel (`service/src/repeats.ts`).
  - Tried on 15 recordings: 5 or 6 breaks of 3 to 11 minutes in films, none on M1 and Duna World, and none on Cartoon Network, which cuts too often to tell. More hours to compare with find more: the first breaks come after about 20 s on the G1, and get better for a minute.
  - [ ] Whether the breaks begin and end in the right place, by the owner: the picture is blank in screenshots.
- [x] The channel buttons go round in the category that the channel was chosen in, and favourites have their own numbers, marked with a star (2026-12-27). "All" is sorted by Telekom's numbers, no longer by the account's order. The starting category is a setting.
- [x] Favourites can be dragged with the Magic Remote, and hover while they are moved (2026-12-27).
  - [ ] The feel of it with the remote in the hand, by the owner.
- [x] Settings in six parts, three backgrounds (dark, black, light), three colours (magenta, orange, blue) and one of your own, and how long the channel's name shows. The app's logo, its name and a clock are in the menu.
- [x] A logo of its own: a TV that winks with a play sign, as the front one of webOS's leaning cards, in Telekom magenta (also the app's first colour now). The first drawing, a TV with antennas, was too close to Bilibili and TiVo. `assets/icon.svg` is the only place to change it, then `pnpm icons`.

**Stage 7: Release 1.0** (0.1.0 released on 2026-12-27; before that the app called itself 0.9.0)
- [x] Releases by GitHub Actions: a version tag makes the `.ipk` (see `CLAUDE.md`).
- [x] 100 fast channel changes on the G1: none failed, and the app's memory stayed at 10 MB.
- [x] Full pass with the pointer only and with arrows only, in the Chromium of every webOS version.
- [x] Check page.
- [x] README with install steps for Developer Mode first, then for rooted TVs.
- [x] Speed on the G1, 2026-12-24 (middle values):
  - Channel change, key to moving picture: 1.9 s before, 1.3 s now (`node scripts/switch.js 12 5 3`). About 0.8 s of the rest is the TV's own decoder starting.
  - Opening the app: picture after 5.9 s before, 4.5 s now; the channel's name after 4.8 s before, 0.8 s now. About 2 s is the TV starting Node.
  - Channel list opens in 0.21 s before, 0.14 s now (`node scripts/smooth.js`).
  - Tried and left out, because they gained nothing: fetching the first picture piece early, starting at the beginning of a piece.
  - The next channel playing hidden is not possible on the G1: it plays one video at a time. Loading a second protected one, even at 396p and without sound, pauses the first, and going back and forth takes about a second.
- [x] Two hours of playing without interruption: `node scripts/soak.js 120`. Accepted by the owner after 68 minutes, when the TV was turned off for the night: no interruption, no lag, no dropped frame, memory steady.
- [ ] An evening of use, then 1.0.0 as the final `.ipk`.
- *Done when:* all of it passes and you've used it for an evening.

## Risks
- **Newer TVs** could refuse Telekom's streams or block the phone login page, which has only run on your TV. I'd call webOS 22–26 "expected to work", not "tested".
- **1080p** works on the G1, but Telekom could refuse it on other TVs; the app then plays 720p.
- **Telekom can change its service** and break the app. All Telekom code stays in the service, so fixes stay small.
- **Synced features change your real account:** favourites, channel order and watch positions. While testing I'll restore anything I change.

## Not in 1.0
- Cloud recordings, film rental and purchases, webOS 5 and older, non-LG TVs, LG store release.

## What I need from you
- The TV on during testing; playback will be interrupted. I expect 3–5 hours in total, including the 2-hour test.
- A check of picture, sound and remote feel after stages 1, 2, 5 and 7, because protected video is black in my screenshots.
- Each stage is committed and pushed to the private GitHub repo.
