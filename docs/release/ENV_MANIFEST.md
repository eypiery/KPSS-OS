# KPSS-OS — Environment Variable Manifest

> **Status:** Authoritative inventory across non-test `src/**`, `services/*/src/**`, `packages/*/src/**`, `services/spring-platform/**/src/main/resources/application*.yml`, `services/realtime-game/**/*.go`, `docker-compose.{services,final}.yml`, and `.github/workflows/*.yml`.
> **Rule (zero secrets in repo):** Never store production or live credential values in this manifest or anywhere in Git. Production values for every secret/URL are entered outside the repository by the Owner (`OA-9`).

---

## 1. Core BFF & Client (`src/**`, non-test)

| Variable | Consumer | Required | Local Source | Production Source | Secret |
|---|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `src/lib/env.ts`, `src/lib/supabase/{admin,middleware,server}.ts` | Yes | `.env.local` / Final stub URL | `OA-9` (Supabase prod) | No |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `src/lib/env.ts`, `src/lib/supabase/{middleware,server}.ts` | Yes | `.env.local` / `local-dev-only-*` | `OA-9` (Supabase anon key) | No (public allowlist) |
| `NEXT_PUBLIC_SITE_URL` | `src/lib/env.ts`, `src/lib/auth/oauth.ts` | Opt | `.env.local` / `http://127.0.0.1:43100` | `OA-6` / `OA-9` | No |
| `NEXT_PUBLIC_MAPTILER_API_KEY` | `src/features/cog01/_lib/map-styles.ts` | Opt | Empty in Final stack (`D-FP-9`) | `OA-9` (MapTiler) | No (public allowlist) |
| `SITE_URL` | `src/lib/auth/oauth.ts` (fallback for `NEXT_PUBLIC_SITE_URL`) | Opt | Request origin in non-prod | `OA-6` / `OA-9` | No |
| `SUPABASE_SERVICE_ROLE` | `src/lib/env.ts`, `src/lib/supabase/admin.ts` | Yes | `.env.local` / `local-dev-only-*` | `OA-9` | **Yes** |
| `DATABASE_URL` | `src/lib/env.ts`, `src/db/{migrate,pg-client}.ts`, `src/db/seed/**` | Yes | `.env.local` / `core-db` | `OA-7` / `OA-9` | **Yes** |
| `DATABASE_READ_URL` | `src/lib/env.ts`, `src/db/pg-client.ts` | Opt | Unset (falls back to `DATABASE_URL`) | `OA-7` / `OA-9` | **Yes** |
| `CRON_SECRET` | `src/lib/env.ts`, `src/app/api/cron/nightly/route.ts` | Yes | `.env.local` / `local-dev-only-*` | `OA-9` | **Yes** |
| `OWNER_USER_ID` | `src/lib/env.ts`, `src/db/seed/{index,program}.ts`, `src/app/api/cron/nightly/route.ts` | Yes | Seeded UUID (`OA-12` audit before public launch) | `OA-9` / `OA-12` | No |
| `CAUSAL_HIGHWATER_SECRET` | `src/lib/causal-highwater.ts` | Opt (Prod rec.) | Local placeholder when `NODE_ENV !== production` | `OA-9` (>= 32 chars) | **Yes** |
| `LEARNER_HOME_COMPARE` | `src/lib/learner-home/flags.ts` | Opt | `.env.example` / `on` in `development` | `OA-9` | No |
| `LEARNER_HOME_TILES` | `src/lib/learner-home/flags.ts` | Opt | Unset (W4-S default: all 9 tiles) | `OA-9` | No |
| `MIGRATION_ROUTING_STATES` | `src/lib/migration/config.ts` | Opt | Unset (`LEGACY_AUTHORITY` default) | `OA-4` / `OA-9` | No |
| `MIGRATION_KILL_SWITCH` | `src/lib/migration/config.ts` | Opt | Unset (disengaged default) | `OA-4` / `OA-9` | No |
| `SELECTED_PREPARATION_ADAPTER` | `src/lib/preparation/selected-preparation.ts` | Opt | `off` default; `on` in Final stack | `OA-4` / `OA-9` | No |
| `SPRING_PLATFORM_BASE_URL` | `src/lib/preparation/selected-preparation.ts` | Per flag | `http://127.0.0.1:43102` (`stack-topology.mjs`) | `OA-7` / `OA-9` | No |
| `SPRING_PLATFORM_CORE_SERVICE_SECRET` | `src/lib/preparation/selected-preparation.ts` | Per flag | `local-dev-only-*` (`stack-topology.mjs`) | `OA-9` | **Yes** |
| `AI_PROVIDER` | `src/lib/ai/provider-factory.ts` | Opt | `fake` locally | `OA-9` | No |
| `AI_MODEL` | `src/lib/ai/nvidia-nim-provider.ts` | Opt | Catalog default | `OA-9` | No |
| `AI_MODEL_FAST` | `src/application/ai/models.ts` | Opt | Catalog default (`nvidia/nemotron-3.5-lightning-30b-a3b`) | `OA-9` | No |
| `AI_MODEL_REASONING` | `src/application/ai/models.ts` | Opt | Catalog default (`nvidia/nemotron-3-ultra-550b-a55b`) | `OA-9` | No |
| `AI_MODEL_CRITIC` | `src/application/ai/models.ts` | Opt | Catalog default (`openai/gpt-oss-20b`) | `OA-9` | No |
| `AI_MODEL_VISION` | `src/application/ai/models.ts`, `src/lib/ai/nvidia-vision-provider.ts` | Opt | Catalog default (`meta/muse-glimmer-30b`) | `OA-9` | No |
| `AI_MODEL_EMBEDDING` | `src/application/ai/models.ts`, `src/lib/ai/nvidia-embedding-provider.ts` | Opt | Catalog default (`nvidia/nemotron-3-embed-1b`) | `OA-9` | No |
| `AI_MODEL_SAFETY` | `src/application/ai/models.ts`, `src/lib/ai/nvidia-safety-provider.ts` | Opt | Catalog default (`nvidia/nemotron-3.5-content-safety`) | `OA-9` | No |
| `NVIDIA_NIM_API_KEY` | `src/lib/ai/{nvidia-chat-client,nvidia-embedding-provider,nvidia-nim-provider}.ts` | Per AI mode | Unset with `AI_PROVIDER=fake` | `OA-9` (NIM) | **Yes** |
| `NVIDIA_NIM_BASE_URL` | `src/lib/ai/{nvidia-chat-client,nvidia-embedding-provider,nvidia-nim-provider}.ts` | Opt | NVIDIA NIM default URL | `OA-9` | No |
| `AI_API_BASE_URL` | `src/lib/api-edge/ai-client.ts` | Opt | `http://127.0.0.1:3002` | `OA-7` / `OA-9` | No |
| `AI_SERVICE_SECRET` | `src/lib/api-edge/ai-client.ts` | Per caller | `local-dev-only-*` | `OA-9` | **Yes** |
| `AI_COACH_ORCHESTRATION_IN_AI_API` | `src/lib/api-edge/ai-client.ts` | Opt | `false` default; `1` in Final stack | `OA-9` | No |
| `ANALYTICS_API_BASE_URL` | `src/lib/api-edge/analytics-client.ts` | Opt | `http://127.0.0.1:3006` | `OA-7` / `OA-9` | No |
| `ANALYTICS_SERVICE_SECRET` | `src/lib/api-edge/analytics-client.ts` | Per caller | `local-dev-only-*` | `OA-9` | **Yes** |
| `CONTENT_API_BASE_URL` | `src/lib/api-edge/content-client.ts` | Opt | `http://127.0.0.1:3004` | `OA-7` / `OA-9` | No |
| `CONTENT_SERVICE_SECRET` | `src/lib/api-edge/content-client.ts` | Per caller | `local-dev-only-*` | `OA-9` | **Yes** |
| `EXAMS_API_BASE_URL` | `src/lib/api-edge/exams-client.ts` | Opt | `http://127.0.0.1:3007` | `OA-7` / `OA-9` | No |
| `EXAMS_SERVICE_SECRET` | `src/lib/api-edge/exams-client.ts` | Per caller | `local-dev-only-*` | `OA-9` | **Yes** |
| `GAME_API_BASE_URL` | `src/lib/api-edge/game-client.ts` | Opt | `http://127.0.0.1:3001` | `OA-7` / `OA-9` | No |
| `PLANNER_API_BASE_URL` | `src/lib/api-edge/planner-client.ts` | Opt | `http://127.0.0.1:3009` | `OA-7` / `OA-9` | No |
| `PLANNER_SERVICE_SECRET` | `src/lib/api-edge/planner-client.ts` | Per caller | `local-dev-only-*` | `OA-9` | **Yes** |
| `PROGRESS_API_BASE_URL` | `src/lib/api-edge/progress-client.ts` | Opt | `http://127.0.0.1:3005` | `OA-7` / `OA-9` | No |
| `PROGRESS_SERVICE_SECRET` | `src/lib/api-edge/progress-client.ts` | Per caller | `local-dev-only-*` | `OA-9` | **Yes** |
| `READ_API_BASE_URL` | `src/lib/api-edge/read-api-client.ts` | Opt | `http://127.0.0.1:3010` | `OA-7` / `OA-9` | No |
| `READ_API_SERVICE_SECRET` | `src/lib/api-edge/read-api-client.ts` | Per caller | `local-dev-only-*` | `OA-9` | **Yes** |
| `SETTINGS_API_BASE_URL` | `src/lib/api-edge/settings-client.ts` | Opt | `http://127.0.0.1:3008` | `OA-7` / `OA-9` | No |
| `SETTINGS_SERVICE_SECRET` | `src/lib/api-edge/settings-client.ts` | Per caller | `local-dev-only-*` | `OA-9` | **Yes** |
| `SOCIAL_API_BASE_URL` | `src/lib/api-edge/social-client.ts` | Opt | `http://127.0.0.1:3003` | `OA-7` / `OA-9` | No |
| `NODE_ENV` | Core, Node services, `packages/service-core/src/logging.ts` | Opt | Runtime (`development` / `production` / `test`) | Hosting runtime | No |

