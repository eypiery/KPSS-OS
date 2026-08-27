# KPSS-OS Game Service Contract & Persistence Specification
**Version:** 1.0.0  
**Status:** Frozen for Implementation  
**Audience:** Frontend Engineers (Claude), Backend Services, Integrators  

---

## 1. Executive Summary & Trust Boundaries

The KPSS-OS Game Service (`services/game-api`) is an independently deployable microservice providing server-authoritative game session management, scoring, and progress tracking for rapid-fire quiz gameplay ("Hızlı Tur") and future game modes.

### Strict Trust & Security Invariants
1. **Centralized Identity:** The client NEVER sends a trusted `userId`. User identity is derived strictly from the cryptographically verified Supabase Auth access token `sub` via `requireAuthenticatedUser()`.
2. **Server-Authoritative Game State:** The client NEVER computes or submits trusted scores, combos, accuracy, or completion results. The server alone calculates correctness and score progression.
3. **Anti-Cheating Delivery:** Question delivery (`POST /v1/sessions`) sends prompts and options without `correctIndex` or correct answers. Correct answers and explanations are revealed strictly per-item upon answer submission (`POST /v1/sessions/:id/answers`).
4. **Canonical Question Authority:** CORE remains the sole canonical owner of educational questions. Game API accesses questions via abstract `QuestionProvider` projections, with zero direct imports of Core database schemas.
5. **No Cross-Database Foreign Keys:** Future Game database stores stable UUIDs (`user_id`, `question_id`, `topic_id`, `subject_id`) without physical foreign keys to Core DB.

---

## 2. Session State Machine

```
   [ POST /v1/sessions ]
             │
             ▼
        ┌─────────┐
        │ active  │ ◄── (Answering questions: POST /v1/sessions/:id/answers)
        └────┬────┘
             │
      ┌──────┴──────────────────────────┐
      │                                 │
      ▼                                 ▼
┌───────────┐                     ┌───────────┐
│ completed │ (Finished)          │  expired  │ (Time limit > 30m)
└───────────┘                     └───────────┘
      ▲                                 ▲
   (Frozen)                          (Closed)
```

### State Transitions & Rules:
- `created` $\to$ `active`: Session is active and questions can be answered.
- `active` $\to$ `completed`: Triggered automatically when all items are answered or explicitly via `POST /v1/sessions/:id/finish`.
- `active` $\to$ `expired`: Triggered if session is idle past expiration timestamp (default: 30 minutes).
- **Terminal States:** `completed`, `abandoned`, `expired`.
- **Prohibited:** Any mutation (e.g. submitting answers) to a completed or expired session returns HTTP 409 Conflict / 400 Bad Request.

---

## 3. Server-Authoritative Scoring Specification

1. **Base Points:**
   - Correct answer: **+100 points**
   - Incorrect answer / timeout: **0 points** (No negative points)

2. **Progressive Combo Bonus:**
   - Combo increments on consecutive correct answers.
   - Bonus awarded: $\text{comboBonus} = \min(200, (\text{combo} - 1) \times 25)$
   - Maximum combo bonus: **+200 points** (capped at combo = 9).
   - Combo resets to **0** on any wrong answer or timeout.

3. **Perfect Run Bonus:**
   - If all items in the session (10/10) are answered correctly: **+250 bonus points**.

4. **Speed / Timing Policy:**
   - Time limit (`timeLimitMs`) is derived from reading length and serves as a hard timeout window per question, NOT as a score multiplier (to avoid penalizing long reading comprehension).

---

## 4. Versioned API Endpoints (`/v1/...`)

All endpoints require `Authorization: Bearer <supabase-access-token>`.

### 4.1 Start Game Session
- **Route:** `POST /v1/sessions`
- **Request Body:**
```json
{
  "mode": "hizli-tur",
  "scope": {
    "mode": "karisik"
  },
  "idempotencyKey": "opt-client-generated-uuid"
}
```
*(Scope can be `{"mode": "karisik"}`, `{"mode": "ders", "subjectSlug": "tarih"}`, or `{"mode": "konu", "subjectSlug": "tarih", "topicSlug": "ilk-turk-devletleri"}`)*

- **Response (200 OK):**
```json
{
  "sessionId": "7b8e1f2a-8c3d-4e5f-9a0b-1c2d3e4f5a6b",
  "status": "active",
  "mode": "hizli-tur",
  "scope": { "mode": "karisik" },
  "scopeLabel": "Karışık Soru Turu",
  "itemCount": 10,
  "items": [
    {
      "itemId": "tarih-01#1",
      "questionId": "q-tarih-001",
      "subjectSlug": "tarih",
      "subjectLabel": "Tarih",
      "topicSlug": "ilk-turk-devletleri",
      "topicTitle": "İlk Türk Devletleri",
      "sectionTitle": "Devlet Yönetimi",
      "prompt": "İslamiyet öncesi Türk devletlerinde hükümdara yönetme yetkisinin Tanrı tarafından verildiğine inanılmasına ne ad verilir?",
      "options": ["Kut", "Kurultay", "Töre", "Toy"],
      "shape": "metin",
      "timeLimitMs": 25000,
      "href": "/notlar/tarih/ilk-turk-devletleri"
    }
  ],
  "createdAt": "2026-08-27T12:00:00.000Z",
  "expiresAt": "2026-08-27T12:30:00.000Z"
}
```

---

### 4.2 Submit Answer
- **Route:** `POST /v1/sessions/:id/answers`
- **Request Body:**
```json
{
  "itemId": "tarih-01#1",
  "selectedIndex": 0,
  "elapsedMs": 3450,
  "idempotencyKey": "ans-req-001"
}
```
*(Use `selectedIndex: null` if timer expired)*

