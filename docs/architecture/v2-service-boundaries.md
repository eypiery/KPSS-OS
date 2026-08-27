# ADR: KPSS-OS Distributed Service Boundaries & Architecture Foundation

| Metadata | Value |
|---|---|
| **Status** | Accepted / Canonical Service Foundation (Phase ARCHITECTURE-V2-A) |
| **Date** | 2026-08-27 |
| **Owner** | Gemini (Architecture & Infrastructure Foundation) |
| **Context** | Evolution from Next.js Modular Monolith toward independently deployable domain services |
| **Constraint** | Zero premature operational complexity (No Kubernetes, No Kafka, No premature DB migration, No destructive changes) |

---

## 1. Context & Motivation

KPSS-OS is growing from a single Next.js application into a comprehensive learning platform encompassing Core Study, Social Interaction, AI Coaching, Gamification, and Game-based Learning.

To ensure long-term maintainability and scalability without forcing an expensive rewrite later, we define clean domain boundaries, typed contracts, centralized identity rules, request correlation, health models, and database ownership **now**.

We explicitly avoid premature operational overhead:
- **NO** Kubernetes cluster or service mesh provisioning
- **NO** Kafka cluster or runtime message broker deployment in Phase A
- **NO** microservice sprawl (only the Game API foundation skeleton is introduced as the next major domain boundary)
- **NO** production database migration or data restructuring in this phase
- **NO** breaking changes to existing Next.js App Router, Auth, Social, or AI implementations

---

## 2. Domain Service Boundaries & Ownership

```
                       ┌──────────────────────┐
                       │      WEB CLIENT      │
                       └──────────┬───────────┘
                                  │
                       ┌──────────▼───────────┐
                       │  API EDGE / GATEWAY  │
                       │    (/api/* routes)   │
                       └──────────┬───────────┘
                                  │
       ┌──────────────────────────┼──────────────────────────┐
       │                          │                          │
┌──────▼──────┐            ┌──────▼──────┐            ┌──────▼──────┐
│ CORE SERVICE│            │ GAME SERVICE│            │SOCIAL SERV. │
└──────┬──────┘            └──────┬──────┘            └──────┬──────┘
       │                          │                          │
┌──────▼──────┐            ┌──────▼──────┐            ┌──────▼──────┐
│   CORE DB   │            │   GAME DB   │            │  SOCIAL DB  │
└─────────────┘            └─────────────┘            └─────────────┘
                                  │
                           ┌──────▼──────┐
                           │ AI SERVICE  │
                           └──────┬──────┘
                                  │
                           ┌──────▼──────┐
                           │ AI PROVIDER │
                           └─────────────┘
                                  │
                           ┌──────▼──────┐
                           │WORKER/EVENTS│
                           └─────────────┘
```

### 2.1 Domain Matrix

