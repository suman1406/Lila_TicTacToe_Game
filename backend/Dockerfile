FROM node:20-bookworm-slim AS builder

WORKDIR /app/backend

RUN apt-get update \
  && apt-get install -y --no-install-recommends git \
  && rm -rf /var/lib/apt/lists/*

COPY backend/package.json backend/package-lock.json backend/babel.config.json backend/rollup.config.js backend/tsconfig.json ./
RUN npm ci

COPY backend/src ./src
RUN npm run build

FROM heroiclabs/nakama:3.22.0

COPY backend/local.yml /nakama/data/local.yml
COPY backend/entrypoint.sh /entrypoint.sh
COPY --from=builder /app/backend/build /nakama/data/modules/build

RUN chmod +x /entrypoint.sh

EXPOSE 7349 7350 7351

ENTRYPOINT ["/entrypoint.sh"]
