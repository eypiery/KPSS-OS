# content-api image (W6-D, WAVE6_EXECUTION_BRIEF §4 W6-D; C26 fix).
#
# The service is compiled by `npm run content:build` (tsc -p services/content-api/tsconfig.json). That tsconfig sets
# `rootDir: "../.."`, so the emit layout is fixed: dist/services/content-api/src/** (the service) and
# dist/packages/<pkg>/src/** (every workspace source the service's `paths` pull in). The emitted JS keeps its bare
# `@kpss/*` imports; at runtime they resolve through the workspace links in node_modules to /app/packages/<pkg>, which in
# this image holds the COMPILED sources plus a package.json whose `.ts` entry points are rewritten to `.js` (Node 20
# cannot load the `.ts` the repository's package.json files point at, and the runner has no tsx).
#
# The baked generation g0 (services/content-api/generations) is copied next to dist and named explicitly by
# CONTENT_GENERATIONS_DIR, so the image never relies on the emitted dist/ depth.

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

# Runtime workspace packages: compiled sources + package.json with every "./src/*.ts" entry point rewritten to ".js".
RUN <<'EOF'
set -eu
for pkg in contracts service-core study-content; do
  mkdir -p "/app/runtime/packages/$pkg"
  if [ -d "/app/services/content-api/dist/packages/$pkg/src" ]; then
    cp -R "/app/services/content-api/dist/packages/$pkg/src" "/app/runtime/packages/$pkg/src"
  fi
  node -e '
    const fs = require("node:fs");
    const [from, to] = process.argv.slice(1);
    const rewrite = (v, key) =>
      typeof v === "string" ? v.replace(/\.ts$/, key === "types" ? ".d.ts" : ".js")
      : Array.isArray(v) ? v.map((x) => rewrite(x, key))
      : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rewrite(x, k)]))
      : v;
    const pkg = JSON.parse(fs.readFileSync(from, "utf8"));
    for (const field of ["main", "types", "exports"]) if (field in pkg) pkg[field] = rewrite(pkg[field], field);
    fs.writeFileSync(to, JSON.stringify(pkg, null, 2) + "\n");
  ' "/app/packages/$pkg/package.json" "/app/runtime/packages/$pkg/package.json"
done
EOF

FROM node:20-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV CONTENT_API_PORT=3004
ENV CONTENT_GENERATIONS_DIR=/app/services/content-api/generations

# Production dependencies of the content-api workspace only (its workspace links point at /app/packages/<pkg>).
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/runtime/packages ./packages
COPY --from=builder /app/services/content-api/package*.json ./services/content-api/
RUN npm ci --omit=dev --workspace services/content-api

COPY --from=builder /app/services/content-api/dist ./services/content-api/dist
COPY --from=builder /app/services/content-api/generations ./services/content-api/generations

EXPOSE 3004

CMD ["node", "services/content-api/dist/services/content-api/src/index.js"]
