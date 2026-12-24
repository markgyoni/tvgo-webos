#!/bin/bash
# Packages the app and installs it on a rooted TV over SSH: bash scripts/install.sh [ip] [key]
set -e
cd "$(dirname "$0")/.."
TV=${1:-192.168.1.84}; KEY=${2:-$HOME/.ssh/lgtv.key}
run() { ssh -i "$KEY" -o BatchMode=yes -o ConnectTimeout=8 "root@$TV" "$@" 2> >(grep -v '^\*\*' >&2); }
ares-package app service -o dist 2>/dev/null | head -1
run 'mkdir -p /media/developer/temp && cat > /media/developer/temp/tvgo.ipk' < dist/dev.markgyoni.tvgo_*_all.ipk
run 'luna-send -i luna://com.webos.appInstallService/dev/install "{\"id\":\"dev.markgyoni.tvgo\",\"ipkUrl\":\"/media/developer/temp/tvgo.ipk\",\"subscribe\":true}" > /tmp/tvgo-install.txt 2>&1 & P=$!
  n=0; while [ $n -lt 40 ]; do sleep 1; n=$((n+1)); grep -qiE "\"state\" *: *\"(installed|install failed)|errorText|returnValue\" *: *false" /tmp/tvgo-install.txt && break; done
  kill $P; tail -c 500 /tmp/tvgo-install.txt; echo; rm -f /media/developer/temp/tvgo.ipk /tmp/tvgo-install.txt'
