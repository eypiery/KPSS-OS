FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
COPY packages/contracts/package*.json ./packages/contracts/
COPY packages/service-core/package*.json ./packages/service-core/
COPY packages/study-content/package*.json ./packages/study-content/
COPY services/content-api/package*.json ./services/content-api/

RUN npm ci

COPY packages/contracts/ ./packages/contracts/
COPY packages/service-core/ ./packages/service-core/
COPY packages/study-content/ ./packages/study-content/
COPY services/content-api/ ./services/content-api/

RUN npm run content:build

FROM node:20-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV CONTENT_API_PORT=3004

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/packages/contracts ./packages/contracts
COPY --from=builder /app/packages/service-core ./packages/service-core
COPY --from=builder /app/packages/study-content ./packages/study-content
COPY --from=builder /app/services/content-api/package*.json ./services/content-api/
COPY --from=builder /app/services/content-api/dist ./services/content-api/dist

RUN npm ci --omit=dev

EXPOSE 3004

CMD ["node", "services/content-api/dist/index.js"]
