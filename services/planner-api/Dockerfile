FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
COPY packages/ ./packages/
COPY services/planner-api/ ./services/planner-api/

RUN npm ci --workspace=packages/contracts --workspace=packages/service-core --workspace=packages/planner-program --workspace=services/planner-api
RUN npm run --workspace=packages/contracts build
RUN npm run --workspace=packages/service-core build
RUN npm run --workspace=packages/planner-program build
RUN npm run --workspace=services/planner-api build

FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PLANNER_API_PORT=3009

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/ ./packages/
COPY --from=builder /app/services/planner-api/dist ./services/planner-api/dist
COPY --from=builder /app/services/planner-api/package.json ./services/planner-api/package.json

EXPOSE 3009

CMD ["node", "services/planner-api/dist/index.js"]
