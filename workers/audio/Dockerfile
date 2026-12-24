FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/audio
COPY library.py test_library.py ./
USER 65532:65532
RUN --network=none python3 -B -m unittest -v test_library
COPY chime.py /chime.py
WORKDIR /output
ENTRYPOINT ["sh", "-ec", "python3 -B /chime.py && exec python3 -B /opt/audio/library.py"]
