#!/usr/bin/env bash
# scripts/graphify-docs-extract.sh
# ===========================================================================
# CANONICAL, PERSISTENT script. Adds the docs/content SEMANTIC layer to the
# existing graphify knowledge graph, using Google Antigravity CLI (`agy`) as
# the extraction LLM host.
#
#   - NO GEMINI_API_KEY required (agy uses the cached Google account session).
#   - NEVER uses Claude / claude-cli / any Anthropic quota. Not as a fallback,
#     not under any circumstance. If Antigravity is unavailable it STOPS and
#     leaves graphify-out/graph.json exactly as it is.
#   - NEVER rebuilds the code graph. NEVER modifies application/source/lesson
#     files. Writes only inside graphify-out/.
#   - Idempotent: safe to run again; graphify's --update path is incremental.
#
# Usage (run it yourself any time, or from Task Scheduler after ~quota reset):
#   bash scripts/graphify-docs-extract.sh
#
# It polls the Antigravity quota every 15 min (max ~9h), then runs the
# extraction once, then verifies. Full log: graphify-out/agy-docs-extract.log
# ===========================================================================
set -u

REPO="C:/Projects/KPSS-OS"
LOG="$REPO/graphify-out/agy-docs-extract.log"
GRAPH="$REPO/graphify-out/graph.json"
export PATH="/c/Users/eyupe/AppData/Local/agy/bin:/c/Users/eyupe/.local/bin:$PATH"
export PYTHONIOENCODING=utf-8