| Domain | Canonical Responsibilities | Data Ownership | APIs Exposed | APIs Consumed | Prohibited Direct Access | Failure Behavior & Isolation | Extraction Strategy |
|---|---|---|---|---|---|---|---|
| **CORE** | Subjects, topics, questions, study progress, wrong answers, spaced repetition, study plans, notes, exams | `subjects`, `topics`, `questions`, `study_sessions`, `program_days`, `tasks`, `sr_items`, `sr_reviews`, `wrong_answers`, `user_topic_progress`, `exams` | `/v1/core/topics`, `/v1/core/questions`, `/v1/core/study-progress`, `/v1/core/sr` | Auth claims, Identity profile | MUST NOT query Game DB, Social DB, or AI DB directly | Authoritative anchor; never depends on Game/Social/AI availability | Stays inside Next.js / modular monolith initially; extracted only under high-load scaling triggers |
| **GAME** | Game sessions, matchmaking, multiplayer rooms, gameplay state, server-side score calculation, personal bests, achievements | Future `game_sessions`, `game_answers`, `game_results`, `game_player_stats`, `game_achievements`, `leaderboards`, `seasons` | `/v1/game/sessions`, `/v1/game/answers`, `/v1/game/results`, `/v1/game/leaderboards`, `/v1/meta`, `/health/*` | Core Question API (read projection), Auth claims | MUST NOT write to Core tables; MUST NOT create competing question entities; MUST NOT accept client-calculated scores | Game service outage has ZERO impact on Core Study, Exams, or Notes | Lightweight independent TypeScript service (`services/game-api`) containerized via Docker |
| **SOCIAL** | User profiles, social feed, posts, comments, reactions, follows, bookmarks, hashtags, moderation | `profiles`, `posts`, `comments`, `reactions`, `follows`, `bookmarks`, `hashtags`, `mentions`, `reports`, `blocks` | `/v1/social/feed`, `/v1/social/posts`, `/v1/social/profiles`, `/v1/social/interactions` | Auth claims, Core achievement events | MUST NOT write to Core learning or Game tables directly | Social downtime does not block Core Study or Exams | Modular domain inside Next.js; extracted if feed fan-out requires dedicated caching/streaming service |
| **AI** | AI tutor chat, prompt orchestration, token streaming, question explanation generation, provider failover | `ai_jobs`, `ai_usage_logs`, `ai_prompt_templates` | `/v1/ai/chat/stream`, `/v1/ai/explain`, `/v1/ai/jobs` | Core Study Context (read-only), Auth claims | MUST NOT directly mutate learning or assessment records without domain service validation | Provider failure falls back gracefully ("Tutor unavailable"); core learning transactions never block on AI | Provider-agnostic abstraction in Next.js; heavy batch jobs offloaded to worker process |
| **WORKERS & EVENTS** | Async event processing, nightly closing routines, notification dispatch, gamification calculation, metric aggregation | Outbox queue, job state | Internal queue consumers / event handlers | Event streams from Core, Game, Social | MUST NOT perform synchronous user-facing request blocking | Worker queue delay does not impact interactive user requests; at-least-once idempotent execution | Postgres-native worker queue initially (`pgboss`/`graphile-worker`); NATS JetStream when throughput warrants |
| **AUTH** | Canonical user identity, session management, OAuth, JWT issuance and cryptographic verification | `auth.users`, Supabase Auth state | Supabase Auth APIs, token verification | None (identity root) | Services MUST NOT issue or forge arbitrary user IDs; no service-role key in client | Centralized auth via Supabase Auth; cryptographic local token verification via JWKS/asymmetric keys | Managed Supabase Auth; services cryptographically verify incoming JWT claims |

---

## 3. Database Ownership & Separation Rules

1. **No Cross-Database Foreign Keys**:
   - Future physical databases (`Core DB`, `Game DB`, `Social DB`) MUST NOT define SQL foreign key constraints referencing tables in another service's database.
   - Cross-boundary references MUST use immutable, stable domain identifiers:
     - `userId` (UUID from Supabase Auth)
     - `questionId` (UUID/string from Core)
     - `topicId` (UUID/string from Core)
     - `subjectId` (UUID/string from Core)
     - `sessionId` (UUID/string from Game)
2. **Zero Migrations in Phase A**:
   - No production schema migrations are executed during this foundation phase.
   - Current unified Postgres schema is retained; ownership boundaries are enforced at the application and contract layers.
3. **No Direct Cross-Service Table Writes**:
   - Only the domain service owning a table may execute `INSERT`, `UPDATE`, or `DELETE` on that table.
   - Cross-domain side-effects must occur via explicit HTTP API calls or asynchronous event messages.

---

## 4. Canonical Question Ownership

- **CORE is the authoritative single source of truth for educational questions.**
- Game and Social services MUST NEVER define competing canonical question databases.
- The Game service may maintain a read-optimized projection/cache (e.g., `GameQuestionProjection` with pre-computed question cards, timer limits, and answer choices), but all content originates from Core.
- Question corrections, curriculum updates, and answer keys reside strictly within Core.

---

## 5. Authentication & Authorization Between Services

1. **Centralized Identity via Supabase Auth**:
   - The browser or client authenticates against Supabase Auth and receives an asymmetric JWT (ES256/RS256).
   - In HTTP requests to services:
     ```http
     Authorization: Bearer <access_token>
     ```
2. **No Trust in Client-Supplied `userId`**:
   - Services MUST NEVER accept or trust a `userId` supplied in the request body or custom header for authorization.
   - User identity is always derived from the cryptographically verified `sub` claim of the JWT.
3. **Local Cryptographic Verification**:
   - Services verify JWT signatures locally using the Supabase JWKS public keys without making a synchronous network request per call.
   - The `SUPABASE_SERVICE_ROLE` secret MUST NEVER be exposed to the browser or shared client-side packages.
4. **Service-to-Service Credentials**:
   - Internal service-to-service calls use dedicated machine-to-machine tokens or bounded HMAC/shared secrets (>=128-bit entropy).
   - End-user tokens are never used as permanent service credentials.

---

## 6. Request Correlation & Observability

1. **Header Convention**:
   - Standard correlation header: `x-request-id` (and optional `x-trace-id`).
2. **Edge Rules**:
   - If an incoming request contains a valid, safe `x-request-id` (alphanumeric + `-` or `_`, max length 64), it is accepted and propagated.
   - If missing or invalid/oversized, the service generates a new secure UUID v4.
   - The request ID is attached to the response header `x-request-id` and included in every structured log entry.
