FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
COPY packages/ ./packages/
COPY services/exams-api/ ./services/exams-api/

RUN npm ci --workspace=packages/contracts --workspace=packages/service-core --workspace=services/exams-api
RUN npm run --workspace=packages/contracts build
RUN npm run --workspace=packages/service-core build
RUN npm run --workspace=services/exams-api build

FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV EXAMS_API_PORT=3007

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/ ./packages/
COPY --from=builder /app/services/exams-api/dist ./services/exams-api/dist
COPY --from=builder /app/services/exams-api/package.json ./services/exams-api/package.json

EXPOSE 3007

CMD ["node", "services/exams-api/dist/index.js"]