---

## 2. Node Services & Shared Packages (`services/*/src/**`, `packages/*/src/**`, non-test)

### 2.1 Shared / Cross-Service Auth, Ports & Relays

| Variable | Consumer | Required | Local Source | Production Source | Secret |
|---|---|---|---|---|---|
| `PORT` | `ai`, `analytics`, `exams`, `game`, `notifications`, `social` (`config.ts`) | Opt | Service-specific `*_API_PORT` or default | `OA-7` | No |
| `SERVICE_NAME` | `analytics-api`, `exams-api` (`src/config.ts`) | Opt | Hardcoded service default | `OA-7` | No |
| `SUPABASE_URL` | `ai`, `analytics`, `exams`, `game`, `social` (`config.ts`), `nightly-backup.yml` | Yes (prod) | Stub URL / compose | `OA-9` | No |
| `SUPABASE_ANON_KEY` | `ai`, `game`, `social` (`config.ts`), `docker-compose.final.yml` | Opt | `local-dev-only-stub-anon-key` | `OA-9` | No |
| `SUPABASE_JWT_SECRET` | `analytics`, `exams`, `progress` (`config.ts`) | Opt (legacy) | Unset when using JWKS | `OA-9` | **Yes** |
| `SUPABASE_EXPECTED_ISSUER` | `packages/service-core/src/auth-verifier.ts`, `docker-compose.final.yml` | Opt | `http://127.0.0.1:43101/auth/v1` in Final stack | `OA-9` | No |
| `JWT_SECRET` | `services/progress-api/src/config.ts` | Opt (legacy) | Unset when using JWKS | `OA-9` | **Yes** |
| `EVENT_BACKBONE_DATABASE_URL` | `analytics`, `exams`, `planner`, `progress` (`relay-config.ts`), `read-api` (`config.ts`) | Per relay/worker | `event-backbone-db` (`stack-topology.mjs`) | `OA-7` / `OA-9` | **Yes** |
| `PLATFORM_EVENT_BACKBONE_DATABASE_URL` | `content-api/materializer`, `game`/`planner`/`progress`/`social` (`platform-relay-config.ts`), `notifications-api/consumer-config.ts` | Per relay/consumer | `platform-backbone-db` (`stack-topology.mjs`) | `OA-7` / `OA-9` | **Yes** |
| `RELAY_PUBLISH_TIMEOUT_MS` | `analytics`, `exams`, `planner`, `progress` (`relay-index.ts`) | Opt | Code default | `OA-7` | No |
| `RELAY_SOURCE_STATEMENT_TIMEOUT_MS` | `analytics`, `exams`, `planner`, `progress` (`relay-config.ts`) | Opt | Code default | `OA-7` | No |
| `RELAY_SOURCE_LOCK_TIMEOUT_MS` | `analytics`, `exams`, `planner`, `progress` (`relay-config.ts`) | Opt | Code default | `OA-7` | No |

### 2.2 Per-Service Configuration & Databases (`services/*/src/**`)

