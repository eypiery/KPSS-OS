# Agent sandbox image — the ONLY place where agents and quality gates run.
#
# Isolation model: the container sees nothing of the host (no bind mounts, no docker.sock). Work happens in
# the named volume /slots (git clones of the integration branch); provider logins live in the named volume
# /home/agent. Runs as an unprivileged user, read-only root filesystem, no capabilities, no new privileges.
#
# Runtime parity with CI: .github/workflows/ci.yml runs on ubuntu-latest with Node 22.
FROM eclipse-temurin:21-jdk-jammy AS jdk

FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    JAVA_HOME=/opt/java/openjdk \
    PATH=/opt/ao-tools/bin:/opt/java/openjdk/bin:$PATH \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false \
    CI=1 \
    HOME=/home/agent \
    LANG=C.UTF-8

RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates curl ripgrep jq unzip procps less openssh-client- python3 \
 && rm -rf /var/lib/apt/lists/*

# The base image's unprivileged user is "node" (uid 1000, home /home/node). Rename it and move its home so that
# EVERYTHING that resolves the home from the passwd entry (Java's user.home → ~/.m2, git, ssh) lands on the
# persistent /home/agent volume instead of a read-only path.
RUN usermod -d /home/agent -l agent node && groupmod -n agent node

COPY --from=jdk /opt/java/openjdk /opt/java/openjdk

# Provider CLIs + ACP adapters, pinned. Installed system-wide (read-only at runtime).
ARG CLAUDE_CODE_VERSION=latest
ARG CODEX_VERSION=latest
RUN npm install -g --prefix /opt/ao-tools \
      @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} \
      @openai/codex@${CODEX_VERSION} \
      @agentclientprotocol/claude-agent-acp@0.85.1 \
      @agentclientprotocol/codex-acp@1.10.0 \
 && npm cache clean --force \
 && mkdir -p /slots /home/agent \
 && chown -R 1000:1000 /slots /home/agent

# Neutral git identity + hardened defaults for every clone (the orchestrator re-writes .git/config before use).
RUN git config --system user.name "agent-orchestration" \
 && git config --system user.email "agent-orchestration@local.invalid" \
 && git config --system core.longpaths true \
 && git config --system core.autocrlf false \
 && git config --system advice.detachedHead false \
 && git config --system safe.directory '*'

USER 1000:1000
WORKDIR /slots
CMD ["sleep", "infinity"]
