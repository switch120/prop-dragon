FROM node:22.22.3-alpine AS dependencies
WORKDIR /work
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
FROM dependencies AS builder
ENV NG_CLI_ANALYTICS=false NG_BUILD_MAX_WORKERS=3
COPY api api
COPY tests tests
COPY ui/findings.ts ui/dsp.ts ui/audio-tools.ts ui/preview.ts ui/model-preview.ts ui/model-review.ts ui/performance-motion.ts ui/perform-export.ts ui/takes.ts ui/metrics-simulator.ts ui/
RUN npm test
COPY angular.json ./
COPY ui ui
RUN npm run build:web && npm prune --omit=dev --offline --no-audit --no-fund

FROM node:22.22.3-alpine AS app
WORKDIR /srv/app
ENV NODE_ENV=production
COPY --from=builder /work/node_modules ./node_modules
COPY --from=builder /work/dist ./dist
COPY workers/godot/lod.gd ./lod.gd
RUN mkdir /exchange && chown node:node /exchange
USER node
EXPOSE 8080
CMD ["node","dist/api/main.js"]
