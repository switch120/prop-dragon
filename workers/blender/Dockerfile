# Build with --platform linux/amd64. Blender's macOS ARM package is not a Linux binary.
FROM debian:trixie-slim
ARG TARGETARCH
RUN test "$TARGETARCH" = amd64 && apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl xz-utils libgl1 libegl1 libx11-6 libxfixes3 libxi6 libxrender1 \
    libxkbcommon0 libxext6 libxrandr2 libxxf86vm1 libsm6 libgomp1 libdbus-1-3 \
    libfontconfig1 libasound2t64 libpulse0 && rm -rf /var/lib/apt/lists/*
# https://download.blender.org/release/Blender5.2/blender-5.2.6.sha256
# Some CI runners get HTTP 403 from the primary host. Both downloads must
# pass the same pinned checksum before extraction.
RUN archive=release/Blender5.2/blender-5.2.6-linux-x64.tar.xz && \
    (curl -fLSs --retry 3 "https://download.blender.org/$archive" -o /tmp/blender.tar.xz || \
     curl -fLSs --retry 3 "https://mirrors.ocf.berkeley.edu/blender/$archive" -o /tmp/blender.tar.xz) && \
    echo 'cb46b4a3f2cb033e4a1813d024ca5b184bd8738194e5aca8e6d313cd8a4cde4e  /tmp/blender.tar.xz' | sha256sum -c - && \
    mkdir /opt/blender && tar -xJf /tmp/blender.tar.xz --strip-components=1 -C /opt/blender && \
    rm /tmp/blender.tar.xz && /opt/blender/blender --version
ENV HOME=/tmp OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=1
COPY verify.py /opt/verify.py
COPY copper.py queue.py editing.py /opt/
RUN install -d -o 65532 -g 65532 /output
WORKDIR /tmp
USER 65532:65532
ENTRYPOINT ["timeout", "--kill-after=5s", "180s", "/opt/blender/blender", "--background", "--factory-startup", "--disable-autoexec", "-noaudio", "-t", "2", "--python-exit-code", "1", "--python", "/opt/verify.py"]