cd "$REPO" || { echo "repo not found: $REPO" >&2; exit 1; }
mkdir -p graphify-out
log(){ echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" | tee -a "$LOG"; }

# --- single-instance lock (in-session watcher AND the scheduled task share it) --
LOCK="$REPO/graphify-out/.agy-docs-extract.lock"
if [ -f "$LOCK" ]; then
  OLD_PID="$(cat "$LOCK" 2>/dev/null)"
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    log "another instance (PID $OLD_PID) is already running; exiting."
    exit 0
  fi
  log "stale lock (PID ${OLD_PID:-?}) removed."
fi
echo "$$" > "$LOCK"
trap 'rm -f "$LOCK"' EXIT

command -v agy >/dev/null 2>&1      || { log "FATAL: agy not on PATH. Stop. Graph untouched."; exit 3; }
command -v graphify >/dev/null 2>&1 || { log "FATAL: graphify not on PATH. Stop. Graph untouched."; exit 3; }
[ -f "$GRAPH" ]                     || { log "FATAL: $GRAPH missing. Stop (nothing to enrich)."; exit 3; }

nodecount(){ python -c "import json;d=json.load(open('$GRAPH'));print(len(d['nodes']),len(d.get('links') or d.get('edges',[])))" 2>/dev/null; }

log "start. graph before: $(nodecount) (nodes edges)"

# --- 1. wait for the Antigravity individual quota (bounded) -----------------
tries=0; max_tries=36     # 36 * 15 min = 9h ceiling
while :; do
  probe="$(agy --print-timeout=90s --output-format=text --print='reply with the single token READY' 2>&1)"
  if printf '%s' "$probe" | grep -qi 'READY'; then
    log "Antigravity quota available."
    break
  fi
  if printf '%s' "$probe" | grep -qiE 'quota|upgrade your subscription|rate.?limit'; then
    tries=$((tries+1))
    if [ "$tries" -ge "$max_tries" ]; then
      log "GAVE UP after ${max_tries} polls (~9h): Antigravity still quota-limited. Graph left intact. Re-run this script later."
      exit 0
    fi
    log "quota not yet available (poll $tries/$max_tries); sleeping 900s. [$probe]"
    sleep 900; continue
  fi
  # Any other failure (auth revoked, network, agy broken) -> STOP, do not loop forever, do not fall back.
  log "STOP: Antigravity unavailable for a non-quota reason. Graph left intact. [$probe]"
  exit 4
done

# --- 2. snapshot graph.json so 'graph intact' is verifiable ----------------
cp "$GRAPH" "$REPO/graphify-out/graph.pre-docs.json" 2>/dev/null || true
NODES_BEFORE="$(nodecount)"
log "snapshot saved: graphify-out/graph.pre-docs.json  ($NODES_BEFORE)"

# --- 3. one-shot semantic extraction via Antigravity ----------------------
read -r -d '' PROMPT <<'EOF'
You are running headless inside the KPSS-OS repo (C:\Projects\KPSS-OS) as a ONE-SHOT task.

CONTEXT
- graphify knowledge graph ALREADY EXISTS at graphify-out/graph.json (~12k nodes: full code AST + structural Markdown heading nodes).
- The ~117 KPSS curriculum Markdown lessons under docs/content/ (plus docs/**/*.md) currently have only shallow heading nodes. They need proper SEMANTIC extraction: concepts, rules, relationships, cross-lesson links.
- graphify is installed (CLI `graphify` on PATH); the graphify skill is at .agents/skills/graphify/SKILL.md with references/ beside it.

TASK - enrich ONLY the docs layer of the EXISTING graph, incrementally.
1. Follow the graphify skill's --update path (.agents/skills/graphify/references/update.md).
2. Semantically extract the docs/**/*.md files per .agents/skills/graphify/references/extraction-spec.md, in chunks of ~20 files. YOU (Antigravity) are the extraction LLM. Do NOT ask for a GEMINI_API_KEY. Do NOT pass --backend. NEVER call claude.
3. Merge new document nodes/edges into graphify-out/graph.json with build_merge - ADDITIVE: every existing code node MUST survive.
4. Re-cluster + report:  graphify cluster-only C:\Projects\KPSS-OS
5. Verify: node & edge counts go UP; run these (pure graph traversal, no LLM):
     graphify query "KPSS matematik konulari calisma icerigi"
     graphify query "Turkce ders icerik yapisi konular"
   Confirm nodes sourced from docs/content/*.md come back.

HARD CONSTRAINTS
- Do NOT rebuild the code graph from scratch.
- Read-only on ALL repo source: never modify/reformat/rewrite anything under docs/, src/, packages/, services/, or any lesson file.
- Write ONLY inside graphify-out/.
- No new dependencies. No git operations. Do not run the app or its tests.
- If a step is blocked, STOP and print exactly what blocked you.

FINAL LINE (always print):
GRAPHIFY_DOCS_RESULT nodes_before=<n> nodes_after=<n> edges_before=<n> edges_after=<n> doc_files_added=<n>
EOF

log "invoking agy (model gemini-3.7-flash-high, timeout 55m) ..."
agy --add-dir="$REPO" \
    --model=gemini-3.7-flash-high \
    --print-timeout=55m \
    --output-format=text \
    --dangerously-skip-permissions \
    --print="$PROMPT" 2>&1 | tee -a "$LOG"
AGY_RC=${PIPESTATUS[0]}
log "agy exit code: $AGY_RC"

# --- 4. verify (no LLM) --------------------------------------------------
NODES_AFTER="$(nodecount)"
log "graph after: $NODES_AFTER   (before: $NODES_BEFORE)"
graphify query "KPSS matematik konulari calisma icerigi" --budget 500 2>&1 | tee -a "$LOG"
if [ "$AGY_RC" -ne 0 ]; then
  log "agy did not exit clean. If graph.json looks wrong, restore: cp graphify-out/graph.pre-docs.json graphify-out/graph.json"
fi

# --- 5. on genuine success, retire the one-shot scheduled task --------------
NB="${NODES_BEFORE%% *}"; NA="${NODES_AFTER%% *}"
if [ "$AGY_RC" -eq 0 ] && [ -n "$NA" ] && [ -n "$NB" ] && [ "$NA" -gt "$NB" ] 2>/dev/null; then
  log "success: nodes $NB -> $NA. Disabling scheduled task KPSS-OS-Graphify-Docs."
  schtasks //Change //TN "KPSS-OS-Graphify-Docs" //DISABLE >/dev/null 2>&1 \
    && log "scheduled task disabled." \
    || log "note: could not disable scheduled task (may not exist / manual run)."
else
  log "not disabling scheduled task (no node increase or agy failed) - it will retry on its next trigger."
fi
log "done."
