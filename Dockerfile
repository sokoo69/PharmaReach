# syntax=docker/dockerfile:1
# One image, three uses: the web app (default command), the background worker and the migrations
# (see docker-compose.yml).

FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# Prisma's migration engine needs OpenSSL.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS build
# `npm ci` also generates the Prisma client, so it needs the schema.
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci
COPY . .
# The build loads the database module but does not connect. Real values come at run time.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm run build \
  && npm prune --omit=dev \
  && rm -rf .next/cache

FROM base AS runner
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/package.json /app/next.config.ts /app/prisma.config.ts /app/tsconfig.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/src ./src
COPY --from=build --chown=node:node /app/.next ./.next
# Uploaded photos and finished exports: mount a volume here.
RUN mkdir -p .data/uploads && chown -R node:node .data
USER node
EXPOSE 3000
CMD ["node_modules/.bin/next", "start"]
