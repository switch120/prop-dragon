#!/bin/sh
set -eu
umask 077
touch /tmp/bench-ready
while :; do
  for marker in /jobs/lod-*/ready; do
    [ -f "$marker" ] || continue
    dir=${marker%/ready}
    [ "$(realpath "$dir")" = "$dir" ] || continue
    echo "$dir" | grep -Eq '^/jobs/lod-[a-f0-9-]{36}$' || continue
    mv "$marker" "$dir/started" || continue
    bias=$(cat "$dir/started")
    if echo "$bias" | grep -Eq '^[0-9]+([.][0-9]+)?$' &&
       timeout --kill-after=5s 300s sh /opt/preview/measure.sh "$dir" "$bias" >/tmp/measure.log 2>&1; then
      cp /tmp/result.json "$dir/partial" && mv "$dir/partial" "$dir/result.json" || true
    else
      touch "$dir/failed" || true
    fi
  done
  sleep 1
done