| Variable | Consumer | Required | Local Source | Production Source | Secret |
|---|---|---|---|---|---|
| `AI_API_PORT` | `services/ai-api/src/config.ts` | Opt | `3002` | `OA-7` | No |
| `AI_API_ENV` | `services/ai-api/src/config.ts` | Opt | `development` | `OA-7` | No |
| `AI_DATABASE_URL` | `services/ai-api/src/{config,db/migrate}.ts` | Yes (prod) | `ai-db` (compose) | `OA-7` / `OA-9` | **Yes** |
| `TEST_AI_DATABASE_URL` | `services/ai-api/src/{config,db/migrate}.ts` | Test only | Local/ephemeral PG | N/A | **Yes** |
| `AI_SERVICE_AUTH_CALLERS_JSON` | `services/ai-api/src/config.ts` | Per Stage-1 | `docker-compose.final.yml` | `OA-9` | **Yes** |
| `FAKE_AI_PROVIDER` | `services/ai-api/src/config.ts` | Opt | `1` in Final stack (`false` default) | `false` (`OA-9`) | No |
| `AI_COACH_ORCHESTRATION_ENABLED` | `services/ai-api/src/config.ts` | Opt | `false` default; `true` in Final stack | `OA-4` / `OA-9` | No |
| `AI_CONTEXT_SOURCE` | `services/ai-api/src/config.ts` | Opt | `owner` default; `projection` in Final stack | `OA-4` / `OA-9` | No |
| `AI_RETRIEVAL_ENABLED` | `services/ai-api/src/config.ts` | Opt | `false` default; `true` in Final stack | `OA-9` | No |
| `AI_RETRIEVAL_VECTOR_ENABLED` | `services/ai-api/src/config.ts` | Opt | `false` (refused if `true`: no vector engine) | TBD | No |
| `AI_RETRIEVAL_POLL_MS` | `services/ai-api/src/config.ts` | Opt | `60000` | `OA-7` | No |
| `AI_TOOLS_ENABLED` | `services/ai-api/src/config.ts` | Opt | `false` default; `true` in Final stack | `OA-9` | No |
| `AI_API_PROGRESS_BASE_URL` | `services/ai-api/src/config.ts` | Per flag | `http://progress-api:3005` | `OA-7` / `OA-9` | No |
| `AI_API_PROGRESS_SERVICE_SECRET` | `services/ai-api/src/config.ts` | Per flag | `local-dev-only-*` | `OA-9` | **Yes** |
| `AI_API_EXAMS_BASE_URL` | `services/ai-api/src/config.ts` | Per flag | Optional owner endpoint | `OA-7` / `OA-9` | No |
| `AI_API_EXAMS_SERVICE_SECRET` | `services/ai-api/src/config.ts` | Per flag | `local-dev-only-*` | `OA-9` | **Yes** |
| `AI_API_PLANNER_BASE_URL` | `services/ai-api/src/config.ts` | Per flag | Optional owner endpoint | `OA-7` / `OA-9` | No |
| `AI_API_PLANNER_SERVICE_SECRET` | `services/ai-api/src/config.ts` | Per flag | `local-dev-only-*` | `OA-9` | **Yes** |
| `AI_API_SETTINGS_BASE_URL` | `services/ai-api/src/config.ts` | Per flag | `http://settings-api:3008` | `OA-7` / `OA-9` | No |
| `AI_API_SETTINGS_SERVICE_SECRET` | `services/ai-api/src/config.ts` | Per flag | `local-dev-only-*` | `OA-9` | **Yes** |
| `AI_API_READ_API_BASE_URL` | `services/ai-api/src/config.ts` | Per flag | `http://read-api-server:3010` | `OA-7` / `OA-9` | No |
| `AI_API_READ_API_SERVICE_SECRET` | `services/ai-api/src/config.ts` | Per flag | `local-dev-only-*` | `OA-9` | **Yes** |
| `AI_API_CONTENT_BASE_URL` | `services/ai-api/src/config.ts` | Per flag | `http://content-api:3004` | `OA-7` / `OA-9` | No |
| `ANALYTICS_API_PORT` | `services/analytics-api/src/config.ts` | Opt | `3006` | `OA-7` | No |
| `ANALYTICS_DATABASE_URL` | `services/analytics-api/src/{config,db/migrate,relay-index}.ts` | Yes (prod) | `analytics-db` (compose) | `OA-7` / `OA-9` | **Yes** |
| `TEST_ANALYTICS_DATABASE_URL` | `services/analytics-api/src/{config,db/migrate,relay-index}.ts` | Test only | Ephemeral PG | N/A | **Yes** |
| `ANALYTICS_SERVICE_AUTH_CALLERS_JSON` | `services/analytics-api/src/config.ts` | Per Stage-1 | `docker-compose.services.yml` | `OA-9` | **Yes** |
| `CONTENT_API_PORT` | `services/content-api/src/config.ts` | Opt | `3004` | `OA-7` | No |
| `CONTENT_API_HOST` | `services/content-api/src/config.ts` | Opt | `0.0.0.0` | `OA-7` | No |
| `CONTENT_GENERATIONS_DIR` | `services/content-api/src/{config,materializer/config}.ts` | Opt / Req (mat.) | Baked `generations/` / writable dir | `OA-7` | No |
| `CONTENT_GENERATION_POLL_MS` | `services/content-api/src/config.ts` | Opt | `30000` | `OA-7` | No |
| `CONTENT_SERVICE_AUTH_CALLERS_JSON` | `services/content-api/src/config.ts` | Per Stage-1 | `docker-compose.final.yml` | `OA-9` | **Yes** |
| `CONTENT_API_PLATFORM_BASE_URL` | `services/content-api/src/materializer/config.ts` | Per mat. | `http://127.0.0.1:43102` | `OA-7` / `OA-9` | No |
| `CONTENT_API_PLATFORM_SERVICE_SECRET` | `services/content-api/src/materializer/config.ts` | Per mat. | `local-dev-only-*` | `OA-9` | **Yes** |
| `EXAMS_API_PORT` | `services/exams-api/src/config.ts` | Opt | `3007` | `OA-7` | No |
| `EXAMS_DATABASE_URL` | `services/exams-api/src/{config,db/migrate,relay-index}.ts` | Yes (prod) | `exams-db` (compose) | `OA-7` / `OA-9` | **Yes** |
| `TEST_EXAMS_DATABASE_URL` | `services/exams-api/src/{config,db/migrate,relay-index}.ts` | Test only | Ephemeral PG | N/A | **Yes** |
| `EXAMS_SERVICE_AUTH_CALLERS_JSON` | `services/exams-api/src/config.ts` | Per Stage-1 | `docker-compose.final.yml` | `OA-9` | **Yes** |
| `GAME_API_PORT` | `services/game-api/src/config.ts` | Opt | `3001` | `OA-7` | No |
| `GAME_API_ENV` | `services/game-api/src/config.ts` | Opt | `development` | `OA-7` | No |
| `GAME_DATABASE_URL` | `services/game-api/src/{config,db/migrate}.ts` | Yes (prod) | `game-db` (compose) | `OA-7` / `OA-9` | **Yes** |
| `TEST_GAME_DATABASE_URL` | `services/game-api/src/{config,db/migrate}.ts` | Test only | Ephemeral PG | N/A | **Yes** |
| `GAME_SERVICE_AUTH_CALLERS_JSON` | `services/game-api/src/config.ts` | Per Stage-1 | `docker-compose.final.yml` | `OA-9` | **Yes** |
| `GAME_FINALIZE_COMMAND_ENABLED` | `services/game-api/src/config.ts` | Opt | `false` default; `1` in Final stack | `OA-9` | No |
| `GAME_RESERVE_COMMAND_ENABLED` | `services/game-api/src/config.ts` | Opt | `false` default (off) | `OA-9` | No |
| `GAME_PLATFORM_RELAY_ENABLED` | `services/game-api/src/events/platform-relay-config.ts` | Opt | `false` default; `1` in Final stack | `OA-9` | No |
| `NOTIFICATIONS_API_PORT` | `services/notifications-api/src/config.ts` | Opt | `3011` | `OA-7` | No |
| `NOTIFICATIONS_API_ENV` | `services/notifications-api/src/config.ts` | Opt | `development` | `OA-7` | No |
| `NOTIFICATIONS_DATABASE_URL` | `services/notifications-api/src/config.ts` | Yes (prod) | `notifications-db` (compose) | `OA-7` / `OA-9` | **Yes** |
| `TEST_NOTIFICATIONS_DATABASE_URL` | `services/notifications-api/src/config.ts` | Test only | Ephemeral PG | N/A | **Yes** |
| `NOTIFICATIONS_DELIVERY_WORKER_ENABLED` | `services/notifications-api/src/config.ts` | Opt | `false` default; `1` in Final stack | `OA-9` | No |
| `NOTIFICATIONS_CONSUMER_ENABLED` | `services/notifications-api/src/backbone/consumer-config.ts` | Opt | `false` default; `1` in Final stack | `OA-9` | No |
| `NOTIFICATIONS_CHANNELS` | `services/notifications-api/src/config.ts` | Opt | `email,push` (mock channels) | `OA-9` | No |
| `NOTIFICATIONS_WORKER_POLL_MS` | `services/notifications-api/src/config.ts` | Opt | Code default | `OA-7` | No |
| `NOTIFICATIONS_WORKER_BATCH_SIZE` | `services/notifications-api/src/config.ts` | Opt | Code default | `OA-7` | No |
| `NOTIFICATIONS_WORKER_LEASE_MS` | `services/notifications-api/src/config.ts` | Opt | Code default | `OA-7` | No |
| `NOTIFICATIONS_WORKER_MAX_ATTEMPTS` | `services/notifications-api/src/config.ts` | Opt | Code default | `OA-7` | No |
| `PLANNER_API_PORT` | `services/planner-api/src/config.ts` | Opt | `3009` | `OA-7` | No |
| `PLANNER_DATABASE_URL` | `services/planner-api/src/{config,db/migrate,relay-index}.ts` | Yes (prod) | `planner-db` (compose) | `OA-7` / `OA-9` | **Yes** |
| `TEST_PLANNER_DATABASE_URL` | `services/planner-api/src/{config,db/migrate,relay-index}.ts` | Test only | Ephemeral PG | N/A | **Yes** |
| `PLANNER_SERVICE_AUTH_CALLERS_JSON` | `services/planner-api/src/config.ts` | Per Stage-1 | `docker-compose.final.yml` | `OA-9` | **Yes** |
| `PLANNER_PLATFORM_RELAY_ENABLED` | `services/planner-api/src/events/platform-relay-config.ts` | Opt | `false` default; `true` in Final stack | `OA-9` | No |
| `PROGRESS_API_PORT` | `services/progress-api/src/config.ts` | Opt | `3005` | `OA-7` | No |
| `PROGRESS_DATABASE_URL` | `services/progress-api/src/{config,db/migrate,relay-index,work-index}.ts` | Yes (prod) | `progress-db` (compose) | `OA-7` / `OA-9` | **Yes** |
| `TEST_PROGRESS_DATABASE_URL` | `services/progress-api/src/{config,db/migrate,relay-index,work-index}.ts` | Test only | Ephemeral PG | N/A | **Yes** |
| `PROGRESS_SERVICE_AUTH_CALLERS_JSON` | `services/progress-api/src/config.ts` | Per Stage-1 | `docker-compose.final.yml` | `OA-9` | **Yes** |
| `PROGRESS_PLATFORM_RELAY_ENABLED` | `services/progress-api/src/events/platform-relay-config.ts` | Opt | `false` default; `true` in Final stack | `OA-9` | No |
| `READ_API_PORT` | `services/read-api/src/config.ts` | Yes (server) | `3010` | `OA-7` | No |
| `READ_API_DATABASE_URL` | `services/read-api/src/{config,db/migrate}.ts` | Yes | `read-api-db` (compose) | `OA-7` / `OA-9` | **Yes** |
| `TEST_READ_API_DATABASE_URL` | `services/read-api/src/config.ts` | Test only | Local/ephemeral PG | N/A | **Yes** |
| `READ_API_SERVICE_AUTH_CALLERS_JSON` | `services/read-api/src/config.ts` | Yes (server) | `docker-compose.final.yml` | `OA-9` | **Yes** |
| `READ_API_AI_LEARNER_CONTEXT_ENABLED` | `services/read-api/src/config.ts` | Opt | `false` default; `1` in Final stack | `OA-9` | No |
| `READ_API_SOURCE_TIMEOUT_MS` | `services/read-api/src/config.ts` | Yes (worker) | `5000` (compose) | `OA-7` | No |
| `READ_API_SOURCE_MAX_ATTEMPTS` | `services/read-api/src/config.ts` | Yes (worker) | `3` (compose) | `OA-7` | No |
| `READ_API_PROGRESS_SERVICE_SECRET` | `services/read-api/src/config.ts` | Yes (worker) | `local-dev-only-*` | `OA-9` | **Yes** |
| `READ_API_PLANNER_SERVICE_SECRET` | `services/read-api/src/config.ts` | Yes (worker) | `local-dev-only-*` | `OA-9` | **Yes** |
| `READ_API_EXAMS_SERVICE_SECRET` | `services/read-api/src/config.ts` | Yes (worker) | `local-dev-only-*` | `OA-9` | **Yes** |
| `READ_API_ANALYTICS_SERVICE_SECRET` | `services/read-api/src/config.ts` | Yes (worker) | `local-dev-only-*` | `OA-9` | **Yes** |
| `KPSS_PLATFORM_API_BASE_URL` | `services/read-api/src/config.ts` | Yes (worker) | `http://127.0.0.1:43102` | `OA-7` / `OA-9` | No |
| `KPSS_PLATFORM_SERVICE_SECRET` | `services/read-api/src/config.ts` | Yes (worker) | `local-dev-only-*` | `OA-9` | **Yes** |
| `SETTINGS_API_PORT` | `services/settings-api/src/config.ts` | Opt | `3008` | `OA-7` | No |
| `SETTINGS_DATABASE_URL` | `services/settings-api/src/{config,db/migrate}.ts` | Yes (prod) | `settings-db` (compose) | `OA-7` / `OA-9` | **Yes** |
| `TEST_SETTINGS_DATABASE_URL` | `services/settings-api/src/{config,db/migrate}.ts` | Test only | Ephemeral PG | N/A | **Yes** |
| `SETTINGS_SERVICE_AUTH_CALLERS_JSON` | `services/settings-api/src/config.ts` | Per Stage-1 | `docker-compose.final.yml` | `OA-9` | **Yes** |
| `SOCIAL_API_PORT` | `services/social-api/src/config.ts` | Opt | `3003` | `OA-7` | No |
| `SOCIAL_API_ENV` | `services/social-api/src/config.ts` | Opt | `development` | `OA-7` | No |
| `SOCIAL_DATABASE_URL` | `services/social-api/src/{config,db/migrate,cli/moderator}.ts` | Yes (prod) | `social-db` (compose) | `OA-7` / `OA-9` | **Yes** |
| `TEST_SOCIAL_DATABASE_URL` | `services/social-api/src/{config,db/migrate}.ts` | Test only | Ephemeral PG | N/A | **Yes** |
| `SOCIAL_PLATFORM_RELAY_ENABLED` | `services/social-api/src/events/platform-relay-config.ts` | Opt | `false` default; `1` in Final stack | `OA-9` | No |

