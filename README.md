# tvgo-webos

Unofficial player for Magyar Telekom TV GO on LG TVs (webOS 6 and newer), for your own subscription. Not affiliated with Magyar Telekom.
Playback uses the TV's own Widevine and Telekom's licence server; nothing is recorded or circumvented.

Live TV in up to 1080p, a programme guide, catch-up for the last 7 days, continue watching, search, favourites and your own channel order (kept on your Telekom account), reminders, a parental lock, and a sleep timer. In Hungarian and English, dark or light.

Real channels have only been tried on an OLED55G1 (webOS 6.5). Newer TVs are expected to work, but nobody has tried one yet: see "On another TV" below.

## Install

You need a computer with Node 22, pnpm and LG's [webOS CLI](https://webostv.developer.lge.com/develop/tools/cli-installation). Run `pnpm install` once in this folder.

### TV in Developer Mode

1. Make an account at [LG's developer site](https://webostv.developer.lge.com), install the "Developer Mode" app from the TV's own store, and log in there.
2. Turn on Dev Mode Status and Key Server in that app. The TV restarts.
3. On the computer, run `ares-setup-device` and add the TV with its IP address, port 9922 and user `prisoner`. Then run `ares-novacom --device <name> --getkey` and type the passphrase that the TV shows.
4. Run `DEVICE=<name> bash scripts/tv.sh install`, then open TV GO Player on the TV.

LG ends a Developer Mode session after a while, and then the TV removes the app together with its login. The Developer Mode app shows the time left: press Extend there now and then.

Do not install LG's Developer Mode app on a rooted TV, because it can break the root.

### Rooted TV

Run `TV=<ip> KEY=<ssh key> bash scripts/tv.sh install`. The app itself does not use root.

### First start

The TV shows an address to open on your phone or computer, where you log in to Telekom. Updating the app keeps the login. Removing the app deletes it, but the TV stays in your account's list of devices: log out in Settings first to free its place.

## Using it

- **While watching:** OK shows the buttons and the time bar, up or down opens the menu, the channel buttons and numbers change channel, 0 goes to the previous one. Left and right wind when you are behind live.
- **In the channel list:** right goes to Favourite and Move.
- **In the guide:** OK on a programme shows what you can do with it: watch, start over, or be reminded. Reminders only work while the app is open.
- **Parental lock:** set a PIN in Telekom's own app or website first, then choose the age in Settings.

## On another TV

Settings, Check page shows the TV's versions, DRM support and the last errors, without anything private. If channels do not play, a photo of it helps to find out why. It opens from the login screen too.

## Development

`pnpm check` runs the tests, and `CLAUDE.md` describes the code and the other commands.

## Licence

The provider protocol and `service/certs` come from
[plugin.video.simplego](https://github.com/lmipsum/plugin.video.simplego) (GPL-3.0-or-later, (C) 2026 lmipsum),
so this project is GPL-3.0-or-later too. It includes Shaka Player (Apache-2.0), SolidJS and qrcode-generator (MIT).
