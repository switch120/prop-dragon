#!/bin/sh
set -eu
umask 077

measure() {
  # GNU timeout puts the import, Xvfb and Godot in its own process group.
  # The API removes the exchange directory on cancellation or expiry.
  scratch=$(mktemp -d) || return 1
  TMPDIR="$scratch" timeout --kill-after=5s 300s sh /opt/preview/measure.sh "$1" "$2" >/tmp/measure.log 2>&1 &
  monitor=$!
  while kill -0 "$monitor" 2>/dev/null; do
    sleep 0.2
    if [ ! -f "$1/started" ]; then
      kill -TERM "-$monitor" 2>/dev/null || true
      sleep 0.2
      # A child can ignore TERM even after the monitor has exited.
      kill -KILL "-$monitor" 2>/dev/null || true
      break
    fi
  done
  status=0
  wait "$monitor" || status=$?
  rm -rf "$scratch"
  return "$status"
}

touch /tmp/bench-ready
while :; do
  for marker in /jobs/lod-*/ready; do
    [ -f "$marker" ] || continue
    dir=${marker%/ready}
    [ "$(realpath "$dir")" = "$dir" ] || continue
    echo "$dir" | grep -Eq '^/jobs/lod-[a-f0-9-]{36}$' || continue
    mv "$marker" "$dir/started" || continue
    bias=$(cat "$dir/started") || continue
    if echo "$bias" | grep -Eq '^[0-9]+([.][0-9]+)?$' && measure "$dir" "$bias"; then
      [ -f "$dir/started" ] || continue
      cp /tmp/result.json "$dir/partial" && mv "$dir/partial" "$dir/result.json" || true
    elif [ -f "$dir/started" ]; then
      touch "$dir/failed" || true
    fi
  done
  sleep 1
done
