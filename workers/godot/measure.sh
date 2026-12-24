#!/bin/sh
set -eu
umask 077
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cd "$stage"
cp /opt/preview/project.godot /opt/preview/bench.gd /opt/preview/lod.gd .
for i in 0 1 2 3; do
  test -f "$1/mesh$i.glb" && test ! -L "$1/mesh$i.glb" || exit 1
  cp "$1/mesh$i.glb" .
done
rm -f /tmp/result.json
godot --headless --path . --import
xvfb-run -a -s "-screen 0 1280x720x24" godot --path . --display-driver x11 --rendering-method gl_compatibility --rendering-driver opengl3 --audio-driver Dummy --disable-vsync --script res://bench.gd -- "$2"
test -s /tmp/result.json
