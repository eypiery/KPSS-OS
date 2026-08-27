FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
COPY packages/ ./packages/
COPY services/notes-api/ ./services/notes-api/

RUN npm ci --workspace=packages/contracts --workspace=packages/service-core --workspace=services/notes-api
RUN npm run --workspace=packages/contracts build
RUN npm run --workspace=packages/service-core build
RUN npm run --workspace=services/notes-api build

FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NOTES_API_PORT=3007

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/ ./packages/
COPY --from=builder /app/services/notes-api/dist ./services/notes-api/dist
COPY --from=builder /app/services/notes-api/package.json ./services/notes-api/package.json

EXPOSE 3007

CMD ["node", "services/notes-api/dist/index.js"]
