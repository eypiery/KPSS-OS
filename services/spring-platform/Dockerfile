# syntax=docker/dockerfile:1
#
# KPSS-OS Spring platform — production-shaped immutable container (§DP43).
#
# Build context is the REPOSITORY ROOT (the neutral generated Java contracts live at
# contracts/generated/java, outside services/spring-platform):
#
#   docker build -f services/spring-platform/Dockerfile -t kpss-spring-platform:local .
#
# Properties: multi-stage, build once / run an immutable artifact, non-root runtime user,
# no source mutation at startup, configuration via environment, no secret baked in, a
# container-probe-friendly health endpoint, graceful SIGTERM shutdown, bounded JVM config.

# ---------------------------------------------------------------------------
# build — compile + package the Spring Boot jar with the repo Maven wrapper
# ---------------------------------------------------------------------------
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /workspace

# The canonical generated contracts (read-only source input) + the module tree.
COPY contracts/generated/java/ contracts/generated/java/
COPY services/spring-platform/ services/spring-platform/

WORKDIR /workspace/services/spring-platform
# A persistent BuildKit cache keeps repeat builds fast; the first build downloads the
# dependency tree once. -DskipTests: the test gate is `npm run spring:test`, not the image.
RUN --mount=type=cache,target=/root/.m2 sh ./mvnw -q -B -pl platform-app -am -DskipTests clean package \
    && cp platform-app/target/platform-app.jar /workspace/app.jar

# ---------------------------------------------------------------------------
# runtime — JRE only, non-root, immutable
# ---------------------------------------------------------------------------
FROM eclipse-temurin:21-jre-alpine AS runtime

RUN addgroup -S kpss && adduser -S -G kpss -H -s /sbin/nologin kpss \
    && apk add --no-cache curl tini

WORKDIR /app
COPY --from=build --chown=root:root /workspace/app.jar /app/app.jar
RUN chmod 0444 /app/app.jar

USER kpss:kpss
EXPOSE 8080

# Bounded runtime configuration (documented; overridable via env).
ENV JAVA_OPTS="-XX:MaxRAMPercentage=75.0 -XX:+ExitOnOutOfMemoryError -Djava.security.egd=file:/dev/urandom"
ENV KPSS_PLATFORM_PORT=8080

# tini reaps zombies and forwards SIGTERM to the JVM; Spring's graceful shutdown drains.
ENTRYPOINT ["/sbin/tini", "--", "sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]

HEALTHCHECK --interval=15s --timeout=3s --start-period=40s --retries=4 \
    CMD curl -fsS "http://127.0.0.1:${KPSS_PLATFORM_PORT}/health/live" || exit 1
