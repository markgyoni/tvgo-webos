# TVGO-WebOS

Watch Magyar Telekom TV GO on your LG TV, with your own subscription.

![Putting favourites in order](docs/screenshot.png)

- Live TV in up to 1080p, and the last 7 days to watch again
- Programme guide, search, reminders and followed series
- Favourites with your own numbers, which you can drag into order with the Magic Remote
- Skips advertising in recordings
- Parental lock and sleep timer
- Hungarian and English

For TVs with webOS 6 or newer (2021 and later). Real channels have only been tried on an OLED55G1 so far; newer TVs should work.

This is an unofficial app, not made by Magyar Telekom. It plays channels with the TV's own copy protection and records nothing.

## Install

1. Download the `.ipk` file from the [latest release](https://github.com/markgyoni/tvgo-webos/releases/latest).
2. On the TV, install LG's **Developer Mode** app from the store, log in with a free [LG developer account](https://webostv.developer.lge.com), and turn on **Dev Mode Status** and **Key Server**. Skip this step on a rooted TV: that app can break the root.
3. On your computer, open [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop), add the TV, and install the file.
4. Open TVGO-WebOS on the TV and follow the steps on the screen to log in with your phone or computer.

LG's Developer Mode runs out after a while, and the TV then removes the app. Open the Developer Mode app now and then and press **Extend**.

To update, install the newer file the same way. You stay logged in.

## Use

| Button | While watching |
| --- | --- |
| OK | Buttons and time bar |
| Up, down | Menu |
| Channel up, down | Next channel in the category you chose the channel in |
| Numbers | That channel; 0 for the previous one |
| Left, right | Wind, when you are behind live |

- **Favourites:** press right on a channel in the list to add it. They are numbered 1, 2, 3… and marked with a star. To move one, hold OK on it and drag, or click the dots at its end and click again at its new place. Their order is saved on your Telekom account, so it also changes in Telekom's own app.
- **Parental lock:** set a PIN in Telekom's app or website first, then choose the age in Settings.
- **Something does not play?** Settings, About, Check page shows the TV's versions and the last errors, and nothing private.

## Build it yourself

You need Node 22, pnpm and LG's [webOS CLI](https://www.npmjs.com/package/@webos-tools/cli).

```
pnpm install
pnpm check      # tests
pnpm package    # makes the .ipk in dist/
```

[CLAUDE.md](CLAUDE.md) describes the code, and [CHANGELOG.md](CHANGELOG.md) what changed.

## Licence

GPL-3.0-or-later. The way of talking to Telekom and `service/certs` come from [plugin.video.simplego](https://github.com/lmipsum/plugin.video.simplego) (GPL-3.0-or-later, © 2026 lmipsum). Includes Shaka Player (Apache-2.0), SolidJS and qrcode-generator (MIT).
