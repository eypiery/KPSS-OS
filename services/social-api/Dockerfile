# Multi-stage Dockerfile for KPSS-OS Social API Service

# Stage 1: Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy root workspace and package files
COPY package.json package-lock.json* ./
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/service-core/package.json ./packages/service-core/
COPY services/social-api/package.json ./services/social-api/

# Copy tsconfig files
COPY tsconfig.json ./
COPY packages/contracts/tsconfig.json ./packages/contracts/
COPY packages/service-core/tsconfig.json ./packages/service-core/
COPY services/social-api/tsconfig.json ./services/social-api/

# Copy source files
COPY packages/contracts/src ./packages/contracts/src
COPY packages/service-core/src ./packages/service-core/
COPY services/social-api/src ./services/social-api/

# Build contracts, service-core, and social-api
WORKDIR /app/packages/contracts
RUN npx tsc

WORKDIR /app/packages/service-core
RUN npx tsc

WORKDIR /app/services/social-api
RUN npx tsc

# Stage 2: Production runtime stage
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV SOCIAL_API_PORT=3003

# Run as non-root user
USER node

# Copy built artifacts
COPY --chown=node:node --from=builder /app/packages/contracts /app/packages/contracts
COPY --chown=node:node --from=builder /app/packages/service-core /app/packages/service-core
COPY --chown=node:node --from=builder /app/services/social-api /app/services/social-api

WORKDIR /app/services/social-api

EXPOSE 3003

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://localhost:3003/health/live || exit 1

CMD ["node", "dist/index.js"]