---

## 3. Spring `platform-app` (`services/spring-platform/platform-app/src/main/resources/application.yml`, 35 `${KPSS_PLATFORM_*}` placeholders)

| Variable | Consumer | Required | Local Source | Production Source | Secret |
|---|---|---|---|---|---|
| `KPSS_PLATFORM_DB_URL` | `application.yml` (`spring.datasource.url`) | Yes | `jdbc:postgresql://127.0.0.1:43112/kpss_platform` | `OA-7` / `OA-9` | **Yes** |
| `KPSS_PLATFORM_DB_USER` | `application.yml` (`spring.datasource.username`) | Yes | `kpss` (`stack-topology.mjs`) | `OA-7` / `OA-9` | No |
| `KPSS_PLATFORM_DB_PASSWORD` | `application.yml` (`spring.datasource.password`) | Yes | `stack-topology.mjs` | `OA-9` | **Yes** |
| `KPSS_PLATFORM_DB_POOL_MAX` | `application.yml` (`hikari.maximum-pool-size`) | Opt | `8` default | `OA-7` | No |
| `KPSS_PLATFORM_DB_CONNECT_TIMEOUT_SECONDS` | `application.yml` | Opt | `10` default | `OA-7` | No |
| `KPSS_PLATFORM_DB_SOCKET_TIMEOUT_SECONDS` | `application.yml` | Opt | `30` default | `OA-7` | No |
| `KPSS_PLATFORM_PORT` | `application.yml` (`server.port`) | Opt | `43102` in Final stack (`8080` default) | `OA-7` | No |
| `KPSS_PLATFORM_ENV` | `application.yml` (`kpss.platform.environment`) | Opt | `local` | `OA-7` | No |
| `KPSS_PLATFORM_JWKS_URI` | `application.yml` (`kpss.platform.auth.jwks-uri`) | Yes (auth) | `${stubUrl}/auth/v1/.well-known/jwks.json` | `OA-9` | No |
| `KPSS_PLATFORM_JWT_ISSUER` | `application.yml` (`kpss.platform.auth.issuer`) | Yes (auth) | `${stubUrl}/auth/v1` | `OA-9` | No |
| `KPSS_PLATFORM_JWT_AUDIENCE` | `application.yml` (`kpss.platform.auth.audience`) | Opt | `authenticated` | `OA-9` | No |
| `KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON` | `application.yml` (`kpss.platform.workload.caller-registry-json`) | Per Stage-1 | `stack-topology.mjs` | `OA-9` | **Yes** |
| `KPSS_PLATFORM_LEGACY_SERVICE_SECRET` | `application.yml` (`kpss.platform.workload.legacy-secret`) | Opt (deprecated) | Unset | `OA-9` | **Yes** |
| `KPSS_PLATFORM_MIGRATION_RUN_ON_STARTUP` | `application.yml` | Opt | `true` default | `OA-7` | No |
| `KPSS_PLATFORM_MIGRATION_CONNECT_TIMEOUT` | `application.yml` | Opt | `10s` default | `OA-7` | No |
| `KPSS_PLATFORM_MIGRATION_SOCKET_TIMEOUT` | `application.yml` | Opt | `90s` default | `OA-7` | No |
| `KPSS_PLATFORM_MIGRATION_DB_URL` | `application.yml` | Prod req. | Runtime fallback in non-prod | `OA-7` / `OA-9` | **Yes** |
| `KPSS_PLATFORM_MIGRATION_DB_USER` | `application.yml` | Prod req. | Runtime fallback in non-prod | `OA-7` / `OA-9` | No |
| `KPSS_PLATFORM_MIGRATION_DB_PASSWORD` | `application.yml` | Prod req. | Runtime fallback in non-prod | `OA-9` | **Yes** |
| `KPSS_PLATFORM_PROBE_ENABLED` | `application.yml` | Opt | `false` default | `false` | No |
| `KPSS_PLATFORM_LEARNING_BACKFILL_ENABLED` | `application.yml` | Opt | `false` default | `OA-4` / `OA-10` | No |
| `KPSS_PLATFORM_LEARNING_BACKFILL_RUN_KEY` | `application.yml` | Per backfill | Empty default | `OA-10` | No |
| `KPSS_PLATFORM_LEARNING_BASELINE_BASE_URL` | `application.yml` | Per context | `http://127.0.0.1:3005` | `OA-7` / `OA-9` | No |
| `KPSS_PLATFORM_LEARNING_BASELINE_CREDENTIAL` | `application.yml`, `docker-compose.final.yml` | Per context | `local-dev-only-*` | `OA-9` | **Yes** |
| `KPSS_PLATFORM_PLANNER_BACKFILL_ENABLED` | `application.yml` | Opt | `false` default | `OA-4` / `OA-10` | No |
| `KPSS_PLATFORM_PLANNER_BACKFILL_RUN_KEY` | `application.yml` | Per backfill | Empty default | `OA-10` | No |
| `KPSS_PLATFORM_PLANNER_BASELINE_BASE_URL` | `application.yml` | Per context | `http://127.0.0.1:3009` | `OA-7` / `OA-9` | No |
| `KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL` | `application.yml`, `docker-compose.final.yml` | Per context | `local-dev-only-*` | `OA-9` | **Yes** |
| `KPSS_PLATFORM_ASSESSMENT_PINNING_ENABLED` | `application.yml` | Opt | `false` default | `OA-4` / `OA-9` | No |
| `KPSS_PLATFORM_ASSESSMENT_BACKFILL_ENABLED` | `application.yml` | Opt | `false` default | `OA-4` / `OA-10` | No |
| `KPSS_PLATFORM_ASSESSMENT_BACKFILL_RUN_KEY` | `application.yml` | Per backfill | Empty default | `OA-10` | No |
| `KPSS_PLATFORM_ASSESSMENT_BASELINE_BASE_URL` | `application.yml` | Per context | `http://127.0.0.1:3007` | `OA-7` / `OA-9` | No |
| `KPSS_PLATFORM_ASSESSMENT_BASELINE_CREDENTIAL` | `application.yml`, `docker-compose.final.yml` | Per context | `local-dev-only-*` | `OA-9` | **Yes** |
| `KPSS_PLATFORM_ASSESSMENT_ATTEMPT_ROUTES_ENABLED` | `application.yml` | Opt | `false` default; `true` in Final stack | `OA-4` / `OA-9` | No |
| `KPSS_PLATFORM_ASSESSMENT_RESULTS_ROUTE_ENABLED` | `application.yml` | Opt | `false` default; `true` in Final stack | `OA-4` / `OA-9` | No |

