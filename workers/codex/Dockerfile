FROM node:22.22.3-alpine
RUN npm install --global --no-audit --no-fund @openai/codex@0.180.0 && codex --version \
    && mkdir -p /auth /exchange && chown node:node /auth /exchange
ENV CODEX_HOME=/auth HOME=/tmp
COPY worker.cjs /opt/worker.cjs
WORKDIR /tmp
USER node
CMD ["node","/opt/worker.cjs"]
