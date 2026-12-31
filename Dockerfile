FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PLAYWRIGHT_BROWSERS_PATH=/ms-playwright KADR_CLOUD=1
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && \
    npx playwright install --with-deps --only-shell chromium && \
    rm -rf /var/lib/apt/lists/* && npm cache clean --force
COPY server.js watch.js hepega.js ./
COPY web ./web
USER node
CMD ["node", "server.js"]
