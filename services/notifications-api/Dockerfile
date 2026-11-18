# Multi-stage Dockerfile for the KPSS-OS Notifications API service (W11-N).
# The image serves /health/live, /health/ready and /v1/meta only. The delivery worker is a separate process
# (`npm run worker`), off by default (NOTIFICATIONS_DELIVERY_WORKER_ENABLED unset), and no compose service starts it.

# Stage 1: build
FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/service-core/package.json ./packages/service-core/
COPY services/notifications-api/package.json ./services/notifications-api/
RUN npm ci --workspace=packages/contracts --workspace=packages/service-core --workspace=services/notifications-api

COPY tsconfig.json ./
COPY packages/contracts/tsconfig.json ./packages/contracts/
COPY packages/service-core/tsconfig.json ./packages/service-core/
COPY services/notifications-api/tsconfig.json ./services/notifications-api/

COPY packages/contracts/src ./packages/contracts/src
COPY packages/service-core/src ./packages/service-core/src
COPY services/notifications-api/src ./services/notifications-api/src

WORKDIR /app/packages/contracts
RUN npx tsc

WORKDIR /app/packages/service-core
RUN npx tsc

WORKDIR /app/services/notifications-api
RUN npx tsc

# Stage 2: runtime
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NOTIFICATIONS_API_PORT=3011

USER node

COPY --chown=node:node --from=builder /app/node_modules /app/node_modules
COPY --chown=node:node --from=builder /app/packages/contracts /app/packages/contracts
COPY --chown=node:node --from=builder /app/packages/service-core /app/packages/service-core
COPY --chown=node:node --from=builder /app/services/notifications-api /app/services/notifications-api

WORKDIR /app/services/notifications-api

EXPOSE 3011

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://localhost:3011/health/live || exit 1

CMD ["node", "dist/index.js"]