---

## 4. Go `realtime-game` (`services/realtime-game/internal/config/config.go`, 19 `REALTIME_GAME_*` vars)

> Note: Per `FINAL_PHASE_BRIEF.md` §2 `D-FP-11` and `§M44`, the Go `realtime-game` server is built locally as a non-authoritative foundation and deferred from production launch (`DEFERRED_WITH_CONTRACT`).

| Variable | Consumer | Required | Local Source | Production Source | Secret |
|---|---|---|---|---|---|
| `REALTIME_GAME_ADDR` | `services/realtime-game/internal/config/config.go` | Opt | `127.0.0.1:8080` default | `OA-7` | No |
| `REALTIME_GAME_NODE_ID` | `services/realtime-game/internal/config/config.go` | Opt | `realtime-game-1` default | `OA-7` | No |
| `REALTIME_GAME_JWKS_PATH` | `services/realtime-game/internal/config/config.go` | Per auth | Local JWKS file path | `OA-9` | No |
| `REALTIME_GAME_JWT_ISSUER` | `services/realtime-game/internal/config/config.go` | Per auth | Stub/Supabase issuer | `OA-9` | No |
| `REALTIME_GAME_JWT_AUDIENCE` | `services/realtime-game/internal/config/config.go` | Opt | `authenticated` default | `OA-9` | No |
| `REALTIME_GAME_JWT_CLOCK_SKEW_MS` | `services/realtime-game/internal/config/config.go` | Opt | `5000` ms default | `OA-7` | No |
| `REALTIME_GAME_GAME_API_URL` | `services/realtime-game/internal/config/config.go` | Per finalize | `http://127.0.0.1:3001` | `OA-7` / `OA-9` | No |
| `REALTIME_GAME_SERVICE_AUTH_SECRET` | `services/realtime-game/internal/config/config.go` | Per finalize | Local placeholder | `OA-9` | **Yes** |
| `REALTIME_GAME_SERVICE_CALLER` | `services/realtime-game/internal/config/config.go` | Opt | `realtime-game` (must equal `AllowedServiceCaller`) | `OA-9` | No |
| `REALTIME_GAME_PER_NODE_CAP` | `services/realtime-game/internal/config/config.go` | Opt | `100` default | `OA-7` | No |
| `REALTIME_GAME_HANDSHAKE_DEADLINE_MS` | `services/realtime-game/internal/config/config.go` | Opt | `5000` ms default | `OA-7` | No |
| `REALTIME_GAME_GRACE_PERIOD_MS` | `services/realtime-game/internal/config/config.go` | Opt | `30000` ms default | `OA-7` | No |
| `REALTIME_GAME_LEASE_TTL_MS` | `services/realtime-game/internal/config/config.go` | Opt | `15000` ms default | `OA-7` | No |
| `REALTIME_GAME_MAX_MESSAGE_BYTES` | `services/realtime-game/internal/config/config.go` | Opt | `32768` default | `OA-7` | No |
| `REALTIME_GAME_CHECKPOINT_DIR` | `services/realtime-game/internal/config/config.go` | Opt | Local scratch dir | `OA-7` | No |
| `REALTIME_GAME_FINALIZE_JOURNAL_DIR` | `services/realtime-game/internal/config/config.go` | Opt | Local scratch dir | `OA-7` | No |
| `REALTIME_GAME_FINALIZE_RETRY_CUTOFF_MS` | `services/realtime-game/internal/config/config.go` | Opt | `60000` ms default | `OA-7` | No |
| `REALTIME_GAME_DRAIN_TIMEOUT_MS` | `services/realtime-game/internal/config/config.go` | Opt | `15000` ms default | `OA-7` | No |
| `REALTIME_GAME_SHUTDOWN_TIMEOUT_MS` | `services/realtime-game/internal/config/config.go` | Opt | `5000` ms default | `OA-7` | No |

---

## 5. Docker Compose & GitHub Workflows (`docker-compose.{services,final}.yml`, `.github/workflows/*.yml`)

### 5.1 Docker Compose Variables

