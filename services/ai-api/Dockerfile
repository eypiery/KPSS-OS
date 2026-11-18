# Multi-stage Dockerfile for KPSS-OS AI API Service

# Stage 1: Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy root workspace and package files
COPY package.json package-lock.json* ./
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/service-core/package.json ./packages/service-core/
COPY packages/curriculum/package.json ./packages/curriculum/
COPY services/ai-api/package.json ./services/ai-api/

# Copy tsconfig files
COPY tsconfig.json ./
COPY packages/contracts/tsconfig.json ./packages/contracts/
COPY packages/service-core/tsconfig.json ./packages/service-core/
COPY packages/curriculum/tsconfig.json ./packages/curriculum/
COPY services/ai-api/tsconfig.json ./services/ai-api/

# Copy source files
COPY packages/contracts/src ./packages/contracts/src
COPY packages/service-core/src ./packages/service-core/
# W10-A1 — the coach context builder resolves topic/subject names from @kpss/curriculum (as Core does).
COPY packages/curriculum/src ./packages/curriculum/src
COPY services/ai-api/src ./services/ai-api/

# Build contracts, service-core, curriculum, and ai-api
WORKDIR /app/packages/contracts
RUN npx tsc

WORKDIR /app/packages/service-core
RUN npx tsc

WORKDIR /app/packages/curriculum
RUN npx tsc

WORKDIR /app/services/ai-api
RUN npx tsc

# Stage 2: Production runtime stage
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV AI_API_PORT=3002

# Run as non-root user
USER node

# Copy built artifacts
COPY --chown=node:node --from=builder /app/packages/contracts /app/packages/contracts
COPY --chown=node:node --from=builder /app/packages/service-core /app/packages/service-core
COPY --chown=node:node --from=builder /app/packages/curriculum /app/packages/curriculum
COPY --chown=node:node --from=builder /app/services/ai-api /app/services/ai-api

WORKDIR /app/services/ai-api

EXPOSE 3002

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://localhost:3002/health/live || exit 1

CMD ["node", "dist/index.js"]
