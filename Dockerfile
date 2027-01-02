FROM debian:bookworm-slim AS extension
RUN apt-get update && apt-get install -y --no-install-recommends zip
WORKDIR /extension
COPY extension/ ./
RUN zip -q /kadr-heauc.zip manifest.json kadr.js worker.js heauc.js

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production KADR_CLOUD=1
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY web/oink-source.js ./web/
RUN node web/oink-source.js
COPY server.js movie-search.js watch.js hepega.js heauc-api.js scores.js club-store.js ./
COPY web ./web
COPY --from=extension /kadr-heauc.zip ./web/kadr-heauc.zip
USER node
CMD ["node", "server.js"]
