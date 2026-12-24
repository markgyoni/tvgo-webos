# tvgo-webos

Unofficial player for Magyar Telekom TV GO on LG TVs (webOS 6 and newer), for your own subscription. Not affiliated with Magyar Telekom.
Playback uses the TV's own Widevine and Telekom's licence server; nothing is recorded or circumvented.

It is in development: live channels work, and `ROADMAP.md` lists what comes next. Real channels have only been tried on an OLED55G1 (webOS 6.5).

## Install

You need Node 22, pnpm and LG's [webOS CLI](https://webostv.developer.lge.com/develop/tools/cli-installation).

- **TV in Developer Mode** (not tried yet): add the TV with `ares-setup-device`, then `pnpm install` and `DEVICE=<its name> bash scripts/tv.sh install`.
- **Rooted TV:** `pnpm install`, then `TV=<ip> KEY=<ssh key> bash scripts/tv.sh install`.

On the first start the TV shows an address to open on your phone or computer, where you log in. Updating the app keeps the login; removing the app deletes it.

## Development

`pnpm check` runs the tests, and `CLAUDE.md` describes the code and the other commands.

## Licence

The provider protocol and `service/certs` come from
[plugin.video.simplego](https://github.com/lmipsum/plugin.video.simplego) (GPL-3.0-or-later, (C) 2026 lmipsum),
so this project is GPL-3.0-or-later too. It includes Shaka Player (Apache-2.0), SolidJS and qrcode-generator (MIT).
