# tvgo-webos

Unofficial demo player for Magyar Telekom TV GO on LG TVs, for your own subscription. Not affiliated with Magyar Telekom.
Playback uses the TV's own Widevine and Telekom's licence server; nothing is recorded or circumvented.

- `app/`: the TV interface (Shaka Player, Apache-2.0; qrcode-generator, MIT)
- `service/core.js`: login, channels, stream sessions, licence and media proxy, on 127.0.0.1:47810
- `scripts/install.sh`: package and install on a rooted TV (reinstalling removes the login)
- `scripts/tv.sh launch|log|close`, `scripts/shot.js`: control and debugging

The provider protocol and `service/certs` come from
[plugin.video.simplego](https://github.com/lmipsum/plugin.video.simplego) (GPL-3.0-or-later, (C) 2026 lmipsum),
so this project is GPL-3.0-or-later too.