| Variable | Consumer | Required | Local Source | Production Source | Secret |
|---|---|---|---|---|---|
| `POSTGRES_DB` | `docker-compose.{services,final}.yml`, `security-gate.yml` | Yes (container) | Compose service defaults | `OA-7` | No |
| `POSTGRES_USER` | `docker-compose.{services,final}.yml`, `security-gate.yml` | Yes (container) | Compose service defaults | `OA-7` | No |
| `POSTGRES_PASSWORD` | `docker-compose.{services,final}.yml`, `security-gate.yml` | Yes (container) | Compose dev password | `OA-9` | **Yes** |
| `CONTENT_API_ENV` | `docker-compose.services.yml` | Opt | `development` | `OA-7` | No |
| `EXAMS_API_ENV` | `docker-compose.services.yml` | Opt | `development` | `OA-7` | No |
| `PLANNER_API_ENV` | `docker-compose.services.yml` | Opt | `development` | `OA-7` | No |
| `PROGRESS_API_ENV` | `docker-compose.services.yml` | Opt | `development` | `OA-7` | No |
| `SETTINGS_API_ENV` | `docker-compose.services.yml` | Opt | `development` | `OA-7` | No |
| `DOCKER_EVENT_BACKBONE_DATABASE_URL` | `docker-compose.final.yml` | Opt | `event-backbone-db` container URL | N/A (local compose) | **Yes** |
| `DOCKER_KPSS_FINAL_SUPABASE_URL` | `docker-compose.final.yml` | Opt | `http://host.docker.internal:43101` | N/A (local compose) | No |
| `DOCKER_KPSS_PLATFORM_API_BASE_URL` | `docker-compose.final.yml` | Opt | `http://host.docker.internal:43102` | N/A (local compose) | No |
| `KPSS_FINAL_SPRING_PORT` | `docker-compose.final.yml` | Opt | `43102` | N/A (local compose) | No |
| `KPSS_FINAL_STUB_PORT` | `docker-compose.final.yml` | Opt | `43101` | N/A (local compose) | No |
| `KPSS_FINAL_SUPABASE_ANON_KEY` | `docker-compose.final.yml` | Opt | `local-dev-only-stub-anon-key` | N/A (local compose) | No |
| `GAME_CONTENT_SERVICE_SECRET` | `docker-compose.final.yml` | Opt | `local-dev-only-*` | `OA-9` | **Yes** |
| `GAME_SERVICE_SECRET` | `docker-compose.final.yml` | Opt | `local-dev-only-*` | `OA-9` | **Yes** |
| `PLANNER_SETTINGS_SERVICE_SECRET` | `docker-compose.final.yml` | Opt | `local-dev-only-*` | `OA-9` | **Yes** |

### 5.2 GitHub Actions Workflows & Secrets (`.github/workflows/*.yml`)

| Variable | Consumer | Required | Local Source | Production Source | Secret |
|---|---|---|---|---|---|
| `E2E_TEST_EMAIL` | `.github/workflows/security-gate.yml` | Yes (C3/E2E) | `.env.test.local` (`OA-1`) | GitHub Secret (`OA-1`) | **Yes** |
| `E2E_TEST_PASSWORD` | `.github/workflows/security-gate.yml` | Yes (C3/E2E) | `.env.test.local` (`OA-1`) | GitHub Secret (`OA-1`) | **Yes** |
| `TEST_SUPABASE_URL` | `.github/workflows/security-gate.yml` | Yes (C3/E2E) | `.env.test.local` (`OA-1`) | GitHub Secret (`OA-1`) | No |
| `TEST_SUPABASE_ANON_KEY` | `.github/workflows/security-gate.yml` | Yes (C3/E2E) | `.env.test.local` (`OA-1`) | GitHub Secret (`OA-1`) | No |
| `TEST_SUPABASE_SERVICE_ROLE` | `.github/workflows/security-gate.yml` | Yes (C3/E2E) | `.env.test.local` (`OA-1`) | GitHub Secret (`OA-1`) | **Yes** |
| `TEST_DATABASE_URL` | `.github/workflows/security-gate.yml` | Yes (C3/E2E) | `.env.test.local` (`OA-1`) | GitHub Secret (`OA-1`) | **Yes** |
| `TEST_CRON_SECRET` | `.github/workflows/security-gate.yml` | Yes (C3/E2E) | `.env.test.local` (`OA-1`) | GitHub Secret (`OA-1`) | **Yes** |
| `TEST_OWNER_USER_ID` | `.github/workflows/security-gate.yml` | Yes (C3/E2E) | `.env.test.local` (`OA-1`) | GitHub Secret (`OA-1`) | No |
| `CI` | `.github/workflows/security-gate.yml` | CI runtime | `true` in GitHub Actions | GitHub Actions | No |
| `KPSS_TEST_ENV` | `restore-validation.yml`, `security-gate.yml` | CI gate | `true` in workflow step | GitHub Actions | No |
| `KPSS_SECURITY_GATE` | `.github/workflows/security-gate.yml` | CI gate | `1` in workflow step | GitHub Actions | No |
| `KPSS_M33_TEST_GATE` | `.github/workflows/security-gate.yml` | CI gate | `1` in workflow step | GitHub Actions | No |
| `KPSS_CJ_FIXTURE_GATE` | `.github/workflows/security-gate.yml` | CI gate | `1` in workflow step | GitHub Actions | No |
| `KPSS_SCRATCH_RESTORE_CONFIRM` | `.github/workflows/restore-validation.yml` | CI/DR gate | `true` in workflow step | Operator / CI | No |
| `DB_URL` | `.github/workflows/service-db-backup.yml` | Backup job | Matrix `secrets[matrix.db.secret]` | GitHub Secret (`OA-9`) | **Yes** |

---

## 6. Manual / Indirect Env Reads (Config Loaders & Helpers)

> This `manual` section records every non-test config loader, Zod schema, and indirect `env[key]` / `process.env[key]` / Go `lookup(...)` reader that simple `process.env.X` regex scanning cannot resolve alone. Automated tests verify both that every indirect `env[...]` call site in runtime code is listed below and that every cited `file:line` still names the documented variable.

