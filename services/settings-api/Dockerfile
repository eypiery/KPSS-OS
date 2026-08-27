FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
COPY packages/ ./packages/
COPY services/settings-api/ ./services/settings-api/

RUN npm ci --workspace=packages/contracts --workspace=packages/service-core --workspace=services/settings-api
RUN npm run --workspace=packages/contracts build
RUN npm run --workspace=packages/service-core build
RUN npm run --workspace=services/settings-api build

FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV SETTINGS_API_PORT=3008

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/ ./packages/
COPY --from=builder /app/services/settings-api/dist ./services/settings-api/dist
COPY --from=builder /app/services/settings-api/package.json ./services/settings-api/package.json

EXPOSE 3008

CMD ["node", "services/settings-api/dist/index.js"]
