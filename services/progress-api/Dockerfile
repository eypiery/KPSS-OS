FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/service-core/package.json ./packages/service-core/
COPY packages/study-content/package.json ./packages/study-content/
COPY services/progress-api/package.json ./services/progress-api/

RUN npm ci --workspace=packages/contracts --workspace=packages/service-core --workspace=packages/study-content --workspace=services/progress-api

COPY tsconfig.json ./
COPY packages/contracts ./packages/contracts
COPY packages/service-core ./packages/service-core
COPY packages/study-content ./packages/study-content
COPY services/progress-api ./services/progress-api

RUN npm run --workspace=packages/contracts build || true
RUN npm run --workspace=packages/service-core build || true
RUN npm run --workspace=packages/study-content build || true
RUN npm run --workspace=services/progress-api build

FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PROGRESS_API_PORT=3005

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/contracts ./packages/contracts
COPY --from=builder /app/packages/service-core ./packages/service-core
COPY --from=builder /app/packages/study-content ./packages/study-content
COPY --from=builder /app/services/progress-api/dist ./services/progress-api/dist
COPY --from=builder /app/services/progress-api/package.json ./services/progress-api/

EXPOSE 3005

CMD ["node", "services/progress-api/dist/index.js"]
