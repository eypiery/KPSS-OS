# Multi-stage Dockerfile for KPSS-OS Game API Service

# Stage 1: Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy root workspace and package files
COPY package.json package-lock.json* ./
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/service-core/package.json ./packages/service-core/
COPY services/game-api/package.json ./services/game-api/

# Copy tsconfig files
COPY tsconfig.json ./
COPY packages/contracts/tsconfig.json ./packages/contracts/
COPY packages/service-core/tsconfig.json ./packages/service-core/
COPY services/game-api/tsconfig.json ./services/game-api/

# Copy source files
COPY packages/contracts/src ./packages/contracts/src
COPY packages/service-core/src ./packages/service-core/
COPY services/game-api/src ./services/game-api/

# Build contracts, service-core, and game-api
WORKDIR /app/packages/contracts
RUN npx tsc

WORKDIR /app/packages/service-core
RUN npx tsc

WORKDIR /app/services/game-api
RUN npx tsc

# Stage 2: Production runtime stage
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV GAME_API_PORT=3001

# Run as non-root user
USER node

# Copy built artifacts
COPY --chown=node:node --from=builder /app/packages/contracts /app/packages/contracts
COPY --chown=node:node --from=builder /app/packages/service-core /app/packages/service-core
COPY --chown=node:node --from=builder /app/services/game-api /app/services/game-api

WORKDIR /app/services/game-api

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://localhost:3001/health/live || exit 1

CMD ["node", "dist/index.js"]