3. **Structured Logging Standard**:
   - Format: JSON.
   - Required fields: `timestamp`, `service`, `level`, `requestId`, `event`, `metadata`.
   - **Strict Redaction**: Loggers MUST NEVER record passwords, tokens, OAuth codes, Authorization headers, secrets, or private student content.
4. **OpenTelemetry Seam**:
   - All correlation identifiers adhere to W3C TraceContext standards (`traceparent`) for zero-friction future OpenTelemetry SDK integration.

---

## 7. Failure Isolation & Resilience Policies

```
                    ┌─────────────────────────┐
                    │      Study / Core       │ ──► [ ALWAYS OPERATIONAL ]
                    └─────────────────────────┘
                                 ▲
             ┌───────────────────┼───────────────────┐
             │                   │                   │
    ┌────────▼────────┐ ┌────────▼────────┐ ┌────────▼────────┐
    │  Game Service   │ │ Social Service  │ │   AI Service    │
    │   [ DOWN / 5xx ]│ │  [ DOWN / 5xx ] │ │  [ DOWN / 5xx ] │
    └─────────────────┘ └─────────────────┘ └─────────────────┘
             │                   │                   │
             └───────────────────┼───────────────────┘
                                 ▼
                     Core Study STILL Works
```

1. **Timeout Policy**:
   - **Internal Synchronous Service Call**: 1,000ms – 3,000ms max.
   - **AI Streaming / Inference**: 15,000ms max with streaming first-byte timeout of 2,000ms.
   - **Background Worker Job**: 30,000ms max per execution step.
   - **No Infinite Timeouts**: Every `fetch` / HTTP client must use an `AbortSignal` with explicit timeout.
2. **Circuit Breaker Policy**:
   - Threshold: 5 consecutive failures trips circuit to `OPEN`.
   - Cooldown: 10 seconds before entering `HALF_OPEN` for canary probe.
   - Fallback: Graceful degradation (e.g., cached data or "Feature temporarily unavailable" notice) without cascading errors into Core.
3. **Graceful Shutdown**:
   - Every service handles `SIGTERM` and `SIGINT`, stops accepting new traffic, and finishes existing requests within a 10s grace period.

---

## 8. Event Architecture & Broker Strategy

1. **Provider-Neutral Event Envelope**:
   ```typescript
   export interface EventEnvelope<T = unknown> {
     eventId: string;        // UUID v4
     type: string;           // e.g. "game.session.completed"
     version: string;        // e.g. "1.0.0"
     occurredAt: string;     // ISO 8601 UTC timestamp
     traceId: string;        // Correlation ID
     producer: string;       // e.g. "kpss-game-api"
     payload: T;             // Domain payload
   }
   ```
2. **Event Progression Roadmap**:
   - **Stage 1 (Current / Foundation)**: In-memory / Postgres-native transactional outbox (`src/db/schema/outbox.ts`). Zero external broker required.
   - **Stage 2 (Scale Trigger)**: NATS JetStream or RabbitMQ for lightweight, low-overhead messaging.
   - **Stage 3 (High-Throughput Analytics)**: Kafka only if event volume exceeds millions of events/day.
3. **Consumer Guarantees**:
   - Consumers MUST be designed for **at-least-once delivery** and enforce **idempotency** using `eventId`.

---

## 9. Redis & Storage Strategy

1. **No Shared Single-Point-of-Failure Redis**:
   - Redis is not deployed in Phase A.
   - When introduced:
     - Game service uses Redis for active sessions, matchmaking state, and leaderboard caches.
     - Social service uses Redis for hot feed caches.
     - Core uses Redis only for expensive read projections.
     - A Redis failure MUST NOT crash Core study capabilities.
2. **Object Storage**:
   - All canonical media, images, and user uploads reside in S3-compatible Object Storage (Supabase Storage).
   - Container filesystems are strictly ephemeral.

---

## 10. Local Development & Ports Convention

| Service | Dev Port | Environment Namespace | Health URL |
|---|---|---|---|
| **Next.js Web / API Edge** | `3000` | `NEXT_PUBLIC_*`, `DATABASE_URL` | `http://localhost:3000/api/health` |
| **Game API** | `3001` | `GAME_API_PORT`, `GAME_API_BASE_URL` | `http://localhost:3001/health/live` |
| **Worker (Future)** | `3002` | `WORKER_PORT` | `http://localhost:3002/health/live` |

Running `npm run dev` in the root continues to run the Next.js application without requiring other services to be active.
