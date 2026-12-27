#!/bin/sh
# Run in an offline Linux browser image. Only selected inputs enter the VM.
set -eu
umask 077
cd "$(dirname "$0")/.."
root=$(pwd)
image=mcr.microsoft.com/playwright:v1.57.0-noble
mkdir -p .local/beta-runs
run=$(mktemp -d "$root/.local/beta-runs/linux-XXXXXX")
echo "Linux evidence $run"
mkdir -p "$run"/src/preview "$run"/src/dist/pilot "$run"/src/dist/preview "$run"/src/shared "$run"/src/infra/community "$run"/src/infra/starter "$run"/out
cp preview/beta-plans*.cjs preview/sign-in.smoke.cjs preview/foundations.smoke.cjs preview/picker.smoke.cjs "$run"/src/preview/
cp infra/starter/billing.cjs "$run"/src/infra/starter/
cp infra/community/allowance.cjs "$run"/src/infra/community/
cp shared/memberships.json "$run"/src/shared/
cp "${PD_BETA_HTML:-dist/pilot/index.html}" "$run"/src/dist/pilot/index.html
cp "${PD_OFFLINE_HTML:-dist/preview/index.html}" "$run"/src/dist/preview/index.html
deps=$root/.local/beta-linux-deps/node_modules
test -f "$deps/playwright/package.json" && test -f "$root/node_modules/three/package.json" || { echo 'Install the test dependencies first.'; exit 1; }
docker image inspect "$image" --format '{{.Id}} {{.Architecture}}' > "$run/out/image.txt"
docker run --rm --network=none --shm-size=512m \
  -v "$run/src:/work:ro" -v "$deps:/deps:ro" -v "$root/node_modules/three:/libjs/three:ro" -v "$run/out:/results" \
  -e NODE_PATH=/deps:/libjs -w /work "$image" sh -ec '
    umask 077
    sha256sum dist/*/index.html
    node -e "console.log(process.platform,process.arch,require(\"playwright/package.json\").version)"
    failed=0
    for engine in chromium firefox webkit; do
      test "$engine" = chromium && suites="beta-plans sign-in foundations picker picker-sustained" || suites=beta-plans
      for testname in $suites; do
        tag="$engine-$testname"
        mkdir "/results/$tag"
        if PD_DRAG=${testname#picker-} PD_BROWSER=$engine SHOTS="/results/$tag" timeout 180 node "preview/${testname%-sustained}.smoke.cjs" >"/results/$tag.log" 2>&1; then
          echo "PASS $tag"
        else
          echo "FAIL $tag"
          failed=1
        fi
      done
    done
    exit "$failed"
  ' > "$run/out/results.txt" || { cat "$run/out/results.txt"; exit 1; }
cat "$run/out/results.txt"
