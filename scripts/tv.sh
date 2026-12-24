#!/bin/bash
# Installs and controls the app on a TV: bash scripts/tv.sh install | launch | close | log
#   Rooted TV:       over SSH as root. Override with TV=<ip> and KEY=<ssh key>.
#   Developer Mode:  DEVICE=<name> uses LG's tools; add the TV first with ares-setup-device.
set -e
cd "$(dirname "$0")/.."
APP=dev.markgyoni.tvgo
LOG=/media/developer/apps/usr/palm/services/$APP.service/log.txt
TV=${TV:-192.168.1.84}; KEY=${KEY:-$HOME/.ssh/lgtv.key}

run() { timeout 60 ssh "$@" 2> >(grep -v '^\*\*' >&2); }
root() { run -n -i "$KEY" -o BatchMode=yes -o ConnectTimeout=8 "root@$TV" "$@"; }
# luna-send can hang over SSH, so it gets three seconds.
luna() { root "luna-send -n 1 '$1' '$2' > /tmp/l.txt 2>&1 < /dev/null & P=\$!; sleep 3; kill \$P 2>/dev/null; cat /tmp/l.txt; rm /tmp/l.txt"; }

package() {
  node scripts/build.js
  rm -f dist/*.ipk
  # The app is already minified; LG's own minifier may not know its syntax.
  ares-package --no-minify dist/app dist/service -o dist | head -1
}

install_root() {
  run -i "$KEY" -o BatchMode=yes -o ConnectTimeout=8 "root@$TV" 'mkdir -p /media/developer/temp && cat > /media/developer/temp/tvgo.ipk' < "$1"
  root 'luna-send -i luna://com.webos.appInstallService/dev/install "{\"id\":\"'$APP'\",\"ipkUrl\":\"/media/developer/temp/tvgo.ipk\",\"subscribe\":true}" > /tmp/tvgo-install.txt 2>&1 < /dev/null & P=$!
    n=0; while [ $n -lt 40 ]; do sleep 1; n=$((n+1)); grep -qiE "\"state\" *: *\"(installed|install failed)|errorText|returnValue\" *: *false" /tmp/tvgo-install.txt && break; done
    kill $P; grep -qE "\"state\" *: *\"installed\"" /tmp/tvgo-install.txt && echo installed || { tail -c 500 /tmp/tvgo-install.txt; echo; R=1; }
    rm -f /media/developer/temp/tvgo.ipk /tmp/tvgo-install.txt; exit ${R:-0}'
}

case "$1 ${DEVICE:+dev}" in
  "install ") package; install_root dist/*.ipk ;;
  "launch ") luna luna://com.webos.applicationManager/launch "{\"id\":\"$APP\"}" ;;
  "close ") luna luna://com.webos.applicationManager/closeByAppId "{\"id\":\"$APP\"}" ;;
  "log ") root "tail -n 60 $LOG; netstat -ltn | grep -E ':(47810|47913) '" ;;
  "install dev") package; ares-install -d "$DEVICE" dist/*.ipk ;;
  "launch dev") ares-launch -d "$DEVICE" "$APP" ;;
  "close dev") ares-launch -d "$DEVICE" --close "$APP" ;;
  "log dev") ares-shell -d "$DEVICE" -r "tail -n 60 $LOG" ;;
  *) sed -n '2,4s/^# *//p' "$0"; exit 1 ;;
esac
