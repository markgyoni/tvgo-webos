#!/bin/bash
# bash scripts/tv.sh launch | log | close
TV=${TV:-192.168.1.84}; KEY=${KEY:-$HOME/.ssh/lgtv.key}
run() { timeout 30 ssh -n -i "$KEY" -o BatchMode=yes -o ConnectTimeout=8 "root@$TV" "$@" 2> >(grep -v '^\*\*' >&2); }
luna() { run "luna-send -n 1 '$1' '$2' > /tmp/l.txt 2>&1 < /dev/null & P=\$!; sleep 3; kill \$P 2>/dev/null; cat /tmp/l.txt; rm /tmp/l.txt"; }
case "$1" in
  launch) luna luna://com.webos.applicationManager/launch '{"id":"dev.markgyoni.tvgo"}' ;;
  close) luna luna://com.webos.applicationManager/closeByAppId '{"id":"dev.markgyoni.tvgo"}' ;;
  log) run 'tail -n 60 /media/developer/apps/usr/palm/services/dev.markgyoni.tvgo.service/log.txt; netstat -ltn | grep -E ":(47810|47913) "' ;;
esac