- **Response (200 OK):**
```json
{
  "sessionId": "7b8e1f2a-8c3d-4e5f-9a0b-1c2d3e4f5a6b",
  "itemId": "tarih-01#1",
  "isCorrect": true,
  "correctIndex": 0,
  "explanation": {
    "kind": "kural",
    "text": "Kut anlayışı, hükümdara yönetme yetkisinin Gök Tanrı tarafından verildiği inancıdır."
  },
  "pointsAwarded": 100,
  "comboAfter": 1,
  "currentTotalScore": 100,
  "answeredCount": 1,
  "totalCount": 10,
  "isSessionFinished": false
}
```

---

### 4.3 Finish Game Session
- **Route:** `POST /v1/sessions/:id/finish`
- **Request Body:** `{}` (optional `idempotencyKey`)
- **Response (200 OK):**
```json
{
  "sessionId": "7b8e1f2a-8c3d-4e5f-9a0b-1c2d3e4f5a6b",
  "status": "completed",
  "result": {
    "sessionId": "7b8e1f2a-8c3d-4e5f-9a0b-1c2d3e4f5a6b",
    "userId": "usr-verified-sub-uuid",
    "mode": "hizli-tur",
    "scope": { "mode": "karisik" },
    "correctCount": 10,
    "wrongCount": 0,
    "accuracy": 100,
    "bestCombo": 10,
    "basePoints": 1000,
    "comboPoints": 1125,
    "perfectBonus": 250,
    "totalScore": 2375,
    "isPerfect": true,
    "durationMs": 28400,
    "createdAt": "2026-08-27T12:02:30.000Z"
  },
  "completedAt": "2026-08-27T12:02:30.000Z"
}
```

---

### 4.4 Get Session Details
- **Route:** `GET /v1/sessions/:id`
- **Response (200 OK):** Returns `GetGameSessionResponse` with current progress, score, and optional frozen result if completed.

---

## 5. Idempotency & Concurrency Strategy

### 5.1 Idempotency
- **Answer Submission:** If network retries resubmit an answer with the same `idempotencyKey` (or same `itemId` for that session), the server returns the existing answer record and current score without double-incrementing scores or combos.
- **Finish Call:** Repeated calls to finish a completed session return the existing immutable `GameResultDto`.

### 5.2 Concurrency & Race Condition Prevention
- The database enforces a `UNIQUE(session_id, item_id)` constraint on `game_answers`.
- The database enforces a `UNIQUE(session_id)` constraint on `game_results`.
- Even in concurrent distributed worker/edge retries, atomic insert constraints prevent double-answering or duplicate completion.

---

## 6. Proposed Game Database Persistence Model (Future Schema)

```sql
-- 1. Game Sessions (Transience: 30 days active / archival)
CREATE TABLE game_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,               -- No physical FK to auth.users / core
    mode VARCHAR(32) NOT NULL DEFAULT 'hizli-tur',
    scope JSONB NOT NULL,                -- Scope configuration
    scope_label VARCHAR(128) NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'active', -- active, completed, abandoned, expired
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    completed_at TIMESTAMPTZ
);

CREATE INDEX idx_game_sessions_user_status ON game_sessions(user_id, status);
CREATE INDEX idx_game_sessions_created ON game_sessions(created_at DESC);

-- 2. Game Answers (Durable execution log)
CREATE TABLE game_answers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
    item_id VARCHAR(64) NOT NULL,
    selected_index SMALLINT,             -- NULL indicates timeout
    is_correct BOOLEAN NOT NULL,
    points INTEGER NOT NULL DEFAULT 0,
    combo_after INTEGER NOT NULL DEFAULT 0,
    elapsed_ms INTEGER NOT NULL DEFAULT 0,
    idempotency_key VARCHAR(64),
    answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_game_answer_session_item UNIQUE (session_id, item_id)
);

CREATE INDEX idx_game_answers_session ON game_answers(session_id);

-- 3. Game Results (Durable, frozen metrics)
CREATE TABLE game_results (
    session_id UUID PRIMARY KEY REFERENCES game_sessions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,               -- Stable user reference
    mode VARCHAR(32) NOT NULL,
    scope JSONB NOT NULL,
    correct_count SMALLINT NOT NULL,
    wrong_count SMALLINT NOT NULL,
    accuracy SMALLINT NOT NULL,          -- 0 - 100
    best_combo SMALLINT NOT NULL,
    base_points INTEGER NOT NULL,
    combo_points INTEGER NOT NULL,
    perfect_bonus INTEGER NOT NULL,
    total_score INTEGER NOT NULL,
    is_perfect BOOLEAN NOT NULL DEFAULT FALSE,
    duration_ms INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_game_results_user_created ON game_results(user_id, created_at DESC);
CREATE INDEX idx_game_results_score ON game_results(mode, total_score DESC);
```

---

## 7. Rate Limiting Seams
- **Session Creation (`POST /v1/sessions`):** Default limit: 20 sessions / user / hour.
- **Answer Submission (`POST /v1/sessions/:id/answers`):** Default limit: 60 answers / user / minute.
- **Querying (`GET /v1/sessions/:id`):** Default limit: 120 req / user / minute.

---

## 8. Failure Isolation
- If Game Service is completely down, Core Study (`/notlar`, `/program`, `/analiz`, `/denemeler`) remains 100% operational.
- If Question Provider fails, new Game sessions return 503 / 400 with a graceful error; existing active study remains unaffected.
