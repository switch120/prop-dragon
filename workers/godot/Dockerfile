FROM debian:trixie-slim AS download
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl unzip \
    && rm -rf /var/lib/apt/lists/*

# Published by godotengine/godot-builds in 4.7-stable/SHA512-SUMS.txt.
ARG TARGETARCH
RUN set -eu; \
    case "$TARGETARCH" in \
      arm64) arch=arm64; sha=8ff111327573eb8a91bbf9d1915e467687788d766402b3cdd4bf3da5f1254fc35df18e5e0a406410f3fd8645b13a4b3cac7288ec36f3733b4b0f04dc71d9cd4a ;; \
      amd64) arch=x86_64; sha=b639ca9c1ddea39bb3df89bd5283a51ca6047467abe6b25e9436566f2b2082ede633025073989ecf39c7d5d3c2493d80ea13e3af6dd5e261bbf89e462d6d2214 ;; \
      *) echo "Unsupported target: $TARGETARCH" >&2; exit 1 ;; \
    esac; \
    binary="Godot_v4.7-stable_linux.$arch"; \
    curl --fail --location --silent --show-error --retry 3 --max-time 180 \
        "https://github.com/godotengine/godot-builds/releases/download/4.7-stable/$binary.zip" -o godot.zip; \
    echo "$sha  godot.zip" | sha512sum --check; \
    unzip -p godot.zip "$binary" > /godot; \
    chmod 0755 /godot; rm godot.zip

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
        libgl1 libgl1-mesa-dri libxcursor1 libxi6 libxinerama1 libxrandr2 \
        libxkbcommon-x11-0 libxrender1 libfontconfig1 libdbus-1-3 xauth xvfb \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o 65532 -g 65532 /output
COPY --from=download /godot /usr/local/bin/godot
ENV HOME=/tmp LIBGL_ALWAYS_SOFTWARE=1 LP_NUM_THREADS=4
WORKDIR /opt/preview
COPY project.godot render.gd bench.gd lod.gd queue.sh measure.sh ./
USER 65532:65532
ENTRYPOINT ["timeout", "--kill-after=5s", "90s", "xvfb-run", "--auto-servernum", "--server-args=-screen 0 1280x720x24", "godot", "--display-driver", "x11", "--rendering-method", "gl_compatibility", "--rendering-driver", "opengl3", "--audio-driver", "Dummy", "--path", "/opt/preview"]
CMD ["--script", "res://render.gd"]