| Name Declaration (`file:line`) | Env Variable | Helper / Indirect Call Site (`file:line`) | Mechanism |
|---|---|---|---|
| `src/lib/env.ts:11` | `NEXT_PUBLIC_SUPABASE_URL` | `src/lib/env.ts:38` | Zod `envSchema.safeParse(process.env)` |
| `src/lib/env.ts:12` | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `src/lib/env.ts:38` | Zod `envSchema.safeParse(process.env)` |
| `src/lib/env.ts:13` | `NEXT_PUBLIC_SITE_URL` | `src/lib/env.ts:38` | Zod `envSchema.safeParse(process.env)` |
| `src/lib/env.ts:16` | `SUPABASE_SERVICE_ROLE` | `src/lib/env.ts:38` | Zod `envSchema.safeParse(process.env)` |
| `src/lib/env.ts:19` | `DATABASE_URL` | `src/lib/env.ts:38` | Zod `envSchema.safeParse(process.env)` |
| `src/lib/env.ts:25` | `DATABASE_READ_URL` | `src/lib/env.ts:38` | Zod `envSchema.safeParse(process.env)` |
| `src/lib/env.ts:28` | `CRON_SECRET` | `src/lib/env.ts:38` | Zod `envSchema.safeParse(process.env)` |
| `src/lib/env.ts:32` | `OWNER_USER_ID` | `src/lib/env.ts:38` | Zod `envSchema.safeParse(process.env)` |
| `src/application/ai/models.ts:56` | `AI_MODEL_FAST` | `src/application/ai/models.ts:139` | `process.env[entry.envVar]` |
| `src/application/ai/models.ts:70` | `AI_MODEL_REASONING` | `src/application/ai/models.ts:139` | `process.env[entry.envVar]` |
| `src/application/ai/models.ts:88` | `AI_MODEL_CRITIC` | `src/application/ai/models.ts:139` | `process.env[entry.envVar]` |
| `src/application/ai/models.ts:100` | `AI_MODEL_VISION` | `src/application/ai/models.ts:139` | `process.env[entry.envVar]` |
| `src/application/ai/models.ts:115` | `AI_MODEL_EMBEDDING` | `src/application/ai/models.ts:139` | `process.env[entry.envVar]` |
| `src/application/ai/models.ts:125` | `AI_MODEL_SAFETY` | `src/application/ai/models.ts:139` | `process.env[entry.envVar]` |
| `src/lib/causal-highwater.ts:76` | `CAUSAL_HIGHWATER_SECRET` | `src/lib/causal-highwater.ts:200` | `env[SECRET_ENV]` |
| `src/lib/migration/config.ts:14` | `MIGRATION_ROUTING_STATES` | `src/lib/migration/config.ts:125` | `process.env[ENV_MIGRATION_ROUTING]` |
| `src/lib/migration/config.ts:16` | `MIGRATION_KILL_SWITCH` | `src/lib/migration/config.ts:130` | `process.env[ENV_MIGRATION_KILL_SWITCH]` |
| `src/lib/preparation/selected-preparation.ts:42` | `SELECTED_PREPARATION_ADAPTER` | `src/lib/preparation/selected-preparation.ts:88` | `env[SELECTED_PREPARATION_FLAG]` |
| `src/lib/preparation/selected-preparation.ts:107` | `SPRING_PLATFORM_CORE_SERVICE_SECRET` | `src/lib/preparation/selected-preparation.ts:107` | `deps.env.SPRING_PLATFORM_CORE_SERVICE_SECRET` |
| `src/lib/preparation/selected-preparation.ts:110` | `SPRING_PLATFORM_BASE_URL` | `src/lib/preparation/selected-preparation.ts:110` | `deps.env.SPRING_PLATFORM_BASE_URL` |
| `src/lib/learner-home/flags.ts:101` | `LEARNER_HOME_COMPARE` | `src/lib/learner-home/flags.ts:101` | `env.LEARNER_HOME_COMPARE` |
| `src/lib/learner-home/flags.ts:102` | `LEARNER_HOME_TILES` | `src/lib/learner-home/flags.ts:102` | `env.LEARNER_HOME_TILES` |
| `services/ai-api/src/config.ts:158` | `AI_COACH_ORCHESTRATION_ENABLED` | `services/ai-api/src/config.ts:87` | `parseFlag(env, key)` (`env[key]`) |
| `services/ai-api/src/config.ts:160` | `AI_RETRIEVAL_ENABLED` | `services/ai-api/src/config.ts:87` | `parseFlag(env, key)` (`env[key]`) |
| `services/ai-api/src/config.ts:161` | `AI_RETRIEVAL_VECTOR_ENABLED` | `services/ai-api/src/config.ts:87` | `parseFlag(env, key)` (`env[key]`) |
| `services/ai-api/src/config.ts:163` | `AI_TOOLS_ENABLED` | `services/ai-api/src/config.ts:87` | `parseFlag(env, key)` (`env[key]`) |
| `services/ai-api/src/config.ts:96` | `AI_CONTEXT_SOURCE` | `services/ai-api/src/config.ts:96` | `env.AI_CONTEXT_SOURCE` |
| `services/ai-api/src/config.ts:103` | `AI_RETRIEVAL_POLL_MS` | `services/ai-api/src/config.ts:103` | `env.AI_RETRIEVAL_POLL_MS` |
| `services/ai-api/src/config.ts:165` | `AI_API_PROGRESS_BASE_URL` | `services/ai-api/src/config.ts:165` | `env.AI_API_PROGRESS_BASE_URL` |
| `services/ai-api/src/config.ts:166` | `AI_API_PROGRESS_SERVICE_SECRET` | `services/ai-api/src/config.ts:166` | `env.AI_API_PROGRESS_SERVICE_SECRET` |
| `services/ai-api/src/config.ts:169` | `AI_API_EXAMS_BASE_URL` | `services/ai-api/src/config.ts:169` | `env.AI_API_EXAMS_BASE_URL` |
| `services/ai-api/src/config.ts:170` | `AI_API_EXAMS_SERVICE_SECRET` | `services/ai-api/src/config.ts:170` | `env.AI_API_EXAMS_SERVICE_SECRET` |
| `services/ai-api/src/config.ts:173` | `AI_API_PLANNER_BASE_URL` | `services/ai-api/src/config.ts:173` | `env.AI_API_PLANNER_BASE_URL` |
| `services/ai-api/src/config.ts:174` | `AI_API_PLANNER_SERVICE_SECRET` | `services/ai-api/src/config.ts:174` | `env.AI_API_PLANNER_SERVICE_SECRET` |
| `services/ai-api/src/config.ts:177` | `AI_API_SETTINGS_BASE_URL` | `services/ai-api/src/config.ts:177` | `env.AI_API_SETTINGS_BASE_URL` |
| `services/ai-api/src/config.ts:178` | `AI_API_SETTINGS_SERVICE_SECRET` | `services/ai-api/src/config.ts:178` | `env.AI_API_SETTINGS_SERVICE_SECRET` |
| `services/ai-api/src/config.ts:181` | `AI_API_READ_API_BASE_URL` | `services/ai-api/src/config.ts:181` | `env.AI_API_READ_API_BASE_URL` |
| `services/ai-api/src/config.ts:182` | `AI_API_READ_API_SERVICE_SECRET` | `services/ai-api/src/config.ts:182` | `env.AI_API_READ_API_SERVICE_SECRET` |
| `services/ai-api/src/config.ts:185` | `AI_API_CONTENT_BASE_URL` | `services/ai-api/src/config.ts:185` | `env.AI_API_CONTENT_BASE_URL` |
| `services/ai-api/src/domain/models.ts:25` | `AI_MODEL_FAST` | `services/ai-api/src/domain/models.ts:88` | `process.env[entry.envVar]` |
| `services/ai-api/src/domain/models.ts:35` | `AI_MODEL_REASONING` | `services/ai-api/src/domain/models.ts:88` | `process.env[entry.envVar]` |
| `services/ai-api/src/domain/models.ts:45` | `AI_MODEL_CRITIC` | `services/ai-api/src/domain/models.ts:88` | `process.env[entry.envVar]` |
| `services/ai-api/src/domain/models.ts:55` | `AI_MODEL_VISION` | `services/ai-api/src/domain/models.ts:88` | `process.env[entry.envVar]` |
| `services/ai-api/src/domain/models.ts:65` | `AI_MODEL_EMBEDDING` | `services/ai-api/src/domain/models.ts:88` | `process.env[entry.envVar]` |
| `services/ai-api/src/domain/models.ts:75` | `AI_MODEL_SAFETY` | `services/ai-api/src/domain/models.ts:88` | `process.env[entry.envVar]` |
| `services/analytics-api/src/events/relay-config.ts:44` | `RELAY_SOURCE_STATEMENT_TIMEOUT_MS` | `services/analytics-api/src/events/relay-config.ts:44` | `env.RELAY_SOURCE_STATEMENT_TIMEOUT_MS` |
| `services/analytics-api/src/events/relay-config.ts:45` | `RELAY_SOURCE_LOCK_TIMEOUT_MS` | `services/analytics-api/src/events/relay-config.ts:45` | `env.RELAY_SOURCE_LOCK_TIMEOUT_MS` |
| `services/analytics-api/src/events/relay-config.ts:62` | `EVENT_BACKBONE_DATABASE_URL` | `services/analytics-api/src/events/relay-config.ts:62` | `env.EVENT_BACKBONE_DATABASE_URL` |
| `services/exams-api/src/events/relay-config.ts:44` | `RELAY_SOURCE_STATEMENT_TIMEOUT_MS` | `services/exams-api/src/events/relay-config.ts:44` | `env.RELAY_SOURCE_STATEMENT_TIMEOUT_MS` |
| `services/exams-api/src/events/relay-config.ts:45` | `RELAY_SOURCE_LOCK_TIMEOUT_MS` | `services/exams-api/src/events/relay-config.ts:45` | `env.RELAY_SOURCE_LOCK_TIMEOUT_MS` |
| `services/exams-api/src/events/relay-config.ts:62` | `EVENT_BACKBONE_DATABASE_URL` | `services/exams-api/src/events/relay-config.ts:62` | `env.EVENT_BACKBONE_DATABASE_URL` |
| `services/planner-api/src/events/relay-config.ts:44` | `RELAY_SOURCE_STATEMENT_TIMEOUT_MS` | `services/planner-api/src/events/relay-config.ts:44` | `env.RELAY_SOURCE_STATEMENT_TIMEOUT_MS` |
| `services/planner-api/src/events/relay-config.ts:45` | `RELAY_SOURCE_LOCK_TIMEOUT_MS` | `services/planner-api/src/events/relay-config.ts:45` | `env.RELAY_SOURCE_LOCK_TIMEOUT_MS` |
| `services/planner-api/src/events/relay-config.ts:62` | `EVENT_BACKBONE_DATABASE_URL` | `services/planner-api/src/events/relay-config.ts:62` | `env.EVENT_BACKBONE_DATABASE_URL` |
| `services/progress-api/src/events/relay-config.ts:44` | `RELAY_SOURCE_STATEMENT_TIMEOUT_MS` | `services/progress-api/src/events/relay-config.ts:44` | `env.RELAY_SOURCE_STATEMENT_TIMEOUT_MS` |
| `services/progress-api/src/events/relay-config.ts:45` | `RELAY_SOURCE_LOCK_TIMEOUT_MS` | `services/progress-api/src/events/relay-config.ts:45` | `env.RELAY_SOURCE_LOCK_TIMEOUT_MS` |
| `services/progress-api/src/events/relay-config.ts:63` | `EVENT_BACKBONE_DATABASE_URL` | `services/progress-api/src/events/relay-config.ts:63` | `env.EVENT_BACKBONE_DATABASE_URL` |
| `services/read-api/src/config.ts:78` | `READ_API_DATABASE_URL` | `services/read-api/src/config.ts:78` | `env.READ_API_DATABASE_URL` |
| `services/read-api/src/config.ts:90` | `EVENT_BACKBONE_DATABASE_URL` | `services/read-api/src/config.ts:90` | `env.EVENT_BACKBONE_DATABASE_URL` |
| `services/read-api/src/config.ts:187` | `KPSS_PLATFORM_SERVICE_SECRET` | `services/read-api/src/config.ts:150` | `requiredSetting(env, ..., name)` (`env[name]`) |
| `services/read-api/src/config.ts:187` | `KPSS_PLATFORM_SERVICE_SECRET` | `services/read-api/src/config.ts:210` | `assertDistinctDestinationCredentials` (`env[DESTINATION_CREDENTIAL_ENVS[i]]`) |
| `services/read-api/src/config.ts:188` | `READ_API_PROGRESS_SERVICE_SECRET` | `services/read-api/src/config.ts:150` | `requiredSetting(env, ..., name)` (`env[name]`) |
| `services/read-api/src/config.ts:188` | `READ_API_PROGRESS_SERVICE_SECRET` | `services/read-api/src/config.ts:211` | `assertDistinctDestinationCredentials` (`env[DESTINATION_CREDENTIAL_ENVS[j]]`) |
| `services/read-api/src/config.ts:189` | `READ_API_PLANNER_SERVICE_SECRET` | `services/read-api/src/config.ts:150` | `requiredSetting(env, ..., name)` (`env[name]`) |
| `services/read-api/src/config.ts:189` | `READ_API_PLANNER_SERVICE_SECRET` | `services/read-api/src/config.ts:444` | `resolveReadApiServerConfig` (`env[name]` non-reuse check) |
| `services/read-api/src/config.ts:190` | `READ_API_EXAMS_SERVICE_SECRET` | `services/read-api/src/config.ts:150` | `env[name]` + distinctness check (L210, L211, L444) |
| `services/read-api/src/config.ts:191` | `READ_API_ANALYTICS_SERVICE_SECRET` | `services/read-api/src/config.ts:150` | `env[name]` + distinctness check (L210, L211, L444) |
| `services/read-api/src/config.ts:223` | `KPSS_PLATFORM_API_BASE_URL` | `services/read-api/src/config.ts:150` | `requiredSetting(env, ..., name)` (`env[name]`) |
| `services/read-api/src/config.ts:234` | `READ_API_SOURCE_TIMEOUT_MS` | `services/read-api/src/config.ts:150` | `positiveIntegerSetting(...)` (`env[name]`) |
| `services/read-api/src/config.ts:238` | `READ_API_SOURCE_MAX_ATTEMPTS` | `services/read-api/src/config.ts:150` | `positiveIntegerSetting(...)` (`env[name]`) |
| `services/read-api/src/config.ts:264` | `PROGRESS_API_BASE_URL` | `services/read-api/src/config.ts:150` | `requiredBaseUrl(...)` (`env[name]`) |
| `services/read-api/src/config.ts:300` | `PLANNER_API_BASE_URL` | `services/read-api/src/config.ts:150` | `requiredBaseUrl(...)` (`env[name]`) |
| `services/read-api/src/config.ts:336` | `EXAMS_API_BASE_URL` | `services/read-api/src/config.ts:150` | `requiredBaseUrl(...)` (`env[name]`) |
| `services/read-api/src/config.ts:372` | `ANALYTICS_API_BASE_URL` | `services/read-api/src/config.ts:150` | `requiredBaseUrl(...)` (`env[name]`) |
| `services/read-api/src/config.ts:407` | `READ_API_PORT` | `services/read-api/src/config.ts:150` | `positiveIntegerSetting(...)` (`env[name]`) |
| `services/read-api/src/config.ts:417` | `READ_API_SERVICE_AUTH_CALLERS_JSON` | `services/read-api/src/config.ts:150` | `requiredSetting(...)` (`env[name]`) |
| `services/read-api/src/config.ts:457` | `READ_API_AI_LEARNER_CONTEXT_ENABLED` | `services/read-api/src/config.ts:465` | `env[READ_API_AI_LEARNER_CONTEXT_ENABLED_ENV]` |
| `services/realtime-game/internal/config/config.go:80` | `REALTIME_GAME_ADDR` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:83` | `REALTIME_GAME_NODE_ID` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:86` | `REALTIME_GAME_JWKS_PATH` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:89` | `REALTIME_GAME_JWT_ISSUER` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:92` | `REALTIME_GAME_JWT_AUDIENCE` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:95` | `REALTIME_GAME_JWT_CLOCK_SKEW_MS` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:100` | `REALTIME_GAME_GAME_API_URL` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:103` | `REALTIME_GAME_SERVICE_AUTH_SECRET` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:106` | `REALTIME_GAME_SERVICE_CALLER` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:109` | `REALTIME_GAME_PER_NODE_CAP` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:114` | `REALTIME_GAME_HANDSHAKE_DEADLINE_MS` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:119` | `REALTIME_GAME_GRACE_PERIOD_MS` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:124` | `REALTIME_GAME_LEASE_TTL_MS` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:129` | `REALTIME_GAME_MAX_MESSAGE_BYTES` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:134` | `REALTIME_GAME_CHECKPOINT_DIR` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:137` | `REALTIME_GAME_FINALIZE_JOURNAL_DIR` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:140` | `REALTIME_GAME_FINALIZE_RETRY_CUTOFF_MS` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:145` | `REALTIME_GAME_DRAIN_TIMEOUT_MS` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
| `services/realtime-game/internal/config/config.go:150` | `REALTIME_GAME_SHUTDOWN_TIMEOUT_MS` | `services/realtime-game/internal/config/config.go:66` | `LoadFromEnv(os.LookupEnv, os.Environ())` |
