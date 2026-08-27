# ==========================================
# KPSS-OS Standalone Analytics Service Dockerfile
# Multi-stage isolated container build
# ==========================================

FROM node:22-alpine AS builder

WORKDIR /app

COPY package*.json ./
COPY tsconfig*.json ./
COPY packages/contracts/package*.json ./packages/contracts/
COPY packages/service-core/package*.json ./packages/service-core/
COPY services/analytics-api/package*.json ./services/analytics-api/

RUN npm ci

COPY packages/contracts ./packages/contracts
COPY packages/service-core ./packages/service-core
COPY services/analytics-api ./services/analytics-api

RUN npm run -w @kpss/contracts build || true
RUN npm run -w @kpss/service-core build || true
RUN npm run analytics:build

FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV ANALYTICS_API_PORT=3006

COPY package*.json ./
COPY packages/contracts/package*.json ./packages/contracts/
COPY packages/service-core/package*.json ./packages/service-core/
COPY services/analytics-api/package*.json ./services/analytics-api/

RUN npm ci --omit=dev

COPY --from=builder /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=builder /app/packages/service-core/dist ./packages/service-core/dist
COPY --from=builder /app/services/analytics-api/dist ./services/analytics-api/dist

EXPOSE 3006

CMD ["node", "services/analytics-api/dist/index.js"]
