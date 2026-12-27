# TVGO-WebOS

Watch Magyar Telekom TV GO on your LG TV, with your own subscription.

![The channel list, with what is on now](docs/channels.jpg)

- Live TV in up to 1080p, and the last 7 days to watch again
- Programme guide, search, reminders and followed series
- Favourites with your own numbers, which you can drag into order with the Magic Remote
- Subtitles, and the audio and subtitle language you prefer on every channel
- Skips advertising in recordings
- Parental lock and sleep timer
- Your own look: dark, black or light, in any colour
- Settings that you can save to a file and put back
- Hungarian and English

For TVs with webOS 6 or newer (2021 and later). Real channels have only been tried on an OLED55G1 so far; newer TVs should work.

This is an unofficial app, not made by Magyar Telekom. It plays channels with the TV's own copy protection and records nothing.

[More images](#more-images)

## Install

1. Download the `.ipk` file from the [latest release](https://github.com/markgyoni/tvgo-webos/releases/latest).
2. On the TV, install LG's **Developer Mode** app from the store, log in with a free [LG developer account](https://webostv.developer.lge.com), and turn on **Dev Mode Status** and **Key Server**. Skip this step on a rooted TV: that app can break the root.
3. On your computer, open [webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop), add the TV, and install the file.
4. Open TVGO-WebOS on the TV and choose **Log in**. Telekom's own login page opens on the TV; type your login and password there. You can also log in on your phone: scan the code on the screen and follow the steps.

LG's Developer Mode runs out after a while, and the TV then removes the app. Open the Developer Mode app now and then and press **Extend**, and keep a file of your settings (see below).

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
- **Keep your settings:** Settings, Account, Export or import shows a code to scan. Your phone then downloads the settings as a file, or sends one back to the TV. The file holds what you have set on this TV: the look, playback, parental lock age, hidden channels and followed series. It never holds your login, nor what is on your Telekom account, such as favourites.
- **Something does not play?** Settings, About, Check page shows the TV's versions and the last errors, and nothing private.

## More images

The channels and programmes in these images are made up.

| | |
| --- | --- |
| ![Watching](docs/watching.jpg)<br>Watching | ![Programme guide](docs/guide.jpg)<br>Programme guide |
| ![Putting favourites in order](docs/favourites.jpg)<br>Putting favourites in order | ![Watching a programme again](docs/recording.jpg)<br>Watching a programme again |
| ![About a programme](docs/programme.jpg)<br>About a programme | ![Going on where you left off](docs/continue.jpg)<br>Going on where you left off |
| ![Followed series](docs/series.jpg)<br>Followed series | ![Search](docs/search.jpg)<br>Search |
| ![Your own colour](docs/colours.jpg)<br>Your own colour | ![Light background](docs/light.jpg)<br>Light background |
| ![Exporting and importing settings](docs/export.jpg)<br>Exporting and importing settings | ![Logging in](docs/login.jpg)<br>Logging in |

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

The pictures on the TV in the images, cropped: [Caminandes: Llamigos](https://commons.wikimedia.org/wiki/File:Blender_Foundation_-_Caminandes_-_Episode_3_-_Llamigos_-_Koro_and_Oti_share_more_food_to_eat_at_night.png) by the Blender Foundation and [a match in Sosnowiec](https://commons.wikimedia.org/wiki/File:Mecz_pi%C5%82karski_Wis%C5%82a_Krak%C3%B3w_-_Zag%C5%82%C4%99bie_Sosnwoiec,_28_pa%C5%BAdziernika_2022,_Po%C5%BCegnanie_Stadionu_Ludowego,_KP.jpg) by Krzysztof Popławski (both [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)); [aurora](https://commons.wikimedia.org/wiki/File:ISS-44_Night_Earth_Observation_of_an_Aurora_Australis.jpg) and [Japan at night](https://commons.wikimedia.org/wiki/File:ISS-44_Night_Earth_observation_of_Japan.jpg) by NASA (public domain).
