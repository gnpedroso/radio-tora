# syntax=docker/dockerfile:1
# Build from the monorepo ROOT:  docker build -f apps/api/Dockerfile .
# Bun version is pinned so an upstream release cannot change the install layout unnoticed.
ARG BUN_VERSION=1.4.5
FROM oven/bun:${BUN_VERSION}-alpine AS deps
WORKDIR /app
COPY package.json bun.lock ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
# --linker hoisted: every dependency goes to /app/node_modules, the only folder copied below.
RUN bun install --frozen-lockfile --production --filter '@radio-tora/api' --linker hoisted \
 && test -d node_modules/hono && test -d node_modules/zod

FROM oven/bun:${BUN_VERSION}-alpine
WORKDIR /app
ENV NODE_ENV=production \
    DATABASE_PATH=/data/radio-tora.sqlite \
    PORT=3000 \
    HOST=0.0.0.0
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY packages/shared ./packages/shared
COPY apps/api/package.json ./apps/api/
COPY apps/api/src ./apps/api/src
RUN mkdir -p /data && chown bun:bun /data
USER bun
VOLUME ["/data"]
EXPOSE 3000
# busybox wget (already in the image): no extra Bun process (~30 MB) every 30 s.
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/health || exit 1
CMD ["bun", "apps/api/src/index.ts"]
